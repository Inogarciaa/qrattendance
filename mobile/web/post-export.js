/**
 * Post-export script: turns the Expo web build into an installable,
 * offline-capable PWA.
 *
 * Run via: npm run build:web
 * (which runs `expo export -p web` and then this script)
 *
 * It:
 *   1. Injects Apple/Chrome PWA meta tags + the manifest link into the
 *      generated index.html (idempotent — safe to run on top of a fresh export)
 *   2. Copies the app icons into dist/
 *   3. Writes manifest.webmanifest
 *   4. Writes _redirects (Netlify convenience) — Firebase Hosting uses the
 *      rewrites in firebase.json instead
 *   5. Generates sw.js with a precache list of the build output so the app
 *      shell, route chunks, icons and fonts load offline
 *   6. Injects the service-worker registration into index.html
 */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const dist = path.join(root, "dist");
const htmlPath = path.join(dist, "index.html");

if (!fs.existsSync(htmlPath)) {
  console.error("dist/index.html not found — run `npx expo export -p web` first.");
  process.exit(1);
}

// ---------------------------------------------------------------------------
// 1. PWA meta tags
// ---------------------------------------------------------------------------
let html = fs.readFileSync(htmlPath, "utf8");

const pwaTags = [
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
  '<meta name="mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />',
  '<meta name="apple-mobile-web-app-title" content="Scanly" />',
  '<meta name="theme-color" content="#0f172a" />',
  '<meta name="description" content="Dynamic QR attendance system for LCCB" />',
  '<link rel="apple-touch-icon" href="/assets/icon.png" />',
  '<link rel="manifest" href="/manifest.webmanifest" />',
].join("\n    ");

if (!html.includes("apple-mobile-web-app-capable")) {
  html = html.replace("</head>", `    ${pwaTags}\n  </head>`);
  fs.writeFileSync(htmlPath, html);
  console.log("✓ Injected PWA meta tags into dist/index.html");
} else {
  console.log("✓ PWA meta tags already present");
}

// Sanity check: the JS bundle script tags must be there or the page is blank.
if (!/<script[^>]*src="\/_expo\//.test(html)) {
  console.error("✗ ERROR: no _expo script tags found in index.html — app will render blank!");
  process.exit(1);
}
console.log("✓ JS bundle script tags present");

// ---------------------------------------------------------------------------
// 2. Icons
// ---------------------------------------------------------------------------
const assetsDir = path.join(dist, "assets");
fs.mkdirSync(assetsDir, { recursive: true });
fs.copyFileSync(path.join(root, "assets/icon.png"), path.join(assetsDir, "icon.png"));
fs.copyFileSync(path.join(root, "assets/favicon.png"), path.join(assetsDir, "favicon.png"));
console.log("✓ Copied icon.png + favicon.png into dist/assets/");

// ---------------------------------------------------------------------------
// 3. Web app manifest
// ---------------------------------------------------------------------------
const manifest = {
  id: "/",
  name: "Scanly",
  short_name: "Scanly",
  description: "Dynamic QR attendance system for LCCB",
  lang: "en",
  start_url: "/",
  scope: "/",
  display: "standalone",
  orientation: "portrait",
  background_color: "#0f172a",
  theme_color: "#0f172a",
  categories: ["education", "productivity"],
  icons: [
    { src: "/assets/icon.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/assets/icon.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
  ],
};
fs.writeFileSync(path.join(dist, "manifest.webmanifest"), JSON.stringify(manifest, null, 2));
console.log("✓ Wrote dist/manifest.webmanifest");

// ---------------------------------------------------------------------------
// 4. Netlify SPA rewrites (kept for convenience; Firebase uses firebase.json)
// ---------------------------------------------------------------------------
fs.writeFileSync(path.join(dist, "_redirects"), "/*    /index.html   200\n");
console.log("✓ Wrote dist/_redirects (SPA rewrites)");

// ---------------------------------------------------------------------------
// 5. Runtime API URL
//
// The JS bundle also has EXPO_PUBLIC_API_URL inlined, but the hosted page reads
// window.__SCANLY_API_URL__ first (src/api/client.js). That lets a hosting-only
// deploy repoint the PWA without rebuilding, and keeps the value visible in one
// place in dist/index.html.
// ---------------------------------------------------------------------------
function readEnvValue(name) {
  if (process.env[name]) return process.env[name];
  const envPath = path.join(root, ".env");
  if (!fs.existsSync(envPath)) return "";
  const line = fs
    .readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .find((entry) => entry.trim().startsWith(`${name}=`));
  return line
    ? line.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")
    : "";
}

const apiUrl = readEnvValue("EXPO_PUBLIC_API_URL").trim();

if (apiUrl) {
  const runtimeTag = `<script>window.__SCANLY_API_URL__ = ${JSON.stringify(apiUrl)};</script>`;
  if (!html.includes("__SCANLY_API_URL__")) {
    html = html.replace("</head>", `    ${runtimeTag}\n  </head>`);
    fs.writeFileSync(htmlPath, html);
    console.log(`✓ Injected runtime API URL (${apiUrl})`);
  } else {
    console.log("✓ Runtime API URL already present");
  }
} else {
  console.warn("! EXPO_PUBLIC_API_URL is empty — the PWA will fall back to localhost.");
}

// ---------------------------------------------------------------------------
// 6. Service worker with a precache list of the build output
// ---------------------------------------------------------------------------
function walk(dir, base = "") {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...walk(path.join(dir, entry.name), rel));
    else files.push(rel);
  }
  return files;
}

// Native Hermes bundles (.hbc) are dead weight in a browser cache; the SW
// itself, the Netlify redirect file and Expo metadata are not app content.
const EXCLUDE = [
  /^sw\.js$/,
  /^_redirects$/,
  /^metadata\.json$/,
  /^_expo\/static\/js\/(android|ios)\//,
];

const buildFiles = walk(dist).filter((rel) => !EXCLUDE.some((re) => re.test(rel)));

// "/" is the app shell (index.html); everything else is served from its path.
const precacheUrls = buildFiles
  .map((rel) => (rel === "index.html" ? "/" : `/${rel}`))
  .sort();

// New cache name on every build that changes any file name or size, so a
// deploy never serves a mix of old chunks and a new shell.
const version = crypto
  .createHash("sha1")
  .update(buildFiles.map((rel) => `${rel}:${fs.statSync(path.join(dist, rel)).size}`).join("|"))
  .digest("hex")
  .slice(0, 12);

const cacheName = `scanly-pwa-${version}`;

const serviceWorker = `/* Scanly PWA service worker — generated by mobile/web/post-export.js.
 * Do not edit dist/sw.js by hand; rebuild with \`npm run build:web\`. */
const CACHE = ${JSON.stringify(cacheName)};
const PRECACHE = ${JSON.stringify(precacheUrls, null, 2)};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // allSettled: one failed asset must not abort the whole install.
      .then((cache) => Promise.allSettled(PRECACHE.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Only same-origin content. The API (Express) and Supabase are different
  // origins, so they stay network-only — never cached, never stale.
  if (url.origin !== self.location.origin) return;

  // Navigations: network first, cached app shell offline.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/")));
    return;
  }

  // Hashed build output and static assets: cache first, then network.
  if (url.pathname.startsWith("/_expo/static/") || url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
      )
    );
    return;
  }

  // Everything else same-origin: network, then cache if it was precached.
  event.respondWith(fetch(request).catch(() => caches.match(request)));
});
`;

fs.writeFileSync(path.join(dist, "sw.js"), serviceWorker);
console.log(`✓ Wrote dist/sw.js (cache ${cacheName}, ${precacheUrls.length} precached URLs)`);

// ---------------------------------------------------------------------------
// 7. Register the service worker from index.html
// ---------------------------------------------------------------------------
const registration = `<script>
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", function () {
        navigator.serviceWorker.register("/sw.js").catch(function () {});
      });
    }
  </script>`;

if (!html.includes('navigator.serviceWorker.register("/sw.js")')) {
  html = html.replace("</body>", `    ${registration}\n  </body>`);
  fs.writeFileSync(htmlPath, html);
  console.log("✓ Injected service-worker registration into dist/index.html");
} else {
  console.log("✓ Service-worker registration already present");
}

console.log("\n🎉 PWA build ready in mobile/dist.");
console.log("   Deploy: npx firebase-tools deploy --only hosting  (project: lccb-scanly)");
