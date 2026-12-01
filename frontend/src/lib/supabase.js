/**
 * Supabase client used only for the Google sign-up handshake.
 *
 * Every other request goes through the Express API. The publishable (anon) key
 * is safe to ship in the browser bundle; the service-role key stays on the
 * server. The library is imported lazily so the dashboard bundle stays small.
 */
const url = import.meta.env.VITE_SUPABASE_URL || "";
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || "";

export const supabaseConfigured = Boolean(url && anonKey);

let clientPromise = null;

/**
 * Lazily creates the browser Supabase client. Exported so the notification
 * subscriber can authenticate it with the API session and read Realtime rows
 * through RLS.
 */
export function getClient() {
  if (!supabaseConfigured) return Promise.resolve(null);
  if (!clientPromise) {
    clientPromise = import("@supabase/supabase-js").then(({ createClient }) =>
      createClient(url, anonKey, {
        auth: {
          // PKCE keeps the token exchange in the browser instead of the URL.
          flowType: "pkce",
          detectSessionInUrl: true,
          persistSession: true,
          // The API client owns refresh-token rotation (single use tokens).
          // Letting this client refresh too would invalidate the stored session.
          autoRefreshToken: false,
        },
      })
    );
  }
  return clientPromise;
}

/** Remembers that the Google redirect is for an admin request, not a login. */
const PENDING_KEY = "lacoqr.adminGooglePending";

export function markPendingAdminGoogle() {
  localStorage.setItem(PENDING_KEY, "1");
}

export function hasPendingAdminGoogle() {
  return localStorage.getItem(PENDING_KEY) === "1";
}

export function clearPendingAdminGoogle() {
  localStorage.removeItem(PENDING_KEY);
}

/** Starts the Google handshake and sends the browser to Google. */
export async function startGoogleAdminSignup() {
  const client = await getClient();
  if (!client) {
    throw new Error(
      "Google sign-up is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY."
    );
  }
  markPendingAdminGoogle();
  const { error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.origin },
  });
  if (error) {
    clearPendingAdminGoogle();
    throw error;
  }
}

/**
 * Reads the session Supabase created after the Google redirect.
 * Returns the access token, or null when the redirect did not finish.
 */
export async function readGoogleSessionToken() {
  const client = await getClient();
  if (!client) return null;

  // Supabase exchanges the OAuth code during client initialisation; give it a
  // short window to finish before declaring the redirect incomplete.
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const { data } = await client.auth.getSession();
    if (data?.session?.access_token) return data.session.access_token;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return null;
}

/** Clears the temporary Supabase session once the request is recorded. */
export async function clearGoogleSession() {
  const client = await getClient();
  if (!client) return;
  try {
    await client.auth.signOut();
  } catch {
    // A failed sign-out must not hide a successful admin request.
  }
}
