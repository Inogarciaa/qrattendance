import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import Icon from "../../components/ui/Icon";
import { fetchEvent, issueDisplayToken } from "../../lib/api";
import { formatTime, toMinutes } from "../../lib/format";

const EVENT_QR_PREFIX = "LQ-EVT";
const FALLBACK_WINDOW = 30;
const WAIT_POLL_MS = 15000;

function dateLabel(value) {
  if (!value) return "";
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-PH", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function timeLabel(value) {
  if (!value) return "";
  if (/^\d{1,2}:\d{2}/.test(value)) return formatTime(toMinutes(value.slice(0, 5)));
  return value;
}

/**
 * Full-screen projector view for self-service and dual-mode events. It is its
 * own document route (/display/<event id>) so the venue screen never shows the
 * admin sidebar, and it keeps a rotating 30-second token alive on its own.
 */
export default function DisplayTerminalPage({ eventId }) {
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [token, setToken] = useState(null);
  const [qr, setQr] = useState("");
  const [tokenError, setTokenError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const busy = useRef(false);

  const loadEvent = useCallback(async () => {
    try {
      const data = await fetchEvent(eventId);
      setEvent(data.event);
      setError("");
    } catch (err) {
      setError(
        err.status === 401
          ? "Sign in to the Scanly dashboard in this browser, then reopen this display link."
          : err.status === 403
            ? "This account is not assigned to the event. Ask an admin to add you as an organizer."
            : err.message || "Could not load this event."
      );
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    loadEvent();
  }, [loadEvent]);

  const live = Boolean(event?.live);

  // Keep re-reading the event: the screen flips to the QR by itself when the
  // window opens and returns to standby when the window ends.
  useEffect(() => {
    const timer = setInterval(loadEvent, WAIT_POLL_MS);
    return () => clearInterval(timer);
  }, [loadEvent]);

  const retryTimer = useRef(null);

  const refreshToken = useCallback(async function refresh() {
    if (busy.current) return;
    busy.current = true;
    try {
      const next = await issueDisplayToken(eventId);
      const payload = `${EVENT_QR_PREFIX}:${eventId}:${next.token}`;
      const dataUrl = await QRCode.toDataURL(payload, {
        width: 760,
        margin: 1,
        errorCorrectionLevel: "M",
        color: { dark: "#0f172a", light: "#ffffff" },
      });
      if (retryTimer.current) {
        clearTimeout(retryTimer.current);
        retryTimer.current = null;
      }
      setToken(next);
      setQr(dataUrl);
      setTokenError("");
    } catch (err) {
      const message =
        err.status === 401
          ? "Your dashboard session expired. Reload this page and sign in again."
          : err.status === 403
            ? "Only admins and the organizers assigned to this event can show its QR."
            : err.message || "Could not create a display token.";
      setTokenError(message);
      // Transient failures (offline, API restart) recover on their own; auth
      // failures need a person, so retrying would just spam the console.
      if (err.status !== 401 && err.status !== 403) {
        retryTimer.current = setTimeout(refresh, 5000);
      }
    } finally {
      busy.current = false;
    }
  }, [eventId]);

  useEffect(
    () => () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
    },
    []
  );

  // Only mint tokens while the event is inside its live window. Outside it the
  // server would accept the token but every student scan would be rejected.
  useEffect(() => {
    if (!live) return undefined;
    refreshToken();
    return undefined;
  }, [live, refreshToken]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  const windowSeconds = token?.window_seconds || FALLBACK_WINDOW;
  const expiresAt = token ? new Date(token.expires_at).getTime() : 0;
  const secondsLeft =
    token && Number.isFinite(expiresAt)
      ? Math.max(0, Math.ceil((expiresAt - now) / 1000))
      : 0;
  const progress = token ? Math.max(0, Math.min(1, secondsLeft / windowSeconds)) : 0;

  useEffect(() => {
    if (!live || !token || secondsLeft > 1) return;
    refreshToken();
  }, [live, token, secondsLeft, refreshToken]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
    } else {
      document.documentElement.requestFullscreen?.();
    }
  };

  return (
    <div className="display-page">
      <header className="display-top">
        <div className="display-brand">
          <span className="logo">
            <img src="/scanly-mark.png" alt="" width="34" height="34" />
          </span>
          <div>
            <b>Scanly</b>
            <small>Live check-in display</small>
          </div>
        </div>
        <div className="display-actions">
          <button type="button" className="display-btn" onClick={toggleFullscreen}>
            <Icon name="mon" /> Fullscreen
          </button>
          <a className="display-btn" href="/">
            <Icon name="out" /> Back to dashboard
          </a>
        </div>
      </header>

      <main className="display-main">
        {loading ? (
          <div className="display-state">
            <span className="display-spinner" />
            <p>Loading event…</p>
          </div>
        ) : error ? (
          <div className="display-state">
            <Icon name="inf" />
            <h1>Display unavailable</h1>
            <p>{error}</p>
            <button type="button" className="display-btn" onClick={loadEvent}>
              <Icon name="refresh" /> Try again
            </button>
          </div>
        ) : (
          <>
            <div className={"display-pill" + (live ? " live" : "")}>
              {live ? (
                <>
                  <span className="live-dot" /> LIVE NOW
                </>
              ) : (
                <>
                  <Icon name="cal" /> NOT STARTED
                </>
              )}
            </div>

            <h1 className="display-event-name">{event?.name || "Untitled event"}</h1>
            <p className="display-event-meta">
              {[event?.venue, dateLabel(event?.event_date)].filter(Boolean).join(" · ")}
            </p>
            <p className="display-event-meta">
              {timeLabel(event?.start_time)} – {timeLabel(event?.end_time)}
            </p>

            {!live ? (
              <div className="display-standby">
                <Icon name="mon" />
                <h2>Waiting for the event to go live</h2>
                <p>
                  This screen will show the rotating check-in QR automatically when
                  the event starts. Leave it open on the projector or TV.
                </p>
              </div>
            ) : tokenError ? (
              <div className="display-standby">
                <Icon name="inf" />
                <h2>Could not load the QR</h2>
                <p>{tokenError}</p>
                <button type="button" className="display-btn" onClick={refreshToken}>
                  <Icon name="refresh" /> Try again
                </button>
              </div>
            ) : qr ? (
              <>
                <div className="display-qr-card">
                  <img src={qr} alt={`Check-in QR for ${event?.name || "this event"}`} />
                </div>
                <p className="display-scan-hint">Scan with the Scanly app to check in</p>
                <div className="display-countdown" aria-live="off">
                  <div className="display-countdown-bar">
                    <span style={{ width: `${Math.round(progress * 100)}%` }} />
                  </div>
                  <span className="display-countdown-text">
                    New code in {secondsLeft}s
                  </span>
                </div>
              </>
            ) : (
              <div className="display-state">
                <span className="display-spinner" />
                <p>Creating the first QR…</p>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
