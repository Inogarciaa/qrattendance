import { useCallback, useEffect, useState } from "react";
import PageHeader from "../../components/ui/PageHeader";
import Avatar from "../../components/ui/Avatar";
import {
  decideOrganizerRequest,
  fetchApprovals,
  fetchOrganizerRequests,
  fetchPrograms,
  setAccountApproval,
  approveAllPendingAccounts,
} from "../../lib/api";

const ROLES = [
  { value: "student", label: "Student" },
  { value: "organizer", label: "Organizer" },
];

function signedUpLabel(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function expiryLabel(value) {
  if (!value) return "the end of the event";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "the end of the event";
  return date.toLocaleString("en-PH", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function ApprovalsPage() {
  const [rows, setRows] = useState([]);
  const [requests, setRequests] = useState([]);
  const [requestsEnabled, setRequestsEnabled] = useState(true);
  const [programs, setPrograms] = useState([]);
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [requestBusyId, setRequestBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // Unsaved role/department corrections, per account id.
  const [drafts, setDrafts] = useState({});
  const [acceptAllBusy, setAcceptAllBusy] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);

  const load = useCallback(async () => {
    try {
      const [data, requestData] = await Promise.all([
        fetchApprovals(),
        fetchOrganizerRequests().catch(() => ({ requests: [], enabled: false })),
      ]);
      setRows(data.approvals || []);
      setEnabled(data.approvals_enabled !== false);
      setRequests(requestData.requests || []);
      setRequestsEnabled(requestData.enabled !== false);
      setDrafts({});
      setError("");
    } catch (err) {
      setRows([]);
      setError(err.message || "Could not load the approval queue.");
    } finally {
      setLoading(false);
    }
  }, []);

  const refresh = () => {
    setLoading(true);
    load();
  };

  useEffect(() => {
    const timer = setTimeout(load, 0);
    fetchPrograms()
      .then((data) => setPrograms(data.programs || []))
      .catch(() => setPrograms([]));
    return () => clearTimeout(timer);
  }, [load]);

  const draftFor = (row) =>
    drafts[row.id] ?? {
      role: row.role,
      programId: row.program?.id ? String(row.program.id) : "",
    };

  const setDraft = (row, patch) => {
    setDrafts({ ...drafts, [row.id]: { ...draftFor(row), ...patch } });
  };

  const decide = async (row, approved) => {
    if (busyId) return;

    const draft = draftFor(row);

    if (!approved) {
      const confirmed = window.confirm(
        `Reject ${row.full_name}? The account is deleted and they can sign up again with the same school ID.`
      );
      if (!confirmed) return;
    }

    if (approved && !draft.programId) {
      setError(`Pick a department for ${row.full_name} before approving.`);
      return;
    }

    setBusyId(row.id);
    setError("");
    setNotice("");

    try {
      await setAccountApproval(row.id, {
        approved,
        role: approved ? draft.role : undefined,
        program_id: approved ? Number(draft.programId) : undefined,
      });
      setNotice(
        approved
          ? `${row.full_name} can now sign in to the app.`
          : `${row.full_name} was rejected and removed.`
      );
      await load();
    } catch (err) {
      setError(err.message || "Could not update this account.");
    } finally {
      setBusyId("");
    }
  };

  const pendingStudents = rows.filter((row) => row.role === "student").length;
  const pendingOrganizers = rows.filter((row) => row.role === "organizer").length;

  // Accept All pending accounts
  const openAcceptDialog = () => {
    setConfirmVisible(true);
  };

  const closeAcceptDialog = () => {
    setConfirmVisible(false);
  };

  const confirmAcceptAll = async () => {
    setAcceptAllBusy(true);
    setError("");
    try {
      const result = await approveAllPendingAccounts();
      setNotice(`${result.count} pending account${result.count !== 1 ? 's' : ''} approved`);
      await load();
    } catch (err) {
      setError(err.message || "Could not approve pending accounts.");
    } finally {
      setAcceptAllBusy(false);
      closeAcceptDialog();
    }
  };

  const decideRequest = async (request, approved) => {
    if (requestBusyId) return;

    setRequestBusyId(request.id);
    setError("");
    setNotice("");

    try {
      const result = await decideOrganizerRequest(request.id, approved);
      const name = request.profile?.full_name || "The student";
      const eventName = request.event?.name || "the event";
      setNotice(
        approved
          ? `${name} can scan for ${eventName} until ${expiryLabel(result.expires_at)}.`
          : `${name} was declined for ${eventName}.`
      );
      await load();
    } catch (err) {
      setError(err.message || "Could not update this request.");
    } finally {
      setRequestBusyId("");
    }
  };

  return (
    <>
      <PageHeader
        title="Approvals"
        description="Review the students and organizers who signed up with Google, plus students asking to run the scanner for an event. Nobody can sign in until an account is approved."
      />

      {!enabled && !loading && (
        <div
          className="card"
          style={{ borderLeft: "3px solid #f59e0b", background: "#fffbeb" }}
          role="status"
        >
          <p style={{ margin: 0, fontSize: 13, color: "#92400e", lineHeight: 1.5 }}>
            Approvals are switched off because the database is missing{" "}
            <code>profiles.approved_at</code>. Apply{" "}
            <code>supabase/migrations/0005_signup_approval.sql</code> in the Supabase SQL
            editor, then reload this page.
          </p>
        </div>
      )}

      <div className="card">
        <div className="row" style={{ marginBottom: 0 }}>
          <div>
            <div className="kpi-label">Waiting for approval</div>
            <b style={{ display: "block", fontSize: 32, fontWeight: 800, letterSpacing: "-.5px" }}>
              {rows.length}
            </b>
          </div>
          <div style={{ fontSize: 13, color: "var(--mu)" }}>
            {pendingStudents} student{pendingStudents === 1 ? "" : "s"} ·{" "}
            {pendingOrganizers} organizer{pendingOrganizers === 1 ? "" : "s"}
          </div>
        </div>
      </div>

      {error && (
        <div className="card">
          <p style={{ margin: 0, color: "#dc2626", fontSize: 13 }} role="alert">
            {error}
          </p>
        </div>
      )}

      {notice && (
        <div className="card">
          <p style={{ margin: 0, color: "#15803d", fontSize: 13 }} role="status">
            {notice}
          </p>
        </div>
      )}

      <div className="card">
        <div className="row" style={{ marginBottom: 16 }}>
          <div>
            <h2 style={{ fontWeight: 700, fontSize: 15 }}>Pending accounts</h2>
            <p style={{ margin: 0, color: "var(--mu)", fontSize: 13 }}>
              Correct the role or department if someone picked the wrong one, then approve.
            </p>
          </div>
          <button type="button" className="btn" onClick={refresh} disabled={loading}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
          <button
            type="button"
            className="btn"
            style={{ background: "#28a745", color: "#fff", marginLeft: 8 }}
            onClick={openAcceptDialog}
            disabled={loading || acceptAllBusy || rows.length === 0}
          >
            {acceptAllBusy ? "Accepting…" : "Accept All"}
          </button>
        </div>
        
        {loading ? (
          <p style={{ margin: 0, color: "var(--mu)" }}>Loading the queue…</p>
        ) : rows.length === 0 ? (
          <p style={{ margin: 0, color: "var(--mu)" }}>
            Nothing is waiting for approval right now.
          </p>
        ) : (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>Person</th>
                  <th>School ID</th>
                  <th>Role</th>
                  <th>Department</th>
                  <th>Signed up</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const draft = draftFor(row);
                  const busy = busyId === row.id;
                  return (
                    <tr key={row.id}>
                      <td>
                        <div className="who">
                          <Avatar name={row.full_name} photoUrl={row.photo_url} />
                          <div>
                            <div>{row.full_name}</div>
                            <small style={{ color: "var(--mu)" }}>{row.email || "—"}</small>
                          </div>
                        </div>
                      </td>
                      <td>{row.school_id}</td>
                      <td>
                        <select
                          aria-label={`Role for ${row.full_name}`}
                          value={draft.role}
                          onChange={(event) =>
                            setDraft(row, { role: event.target.value })
                          }
                        >
                          {ROLES.map((role) => (
                            <option key={role.value} value={role.value}>
                              {role.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <select
                          aria-label={`Department for ${row.full_name}`}
                          value={draft.programId}
                          onChange={(event) =>
                            setDraft(row, { programId: event.target.value })
                          }
                        >
                          <option value="">Choose…</option>
                          {programs.map((program) => (
                            <option key={program.id} value={program.id}>
                              {program.code}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td style={{ color: "var(--mu)", fontSize: 13 }}>
                        {signedUpLabel(row.created_at)}
                      </td>
                      <td>
                        <span style={{ display: "inline-flex", gap: 8 }}>
                          <button
                            type="button"
                            className="btn p success"
                            style={{ padding: "6px 12px", fontSize: 12 }}
                            onClick={() => decide(row, true)}
                            disabled={busy}
                          >
                            {busy ? "Working…" : "Approve"}
                          </button>
                          <button
                            type="button"
                            className="btn danger"
                            style={{ padding: "6px 12px", fontSize: 12 }}
                            onClick={() => decide(row, false)}
                            disabled={busy}
                          >
                            Reject
                          </button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {requestsEnabled && (
        <div className="card">
          <div className="row" style={{ marginBottom: 16 }}>
            <div>
              <h2 style={{ fontWeight: 700, fontSize: 15 }}>Organizer requests</h2>
              <p style={{ margin: 0, color: "var(--mu)", fontSize: 13 }}>
                Students asking to run the scanner for one event. Approving keeps their
                student account and adds gatekeeper access until an hour after the event.
              </p>
            </div>
          </div>

          {loading ? (
            <p style={{ margin: 0, color: "var(--mu)" }}>Loading requests…</p>
          ) : requests.length === 0 ? (
            <p style={{ margin: 0, color: "var(--mu)" }}>
              No organizer requests right now.
            </p>
          ) : (
            <div className="tw">
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Event</th>
                    <th>Note</th>
                    <th>Requested</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {requests.map((request) => {
                    const busy = requestBusyId === request.id;
                    const student = request.profile;
                    const event = request.event;
                    const studentMeta = [student?.school_id, student?.program?.code]
                      .filter(Boolean)
                      .join(" · ");
                    const eventMeta = [event?.venue, event?.event_date]
                      .filter(Boolean)
                      .join(" · ");

                    return (
                      <tr key={request.id}>
                        <td>
                          <div className="who">
                            <Avatar
                              name={student?.full_name}
                              photoUrl={student?.photo_url}
                            />
                            <div>
                              <div>{student?.full_name || "Unknown student"}</div>
                              <small style={{ color: "var(--mu)" }}>
                                {studentMeta || "—"}
                              </small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div>{event?.name || "Event removed"}</div>
                          <small style={{ color: "var(--mu)" }}>
                            {eventMeta || "—"}
                          </small>
                        </td>
                        <td
                          style={{
                            maxWidth: 220,
                            color: "var(--mu)",
                            fontSize: 13,
                          }}
                        >
                          {request.note || "—"}
                        </td>
                        <td style={{ color: "var(--mu)", fontSize: 13 }}>
                          {signedUpLabel(request.created_at)}
                        </td>
                        <td>
                          <span style={{ display: "inline-flex", gap: 8 }}>
                            <button
                              type="button"
                              className="btn p success"
                              style={{ padding: "6px 12px", fontSize: 12 }}
                              onClick={() => decideRequest(request, true)}
                              disabled={busy}
                            >
                              {busy ? "Working…" : "Approve"}
                            </button>
                            <button
                              type="button"
                              className="btn danger"
                              style={{ padding: "6px 12px", fontSize: 12 }}
                              onClick={() => decideRequest(request, false)}
                              disabled={busy}
                            >
                              Decline
                            </button>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="card">
        <h2>What happens next</h2>
        <p style={{ marginBottom: 0 }}>
          Approving turns the account on straight away. Rejecting deletes it, so the
          person can sign up again with the same school ID. Approved accounts are managed
          from <strong>Students</strong>.
        </p>
      </div>

      {confirmVisible && (
        <div
          className="modal-overlay"
          onClick={closeAcceptDialog}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 999,
          }}
        >
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#fff",
              borderRadius: 12,
              padding: 24,
              maxWidth: 420,
              width: "90%",
            }}
          >
            <h4 style={{ margin: "0 0 12px", fontSize: 18 }}>Are you sure?</h4>
            <p style={{ margin: "0 0 20px", color: "var(--dark)" }}>
              Approve all {rows.length} pending account{
                rows.length !== 1 ? "s" : ""
              }?
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                className="btn"
                onClick={closeAcceptDialog}
                disabled={acceptAllBusy}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn"
                style={{ background: "#28a745", color: "#fff" }}
                onClick={confirmAcceptAll}
                disabled={acceptAllBusy}
              >
                {acceptAllBusy ? "Accepting…" : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
