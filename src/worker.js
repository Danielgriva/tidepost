/* Tidepost — Cloudflare Worker + SQLite Durable Object (HarborRoom)
 * - 24/7 globally hosted shared harbor on Cloudflare Workers Free tier.
 * - Persistent SQLite storage in a single strongly-consistent Durable Object:
 *   lanterns, atomic one-warm-light-per-device witnesses, and strictly private author-only whispers.
 * - Real-time broadcast via Durable Objects Hibernation WebSocket API (0 GB-s duration while idle).
 * - Dedicated live music search (YouTube Data API v3 / Spotify Web API when configured as Worker secrets,
 *   plus Deezer Public Music API zero-key fallback) & edge-cached Deezer preview redirects.
 */

import { DurableObject } from "cloudflare:workers";
import DEMO_50_LANTERNS from "./demo-lanterns.json";

const VALID_RITUALS = new Set(["keep", "unsaid", "letgo"]);
const VALID_PIGMENTS = new Set([
  "beeswax",
  "persimmon",
  "sakura",
  "amber",
  "celadon",
  "indigo",
  "plum",
  "seasalt"
]);
const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const SP_ID_RE = /^[a-zA-Z0-9]{22}$/;
const DZ_ID_RE = /^\d{1,15}$/;
const HARSH_WORDS_RE = /\b(kill\s+yourself|kys|go\s+die)\b/i;

const MAX_BODY_BYTES = 16384;
const MAX_STORED_LANTERNS = 500;
const MAX_WITNESS_KEYS = 5000;
const MAX_WHISPERS_PER_LANTERN = 60;
const MAX_WS_GLOBAL = 200;
const MAX_WS_PER_IP = 15;

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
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
// Shared Utilities (Web Crypto, Validation, Sanitization, JSON Responses)
// =============================================================================

const encoder = new TextEncoder();

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...SECURITY_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function textResponse(body, status = 200) {
  return new Response(body, {
    status,
    headers: {
      ...SECURITY_HEADERS,
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function cleanText(raw, maxLen) {
  return String(raw || "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .trim()
    .slice(0, maxLen);
}

function normalizeIp(request) {
  const raw = request.headers.get("CF-Connecting-IP") || "local";
  const ip = String(raw).replace(/^::ffff:/i, "");
  return ip === "::1" ? "127.0.0.1" : ip;
}

function randomHex(byteCount) {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

async function sha256Hex(input) {
  const buf = await crypto.subtle.digest("SHA-256", encoder.encode(String(input)));
  const bytes = new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

async function verifyOwnerHash(expectedHash, ownerToken) {
  if (typeof expectedHash !== "string" || !expectedHash || typeof ownerToken !== "string" || !ownerToken) {
    return false;
  }
  const actualHash = await sha256Hex(ownerToken);
  const a = encoder.encode(actualHash);
  const b = encoder.encode(expectedHash);
  if (a.byteLength !== b.byteLength) return false;
  return crypto.subtle.timingSafeEqual(a, b);
}

async function readJsonBody(request, maxBytes = MAX_BODY_BYTES) {
  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (contentLength > maxBytes) {
    try {
      if (request.body) await request.body.cancel();
    } catch (_) {}
    const err = new Error("Payload too large");
    err.status = 413;
    throw err;
  }

  const reader = request.body ? request.body.getReader() : null;
  if (!reader) return {};

  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch (_) {}
        const err = new Error("Payload too large");
        err.status = 413;
        throw err;
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch (_) {}
  }

  if (total === 0) return {};
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const raw = new TextDecoder().decode(merged);
  if (!raw.trim()) return {};

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (_) {
    const err = new Error("Invalid JSON body");
    err.status = 400;
    throw err;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    const err = new Error("Request body must be a JSON object");
    err.status = 400;
    throw err;
  }
  return parsed;
}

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

  const artwork = isAllowedHost(raw.artwork, [
    "ytimg.com",
    "scdn.co",
    "spotifycdn.com",
    "dzcdn.net",
    "deezer.com"
  ])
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

  const out = { provider, id, title, artist, artwork, trackUrl, lyric };

  const dur = Number(raw.duration);
  if (Number.isFinite(dur) && dur > 0 && dur <= 7200) {
    out.duration = Math.round(dur);
  }

  // Optional full-song YouTube ID (lets any searched or linked track play a chosen 30s slice of the whole song)
  const rawYtId =
    provider === "youtube"
      ? id
      : typeof raw.youtubeId === "string" && YT_ID_RE.test(raw.youtubeId.trim())
        ? raw.youtubeId.trim()
        : "";
  if (rawYtId && provider !== "youtube") {
    out.youtubeId = rawYtId;
  }

  // Fixed 30-second clip window across the entire song (clamped safely to song duration)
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

// =============================================================================
// Music Search (Accurate Exact-Title Ranker, 20-25 Results), Link Resolver & Preview Cache
// =============================================================================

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

    // Penalize cover/karaoke spam (including "Song - Original Artist" stuffed into title by another uploader)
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

  // Pass 1: strict 1-per-(baseTitle, artist) so results are genuinely diverse
  for (const item of scored) {
    const idStr = String(item.t.id);
    if (seenIds.has(idStr)) continue;
    if ((seenPairs.get(item.dedupKey) || 0) >= 1) continue;
    seenIds.add(idStr);
    seenPairs.set(item.dedupKey, 1);
    out.push(item.t);
    if (out.length >= targetCount) return out;
  }

  // Pass 2: if fewer than targetCount, allow alternate versions (acoustic/live/remaster)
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

async function getSpotifyAccessToken(env) {
  const clientId = String(env.SPOTIFY_CLIENT_ID || "").trim();
  const clientSecret = String(env.SPOTIFY_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) return null;

  const cache = caches.default;
  const cacheKey = new Request("https://tidepost.internal/cache/spotify-token");
  const cached = await cache.match(cacheKey);
  if (cached) {
    const token = await cached.text();
    if (token) return token;
  }

  const creds = btoa(`${clientId}:${clientSecret}`);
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
  const token = String(data.access_token || "");
  if (!token) return null;
  const ttl = Math.max(60, Math.min(3500, (Number(data.expires_in) || 3600) - 60));
  await cache.put(
    cacheKey,
    new Response(token, { headers: { "Cache-Control": `public, max-age=${ttl}` } })
  );
  return token;
}

async function searchYouTubeApi(query, env) {
  const apiKey = String(env.YOUTUBE_API_KEY || "").trim();
  if (!apiKey) return [];
  const url =
    `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&videoCategoryId=10&maxResults=25` +
    `&q=${encodeURIComponent(query)}&key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(5500) });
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
        artwork: ((sn.thumbnails && (sn.thumbnails.medium || sn.thumbnails.default)) || {}).url || ""
      });
    })
    .filter(Boolean);
}

async function searchSpotifyApi(query, env) {
  const token = await getSpotifyAccessToken(env);
  if (!token) return [];
  const url = `https://api.spotify.com/v1/search?type=track&limit=25&q=${encodeURIComponent(query)}`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(5500)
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
        duration: track.duration_ms ? Math.round(track.duration_ms / 1000) : undefined,
        artwork:
          track.album && Array.isArray(track.album.images) && track.album.images.length > 0
            ? track.album.images[track.album.images.length - 1].url || track.album.images[0].url
            : ""
      })
    )
    .filter(Boolean);
}

async function fetchDeezerTrackBatch(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const resp = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(6500)
      });
      if (!resp.ok) continue;
      const data = await resp.json();
      if (data && data.error && data.error.code === 4 && attempt === 0) {
        // Deezer transient shared-IP quota limit: brief backoff & single retry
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

async function searchDeezerApi(query, ctx) {
  try {
    const cache = caches.default;
    const normKey = normalizeSearchText(query);
    const searchCacheKey = normKey
      ? new Request(`https://tidepost.internal/cache/song-search/v2/${encodeURIComponent(normKey)}`)
      : null;

    if (searchCacheKey) {
      const cached = await cache.match(searchCacheKey);
      if (cached) {
        const hit = await cached.json().catch(() => null);
        if (Array.isArray(hit) && hit.length > 0) return hit;
      }
    }

    const encoded = encodeURIComponent(query);
    // Primary call fetches 60 tracks in a single request (halves Deezer quota usage on shared edge IPs)
    const broad = await fetchDeezerTrackBatch(
      `https://api.deezer.com/search/track?q=${encoded}&limit=60`
    );

    let combined = broad;
    // Only issue a second strict call if broad returned fewer than 25 candidates or has no exact title match yet
    const hasExactTitle = broad.some(
      (t) => t && t.title && (normalizeSearchText(t.title) === normKey || extractBaseTitle(t.title) === normKey)
    );
    if (broad.length < 25 || !hasExactTitle) {
      const strict = await fetchDeezerTrackBatch(
        `https://api.deezer.com/search/track?q=${encoded}&strict=on&limit=40`
      );
      if (strict.length > 0) combined = [...broad, ...strict];
    }

    const ranked = rankAndDedupDeezerTracks(combined, query, 25);

    for (const t of ranked) {
      const id = String(t.id);
      if (t.preview && DZ_ID_RE.test(id) && isAllowedHost(t.preview, ["dzcdn.net", "deezer.com"])) {
        const key = new Request(`https://tidepost.internal/cache/deezer-preview/${id}`);
        const res = new Response(t.preview, {
          headers: { "Cache-Control": "public, max-age=600" }
        });
        ctx.waitUntil(cache.put(key, res));
      }
    }

    const results = ranked
      .map((t) =>
        sanitizeSong({
          provider: "deezer",
          id: String(t.id),
          title: t.title,
          artist: (t.artist && t.artist.name) || "",
          duration: t.duration,
          artwork: (t.album && (t.album.cover_medium || t.album.cover)) || ""
        })
      )
      .filter(Boolean);

    if (searchCacheKey && results.length > 0) {
      ctx.waitUntil(
        cache.put(
          searchCacheKey,
          new Response(JSON.stringify(results), {
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "public, max-age=600"
            }
          })
        )
      );
    }

    return results;
  } catch (err) {
    console.error(JSON.stringify({ event: "deezer_search_error", message: String(err) }));
    return [];
  }
}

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

  // 1. Search by exact video title via YouTube results (works reliably from Cloudflare edge IPs!)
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

  // 2. Fallback to Invidious search/video metadata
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

  // 3. Watch page fallback (works on non-datacenter IPs)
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

async function handleFullSongSource(url, env, ctx) {
  const title = cleanText(url.searchParams.get("title") || "", 120);
  const artist = cleanText(url.searchParams.get("artist") || "", 100);
  const targetDur = Math.max(0, Math.min(7200, parseInt(url.searchParams.get("duration") || "0", 10) || 0));

  if (title.length < 1) {
    return jsonResponse({ error: "Missing song title." }, 400);
  }

  const cache = caches.default;
  const cacheSlug = encodeURIComponent(`${normalizeSearchText(title)}|${normalizeSearchText(artist)}|${targetDur}`);
  const cacheKey = new Request(`https://tidepost.internal/cache/full-song/v1/${cacheSlug}`);
  const cached = await cache.match(cacheKey);
  if (cached) {
    const hit = await cached.json().catch(() => null);
    if (hit && hit.youtubeId) return jsonResponse(hit, 200);
  }

  const searchQuery = `${title} ${artist} official audio`.trim();
  let candidates = [];

  // 1. Official YouTube Data API v3 if key is configured
  if (String(env.YOUTUBE_API_KEY || "").trim()) {
    const apiHits = await searchYouTubeApi(searchQuery, env).catch(() => []);
    candidates = apiHits.map((h) => ({
      youtubeId: h.id,
      title: h.title,
      channel: h.artist || "",
      duration: targetDur || 240
    }));
  }

  // 2. Public YouTube search HTML, with public Invidious JSON fallback
  if (candidates.length === 0) {
    candidates = await searchYouTubeCandidatesFromHtml(searchQuery);
  }
  if (candidates.length === 0) {
    candidates = await searchYouTubeCandidatesFromInvidious(searchQuery);
  }

  if (candidates.length === 0) {
    return jsonResponse({ found: false }, 200);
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
  if (!chosen) return jsonResponse({ found: false }, 200);

  const payload = {
    found: true,
    youtubeId: chosen.youtubeId,
    duration: chosen.duration || targetDur || 240
  };

  ctx.waitUntil(
    cache.put(
      cacheKey,
      new Response(JSON.stringify(payload), {
        headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=86400" }
      })
    )
  );

  return jsonResponse(payload, 200);
}

async function handleSongLinkResolve(rawUrl, ctx) {
  const input = String(rawUrl || "").trim().slice(0, 500);
  if (!input) {
    return jsonResponse({ error: "Paste a YouTube, Spotify, or Deezer song link." }, 400);
  }

  let u;
  try {
    u = new URL(input.startsWith("http://") || input.startsWith("https://") ? input : `https://${input}`);
  } catch (_) {
    return jsonResponse({ error: "Please paste a valid YouTube, Spotify, or Deezer link." }, 400);
  }

  if (u.protocol !== "https:" && u.protocol !== "http:") {
    return jsonResponse({ error: "Only YouTube, Spotify, or Deezer links are supported." }, 400);
  }

  const host = u.hostname.toLowerCase();

  // 1. YouTube / YouTube Music / youtu.be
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
      return jsonResponse({ error: "Could not find a valid YouTube video ID in that link." }, 400);
    }

    const startSec = parseYouTubeTime(u.searchParams.get("t") || u.searchParams.get("start"));
    let title = "YouTube Song";
    let artist = "YouTube";
    let artwork = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    const oembedRes = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
      { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(5500) }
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
    return jsonResponse({ song }, 200);
  }

  // 2. Spotify track link
  if (host === "open.spotify.com" || host === "play.spotify.com") {
    const m = u.pathname.match(/^\/(?:intl-[a-z-]+\/)?track\/([a-zA-Z0-9]{22})/);
    if (!m) {
      return jsonResponse({ error: "Please paste a direct Spotify track link (open.spotify.com/track/...)." }, 400);
    }
    const trackId = m[1];
    let title = "Spotify Track";
    let artist = "Spotify";
    let artwork = "";

    try {
      const oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${trackId}`)}`;
      const resp = await fetch(oembedUrl, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(5500)
      });
      if (resp.ok) {
        const meta = await resp.json();
        if (meta && meta.title) title = String(meta.title);
        if (meta && meta.thumbnail_url) artwork = String(meta.thumbnail_url);
      }
    } catch (_) {}

    const song = sanitizeSong({
      provider: "spotify",
      id: trackId,
      title,
      artist,
      artwork
    });
    return jsonResponse({ song }, 200);
  }

  // 3. Deezer track link
  if (host === "deezer.com" || host === "www.deezer.com" || host === "m.deezer.com") {
    const m = u.pathname.match(/^\/(?:[a-z]{2}\/)?track\/(\d{1,15})/);
    if (!m) {
      return jsonResponse({ error: "Please paste a direct Deezer track link (deezer.com/track/...)." }, 400);
    }
    const trackId = m[1];
    try {
      const resp = await fetch(`https://api.deezer.com/track/${trackId}`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(5500)
      });
      if (!resp.ok) return jsonResponse({ error: "Could not load that Deezer track." }, 404);
      const t = await resp.json();
      if (!t || !t.id || !t.title) return jsonResponse({ error: "Deezer track not found." }, 404);
      if (t.preview && isAllowedHost(t.preview, ["dzcdn.net", "deezer.com"])) {
        const cacheKey = new Request(`https://tidepost.internal/cache/deezer-preview/${trackId}`);
        ctx.waitUntil(
          caches.default.put(
            cacheKey,
            new Response(t.preview, { headers: { "Cache-Control": "public, max-age=600" } })
          )
        );
      }
      const song = sanitizeSong({
        provider: "deezer",
        id: String(t.id),
        title: t.title,
        artist: (t.artist && t.artist.name) || "",
        duration: t.duration,
        artwork: (t.album && (t.album.cover_medium || t.album.cover)) || ""
      });
      return jsonResponse({ song }, 200);
    } catch (_) {
      return jsonResponse({ error: "Could not load that Deezer link right now." }, 502);
    }
  }

  return jsonResponse({ error: "Unsupported link. Try a YouTube, Spotify, or Deezer song URL." }, 400);
}

async function handleMusicSearch(query, env, ctx) {
  const clean = String(query || "").trim().slice(0, 120);
  if (clean.length < 2) {
    return jsonResponse({ results: [] }, 200);
  }

  const hasYt = Boolean(String(env.YOUTUBE_API_KEY || "").trim());
  const hasSp = Boolean(
    String(env.SPOTIFY_CLIENT_ID || "").trim() && String(env.SPOTIFY_CLIENT_SECRET || "").trim()
  );

  try {
    if (hasYt || hasSp) {
      const [ytResults, spResults] = await Promise.all([
        hasYt ? searchYouTubeApi(clean, env).catch(() => []) : Promise.resolve([]),
        hasSp ? searchSpotifyApi(clean, env).catch(() => []) : Promise.resolve([])
      ]);
      const merged = [];
      const maxLen = Math.max(ytResults.length, spResults.length);
      for (let i = 0; i < maxLen; i++) {
        if (ytResults[i]) merged.push(ytResults[i]);
        if (spResults[i]) merged.push(spResults[i]);
      }
      if (merged.length > 0) {
        return jsonResponse({ results: merged.slice(0, 25) }, 200);
      }
    }

    const dzResults = await searchDeezerApi(clean, ctx);
    return jsonResponse({ results: dzResults }, 200);
  } catch (_) {
    return jsonResponse({ results: [] }, 200);
  }
}

async function handleDeezerStreamRedirect(trackId, ctx) {
  if (!DZ_ID_RE.test(trackId)) {
    return textResponse("Invalid track ID", 400);
  }

  const cache = caches.default;
  const cacheKey = new Request(`https://tidepost.internal/cache/deezer-preview/${trackId}`);
  const cached = await cache.match(cacheKey);
  let previewUrl = cached ? await cached.text() : "";

  if (!isAllowedHost(previewUrl, ["dzcdn.net", "deezer.com"])) {
    previewUrl = "";
    try {
      const resp = await fetch(`https://api.deezer.com/track/${trackId}`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(5500)
      });
      if (resp.ok) {
        const track = await resp.json();
        const candidate = track && typeof track.preview === "string" ? track.preview : "";
        if (isAllowedHost(candidate, ["dzcdn.net", "deezer.com"])) {
          previewUrl = candidate;
          ctx.waitUntil(
            cache.put(
              cacheKey,
              new Response(previewUrl, { headers: { "Cache-Control": "public, max-age=600" } })
            )
          );
        }
      }
    } catch (_) {
      previewUrl = "";
    }
  }

  if (!previewUrl) {
    return textResponse("Preview unavailable", 404);
  }

  return new Response(null, {
    status: 302,
    headers: {
      ...SECURITY_HEADERS,
      Location: previewUrl,
      "Cache-Control": "private, max-age=300"
    }
  });
}

// =============================================================================
// Durable Object: HarborRoom (SQLite Storage + Hibernation WebSockets)
// =============================================================================

export class HarborRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.rateBuckets = new Map();
    this.schemaReady = false;
  }

  ensureInitialized() {
    if (this.schemaReady) return;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS lanterns (
          id TEXT PRIMARY KEY,
          ritual TEXT NOT NULL,
          pigment TEXT NOT NULL,
          recipient TEXT NOT NULL,
          message TEXT NOT NULL,
          song_json TEXT,
          allow_whispers INTEGER NOT NULL DEFAULT 1,
          witness_count INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          released INTEGER NOT NULL DEFAULT 0,
          is_seed INTEGER NOT NULL DEFAULT 0,
          owner_hash TEXT,
          sort_order INTEGER NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_lanterns_active_order
          ON lanterns (released, sort_order DESC);

        CREATE TABLE IF NOT EXISTS witnesses (
          lantern_id TEXT NOT NULL,
          witness_key TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (lantern_id, witness_key)
        );

        CREATE TABLE IF NOT EXISTS whispers (
          id TEXT PRIMARY KEY,
          lantern_id TEXT NOT NULL,
          sender TEXT NOT NULL,
          body TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_whispers_lantern
          ON whispers (lantern_id, created_at DESC);

        CREATE TABLE IF NOT EXISTS meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
      `);

      const seededRow = this.sql
        .exec("SELECT value FROM meta WHERE key = 'seeded_v1'")
        .toArray()[0];

      if (!seededRow) {
        const baseOrder = SEED_LANTERNS.length;
        for (let i = 0; i < SEED_LANTERNS.length; i++) {
          const item = SEED_LANTERNS[i];
          this.sql.exec(
            `INSERT OR IGNORE INTO lanterns (
              id, ritual, pigment, recipient, message, song_json,
              allow_whispers, witness_count, created_at, released, is_seed, owner_hash, sort_order
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            item.id,
            item.ritual,
            item.pigment,
            item.recipient || "",
            item.message,
            item.song ? JSON.stringify(item.song) : null,
            item.allowWhispers ? 1 : 0,
            item.witnessCount || 0,
            item.createdAt,
            0,
            item.isSeed ? 1 : 0,
            null,
            baseOrder - i
          );
        }
        this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('seeded_v1', '1')");
      }

      const seededDemo50 = this.sql
        .exec("SELECT value FROM meta WHERE key = 'seeded_demo_50_v1'")
        .toArray()[0];

      if (!seededDemo50) {
        const minRow = this.sql
          .exec("SELECT MIN(sort_order) AS min_ord FROM lanterns")
          .toArray()[0];
        const startOrder = (Number(minRow && minRow.min_ord) || 1) - 1;
        for (let i = 0; i < DEMO_50_LANTERNS.length; i++) {
          const item = DEMO_50_LANTERNS[i];
          this.sql.exec(
            `INSERT OR IGNORE INTO lanterns (
              id, ritual, pigment, recipient, message, song_json,
              allow_whispers, witness_count, created_at, released, is_seed, owner_hash, sort_order
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            item.id,
            item.ritual,
            item.pigment,
            item.recipient || "",
            item.message,
            item.song ? JSON.stringify(item.song) : null,
            item.allowWhispers ? 1 : 0,
            item.witnessCount || 0,
            item.createdAt,
            0,
            item.isSeed ? 1 : 0,
            null,
            startOrder - i
          );
        }
        this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('seeded_demo_50_v1', '1')");
      }
    });
    this.schemaReady = true;
  }

  checkRateLimit(bucketName, ip, maxRequests, windowMs = 60 * 1000) {
    let map = this.rateBuckets.get(bucketName);
    if (!map) {
      map = new Map();
      this.rateBuckets.set(bucketName, map);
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
    if (map.size > 1000) {
      for (const [k, list] of map.entries()) {
        const fresh = list.filter((ts) => now - ts < windowMs);
        if (fresh.length === 0) map.delete(k);
        else map.set(k, fresh);
      }
    }
    return true;
  }

  rowToPublicLantern(row) {
    let song = null;
    if (row.song_json) {
      try {
        song = JSON.parse(row.song_json);
      } catch (_) {
        song = null;
      }
    }
    const isSeed = Boolean(row.is_seed);
    return {
      id: row.id,
      ritual: row.ritual,
      pigment: row.pigment,
      recipient: row.recipient || "",
      message: row.message,
      song,
      createdAt: row.created_at,
      released: Boolean(row.released),
      isSeed,
      allowWhispers: isSeed ? false : Boolean(row.allow_whispers),
      witnessCount: Number(row.witness_count) || 0
    };
  }

  broadcast(eventName, payload) {
    const frame = JSON.stringify({ event: eventName, data: payload });
    const sockets = this.ctx.getWebSockets();
    for (const ws of sockets) {
      try {
        ws.send(frame);
      } catch (_) {
        try {
          ws.close(1011, "Send failed");
        } catch (_) {}
      }
    }
  }

  pruneOldLanterns() {
    const countRow = this.sql.exec("SELECT COUNT(*) AS cnt FROM lanterns").toArray()[0];
    const total = Number((countRow && countRow.cnt) || 0);
    if (total <= MAX_STORED_LANTERNS) return;

    const excess = total - MAX_STORED_LANTERNS;
    const victims = this.sql
      .exec(
        `SELECT id FROM lanterns
         WHERE is_seed = 0
         ORDER BY released DESC, sort_order ASC
         LIMIT ?`,
        excess
      )
      .toArray();

    for (const v of victims) {
      this.sql.exec("DELETE FROM whispers WHERE lantern_id = ?", v.id);
      this.sql.exec("DELETE FROM witnesses WHERE lantern_id = ?", v.id);
      this.sql.exec("DELETE FROM lanterns WHERE id = ?", v.id);
    }
  }

  async fetch(request) {
    this.ensureInitialized();
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method;
    const clientIp = normalizeIp(request);

    // 1. GET /api/ws — Hibernation WebSocket real-time channel
    if (method === "GET" && pathname === "/api/ws") {
      if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
        return textResponse("Expected WebSocket upgrade", 426);
      }

      const activeSockets = this.ctx.getWebSockets();
      if (activeSockets.length >= MAX_WS_GLOBAL) {
        return jsonResponse({ error: "Too many live harbor connections right now." }, 429);
      }

      let ipSockets = 0;
      for (const s of activeSockets) {
        const meta = s.deserializeAttachment();
        if (meta && meta.ip === clientIp) ipSockets += 1;
      }
      if (ipSockets >= MAX_WS_PER_IP) {
        return jsonResponse({ error: "Too many live harbor connections from this device." }, 429);
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ ip: clientIp });

      const countRow = this.sql
        .exec("SELECT COUNT(*) AS cnt FROM lanterns WHERE released = 0")
        .toArray()[0];
      try {
        server.send(
          JSON.stringify({
            event: "connected",
            data: { count: Number((countRow && countRow.cnt) || 0) }
          })
        );
      } catch (_) {}

      return new Response(null, { status: 101, webSocket: client });
    }

    // 2. GET /api/lanterns (all active public lanterns + optional ?q= search)
    if (method === "GET" && pathname === "/api/lanterns") {
      const q = (url.searchParams.get("q") || "").trim().toLowerCase();
      const rows = this.sql
        .exec("SELECT * FROM lanterns WHERE released = 0 ORDER BY sort_order DESC")
        .toArray();

      const allPublic = rows.map((r) => this.rowToPublicLantern(r));
      const filtered = q
        ? allPublic.filter((l) => {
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
          })
        : allPublic;

      return jsonResponse({
        lanterns: filtered,
        total: allPublic.length,
        transport: "ws"
      });
    }

    // 2b. GET /api/lanterns/:id
    const singleMatch = pathname.match(/^\/api\/lanterns\/([a-zA-Z0-9_-]+)$/);
    if (method === "GET" && singleMatch) {
      const row = this.sql
        .exec("SELECT * FROM lanterns WHERE id = ? AND released = 0", singleMatch[1])
        .toArray()[0];
      if (!row) {
        return jsonResponse({ error: "Lantern not found or already set adrift." }, 404);
      }
      return jsonResponse({ lantern: this.rowToPublicLantern(row) });
    }

    // 3. POST /api/lanterns
    if (method === "POST" && pathname === "/api/lanterns") {
      try {
        if (!this.checkRateLimit("lanterns", clientIp, 20)) {
          return jsonResponse({ error: "Please wait a moment before lighting another lantern." }, 429);
        }
        const body = await readJsonBody(request);
        const message = cleanText(body.message, 1000);
        if (message.length < 2) {
          return jsonResponse(
            { error: "Please write a few words before lighting your lantern." },
            400
          );
        }
        const recipient = cleanText(body.recipient, 72);
        const ritual = VALID_RITUALS.has(body.ritual) ? body.ritual : "keep";
        const pigment = VALID_PIGMENTS.has(body.pigment) ? body.pigment : "beeswax";
        const song = sanitizeSong(body.song);
        const allowWhispers = body.allowWhispers !== false;

        const ownerToken = randomHex(18);
        const ownerHash = await sha256Hex(ownerToken);
        const now = Date.now();
        const id = `lantern-${now}-${randomHex(3)}`;
        const createdAt = new Date(now).toISOString();

        const pub = this.ctx.storage.transactionSync(() => {
          const maxRow = this.sql
            .exec("SELECT COALESCE(MAX(sort_order), 0) AS m FROM lanterns")
            .toArray()[0];
          const nextOrder = Number((maxRow && maxRow.m) || 0) + 1;

          this.sql.exec(
            `INSERT INTO lanterns (
              id, ritual, pigment, recipient, message, song_json,
              allow_whispers, witness_count, created_at, released, is_seed, owner_hash, sort_order
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            id,
            ritual,
            pigment,
            recipient,
            message,
            song ? JSON.stringify(song) : null,
            allowWhispers ? 1 : 0,
            0,
            createdAt,
            0,
            0,
            ownerHash,
            nextOrder
          );
          this.pruneOldLanterns();
          return {
            id,
            ritual,
            pigment,
            recipient,
            message,
            song,
            createdAt,
            released: false,
            isSeed: false,
            allowWhispers,
            witnessCount: 0
          };
        });

        this.broadcast("lantern:created", pub);
        return jsonResponse({ lantern: pub, ownerToken }, 201);
      } catch (err) {
        return jsonResponse(
          { error: (err && err.message) || "Could not light lantern." },
          (err && err.status) || 400
        );
      }
    }

    // 4. POST /api/lanterns/:id/witness (strict one warm light per device per lantern)
    const witnessMatch = pathname.match(/^\/api\/lanterns\/([a-zA-Z0-9_-]+)\/witness$/);
    if (method === "POST" && witnessMatch) {
      try {
        if (!this.checkRateLimit("witness", clientIp, 45)) {
          return jsonResponse(
            { error: "Please pause a moment before sending more warm light." },
            429
          );
        }
        const id = witnessMatch[1];
        const body = await readJsonBody(request);
        const rawClient =
          body && typeof body.clientId === "string" && body.clientId.trim().length >= 4
            ? cleanText(body.clientId, 80)
            : clientIp;
        const witnessKey = await sha256Hex(rawClient);

        const result = this.ctx.storage.transactionSync(() => {
          const row = this.sql
            .exec("SELECT id, witness_count FROM lanterns WHERE id = ? AND released = 0", id)
            .toArray()[0];
          if (!row) return { notFound: true };

          const existing = this.sql
            .exec(
              "SELECT 1 AS hit FROM witnesses WHERE lantern_id = ? AND witness_key = ?",
              id,
              witnessKey
            )
            .toArray()[0];
          if (existing) {
            return { duplicate: true, witnessCount: Number(row.witness_count) || 0 };
          }

          const keyCountRow = this.sql
            .exec("SELECT COUNT(*) AS cnt FROM witnesses WHERE lantern_id = ?", id)
            .toArray()[0];
          if (Number((keyCountRow && keyCountRow.cnt) || 0) < MAX_WITNESS_KEYS) {
            this.sql.exec(
              "INSERT OR IGNORE INTO witnesses (lantern_id, witness_key, created_at) VALUES (?, ?, ?)",
              id,
              witnessKey,
              Date.now()
            );
          }

          const nextCount = (Number(row.witness_count) || 0) + 1;
          this.sql.exec("UPDATE lanterns SET witness_count = ? WHERE id = ?", nextCount, id);
          return { duplicate: false, witnessCount: nextCount };
        });

        if (result.notFound) {
          return jsonResponse({ error: "Lantern not found." }, 404);
        }
        if (result.duplicate) {
          return jsonResponse(
            {
              ok: false,
              alreadyWitnessed: true,
              witnessCount: result.witnessCount,
              error: "You already sent warm light to this lantern."
            },
            409
          );
        }

        // Broadcast count metadata only (never fires wave animation on other screens)
        this.broadcast("lantern:witnessCount", { id, witnessCount: result.witnessCount });
        return jsonResponse(
          { ok: true, alreadyWitnessed: false, witnessCount: result.witnessCount },
          200
        );
      } catch (err) {
        return jsonResponse(
          { error: (err && err.message) || "Could not send warm light." },
          (err && err.status) || 400
        );
      }
    }

    // 5. POST /api/lanterns/:id/whispers (visitor slips a private whisper to author)
    const whisperPostMatch = pathname.match(/^\/api\/lanterns\/([a-zA-Z0-9_-]+)\/whispers$/);
    if (method === "POST" && whisperPostMatch) {
      try {
        const id = whisperPostMatch[1];
        const row = this.sql
          .exec("SELECT id, is_seed, allow_whispers FROM lanterns WHERE id = ? AND released = 0", id)
          .toArray()[0];
        if (!row) return jsonResponse({ error: "Lantern not found." }, 404);
        if (row.is_seed || !row.allow_whispers) {
          return jsonResponse(
            { error: "This lantern is resting quietly without whispers." },
            403
          );
        }

        if (!this.checkRateLimit("whispers", clientIp, 8)) {
          return jsonResponse(
            { error: "Please pause a moment before sending another whisper." },
            429
          );
        }

        const body = await readJsonBody(request);
        const text = cleanText(body.text, 160);
        const from = cleanText(body.from, 40);
        if (text.length < 2) {
          return jsonResponse({ error: "Write a short quiet whisper before sending." }, 400);
        }
        if (HARSH_WORDS_RE.test(text)) {
          return jsonResponse({ error: "Please keep whispers kind and gentle." }, 400);
        }

        const now = Date.now();
        const wid = `w-${now}-${randomHex(3)}`;
        const createdAt = new Date(now).toISOString();

        this.ctx.storage.transactionSync(() => {
          this.sql.exec(
            "INSERT INTO whispers (id, lantern_id, sender, body, created_at) VALUES (?, ?, ?, ?, ?)",
            wid,
            id,
            from,
            text,
            createdAt
          );
          // Keep at most 60 newest whispers per lantern
          this.sql.exec(
            `DELETE FROM whispers
             WHERE lantern_id = ?
               AND id NOT IN (
                 SELECT id FROM whispers WHERE lantern_id = ?
                 ORDER BY created_at DESC LIMIT ?
               )`,
            id,
            id,
            MAX_WHISPERS_PER_LANTERN
          );
        });

        // Privacy-safe ping: only broadcasts lantern id (never whisper content)
        this.broadcast("lantern:whispered", { id });
        return jsonResponse({ ok: true }, 201);
      } catch (err) {
        return jsonResponse(
          { error: (err && err.message) || "Could not send whisper." },
          (err && err.status) || 400
        );
      }
    }

    // 5b. POST /api/lanterns/:id/whispers/read (strictly author-only via ownerToken)
    const whisperReadMatch = pathname.match(/^\/api\/lanterns\/([a-zA-Z0-9_-]+)\/whispers\/read$/);
    if (method === "POST" && whisperReadMatch) {
      try {
        const id = whisperReadMatch[1];
        const body = await readJsonBody(request);
        const row = this.sql
          .exec("SELECT id, owner_hash FROM lanterns WHERE id = ?", id)
          .toArray()[0];
        if (!row) return jsonResponse({ error: "Lantern not found." }, 404);
        if (!(await verifyOwnerHash(row.owner_hash, body.ownerToken))) {
          return jsonResponse(
            { error: "Only the author can read whispers on this lantern." },
            403
          );
        }

        const rows = this.sql
          .exec(
            "SELECT id, sender, body, created_at FROM whispers WHERE lantern_id = ? ORDER BY created_at DESC LIMIT ?",
            id,
            MAX_WHISPERS_PER_LANTERN
          )
          .toArray();

        const whispers = rows.map((w) => ({
          id: w.id,
          from: w.sender,
          text: w.body,
          createdAt: w.created_at
        }));

        return jsonResponse({ whispers }, 200);
      } catch (err) {
        return jsonResponse(
          { error: (err && err.message) || "Could not load whispers." },
          (err && err.status) || 400
        );
      }
    }

    // 5c. POST /api/lanterns/:id/whispers/:wid/dismiss (strictly author-only)
    const whisperDismissMatch = pathname.match(
      /^\/api\/lanterns\/([a-zA-Z0-9_-]+)\/whispers\/([a-zA-Z0-9_-]+)\/dismiss$/
    );
    if (method === "POST" && whisperDismissMatch) {
      try {
        const id = whisperDismissMatch[1];
        const wid = whisperDismissMatch[2];
        const body = await readJsonBody(request);
        const row = this.sql
          .exec("SELECT id, owner_hash FROM lanterns WHERE id = ?", id)
          .toArray()[0];
        if (!row) return jsonResponse({ error: "Lantern not found." }, 404);
        if (!(await verifyOwnerHash(row.owner_hash, body.ownerToken))) {
          return jsonResponse(
            { error: "Only the author can dismiss whispers on this lantern." },
            403
          );
        }

        this.sql.exec("DELETE FROM whispers WHERE id = ? AND lantern_id = ?", wid, id);
        return jsonResponse({ ok: true }, 200);
      } catch (err) {
        return jsonResponse(
          { error: (err && err.message) || "Could not dismiss whisper." },
          (err && err.status) || 400
        );
      }
    }

    // 6. POST /api/lanterns/:id/release (creator-only)
    const releaseMatch = pathname.match(/^\/api\/lanterns\/([a-zA-Z0-9_-]+)\/release$/);
    if (method === "POST" && releaseMatch) {
      try {
        const id = releaseMatch[1];
        const body = await readJsonBody(request);
        const row = this.sql
          .exec("SELECT id, owner_hash FROM lanterns WHERE id = ?", id)
          .toArray()[0];
        if (!row) return jsonResponse({ error: "Lantern not found." }, 404);
        if (!(await verifyOwnerHash(row.owner_hash, body.ownerToken))) {
          return jsonResponse(
            { error: "Only the person who lit this lantern can release it." },
            403
          );
        }

        this.sql.exec("UPDATE lanterns SET released = 1 WHERE id = ?", id);
        this.broadcast("lantern:released", { id });
        return jsonResponse({ ok: true }, 200);
      } catch (err) {
        return jsonResponse(
          { error: (err && err.message) || "Could not release lantern." },
          (err && err.status) || 400
        );
      }
    }

    return jsonResponse({ error: "Not Found" }, 404);
  }

  async webSocketMessage(ws, message) {
    if (message === "ping") {
      try {
        ws.send("pong");
      } catch (_) {}
    }
  }

  async webSocketClose(ws, code, reason) {
    try {
      if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
        ws.close(code, reason);
      } else {
        ws.close();
      }
    } catch (_) {}
  }

  async webSocketError(ws) {
    try {
      ws.close(1011, "WebSocket error");
    } catch (_) {}
  }
}

// =============================================================================
// Worker Entrypoint
// =============================================================================

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const pathname = url.pathname;

      // Edge-handled Music APIs (no Durable Object round-trip needed)
      if (request.method === "GET" && pathname === "/api/songs/search") {
        return await handleMusicSearch(url.searchParams.get("q") || "", env, ctx);
      }

      if (request.method === "GET" && pathname === "/api/songs/resolve") {
        return await handleSongLinkResolve(url.searchParams.get("url") || "", ctx);
      }

      if (request.method === "GET" && pathname === "/api/songs/full-source") {
        return await handleFullSongSource(url, env, ctx);
      }

      const dzStreamMatch = pathname.match(/^\/api\/songs\/stream\/deezer\/(\d{1,15})$/);
      if (request.method === "GET" && dzStreamMatch) {
        return await handleDeezerStreamRedirect(dzStreamMatch[1], ctx);
      }

      // Guard oversized POST bodies at the edge before invoking the Durable Object
      if (request.method === "POST") {
        const contentLength = Number(request.headers.get("Content-Length") || 0);
        if (contentLength > MAX_BODY_BYTES) {
          return new Response(JSON.stringify({ error: "Payload too large" }), {
            status: 413,
            headers: {
              ...SECURITY_HEADERS,
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": "no-store",
              Connection: "close"
            }
          });
        }
      }

      // Stateful Harbor APIs & Hibernation WebSocket -> Separate SQLite Durable Object for new-feature demo
      if (pathname === "/api/ws" || pathname === "/api/lanterns" || pathname.startsWith("/api/lanterns/")) {
        const stub = env.HARBOR.get(env.HARBOR.idFromName("tidepost-new-feature-harbor"));
        return await stub.fetch(request);
      }

      // Non-asset unknown routes (e.g. /server.js, /data/lanterns.json, /.git/HEAD) -> strict 404
      if (pathname.startsWith("/api/")) {
        return jsonResponse({ error: "Not Found" }, 404);
      }
      return textResponse("Not Found", 404);
    } catch (err) {
      console.error(JSON.stringify({ event: "worker_error", message: String(err) }));
      return jsonResponse({ error: "Internal server error" }, 500);
    }
  }
};
