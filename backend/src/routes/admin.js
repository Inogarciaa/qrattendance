const express = require("express");
const { admin } = require("../lib/supabase");
const { toEmail, buildPassword, toBirthdate } = require("../lib/password");
const { requireAuth, requireRole } = require("../middleware/auth");
const { isLocalMode } = require("../lib/mode");
const { listAccounts } = require("../lib/local-db");
const { hasApprovalColumn, hasTempOrganizerTables, hasOfficerGroupTables, hasNotificationsTable } = require("../lib/schema");
const { organizerGrantExpiry } = require("../lib/clock");
const { getEvent } = require("../services/attendance");
const { writeAudit } = require("../lib/audit");

const router = express.Router();

router.use(requireAuth, requireRole("admin"));

async function programMap() {
  const { data, error } = await admin.from("programs").select("id, code");
  if (error) throw error;
  const byCode = {};
  for (const p of data || []) byCode[p.code.toUpperCase()] = p.id;
  return byCode;
}

async function importUsers(rows, role) {
  const byCode = await programMap();
  const results = { created: [], failed: [] };

  for (const row of rows || []) {
    const { school_id, full_name } = row;
    if (!school_id || !full_name) {
      results.failed.push({ school_id, error: "school_id and full_name are required" });
      continue;
    }

    let password;
    try {
      password = buildPassword(school_id, row.birthdate);
    } catch {
      results.failed.push({ school_id, error: "valid birthdate is required" });
      continue;
    }

    const email = toEmail(school_id);
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { school_id: String(school_id), full_name, role },
    });

    if (createError) {
      results.failed.push({ school_id, error: createError.message });
      continue;
    }

    const programId = row.program_id
      ?? (row.program_code ? byCode[String(row.program_code).toUpperCase()] : null)
      ?? null;

    const { error: profileError } = await admin.from("profiles").upsert(
      {
        id: created.user.id,
        school_id: String(school_id),
        full_name,
        email,
        role,
        program_id: programId,
        year_level: row.year_level ?? null,
        birthdate: toBirthdate(row.birthdate),
        photo_url: row.photo_url ?? null,
        is_active: true,
      },
      { onConflict: "id" }
    );

    if (profileError) {
      results.failed.push({ school_id, error: profileError.message });
      continue;
    }

    results.created.push({ school_id: String(school_id), id: created.user.id });
  }

  return results;
}

router.post("/import/students", async (req, res) => {
  if (isLocalMode) {
    return res.status(501).json({ error: "Import is not available in local mode" });
  }
  const results = await importUsers(req.body?.rows, "student");
  res.json(results);
});

router.post("/import/organizers", async (req, res) => {
  if (isLocalMode) {
    return res.status(501).json({ error: "Import is not available in local mode" });
  }
  const results = await importUsers(req.body?.rows, "organizer");
  res.json(results);
});

router.get("/organizers", async (req, res) => {
  if (isLocalMode) {
    return res.json({
      organizers: listAccounts("organizer").map((account) => ({
        id: account.id,
        school_id: account.school_id,
        full_name: account.full_name,
        program: account.program
          ? { id: account.program.id, code: account.program.code, name: account.program.name }
          : null,
      })),
    });
  }

  const { data, error } = await admin
    .from("profiles")
    .select("id, school_id, full_name, program:programs(id, code, name)")
    .eq("role", "organizer")
    .eq("is_active", true)
    .is("deleted_at", null)
    .order("full_name");
  if (error) throw error;
  res.json({ organizers: data });
});

router.get("/students", async (req, res) => {
  const { q, program_id, status } = req.query;

  if (isLocalMode) {
    let students = listAccounts("student").map((account) => ({
      id: account.id,
      school_id: account.school_id,
      full_name: account.full_name,
      email: account.email,
      year_level: null,
      photo_url: null,
      is_active: account.is_active,
      program: account.program
        ? { id: account.program.id, code: account.program.code, name: account.program.name }
        : null,
    }));
    if (program_id) {
      students = students.filter((student) => String(student.program?.id) === String(program_id));
    }
    if (q) {
      const needle = String(q).toLowerCase();
      students = students.filter(
        (student) =>
          student.full_name.toLowerCase().includes(needle) ||
          student.school_id.toLowerCase().includes(needle) ||
          String(student.email || "").toLowerCase().includes(needle)
      );
    }
    return res.json({ students, approvals_enabled: false });
  }

  const withApproval = await hasApprovalColumn();
  const columns =
    "id, school_id, full_name, email, year_level, photo_url, is_active, program:programs(id, code, name)";

  let query = admin
    .from("profiles")
    .select(withApproval ? `${columns}, approved_at` : columns)
    .eq("role", "student")
    .is("deleted_at", null)
    .order("full_name");

  if (withApproval && status === "pending") query = query.is("approved_at", null);
  if (withApproval && status === "active") query = query.not("approved_at", "is", null);

  if (program_id) query = query.eq("program_id", program_id);
  if (q) {
    const term = String(q).replace(/[%,()]/g, "");
    query = query.or(
      `full_name.ilike.%${term}%,school_id.ilike.%${term}%,email.ilike.%${term}%`
    );
  }

  const { data, error } = await query;
  if (error) throw error;
  res.json({ students: data, approvals_enabled: withApproval });
});

/**
 * The approval queue: every self-signed-up account, student or organizer,
 * that an admin has not accepted yet.
 */
router.get("/approvals", async (req, res) => {
  if (isLocalMode) {
    return res.json({ approvals: [], approvals_enabled: false });
  }

  const withApproval = await hasApprovalColumn();
  if (!withApproval) {
    return res.json({ approvals: [], approvals_enabled: false });
  }

  const { data, error } = await admin
    .from("profiles")
    .select(
      "id, school_id, full_name, email, role, year_level, photo_url, created_at, program:programs(id, code, name)"
    )
    .in("role", APPROVABLE_ROLES)
    .is("approved_at", null)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  if (error) throw error;

  res.json({ approvals: data || [], approvals_enabled: true });
});

const APPROVABLE_ROLES = ["student", "organizer", "admin"];

/**
 * Approves a self-signed-up student or organizer, or rejects (deletes) one that
 * is still pending. The admin can correct the role and department in the same
 * call, because people do pick the wrong button.
 */
router.patch("/accounts/:id/approval", async (req, res) => {
  if (isLocalMode) {
    return res.status(501).json({ error: "Approval is not available in local mode" });
  }
  if (!(await hasApprovalColumn())) {
    return res.status(503).json({
      error: "Approvals need migration 0005_signup_approval.sql",
      code: "migration_required",
    });
  }

  const approved = Boolean(req.body?.approved);
  const { data: profile, error } = await admin
    .from("profiles")
    .select("id, role, approved_at")
    .eq("id", req.params.id)
    .maybeSingle();
  if (error) throw error;
  if (!profile) return res.status(404).json({ error: "Account not found" });
  if (!APPROVABLE_ROLES.includes(profile.role)) {
    return res.status(400).json({ error: "Staff accounts are not approved here" });
  }

  if (!approved) {
    if (profile.approved_at) {
      return res
        .status(409)
        .json({ error: "This account is already approved. Disable it instead." });
    }
    // Deleting the auth user also removes the profile through the FK cascade.
    const { error: deleteError } = await admin.auth.admin.deleteUser(profile.id);
    if (deleteError) throw deleteError;
    return res.json({ deleted: true });
  }

  const changes = { is_active: true, approved_at: new Date().toISOString() };

  if (req.body?.role !== undefined) {
    const role = String(req.body.role).trim().toLowerCase();
    if (!APPROVABLE_ROLES.includes(role)) {
      return res.status(400).json({ error: "role must be student, organizer, or admin" });
    }
    changes.role = role;
  }

  if (req.body?.program_id !== undefined) {
    const programId = req.body.program_id === null ? null : Number(req.body.program_id);
    if (programId !== null && !Number.isInteger(programId)) {
      return res.status(400).json({ error: "program_id must be a number or null" });
    }
    if (programId !== null) {
      const { data: program, error: programError } = await admin
        .from("programs")
        .select("id")
        .eq("id", programId)
        .maybeSingle();
      if (programError) throw programError;
      if (!program) return res.status(400).json({ error: "Unknown program/department" });
    }
    changes.program_id = programId;
  }

  const { data: updated, error: updateError } = await admin
    .from("profiles")
    .update(changes)
    .eq("id", profile.id)
    .select("id, school_id, full_name, email, role, is_active, approved_at")
    .single();
  if (updateError) throw updateError;

  res.json({ account: updated });
});

/**
 * Approve every pending student/organizer/admin account in one call.
 * Keeps whatever role/department is already set on each row.
 * Only visible to admins (superadmin included via requireRole middleware).
 */
router.post("/approvals/approve-all", async (req, res) => {
  if (isLocalMode) {
    return res.status(501).json({ error: "Approval is not available in local mode" });
  }
  if (!(await hasApprovalColumn())) {
    return res.status(503).json({
      error: "Approvals need migration 0005_signup_approval.sql",
      code: "migration_required",
    });
  }

  const { data: pending, error: listError } = await admin
    .from("profiles")
    .select("id, role")
    .eq("is_active", false)
    .is("approved_at", null)
    .in("role", ["student", "organizer", "admin"]);

  if (listError) throw listError;

  if (!pending || pending.length === 0) {
    return res.json({ success: true, count: 0 });
  }

  const now = new Date().toISOString();

  const updateResults = await Promise.all(
    pending.map((row) =>
      admin
        .from("profiles")
        .update({ is_active: true, approved_at: now })
        .eq("id", row.id)
    )
  );

  const failures = updateResults
    .map(({ error }) => error)
    .filter(Boolean);

  if (failures.length) throw failures[0];

  return res.json({ success: true, count: pending.length });
});

/**
 * Visibility filter shared by the list and bulk-read endpoints.
 *
 * A row belongs to the caller when it names them directly (`target_user_id`),
 * or when it is a role broadcast (`target_user_id is null`) addressed to their
 * role. PostgREST's `.or()` needs the `and(...)` grouping for the second case.
 */
function notificationScope(authUser) {
  const profileId = authUser?.id;
  const role = String(authUser?.role || "admin");
  // System broadcasts reach admins; superadmins also see admin broadcasts.
  const roles = role === "superadmin" ? "admin,superadmin,system" : "admin,system";
  return `and(target_role.in.(${roles}),target_user_id.is.null),target_user_id.eq.${profileId}`;
}

/**
 * Get notifications for current admin user (unread first).
 */
router.get("/notifications", async (req, res) => {
  if (isLocalMode || !(await hasNotificationsTable())) {
    return res.json({ notifications: [], unreadCount: 0 });
  }

  const { data: notifications, error } = await admin
    .from("notifications")
    .select("id, message, type, target_role, is_read, created_at")
    .or(notificationScope(req.authUser))
    .order("created_at", { ascending: false });

  if (error) throw error;

  const rows = notifications || [];
  const unreadCount = rows.filter((n) => !n.is_read).length;

  res.json({ notifications: rows, unreadCount });
});

/**
 * Mark a notification as read. The scope check keeps one admin from touching
 * another admin's direct notification.
 */
router.patch("/notifications/:id/read", async (req, res) => {
  if (isLocalMode || !(await hasNotificationsTable())) {
    return res.json({ success: true });
  }

  const { data, error } = await admin
    .from("notifications")
    .update({ is_read: true })
    .eq("id", req.params.id)
    .or(notificationScope(req.authUser))
    .select("id");

  if (error) throw error;
  if (!data?.length) return res.status(404).json({ error: "Notification not found" });

  res.json({ success: true });
});

/**
 * Mark every notification visible to the caller as read.
 */
router.patch("/notifications/read-all", async (req, res) => {
  if (isLocalMode || !(await hasNotificationsTable())) {
    return res.json({ success: true });
  }

  const { error } = await admin
    .from("notifications")
    .update({ is_read: true })
    .or(notificationScope(req.authUser));

  if (error) throw error;

  res.json({ success: true });
});

/**
 * Create a notification (superadmin only).
 */
router.post("/notifications", requireRole("superadmin"), async (req, res) => {
  if (isLocalMode) {
    return res.status(501).json({ error: "Notifications not available in local mode" });
  }
  if (!(await hasNotificationsTable())) {
    return res.status(503).json({
      error: "Notifications need migration 0012_notifications_fix.sql",
      code: "migration_required",
    });
  }

  const { type = "system", message, target_role = "admin", target_user_id } = req.body || {};
  const profileId = req.authUser?.id;

  if (!message) {
    return res.status(400).json({ error: "Message is required" });
  }
  const allowed = new Set(["admin", "superadmin", "system"]);
  if (!allowed.has(type) || !allowed.has(target_role)) {
    return res.status(400).json({ error: "type and target_role must be admin, superadmin or system" });
  }

  const { error } = await admin.from("notifications").insert({
    user_id: profileId,
    type,
    message,
    target_role,
    target_user_id: target_user_id || null,
    is_read: false,
  });

  if (error) throw error;

  res.json({ success: true });
});

router.get("/students/:id/attendance", async (req, res) => {
  if (isLocalMode) {
    return res.json({ attendance: [], tally: { present: 0, late: 0, absent: 0 } });
  }

  const { data, error } = await admin
    .from("attendance")
    .select("id, status, method, scanned_at, event:events(id, name, event_date, venue)")
    .eq("student_id", req.params.id)
    .order("scanned_at", { ascending: false });
  if (error) throw error;

  const tally = { present: 0, late: 0, absent: 0 };
  for (const row of data || []) tally[row.status] = (tally[row.status] || 0) + 1;

  res.json({ attendance: data, tally });
});

/* -------------------------------------- temporary organizer access (0008) */

async function tempTablesReady(res) {
  if (isLocalMode) {
    res.status(501).json({ error: "Temporary organizer access needs Supabase mode" });
    return false;
  }
  if (!(await hasTempOrganizerTables())) {
    res.status(503).json({
      error: "Temporary organizer access needs migration 0008_temp_organizers.sql",
      code: "migration_required",
    });
    return false;
  }
  return true;
}

/** Active grants for one event, for the event panel on the dashboard. */
router.get("/events/:id/temp-organizers", async (req, res) => {
  if (!(await tempTablesReady(res))) return;

  const { data, error } = await admin
    .from("event_temp_organizers")
    .select(
      "expires_at, created_at, profile:profiles!profile_id!inner(id, school_id, full_name, photo_url, deleted_at, program:programs(id, code, name))"
    )
    .eq("event_id", req.params.id)
    .gt("expires_at", new Date().toISOString())
    .is("profile.deleted_at", null)
    .order("created_at", { ascending: true });
  if (error) throw error;

  res.json({ organizers: data || [] });
});

/** Direct grant, used when the admin already knows who will run the scanner. */
router.post("/events/:id/temp-organizers", async (req, res) => {
  if (!(await tempTablesReady(res))) return;

  const profileId = req.body?.profile_id;
  if (!profileId) return res.status(400).json({ error: "profile_id is required" });

  const event = await getEvent(req.params.id);
  if (!event) return res.status(404).json({ error: "Event not found" });

  const { data: profile, error } = await admin
    .from("profiles")
    .select("id, full_name, role, is_active")
    .eq("id", profileId)
    .maybeSingle();
  if (error) throw error;
  if (!profile) return res.status(404).json({ error: "Student not found" });
  if (profile.role !== "student") {
    return res.status(400).json({ error: "Temporary gatekeepers must be student accounts" });
  }
  if (!profile.is_active) return res.status(400).json({ error: "That account is not active" });

  const expiresAt = organizerGrantExpiry(event);
  if (!expiresAt) {
    return res.status(400).json({ error: "Set the event date and end time before granting access" });
  }

  const { error: grantError } = await admin.from("event_temp_organizers").upsert(
    {
      event_id: event.id,
      profile_id: profile.id,
      expires_at: expiresAt.toISOString(),
      granted_by: req.user.id,
    },
    { onConflict: "event_id,profile_id" }
  );
  if (grantError) throw grantError;

  res.status(201).json({
    organizer: {
      profile_id: profile.id,
      full_name: profile.full_name,
      expires_at: expiresAt.toISOString(),
    },
  });
});

router.delete("/events/:id/temp-organizers/:profileId", requireAuth, requireRole("admin"), async (req, res) => {
  if (!(await tempTablesReady(res))) return;

  const { error } = await admin
    .from("event_temp_organizers")
    .delete()
    .eq("event_id", req.params.id)
    .eq("profile_id", req.params.profileId);
  if (error) throw error;

  res.json({ ok: true });
});

/* ------------------------------------------- saved officer groups (0009) */

async function groupsReady(res) {
  if (isLocalMode) {
    res.status(501).json({ error: "Saved officer groups need Supabase mode" });
    return false;
  }
  if (!(await hasOfficerGroupTables())) {
    res.status(503).json({
      error: "Saved officer groups need migration 0009_officer_groups.sql",
      code: "migration_required",
    });
    return false;
  }
  return true;
}

/**
 * Only active student accounts can be members, because membership becomes a
 * temporary organizer grant. Unknown or non-student ids are dropped instead of
 * failing the whole save.
 */
async function studentIdsOnly(ids) {
  const unique = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter(Boolean))];
  if (!unique.length) return [];

  const { data, error } = await admin
    .from("profiles")
    .select("id, role, is_active, deleted_at")
    .in("id", unique);
  if (error) throw error;

  const allowed = new Set(
    (data || [])
      .filter((row) => row.role === "student" && row.is_active && !row.deleted_at)
      .map((row) => row.id)
  );
  return unique.filter((id) => allowed.has(id));
}

const GROUP_MEMBER_FIELDS =
  "id, school_id, full_name, photo_url, program:programs(id, code, name)";

async function loadGroup(groupId) {
  const { data, error } = await admin
    .from("officer_groups")
    .select(
      `id, name, note, created_at, members:officer_group_members(profile:profiles!profile_id(${GROUP_MEMBER_FIELDS}))`
    )
    .eq("id", groupId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  return {
    ...data,
    members: (data.members || [])
      .map((row) => row.profile)
      .filter(Boolean)
      .sort((a, b) => a.full_name.localeCompare(b.full_name)),
  };
}

router.get("/officer-groups", async (req, res) => {
  if (!(await groupsReady(res))) return;

  const { data, error } = await admin
    .from("officer_groups")
    .select(
      `id, name, note, created_at, deleted_at, members:officer_group_members(profile:profiles!profile_id(${GROUP_MEMBER_FIELDS}))`
    )
    .is("deleted_at", null)
    .order("name", { ascending: true });
  if (error) throw error;

  const groups = (data || []).map((group) => ({
    ...group,
    members: (group.members || [])
      .map((row) => row.profile)
      .filter(Boolean)
      .sort((a, b) => a.full_name.localeCompare(b.full_name)),
  }));

  res.json({ groups });
});

router.post("/officer-groups", async (req, res) => {
  if (!(await groupsReady(res))) return;

  const name = String(req.body?.name || "").trim();
  if (!name) return res.status(400).json({ error: "name is required" });

  const memberIds = await studentIdsOnly(req.body?.profile_ids);

  const { data: group, error } = await admin
    .from("officer_groups")
    .insert({
      name,
      note: req.body?.note ? String(req.body.note).trim() : null,
      created_by: req.user.id,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") {
      return res.status(409).json({ error: "A group with that name already exists" });
    }
    throw error;
  }

  if (memberIds.length) {
    const { error: memberError } = await admin
      .from("officer_group_members")
      .insert(memberIds.map((profile_id) => ({ group_id: group.id, profile_id })));
    if (memberError) throw memberError;
  }

  res.status(201).json({ group: await loadGroup(group.id) });
});

router.put("/officer-groups/:id", async (req, res) => {
  if (!(await groupsReady(res))) return;

  const patch = {};
  if (req.body?.name !== undefined) {
    const name = String(req.body.name).trim();
    if (!name) return res.status(400).json({ error: "name cannot be empty" });
    patch.name = name;
  }
  if (req.body?.note !== undefined) {
    patch.note = req.body.note ? String(req.body.note).trim() : null;
  }

  // PostgREST rejects an empty update payload, so a members-only PUT skips it.
  if (Object.keys(patch).length) {
    const { error } = await admin.from("officer_groups").update(patch).eq("id", req.params.id);
    if (error) {
      if (error.code === "23505") {
        return res.status(409).json({ error: "A group with that name already exists" });
      }
      throw error;
    }
  }

  if (Array.isArray(req.body?.profile_ids)) {
    const memberIds = await studentIdsOnly(req.body.profile_ids);
    const { error: clearError } = await admin
      .from("officer_group_members")
      .delete()
      .eq("group_id", req.params.id);
    if (clearError) throw clearError;

    if (memberIds.length) {
      const { error: memberError } = await admin
        .from("officer_group_members")
        .insert(memberIds.map((profile_id) => ({ group_id: req.params.id, profile_id })));
      if (memberError) throw memberError;
    }
  }

  const group = await loadGroup(req.params.id);
  if (!group) return res.status(404).json({ error: "Group not found" });
  res.json({ group });
});

router.delete("/officer-groups/:id", requireAuth, requireRole("superadmin"), async (req, res) => {
  if (!(await groupsReady(res))) return;

  const { error } = await admin
    .from("officer_groups")
    .update({ deleted_at: new Date().toISOString(), deleted_by: req.user.id })
    .eq("id", req.params.id)
    .is("deleted_at", null);
  if (error) throw error;

  await writeAudit(req.user.id, "archive", "officer_group", req.params.id, {});
  res.json({ ok: true, archived: true });
});

/**
 * Adds every active student member of a group as a temporary gatekeeper for one
 * event. Membership is copied, not linked: editing the group later leaves this
 * event alone, and the usual event-end expiry applies.
 */
router.post("/events/:id/temp-organizers/group", async (req, res) => {
  if (!(await tempTablesReady(res))) return;

  const groupId = req.body?.group_id;
  if (!groupId) return res.status(400).json({ error: "group_id is required" });

  const event = await getEvent(req.params.id);
  if (!event) return res.status(404).json({ error: "Event not found" });

  const expiresAt = organizerGrantExpiry(event);
  if (!expiresAt) {
    return res.status(400).json({ error: "Set the event date and end time before granting access" });
  }

  const { data: group, error: groupError } = await admin
    .from("officer_groups")
    .select("id, name")
    .eq("id", groupId)
    .maybeSingle();
  if (groupError) throw groupError;
  if (!group) return res.status(404).json({ error: "Group not found" });

  const { data: members, error: memberError } = await admin
    .from("officer_group_members")
    .select("profile:profiles!profile_id(id, role, is_active)")
    .eq("group_id", groupId);
  if (memberError) throw memberError;

  const eligible = (members || [])
    .map((row) => row.profile)
    .filter((profile) => profile && profile.role === "student" && profile.is_active)
    .map((profile) => profile.id);

  if (!eligible.length) {
    return res.status(400).json({ error: "That group has no active student members" });
  }

  const { error: grantError } = await admin.from("event_temp_organizers").upsert(
    eligible.map((profile_id) => ({
      event_id: event.id,
      profile_id,
      expires_at: expiresAt.toISOString(),
      granted_by: req.user.id,
    })),
    { onConflict: "event_id,profile_id" }
  );
  if (grantError) throw grantError;

  res.status(201).json({
    group: { id: group.id, name: group.name },
    granted: eligible.length,
    expires_at: expiresAt.toISOString(),
  });
});

/** Student requests waiting for a decision. */
router.get("/organizer-requests", async (req, res) => {
  if (!(await tempTablesReady(res))) return;

  const status = String(req.query.status || "pending");
  const { data, error } = await admin
    .from("organizer_requests")
    .select(
      "id, note, status, created_at, decided_at, event:events(id, name, venue, event_date, start_time, end_time, status), profile:profiles!profile_id(id, school_id, full_name, photo_url, program:programs(id, code, name))"
    )
    .eq("status", status)
    .order("created_at", { ascending: true });
  if (error) throw error;

  res.json({ requests: data || [] });
});

/**
 * Approving creates the same time-boxed grant as a manual assignment. Nothing
 * about the student's role changes, so their own QR keeps working.
 */
router.patch("/organizer-requests/:id", async (req, res) => {
  if (!(await tempTablesReady(res))) return;

  const approved = Boolean(req.body?.approved);
  const { data: request, error } = await admin
    .from("organizer_requests")
    .select("id, event_id, profile_id, status")
    .eq("id", req.params.id)
    .maybeSingle();
  if (error) throw error;
  if (!request) return res.status(404).json({ error: "Request not found" });
  if (request.status !== "pending") {
    return res.status(409).json({ error: "This request was already decided." });
  }

  let expiresAt = null;
  if (approved) {
    const event = await getEvent(request.event_id);
    if (!event) return res.status(404).json({ error: "Event not found" });

    const expiry = organizerGrantExpiry(event);
    if (!expiry) {
      return res.status(400).json({ error: "That event has no valid date and end time" });
    }
    expiresAt = expiry.toISOString();

    const { error: grantError } = await admin.from("event_temp_organizers").upsert(
      {
        event_id: event.id,
        profile_id: request.profile_id,
        expires_at: expiresAt,
        granted_by: req.user.id,
      },
      { onConflict: "event_id,profile_id" }
    );
    if (grantError) throw grantError;
  }

  const { data: updated, error: updateError } = await admin
    .from("organizer_requests")
    .update({
      status: approved ? "approved" : "declined",
      decided_by: req.user.id,
      decided_at: new Date().toISOString(),
    })
    .eq("id", request.id)
    .select()
    .single();
  if (updateError) throw updateError;

  res.json({ request: updated, expires_at: expiresAt });
});

/* module.exports moved to the end of the file */


/* ------------------------------------------- create admin staff */

router.get('/staff', requireAuth, requireRole('superadmin'), async (req, res) => {
  if (isLocalMode) return res.json({ staff: [] });
  const { data, error } = await admin
    .from('profiles')
    .select('id, school_id, full_name, email, role, created_at, is_active')
    .in('role', ['admin', 'superadmin'])
    .is('deleted_at', null)
    .order('created_at', { ascending: false });
  if (error) throw error;
  res.json({ staff: data || [] });
});

router.post('/staff', requireAuth, requireRole('superadmin'), async (req, res) => {
  if (isLocalMode) {
    return res.status(501).json({ error: 'Staff account creation is not available in local mode' });
  }

  const { full_name, email, password } = req.body || {};

  if (!full_name || !email || !password) {
    return res.status(400).json({ error: 'full_name, email, and password are required' });
  }

  const trimmedName = String(full_name).trim();
  const trimmedEmail = String(email).trim().toLowerCase();

  if (trimmedName.split(/\s+/).length < 2) {
    return res.status(400).json({ error: 'Please enter full name (first and last name)' });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address' });
  }

  if (String(password).length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' });
  }

  // Generate next available ADMIN-#### school_id
  const { data: existingStaff } = await admin
    .from('profiles')
    .select('school_id')
    .like('school_id', 'ADMIN-%');

  const existingNums = (existingStaff || [])
    .map((p) => parseInt(p.school_id.replace('ADMIN-', ''), 10))
    .filter((n) => !isNaN(n));

  const maxNum = existingNums.length > 0 ? Math.max(...existingNums) : 0;
  const nextNum = maxNum + 1;
  const schoolId = `ADMIN-${String(nextNum).padStart(4, '0')}`;

  // Create Auth User
  const { data: authData, error: authError } = await admin.auth.admin.createUser({
    email: trimmedEmail,
    password: String(password),
    email_confirm: true,
    user_metadata: { school_id: schoolId, full_name: trimmedName, role: 'admin' },
  });

  if (authError) {
    return res.status(400).json({ error: authError.message });
  }

  // Create Profile
  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .upsert(
      {
        id: authData.user.id,
        school_id: schoolId,
        full_name: trimmedName,
        email: trimmedEmail,
        role: 'admin',
        is_active: true,
        approved_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    )
    .select('id, school_id, full_name, email, role, created_at')
    .single();

  if (profileError) {
    // Rollback auth user
    await admin.auth.admin.deleteUser(authData.user.id);
    return res.status(500).json({ error: profileError.message });
  }

  // Audit Log
  await admin.from('audit_log').insert({
    actor_id: req.user.id,
    action: 'staff_create',
    entity: 'profile',
    entity_id: profile.id,
    meta: { name: trimmedName, email: trimmedEmail, role: 'admin', school_id: schoolId },
  });

  res.status(201).json({ staff: profile });
});

/* ------------------------------------------------- archive / restore (0011) */

const ARCHIVE_ENTITIES = {
  events: {
    table: "events",
    label: "name",
    select: "id, name, event_date, start_time, end_time, venue, deleted_at, deleted_by",
  },
  students: {
    table: "profiles",
    label: "full_name",
    select: "id, full_name, school_id, email, role, deleted_at, deleted_by",
  },
  groups: {
    table: "officer_groups",
    label: "name",
    select: "id, name, note, deleted_at, deleted_by",
  },
};

router.get("/archive", requireAuth, requireRole("superadmin"), async (req, res) => {
  if (isLocalMode) return res.json({ items: [] });

  const entity = String(req.query.entity || "events");
  const spec = ARCHIVE_ENTITIES[entity];
  if (!spec) {
    return res.status(400).json({ error: "entity must be events, students or groups" });
  }

  let query = admin
    .from(spec.table)
    .select(spec.select)
    .not("deleted_at", "is", null)
    .order("deleted_at", { ascending: false });

  if (req.query.q) {
    const term = String(req.query.q).replace(/[%,()]/g, "");
    query = query.ilike(spec.label, `%${term}%`);
  }

  const { data, error } = await query;
  if (error) throw error;

  const rows = data || [];
  const actorIds = [...new Set(rows.map((row) => row.deleted_by).filter(Boolean))];
  const actors = {};
  if (actorIds.length) {
    const { data: people } = await admin
      .from("profiles")
      .select("id, full_name")
      .in("id", actorIds);
    for (const person of people || []) actors[person.id] = person.full_name;
  }

  res.json({
    items: rows.map((row) => ({
      ...row,
      deleted_by_name: actors[row.deleted_by] || null,
    })),
  });
});

async function setArchived(req, res, entity, archived) {
  if (isLocalMode) {
    return res.status(501).json({ error: "Archive needs Supabase mode" });
  }

  const spec = ARCHIVE_ENTITIES[entity];
  if (!spec) {
    return res.status(400).json({ error: "entity must be events, students or groups" });
  }

  const { data: row, error } = await admin
    .from(spec.table)
    .select(spec.select)
    .eq("id", req.params.id)
    .maybeSingle();
  if (error) throw error;
  if (!row) return res.status(404).json({ error: "Not found" });

  if (entity === "students") {
    if (row.id === req.user.id) {
      return res.status(400).json({ error: "You cannot archive your own account" });
    }
    if (row.role === "superadmin" || row.role === "admin") {
      return res.status(400).json({ error: "Staff accounts are managed from Staff accounts" });
    }
  }

  if (archived && row.deleted_at) {
    return res.status(409).json({ error: "This item is already archived" });
  }
  if (!archived && !row.deleted_at) {
    return res.status(409).json({ error: "This item is not archived" });
  }

  const patch = archived
    ? { deleted_at: new Date().toISOString(), deleted_by: req.user.id }
    : { deleted_at: null, deleted_by: null };

  const { error: updateError } = await admin
    .from(spec.table)
    .update(patch)
    .eq("id", req.params.id);
  if (updateError) throw updateError;

  await writeAudit(
    req.user.id,
    archived ? "archive" : "restore",
    entity.replace(/s$/, ""),
    req.params.id,
    { name: row[spec.label] }
  );

  res.json({ ok: true, archived });
}

router.post("/archive/:entity/:id", requireAuth, requireRole("superadmin"), async (req, res) => {
  await setArchived(req, res, req.params.entity, true);
});

router.post("/archive/:entity/:id/restore", requireAuth, requireRole("superadmin"), async (req, res) => {
  await setArchived(req, res, req.params.entity, false);
});

/* ------------------------------------------------------ activity log (0011) */

const AUDIT_ENTITY_TABLE = {
  event: { table: "events", label: "name" },
  student: { table: "profiles", label: "full_name" },
  profile: { table: "profiles", label: "full_name" },
  group: { table: "officer_groups", label: "name" },
  officer_group: { table: "officer_groups", label: "name" },
};

router.get("/activity", requireAuth, requireRole("superadmin"), async (req, res) => {
  if (isLocalMode) return res.json({ items: [] });

  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 300);

  let query = admin
    .from("audit_log")
    .select("id, actor_id, action, entity, entity_id, meta, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (req.query.action) query = query.eq("action", String(req.query.action));
  if (req.query.entity) query = query.eq("entity", String(req.query.entity));

  const { data, error } = await query;
  if (error) throw error;

  const rows = data || [];

  // Resolve actor names and the name of the item each entry touched.
  const actorIds = [...new Set(rows.map((row) => row.actor_id).filter(Boolean))];
  const actors = {};
  if (actorIds.length) {
    const { data: people } = await admin
      .from("profiles")
      .select("id, full_name, role")
      .in("id", actorIds);
    for (const person of people || []) {
      actors[person.id] = { full_name: person.full_name, role: person.role };
    }
  }

  const idSets = {};
  for (const row of rows) {
    const spec = AUDIT_ENTITY_TABLE[row.entity];
    if (!spec) continue;
    const key = `${spec.table}:${spec.label}`;
    idSets[key] = idSets[key] || new Set();
    idSets[key].add(row.entity_id);
  }

  const labels = {};
  for (const [key, ids] of Object.entries(idSets)) {
    const [table, column] = key.split(":");
    const { data: found } = await admin
      .from(table)
      .select(`id, ${column}`)
      .in("id", [...ids]);
    for (const item of found || []) {
      labels[`${table}:${item.id}`] = item[column];
    }
  }

  // Gatekeeper grant/revoke entries record the affected student in meta.
  const metaIds = [
    ...new Set(rows.map((row) => row.meta?.profile_id).filter(Boolean)),
  ];
  const metaPeople = {};
  if (metaIds.length) {
    const { data: people } = await admin
      .from("profiles")
      .select("id, full_name, school_id")
      .in("id", metaIds);
    for (const person of people || []) metaPeople[person.id] = person;
  }

  res.json({
    items: rows.map((row) => {
      const spec = AUDIT_ENTITY_TABLE[row.entity];
      const actor = row.actor_id ? actors[row.actor_id] : null;
      const subject = row.meta?.profile_id ? metaPeople[row.meta.profile_id] : null;
      return {
        ...row,
        actor_name: actor?.full_name || null,
        actor_role: actor?.role || null,
        item_label: spec
          ? labels[`${spec.table}:${row.entity_id}`] || row.meta?.name || row.meta?.event_name || null
          : null,
        subject_name: subject?.full_name || null,
        subject_school_id: subject?.school_id || null,
      };
    }),
  });
});

module.exports = router;
