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
const DEMO_50_LANTERNS = require("./src/demo-lanterns.json");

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
const VALID_PIGMENTS = new Set(["beeswax", "persimmon", "sakura", "amber", "celadon", "indigo", "plum", "seasalt"]);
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
  // Quiet Company lanterns (shown when "Quiet company" is ON)
  {
    id: "seed-1",
    ritual: "unsaid",
    pigment: "beeswax",
    recipient: "For the one who walked me home",
    message:
      "I still look up whenever the sky turns dark after rain and think of you walking beside me under the streetlights. You never tried to be loud about caring, yet somehow you turned the dullest evenings into something golden I still carry.",
    createdAt: "2026-11-24T13:15:00.000Z",
    released: false,
    isSeed: true,
    allowWhispers: false,
    witnessCount: 3,
    witnessedBy: [],
    song: {
      provider: "deezer",
      id: "3128096",
      title: "Yellow",
      artist: "Coldplay",
      artwork: "https://cdn-images.dzcdn.net/images/cover/970dce98eeea6729244c0ae71707a83d/250x250-000000-80-0-0.jpg",
      trackUrl: "https://www.deezer.com/track/3128096",
      lyric: "Look at the stars, look how they shine for you"
    }
  },
  {
    id: "seed-2",
    ritual: "keep",
    pigment: "persimmon",
    recipient: "For my favorite person",
    message:
      "Love stopped feeling like fireworks to me the day I realized my favorite part of the week is just sitting next to you in quiet traffic with groceries in the backseat. If I get to grow old alongside that kind of ordinary peace, it is more than enough.",
    createdAt: "2026-11-25T15:40:00.000Z",
    released: false,
    isSeed: true,
    allowWhispers: false,
    witnessCount: 5,
    witnessedBy: [],
    song: {
      provider: "deezer",
      id: "2801558052",
      title: "BIRDS OF A FEATHER",
      artist: "Billie Eilish",
      artwork: "https://cdn-images.dzcdn.net/images/cover/5d284b31cb9ddeb1a0c79aede5a94e1c/250x250-000000-80-0-0.jpg",
      trackUrl: "https://www.deezer.com/track/2801558052",
      lyric: "I want you to stay 'til I'm in the grave"
    }
  },
  {
    id: "seed-3",
    ritual: "unsaid",
    pigment: "sakura",
    recipient: "For the friend I never told",
    message:
      "Every time you laugh and nudge my shoulder, I rehearse telling you that it has been you from the very beginning. I keep swallowing the words because I would rather have you in my life quietly than risk losing the warmth between us.",
    createdAt: "2026-11-26T14:20:00.000Z",
    released: false,
    isSeed: true,
    allowWhispers: false,
    witnessCount: 4,
    witnessedBy: [],
    song: {
      provider: "deezer",
      id: "2238153377",
      title: "From The Start",
      artist: "Laufey",
      artwork: "https://cdn-images.dzcdn.net/images/cover/497515366a19189203786c2315eb6609/250x250-000000-80-0-0.jpg",
      trackUrl: "https://www.deezer.com/track/2238153377",
      lyric: "Don't you notice how I get quiet when there's no one else around?"
    }
  },
  {
    id: "seed-4",
    ritual: "keep",
    pigment: "indigo",
    recipient: "For the nights I learned to stay",
    message:
      "So many plans slipped through my fingers this year, and for a long time I felt empty-handed. Tonight under this crescent moon, it finally sank in that the tenderness I still know how to give cannot be taken away from me.",
    createdAt: "2026-11-27T11:05:00.000Z",
    released: false,
    isSeed: true,
    allowWhispers: false,
    witnessCount: 2,
    witnessedBy: [],
    song: {
      provider: "deezer",
      id: "2365569495",
      title: "My Love Mine All Mine",
      artist: "Mitski",
      artwork: "https://cdn-images.dzcdn.net/images/cover/db69f7d3ea280f1155256705735648cd/250x250-000000-80-0-0.jpg",
      trackUrl: "https://www.deezer.com/track/2365569495",
      lyric: "Nothing in the world belongs to me, but my love, mine, all mine"
    }
  },
  {
    id: "seed-5",
    ritual: "keep",
    pigment: "celadon",
    recipient: "For anyone carrying too much tonight",
    message:
      "When you give everything you have and still come up short, the exhaustion sits deeper than sleep can reach. If you are reading this on a heavy night, you do not have to hold it all together right now — let one small light keep watch while you rest.",
    createdAt: "2026-11-28T16:50:00.000Z",
    released: false,
    isSeed: true,
    allowWhispers: false,
    witnessCount: 6,
    witnessedBy: [],
    song: {
      provider: "deezer",
      id: "3106505",
      title: "Fix You",
      artist: "Coldplay",
      artwork: "https://cdn-images.dzcdn.net/images/cover/8a1a3e7c5e46b5f763328d95431ac19a/250x250-000000-80-0-0.jpg",
      trackUrl: "https://www.deezer.com/track/3106505",
      lyric: "Lights will guide you home, and ignite your bones"
    }
  },
  {
    id: "seed-6",
    ritual: "unsaid",
    pigment: "amber",
    recipient: "For an older version of us",
    message:
      "Even though our paths curved in different directions, I never stopped hoping you wake up on quiet mornings and feel genuinely glad to be where you are. Some people leave your daily life and still keep a warm corner of your heart forever.",
    createdAt: "2026-11-29T12:30:00.000Z",
    released: false,
    isSeed: true,
    allowWhispers: false,
    witnessCount: 3,
    witnessedBy: [],
    song: {
      provider: "deezer",
      id: "1893468537",
      title: "Happiness",
      artist: "Rex Orange County",
      artwork: "https://cdn-images.dzcdn.net/images/cover/941d45a4053e55a13bc2c55e7f72de1e/250x250-000000-80-0-0.jpg",
      trackUrl: "https://www.deezer.com/track/1893468537",
      lyric: "I'll be the one that stays 'til the end"
    }
  },
  // Community harbor lanterns (always visible, including when "Quiet company" is OFF)
  {
    id: "harbor-1",
    ritual: "unsaid",
    pigment: "plum",
    recipient: "For 2 a.m. honesty",
    message:
      "There are only a handful of people in a lifetime who make a dark room feel safe enough to set your armor down. Thank you for listening without rushing to fix me when my voice kept breaking at two in the morning.",
    createdAt: "2026-11-30T18:10:00.000Z",
    released: false,
    isSeed: false,
    allowWhispers: true,
    witnessCount: 4,
    witnessedBy: [],
    whispers: [],
    song: {
      provider: "deezer",
      id: "144010758",
      title: "Apocalypse",
      artist: "Cigarettes After Sex",
      artwork: "https://cdn-images.dzcdn.net/images/cover/2db20377876da16feb8ec9652e835a81/250x250-000000-80-0-0.jpg",
      trackUrl: "https://www.deezer.com/track/144010758",
      lyric: "Got the music in you, baby, tell me why"
    }
  },
  {
    id: "harbor-2",
    ritual: "keep",
    pigment: "sakura",
    recipient: "For the small habits that stayed",
    message:
      "I did not notice the exact moment you became woven into my days, only that I now save the corner seat without thinking and hum the melody you always play while making coffee. The gentlest bonds happen so quietly you almost miss them forming.",
    createdAt: "2026-11-30T21:25:00.000Z",
    released: false,
    isSeed: false,
    allowWhispers: true,
    witnessCount: 3,
    witnessedBy: [],
    whispers: [],
    song: {
      provider: "deezer",
      id: "2218140017",
      title: "Glue Song (feat. Clairo)",
      artist: "beabadoobee",
      artwork: "https://cdn-images.dzcdn.net/images/cover/8e64a61be14286be891afeef6b1aafbe/250x250-000000-80-0-0.jpg",
      trackUrl: "https://www.deezer.com/track/2218140017",
      lyric: "I've never known someone like you, tangled in love"
    }
  },
  {
    id: "harbor-3",
    ritual: "unsaid",
    pigment: "indigo",
    recipient: "For a chapter I had to close",
    message:
      "For months I wished I could rewind to the night we first met just to hold onto the beginning a little tighter. Tonight I am finally learning how to be grateful that we crossed paths at all, without trying to drag yesterday back into tomorrow.",
    createdAt: "2026-12-01T04:15:00.000Z",
    released: false,
    isSeed: false,
    allowWhispers: true,
    witnessCount: 5,
    witnessedBy: [],
    whispers: [],
    song: {
      provider: "deezer",
      id: "499988832",
      title: "The Night We Met",
      artist: "Lord Huron",
      artwork: "https://cdn-images.dzcdn.net/images/cover/19b14fa5b494e0e74332f7dbf8dab87d/250x250-000000-80-0-0.jpg",
      trackUrl: "https://www.deezer.com/track/499988832",
      lyric: "I had all and then most of you, some and now none of you"
    }
  },
  {
    id: "harbor-4",
    ritual: "keep",
    pigment: "celadon",
    recipient: "For choosing patience anyway",
    message:
      "Every honest thing worth keeping asks for patience on the days when both of us are tired and misunderstood. I am glad we chose to stay at the table and talk softly instead of mistaking a hard afternoon for an ending.",
    createdAt: "2026-12-01T07:45:00.000Z",
    released: false,
    isSeed: false,
    allowWhispers: true,
    witnessCount: 2,
    witnessedBy: [],
    whispers: [],
    song: {
      provider: "deezer",
      id: "1865519697",
      title: "Easily",
      artist: "Bruno Major",
      artwork: "https://cdn-images.dzcdn.net/images/cover/dbf37d467717e08662a5df047eaaf9a1/250x250-000000-80-0-0.jpg",
      trackUrl: "https://www.deezer.com/track/1865519697",
      lyric: "Just because it won't come easily doesn't mean we shouldn't try"
    }
  }
];

// =============================================================================
// Persistent Shared Lantern Store
// =============================================================================

let lanterns = [];

function mergeDemoLanterns() {
  const existingIds = new Set(lanterns.map((l) => l && l.id));
  let added = 0;
  for (const item of DEMO_50_LANTERNS) {
    if (existingIds.has(item.id)) continue;
    existingIds.add(item.id);
    lanterns.push({
      ...item,
      witnessedBy: [],
      ...(item.isSeed ? {} : { whispers: [] })
    });
    added += 1;
  }
  if (added > 0) {
    persistStore();
  }
}

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    lanterns = [...SEED_LANTERNS];
    mergeDemoLanterns();
    persistStore();
    return;
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      lanterns = parsed;
      mergeDemoLanterns();
    } else {
      lanterns = [...SEED_LANTERNS];
      mergeDemoLanterns();
      persistStore();
    }
  } catch (err) {
    console.error("Could not read lanterns.json, re-seeding:", err.message);
    lanterns = [...SEED_LANTERNS];
    mergeDemoLanterns();
    persistStore();
  }
}

let persistSeq = 0;
const MAX_STORED_LANTERNS = 500;
const MAX_WITNESS_KEYS = 5000;

function persistStore() {
  // Trim archived/released entries first if store ever exceeds MAX_STORED_LANTERNS
  if (lanterns.length > MAX_STORED_LANTERNS) {
    const active = lanterns.filter((l) => !l.released);
    const archived = lanterns.filter((l) => l.released);
    const keepArchived = Math.max(0, MAX_STORED_LANTERNS - active.length);
    lanterns = [...active.slice(0, MAX_STORED_LANTERNS), ...archived.slice(0, keepArchived)];
  }
  persistSeq += 1;
  const tmpFile = `${DATA_FILE}.${process.pid}.${persistSeq}.tmp`;
  const payload = JSON.stringify(lanterns, null, 2);
  try {
    fs.writeFileSync(tmpFile, payload, "utf8");
    try {
      fs.renameSync(tmpFile, DATA_FILE);
    } catch (renameErr) {
      // Windows antivirus/indexer transient EPERM/EBUSY fallback: direct overwrite then cleanup tmp
      fs.writeFileSync(DATA_FILE, payload, "utf8");
      try {
        fs.unlinkSync(tmpFile);
      } catch (_) {}
    }
  } catch (err) {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch (_) {}
    throw err;
  }
}

function cleanText(raw, maxLen) {
  return String(raw || "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .trim()
    .slice(0, maxLen);
}

function toPublicLantern(item) {
  // Strip private ownerHash, private author-only whispers, and witness fingerprints from public responses
  const { ownerHash, whispers, witnessedBy, ...rest } = item;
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
  if (
    !lantern ||
    typeof lantern.ownerHash !== "string" ||
    typeof ownerToken !== "string" ||
    !ownerToken
  ) {
    return false;
  }
  const actualBuf = Buffer.from(hashToken(ownerToken), "utf8");
  const expectedBuf = Buffer.from(lantern.ownerHash, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

// Auto-pruned sliding-window rate limiters per IP (protects against spam/flood DoS)
const rateBuckets = new Map();

function checkRateLimit(bucketName, ip, maxRequests, windowMs = 60 * 1000) {
  let map = rateBuckets.get(bucketName);
  if (!map) {
    map = new Map();
    rateBuckets.set(bucketName, map);
  }
  const now = Date.now();
  const key = String(ip || "local");
  const recent = (map.get(key) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxRequests) {
    map.set(key, recent);
    return false;
  }
  recent.push(now);
  map.set(key, recent);
  return true;
}

setInterval(() => {
  const now = Date.now();
  for (const map of rateBuckets.values()) {
    for (const [ip, list] of map.entries()) {
      const fresh = list.filter((ts) => now - ts < 60 * 1000);
      if (fresh.length === 0) map.delete(ip);
      else map.set(ip, fresh);
    }
  }
}, 5 * 60 * 1000);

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

function parseYouTubeTime(raw) {
  if (raw == null) return 0;
  const s = String(raw).trim().toLowerCase();
  if (!s) return 0;
  if (/^\d+$/.test(s)) return Math.min(3600, Math.max(0, parseInt(s, 10)));
  const m = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if (!m) return 0;
  const secs = (parseInt(m[1] || "0", 10) * 3600) + (parseInt(m[2] || "0", 10) * 60) + parseInt(m[3] || "0", 10);
  return Number.isFinite(secs) ? Math.min(3600, Math.max(0, secs)) : 0;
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

  const title = cleanText(raw.title, 120);
  if (!title) return null;
  const artist = cleanText(raw.artist, 100);
  const lyric = cleanText(raw.lyric, 180);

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

  const out = {
    provider,
    id,
    title,
    artist,
    artwork,
    trackUrl,
    lyric
  };

  const dur = Number(raw.duration);
  if (Number.isFinite(dur) && dur > 0 && dur <= 7200) {
    out.duration = Math.round(dur);
  }

  const rawYtId =
    provider === "youtube"
      ? id
      : typeof raw.youtubeId === "string" && YT_ID_RE.test(raw.youtubeId.trim())
        ? raw.youtubeId.trim()
        : "";
  if (rawYtId && provider !== "youtube") {
    out.youtubeId = rawYtId;
  }

  // Fixed 30-second clip window across the entire song
  const rawStart = raw.clipStart != null && raw.clipStart !== "" ? Number(raw.clipStart) : NaN;
  if (rawYtId && (Number.isFinite(rawStart) || raw.clipEnd != null)) {
    const clipLen = out.duration && out.duration < 30 ? out.duration : 30;
    const maxStart = out.duration ? Math.max(0, out.duration - clipLen) : 3570;
    const cs = Number.isFinite(rawStart) ? Math.max(0, Math.min(maxStart, Math.round(rawStart))) : 0;
    out.clipStart = cs;
    out.clipEnd = cs + clipLen;
  }

  return out;
}

const SPAM_TRACK_RE =
  /\b(karaoke|tribute|backing track|ringtone|8-?bit|lullaby|originally performed|as performed by|made famous by|in the style of|sound-?a-?like|instrumental version|music box version)\b/i;

function normalizeSearchText(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’'`]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractBaseTitle(s) {
  return normalizeSearchText(
    String(s || "")
      .replace(/\s*[\(\[][^\)\]]*[\)\]]/g, " ")
      .replace(/\s+-\s+(remaster|radio|single|live|acoustic|bonus|deluxe|version|edit|feat|from).*$/i, "")
  );
}

function rankAndDedupDeezerTracks(rawItems, query, targetCount = 25) {
  const nq = normalizeSearchText(query);
  const words = nq.split(" ").filter(Boolean);
  const wantsSpam = SPAM_TRACK_RE.test(query);

  const scored = [];
  for (const t of rawItems) {
    if (!t || !t.id || !t.title) continue;
    const titleStr = String(t.title);
    const artistStr = String((t.artist && t.artist.name) || "");
    const nt = normalizeSearchText(titleStr);
    const bt = extractBaseTitle(titleStr);
    const na = normalizeSearchText(artistStr);
    const combo = `${nt} ${na}`.trim();
    const revCombo = `${na} ${nt}`.trim();
    const baseCombo = `${bt} ${na}`.trim();
    const revBaseCombo = `${na} ${bt}`.trim();

    let score = Math.log10(Math.max(10, Number(t.rank) || 10)) * 55;

    if (
      na.length > 0 &&
      nt.length > 0 &&
      words.length >= 2 &&
      (combo === nq || baseCombo === nq || revCombo === nq || revBaseCombo === nq)
    ) {
      score += 1700;
    } else if (nt === nq) {
      score += 1400;
    } else if (bt === nq) {
      score += 1150;
    } else if (nt.startsWith(`${nq} `) || bt.startsWith(`${nq} `)) {
      score += 480;
    } else if (na === nq) {
      score += 520;
    } else if (nt.includes(nq)) {
      score += 260;
    } else if (na.includes(nq)) {
      score += 240;
    }

    if (words.length > 1 && words.every((w) => combo.includes(w))) {
      score += 340;
    } else if (words.length > 1) {
      const matched = words.filter((w) => combo.includes(w)).length;
      score += matched * 55;
    }

    if (t.preview) score += 90;

    if (!wantsSpam) {
      if (SPAM_TRACK_RE.test(titleStr) || SPAM_TRACK_RE.test(artistStr)) {
        score -= 650;
      } else if (/\s-\s/.test(titleStr) && na) {
        const afterDash = normalizeSearchText(titleStr.split(/\s-\s/).slice(1).join(" "));
        if (afterDash && !na.includes(afterDash) && !afterDash.includes(na) && !/(remaster|edit|live|mix|version|acoustic|instrumental|pt|part|feat)/.test(afterDash)) {
          score -= 420;
        }
      }
    }

    scored.push({ t, score, dedupKey: `${bt}||${na}` });
  }

  scored.sort((a, b) => b.score - a.score);

  const seenIds = new Set();
  const seenPairs = new Map();
  const out = [];

  for (const item of scored) {
    const idStr = String(item.t.id);
    if (seenIds.has(idStr)) continue;
    if ((seenPairs.get(item.dedupKey) || 0) >= 1) continue;
    seenIds.add(idStr);
    seenPairs.set(item.dedupKey, 1);
    out.push(item.t);
    if (out.length >= targetCount) return out;
  }

  for (const item of scored) {
    const idStr = String(item.t.id);
    if (seenIds.has(idStr)) continue;
    if ((seenPairs.get(item.dedupKey) || 0) >= 2) continue;
    seenIds.add(idStr);
    seenPairs.set(item.dedupKey, (seenPairs.get(item.dedupKey) || 0) + 1);
    out.push(item.t);
    if (out.length >= targetCount) return out;
  }

  return out;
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
    `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&videoCategoryId=10&maxResults=25` +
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
  const url = `https://api.spotify.com/v1/search?type=track&limit=25&q=${encodeURIComponent(query)}`;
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

const deezerPreviewCache = new Map();
const DEEZER_CACHE_TTL_MS = 12 * 60 * 1000;

function cacheDeezerPreview(trackId, previewUrl) {
  if (!DZ_ID_RE.test(String(trackId || ""))) return;
  if (!isAllowedHost(previewUrl, ["dzcdn.net", "deezer.com"])) return;
  deezerPreviewCache.set(String(trackId), {
    url: previewUrl,
    expiresAt: Date.now() + DEEZER_CACHE_TTL_MS
  });
}

function getCachedDeezerPreview(trackId) {
  const entry = deezerPreviewCache.get(String(trackId));
  if (!entry) return "";
  if (Date.now() > entry.expiresAt) {
    deezerPreviewCache.delete(String(trackId));
    return "";
  }
  return entry.url;
}

async function fetchAndCacheDeezerPreview(trackId) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const resp = await fetch(`https://api.deezer.com/track/${trackId}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" }
    });
    if (!resp.ok) return "";
    const track = await resp.json();
    const previewUrl = track && typeof track.preview === "string" ? track.preview : "";
    if (!isAllowedHost(previewUrl, ["dzcdn.net", "deezer.com"])) return "";
    cacheDeezerPreview(trackId, previewUrl);
    return previewUrl;
  } catch (_) {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

function warmDeezerPreviewCache() {
  const ids = [
    ...new Set(
      lanterns
        .filter((l) => !l.released && l.song && l.song.provider === "deezer" && DZ_ID_RE.test(String(l.song.id)))
        .map((l) => String(l.song.id))
    )
  ].slice(0, 16);

  // Warm gently in background without blocking startup
  ids.forEach((id, idx) => {
    setTimeout(() => {
      if (!getCachedDeezerPreview(id)) {
        fetchAndCacheDeezerPreview(id).catch(() => {});
      }
    }, 150 + idx * 180);
  });
}

async function fetchDeezerTrackBatch(url, signal) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const resp = await fetch(url, { signal, headers: { Accept: "application/json" } });
      if (!resp.ok) continue;
      const data = await resp.json();
      if (data && data.error && data.error.code === 4 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 380));
        continue;
      }
      return Array.isArray(data && data.data) ? data.data : [];
    } catch (_) {
      if (attempt === 0) await new Promise((r) => setTimeout(r, 250));
    }
  }
  return [];
}

async function searchDeezerApi(query) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const encoded = encodeURIComponent(query);
    const normKey = normalizeSearchText(query);
    const broad = await fetchDeezerTrackBatch(
      `https://api.deezer.com/search/track?q=${encoded}&limit=60`,
      controller.signal
    );
    let combined = broad;
    const hasExactTitle = broad.some(
      (t) => t && t.title && (normalizeSearchText(t.title) === normKey || extractBaseTitle(t.title) === normKey)
    );
    if (broad.length < 25 || !hasExactTitle) {
      const strict = await fetchDeezerTrackBatch(
        `https://api.deezer.com/search/track?q=${encoded}&strict=on&limit=40`,
        controller.signal
      );
      if (strict.length > 0) combined = [...broad, ...strict];
    }
    const ranked = rankAndDedupDeezerTracks(combined, query, 25);
    return ranked
      .map((t) => {
        if (t.preview) cacheDeezerPreview(String(t.id), t.preview);
        return sanitizeSong({
          provider: "deezer",
          id: String(t.id),
          title: t.title,
          artist: (t.artist && t.artist.name) || "",
          duration: t.duration,
          artwork: (t.album && (t.album.cover_medium || t.album.cover)) || ""
        });
      })
      .filter(Boolean);
  } catch (err) {
    console.error("Deezer search failed:", err && err.message);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

const fullSongCache = new Map();

function parseClockDurationText(str) {
  if (!str) return 0;
  const parts = String(str).trim().split(":").map((n) => parseInt(n, 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

async function fetchYouTubeVideoDuration(videoId, titleHint = "") {
  if (!YT_ID_RE.test(videoId)) return 0;

  const queries = [titleHint, videoId].filter((q) => q && q.trim().length >= 3);
  for (const q of queries) {
    try {
      const hits = await searchYouTubeCandidatesFromHtml(q);
      const exact = hits.find((h) => h.youtubeId === videoId && h.duration >= 5);
      if (exact) return exact.duration;
      if (q === titleHint && hits.length > 0 && hits[0].duration >= 20) {
        return hits[0].duration;
      }
    } catch (_) {}
  }

  try {
    const inv = await fetch(`https://invidious.f5.si/api/v1/videos/${videoId}?fields=lengthSeconds`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(4000)
    });
    if (inv.ok) {
      const data = await inv.json();
      const secs = Number(data && data.lengthSeconds);
      if (Number.isFinite(secs) && secs >= 5 && secs <= 7200) return Math.round(secs);
    }
  } catch (_) {}

  try {
    const resp = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: {
        "Accept-Language": "en-US,en;q=0.9",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
      },
      signal: AbortSignal.timeout(4000)
    });
    if (resp.ok) {
      const html = await resp.text();
      const m = html.match(/"lengthSeconds":"(\d{1,5})"/);
      if (m) {
        const secs = parseInt(m[1], 10);
        if (secs >= 5 && secs <= 7200) return secs;
      }
    }
  } catch (_) {}

  return 0;
}

async function verifyYouTubeEmbeddable(videoId) {
  try {
    const oe = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
      { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(3500) }
    );
    return oe.ok;
  } catch (_) {
    return false;
  }
}

function scoreFullSongCandidate(cand, title, artist, targetDur) {
  const tl = normalizeSearchText(cand.title);
  const ch = normalizeSearchText(cand.channel);
  const nt = normalizeSearchText(title);
  const na = normalizeSearchText(artist);
  const wantsSpecial = /\b(live|acoustic|remix|instrumental|karaoke|slowed|sped|nightcore|cover)\b/i.test(title);

  let score = 0;
  if (ch.includes("topic")) score += 320;
  if (na && ch.includes(na)) score += 240;
  if (nt && tl.includes(nt)) score += 200;
  if (na && tl.includes(na)) score += 120;
  if (/\bofficial audio\b/i.test(cand.title)) score += 210;
  else if (/\baudio\b/i.test(cand.title)) score += 130;
  if (/\blyrics?\b/i.test(cand.title)) score += 80;
  if (/\bofficial (music )?video\b/i.test(cand.title)) score += 60;

  if (!wantsSpecial) {
    if (/\b(live|cover|karaoke|slowed|reverb|sped up|nightcore|instrumental|8d|1 hour|loop|reaction|tutorial|piano cover|guitar cover)\b/i.test(cand.title)) {
      score -= 360;
    }
  }

  if (targetDur > 0 && cand.duration > 0) {
    const diff = Math.abs(cand.duration - targetDur);
    if (diff <= 5) score += 280;
    else if (diff <= 15) score += 170;
    else if (diff <= 35) score += 60;
    else if (diff > 75) score -= 220;
  }
  return score;
}

async function searchYouTubeCandidatesFromHtml(query) {
  try {
    const resp = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`, {
      headers: {
        "Accept-Language": "en-US,en;q=0.9",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
      },
      signal: AbortSignal.timeout(5500)
    });
    if (!resp.ok) return [];
    const html = await resp.text();
    const marker = "var ytInitialData = ";
    const start = html.indexOf(marker);
    if (start === -1) return [];
    const slice = html.slice(start + marker.length);
    const end = slice.indexOf(";</script>");
    if (end === -1) return [];
    const data = JSON.parse(slice.slice(0, end));

    const out = [];
    const walk = (node) => {
      if (!node || typeof node !== "object" || out.length >= 16) return;
      if (node.videoRenderer && node.videoRenderer.videoId) {
        const vr = node.videoRenderer;
        const vid = String(vr.videoId || "");
        if (!YT_ID_RE.test(vid)) return;
        const vTitle = Array.isArray(vr.title && vr.title.runs)
          ? vr.title.runs.map((x) => x.text || "").join("")
          : "";
        const channel = Array.isArray(vr.ownerText && vr.ownerText.runs)
          ? vr.ownerText.runs.map((x) => x.text || "").join("")
          : "";
        const dur = parseClockDurationText(vr.lengthText && vr.lengthText.simpleText);
        if (dur >= 20 && dur <= 1800) {
          out.push({ youtubeId: vid, title: vTitle, channel, duration: dur });
        }
        return;
      }
      if (Array.isArray(node)) {
        for (const item of node) walk(item);
      } else {
        for (const val of Object.values(node)) walk(val);
      }
    };
    walk(data);
    return out;
  } catch (_) {
    return [];
  }
}

async function searchYouTubeCandidatesFromInvidious(query) {
  const hosts = ["https://invidious.f5.si", "https://yewtu.be"];
  for (const host of hosts) {
    try {
      const resp = await fetch(`${host}/api/v1/search?q=${encodeURIComponent(query)}&type=video`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(4500)
      });
      if (!resp.ok) continue;
      const list = await resp.json();
      if (!Array.isArray(list) || list.length === 0) continue;
      return list
        .filter((x) => x && YT_ID_RE.test(String(x.videoId || "")) && Number(x.lengthSeconds) >= 20 && Number(x.lengthSeconds) <= 1800)
        .slice(0, 14)
        .map((x) => ({
          youtubeId: String(x.videoId),
          title: String(x.title || ""),
          channel: String(x.author || ""),
          duration: Math.round(Number(x.lengthSeconds))
        }));
    } catch (_) {}
  }
  return [];
}

async function handleFullSongSource(urlObj, res) {
  const title = cleanText(urlObj.searchParams.get("title") || "", 120);
  const artist = cleanText(urlObj.searchParams.get("artist") || "", 100);
  const targetDur = Math.max(0, Math.min(7200, parseInt(urlObj.searchParams.get("duration") || "0", 10) || 0));

  if (title.length < 1) {
    return sendJson(res, 400, { error: "Missing song title." });
  }

  const cacheKey = `${normalizeSearchText(title)}|${normalizeSearchText(artist)}|${targetDur}`;
  const cached = fullSongCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return sendJson(res, 200, cached.payload);
  }

  const searchQuery = `${title} ${artist} official audio`.trim();
  let candidates = [];

  if (YOUTUBE_API_KEY) {
    const apiHits = await searchYouTubeApi(searchQuery).catch(() => []);
    candidates = apiHits.map((h) => ({
      youtubeId: h.id,
      title: h.title,
      channel: h.artist || "",
      duration: targetDur || 240
    }));
  }

  if (candidates.length === 0) {
    candidates = await searchYouTubeCandidatesFromHtml(searchQuery);
  }
  if (candidates.length === 0) {
    candidates = await searchYouTubeCandidatesFromInvidious(searchQuery);
  }

  if (candidates.length === 0) {
    return sendJson(res, 200, { found: false });
  }

  candidates.sort(
    (a, b) =>
      scoreFullSongCandidate(b, title, artist, targetDur) -
      scoreFullSongCandidate(a, title, artist, targetDur)
  );

  let chosen = null;
  for (const cand of candidates.slice(0, 5)) {
    if (await verifyYouTubeEmbeddable(cand.youtubeId)) {
      chosen = cand;
      break;
    }
  }
  if (!chosen) return sendJson(res, 200, { found: false });

  const payload = {
    found: true,
    youtubeId: chosen.youtubeId,
    duration: chosen.duration || targetDur || 240
  };
  fullSongCache.set(cacheKey, { payload, expiresAt: Date.now() + 12 * 60 * 60 * 1000 });
  if (fullSongCache.size > 400) fullSongCache.delete(fullSongCache.keys().next().value);
  return sendJson(res, 200, payload);
}

async function handleSongLinkResolve(rawUrl, res) {
  const input = String(rawUrl || "").trim().slice(0, 500);
  if (!input) {
    return sendJson(res, 400, { error: "Paste a YouTube, Spotify, or Deezer song link." });
  }

  let u;
  try {
    u = new URL(input.startsWith("http://") || input.startsWith("https://") ? input : `https://${input}`);
  } catch (_) {
    return sendJson(res, 400, { error: "Please paste a valid YouTube, Spotify, or Deezer link." });
  }

  if (u.protocol !== "https:" && u.protocol !== "http:") {
    return sendJson(res, 400, { error: "Only YouTube, Spotify, or Deezer links are supported." });
  }

  const host = u.hostname.toLowerCase();

  if (
    host === "youtu.be" ||
    host === "youtube.com" ||
    host === "www.youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com"
  ) {
    let videoId = "";
    if (host === "youtu.be") {
      videoId = u.pathname.replace(/^\/+/, "").split("/")[0] || "";
    } else if (u.pathname === "/watch") {
      videoId = u.searchParams.get("v") || "";
    } else {
      const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})/);
      if (m) videoId = m[1];
    }

    if (!YT_ID_RE.test(videoId)) {
      return sendJson(res, 400, { error: "Could not find a valid YouTube video ID in that link." });
    }

    const startSec = parseYouTubeTime(u.searchParams.get("t") || u.searchParams.get("start"));
    let title = "YouTube Song";
    let artist = "YouTube";
    let artwork = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    const oembedRes = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
      { headers: { Accept: "application/json" } }
    )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);

    if (oembedRes) {
      if (oembedRes.title) title = String(oembedRes.title);
      if (oembedRes.author_name) artist = String(oembedRes.author_name);
      if (oembedRes.thumbnail_url) artwork = String(oembedRes.thumbnail_url);
    }

    const durationSecs = await fetchYouTubeVideoDuration(videoId, title !== "YouTube Song" ? title : "");

    const song = sanitizeSong({
      provider: "youtube",
      id: videoId,
      title,
      artist,
      artwork,
      duration: durationSecs > 0 ? durationSecs : undefined,
      clipStart: startSec
    });
    return sendJson(res, 200, { song });
  }

  if (host === "open.spotify.com" || host === "play.spotify.com") {
    const m = u.pathname.match(/^\/(?:intl-[a-z-]+\/)?track\/([a-zA-Z0-9]{22})/);
    if (!m) {
      return sendJson(res, 400, { error: "Please paste a direct Spotify track link (open.spotify.com/track/...)." });
    }
    const trackId = m[1];
    let title = "Spotify Track";
    let artist = "Spotify";
    let artwork = "";

    try {
      const resp = await fetch(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${trackId}`)}`,
        { headers: { Accept: "application/json" } }
      );
      if (resp.ok) {
        const meta = await resp.json();
        if (meta && meta.title) title = String(meta.title);
        if (meta && meta.thumbnail_url) artwork = String(meta.thumbnail_url);
      }
    } catch (_) {}

    const song = sanitizeSong({ provider: "spotify", id: trackId, title, artist, artwork });
    return sendJson(res, 200, { song });
  }

  if (host === "deezer.com" || host === "www.deezer.com" || host === "m.deezer.com") {
    const m = u.pathname.match(/^\/(?:[a-z]{2}\/)?track\/(\d{1,15})/);
    if (!m) {
      return sendJson(res, 400, { error: "Please paste a direct Deezer track link (deezer.com/track/...)." });
    }
    const trackId = m[1];
    try {
      const resp = await fetch(`https://api.deezer.com/track/${trackId}`, {
        headers: { Accept: "application/json" }
      });
      if (!resp.ok) return sendJson(res, 404, { error: "Could not load that Deezer track." });
      const t = await resp.json();
      if (!t || !t.id || !t.title) return sendJson(res, 404, { error: "Deezer track not found." });
      if (t.preview) cacheDeezerPreview(trackId, t.preview);
      const song = sanitizeSong({
        provider: "deezer",
        id: String(t.id),
        title: t.title,
        artist: (t.artist && t.artist.name) || "",
        duration: t.duration,
        artwork: (t.album && (t.album.cover_medium || t.album.cover)) || ""
      });
      return sendJson(res, 200, { song });
    } catch (_) {
      return sendJson(res, 502, { error: "Could not load that Deezer link right now." });
    }
  }

  return sendJson(res, 400, { error: "Unsupported link. Try a YouTube, Spotify, or Deezer song URL." });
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
        return sendJson(res, 200, { results: merged.slice(0, 25) });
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
  const cached = getCachedDeezerPreview(trackId);
  const previewUrl = cached || (await fetchAndCacheDeezerPreview(trackId));
  if (!previewUrl) {
    res.writeHead(404);
    return res.end("Preview unavailable");
  }
  res.writeHead(302, {
    Location: previewUrl,
    "Cache-Control": "private, max-age=300"
  });
  res.end();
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

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
};

const HTML_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https://cdn-images.dzcdn.net https://e-cdns-images.dzcdn.net https://i.ytimg.com https://i.scdn.co https://*.scdn.co https://*.spotifycdn.com https://*.mzstatic.com",
  "media-src 'self' https://*.dzcdn.net https://*.deezer.com https://*.mzstatic.com",
  "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://open.spotify.com",
  "connect-src 'self'",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'"
].join("; ");

const MAX_SSE_GLOBAL = 200;
const MAX_SSE_PER_IP = 15;
const ssePerIp = new Map();
const ROOT_RESOLVED = path.resolve(ROOT_DIR);
const ROOT_PREFIX = ROOT_RESOLVED.endsWith(path.sep) ? ROOT_RESOLVED : ROOT_RESOLVED + path.sep;
const ALLOWED_ROOT_FILES = new Set(["index.html", "mobile.html", "favicon.ico"]);

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function sendBodyError(res, err, fallbackMsg) {
  const status = err && typeof err.status === "number" ? err.status : 400;
  return sendJson(res, status, { error: (err && err.message) || fallbackMsg });
}

function readJsonBody(req, maxBytes = 16384) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let settled = false;
    const chunks = [];
    req.on("data", (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > maxBytes) {
        settled = true;
        const err = new Error("Payload too large");
        err.status = 413;
        reject(err);
        req.pause();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        if (!raw) return resolve({});
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          const err = new Error("Request body must be a JSON object");
          err.status = 400;
          return reject(err);
        }
        resolve(parsed);
      } catch (_) {
        const err = new Error("Invalid JSON body");
        err.status = 400;
        reject(err);
      }
    });
    req.on("error", (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });
}

function isAllowedStaticPath(relPath) {
  if (!relPath || relPath.includes("\0") || relPath.includes("\\") || relPath.includes("..")) {
    return false;
  }
  const segments = relPath.split("/");
  if (segments.some((s) => !s || s === "." || s === ".." || s.startsWith("."))) {
    return false;
  }
  const lower = relPath.toLowerCase();
  if (segments.length === 1) {
    return ALLOWED_ROOT_FILES.has(lower);
  }
  if (segments.length === 2) {
    const dir = segments[0].toLowerCase();
    const file = segments[1].toLowerCase();
    if (dir === "styles" && file.endsWith(".css")) return true;
    if (dir === "js" && file.endsWith(".js")) return true;
  }
  return false;
}

function normalizeIp(raw) {
  const ip = String(raw || "local").replace(/^::ffff:/i, "");
  return ip === "::1" ? "127.0.0.1" : ip;
}

async function handleRequest(req, res) {
  let urlObj;
  try {
    urlObj = new URL(req.url || "/", "http://localhost");
  } catch (_) {
    return sendJson(res, 400, { error: "Malformed request URL." });
  }
  const pathname = urlObj.pathname;
  const clientIp = normalizeIp(req.socket.remoteAddress);

  // 1. SSE Real-Time Event Stream (with per-IP & global connection caps)
  if (req.method === "GET" && pathname === "/api/events") {
    const ipCount = ssePerIp.get(clientIp) || 0;
    if (sseClients.size >= MAX_SSE_GLOBAL || ipCount >= MAX_SSE_PER_IP) {
      return sendJson(res, 429, { error: "Too many live harbor connections from this device." });
    }
    req.setTimeout(0);
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive"
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ count: lanterns.filter((l) => !l.released).length })}\n\n`);
    sseClients.add(res);
    ssePerIp.set(clientIp, ipCount + 1);
    const cleanup = () => {
      if (sseClients.delete(res)) {
        const next = (ssePerIp.get(clientIp) || 1) - 1;
        if (next <= 0) ssePerIp.delete(clientIp);
        else ssePerIp.set(clientIp, next);
      }
    };
    req.on("close", cleanup);
    res.on("close", cleanup);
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

  // 3. POST /api/lanterns (publish a public lantern — rate-limited & sanitized)
  if (req.method === "POST" && pathname === "/api/lanterns") {
    try {
      if (!checkRateLimit("lanterns", clientIp, 20)) {
        return sendJson(res, 429, { error: "Please wait a moment before lighting another lantern." });
      }
      const body = await readJsonBody(req);
      const message = cleanText(body.message, 1000);
      if (message.length < 2) {
        return sendJson(res, 400, { error: "Please write a few words before lighting your lantern." });
      }
      const recipient = cleanText(body.recipient, 72);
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
        witnessedBy: [],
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
      return sendBodyError(res, err, "Could not light lantern.");
    }
  }

  // 4. POST /api/lanterns/:id/witness (one warm light per device per lantern; wave animation stays local!)
  const witnessMatch = pathname.match(/^\/api\/lanterns\/([a-zA-Z0-9_-]+)\/witness$/);
  if (req.method === "POST" && witnessMatch) {
    try {
      if (!checkRateLimit("witness", clientIp, 45)) {
        return sendJson(res, 429, { error: "Please pause a moment before sending more warm light." });
      }
      const id = witnessMatch[1];
      const target = lanterns.find((l) => l.id === id && !l.released);
      if (!target) return sendJson(res, 404, { error: "Lantern not found." });

      const body = await readJsonBody(req);
      const rawClient =
        body && typeof body.clientId === "string" && body.clientId.trim().length >= 4
          ? cleanText(body.clientId, 80)
          : clientIp;
      const witnessKey = hashToken(rawClient);

      if (!Array.isArray(target.witnessedBy)) target.witnessedBy = [];
      if (target.witnessedBy.includes(witnessKey)) {
        return sendJson(res, 409, {
          ok: false,
          alreadyWitnessed: true,
          witnessCount: typeof target.witnessCount === "number" ? target.witnessCount : 0,
          error: "You already sent warm light to this lantern."
        });
      }

      if (target.witnessedBy.length < MAX_WITNESS_KEYS) {
        target.witnessedBy.push(witnessKey);
      }
      target.witnessCount = (typeof target.witnessCount === "number" ? target.witnessCount : 0) + 1;
      persistStore();
      // Broadcast count metadata only (never fires a wave animation on other people's screens!)
      broadcastEvent("lantern:witnessCount", { id, witnessCount: target.witnessCount });
      return sendJson(res, 200, { ok: true, alreadyWitnessed: false, witnessCount: target.witnessCount });
    } catch (err) {
      return sendBodyError(res, err, "Could not send warm light.");
    }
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

      if (!checkRateLimit("whispers", clientIp, 8)) {
        return sendJson(res, 429, { error: "Please pause a moment before sending another whisper." });
      }

      const body = await readJsonBody(req);
      const text = cleanText(body.text, 160);
      const from = cleanText(body.from, 40);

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
      return sendBodyError(res, err, "Could not send whisper.");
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
      return sendBodyError(res, err, "Could not load whispers.");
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
      return sendBodyError(res, err, "Could not dismiss whisper.");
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
      return sendBodyError(res, err, "Could not release lantern.");
    }
  }

  // 7. GET /api/songs/search?q=...
  if (req.method === "GET" && pathname === "/api/songs/search") {
    if (!checkRateLimit("songs", clientIp, 45)) {
      return sendJson(res, 429, { error: "Too many music searches. Please pause briefly." });
    }
    return handleMusicSearch(urlObj.searchParams.get("q") || "", res);
  }

  // 7b. GET /api/songs/resolve?url=...
  if (req.method === "GET" && pathname === "/api/songs/resolve") {
    if (!checkRateLimit("songs", clientIp, 45)) {
      return sendJson(res, 429, { error: "Too many link lookups. Please pause briefly." });
    }
    return handleSongLinkResolve(urlObj.searchParams.get("url") || "", res);
  }

  // 7c. GET /api/songs/full-source?title=...&artist=...&duration=...
  if (req.method === "GET" && pathname === "/api/songs/full-source") {
    if (!checkRateLimit("songs", clientIp, 45)) {
      return sendJson(res, 429, { error: "Too many song lookups. Please pause briefly." });
    }
    return handleFullSongSource(urlObj, res);
  }

  // 8. GET /api/songs/stream/deezer/:id
  const dzStreamMatch = pathname.match(/^\/api\/songs\/stream\/deezer\/(\d{1,15})$/);
  if (req.method === "GET" && dzStreamMatch) {
    return handleDeezerStreamRedirect(dzStreamMatch[1], res);
  }

  // 9. Static File Serving (strict public asset ALLOWLIST — immune to case/traversal/dotfile bypass!)
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Method Not Allowed");
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch (_) {
    res.writeHead(400, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Bad Request");
  }

  const relPath = decodedPath === "/" ? "index.html" : decodedPath.replace(/^\/+/, "");
  if (!isAllowedStaticPath(relPath)) {
    res.writeHead(403, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Forbidden");
  }

  const fullPath = path.resolve(ROOT_DIR, relPath);
  const fullCheck = process.platform === "win32" ? fullPath.toLowerCase() : fullPath;
  const rootCheck = process.platform === "win32" ? ROOT_PREFIX.toLowerCase() : ROOT_PREFIX;
  if (!fullCheck.startsWith(rootCheck)) {
    res.writeHead(403, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Forbidden");
  }

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Not Found");
    }
    const ext = path.extname(fullPath).toLowerCase();
    const headers = {
      ...SECURITY_HEADERS,
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Cache-Control": "no-store, no-cache, must-revalidate"
    };
    if (ext === ".html") {
      headers["Content-Security-Policy"] = HTML_CSP;
    }
    res.writeHead(200, headers);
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
warmDeezerPreviewCache();
setInterval(warmDeezerPreviewCache, 10 * 60 * 1000);

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error("Unhandled error:", err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: "Internal server error" });
    }
  });
});

// Guard against Slowloris / hung sockets while keeping SSE streams alive
server.headersTimeout = 15000;
server.requestTimeout = 30000;
server.keepAliveTimeout = 65000;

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
