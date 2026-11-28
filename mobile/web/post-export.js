/**
 * Post-export script: makes the Expo web build a proper installable PWA.
 *
 * Run via: npm run build:web
 * (which runs `expo export -p web` and then this script)
 *
 * It:
 *   1. Injects Apple PWA meta tags + manifest link into the generated index.html
 *      (idempotent — safe to run on top of a fresh export)
 *   2. Copies the app icons into dist/
 *   3. Writes manifest.webmanifest
 *   4. Writes _redirects so SPA deep links don't 404 on static hosts (Netlify)
 */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const dist = path.join(root, "dist");
const htmlPath = path.join(dist, "index.html");

if (!fs.existsSync(htmlPath)) {
  console.error("dist/index.html not found — run `npx expo export -p web` first.");
  process.exit(1);
}

let html = fs.readFileSync(htmlPath, "utf8");

const pwaTags = [
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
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

// Icons: expo export does not copy arbitrary static assets, so copy them manually.
const assetsDir = path.join(dist, "assets");
fs.mkdirSync(assetsDir, { recursive: true });
fs.copyFileSync(path.join(root, "assets/icon.png"), path.join(assetsDir, "icon.png"));
fs.copyFileSync(path.join(root, "assets/favicon.png"), path.join(assetsDir, "favicon.png"));
console.log("✓ Copied icon.png + favicon.png into dist/assets/");

// Web app manifest.
const manifest = {
  name: "Scanly",
  short_name: "Scanly",
  description: "Dynamic QR attendance system for LCCB",
  start_url: "/",
  scope: "/",
  display: "standalone",
  orientation: "portrait",
  background_color: "#0f172a",
  theme_color: "#0f172a",
  icons: [
    { src: "/assets/icon.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/assets/icon.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
  ],
};
fs.writeFileSync(path.join(dist, "manifest.webmanifest"), JSON.stringify(manifest, null, 2));
console.log("✓ Wrote dist/manifest.webmanifest");

// Netlify SPA rewrites so deep links and refreshes load the app.
fs.writeFileSync(path.join(dist, "_redirects"), "/*    /index.html   200\n");
console.log("✓ Wrote dist/_redirects (SPA rewrites)");

console.log("\n🎉 PWA build ready. Drag the `mobile/dist` folder to Netlify to deploy.");
