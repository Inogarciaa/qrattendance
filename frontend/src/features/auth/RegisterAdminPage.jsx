import { useState } from "react";
import Field from "../../components/ui/Field";
import Icon from "../../components/ui/Icon";
import { registerAdmin } from "../../lib/api";
import {
  startGoogleAdminSignup,
  supabaseConfigured,
} from "../../lib/supabase";

export default function RegisterAdminPage({ onNavigate, googleSignup }) {
  const [form, setForm] = useState({ full_name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);

  const done = success || googleSignup?.status === "done";
  const working = googleSignup?.status === "working";
  const googleError =
    googleSignup?.status === "error" ? googleSignup.message : "";

  const update = (key) => (event) => {
    setForm({ ...form, [key]: event.target.value });
    setError("");
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.full_name.trim() || !form.email.trim() || !form.password) {
      setError("Please fill in all fields.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      await registerAdmin(form);
      setSuccess(true);
    } catch (err) {
      setError(err.message || "Could not register admin.");
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError("");
    if (!supabaseConfigured) {
      setError(
        "Google sign-up isn't configured in this build. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY."
      );
      return;
    }

    setBusy(true);
    try {
      // On success the browser leaves for Google, so `busy` stays set.
      await startGoogleAdminSignup();
    } catch (err) {
      setBusy(false);
      setError(err.message || "Could not start Google sign-up.");
    }
  };

  return (
    <div className="modal-overlay" onClick={() => onNavigate("Login")}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Register as Admin</h2>
          <p>
            {done
              ? "Request submitted! A superadmin will review your account."
              : working
                ? "Finishing your Google sign-up…"
                : "Fill in your details to request access."}
          </p>
        </div>

        {working ? (
          <p style={{ color: "var(--text-muted)", lineHeight: 1.6 }}>
            Connecting your Google account. This only takes a moment.
          </p>
        ) : done ? (
          <button
            type="button"
            className="btn p"
            onClick={() => onNavigate("Login")}
          >
            Back to Login
          </button>
        ) : (
          <form onSubmit={submit} noValidate>
            <Field id="reg-name" label="Full Name">
              <input
                id="reg-name"
                type="text"
                placeholder="Enter your Name"
                value={form.full_name}
                onChange={update("full_name")}
              />
            </Field>
            <Field id="reg-email" label="Email">
              <input
                id="reg-email"
                type="email"
                placeholder="Enter your Email"
                value={form.email}
                onChange={update("email")}
              />
            </Field>
            <Field id="reg-password" label="Password">
              <input
                id="reg-password"
                type="password"
                placeholder="••••••••"
                value={form.password}
                onChange={update("password")}
              />
            </Field>

            {(error || googleError) && (
              <div className="login-error" role="alert" style={{ marginBottom: 16 }}>
                <Icon name="inf" />
                <span>{error || googleError}</span>
              </div>
            )}

            <div className="form-actions">
              <button
                type="button"
                className="btn secondary"
                onClick={() => onNavigate("Login")}
              >
                Cancel
              </button>
              <button type="submit" className="btn p" disabled={busy}>
                {busy ? "Registering…" : "Register"}
              </button>
            </div>

            <div style={{ display: "flex", alignItems: "center", margin: "20px 0 16px", color: "var(--text-muted)", fontSize: 13 }}>
              <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
              <span style={{ padding: "0 12px" }}>or</span>
              <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
            </div>

            <button
              type="button"
              className="btn secondary"
              style={{ display: "flex", alignItems: "center", gap: 10 }}
              onClick={handleGoogle}
              disabled={busy}
            >
              <svg width="18" height="18" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.13 0-5.78-2.11-6.73-4.96H1.18v3.15C3.15 21.32 7.21 24 12 24z" />
                <path fill="#FBBC05" d="M5.27 14.24c-.25-.72-.38-1.49-.38-2.24s.13-1.52.38-2.24V6.6H1.18C.43 8.12 0 9.83 0 12s.43 3.88 1.18 5.4l4.09-3.16z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.21 0 3.15 2.68 1.18 6.6l4.09 3.15c.95-2.85 3.6-4.96 6.73-4.96z" />
              </svg>
              <span>{busy ? "Opening Google…" : "Continue with Google"}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
