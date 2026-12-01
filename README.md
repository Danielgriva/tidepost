# Tidepost

A quiet coastal harbor for what you keep, what went unsaid, and what you are ready to let drift.

## Features
- **Living *shin-hanga* coastal canvas** — Automatic cycle through Blue hour, Soft rain, Still mist, and First light with distant glowing city lights, lighthouse beam, perspective water ripples, and buoyant paper lanterns.
- **Shared public harbor with real-time sync** — Zero-dependency Node.js server (`server.js`) persists public lanterns in `data/lanterns.json` and broadcasts launches, warm light ripples, and creator-only releases via Server-Sent Events (`/api/events`).
- **Translucent iOS glass HUD & top name search** — Search across the entire shared harbor by name, message, song, or lyric line with live lantern highlighting on the water.
- **Dedicated music search bar & auto-playing lantern songs** — Search songs directly inside **Fold a lantern** (works out of the box via Deezer's official public music API, and automatically upgrades to YouTube Data API v3 or Spotify Web API if keys are added in `.env`), pair an optional lyric line, and auto-play the song when someone opens the lantern while gently ducking the procedural felt-piano harbor music.
- **Downloadable keepsake postcards** — Export any lantern as a 1200×1500 woodblock keepsake card (`.png`).
- **PC & Mobile ready** — Responsive iOS-styled mobile layout (`index.html`) plus an interactive iPhone preview frame (`mobile.html`).

## Running Locally

Requires Node.js 18+.

```bash
npm start
```

- **PC:** `http://localhost:8742`
- **Mobile (same Wi-Fi):** printed in the terminal on startup (e.g. `http://<your-lan-ip>:8742`)
- **Mobile preview on PC:** `http://localhost:8742/mobile.html`

## Hosting 24/7 on Cloudflare Workers (Free Tier)

Tidepost also ships with a Cloudflare Worker + SQLite-backed Durable Object (`src/worker.js`, `wrangler.jsonc`) with Hibernation WebSockets for zero-idle-cost real-time sync and a strictly allowlisted static asset build (`scripts/build-assets.js`).

```bash
# Test the Cloudflare Worker locally
npm run cf:dev

# Deploy live to Cloudflare Workers
npm run cf:deploy
```

- **Live deployment:** `https://tidepost.danielgriva.workers.dev`
- **Optional secrets (YouTube / Spotify):** `npx wrangler secret put YOUTUBE_API_KEY` (and `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET`)

## Optional YouTube / Spotify Search APIs

Live music search works immediately with no setup. To search YouTube or Spotify directly inside the music search bar, copy `.env.example` to `.env` and add your keys:

```env
YOUTUBE_API_KEY=
SPOTIFY_CLIENT_ID=
SPOTIFY_CLIENT_SECRET=
```
