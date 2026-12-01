const API_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:3000/api"
).replace(/\/+$/, "");

const STORAGE_KEY = "lacoqr.session";

export function loadSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSession(session) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearSession() {
  localStorage.removeItem(STORAGE_KEY);
}

/**
 * Exchange the stored refresh token for a new session.
 *
 * Single-flight: Supabase refresh tokens are single use, so a burst of 401s
 * must rotate the token exactly once. The new session is broadcast so the shell
 * can update its state (the Realtime subscription re-authenticates from it).
 */
let refreshPromise = null;

async function refreshSession() {
  const current = loadSession();
  if (!current?.refresh_token) return null;

  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await fetch(`${API_URL}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: current.refresh_token }),
        });
        if (!response.ok) return null;

        const data = await response.json();
        const next = { ...current, ...data };
        saveSession(next);
        window.dispatchEvent(new CustomEvent("lacoqr:session-changed", { detail: next }));
        return next;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }

  return refreshPromise;
}

async function request(path, { method = "GET", body, auth = true, retry = true } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const session = auth ? loadSession() : null;
  if (session?.access_token) {
    headers.Authorization = `Bearer ${session.access_token}`;
  }

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Cannot reach the API. Is the backend running on port 3000?");
  }

  // An expired access token shows up as 401. Refresh once, then replay the
  // request with the new token instead of forcing a re-login.
  if (response.status === 401 && auth && retry && session?.refresh_token) {
    const refreshed = await refreshSession();
    if (refreshed) return request(path, { method, body, auth, retry: false });
  }

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const error = new Error(data?.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }

  return data;
}

export function login(email, password) {
  return request("/auth/login", {
    method: "POST",
    body: { email, password },
    auth: false,
  });
}

export function registerAdmin({ full_name, email, password }) {
  return request("/auth/register-admin", {
    method: "POST",
    body: { full_name, email, password },
    auth: false,
  });
}

/**
 * Creates a pending admin profile for a Google session. The Supabase access
 * token comes from the OAuth handshake, not from the stored dashboard session.
 */
export async function registerAdminWithGoogle(accessToken) {
  let response;
  try {
    response = await fetch(`${API_URL}/auth/register-admin-google`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch {
    throw new Error("Cannot reach the API. Is the backend running on port 3000?");
  }

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const error = new Error(data?.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }

  return data;
}

export function fetchMe() {
  return request("/auth/me");
}

export function fetchPrograms() {
  return request("/programs");
}

export function fetchOrganizers() {
  return request("/admin/organizers");
}

export function createEvent(payload) {
  return request("/events", { method: "POST", body: payload });
}

/** Partial update; only the fields present are written. */
export function updateEvent(id, payload) {
  return request(`/events/${id}`, { method: "PUT", body: payload });
}

export function fetchEvents() {
  return request("/events");
}

export function fetchEvent(id) {
  return request(`/events/${id}`);
}

export function fetchLiveDashboard() {
  return request("/dashboard/live");
}

/**
 * Rotating projector QR for self-service check-in. The token is valid for the
 * event's `qr_window_seconds` (30 by default) and is replaced on every call.
 */
export function issueDisplayToken(eventId) {
  return request("/tokens/display", {
    method: "POST",
    body: { event_id: eventId },
  });
}

export function searchStudents({ q = "", programId = "", status = "" } = {}) {
  const params = new URLSearchParams();
  if (String(q).trim()) params.set("q", String(q).trim());
  if (programId) params.set("program_id", programId);
  if (status) params.set("status", status);
  const query = params.toString();
  return request(`/admin/students${query ? `?${query}` : ""}`);
}

/** Self sign-ups (students and organizers) waiting for an admin decision. */
export function fetchApprovals() {
  return request("/admin/approvals");
}

/**
 * Approves a pending account, optionally correcting its role or department.
 * Rejecting deletes the account so the same school ID can be used again.
 */
export function setAccountApproval(id, { approved, role, programId } = {}) {
  const body = { approved };
  if (role) body.role = role;
  if (programId !== undefined) body.program_id = programId;
  return request(`/admin/accounts/${id}/approval`, { method: "PATCH", body });
}

/** Approve every pending account in one call. Returns { success: true, count }. */
export function approveAllPendingAccounts() {
  return request("/admin/approvals/approve-all", { method: "POST" });
}

/** Get notifications for current admin/superadmin user. */
export function fetchNotifications() {
  return request("/admin/notifications");
}

/** Mark a notification as read. */
export function markNotificationRead(id) {
  return request(`/admin/notifications/${id}/read`, { method: "PATCH" });
}

/** Mark all notifications as read. */
export function markAllNotificationsRead() {
  return request("/admin/notifications/read-all", { method: "PATCH" });
}

/** Create a notification (superadmin only). */
export function createNotification({ type = "system", message, target_role = "admin", target_user_id }) {
  return request("/admin/notifications", { method: "POST", body: { type, message, target_role, target_user_id } });
}

export function fetchStudentAttendance(id) {
  return request(`/admin/students/${id}/attendance`);
}

/* ------------------------------------- temporary organizer access (0008) */

export function fetchTempOrganizers(eventId) {
  return request(`/admin/events/${eventId}/temp-organizers`);
}

export function addTempOrganizer(eventId, profileId) {
  return request(`/admin/events/${eventId}/temp-organizers`, {
    method: "POST",
    body: { profile_id: profileId },
  });
}

export function removeTempOrganizer(eventId, profileId) {
  return request(`/admin/events/${eventId}/temp-organizers/${profileId}`, {
    method: "DELETE",
  });
}

/** Students who asked to run the scanner for an event. */
export function fetchOrganizerRequests(status = "pending") {
  return request(`/admin/organizer-requests?status=${encodeURIComponent(status)}`);
}

export function decideOrganizerRequest(id, approved) {
  return request(`/admin/organizer-requests/${id}`, {
    method: "PATCH",
    body: { approved },
  });
}

/* ----------------------------------------- saved officer groups (0009) */

export function fetchOfficerGroups() {
  return request("/admin/officer-groups");
}

export function createOfficerGroup({ name, note = "", profileIds = [] }) {
  return request("/admin/officer-groups", {
    method: "POST",
    body: { name, note, profile_ids: profileIds },
  });
}

export function updateOfficerGroup(id, { name, note, profileIds } = {}) {
  const body = {};
  if (name !== undefined) body.name = name;
  if (note !== undefined) body.note = note;
  if (profileIds !== undefined) body.profile_ids = profileIds;
  return request(`/admin/officer-groups/${id}`, { method: "PUT", body });
}

export function deleteOfficerGroup(id) {
  return request(`/admin/officer-groups/${id}`, { method: "DELETE" });
}

/** Gives every member of a group temporary gatekeeper access to one event. */
export function addTempOrganizerGroup(eventId, groupId) {
  return request(`/admin/events/${eventId}/temp-organizers/group`, {
    method: "POST",
    body: { group_id: groupId },
  });
}

export function fetchReports(filters = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, value);
    }
  }
  const query = params.toString();
  return request(`/reports${query ? `?${query}` : ""}`);
}

/**
 * Downloads the filtered report as a CSV file and returns its filename.
 * The export endpoint streams a file, so this bypasses the JSON helper.
 */
export async function downloadReportCsv(filters = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      params.set(key, value);
    }
  }
  const query = params.toString();

  const session = loadSession();
  let response;
  try {
    response = await fetch(`${API_URL}/reports/export${query ? `?${query}` : ""}`, {
      headers: session?.access_token
        ? { Authorization: `Bearer ${session.access_token}` }
        : {},
    });
  } catch {
    throw new Error("Cannot reach the API. Is the backend running on port 3000?");
  }

  if (!response.ok) {
    let message = `Export failed (${response.status})`;
    try {
      const data = await response.json();
      if (data?.error) message = data.error;
    } catch {
      // The body was not JSON; keep the generic message.
    }
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  const blob = await response.blob();
  const disposition = response.headers.get("Content-Disposition") || "";
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename =
    match?.[1] || `attendance-report-${new Date().toISOString().slice(0, 10)}.csv`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { filename, bytes: blob.size };
}

/* ------------------------------------- archive / restore (0011, superadmin) */
/** entity is one of: events, students, groups. */
export function fetchArchive(entity, query = "") {
  const params = new URLSearchParams({ entity });
  if (String(query).trim()) params.set("q", String(query).trim());
  return request(`/admin/archive?${params.toString()}`);
}

export function archiveEntity(entity, id) {
  return request(`/admin/archive/${entity}/${id}`, { method: "POST" });
}

export function restoreEntity(entity, id) {
  return request(`/admin/archive/${entity}/${id}/restore`, { method: "POST" });
}

/* ------------------------------------------ staff accounts (superadmin) */

export function fetchStaff() {
  return request("/admin/staff");
}

export function createStaffAccount({ fullName, email, password }) {
  return request("/admin/staff", {
    method: "POST",
    body: { full_name: fullName, email, password },
  });
}

/* ------------------------------------------- activity log (superadmin) */

export function fetchActivityLog({ limit = 150 } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  return request(`/admin/activity?${params.toString()}`);
}