/* Builds a strictly allowlisted ./dist static assets directory for Cloudflare Workers.
 * Guarantees server.js, data/, .env, package.json, and .git/ can NEVER be uploaded as static assets.
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");

const ALLOWED_STATIC_FILES = [
  "index.html",
  "mobile.html",
  "styles/tokens.css",
  "styles/main.css",
  "js/prompts.js",
  "js/audio.js",
  "js/harbor.js",
  "js/keepsake.js",
  "js/app.js",
  "js/mobile-frame.js"
];

const OPTIONAL_STATIC_FILES = ["favicon.ico"];

const HTML_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https://cdn-images.dzcdn.net https://e-cdns-images.dzcdn.net https://i.ytimg.com https://i.scdn.co https://*.scdn.co https://*.spotifycdn.com https://*.mzstatic.com",
  "media-src 'self' https://*.dzcdn.net https://*.deezer.com https://*.mzstatic.com",
  "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://open.spotify.com",
  "connect-src 'self' wss: ws:",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'"
].join("; ");

const HEADERS_FILE = `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()

/
  Content-Security-Policy: ${HTML_CSP}
  Cache-Control: public, max-age=0, must-revalidate

/index.html
  Content-Security-Policy: ${HTML_CSP}
  Cache-Control: public, max-age=0, must-revalidate

/mobile
  Content-Security-Policy: ${HTML_CSP}
  Cache-Control: public, max-age=0, must-revalidate

/mobile.html
  Content-Security-Policy: ${HTML_CSP}
  Cache-Control: public, max-age=0, must-revalidate
`;

fs.mkdirSync(DIST, { recursive: true });

const expectedFiles = new Set(["_headers"]);
let copied = 0;
for (const rel of ALLOWED_STATIC_FILES) {
  const src = path.join(ROOT, rel);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required public asset: ${rel}`);
  }
  const dest = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  expectedFiles.add(rel.replace(/\\/g, "/"));
  copied += 1;
}

for (const rel of OPTIONAL_STATIC_FILES) {
  const src = path.join(ROOT, rel);
  if (fs.existsSync(src)) {
    const dest = path.join(DIST, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    expectedFiles.add(rel.replace(/\\/g, "/"));
    copied += 1;
  }
}

fs.writeFileSync(path.join(DIST, "_headers"), HEADERS_FILE, "utf8");

// Prune any stale non-allowlisted files inside ./dist without removing ./dist itself (Windows-safe)
function pruneExtras(dir, relPrefix = "") {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      pruneExtras(full, rel);
    } else if (!expectedFiles.has(rel)) {
      try {
        fs.unlinkSync(full);
      } catch (_) {}
    }
  }
}
pruneExtras(DIST);

console.log(`Built ${copied} allowlisted static assets + _headers into ./dist`);
