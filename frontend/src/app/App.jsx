import { useEffect, useRef, useState } from "react";
import Icon from "../components/ui/Icon";

import ArchivePage from "../features/archive/ArchivePage";
import ActivityPage from "../features/activity/ActivityPage";
import CreateEventPage from "../features/events/CreateEventPage";
import DashboardPage from "../features/dashboard/DashboardPage";
import DisplayTerminalPage from "../features/display/DisplayTerminalPage";
import ApprovalsPage from "../features/approvals/ApprovalsPage";
import EventHistoryPage from "../features/events/EventHistoryPage";
import LoginPage from "../features/auth/LoginPage";
import RegisterAdminPage from "../features/auth/RegisterAdminPage";
import SearchOrganizersPage from "../features/organizers/SearchOrganizersPage";
import ReportsPage from "../features/reports/ReportsPage";
import SearchStudentsPage from "../features/students/SearchStudentsPage";
import SettingsPage from "../features/settings/SettingsPage";
import {
  clearSession,
  fetchMe,
  loadSession,
  registerAdminWithGoogle,
  fetchNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from "../lib/api";
import {
  clearGoogleSession,
  clearPendingAdminGoogle,
  hasPendingAdminGoogle,
  readGoogleSessionToken,
} from "../lib/supabase";

const MAIN_NAV = [
  { label: "Dashboard", icon: "grid" },
  { label: "Reports", icon: "rep" },
  { label: "History", icon: "hist" },
  { label: "Create Event", icon: "cal" },
  { label: "Students", icon: "usr" },
  { label: "Organizers", icon: "uc" },
  { label: "Approvals", icon: "chk" },
  { label: "Archive", icon: "arc", superadminOnly: true },
  { label: "Activity", icon: "mon", superadminOnly: true },
];

const GENERAL_NAV = [
  { label: "Settings", icon: "set" },
];

function NotificationDropdown({ notifications, unreadCount, onMarkRead, onMarkAllRead, onClose }) {
  if (notifications.length === 0) {
    return (
      <div className="notif-dropdown empty">
        <Icon name="bel" className="empty-icon" />
        <p>No notifications</p>
      </div>
    );
  }

  return (
    <div className="notif-dropdown">
      <div className="notif-header">
        <h3>Notifications</h3>
        {unreadCount > 0 && (
          <button
            type="button"
            className="btn sm"
            onClick={onMarkAllRead}
            aria-label="Mark all as read"
          >
            Mark all read
          </button>
        )}
      </div>
      <div className="notif-list">
        {notifications.map((n) => (
          <button
            key={n.id}
            type="button"
            className={`notif-item${!n.is_read ? " unread" : ""}`}
            onClick={() => {
              if (!n.is_read) onMarkRead(n.id);
              onClose();
            }}
          >
            <div className="notif-content">
              <p className="notif-message">{n.message}</p>
              <span className="notif-time">
                {new Date(n.created_at).toLocaleString(undefined, {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </div>
            {!n.is_read && <span className="notif-dot" aria-hidden="true" />}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(() => loadSession());
  const [user, setUser] = useState(() => loadSession()?.user ?? null);
  const [checkingSession, setCheckingSession] = useState(Boolean(loadSession()));
  const [page, setPage] = useState("Dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [googleSignup, setGoogleSignup] = useState(() =>
    hasPendingAdminGoogle() ? { status: "working" } : null
  );
  const googleAttempted = useRef(false);
  const [notifications, setNotifications] = useState([]);
  // The badge is always derived, so every update path (initial fetch, Realtime,
  // mark-read) agrees without a second source of truth.
  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const [notifDropdownOpen, setNotifDropdownOpen] = useState(false);
  const notifDropdownRef = useRef(null);

  // Finishes the Google admin request after the OAuth redirect comes back.
  useEffect(() => {
    if (!hasPendingAdminGoogle() || googleAttempted.current) return undefined;
    googleAttempted.current = true;
    setPage("RegisterAdmin");

    let cancelled = false;
    (async () => {
      try {
        const token = await readGoogleSessionToken();
        if (!token) {
          throw new Error("Google did not finish signing you in. Please try again.");
        }
        await registerAdminWithGoogle(token);
        await clearGoogleSession();
        clearPendingAdminGoogle();
        if (!cancelled) setGoogleSignup({ status: "done" });
      } catch (err) {
        clearPendingAdminGoogle();
        if (!cancelled) {
          setGoogleSignup({
            status: "error",
            message: err.message || "Could not finish Google sign-up.",
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!toastMessage) return undefined;
    const timer = setTimeout(() => setToastMessage(""), 3500);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  // The API client rotates the Supabase session on demand (single-use refresh
  // tokens). Mirror the new session here so the Realtime socket and the shell
  // keep using the freshest token instead of expiring after an hour.
  useEffect(() => {
    const onSessionChanged = (event) => {
      const next = event.detail;
      if (!next) return;
      setSession(next);
      if (next.user) setUser(next.user);
    };
    window.addEventListener("lacoqr:session-changed", onSessionChanged);
    return () => window.removeEventListener("lacoqr:session-changed", onSessionChanged);
  }, []);

  useEffect(() => {
    if (!session?.access_token) {
      setCheckingSession(false);
      return;
    }

    let cancelled = false;
    fetchMe()
      .then(({ user: profile }) => {
        if (cancelled) return;
        setUser(profile);
        setSession((current) => ({ ...current, user: profile }));
      })
      .catch(() => {
        if (cancelled) return;
        clearSession();
        setSession(null);
        setUser(null);
      })
      .finally(() => {
        if (!cancelled) setCheckingSession(false);
      });

    return () => {
      cancelled = true;
    };
    // Validate the stored token once when the app starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const navigate = (nextPage) => {
    setPage(nextPage);
    setSidebarOpen(false);
  };

  // Load initial notifications
  useEffect(() => {
    const token = session?.access_token;
    if (!token) {
      setNotifications([]);
      return undefined;
    }

    let cancelled = false;
    fetchNotifications()
      .then(({ notifications: notifs }) => {
        if (!cancelled) setNotifications(notifs || []);
      })
      .catch(() => {
        if (!cancelled) setNotifications([]);
      });

    return () => {
      cancelled = true;
    };
  }, [session?.access_token]);

  // Subscribe to live notifications. Realtime enforces RLS, so the browser
  // supabase client has to carry the same user session the API issued; without
  // it auth.uid() is null and every row is filtered out. A 30s poll is kept as
  // a fallback for projects where Realtime is not enabled yet.
  useEffect(() => {
    if (!session?.access_token) return undefined;

    let subscription = null;
    let cancelled = false;

    const refresh = () => {
      fetchNotifications()
        .then(({ notifications: notifs }) => {
          if (!cancelled) setNotifications(notifs || []);
        })
        .catch(() => {});
    };

    // Start the fallback poll first: it must keep working even when the
    // Supabase client or the Realtime publication is unavailable.
    const pollTimer = setInterval(refresh, 30000);

    (async () => {
      try {
        const { supabaseConfigured, getClient } = await import("../lib/supabase");
        if (!supabaseConfigured || cancelled) return;

        const client = await getClient();
        if (!client || cancelled) return;

        if (session.refresh_token) {
          const { error } = await client.auth.setSession({
            access_token: session.access_token,
            refresh_token: session.refresh_token,
          });
          if (error && !cancelled) {
            console.warn("[notifications] realtime auth failed:", error.message);
          }
        }

        subscription = client
          .channel("notifications")
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "notifications" },
            (payload) => {
              if (cancelled) return;

              if (payload.eventType === "INSERT") {
                const newNotif = payload.new;
                // RLS already decided this row is visible to the caller.
                setNotifications((prev) =>
                  prev.some((n) => n.id === newNotif.id) ? prev : [newNotif, ...prev]
                );
              } else if (payload.eventType === "UPDATE") {
                const updatedNotif = payload.new;
                setNotifications((prev) =>
                  prev.map((n) =>
                    n.id === updatedNotif.id ? { ...n, ...updatedNotif } : n
                  )
                );
              } else if (payload.eventType === "DELETE") {
                const deletedId = payload.old.id;
                setNotifications((prev) => prev.filter((n) => n.id !== deletedId));
              }
            }
          )
          .subscribe();
      } catch (err) {
        if (!cancelled) {
          console.warn("[notifications] realtime unavailable, using polling:", err?.message || err);
        }
      }
    })();

    return () => {
      cancelled = true;
      clearInterval(pollTimer);
      if (subscription) {
        subscription.unsubscribe();
      }
    };
  }, [session?.access_token, session?.refresh_token]);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (notifDropdownRef.current && !notifDropdownRef.current.contains(event.target)) {
        setNotifDropdownOpen(false);
      }
    }
    if (notifDropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [notifDropdownOpen]);

  // Standalone projector route: /display/<event id>. It skips the dashboard
  // shell so the venue screen only shows the rotating QR.
  const displayMatch = window.location.pathname.match(
    /^\/display\/([0-9a-fA-F-]{36})\/?$/
  );
  if (displayMatch) {
    return <DisplayTerminalPage eventId={displayMatch[1]} />;
  }

  const handleLogin = (nextSession) => {
    setSession(nextSession);
    setUser(nextSession.user);
    setPage("Dashboard");
    setCheckingSession(false);
  };

  const signOut = () => {
    // Drop the Realtime session too, otherwise the next Google sign-up would
    // reuse the previous account's cached Supabase token.
    import("../lib/supabase")
      .then(({ getClient }) => getClient())
      .then((client) => client?.auth?.signOut())
      .catch(() => {});
    clearSession();
    setSession(null);
    setUser(null);
    setLogoutDialogOpen(false);
    setPage("Dashboard");
  };

  const renderNavItem = ({ label, icon }) => {
    // Calculate unread badge count for specific nav items
    let badgeCount = 0;
    if (label === "Approvals") {
      // For Approvals, we could show pending approvals count
      // For now, show notifications related to approvals
      badgeCount = notifications.filter(n => !n.is_read && n.type === "admin").length;
    } else if (label === "Activity") {
      // For Activity, show system notifications
      badgeCount = notifications.filter(n => !n.is_read && n.type === "system").length;
    }

    return (
      <button
        type="button"
        key={label}
        className={"nav" + (page === label ? " on" : "")}
        aria-current={page === label ? "page" : undefined}
        onClick={() => navigate(label)}
      >
        <Icon name={icon} />
        <span>{label}</span>
        {badgeCount > 0 && (
          <span className="nav-badge" aria-label={`${badgeCount} unread notifications`}>
            {badgeCount > 9 ? "9+" : badgeCount}
          </span>
        )}
      </button>
    );
  };

  if (!session || !user) {
    if (checkingSession) {
      return (
        <div className="app out">
          <div className="card done" style={{ padding: "36px 32px", maxWidth: 360, width: "100%" }}>
            <div className="skeleton skel-title" style={{ width: "65%", margin: "0 auto 16px" }} />
            <div className="skeleton skel-text" style={{ width: "85%", margin: "0 auto 8px" }} />
            <div className="skeleton skel-text" style={{ width: "60%", margin: "0 auto" }} />
          </div>
        </div>
      );
    }
    if (page === "RegisterAdmin") {
      return (
        <>
          <LoginPage onLogin={handleLogin} onNavigate={navigate} />
          <RegisterAdminPage onNavigate={navigate} googleSignup={googleSignup} />
        </>
      );
    }
    return <LoginPage onLogin={handleLogin} onNavigate={navigate} />;
  }

  const isSuperadmin = user.role === "superadmin";
  const isStaff = isSuperadmin || user.role === "admin";

  if (!isStaff) {
    return (
      <div className="app out">
        <div className="card done" style={{ maxWidth: 440, padding: 36 }}>
          <div className="kpi-icon" style={{ margin: "0 auto 16px", background: "var(--warning-bg)", color: "var(--warning)" }}>
            <Icon name="inf" />
          </div>
          <h2 style={{ fontSize: 19, fontWeight: 800, marginBottom: 8 }}>Staff access only</h2>
          <p style={{ margin: "0 0 20px", color: "var(--text-muted)", lineHeight: 1.6 }}>
            The web dashboard is for administrators. Students and organizers use the
            Scanly mobile app to check in and scan.
          </p>
          <button type="button" className="btn p danger" onClick={signOut}>
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const mainNav = MAIN_NAV.filter((item) => !item.superadminOnly || isSuperadmin);

  const pages = {
    Dashboard: <DashboardPage onNavigate={navigate} user={user} toast={setToastMessage} />,
    Reports: <ReportsPage toast={setToastMessage} />,
    History: <EventHistoryPage onNavigate={navigate} />,
    "Create Event": <CreateEventPage toast={setToastMessage} />,
    Students: <SearchStudentsPage user={user} toast={setToastMessage} />,
    Organizers: <SearchOrganizersPage toast={setToastMessage} />,
    Approvals: <ApprovalsPage />,
    Archive: <ArchivePage toast={setToastMessage} />,
    Activity: <ActivityPage />,
    Settings: (
      <SettingsPage
        user={{
          name: user.full_name,
          email: user.email,
          role: user.role,
        }}
        setUser={(next) =>
          setUser({ ...user, full_name: next.name, email: next.email })
        }
        toast={setToastMessage}
      />
    ),
    RegisterAdmin: (
      <RegisterAdminPage onNavigate={navigate} googleSignup={googleSignup} />
    ),
  };

  return (
    <div className="app">
      <aside className={"side" + (sidebarOpen ? " open" : "")}>
        <div className="side-top">
          <div className="brand">
            <span className="logo">
              <img src="/scanly-mark.png" alt="" width="34" height="34" />
            </span>
            <span>Scanly</span>
          </div>
          <div className="grp">Menu</div>
          {mainNav.map(renderNavItem)}
          <div className="grp">General</div>
          {GENERAL_NAV.map(renderNavItem)}
        </div>
        <div className="side-footer">
          <button
            type="button"
            className="nav"
            onClick={() => setLogoutDialogOpen(true)}
          >
            <Icon name="out" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <div
        className="main"
        onClick={() => sidebarOpen && setSidebarOpen(false)}
      >
        <header className="top">
          <button
            type="button"
            className="ib menu"
            aria-label="Open menu"
            onClick={(event) => {
              event.stopPropagation();
              setSidebarOpen(!sidebarOpen);
            }}
          >
            <Icon name="mnu" />
          </button>

          {/* Notification Bell */}
          <div className="notif-bell-wrapper" ref={notifDropdownRef}>
            <button
              type="button"
              className="ib notif-bell"
              aria-label={unreadCount > 0 ? `${unreadCount} unread notifications` : "Notifications"}
              onClick={(event) => {
                event.stopPropagation();
                setNotifDropdownOpen(!notifDropdownOpen);
              }}
            >
              <Icon name="bel" className={unreadCount > 0 ? "has-unread" : ""} />
              {unreadCount > 0 && (
                <span className="notif-badge" aria-hidden="true">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>

            {notifDropdownOpen && (
              <NotificationDropdown
                notifications={notifications}
                unreadCount={unreadCount}
                onMarkRead={async (id) => {
                  await markNotificationRead(id);
                  setNotifications((prev) =>
                    prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
                  );
                }}
                onMarkAllRead={async () => {
                  await markAllNotificationsRead();
                  setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
                }}
                onClose={() => setNotifDropdownOpen(false)}
              />
            )}
          </div>

          <div className="me">
            <span className="role-pill">{user.role}</span>
          </div>
        </header>
        <main className="content">
          <div className="inner" key={page}>
            {page === "Archive" || page === "Activity" ? (
              isSuperadmin ? pages[page] : pages.Dashboard
            ) : (
              pages[page] ?? pages.Dashboard
            )}
          </div>
        </main>
      </div>

      {logoutDialogOpen && (
        <div className="ov" onClick={() => setLogoutDialogOpen(false)}>
          <div
            className="dlg"
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="logout-title">Log out?</h2>
            <p>You will need to sign in again to manage events and attendance records.</p>
            <div className="acts">
              <button
                type="button"
                className="btn"
                onClick={() => setLogoutDialogOpen(false)}
              >
                Cancel
              </button>
              <button type="button" className="btn p danger" onClick={signOut}>
                Log out
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMessage && (
        <div className="toast" role="status" key={toastMessage}>
          <Icon name="chk" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
