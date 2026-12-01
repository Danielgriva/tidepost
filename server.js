/* Tidepost — Shared Public Harbor Server & Real-Time Sync (Zero Dependencies)
 * - Persists public lanterns in data/lanterns.json so PC, phones, and all visitors
 *   share the exact same harbor and can search everyone's messages by name.
 * - Direct shareable lantern lookup (GET /api/lanterns/:id) for sealed envelope links.
 * - Private author-only quiet whispers (verified via creator ownerToken; never exposed publicly).
 * - Persistent witness counts without broadcasting wave animations to other screens.
 * - Dedicated live music search bar (YouTube Data API v3 / Spotify Web API when configured,
 *   plus Deezer's official public Music API zero-key fallback).
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const os = require("os");

const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, "data");
const DATA_FILE = path.join(DATA_DIR, "lanterns.json");

function loadDotEnv() {
  const envPath = path.join(ROOT_DIR, ".env");
  if (!fs.existsSync(envPath)) return;
  try {
    const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch (_) {}
}

loadDotEnv();

const PORT = Number(process.env.PORT) || 8742;
const YOUTUBE_API_KEY = (process.env.YOUTUBE_API_KEY || "").trim();
const SPOTIFY_CLIENT_ID = (process.env.SPOTIFY_CLIENT_ID || "").trim();
const SPOTIFY_CLIENT_SECRET = (process.env.SPOTIFY_CLIENT_SECRET || "").trim();

const VALID_RITUALS = new Set(["keep", "unsaid", "letgo"]);
const VALID_PIGMENTS = new Set(["beeswax", "persimmon", "celadon", "plum", "seasalt"]);
const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const SP_ID_RE = /^[a-zA-Z0-9]{22}$/;
const DZ_ID_RE = /^\d{1,15}$/;

// Basic harsh-abuse filter to keep private whispers gentle
const HARSH_WORDS_RE = /\b(kill\s+yourself|kys|go\s+die)\b/i;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

const SEED_LANTERNS = [
  {
    id: "seed-1",
    ritual: "keep",
    pigment: "beeswax",
    recipient: "For a Tuesday in autumn",
    message:
      "My dad still leaves the porch light on whenever I drive home late, even though I am thirty-one and have my own keys.",
    createdAt: "2026-11-24T13:15:00.000Z",
    released: false,
    isSeed: true,
    allowWhispers: false,
    witnessCount: 3,
    song: null
  },
  {
    id: "seed-2",
    ritual: "unsaid",
    pigment: "persimmon",
    recipient: "For Grandmother",
    message:
      "I finally learned how to make your broth without calling you halfway through. It tastes almost right, except the kitchen is too quiet.",
    createdAt: "2026-11-25T15:40:00.000Z",
    released: false,
    isSeed: true,
    allowWhispers: false,
    witnessCount: 5,
    song: null
  },
  {
    id: "seed-3",
    ritual: "keep",
    pigment: "celadon",
    recipient: "",
    message:
      "The shelter cat who hid behind the washing machine for three weeks fell asleep on my shoe tonight. I did not move my foot for forty minutes.",
    createdAt: "2026-11-26T14:20:00.000Z",
    released: false,
    isSeed: true,
    allowWhispers: false,
    witnessCount: 4,
    song: null
  },
  {
    id: "seed-4",
    ritual: "unsaid",
    pigment: "seasalt",
    recipient: "For the friend I drifted from",
    message:
      "Every time it starts raining hard in the afternoon, I still think of us sharing one broken umbrella outside the train station and laughing until our ribs hurt.",
    createdAt: "2026-11-27T11:05:00.000Z",
    released: false,
    isSeed: true,
    allowWhispers: false,
    witnessCount: 2,
    song: null
  },
  {
    id: "seed-5",
    ritual: "keep",
    pigment: "plum",
    recipient: "For myself next winter",
    message:
      "You survived the hardest year of your life and still remembered to water the basil on the windowsill. That counts for more than you think.",
    createdAt: "2026-11-28T16:50:00.000Z",
    released: false,
    isSeed: true,
    allowWhispers: false,
    witnessCount: 6,
    song: null
  },
  {
    id: "seed-6",
    ritual: "unsaid",
    pigment: "beeswax",
    recipient: "For Mr. Tan from 10th grade",
    message:
      "You wrote 'keep writing, you notice things other people miss' in the margin of a paper I almost threw away. I still keep that page in a folder.",
    createdAt: "2026-11-29T12:30:00.000Z",
    released: false,
    isSeed: true,
    allowWhispers: false,
    witnessCount: 3,
    song: null
  },
  {
    id: "seed-7",
    ritual: "keep",
    pigment: "persimmon",
    recipient: "",
    message:
      "A stranger on the bus handed me a tissue without making it awkward when I was trying not to cry. I hope their tea is always the right temperature.",
    createdAt: "2026-11-30T10:12:00.000Z",
    released: false,
    isSeed: true,
    allowWhispers: false,
    witnessCount: 4,
    song: null
  }
];

// =============================================================================
// Persistent Shared Lantern Store
// =============================================================================

let lanterns = [];

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    lanterns = [...SEED_LANTERNS];
    persistStore();
    return;
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      lanterns = parsed;
    } else {
      lanterns = [...SEED_LANTERNS];
      persistStore();
    }
  } catch (err) {
    console.error("Could not read lanterns.json, re-seeding:", err.message);
    lanterns = [...SEED_LANTERNS];
    persistStore();
  }
}

function persistStore() {
  const tmpFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(lanterns, null, 2), "utf8");
  fs.renameSync(tmpFile, DATA_FILE);
}

function toPublicLantern(item) {
  // Strip private ownerHash and private author-only whispers from every public response
  const { ownerHash, whispers, ...rest } = item;
  return {
    ...rest,
    allowWhispers: item.isSeed ? false : item.allowWhispers !== false,
    witnessCount: typeof item.witnessCount === "number" ? item.witnessCount : 0
  };
}

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function verifyOwner(lantern, ownerToken) {
  return Boolean(
    lantern &&
      lantern.ownerHash &&
      ownerToken &&
      typeof ownerToken === "string" &&
      hashToken(ownerToken) === lantern.ownerHash
  );
}

// Gentle per-IP anti-spam rate limiter for whispers (max 8 per minute)
const whisperRateMap = new Map();

function checkWhisperRateLimit(ip) {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const recent = (whisperRateMap.get(ip) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= 8) {
    return false;
  }
  recent.push(now);
  whisperRateMap.set(ip, recent);
  return true;
}

// =============================================================================
// Official Music APIs: YouTube Data API v3, Spotify Web API & Deezer Public API
// =============================================================================

function isAllowedHost(urlStr, allowedSuffixes) {
  if (!urlStr || typeof urlStr !== "string") return false;
  try {
    const u = new URL(urlStr);
    if (u.protocol !== "https:") return false;
    const h = u.hostname.toLowerCase();
    return allowedSuffixes.some((s) => h === s || h.endsWith(`.${s}`));
  } catch (_) {
    return false;
  }
}

function sanitizeSong(raw) {
  if (!raw || typeof raw !== "object") return null;
  const provider =
    raw.provider === "youtube" || raw.provider === "spotify" || raw.provider === "deezer"
      ? raw.provider
      : null;
  if (!provider) return null;

  const id = String(raw.id || "").trim();
  if (provider === "youtube" && !YT_ID_RE.test(id)) return null;
  if (provider === "spotify" && !SP_ID_RE.test(id)) return null;
  if (provider === "deezer" && !DZ_ID_RE.test(id)) return null;

  const title = String(raw.title || "").trim().slice(0, 120);
  if (!title) return null;
  const artist = String(raw.artist || "").trim().slice(0, 100);
  const lyric = String(raw.lyric || "").trim().slice(0, 180);

  const artwork = isAllowedHost(raw.artwork, ["ytimg.com", "scdn.co", "spotifycdn.com", "dzcdn.net", "deezer.com"])
    ? String(raw.artwork).slice(0, 400)
    : provider === "youtube"
      ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
      : "";

  const trackUrl =
    provider === "youtube"
      ? `https://www.youtube.com/watch?v=${id}`
      : provider === "spotify"
        ? `https://open.spotify.com/track/${id}`
        : `https://www.deezer.com/track/${id}`;

  return {
    provider,
    id,
    title,
    artist,
    artwork,
    trackUrl,
    lyric
  };
}

let spotifyTokenCache = { token: "", expiresAt: 0 };

async function getSpotifyAccessToken() {
  if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET) return null;
  if (spotifyTokenCache.token && Date.now() < spotifyTokenCache.expiresAt - 15000) {
    return spotifyTokenCache.token;
  }
  const creds = Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString("base64");
  const resp = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${creds}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: "grant_type=client_credentials"
  });
  if (!resp.ok) return null;
  const data = await resp.json();
  spotifyTokenCache = {
    token: data.access_token || "",
    expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000
  };
  return spotifyTokenCache.token;
}

async function searchYouTubeApi(query) {
  if (!YOUTUBE_API_KEY) return [];
  const url =
    `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&videoCategoryId=10&maxResults=6` +
    `&q=${encodeURIComponent(query)}&key=${encodeURIComponent(YOUTUBE_API_KEY)}`;
  const resp = await fetch(url);
  if (!resp.ok) return [];
  const data = await resp.json();
  return (Array.isArray(data.items) ? data.items : [])
    .map((item) => {
      const id = item && item.id && item.id.videoId;
      const sn = item && item.snippet;
      if (!id || !sn) return null;
      return sanitizeSong({
        provider: "youtube",
        id,
        title: sn.title,
        artist: sn.channelTitle || "YouTube",
        artwork: (sn.thumbnails && (sn.thumbnails.medium || sn.thumbnails.default) || {}).url || ""
      });
    })
    .filter(Boolean);
}

async function searchSpotifyApi(query) {
  const token = await getSpotifyAccessToken();
  if (!token) return [];
  const url = `https://api.spotify.com/v1/search?type=track&limit=6&q=${encodeURIComponent(query)}`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!resp.ok) return [];
  const data = await resp.json();
  const items = (data && data.tracks && data.tracks.items) || [];
  return items
    .map((track) =>
      sanitizeSong({
        provider: "spotify",
        id: track.id,
        title: track.name,
        artist: Array.isArray(track.artists) ? track.artists.map((a) => a.name).join(", ") : "Spotify",
        artwork:
          track.album && Array.isArray(track.album.images) && track.album.images.length > 0
            ? track.album.images[track.album.images.length - 1].url || track.album.images[0].url
            : ""
      })
    )
    .filter(Boolean);
}

async function searchDeezerApi(query) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const url = `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=8`;
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" }
    });
    if (!resp.ok) return [];
    const data = await resp.json();
    const items = Array.isArray(data.data) ? data.data : [];
    const sorted = [...items].sort((a, b) => Number(Boolean(b && b.preview)) - Number(Boolean(a && a.preview)));
    return sorted
      .filter((t) => t && t.id && t.title)
      .slice(0, 6)
      .map((t) =>
        sanitizeSong({
          provider: "deezer",
          id: String(t.id),
          title: t.title,
          artist: (t.artist && t.artist.name) || "",
          artwork: (t.album && (t.album.cover_medium || t.album.cover)) || ""
        })
      )
      .filter(Boolean);
  } catch (err) {
    console.error("Deezer search failed:", err && err.message);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function handleMusicSearch(query, res) {
  const clean = String(query || "").trim().slice(0, 120);
  if (clean.length < 2) {
    return sendJson(res, 200, { results: [] });
  }

  const hasYt = Boolean(YOUTUBE_API_KEY);
  const hasSp = Boolean(SPOTIFY_CLIENT_ID && SPOTIFY_CLIENT_SECRET);

  try {
    if (hasYt || hasSp) {
      const [ytResults, spResults] = await Promise.all([
        hasYt ? searchYouTubeApi(clean).catch(() => []) : Promise.resolve([]),
        hasSp ? searchSpotifyApi(clean).catch(() => []) : Promise.resolve([])
      ]);
      const merged = [];
      const maxLen = Math.max(ytResults.length, spResults.length);
      for (let i = 0; i < maxLen; i++) {
        if (ytResults[i]) merged.push(ytResults[i]);
        if (spResults[i]) merged.push(spResults[i]);
      }
      if (merged.length > 0) {
        return sendJson(res, 200, { results: merged.slice(0, 6) });
      }
    }

    const dzResults = await searchDeezerApi(clean);
    return sendJson(res, 200, { results: dzResults });
  } catch (_) {
    return sendJson(res, 200, { results: [] });
  }
}

async function handleDeezerStreamRedirect(trackId, res) {
  if (!DZ_ID_RE.test(trackId)) {
    res.writeHead(400);
    return res.end("Invalid track ID");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetch(`https://api.deezer.com/track/${trackId}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" }
    });
    if (!resp.ok) {
      res.writeHead(404);
      return res.end("Preview unavailable");
    }
    const track = await resp.json();
    const previewUrl = track && typeof track.preview === "string" ? track.preview : "";
    if (!isAllowedHost(previewUrl, ["dzcdn.net", "deezer.com"])) {
      res.writeHead(404);
      return res.end("Preview unavailable");
    }
    res.writeHead(302, {
      Location: previewUrl,
      "Cache-Control": "no-store"
    });
    res.end();
  } catch (_) {
    res.writeHead(502);
    res.end("Preview lookup failed");
  } finally {
    clearTimeout(timer);
  }
}

// =============================================================================
// Live Real-Time Broadcast (Server-Sent Events)
// =============================================================================

const sseClients = new Set();

function broadcastEvent(eventName, payload) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch (_) {
      sseClients.delete(res);
    }
  }
}

setInterval(() => {
  for (const res of sseClients) {
    try {
      res.write(": keepalive\n\n");
    } catch (_) {
      sseClients.delete(res);
    }
  }
}, 25000);

// =============================================================================
// HTTP Helpers & Router
// =============================================================================

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 16384) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_) {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

async function handleRequest(req, res) {
  const urlObj = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = urlObj.pathname;

  // 1. SSE Real-Time Event Stream
  if (req.method === "GET" && pathname === "/api/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive"
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ count: lanterns.length })}\n\n`);
    sseClients.add(res);
    req.on("close", () => sseClients.delete(res));
    return;
  }

  // 2. GET /api/lanterns (all public lanterns, optional ?q= search)
  if (req.method === "GET" && pathname === "/api/lanterns") {
    const q = (urlObj.searchParams.get("q") || "").trim().toLowerCase();
    let list = lanterns.filter((l) => !l.released);
    if (q) {
      list = list.filter((l) => {
        const rec = (l.recipient || "").toLowerCase();
        const msg = (l.message || "").toLowerCase();
        const songTitle = l.song ? (l.song.title || "").toLowerCase() : "";
        const songArtist = l.song ? (l.song.artist || "").toLowerCase() : "";
        const songLyric = l.song ? (l.song.lyric || "").toLowerCase() : "";
        return (
          rec.includes(q) ||
          msg.includes(q) ||
          songTitle.includes(q) ||
          songArtist.includes(q) ||
          songLyric.includes(q)
        );
      });
    }
    return sendJson(res, 200, {
      lanterns: list.map(toPublicLantern),
      total: lanterns.filter((l) => !l.released).length
    });
  }

  // 2b. GET /api/lanterns/:id (single public lantern lookup for direct shared links)
  const singleLanternMatch = pathname.match(/^\/api\/lanterns\/([a-zA-Z0-9_-]+)$/);
  if (req.method === "GET" && singleLanternMatch) {
    const id = singleLanternMatch[1];
    const target = lanterns.find((l) => l.id === id && !l.released);
    if (!target) return sendJson(res, 404, { error: "Lantern not found or already set adrift." });
    return sendJson(res, 200, { lantern: toPublicLantern(target) });
  }

  // 3. POST /api/lanterns (publish a public lantern)
  if (req.method === "POST" && pathname === "/api/lanterns") {
    try {
      const body = await readJsonBody(req);
      const message = String(body.message || "").trim().slice(0, 420);
      if (message.length < 2) {
        return sendJson(res, 400, { error: "Please write a few words before lighting your lantern." });
      }
      const recipient = String(body.recipient || "").trim().slice(0, 72);
      const ritual = VALID_RITUALS.has(body.ritual) ? body.ritual : "keep";
      const pigment = VALID_PIGMENTS.has(body.pigment) ? body.pigment : "beeswax";
      const song = sanitizeSong(body.song);
      const allowWhispers = body.allowWhispers !== false;

      const ownerToken = crypto.randomBytes(18).toString("hex");
      const record = {
        id: `lantern-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
        ritual,
        pigment,
        recipient,
        message,
        song,
        allowWhispers,
        witnessCount: 0,
        whispers: [],
        createdAt: new Date().toISOString(),
        released: false,
        ownerHash: hashToken(ownerToken)
      };

      lanterns.unshift(record);
      persistStore();

      const pub = toPublicLantern(record);
      broadcastEvent("lantern:created", pub);

      return sendJson(res, 201, { lantern: pub, ownerToken });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || "Could not light lantern." });
    }
  }

  // 4. POST /api/lanterns/:id/witness (persists count; wave animation stays local to clicker!)
  const witnessMatch = pathname.match(/^\/api\/lanterns\/([a-zA-Z0-9_-]+)\/witness$/);
  if (req.method === "POST" && witnessMatch) {
    const id = witnessMatch[1];
    const target = lanterns.find((l) => l.id === id && !l.released);
    if (!target) return sendJson(res, 404, { error: "Lantern not found." });
    target.witnessCount = (typeof target.witnessCount === "number" ? target.witnessCount : 0) + 1;
    persistStore();
    // Broadcast count metadata only (never fires a wave animation on other people's screens!)
    broadcastEvent("lantern:witnessCount", { id, witnessCount: target.witnessCount });
    return sendJson(res, 200, { ok: true, witnessCount: target.witnessCount });
  }

  // 5. POST /api/lanterns/:id/whispers (visitor slips a private whisper to the lantern's author)
  const whisperPostMatch = pathname.match(/^\/api\/lanterns\/([a-zA-Z0-9_-]+)\/whispers$/);
  if (req.method === "POST" && whisperPostMatch) {
    try {
      const id = whisperPostMatch[1];
      const target = lanterns.find((l) => l.id === id && !l.released);
      if (!target) return sendJson(res, 404, { error: "Lantern not found." });
      if (target.isSeed || target.allowWhispers === false) {
        return sendJson(res, 403, { error: "This lantern is resting quietly without whispers." });
      }

      const clientIp = req.socket.remoteAddress || "local";
      if (!checkWhisperRateLimit(clientIp)) {
        return sendJson(res, 429, { error: "Please pause a moment before sending another whisper." });
      }

      const body = await readJsonBody(req);
      const text = String(body.text || "").trim().slice(0, 160);
      const from = String(body.from || "").trim().slice(0, 40);

      if (text.length < 2) {
        return sendJson(res, 400, { error: "Write a short quiet whisper before sending." });
      }
      if (HARSH_WORDS_RE.test(text)) {
        return sendJson(res, 400, { error: "Please keep whispers kind and gentle." });
      }

      if (!Array.isArray(target.whispers)) target.whispers = [];
      const whisper = {
        id: `w-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
        from,
        text,
        createdAt: new Date().toISOString()
      };
      target.whispers.unshift(whisper);
      if (target.whispers.length > 60) target.whispers = target.whispers.slice(0, 60);
      persistStore();

      // Privacy-safe ping: only broadcasts lantern id (never whisper content!)
      broadcastEvent("lantern:whispered", { id });
      return sendJson(res, 201, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || "Could not send whisper." });
    }
  }

  // 5b. POST /api/lanterns/:id/whispers/read (strictly author-only via ownerToken!)
  const whisperReadMatch = pathname.match(/^\/api\/lanterns\/([a-zA-Z0-9_-]+)\/whispers\/read$/);
  if (req.method === "POST" && whisperReadMatch) {
    try {
      const id = whisperReadMatch[1];
      const body = await readJsonBody(req);
      const target = lanterns.find((l) => l.id === id);
      if (!target) return sendJson(res, 404, { error: "Lantern not found." });
      if (!verifyOwner(target, body.ownerToken)) {
        return sendJson(res, 403, { error: "Only the author can read whispers on this lantern." });
      }
      return sendJson(res, 200, {
        whispers: Array.isArray(target.whispers) ? target.whispers : []
      });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || "Could not load whispers." });
    }
  }

  // 5c. POST /api/lanterns/:id/whispers/:wid/dismiss (strictly author-only)
  const whisperDismissMatch = pathname.match(/^\/api\/lanterns\/([a-zA-Z0-9_-]+)\/whispers\/([a-zA-Z0-9_-]+)\/dismiss$/);
  if (req.method === "POST" && whisperDismissMatch) {
    try {
      const id = whisperDismissMatch[1];
      const wid = whisperDismissMatch[2];
      const body = await readJsonBody(req);
      const target = lanterns.find((l) => l.id === id);
      if (!target) return sendJson(res, 404, { error: "Lantern not found." });
      if (!verifyOwner(target, body.ownerToken)) {
        return sendJson(res, 403, { error: "Only the author can dismiss whispers on this lantern." });
      }
      if (Array.isArray(target.whispers)) {
        target.whispers = target.whispers.filter((w) => w.id !== wid);
        persistStore();
      }
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || "Could not dismiss whisper." });
    }
  }

  // 6. POST /api/lanterns/:id/release (creator-only)
  const releaseMatch = pathname.match(/^\/api\/lanterns\/([a-zA-Z0-9_-]+)\/release$/);
  if (req.method === "POST" && releaseMatch) {
    try {
      const id = releaseMatch[1];
      const body = await readJsonBody(req);
      const target = lanterns.find((l) => l.id === id);
      if (!target) return sendJson(res, 404, { error: "Lantern not found." });
      if (!verifyOwner(target, body.ownerToken)) {
        return sendJson(res, 403, { error: "Only the person who lit this lantern can release it." });
      }
      target.released = true;
      persistStore();
      broadcastEvent("lantern:released", { id });
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || "Could not release lantern." });
    }
  }

  // 7. GET /api/songs/search?q=...
  if (req.method === "GET" && pathname === "/api/songs/search") {
    return handleMusicSearch(urlObj.searchParams.get("q") || "", res);
  }

  // 8. GET /api/songs/stream/deezer/:id
  const dzStreamMatch = pathname.match(/^\/api\/songs\/stream\/deezer\/(\d{1,15})$/);
  if (req.method === "GET" && dzStreamMatch) {
    return handleDeezerStreamRedirect(dzStreamMatch[1], res);
  }

  // 9. Static File Serving
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405);
    return res.end("Method Not Allowed");
  }

  const relPath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  if (
    relPath === "server.js" ||
    relPath === "package.json" ||
    relPath.startsWith(".env") ||
    relPath.startsWith("data/") ||
    relPath.includes("..")
  ) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  const fullPath = path.resolve(ROOT_DIR, relPath);
  if (!fullPath.startsWith(path.resolve(ROOT_DIR))) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Not Found");
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Cache-Control": "no-store, no-cache, must-revalidate"
    });
    if (req.method === "HEAD") return res.end();
    res.end(content);
  });
}

function getLocalLanIp() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(ifaces)) {
    if (/vmware|virtual|vbox|loopback|vethernet|wsl/i.test(name)) continue;
    for (const info of ifaces[name] || []) {
      if (info.family === "IPv4" && !info.internal && !info.address.startsWith("169.254.")) {
        const isWifi = /wi-?fi|wireless|wlan|en0/i.test(name);
        const isHostOnly = info.address.startsWith("192.168.56.");
        candidates.push({ address: info.address, score: (isWifi ? 10 : 0) - (isHostOnly ? 20 : 0) });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates.length > 0 ? candidates[0].address : null;
}

ensureStore();

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error("Unhandled error:", err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: "Internal server error" });
    }
  });
});

server.listen(PORT, () => {
  const lanIp = getLocalLanIp();
  console.log(`Tidepost shared harbor running:`);
  console.log(`  PC:     http://localhost:${PORT}`);
  if (lanIp) {
    console.log(`  Mobile: http://${lanIp}:${PORT}`);
  }
  const activeSearch = [
    YOUTUBE_API_KEY ? "YouTube Data API v3" : null,
    SPOTIFY_CLIENT_ID && SPOTIFY_CLIENT_SECRET ? "Spotify Web API" : null,
    "Deezer Public Music API"
  ].filter(Boolean);
  console.log(`  Music Search: ${activeSearch.join(" + ")}`);
});
