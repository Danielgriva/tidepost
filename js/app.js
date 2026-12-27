/* Tidepost — Public Shared Harbor Controller
 * - Syncs all public lanterns across PC, phones, and every visitor via /api/lanterns
 *   and real-time Server-Sent Events (/api/events).
 * - Public Search by name, words, song title, or lyric across the entire shared harbor.
 * - Dedicated Music Search Bar (zero link pasting) with instant auto-playing lantern
 *   music on open, optional lyric line, and smooth ambient harbor music ducking.
 */

(function () {
  const {
    PIGMENTS,
    RITUALS,
    ATMOSPHERES,
    COMPANION_LANTERNS,
    HarborEngine,
    HarborAudio,
    Keepsake
  } = window.Tidepost;

  const OWNERS_KEY = "tidepost.owners.v1";
  const WITNESSED_KEY = "tidepost.witnessed.v1";
  const CLIENT_ID_KEY = "tidepost.clientId.v1";
  const PREFS_KEY = "tidepost.prefs.v1";
  const LOCAL_FALLBACK_KEY = "tidepost.harbor.v1";
  const RING_CIRCUMFERENCE = 2 * Math.PI * 22; // r=22 -> 138.23
  const MAX_WATER_LANTERNS = 80;
  const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
  const SP_ID_RE = /^[a-zA-Z0-9]{22}$/;
  const DZ_ID_RE = /^\d{1,15}$/;

  const isServerBacked =
    window.location.protocol === "http:" || window.location.protocol === "https:";

  const state = {
    publicLanterns: [],
    ownerTokens: {},
    witnessedIds: {},
    clientId: "",
    showSeededCompany: true,
    soundEnabled: false,
    userToggledSound: false,
    quietView: false,
    breathActive: false,
    whisperDismissed: false,

    // Search
    searchQuery: "",
    searchOpen: false,

    // Composer
    ritual: "keep",
    pigment: "beeswax",
    promptIndex: -1,
    selectedSong: null,

    // Reader
    activeReaderLantern: null,
    sharedLantern: null
  };

  function loadLocalMeta() {
    try {
      const owners = JSON.parse(localStorage.getItem(OWNERS_KEY) || "{}");
      if (owners && typeof owners === "object") state.ownerTokens = owners;
    } catch (_) { }

    try {
      const witnessed = JSON.parse(localStorage.getItem(WITNESSED_KEY) || "{}");
      if (witnessed && typeof witnessed === "object") state.witnessedIds = witnessed;
    } catch (_) { }

    try {
      let cid = localStorage.getItem(CLIENT_ID_KEY) || "";
      if (!cid) {
        cid = `tp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
        localStorage.setItem(CLIENT_ID_KEY, cid);
      }
      state.clientId = cid;
    } catch (_) {
      state.clientId = `tp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    }

    try {
      const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
      if (typeof prefs.showSeededCompany === "boolean") {
        state.showSeededCompany = prefs.showSeededCompany;
      }
    } catch (_) { }
  }

  function saveOwnerTokens() {
    try {
      localStorage.setItem(OWNERS_KEY, JSON.stringify(state.ownerTokens));
    } catch (_) { }
  }

  function saveWitnessedIds() {
    try {
      localStorage.setItem(WITNESSED_KEY, JSON.stringify(state.witnessedIds));
    } catch (_) { }
  }

  function hasWitnessed(lanternId) {
    return Boolean(lanternId && state.witnessedIds[lanternId]);
  }

  function savePrefs() {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({ showSeededCompany: state.showSeededCompany })
      );
    } catch (_) { }
  }

  function loadOfflineFallbackLanterns() {
    try {
      const raw = JSON.parse(localStorage.getItem(LOCAL_FALLBACK_KEY) || "{}");
      const saved = Array.isArray(raw.lanterns) ? raw.lanterns.filter((l) => !l.released) : [];
      return [...saved, ...COMPANION_LANTERNS.map((c) => ({ ...c, isSeed: true }))];
    } catch (_) {
      return COMPANION_LANTERNS.map((c) => ({ ...c, isSeed: true }));
    }
  }

  function isOwnedByMe(lanternId) {
    return Boolean(lanternId && state.ownerTokens[lanternId]);
  }

  // =========================================================================
  // DOM References
  // =========================================================================

  const els = {
    canvas: document.getElementById("harbor-canvas"),
    brandHome: document.getElementById("brand-home"),
    tideNote: document.getElementById("tide-note"),
    soundToggle: document.getElementById("sound-toggle"),
    soundIconOff: document.getElementById("sound-icon-off"),
    soundIconOn: document.getElementById("sound-icon-on"),
    soundLabel: document.getElementById("sound-label"),
    quietToggle: document.getElementById("quiet-toggle"),
    quietRestoreBtn: document.getElementById("quiet-restore-btn"),
    arrivalWhisper: document.getElementById("arrival-whisper"),
    openComposerBtn: document.getElementById("open-composer-btn"),
    companionToggle: document.getElementById("companion-toggle"),
    breathToggle: document.getElementById("breath-toggle"),
    breathGuide: document.getElementById("breath-guide"),
    breathOrb: document.getElementById("breath-orb"),
    breathLabel: document.getElementById("breath-label"),
    breathExit: document.getElementById("breath-exit"),
    lanternTip: document.getElementById("lantern-tip"),
    toast: document.getElementById("harbor-toast"),

    // Translucent iOS Top Search
    searchWrap: document.getElementById("search-wrap"),
    searchInput: document.getElementById("name-search-input"),
    searchClearBtn: document.getElementById("search-clear-btn"),
    searchPanel: document.getElementById("search-results-panel"),
    searchHeading: document.getElementById("search-panel-heading"),
    searchCount: document.getElementById("search-panel-count"),
    searchList: document.getElementById("search-results-list"),

    // Composer
    composerBackdrop: document.getElementById("composer-backdrop"),
    composerSheet: document.getElementById("composer-sheet"),
    composerClose: document.getElementById("composer-close"),
    ritualTabs: document.getElementById("ritual-tabs"),
    ritualSummary: document.getElementById("ritual-summary"),
    recipientInput: document.getElementById("lantern-recipient"),
    messageInput: document.getElementById("lantern-message"),
    charCount: document.getElementById("char-count"),
    composerError: document.getElementById("composer-error"),
    promptCycleBtn: document.getElementById("prompt-cycle-btn"),
    promptWhisper: document.getElementById("prompt-whisper"),
    pigmentList: document.getElementById("pigment-list"),
    allowWhispersWrap: document.getElementById("allow-whispers-wrap"),
    allowWhispersCheck: document.getElementById("allow-whispers-check"),
    noTraceWrap: document.getElementById("no-trace-wrap"),
    noTraceCheck: document.getElementById("no-trace-check"),
    publicHarborNote: document.getElementById("public-harbor-note"),
    ignitionRingFill: document.getElementById("ignition-ring-fill"),
    miniLanternSvg: document.getElementById("mini-lantern-svg"),
    miniLanternBody: document.getElementById("mini-lantern-body"),
    miniLanternCore: document.getElementById("mini-lantern-core"),
    ignitionHint: document.getElementById("ignition-hint"),
    holdLightBtn: document.getElementById("hold-light-btn"),
    holdLightFill: document.getElementById("hold-light-fill"),
    holdLightLabel: document.getElementById("hold-light-label"),

    // Dedicated Music Search, Link Picker & Clip Editor (Composer)
    songModeTabs: document.getElementById("song-mode-tabs"),
    songModeSearch: document.getElementById("song-mode-search"),
    songModeLink: document.getElementById("song-mode-link"),
    songSearchBox: document.getElementById("song-search-box"),
    songSearchInput: document.getElementById("song-search-input"),
    songSearchStatus: document.getElementById("song-search-status"),
    songLinkWrap: document.getElementById("song-link-wrap"),
    songLinkInput: document.getElementById("song-link-input"),
    songLinkApply: document.getElementById("song-link-apply"),
    songLinkError: document.getElementById("song-link-error"),
    songResultsList: document.getElementById("song-results-list"),
    songSelectedWrap: document.getElementById("song-selected-wrap"),
    songSelectedProvider: document.getElementById("song-selected-provider"),
    songSelectedArt: document.getElementById("song-selected-art"),
    songSelectedTitle: document.getElementById("song-selected-title"),
    songSelectedArtist: document.getElementById("song-selected-artist"),
    songClipEditor: document.getElementById("song-clip-editor"),
    clipLoadingNote: document.getElementById("clip-loading-note"),
    clipWholeEditor: document.getElementById("clip-whole-editor"),
    clipRangeLabel: document.getElementById("clip-range-label"),
    clipPreviewBtn: document.getElementById("clip-preview-btn"),
    clipIconPlay: document.getElementById("clip-icon-play"),
    clipIconPause: document.getElementById("clip-icon-pause"),
    clipPreviewLabel: document.getElementById("clip-preview-label"),
    clipWaveStage: document.getElementById("clip-wave-stage"),
    clipWaveBars: document.getElementById("clip-wave-bars"),
    clipActiveWindow: document.getElementById("clip-active-window"),
    clipWindowTag: document.getElementById("clip-window-tag"),
    clipTotalDur: document.getElementById("clip-total-dur"),
    clipNudgeBack: document.getElementById("clip-nudge-back"),
    clipJumpInput: document.getElementById("clip-jump-input"),
    clipNudgeFwd: document.getElementById("clip-nudge-fwd"),
    ytAudioHost: document.getElementById("yt-audio-host"),
    clipFallbackWrap: document.getElementById("clip-fallback-wrap"),
    clipFallbackPreviewBtn: document.getElementById("clip-fallback-preview-btn"),
    clipFbIconPlay: document.getElementById("clip-fb-icon-play"),
    clipFbIconPause: document.getElementById("clip-fb-icon-pause"),
    clipFbPreviewLabel: document.getElementById("clip-fb-preview-label"),
    clipFallbackNote: document.getElementById("clip-fallback-note"),
    songLyricInput: document.getElementById("song-lyric-input"),
    songRemoveBtn: document.getElementById("song-remove-btn"),

    // Reader & Song Player (Native Autoplay + YouTube/Spotify Embeds)
    readerBackdrop: document.getElementById("reader-backdrop"),
    readerClose: document.getElementById("reader-close"),
    readerPigmentDot: document.getElementById("reader-pigment-dot"),
    readerRitualText: document.getElementById("reader-ritual-text"),
    readerStamp: document.getElementById("reader-stamp"),
    readerRecipient: document.getElementById("reader-recipient"),
    readerMessage: document.getElementById("reader-message"),
    readerSongCard: document.getElementById("reader-song-card"),
    readerSongLyric: document.getElementById("reader-song-lyric"),

    readerAudioPlayer: document.getElementById("reader-audio-player"),
    readerSongArt: document.getElementById("reader-song-art"),
    readerAudioTitle: document.getElementById("reader-audio-title"),
    readerAudioArtist: document.getElementById("reader-audio-artist"),
    readerSongPlay: document.getElementById("reader-song-play"),
    readerSongIconPlay: document.getElementById("reader-song-icon-play"),
    readerSongIconPause: document.getElementById("reader-song-icon-pause"),
    readerSongTrack: document.getElementById("reader-song-track"),
    readerSongFill: document.getElementById("reader-song-fill"),
    readerAudioStatus: document.getElementById("reader-audio-status"),
    readerAudioClipBadge: document.getElementById("reader-audio-clip-badge"),
    readerYtListen: document.getElementById("reader-yt-listen"),
    readerSpListen: document.getElementById("reader-sp-listen"),

    readerEmbedWrap: document.getElementById("reader-embed-wrap"),
    readerSongProvider: document.getElementById("reader-song-provider"),
    readerEmbedClipBadge: document.getElementById("reader-embed-clip-badge"),
    readerSongTitle: document.getElementById("reader-song-title"),
    readerSongArtist: document.getElementById("reader-song-artist"),
    readerSongCredit: document.getElementById("reader-song-credit"),
    readerEmbedFrame: document.getElementById("reader-embed-frame"),

    readerWitnessEcho: document.getElementById("reader-witness-echo"),
    readerWitnessEchoText: document.getElementById("reader-witness-echo-text"),
    readerWitnessBtn: document.getElementById("reader-witness-btn"),
    readerWitnessLabel: document.getElementById("reader-witness-label"),
    readerCopyLinkBtn: document.getElementById("reader-copy-link-btn"),
    readerCopyLinkLabel: document.getElementById("reader-copy-link-label"),
    readerKeepsakeBtn: document.getElementById("reader-keepsake-btn"),
    readerReleaseBtn: document.getElementById("reader-release-btn"),

    // Private Whispers (Visitor Composer & Author-Only Inbox)
    whisperComposerSection: document.getElementById("whisper-composer-section"),
    whisperChips: document.getElementById("whisper-chips"),
    whisperTextInput: document.getElementById("whisper-text-input"),
    whisperFromInput: document.getElementById("whisper-from-input"),
    whisperSendBtn: document.getElementById("whisper-send-btn"),
    whisperFeedback: document.getElementById("whisper-feedback"),
    whisperInboxSection: document.getElementById("whisper-inbox-section"),
    whisperInboxTitle: document.getElementById("whisper-inbox-title"),
    whisperInboxList: document.getElementById("whisper-inbox-list"),

    // Receiver-Only Sealed Envelope (?lantern=<id>)
    envelopeBackdrop: document.getElementById("shared-envelope-backdrop"),
    envelopeCloseBtn: document.getElementById("envelope-close-btn"),
    envelopeOpenBtn: document.getElementById("envelope-open-btn"),
    envelopeRecipient: document.getElementById("envelope-recipient")
  };

  // =========================================================================
  // Helpers
  // =========================================================================

  let toastTimer = null;
  function showToast(msg, duration = 3400) {
    els.toast.textContent = msg;
    els.toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.remove("is-visible");
    }, duration);
  }

  function pigmentById(id) {
    return PIGMENTS.find((p) => p.id === id) || PIGMENTS[0];
  }

  function formatShortDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function dismissWhisper() {
    if (state.whisperDismissed) return;
    state.whisperDismissed = true;
    els.arrivalWhisper.classList.add("is-quiet");
  }

  function decorateForCanvas(item) {
    return {
      ...item,
      isCompanion: !isOwnedByMe(item.id)
    };
  }

  function getWaterLanterns() {
    const community = [];
    const quiet = [];
    for (const l of state.publicLanterns) {
      if (l.released) continue;
      if (l.isSeed) {
        if (state.showSeededCompany) quiet.push(decorateForCanvas(l));
      } else {
        community.push(decorateForCanvas(l));
      }
    }
    // Always prioritize community lanterns ahead of Quiet Company; HarborEngine caps at 15 desktop / 8 mobile and cycles infinitely
    return [...community, ...quiet];
  }

  function syncHarborWater() {
    harbor.setLanterns(getWaterLanterns());
  }

  // =========================================================================
  // Engine, Ambient Harbor Music & Lantern Autoplay Audio Element
  // =========================================================================

  loadLocalMeta();

  const audio = new HarborAudio();
  const lanternAudio = new Audio();
  lanternAudio.preload = "auto";
  let isLanternAudioPlaying = false;
  let activeReaderClip = { start: 0, end: 30, custom: false };
  let readerSeekPending = false;

  const clipAudio = new Audio();
  clipAudio.preload = "auto";
  let isClipPreviewPlaying = false;
  let clipPreviewDebounce = null;
  let fullSourceSeq = 0;
  let clipState = { start: 0, duration: 240, clipLen: 30, youtubeId: "" };

  // Invisible audio-only YouTube controller (muted pre-warm + instant in-place seekTo, zero iframe reloads on jump)
  const ytAudio = {
    mode: "", // "composer" | "reader" | ""
    videoId: "",
    start: 0,
    end: 30,
    currentTime: 0,
    playing: false,
    ended: false,
    ready: false,
    everPlayed: false,
    prewarming: false,
    warmed: false,
    muted: false,
    pendingPlay: false,
    seekGuardUntil: 0,
    iframe: null,
    listenInterval: null,
    watchdogTimer: null
  };

  function postYtMessage(payload) {
    if (!ytAudio.iframe || !ytAudio.iframe.contentWindow) return;
    try {
      ytAudio.iframe.contentWindow.postMessage(JSON.stringify(payload), "https://www.youtube.com");
    } catch (_) { }
  }

  function sendYtCommand(func, args = []) {
    postYtMessage({ event: "command", func, args });
  }

  function clearYtWatchdog() {
    if (ytAudio.watchdogTimer) {
      clearTimeout(ytAudio.watchdogTimer);
      ytAudio.watchdogTimer = null;
    }
  }

  function clearYtListenInterval() {
    if (ytAudio.listenInterval) {
      clearInterval(ytAudio.listenInterval);
      ytAudio.listenInterval = null;
    }
  }

  function stopYtAudio(onlyMode = "") {
    if (onlyMode && ytAudio.mode !== onlyMode) return;
    clearYtWatchdog();
    clearYtListenInterval();
    ytAudio.mode = "";
    ytAudio.videoId = "";
    ytAudio.playing = false;
    ytAudio.ended = false;
    ytAudio.ready = false;
    ytAudio.everPlayed = false;
    ytAudio.prewarming = false;
    ytAudio.warmed = false;
    ytAudio.muted = false;
    ytAudio.pendingPlay = false;
    ytAudio.seekGuardUntil = 0;
    ytAudio.currentTime = 0;
    ytAudio.iframe = null;
    if (els.ytAudioHost) els.ytAudioHost.innerHTML = "";
  }

  function mountYtAudio(mode, videoId, startSec, endSec, opts = {}) {
    stopYtAudio();
    if (!els.ytAudioHost || !YT_ID_RE.test(videoId)) return;

    const autoplay = opts.autoplay !== false;
    const mute = Boolean(opts.mute);
    const prewarming = Boolean(opts.prewarming);

    ytAudio.mode = mode;
    ytAudio.videoId = videoId;
    ytAudio.start = Math.max(0, Math.round(startSec || 0));
    ytAudio.end = Math.max(ytAudio.start + 1, Math.round(endSec || ytAudio.start + 30));
    ytAudio.currentTime = ytAudio.start;
    ytAudio.playing = false;
    ytAudio.ended = false;
    ytAudio.ready = false;
    ytAudio.everPlayed = false;
    ytAudio.prewarming = prewarming;
    ytAudio.warmed = false;
    ytAudio.muted = mute;
    ytAudio.pendingPlay = autoplay && !prewarming;
    ytAudio.seekGuardUntil = performance.now() + 900;

    const originParam =
      window.location.protocol === "http:" || window.location.protocol === "https:"
        ? `&origin=${encodeURIComponent(window.location.origin)}`
        : "";
    const muteParam = mute ? "&mute=1" : "";
    // Omit &end= so in-place seekTo works across the entire song without ever reloading the iframe
    const src =
      `https://www.youtube.com/embed/${videoId}` +
      `?autoplay=${autoplay ? 1 : 0}${muteParam}&controls=0&rel=0&playsinline=1&enablejsapi=1&start=${ytAudio.start}${originParam}`;

    const iframe = document.createElement("iframe");
    iframe.src = src;
    iframe.title = "Audio playback";
    iframe.tabIndex = -1;
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
    iframe.addEventListener("load", () => {
      if (ytAudio.iframe !== iframe) return;
      let attempts = 0;
      const poke = () => {
        if (ytAudio.iframe !== iframe || ytAudio.ready || attempts >= 24) {
          clearYtListenInterval();
          return;
        }
        attempts += 1;
        postYtMessage({ event: "listening", id: 1, channel: "widget" });
        sendYtCommand("addEventListener", ["onReady"]);
        sendYtCommand("addEventListener", ["onStateChange"]);
      };
      poke();
      clearYtListenInterval();
      ytAudio.listenInterval = setInterval(poke, 250);
    });

    ytAudio.iframe = iframe;
    els.ytAudioHost.innerHTML = "";
    els.ytAudioHost.appendChild(iframe);
  }

  function seekAndPlayComposerYt(videoId, startSec, endSec) {
    const cs = Math.max(0, Math.round(startSec || 0));
    const ce = Math.max(cs + 1, Math.round(endSec || cs + 30));

    // Reuse existing pre-warmed iframe for instant in-place seeking without reloading!
    if (ytAudio.iframe && ytAudio.videoId === videoId) {
      const wasPlaying = ytAudio.playing && !ytAudio.prewarming;
      ytAudio.mode = "composer";
      ytAudio.start = cs;
      ytAudio.end = ce;
      ytAudio.ended = false;
      ytAudio.prewarming = false;
      ytAudio.pendingPlay = true;
      ytAudio.seekGuardUntil = performance.now() + 950;

      if (ytAudio.ready) {
        if (ytAudio.muted) {
          sendYtCommand("unMute");
          sendYtCommand("setVolume", [100]);
          ytAudio.muted = false;
        }
        const alreadyAtTarget =
          !wasPlaying &&
          ytAudio.warmed &&
          Number.isFinite(ytAudio.currentTime) &&
          Math.abs(ytAudio.currentTime - cs) <= 0.8;
        if (!alreadyAtTarget) {
          sendYtCommand("seekTo", [cs, true]);
        }
        if (!wasPlaying) {
          sendYtCommand("playVideo");
        }
      }

      // First-play fallback if browser blocked postMessage playVideo on a non-warmed iframe
      if (!ytAudio.everPlayed && !ytAudio.warmed) {
        clearYtWatchdog();
        ytAudio.watchdogTimer = setTimeout(() => {
          if (isClipPreviewPlaying && ytAudio.mode === "composer" && ytAudio.videoId === videoId && !ytAudio.everPlayed) {
            mountYtAudio("composer", videoId, ytAudio.start, ytAudio.end, { autoplay: true, mute: false });
          }
        }, 1600);
      }
      return;
    }

    mountYtAudio("composer", videoId, cs, ce, { autoplay: true, mute: false });
  }

  function preseekComposerYtSilently(videoId, startSec, endSec) {
    if (isClipPreviewPlaying) return;
    if (!ytAudio.iframe || ytAudio.mode !== "composer" || ytAudio.videoId !== videoId) return;
    const cs = Math.max(0, Math.round(startSec || 0));
    const ce = Math.max(cs + 1, Math.round(endSec || cs + 30));
    ytAudio.start = cs;
    ytAudio.end = ce;
    if (!ytAudio.ready || !ytAudio.warmed) return;
    if (!ytAudio.muted) {
      sendYtCommand("mute");
      ytAudio.muted = true;
    }
    ytAudio.seekGuardUntil = performance.now() + 950;
    sendYtCommand("seekTo", [cs, true]);
    sendYtCommand("pauseVideo");
  }

  window.addEventListener("message", (e) => {
    if (e.origin !== "https://www.youtube.com" && e.origin !== "https://www.youtube-nocookie.com") {
      return;
    }
    if (!ytAudio.mode || !ytAudio.iframe) return;
    let msg;
    try {
      msg = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
    } catch (_) {
      return;
    }
    if (!msg || typeof msg !== "object") return;

    if (!ytAudio.ready && (msg.event === "onReady" || msg.event === "initialDelivery" || msg.event === "infoDelivery")) {
      ytAudio.ready = true;
      clearYtListenInterval();
      if (ytAudio.mode === "composer" && isClipPreviewPlaying && ytAudio.pendingPlay) {
        if (ytAudio.muted) {
          sendYtCommand("unMute");
          sendYtCommand("setVolume", [100]);
          ytAudio.muted = false;
        }
        ytAudio.seekGuardUntil = performance.now() + 950;
        sendYtCommand("seekTo", [ytAudio.start, true]);
        sendYtCommand("playVideo");
      }
    }

    const info = msg.info && typeof msg.info === "object" ? msg.info : null;
    const playerState =
      msg.event === "onStateChange" && typeof msg.info === "number"
        ? msg.info
        : info && typeof info.playerState === "number"
          ? info.playerState
          : null;
    const currentTime = info && typeof info.currentTime === "number" ? info.currentTime : null;
    const now = performance.now();

    if (currentTime != null && Number.isFinite(currentTime)) {
      ytAudio.currentTime = currentTime;
      if (ytAudio.mode === "reader") {
        if (now >= ytAudio.seekGuardUntil) {
          const span = Math.max(0.5, ytAudio.end - ytAudio.start);
          const pct = Math.max(0, Math.min(100, ((currentTime - ytAudio.start) / span) * 100));
          els.readerSongFill.style.width = `${pct.toFixed(1)}%`;
          els.readerSongTrack.setAttribute("aria-valuenow", String(Math.round(pct)));
          if (ytAudio.playing && currentTime >= ytAudio.end - 0.12 && currentTime < ytAudio.end + 4) {
            ytAudio.playing = false;
            ytAudio.ended = true;
            sendYtCommand("pauseVideo");
            els.readerSongFill.style.width = "100%";
            els.readerSongTrack.setAttribute("aria-valuenow", "100");
            setLanternAudioUI(false, "Tap play to replay");
          }
        }
      } else if (ytAudio.mode === "composer" && isClipPreviewPlaying && !ytAudio.prewarming) {
        if (now >= ytAudio.seekGuardUntil && currentTime >= ytAudio.end - 0.15 && currentTime < ytAudio.end + 4) {
          ytAudio.seekGuardUntil = now + 950;
          sendYtCommand("seekTo", [ytAudio.start, true]);
          sendYtCommand("playVideo");
        }
      }
    }

    if (playerState !== null) {
      if (playerState === 1 || playerState === 3) {
        ytAudio.everPlayed = true;
        clearYtWatchdog();
      }
      if (ytAudio.mode === "reader") {
        if (playerState === 1) {
          ytAudio.playing = true;
          ytAudio.ended = false;
          setLanternAudioUI(true, "Playing 30s clip");
        } else if (playerState === 2) {
          ytAudio.playing = false;
          if (!ytAudio.ended) setLanternAudioUI(false, "Paused");
        } else if (playerState === 0) {
          ytAudio.playing = false;
          ytAudio.ended = true;
          els.readerSongFill.style.width = "100%";
          els.readerSongTrack.setAttribute("aria-valuenow", "100");
          setLanternAudioUI(false, "Tap play to replay");
        }
      } else if (ytAudio.mode === "composer") {
        if (ytAudio.prewarming && playerState === 1) {
          ytAudio.prewarming = false;
          ytAudio.warmed = true;
          if (!isClipPreviewPlaying) {
            // Keep muted & paused — connection + MSE audio decoder are now hot with zero sound!
            ytAudio.playing = false;
            sendYtCommand("pauseVideo");
            if (Math.abs((ytAudio.currentTime || 0) - ytAudio.start) > 2) {
              ytAudio.seekGuardUntil = now + 950;
              sendYtCommand("seekTo", [ytAudio.start, true]);
              sendYtCommand("pauseVideo");
            }
          } else {
            if (ytAudio.muted) {
              sendYtCommand("unMute");
              sendYtCommand("setVolume", [100]);
              ytAudio.muted = false;
            }
            if (Math.abs((ytAudio.currentTime || 0) - ytAudio.start) > 2) {
              ytAudio.seekGuardUntil = now + 950;
              sendYtCommand("seekTo", [ytAudio.start, true]);
            }
            ytAudio.playing = true;
            ytAudio.pendingPlay = false;
          }
          return;
        }

        if (!isClipPreviewPlaying) {
          // Strict silence guard whenever Preview is off (e.g., during silent pre-seek)
          if (playerState === 1) {
            ytAudio.playing = false;
            ytAudio.warmed = true;
            if (!ytAudio.muted) {
              sendYtCommand("mute");
              ytAudio.muted = true;
            }
            sendYtCommand("pauseVideo");
          }
          return;
        }

        if (playerState === 1) {
          ytAudio.playing = true;
          ytAudio.warmed = true;
          ytAudio.pendingPlay = false;
          if (ytAudio.muted) {
            sendYtCommand("unMute");
            sendYtCommand("setVolume", [100]);
            ytAudio.muted = false;
          }
        } else if (playerState === 2) {
          ytAudio.playing = false;
          if (ytAudio.pendingPlay) {
            sendYtCommand("playVideo");
          }
        } else if (playerState === 0) {
          ytAudio.seekGuardUntil = now + 950;
          sendYtCommand("seekTo", [ytAudio.start, true]);
          sendYtCommand("playVideo");
        }
      }
    }
  });

  function formatClockTime(totalSecs) {
    const s = Math.max(0, Math.floor(Number(totalSecs) || 0));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${mins}:${String(rem).padStart(2, "0")}`;
  }

  function parseClockTime(raw) {
    const clean = String(raw || "").trim();
    if (!clean) return null;
    if (/^\d+$/.test(clean)) {
      return Math.max(0, Math.min(3600, parseInt(clean, 10)));
    }
    const parts = clean.split(":").map((p) => p.trim());
    if (parts.length === 2 && /^\d+$/.test(parts[0]) && /^\d{1,2}$/.test(parts[1])) {
      const m = parseInt(parts[0], 10);
      const s = parseInt(parts[1], 10);
      if (s < 60) return Math.max(0, Math.min(3600, m * 60 + s));
    }
    if (parts.length === 3 && parts.every((p) => /^\d+$/.test(p))) {
      const h = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const s = parseInt(parts[2], 10);
      if (m < 60 && s < 60) return Math.max(0, Math.min(3600, h * 3600 + m * 60 + s));
    }
    return null;
  }

  function getReaderClipBounds() {
    const dur =
      lanternAudio.duration && Number.isFinite(lanternAudio.duration)
        ? lanternAudio.duration
        : activeReaderClip.end || 30;
    const start = Math.max(0, Math.min(activeReaderClip.start || 0, Math.max(0, dur - 1)));
    const end = Math.max(start + 1, Math.min(activeReaderClip.end || dur, dur));
    return { start, end };
  }

  function setLanternAudioUI(playing, statusText) {
    isLanternAudioPlaying = Boolean(playing);
    els.readerSongIconPlay.toggleAttribute("hidden", isLanternAudioPlaying);
    els.readerSongIconPause.toggleAttribute("hidden", !isLanternAudioPlaying);
    els.readerSongPlay.setAttribute(
      "aria-label",
      isLanternAudioPlaying ? "Pause dedicated song" : "Play dedicated song"
    );
    if (statusText) {
      els.readerAudioStatus.textContent = statusText;
    }
    audio.setDucked(isLanternAudioPlaying || isClipPreviewPlaying);
  }

  function stopAllReaderMusic() {
    readerSeekPending = false;
    activeReaderClip = { start: 0, end: 30, custom: false };
    stopYtAudio("reader");
    try {
      lanternAudio.pause();
      lanternAudio.removeAttribute("src");
      lanternAudio.load();
    } catch (_) { }
    els.readerSongFill.style.width = "0%";
    els.readerSongTrack.setAttribute("aria-valuenow", "0");
    els.readerAudioClipBadge.hidden = true;
    els.readerEmbedClipBadge.hidden = true;
    els.readerEmbedFrame.innerHTML = "";
    els.readerEmbedFrame.className = "reader-embed-frame";
    setLanternAudioUI(false, "Tap play to listen");
  }

  lanternAudio.addEventListener("loadedmetadata", () => {
    if (readerSeekPending) {
      readerSeekPending = false;
      const { start } = getReaderClipBounds();
      if (start > 0) {
        try {
          lanternAudio.currentTime = start;
        } catch (_) { }
      }
    }
  });
  lanternAudio.addEventListener("playing", () => {
    const { start } = getReaderClipBounds();
    if (start > 0 && lanternAudio.currentTime < start - 0.25) {
      try {
        lanternAudio.currentTime = start;
      } catch (_) { }
    }
    setLanternAudioUI(true, activeReaderClip.custom ? "Playing chosen part" : "Playing dedicated song");
  });
  lanternAudio.addEventListener("pause", () => {
    if (lanternAudio.src) {
      const { end } = getReaderClipBounds();
      if (lanternAudio.currentTime >= end - 0.12) {
        setLanternAudioUI(false, "Tap play to replay");
      } else {
        setLanternAudioUI(false, "Paused");
      }
    }
  });
  lanternAudio.addEventListener("ended", () => {
    els.readerSongFill.style.width = "100%";
    els.readerSongTrack.setAttribute("aria-valuenow", "100");
    setLanternAudioUI(false, "Tap play to replay");
  });
  lanternAudio.addEventListener("timeupdate", () => {
    if (!lanternAudio.duration || !Number.isFinite(lanternAudio.duration)) return;
    const { start, end } = getReaderClipBounds();
    const span = Math.max(0.5, end - start);
    if (lanternAudio.currentTime >= end - 0.08 && !lanternAudio.paused) {
      lanternAudio.pause();
      els.readerSongFill.style.width = "100%";
      els.readerSongTrack.setAttribute("aria-valuenow", "100");
      setLanternAudioUI(false, "Tap play to replay");
      return;
    }
    const pct = Math.max(0, Math.min(100, ((lanternAudio.currentTime - start) / span) * 100));
    els.readerSongFill.style.width = `${pct.toFixed(1)}%`;
    els.readerSongTrack.setAttribute("aria-valuenow", String(Math.round(pct)));
  });
  lanternAudio.addEventListener("error", () => {
    if (els.readerBackdrop.classList.contains("is-open")) {
      setLanternAudioUI(false, "Preview unavailable — open full song");
    }
  });

  let waterTouchCount = 0;

  const harbor = new HarborEngine(els.canvas, {
    onAtmosphereChange(atmo) {
      document.documentElement.setAttribute("data-atmosphere", atmo.id);
      els.tideNote.textContent = atmo.tideNote;
      audio.setAtmosphere(atmo.id);
    },
    onWaterTouch(normX) {
      waterTouchCount += 1;
      if (waterTouchCount >= 2) dismissWhisper();
      closeSearchPanel();
      audio.playRipple(normX);
    },
    onLanternHover(data, clientX, clientY) {
      if (!data) {
        els.lanternTip.classList.remove("is-visible");
        els.lanternTip.setAttribute("aria-hidden", "true");
        return;
      }
      const base = data.recipient
        ? data.recipient
        : data.message.length > 42
          ? `${data.message.slice(0, 40)}...`
          : data.message;
      const tipText = data.song && data.song.title ? `${base} · ♪ ${data.song.title}` : base;
      els.lanternTip.textContent = tipText;
      els.lanternTip.style.left = `${clientX}px`;
      els.lanternTip.style.top = `${clientY}px`;
      els.lanternTip.classList.add("is-visible");
      els.lanternTip.setAttribute("aria-hidden", "false");
    },
    onLanternClick(data) {
      els.lanternTip.classList.remove("is-visible");
      closeSearchPanel();
      const fresh = state.publicLanterns.find((l) => l.id === data.id) || data;
      openReader(fresh);
    },
    onLanternDissolved(data) {
      audio.playDissolve();
      state.publicLanterns = state.publicLanterns.filter((l) => l.id !== data.id);
      showToast("Carried past the headland into open dark.");
    }
  });

  window.Tidepost.engine = harbor;

  // =========================================================================
  // Shared Public Harbor Sync (REST + Live SSE Broadcast)
  // =========================================================================

  async function fetchPublicLanterns(query = "") {
    if (!isServerBacked) {
      const local = loadOfflineFallbackLanterns();
      if (!query) return local;
      const q = query.toLowerCase();
      return local.filter(
        (l) =>
          (l.recipient || "").toLowerCase().includes(q) ||
          (l.message || "").toLowerCase().includes(q) ||
          (l.song && (l.song.title || "").toLowerCase().includes(q)) ||
          (l.song && (l.song.artist || "").toLowerCase().includes(q)) ||
          (l.song && (l.song.lyric || "").toLowerCase().includes(q))
      );
    }

    const endpoint = query
      ? `/api/lanterns?q=${encodeURIComponent(query)}`
      : "/api/lanterns";
    const res = await fetch(endpoint, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error("Failed to load harbor");
    const data = await res.json();
    if (!query && data && typeof data.transport === "string") {
      state.liveTransport = data.transport;
    }
    return Array.isArray(data.lanterns) ? data.lanterns : [];
  }

  async function hydrateHarbor() {
    try {
      const list = await fetchPublicLanterns();
      state.publicLanterns = list;
      syncHarborWater();
    } catch (_) {
      state.publicLanterns = loadOfflineFallbackLanterns();
      syncHarborWater();
    }
  }

  function handleLiveEvent(eventName, payload) {
    if (!payload) return;
    if (eventName === "lantern:created") {
      if (!payload.id) return;
      if (state.publicLanterns.some((l) => l.id === payload.id)) return;
      state.publicLanterns.unshift(payload);
      harbor.launchLantern(decorateForCanvas(payload));
      if (state.searchOpen) refreshSearchResults();
      if (!isOwnedByMe(payload.id)) {
        const who = payload.recipient ? ` (${payload.recipient})` : "";
        showToast(`A new lantern was just set afloat${who}.`);
      }
      return;
    }

    if (eventName === "lantern:witnessCount") {
      const { id, witnessCount } = payload;
      const item = state.publicLanterns.find((l) => l.id === id);
      if (item && typeof witnessCount === "number") {
        item.witnessCount = witnessCount;
        harbor.updateLanternWitnessCount(id, witnessCount);
        if (state.sharedLantern && state.sharedLantern.id === id) {
          state.sharedLantern.witnessCount = witnessCount;
        }
        if (state.activeReaderLantern && state.activeReaderLantern.id === id) {
          state.activeReaderLantern.witnessCount = witnessCount;
          renderWitnessEcho(witnessCount);
        }
      }
      return;
    }

    if (eventName === "lantern:whispered") {
      const { id } = payload;
      if (!id || !isOwnedByMe(id)) return;
      showToast("Someone left a quiet whisper on your lantern.", 4200);
      if (
        state.activeReaderLantern &&
        state.activeReaderLantern.id === id &&
        els.readerBackdrop.classList.contains("is-open")
      ) {
        loadAuthorWhispers(id);
      }
      return;
    }

    if (eventName === "lantern:released") {
      const { id } = payload;
      if (!id) return;
      state.publicLanterns = state.publicLanterns.filter((l) => l.id !== id);
      harbor.beginReleaseLantern(id);
      if (state.searchOpen) refreshSearchResults();
    }
  }

  function connectLiveWebSocket() {
    if (typeof WebSocket === "undefined") return;
    let socket = null;
    let retryDelay = 2000;
    let reconnectTimer = null;

    const openSocket = () => {
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        return;
      }
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      try {
        socket = new WebSocket(`${proto}//${window.location.host}/api/ws`);
      } catch (_) {
        return;
      }

      socket.addEventListener("open", () => {
        retryDelay = 2000;
      });

      socket.addEventListener("message", (e) => {
        if (typeof e.data !== "string" || e.data === "pong") return;
        try {
          const msg = JSON.parse(e.data);
          if (msg && typeof msg.event === "string") {
            handleLiveEvent(msg.event, msg.data);
          }
        } catch (_) { }
      });

      socket.addEventListener("close", () => {
        socket = null;
        if (document.hidden) return;
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(openSocket, retryDelay);
        retryDelay = Math.min(15000, Math.round(retryDelay * 1.6));
      });
    };

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && !socket) {
        clearTimeout(reconnectTimer);
        openSocket();
      }
    });

    openSocket();
  }

  function connectLiveStream() {
    if (!isServerBacked) return;
    if (state.liveTransport === "ws" && typeof WebSocket !== "undefined") {
      connectLiveWebSocket();
      return;
    }
    if (typeof EventSource === "undefined") return;
    let source;
    try {
      source = new EventSource("/api/events");
    } catch (_) {
      return;
    }

    for (const evtName of [
      "lantern:created",
      "lantern:witnessCount",
      "lantern:whispered",
      "lantern:released"
    ]) {
      source.addEventListener(evtName, (e) => {
        try {
          handleLiveEvent(evtName, JSON.parse(e.data));
        } catch (_) { }
      });
    }
  }

  // =========================================================================
  // Calm Background Music, Companion Toggle, Quiet View & Breathing
  // =========================================================================

  function setSoundState(next, silentToast = false) {
    const ok = audio.setEnabled(next);
    state.soundEnabled = ok;
    els.soundToggle.setAttribute("aria-pressed", String(ok));
    els.soundIconOff.toggleAttribute("hidden", ok);
    els.soundIconOn.toggleAttribute("hidden", !ok);
    els.soundLabel.textContent = ok ? "Music on" : "Music off";
    if (!silentToast && ok) {
      showToast("Calm harbor music playing.");
    }
  }

  function toggleSound() {
    state.userToggledSound = true;
    setSoundState(!state.soundEnabled, false);
  }

  function armFirstGestureMusic() {
    const startSoftly = (e) => {
      if (state.userToggledSound || state.soundEnabled) return;
      if (e.target && e.target.closest && e.target.closest("#sound-toggle")) return;
      setSoundState(true, true);
    };
    window.addEventListener("pointerdown", startSoftly, { once: true, capture: true });
  }

  function applyCompanions(next, persist = true) {
    state.showSeededCompany = Boolean(next);
    els.companionToggle.setAttribute("aria-pressed", String(state.showSeededCompany));
    syncHarborWater();
    if (persist) {
      savePrefs();
      showToast(
        state.showSeededCompany
          ? "Showing all shared harbor lanterns."
          : "Showing community lanterns only."
      );
    }
  }

  function setQuietView(next) {
    state.quietView = Boolean(next);
    document.body.classList.toggle("is-quiet-view", state.quietView);
    if (state.quietView) {
      closeSearchPanel();
      closeComposer();
      closeReader();
    }
  }

  let breathRaf = null;
  let breathStart = 0;

  function setBreathMode(active) {
    state.breathActive = Boolean(active);
    els.breathToggle.setAttribute("aria-pressed", String(state.breathActive));
    els.breathGuide.classList.toggle("is-active", state.breathActive);
    els.breathGuide.setAttribute("aria-hidden", String(!state.breathActive));

    if (state.breathActive) {
      dismissWhisper();
      closeSearchPanel();
      closeComposer();
      closeReader();
      breathStart = performance.now();

      const step = (now) => {
        if (!state.breathActive) return;
        const elapsed = ((now - breathStart) / 1000) % 12;
        let phase = 0;
        let label = "Breathe in";

        if (elapsed < 4) {
          const t = elapsed / 4;
          phase = 0.5 - 0.5 * Math.cos(Math.PI * t);
          label = "Breathe in";
        } else if (elapsed < 6) {
          phase = 1;
          label = "Rest softly";
        } else {
          const t = (elapsed - 6) / 6;
          phase = 0.5 + 0.5 * Math.cos(Math.PI * t);
          label = "Let it go";
        }

        const scale = 0.85 + phase * 1.45;
        els.breathOrb.style.transform = `scale(${scale.toFixed(3)})`;
        if (els.breathLabel.textContent !== label) {
          els.breathLabel.textContent = label;
        }
        harbor.setBreathState(true, phase);
        breathRaf = requestAnimationFrame(step);
      };
      breathRaf = requestAnimationFrame(step);
    } else {
      if (breathRaf) cancelAnimationFrame(breathRaf);
      breathRaf = null;
      harbor.setBreathState(false, 0);
    }
  }

  // =========================================================================
  // Translucent iOS Top Name Search (Public Shared Harbor)
  // =========================================================================

  let searchDebounce = null;

  function openSearchPanel() {
    state.searchOpen = true;
    document.body.classList.add("is-searching");
    els.searchPanel.hidden = false;
    els.searchInput.setAttribute("aria-expanded", "true");
    refreshSearchResults();
  }

  function closeSearchPanel() {
    state.searchOpen = false;
    document.body.classList.remove("is-searching");
    els.searchPanel.hidden = true;
    els.searchInput.setAttribute("aria-expanded", "false");
    if (!state.searchQuery.trim()) {
      harbor.setHighlightIds(null);
    }
  }

  function clearSearch() {
    state.searchQuery = "";
    els.searchInput.value = "";
    els.searchClearBtn.hidden = true;
    harbor.setHighlightIds(null);
    if (state.searchOpen) refreshSearchResults();
  }

  function renderSearchList(matches, query) {
    if (query) {
      harbor.setHighlightIds(new Set(matches.map((m) => m.id)));
      els.searchHeading.textContent = `Matching "${query}"`;
    } else {
      harbor.setHighlightIds(null);
      els.searchHeading.textContent = "Shared harbor lanterns";
    }

    els.searchCount.textContent = `${matches.length} ${matches.length === 1 ? "light" : "lights"}`;
    els.searchList.innerHTML = "";

    if (matches.length === 0) {
      const empty = document.createElement("div");
      empty.className = "ios-popover-empty";
      empty.textContent = `No lanterns found for "${query}".`;
      els.searchList.appendChild(empty);
      return;
    }

    for (const item of matches) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ios-result-item";

      const pigment = pigmentById(item.pigment);
      const dot = document.createElement("span");
      dot.className = "ios-result-dot";
      dot.style.backgroundColor = pigment.swatch;

      const body = document.createElement("div");
      body.className = "ios-result-body";

      const top = document.createElement("div");
      top.className = "ios-result-top";

      const name = document.createElement("span");
      name.className = "ios-result-name";
      name.textContent =
        item.recipient && item.recipient.trim() ? item.recipient.trim() : "Quiet lantern";

      const tag = document.createElement("span");
      tag.className = "ios-result-tag";
      tag.textContent = isOwnedByMe(item.id)
        ? "Yours"
        : formatShortDate(item.createdAt) || "Harbor";

      top.appendChild(name);
      top.appendChild(tag);

      const snippet = document.createElement("p");
      snippet.className = "ios-result-snippet";
      snippet.textContent = item.message;

      body.appendChild(top);
      body.appendChild(snippet);

      if (item.song && item.song.title) {
        const songLine = document.createElement("div");
        songLine.className = "ios-result-song";
        songLine.textContent = item.song.artist
          ? `♪ ${item.song.title} — ${item.song.artist}`
          : `♪ ${item.song.title}`;
        body.appendChild(songLine);
      }

      btn.appendChild(dot);
      btn.appendChild(body);

      btn.addEventListener("click", () => {
        closeSearchPanel();
        const focused = harbor.focusLantern(item.id);
        if (!focused && !item.released) {
          harbor.launchLantern(decorateForCanvas(item));
        }
        openReader(item);
      });

      els.searchList.appendChild(btn);
    }
  }

  function refreshSearchResults() {
    const query = state.searchQuery.trim();
    els.searchClearBtn.hidden = query.length === 0;

    const qLower = query.toLowerCase();
    const localMatches = query
      ? state.publicLanterns.filter((l) => {
        const rec = (l.recipient || "").toLowerCase();
        const msg = (l.message || "").toLowerCase();
        const st = l.song ? (l.song.title || "").toLowerCase() : "";
        const sa = l.song ? (l.song.artist || "").toLowerCase() : "";
        const sl = l.song ? (l.song.lyric || "").toLowerCase() : "";
        return (
          rec.includes(qLower) ||
          msg.includes(qLower) ||
          st.includes(qLower) ||
          sa.includes(qLower) ||
          sl.includes(qLower)
        );
      })
      : state.publicLanterns;

    renderSearchList(localMatches, query);

    clearTimeout(searchDebounce);
    if (!isServerBacked) return;

    searchDebounce = setTimeout(async () => {
      try {
        const fresh = await fetchPublicLanterns(query);
        if (state.searchQuery.trim() === query) {
          if (!query) {
            state.publicLanterns = fresh;
            syncHarborWater();
          }
          renderSearchList(fresh, query);
        }
      } catch (_) { }
    }, 180);
  }

  // =========================================================================
  // Dedicated Live Music Search, Link Resolver & Interactive Song Clip Editor
  // =========================================================================

  let songSearchTimer = null;
  let songPickerMode = "search";
  const SONG_LINK_RE = /^https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|open\.spotify\.com|play\.spotify\.com|deezer\.com)\//i;

  function setSongPickerMode(mode) {
    songPickerMode = mode === "link" ? "link" : "search";
    const isLink = songPickerMode === "link";
    els.songModeSearch.classList.toggle("is-active", !isLink);
    els.songModeSearch.setAttribute("aria-selected", String(!isLink));
    els.songModeLink.classList.toggle("is-active", isLink);
    els.songModeLink.setAttribute("aria-selected", String(isLink));

    if (!state.selectedSong) {
      els.songSearchBox.hidden = isLink;
      els.songLinkWrap.hidden = !isLink;
      if (isLink) {
        els.songResultsList.hidden = true;
        els.songLinkError.hidden = true;
      }
    }
  }

  function stopClipPreview(teardown = true) {
    clearTimeout(clipPreviewDebounce);
    clearYtWatchdog();
    isClipPreviewPlaying = false;
    ytAudio.pendingPlay = false;
    if (teardown) {
      stopYtAudio("composer");
    } else if (ytAudio.mode === "composer") {
      ytAudio.prewarming = false;
      ytAudio.playing = false;
      sendYtCommand("pauseVideo");
    }
    try {
      clipAudio.pause();
      clipAudio.removeAttribute("src");
      clipAudio.load();
    } catch (_) { }
    els.clipIconPlay.toggleAttribute("hidden", false);
    els.clipIconPause.toggleAttribute("hidden", true);
    els.clipPreviewLabel.textContent = "Preview 30s";
    els.clipPreviewBtn.classList.remove("is-playing");

    els.clipFbIconPlay.toggleAttribute("hidden", false);
    els.clipFbIconPause.toggleAttribute("hidden", true);
    els.clipFbPreviewLabel.textContent = "Preview 30s";
    els.clipFallbackPreviewBtn.classList.remove("is-playing");
    audio.setDucked(isLanternAudioPlaying);
  }

  function buildWaveformBars(seedKey) {
    els.clipWaveBars.innerHTML = "";
    let hash = 2166136261;
    const str = String(seedKey || "tidepost");
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const barCount = 48;
    for (let i = 0; i < barCount; i++) {
      hash = Math.imul(hash ^ (i * 2654435761), 1597334677) >>> 0;
      const arc = 0.45 + 0.55 * Math.sin((i / (barCount - 1)) * Math.PI);
      const wave = 0.25 + arc * 0.45 + ((hash % 100) / 100) * 0.35;
      const pct = Math.max(18, Math.min(96, Math.round(wave * 90)));
      const bar = document.createElement("span");
      bar.className = "clip-wave-bar";
      bar.style.height = `${pct}%`;
      bar.dataset.pos = String((i + 0.5) / barCount);
      els.clipWaveBars.appendChild(bar);
    }
  }

  function startWholeClipPreviewAudio() {
    if (!clipState.youtubeId) return;
    const cs = clipState.start;
    const ce = cs + clipState.clipLen;
    seekAndPlayComposerYt(clipState.youtubeId, cs, ce);
  }

  function updateWholeClipUI(refreshMode = false) {
    const dur = Math.max(10, clipState.duration || 240);
    const clipLen = dur < 30 ? dur : 30;
    clipState.clipLen = clipLen;
    const maxStart = Math.max(0, dur - clipLen);
    clipState.start = Math.max(0, Math.min(maxStart, Math.round(clipState.start || 0)));
    const endSec = clipState.start + clipLen;

    els.clipWaveStage.setAttribute("aria-valuemin", "0");
    els.clipWaveStage.setAttribute("aria-valuemax", String(maxStart));
    els.clipWaveStage.setAttribute("aria-valuenow", String(clipState.start));
    els.clipWaveStage.setAttribute(
      "aria-valuetext",
      `${formatClockTime(clipState.start)} to ${formatClockTime(endSec)}`
    );
    els.clipTotalDur.textContent = formatClockTime(dur);
    els.clipRangeLabel.textContent = `${formatClockTime(clipState.start)} – ${formatClockTime(endSec)} · ${clipLen}s`;
    els.clipWindowTag.textContent = `${clipLen}s`;

    if (document.activeElement !== els.clipJumpInput) {
      els.clipJumpInput.value = formatClockTime(clipState.start);
    }

    const leftPct = (clipState.start / dur) * 100;
    const widthPct = Math.min(100, (clipLen / dur) * 100);
    els.clipActiveWindow.style.left = `${leftPct.toFixed(2)}%`;
    els.clipActiveWindow.style.width = `${widthPct.toFixed(2)}%`;

    const sNorm = clipState.start / dur;
    const eNorm = endSec / dur;
    els.clipWaveBars.querySelectorAll(".clip-wave-bar").forEach((bar) => {
      const p = Number(bar.dataset.pos || 0);
      bar.classList.toggle("is-in-clip", p >= sNorm && p <= eNorm);
    });

    if (refreshMode && clipState.youtubeId) {
      clearTimeout(clipPreviewDebounce);
      if (isClipPreviewPlaying && ytAudio.mode === "composer") {
        if (refreshMode === "immediate") {
          // Instant in-place seekTo (0ms wait, zero iframe reload!)
          startWholeClipPreviewAudio();
        } else {
          // Wait briefly during active drag so we don't flood overlapping SABR fetches; pointerup seeks immediately
          clipPreviewDebounce = setTimeout(() => {
            if (isClipPreviewPlaying && ytAudio.mode === "composer") {
              startWholeClipPreviewAudio();
            }
          }, 240);
        }
      } else if (refreshMode === "immediate") {
        // Silently pre-seek while paused so pressing Preview 30s starts immediately from this spot
        preseekComposerYtSilently(clipState.youtubeId, clipState.start, endSec);
      }
    }
  }

  function toggleWholeClipPreview() {
    if (!clipState.youtubeId) return;
    if (isClipPreviewPlaying && ytAudio.mode === "composer") {
      // Keep iframe warm & paused so re-playing or jumping stays instant
      stopClipPreview(false);
      return;
    }
    audio.setDucked(true);
    isClipPreviewPlaying = true;
    els.clipIconPlay.toggleAttribute("hidden", true);
    els.clipIconPause.toggleAttribute("hidden", false);
    els.clipPreviewLabel.textContent = "Stop preview";
    els.clipPreviewBtn.classList.add("is-playing");
    startWholeClipPreviewAudio();
  }

  function toggleFallbackAudioPreview() {
    const song = state.selectedSong;
    if (!song || song.provider !== "deezer") return;
    if (isClipPreviewPlaying) {
      stopClipPreview();
      return;
    }
    audio.setDucked(true);
    isClipPreviewPlaying = true;
    els.clipFbIconPlay.toggleAttribute("hidden", true);
    els.clipFbIconPause.toggleAttribute("hidden", false);
    els.clipFbPreviewLabel.textContent = "Stop preview";
    els.clipFallbackPreviewBtn.classList.add("is-playing");
    clipAudio.src = `/api/songs/stream/deezer/${song.id}`;
    clipAudio.play().catch(() => {
      stopClipPreview();
      showToast("Preview unavailable for this track.");
    });
  }

  clipAudio.addEventListener("ended", () => {
    if (isClipPreviewPlaying) stopClipPreview();
  });
  clipAudio.addEventListener("error", () => {
    if (isClipPreviewPlaying) {
      stopClipPreview();
      showToast("Preview unavailable for this track.");
    }
  });

  function activateWholeSongEditor(youtubeId, durationSecs, initialStart = 0) {
    const dur = Number.isFinite(Number(durationSecs)) && Number(durationSecs) >= 15
      ? Math.round(Number(durationSecs))
      : 240;
    const clipLen = dur < 30 ? dur : 30;
    const maxStart = Math.max(0, dur - clipLen);
    clipState = {
      start: Math.max(0, Math.min(maxStart, Math.round(Number(initialStart) || 0))),
      duration: dur,
      clipLen,
      youtubeId
    };
    if (state.selectedSong) {
      if (state.selectedSong.provider !== "youtube") {
        state.selectedSong.youtubeId = youtubeId;
      }
      state.selectedSong.duration = dur;
    }
    buildWaveformBars(youtubeId);
    updateWholeClipUI(false);
    // Silently pre-warm audio-only YouTube player (muted -> auto-pause on buffer ready) so Preview & jumps seek fast!
    mountYtAudio("composer", youtubeId, clipState.start, clipState.start + clipState.clipLen, {
      autoplay: true,
      mute: true,
      prewarming: true
    });
    els.clipLoadingNote.hidden = true;
    els.clipFallbackWrap.hidden = true;
    els.clipWholeEditor.hidden = false;
  }

  async function resolveFullSongTimeline(song, seqToken) {
    try {
      const params = new URLSearchParams({
        title: song.title || "",
        artist: song.artist || "",
        duration: String(song.duration || 0)
      });
      const res = await fetch(`/api/songs/full-source?${params.toString()}`, { cache: "no-store" });
      if (seqToken !== fullSourceSeq || !state.selectedSong) return;
      const data = await res.json().catch(() => ({}));
      if (seqToken !== fullSourceSeq || !state.selectedSong) return;

      if (res.ok && data && data.found && YT_ID_RE.test(String(data.youtubeId || ""))) {
        activateWholeSongEditor(
          String(data.youtubeId),
          data.duration || song.duration || 240,
          song.clipStart || 0
        );
        return;
      }
    } catch (_) { }

    if (seqToken !== fullSourceSeq || !state.selectedSong) return;
    // Graceful fallback if full-song match unavailable
    els.clipLoadingNote.hidden = true;
    els.clipWholeEditor.hidden = true;
    els.clipFallbackWrap.hidden = false;
    const isDeezer = song.provider === "deezer";
    els.clipFallbackPreviewBtn.hidden = !isDeezer;
    els.clipFallbackNote.textContent = isDeezer
      ? "Full-song timeline wasn't found for this track — it will play the 30-second studio preview."
      : "Full-song timeline wasn't found — this Spotify link will play through Spotify's player.";
  }

  function setSelectedSong(song) {
    fullSourceSeq += 1;
    const mySeq = fullSourceSeq;
    stopClipPreview();
    state.selectedSong = song ? { ...song } : null;
    if (!song) {
      els.songSelectedWrap.hidden = true;
      els.songClipEditor.hidden = true;
      els.clipLoadingNote.hidden = true;
      els.clipWholeEditor.hidden = true;
      els.clipFallbackWrap.hidden = true;
      els.songModeTabs.hidden = false;
      els.songSearchBox.hidden = songPickerMode === "link";
      els.songLinkWrap.hidden = songPickerMode !== "link";
      els.songSearchInput.value = "";
      els.songLinkInput.value = "";
      els.songLinkError.hidden = true;
      els.songLyricInput.value = "";
      els.songSearchStatus.textContent = "";
      els.songResultsList.hidden = true;
      els.songResultsList.innerHTML = "";
      clipState = { start: 0, duration: 240, clipLen: 30, youtubeId: "" };
      return;
    }

    if (song.provider === "youtube" || song.provider === "spotify") {
      els.songSelectedProvider.textContent = song.provider === "spotify" ? "Spotify" : "YouTube";
      els.songSelectedProvider.setAttribute("data-provider", song.provider);
      els.songSelectedProvider.hidden = false;
    } else {
      els.songSelectedProvider.hidden = true;
    }

    els.songSelectedTitle.textContent = song.title;
    els.songSelectedArtist.textContent = song.artist || "";

    if (song.artwork) {
      els.songSelectedArt.src = song.artwork;
      els.songSelectedArt.hidden = false;
    } else {
      els.songSelectedArt.hidden = true;
    }

    els.songModeTabs.hidden = true;
    els.songSelectedWrap.hidden = false;
    els.songSearchBox.hidden = true;
    els.songLinkWrap.hidden = true;
    els.songResultsList.hidden = true;
    els.songResultsList.innerHTML = "";

    // Configure Whole-Song 30s Clip Editor
    els.songClipEditor.hidden = false;
    els.clipLoadingNote.hidden = true;
    els.clipWholeEditor.hidden = true;
    els.clipFallbackWrap.hidden = true;

    const existingYtId =
      song.provider === "youtube"
        ? song.id
        : typeof song.youtubeId === "string" && YT_ID_RE.test(song.youtubeId)
          ? song.youtubeId
          : "";

    if (existingYtId) {
      activateWholeSongEditor(existingYtId, song.duration || 240, song.clipStart || 0);
    } else if (isServerBacked) {
      els.clipLoadingNote.hidden = false;
      resolveFullSongTimeline(song, mySeq);
    } else {
      els.clipFallbackWrap.hidden = false;
      els.clipFallbackPreviewBtn.hidden = true;
    }
  }

  async function resolveSongLink(rawUrl) {
    const trimmed = String(rawUrl || "").trim();
    if (!trimmed) {
      els.songLinkError.textContent = "Paste a YouTube, Spotify, or Deezer song link first.";
      els.songLinkError.hidden = false;
      return;
    }
    if (!isServerBacked) {
      els.songLinkError.textContent = "Link attaching requires the Tidepost server.";
      els.songLinkError.hidden = false;
      return;
    }

    els.songLinkError.hidden = true;
    els.songLinkApply.disabled = true;
    els.songLinkApply.textContent = "Loading...";
    els.songSearchStatus.textContent = "Loading link...";

    try {
      const res = await fetch(`/api/songs/resolve?url=${encodeURIComponent(trimmed)}`, {
        cache: "no-store"
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.song) {
        const errMsg = data.error || "Could not recognize that link. Try YouTube, Spotify, or Deezer.";
        els.songLinkError.textContent = errMsg;
        els.songLinkError.hidden = false;
        if (songPickerMode === "search") {
          setSongPickerMode("link");
          els.songLinkInput.value = trimmed;
          els.songLinkError.textContent = errMsg;
          els.songLinkError.hidden = false;
        }
        return;
      }

      setSelectedSong(data.song);
      showToast(`Attached “${data.song.title}” — choose the part you want to play.`);
    } catch (_) {
      els.songLinkError.textContent = "Could not load that song link right now.";
      els.songLinkError.hidden = false;
    } finally {
      els.songLinkApply.disabled = false;
      els.songLinkApply.textContent = "Attach";
      els.songSearchStatus.textContent = "";
    }
  }

  function renderSongSearchResults(results, query) {
    els.songResultsList.innerHTML = "";

    if (results.length > 0) {
      const header = document.createElement("div");
      header.className = "song-results-header";
      header.innerHTML = `<span>${results.length} ${results.length === 1 ? "song" : "songs"} found</span><span>Scroll to browse</span>`;
      els.songResultsList.appendChild(header);
    }

    for (const track of results) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "song-result-btn";
      btn.setAttribute("role", "option");

      if (track.artwork) {
        const img = document.createElement("img");
        img.className = "song-art";
        img.width = 42;
        img.height = 42;
        img.loading = "lazy";
        img.alt = "";
        img.src = track.artwork;
        btn.appendChild(img);
      }

      const meta = document.createElement("div");
      meta.className = "song-meta";

      const titleLine = document.createElement("div");
      titleLine.className = "song-title-line";

      if (track.provider === "youtube" || track.provider === "spotify") {
        const badge = document.createElement("span");
        badge.className = "song-provider-badge";
        badge.setAttribute("data-provider", track.provider);
        badge.textContent = track.provider === "spotify" ? "Spotify" : "YouTube";
        titleLine.appendChild(badge);
      }

      const title = document.createElement("span");
      title.className = "song-title";
      title.textContent = track.title;
      titleLine.appendChild(title);

      const artist = document.createElement("div");
      artist.className = "song-artist";
      artist.textContent = track.artist;

      meta.appendChild(titleLine);
      meta.appendChild(artist);
      btn.appendChild(meta);

      if (track.duration) {
        const durEl = document.createElement("span");
        durEl.className = "song-result-dur";
        durEl.textContent = formatClockTime(track.duration);
        btn.appendChild(durEl);
      }

      btn.addEventListener("click", () => {
        setSelectedSong(track);
      });

      els.songResultsList.appendChild(btn);
    }

    if (results.length === 0 && query.length >= 2) {
      const empty = document.createElement("div");
      empty.className = "song-empty-msg";
      empty.textContent = `No songs found for "${query}". Try a different song title or paste a YouTube/Spotify link.`;
      els.songResultsList.appendChild(empty);
    }

    els.songResultsList.hidden = els.songResultsList.children.length === 0;
    if (!els.songResultsList.hidden) {
      els.songResultsList.scrollTop = 0;
      requestAnimationFrame(() => {
        els.songResultsList.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }
  }

  async function runSongSearchNow(q) {
    if (q.length < 2) {
      els.songSearchStatus.textContent = "";
      els.songResultsList.hidden = true;
      els.songResultsList.innerHTML = "";
      return;
    }

    // Auto-detect pasted YouTube / Spotify / Deezer link in the Search box!
    if (SONG_LINK_RE.test(q)) {
      await resolveSongLink(q);
      return;
    }

    if (!isServerBacked) {
      els.songSearchStatus.textContent = "";
      els.songResultsList.innerHTML = "";
      const msg = document.createElement("div");
      msg.className = "song-empty-msg";
      msg.textContent = "Open Tidepost from a running server to use live music search.";
      els.songResultsList.appendChild(msg);
      els.songResultsList.hidden = false;
      return;
    }

    els.songSearchStatus.textContent = "Searching...";
    try {
      const res = await fetch(`/api/songs/search?q=${encodeURIComponent(q)}`, {
        cache: "no-store"
      });
      if (!res.ok) throw new Error("Search failed");
      const data = await res.json();
      if (els.songSearchInput.value.trim() !== q) return;
      els.songSearchStatus.textContent = "";
      renderSongSearchResults(Array.isArray(data.results) ? data.results : [], q);
    } catch (_) {
      if (els.songSearchInput.value.trim() !== q) return;
      els.songSearchStatus.textContent = "";
      els.songResultsList.innerHTML = "";
      const errDiv = document.createElement("div");
      errDiv.className = "song-empty-msg";
      errDiv.textContent = "Could not reach the music server right now.";
      els.songResultsList.appendChild(errDiv);
      els.songResultsList.hidden = false;
    }
  }

  function handleSongSearchInput() {
    const q = els.songSearchInput.value.trim();
    clearTimeout(songSearchTimer);

    if (q.length < 2) {
      els.songSearchStatus.textContent = "";
      els.songResultsList.hidden = true;
      els.songResultsList.innerHTML = "";
      return;
    }

    if (SONG_LINK_RE.test(q)) {
      els.songSearchStatus.textContent = "Link detected...";
      songSearchTimer = setTimeout(() => resolveSongLink(q), 220);
      return;
    }

    els.songSearchStatus.textContent = "Searching...";
    songSearchTimer = setTimeout(() => runSongSearchNow(q), 260);
  }

  // =========================================================================
  // Mulberry Paper Composer & Hold-to-Light Ignition
  // =========================================================================

  function renderPigmentSwatches() {
    els.pigmentList.innerHTML = "";
    for (const p of PIGMENTS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pigment-swatch";
      btn.style.backgroundColor = p.swatch;
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-label", p.name);
      btn.setAttribute("aria-checked", String(p.id === state.pigment));
      btn.title = p.name;
      btn.addEventListener("click", () => selectPigment(p.id));
      els.pigmentList.appendChild(btn);
    }
  }

  function selectPigment(id) {
    state.pigment = id;
    const p = pigmentById(id);
    els.miniLanternBody.setAttribute("fill", p.paper);
    els.miniLanternCore.setAttribute("fill", p.core);
    els.pigmentList.querySelectorAll(".pigment-swatch").forEach((btn, idx) => {
      btn.setAttribute("aria-checked", String(PIGMENTS[idx].id === id));
    });
  }

  function updatePublicNote() {
    const isPrivateLetGo = state.ritual === "letgo" && els.noTraceCheck.checked;
    els.allowWhispersWrap.hidden = isPrivateLetGo;
    els.publicHarborNote.textContent = isPrivateLetGo
      ? "Stays completely private on this screen and dissolves into embers without being saved."
      : "Shared publicly on the harbor so anyone — including the person you wrote to — can find it by name.";
  }

  function selectRitual(ritualId) {
    const r = RITUALS[ritualId] || RITUALS.keep;
    state.ritual = r.id;
    state.promptIndex = -1;

    els.ritualTabs.querySelectorAll(".ritual-tab").forEach((tab) => {
      tab.setAttribute("aria-pressed", String(tab.dataset.ritual === r.id));
    });
    els.ritualSummary.textContent = r.summary;
    els.recipientInput.placeholder = r.recipientPlaceholder;
    els.messageInput.placeholder = r.placeholder;
    els.holdLightLabel.textContent = r.actionLabel;
    els.noTraceWrap.hidden = r.id !== "letgo";
    if (r.id !== "letgo") els.noTraceCheck.checked = false;
    els.promptWhisper.hidden = true;
    els.promptCycleBtn.querySelector("span").textContent = "Need a quiet prompt?";
    els.composerError.textContent = "";
    updatePublicNote();
  }

  function cyclePrompt() {
    const r = RITUALS[state.ritual] || RITUALS.keep;
    state.promptIndex = (state.promptIndex + 1) % r.prompts.length;
    els.promptWhisper.textContent = r.prompts[state.promptIndex];
    els.promptWhisper.hidden = false;
    els.promptCycleBtn.querySelector("span").textContent = "Another prompt";
  }

  function syncHarborBackgroundMode() {
    const modalOpen =
      els.composerBackdrop.classList.contains("is-open") ||
      els.readerBackdrop.classList.contains("is-open") ||
      els.envelopeBackdrop.classList.contains("is-open");
    harbor.setBackgroundMode(modalOpen);
  }

  function openComposer() {
    setBreathMode(false);
    closeSearchPanel();
    closeReader();
    dismissWhisper();

    els.composerSheet.classList.remove("is-launching");
    els.composerBackdrop.classList.add("is-open");
    els.composerBackdrop.setAttribute("aria-hidden", "false");
    syncHarborBackgroundMode();
    els.composerError.textContent = "";
    resetIgnitionUI();
    setTimeout(() => els.messageInput.focus(), 80);
  }

  function closeComposer() {
    stopClipPreview();
    cancelHold();
    els.composerBackdrop.classList.remove("is-open");
    els.composerBackdrop.setAttribute("aria-hidden", "true");
    syncHarborBackgroundMode();
  }

  let holdRaf = null;
  let holdStart = 0;
  let isHolding = false;
  let holdCompleted = false;

  function getHoldDuration() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 360 : 1450;
  }

  function resetIgnitionUI() {
    els.ignitionRingFill.style.strokeDashoffset = String(RING_CIRCUMFERENCE);
    els.holdLightFill.style.width = "0%";
    els.miniLanternCore.setAttribute("r", "4.5");
    els.miniLanternCore.setAttribute("opacity", "0.55");
    els.miniLanternSvg.style.transform = "scale(1)";
    els.holdLightBtn.classList.remove("is-holding");
    els.ignitionHint.textContent = "Press and hold for a breath to light the wick.";
  }

  function startHold(e) {
    if (isHolding || holdCompleted) return;
    const text = els.messageInput.value.trim();
    if (text.length < 2) {
      els.composerError.textContent = "Write a few words on the paper before lighting the wick.";
      els.messageInput.focus();
      return;
    }

    if (e && e.cancelable) e.preventDefault();
    stopClipPreview();
    els.composerError.textContent = "";
    isHolding = true;
    holdStart = performance.now();
    els.holdLightBtn.classList.add("is-holding");
    els.ignitionHint.textContent = "Warming the paper...";
    audio.startIgnition();

    const duration = getHoldDuration();

    const tick = (now) => {
      if (!isHolding) return;
      const p = Math.min(1, (now - holdStart) / duration);
      els.ignitionRingFill.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - p));
      els.holdLightFill.style.width = `${(p * 100).toFixed(1)}%`;
      els.miniLanternCore.setAttribute("r", (4.5 + p * 5.2).toFixed(2));
      els.miniLanternCore.setAttribute("opacity", (0.55 + p * 0.45).toFixed(2));
      els.miniLanternSvg.style.transform = `scale(${(1 + p * 0.1).toFixed(3)})`;
      audio.updateIgnition(p);

      if (p >= 1) {
        completeHold();
      } else {
        holdRaf = requestAnimationFrame(tick);
      }
    };
    holdRaf = requestAnimationFrame(tick);
  }

  function cancelHold() {
    if (!isHolding) return;
    isHolding = false;
    if (holdRaf) cancelAnimationFrame(holdRaf);
    holdRaf = null;
    audio.cancelIgnition();
    if (!holdCompleted) {
      resetIgnitionUI();
      els.ignitionHint.textContent = "Hold a moment longer until the flame catches.";
    }
  }

  async function completeHold() {
    isHolding = false;
    holdCompleted = true;
    if (holdRaf) cancelAnimationFrame(holdRaf);
    holdRaf = null;

    audio.completeIgnition();

    const message = els.messageInput.value.trim();
    const recipient = els.recipientInput.value.trim();
    const ritual = state.ritual;
    const pigment = state.pigment;
    const lyricText = els.songLyricInput.value.trim();
    let song = null;
    if (state.selectedSong) {
      song = { ...state.selectedSong, lyric: lyricText };
      if (clipState.youtubeId) {
        if (song.provider !== "youtube") song.youtubeId = clipState.youtubeId;
        song.duration = clipState.duration;
        song.clipStart = clipState.start;
        song.clipEnd = clipState.start + clipState.clipLen;
      } else {
        delete song.clipStart;
        delete song.clipEnd;
      }
    }
    const isPrivateDissolve = ritual === "letgo" && els.noTraceCheck.checked;
    const allowWhispers = !isPrivateDissolve && els.allowWhispersCheck.checked;

    let launchedLantern = {
      id: `lantern-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ritual,
      pigment,
      recipient,
      message,
      song,
      allowWhispers,
      witnessCount: 0,
      createdAt: new Date().toISOString(),
      released: false,
      noTrace: isPrivateDissolve
    };

    if (!isPrivateDissolve && isServerBacked) {
      try {
        const res = await fetch("/api/lanterns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ritual, pigment, recipient, message, song, allowWhispers })
        });
        if (res.ok) {
          const data = await res.json();
          if (data.lantern) {
            launchedLantern = data.lantern;
            if (data.ownerToken) {
              state.ownerTokens[launchedLantern.id] = data.ownerToken;
              saveOwnerTokens();
            }
            if (!state.publicLanterns.some((l) => l.id === launchedLantern.id)) {
              state.publicLanterns.unshift(launchedLantern);
            }
          }
        }
      } catch (_) {
        state.publicLanterns.unshift(launchedLantern);
      }
    } else if (!isPrivateDissolve) {
      state.ownerTokens[launchedLantern.id] = "local";
      saveOwnerTokens();
      state.publicLanterns.unshift(launchedLantern);
    }

    els.composerSheet.classList.add("is-launching");

    setTimeout(() => {
      closeComposer();
      els.composerSheet.classList.remove("is-launching");
      els.messageInput.value = "";
      els.recipientInput.value = "";
      els.charCount.textContent = "0 / 5000";
      els.promptWhisper.hidden = true;
      setSelectedSong(null);
      holdCompleted = false;
      resetIgnitionUI();

      harbor.launchLantern(decorateForCanvas(launchedLantern));

      const toastCopy = isPrivateDissolve
        ? "Set adrift privately. Watch it reach the horizon."
        : ritual === "unsaid"
          ? "Your lantern is now drifting on the public harbor."
          : ritual === "letgo"
            ? "Set adrift toward the open horizon."
            : "Your lantern is now glowing in the shared cove.";
      showToast(toastCopy, 4200);
    }, 340);
  }

  // =========================================================================
  // Mulberry Paper Reader & Instant Auto-Playing Lantern Music
  // =========================================================================

  function mountSongInReader(song) {
    stopAllReaderMusic();
    els.readerAudioPlayer.hidden = true;
    els.readerEmbedWrap.hidden = true;

    if (!song || !song.title) {
      els.readerSongCard.hidden = true;
      return;
    }

    // Optional lyric line above player
    if (song.lyric && song.lyric.trim()) {
      els.readerSongLyric.textContent = `“${song.lyric.trim()}”`;
      els.readerSongLyric.hidden = false;
    } else {
      els.readerSongLyric.hidden = true;
    }

    // 1. Whole-Song 30s Audio-Only Player (zero visible video!)
    const resolvedYtId =
      song.provider === "youtube" && YT_ID_RE.test(song.id)
        ? song.id
        : typeof song.youtubeId === "string" && YT_ID_RE.test(song.youtubeId)
          ? song.youtubeId
          : "";

    if (resolvedYtId) {
      const clipLen = song.duration && Number(song.duration) < 30 ? Math.round(Number(song.duration)) : 30;
      const ytStart = Number.isFinite(Number(song.clipStart)) ? Math.max(0, Math.round(Number(song.clipStart))) : 0;
      const ytEnd = ytStart + clipLen;

      els.readerAudioTitle.textContent = song.title;
      els.readerAudioArtist.textContent = song.artist || "";
      if (song.artwork) {
        els.readerSongArt.src = song.artwork;
        els.readerSongArt.hidden = false;
      } else {
        els.readerSongArt.hidden = true;
      }

      const searchTerm = encodeURIComponent(`${song.title} ${song.artist || ""}`.trim());
      els.readerYtListen.href =
        ytStart > 0
          ? `https://www.youtube.com/watch?v=${resolvedYtId}&t=${ytStart}s`
          : `https://www.youtube.com/watch?v=${resolvedYtId}`;
      els.readerSpListen.href =
        song.provider === "spotify" && SP_ID_RE.test(song.id)
          ? `https://open.spotify.com/track/${song.id}`
          : `https://open.spotify.com/search/${searchTerm}`;

      activeReaderClip = { start: ytStart, end: ytEnd, custom: true };
      els.readerAudioClipBadge.textContent = `${formatClockTime(ytStart)} – ${formatClockTime(ytEnd)} · ${clipLen}s`;
      els.readerAudioClipBadge.hidden = false;

      els.readerAudioPlayer.hidden = false;
      els.readerSongCard.hidden = false;

      audio.setDucked(true);
      setLanternAudioUI(false, "Starting 30s clip...");
      mountYtAudio("reader", resolvedYtId, ytStart, ytEnd);
      return;
    }

    // 2. Fallback / Seeded Deezer 30s Native Auto-Playing Audio
    const isDeezer = song.provider === "deezer" && DZ_ID_RE.test(String(song.id || ""));
    const hasLegacyPreview = !song.provider && typeof song.previewUrl === "string" && song.previewUrl.startsWith("https://");

    if (isDeezer || hasLegacyPreview) {
      els.readerAudioTitle.textContent = song.title;
      els.readerAudioArtist.textContent = song.artist || "";
      if (song.artwork) {
        els.readerSongArt.src = song.artwork;
        els.readerSongArt.hidden = false;
      } else {
        els.readerSongArt.hidden = true;
      }

      const searchTerm = encodeURIComponent(`${song.title} ${song.artist || ""}`.trim());
      els.readerYtListen.href = `https://www.youtube.com/results?search_query=${searchTerm}+lyrics`;
      els.readerSpListen.href = `https://open.spotify.com/search/${searchTerm}`;

      activeReaderClip = { start: 0, end: 30, custom: false };
      els.readerAudioClipBadge.textContent = "30s";
      els.readerAudioClipBadge.hidden = false;

      els.readerAudioPlayer.hidden = false;
      els.readerSongCard.hidden = false;

      audio.setDucked(true);
      setLanternAudioUI(false, "Starting song...");
      readerSeekPending = false;
      lanternAudio.src = isDeezer ? `/api/songs/stream/deezer/${song.id}` : song.previewUrl;
      const playPromise = lanternAudio.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          setLanternAudioUI(false, "Tap play to listen");
        });
      }
      return;
    }

    // 3. Fallback Official Spotify Embed (only if full-song YouTube match was unavailable)
    const isSpotify = song.provider === "spotify" && SP_ID_RE.test(song.id);
    if (!isSpotify) {
      els.readerSongCard.hidden = true;
      return;
    }

    els.readerSongProvider.textContent = "Spotify";
    els.readerSongProvider.setAttribute("data-provider", "spotify");
    els.readerEmbedClipBadge.hidden = true;
    els.readerSongTitle.textContent = song.title;
    els.readerSongArtist.textContent = song.artist || "Spotify";
    els.readerSongCredit.href = song.trackUrl || `https://open.spotify.com/track/${song.id}`;
    els.readerSongCredit.textContent = "Open on Spotify ↗";

    const iframe = document.createElement("iframe");
    iframe.loading = "eager";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    els.readerEmbedFrame.classList.add("is-spotify");
    iframe.src = `https://open.spotify.com/embed/track/${song.id}?utm_source=generator&theme=0`;
    iframe.title = `${song.title} on Spotify`;
    iframe.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
    els.readerEmbedFrame.appendChild(iframe);
    els.readerEmbedWrap.hidden = false;
    els.readerSongCard.hidden = false;
    audio.setDucked(true);
  }

  // =========================================================================
  // Poetic Witness Echo, Copy Link, Private Author Whispers & Sealed Envelope
  // =========================================================================

  function renderWitnessEcho(count) {
    const n = typeof count === "number" ? count : 0;
    if (n <= 0) {
      els.readerWitnessEcho.hidden = true;
      return;
    }
    els.readerWitnessEchoText.textContent =
      n === 1 ? "Warmed by 1 quiet light" : `Warmed by ${n} quiet lights`;
    els.readerWitnessEcho.hidden = false;
  }

  async function copyTextReliable(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) { }
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  async function handleCopyLanternLink() {
    const lantern = state.activeReaderLantern;
    if (!lantern) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}?lantern=${encodeURIComponent(lantern.id)}`;
    const ok = await copyTextReliable(shareUrl);
    if (ok) {
      els.readerCopyLinkLabel.textContent = "Link copied";
      showToast("Shareable lantern link copied.");
      setTimeout(() => {
        els.readerCopyLinkLabel.textContent = "Copy link";
      }, 2200);
    } else {
      showToast("Could not copy link automatically.");
    }
  }

  function renderAuthorWhispersList(lanternId, whispers) {
    els.whisperInboxList.innerHTML = "";
    const count = whispers.length;
    els.whisperInboxTitle.textContent =
      count > 0 ? `Quiet whispers left for you (${count})` : "Quiet whispers left for you";

    if (count === 0) {
      const empty = document.createElement("p");
      empty.className = "whisper-inbox-empty";
      empty.textContent = "No whispers yet — any quiet notes left here stay private to you.";
      els.whisperInboxList.appendChild(empty);
      return;
    }

    for (const w of whispers) {
      const row = document.createElement("div");
      row.className = "whisper-note";

      const body = document.createElement("div");
      body.className = "whisper-note-body";

      const p = document.createElement("p");
      p.className = "whisper-note-text";
      p.textContent = w.text;

      const meta = document.createElement("div");
      meta.className = "whisper-note-meta";
      const fromPart = w.from ? `From ${w.from}` : "Anonymous traveler";
      const datePart = formatShortDate(w.createdAt);
      meta.textContent = datePart ? `${fromPart} · ${datePart}` : fromPart;

      body.appendChild(p);
      body.appendChild(meta);

      const dismissBtn = document.createElement("button");
      dismissBtn.type = "button";
      dismissBtn.className = "whisper-dismiss-btn";
      dismissBtn.setAttribute("aria-label", "Dismiss whisper");
      dismissBtn.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>';
      dismissBtn.addEventListener("click", () => dismissAuthorWhisper(lanternId, w.id, row));

      row.appendChild(body);
      row.appendChild(dismissBtn);
      els.whisperInboxList.appendChild(row);
    }
  }

  async function loadAuthorWhispers(lanternId) {
    if (!isServerBacked || !isOwnedByMe(lanternId)) return;
    els.whisperInboxList.innerHTML = '<p class="whisper-inbox-empty">Checking quiet whispers...</p>';
    try {
      const res = await fetch(`/api/lanterns/${encodeURIComponent(lanternId)}/whispers/read`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerToken: state.ownerTokens[lanternId] })
      });
      if (!res.ok) {
        els.whisperInboxSection.hidden = true;
        return;
      }
      const data = await res.json();
      if (!state.activeReaderLantern || state.activeReaderLantern.id !== lanternId) return;
      renderAuthorWhispersList(lanternId, Array.isArray(data.whispers) ? data.whispers : []);
    } catch (_) {
      els.whisperInboxSection.hidden = true;
    }
  }

  async function dismissAuthorWhisper(lanternId, whisperId, rowEl) {
    if (!isServerBacked || !isOwnedByMe(lanternId)) return;
    try {
      const res = await fetch(
        `/api/lanterns/${encodeURIComponent(lanternId)}/whispers/${encodeURIComponent(whisperId)}/dismiss`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ownerToken: state.ownerTokens[lanternId] })
        }
      );
      if (res.ok) {
        rowEl.remove();
        if (els.whisperInboxList.children.length === 0) {
          renderAuthorWhispersList(lanternId, []);
        }
      }
    } catch (_) { }
  }

  async function handleSendWhisper() {
    const lantern = state.activeReaderLantern;
    if (!lantern || !isServerBacked) return;
    const text = els.whisperTextInput.value.trim();
    const from = els.whisperFromInput.value.trim();

    if (text.length < 2) {
      els.whisperFeedback.textContent = "Write a gentle line or choose a phrase above.";
      els.whisperFeedback.classList.add("is-error");
      els.whisperFeedback.hidden = false;
      els.whisperTextInput.focus();
      return;
    }

    els.whisperSendBtn.disabled = true;
    els.whisperFeedback.hidden = true;
    els.whisperFeedback.classList.remove("is-error");

    try {
      const res = await fetch(`/api/lanterns/${encodeURIComponent(lantern.id)}/whispers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, from })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        els.whisperFeedback.textContent = data.error || "Could not send whisper right now.";
        els.whisperFeedback.classList.add("is-error");
        els.whisperFeedback.hidden = false;
        return;
      }

      els.whisperTextInput.value = "";
      els.whisperFromInput.value = "";
      els.whisperFeedback.textContent = "Your quiet whisper was slipped privately to the author.";
      els.whisperFeedback.hidden = false;
    } catch (_) {
      els.whisperFeedback.textContent = "Could not reach the harbor right now.";
      els.whisperFeedback.classList.add("is-error");
      els.whisperFeedback.hidden = false;
    } finally {
      els.whisperSendBtn.disabled = false;
    }
  }

  // Receiver-Only Sealed Envelope (?lantern=<id>)
  function openSharedEnvelope(lantern) {
    state.sharedLantern = lantern;
    dismissWhisper();

    // Ensure shared lantern is on the water and spotlighted ONLY on this receiver's screen
    if (!state.publicLanterns.some((l) => l.id === lantern.id)) {
      state.publicLanterns.unshift(lantern);
      syncHarborWater();
    }
    harbor.setSharedSpotlightId(lantern.id);

    if (lantern.recipient && lantern.recipient.trim()) {
      els.envelopeRecipient.textContent = lantern.recipient.trim();
      els.envelopeRecipient.hidden = false;
    } else {
      els.envelopeRecipient.hidden = true;
    }

    els.envelopeBackdrop.classList.add("is-open");
    els.envelopeBackdrop.setAttribute("aria-hidden", "false");
    syncHarborBackgroundMode();
    setTimeout(() => els.envelopeOpenBtn.focus(), 80);
  }

  function closeSharedEnvelope(showGlowingHint = true) {
    els.envelopeBackdrop.classList.remove("is-open");
    els.envelopeBackdrop.setAttribute("aria-hidden", "true");
    syncHarborBackgroundMode();
    if (showGlowingHint && state.sharedLantern) {
      // Keep the receiver-only bright spotlight glowing on the water after closing!
      harbor.setSharedSpotlightId(state.sharedLantern.id);
      showToast("Your shared lantern is glowing brightly.", 4000);
    }
  }

  async function checkSharedLinkOnBoot() {
    const sharedId = new URLSearchParams(window.location.search).get("lantern");
    if (!sharedId) return;

    let target = state.publicLanterns.find((l) => l.id === sharedId && !l.released);
    if (!target && isServerBacked) {
      try {
        const res = await fetch(`/api/lanterns/${encodeURIComponent(sharedId)}`, {
          headers: { Accept: "application/json" }
        });
        if (res.ok) {
          const data = await res.json();
          if (data.lantern) target = data.lantern;
        }
      } catch (_) { }
    }

    if (target) {
      openSharedEnvelope(target);
    } else {
      showToast("That shared lantern has already drifted past the horizon.", 4200);
    }
  }

  function openReader(lantern) {
    closeComposer();
    closeSearchPanel();
    closeSharedEnvelope(false);
    dismissWhisper();

    state.activeReaderLantern = lantern;
    harbor.setPinnedLanternId(lantern.id);
    const ritual = RITUALS[lantern.ritual] || RITUALS.keep;
    const pigment = pigmentById(lantern.pigment);
    const mine = isOwnedByMe(lantern.id);

    els.readerPigmentDot.style.backgroundColor = pigment.swatch;
    els.readerRitualText.textContent = ritual.badge;
    els.readerStamp.textContent = mine
      ? `Lit by you · ${formatShortDate(lantern.createdAt)}`
      : formatShortDate(lantern.createdAt) || "Shared harbor";

    if (lantern.recipient && lantern.recipient.trim()) {
      els.readerRecipient.textContent = lantern.recipient.trim();
      els.readerRecipient.hidden = false;
    } else {
      els.readerRecipient.hidden = true;
    }

    els.readerMessage.textContent = lantern.message;

    // Mount & auto-play dedicated song synchronously inside click handler
    mountSongInReader(lantern.song);

    // Witness echo line
    renderWitnessEcho(lantern.witnessCount || 0);

    const alreadyWitnessed = hasWitnessed(lantern.id);
    els.readerWitnessBtn.classList.toggle("is-sent", alreadyWitnessed);
    els.readerWitnessBtn.disabled = alreadyWitnessed;
    els.readerWitnessBtn.setAttribute("aria-disabled", String(alreadyWitnessed));
    els.readerWitnessLabel.textContent = alreadyWitnessed ? "Warm light sent" : "Send warm light";
    els.readerWitnessBtn.hidden = Boolean(lantern.released);
    els.readerCopyLinkBtn.hidden = Boolean(lantern.noTrace || lantern.released);
    els.readerCopyLinkLabel.textContent = "Copy link";
    els.readerReleaseBtn.hidden = Boolean(!mine || lantern.released);

    // Private Author-Only Whispers vs Visitor Whisper Composer
    els.whisperTextInput.value = "";
    els.whisperFromInput.value = "";
    els.whisperFeedback.hidden = true;
    els.whisperFeedback.classList.remove("is-error");

    if (mine && isServerBacked && !lantern.noTrace && lantern.allowWhispers !== false) {
      els.whisperComposerSection.hidden = true;
      els.whisperInboxSection.hidden = false;
      loadAuthorWhispers(lantern.id);
    } else if (!mine && isServerBacked && lantern.allowWhispers !== false && !lantern.isSeed && !lantern.released) {
      els.whisperInboxSection.hidden = true;
      els.whisperComposerSection.hidden = false;
    } else {
      els.whisperComposerSection.hidden = true;
      els.whisperInboxSection.hidden = true;
    }

    els.readerBackdrop.classList.add("is-open");
    els.readerBackdrop.setAttribute("aria-hidden", "false");
    syncHarborBackgroundMode();
    setTimeout(() => els.readerClose.focus(), 60);
  }

  function closeReader() {
    stopAllReaderMusic();
    harbor.setPinnedLanternId(null);
    els.readerBackdrop.classList.remove("is-open");
    els.readerBackdrop.setAttribute("aria-hidden", "true");
    syncHarborBackgroundMode();
  }

  function toggleReaderAudioPlay() {
    if (ytAudio.mode === "reader" && ytAudio.videoId) {
      if (isLanternAudioPlaying || ytAudio.playing) {
        ytAudio.playing = false;
        sendYtCommand("pauseVideo");
        setLanternAudioUI(false, "Paused");
      } else {
        if (ytAudio.ended || ytAudio.currentTime < ytAudio.start - 0.15 || ytAudio.currentTime >= ytAudio.end - 0.25) {
          ytAudio.ended = false;
          ytAudio.seekGuardUntil = performance.now() + 900;
          sendYtCommand("seekTo", [ytAudio.start, true]);
          els.readerSongFill.style.width = "0%";
        }
        sendYtCommand("playVideo");
        setLanternAudioUI(true, "Playing 30s clip");
      }
      return;
    }
    if (!lanternAudio.src) return;
    if (isLanternAudioPlaying) {
      lanternAudio.pause();
    } else {
      const { start, end } = getReaderClipBounds();
      if (lanternAudio.currentTime < start - 0.15 || lanternAudio.currentTime >= end - 0.25) {
        try {
          lanternAudio.currentTime = start;
        } catch (_) { }
      }
      lanternAudio.play().catch(() => {
        showToast("Tap play again to listen.");
      });
    }
  }

  function handleWitnessClick() {
    const lantern = state.activeReaderLantern;
    if (!lantern) return;
    if (hasWitnessed(lantern.id)) {
      showToast("You already sent warm light to this lantern.");
      return;
    }

    state.witnessedIds[lantern.id] = true;
    saveWitnessedIds();

    els.readerWitnessBtn.classList.add("is-sent");
    els.readerWitnessBtn.disabled = true;
    els.readerWitnessBtn.setAttribute("aria-disabled", "true");
    els.readerWitnessLabel.textContent = "Warm light sent";
    audio.playWitness();
    // Golden ripple animation plays ONLY locally on the clicker's own screen!
    harbor.sendWitnessLight(lantern.id);

    if (isServerBacked && !lantern.noTrace) {
      fetch(`/api/lanterns/${encodeURIComponent(lantern.id)}/witness`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: state.clientId })
      })
        .then((r) => r.json().catch(() => null))
        .then((data) => {
          if (data && typeof data.witnessCount === "number") {
            lantern.witnessCount = data.witnessCount;
            const cached = state.publicLanterns.find((l) => l.id === lantern.id);
            if (cached) cached.witnessCount = data.witnessCount;
            harbor.updateLanternWitnessCount(lantern.id, data.witnessCount);
            renderWitnessEcho(data.witnessCount);
          }
        })
        .catch(() => { });
    }

    setTimeout(() => {
      closeReader();
      showToast("Warm light sent across the water.");
    }, 280);
  }

  function handleKeepsakeDownload() {
    const lantern = state.activeReaderLantern;
    if (!lantern) return;
    Keepsake.downloadKeepsakeCard(lantern);
    showToast("Keepsake postcard saved.");
  }

  async function handleReleaseExisting() {
    const lantern = state.activeReaderLantern;
    if (!lantern || !isOwnedByMe(lantern.id)) return;
    closeReader();

    if (isServerBacked) {
      try {
        await fetch(`/api/lanterns/${encodeURIComponent(lantern.id)}/release`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ownerToken: state.ownerTokens[lantern.id] })
        });
      } catch (_) { }
    }

    state.publicLanterns = state.publicLanterns.filter((l) => l.id !== lantern.id);
    harbor.beginReleaseLantern(lantern.id);
    showToast("Releasing your lantern to the outgoing tide...");
  }

  // =========================================================================
  // Event Binding
  // =========================================================================

  els.brandHome.addEventListener("click", (e) => {
    e.preventDefault();
    closeComposer();
    closeReader();
    clearSearch();
    closeSearchPanel();
    setBreathMode(false);
    setQuietView(false);
  });

  els.soundToggle.addEventListener("click", toggleSound);
  els.quietToggle.addEventListener("click", () => setQuietView(true));
  els.quietRestoreBtn.addEventListener("click", () => setQuietView(false));

  // Top iOS Search
  els.searchInput.addEventListener("focus", openSearchPanel);
  els.searchInput.addEventListener("input", () => {
    state.searchQuery = els.searchInput.value;
    if (!state.searchOpen) openSearchPanel();
    else refreshSearchResults();
  });
  els.searchClearBtn.addEventListener("click", () => {
    clearSearch();
    els.searchInput.focus();
  });
  document.addEventListener("pointerdown", (e) => {
    if (state.searchOpen && !els.searchWrap.contains(e.target)) {
      closeSearchPanel();
    }
  });

  // Pier dock
  els.openComposerBtn.addEventListener("click", openComposer);
  els.companionToggle.addEventListener("click", () => applyCompanions(!state.showSeededCompany));
  els.breathToggle.addEventListener("click", () => setBreathMode(!state.breathActive));
  els.breathExit.addEventListener("click", () => setBreathMode(false));

  // Composer
  els.composerClose.addEventListener("click", closeComposer);
  els.composerBackdrop.addEventListener("click", (e) => {
    if (e.target === els.composerBackdrop) closeComposer();
  });

  els.ritualTabs.addEventListener("click", (e) => {
    const tab = e.target.closest(".ritual-tab");
    if (!tab) return;
    selectRitual(tab.dataset.ritual);
  });

  els.noTraceCheck.addEventListener("change", updatePublicNote);
  els.promptCycleBtn.addEventListener("click", cyclePrompt);

  els.messageInput.addEventListener("input", () => {
    els.charCount.textContent = `${els.messageInput.value.length} / 5000`;
    if (els.composerError.textContent) els.composerError.textContent = "";
  });

  // Dedicated Music Search, Link Picker & Clip Editor
  els.songModeTabs.addEventListener("click", (e) => {
    const tab = e.target.closest(".song-mode-tab");
    if (!tab) return;
    setSongPickerMode(tab.dataset.mode);
    if (tab.dataset.mode === "link") els.songLinkInput.focus();
    else els.songSearchInput.focus();
  });

  els.songSearchInput.addEventListener("input", handleSongSearchInput);
  els.songSearchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      clearTimeout(songSearchTimer);
      runSongSearchNow(els.songSearchInput.value.trim());
    }
  });

  els.songLinkApply.addEventListener("click", () => {
    resolveSongLink(els.songLinkInput.value);
  });
  els.songLinkInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      resolveSongLink(els.songLinkInput.value);
    }
  });
  els.songLinkInput.addEventListener("input", () => {
    if (!els.songLinkError.hidden) els.songLinkError.hidden = true;
  });

  // Direct full-30s window grab + click-anywhere-to-jump interaction on waveform bar
  let clipDrag = { active: false, pointerId: null, grabOffsetSec: 0 };

  function pointerClientXToSec(clientX) {
    const rect = els.clipWaveStage.getBoundingClientRect();
    if (!rect.width) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * Math.max(10, clipState.duration || 240);
  }

  els.clipWaveStage.addEventListener("pointerdown", (e) => {
    if (e.button && e.button !== 0) return;
    e.preventDefault();
    const dur = Math.max(10, clipState.duration || 240);
    const clipLen = clipState.clipLen || 30;
    const maxStart = Math.max(0, dur - clipLen);
    const pointerSec = pointerClientXToSec(e.clientX);
    const winRect = els.clipActiveWindow.getBoundingClientRect();

    const insideBox =
      (e.clientX >= winRect.left - 4 && e.clientX <= winRect.right + 4) ||
      (pointerSec >= clipState.start && pointerSec <= clipState.start + clipLen);

    if (insideBox) {
      // Grabbed anywhere inside the 30-second window -> hold exact offset with zero jump
      clipDrag = {
        active: true,
        pointerId: e.pointerId,
        grabOffsetSec: pointerSec - clipState.start,
        moved: false
      };
    } else {
      // Clicked outside the 30-second window -> immediately jump window & seek instantly!
      const jumpedStart = Math.max(0, Math.min(maxStart, Math.round(pointerSec - clipLen / 2)));
      clipState.start = jumpedStart;
      updateWholeClipUI("immediate");
      clipDrag = {
        active: true,
        pointerId: e.pointerId,
        grabOffsetSec: pointerSec - jumpedStart,
        moved: false
      };
    }

    els.clipWaveStage.classList.add("is-dragging");
    try {
      els.clipWaveStage.setPointerCapture(e.pointerId);
    } catch (_) { }
  });

  els.clipWaveStage.addEventListener("pointermove", (e) => {
    if (!clipDrag.active || e.pointerId !== clipDrag.pointerId) return;
    const dur = Math.max(10, clipState.duration || 240);
    const maxStart = Math.max(0, dur - (clipState.clipLen || 30));
    const pointerSec = pointerClientXToSec(e.clientX);
    const nextStart = Math.max(0, Math.min(maxStart, Math.round(pointerSec - clipDrag.grabOffsetSec)));
    if (nextStart !== clipState.start) {
      clipDrag.moved = true;
      clipState.start = nextStart;
      updateWholeClipUI("drag");
    }
  });

  const endClipDrag = (e) => {
    if (!clipDrag.active || (e.pointerId != null && e.pointerId !== clipDrag.pointerId)) return;
    const didMove = clipDrag.moved;
    clipDrag.active = false;
    clipDrag.pointerId = null;
    clipDrag.moved = false;
    els.clipWaveStage.classList.remove("is-dragging");
    try {
      els.clipWaveStage.releasePointerCapture(e.pointerId);
    } catch (_) { }
    if (didMove) {
      updateWholeClipUI("immediate");
    }
  };
  els.clipWaveStage.addEventListener("pointerup", endClipDrag);
  els.clipWaveStage.addEventListener("pointercancel", endClipDrag);

  els.clipWaveStage.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 5 : 1;
    const maxStart = Math.max(0, (clipState.duration || 240) - (clipState.clipLen || 30));
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      clipState.start = Math.max(0, clipState.start - step);
      updateWholeClipUI("immediate");
    } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      clipState.start = Math.min(maxStart, clipState.start + step);
      updateWholeClipUI("immediate");
    } else if (e.key === "Home") {
      e.preventDefault();
      clipState.start = 0;
      updateWholeClipUI("immediate");
    } else if (e.key === "End") {
      e.preventDefault();
      clipState.start = maxStart;
      updateWholeClipUI("immediate");
    }
  });

  els.clipNudgeBack.addEventListener("click", () => {
    clipState.start = Math.max(0, clipState.start - 5);
    updateWholeClipUI("immediate");
  });

  els.clipNudgeFwd.addEventListener("click", () => {
    const maxStart = Math.max(0, clipState.duration - clipState.clipLen);
    clipState.start = Math.min(maxStart, clipState.start + 5);
    updateWholeClipUI("immediate");
  });

  const applyJumpTime = () => {
    const parsed = parseClockTime(els.clipJumpInput.value);
    if (parsed != null) {
      clipState.start = parsed;
      updateWholeClipUI("immediate");
    } else {
      els.clipJumpInput.value = formatClockTime(clipState.start);
    }
  };
  els.clipJumpInput.addEventListener("change", applyJumpTime);
  els.clipJumpInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      applyJumpTime();
      els.clipJumpInput.blur();
    }
  });

  els.clipPreviewBtn.addEventListener("click", toggleWholeClipPreview);
  els.clipFallbackPreviewBtn.addEventListener("click", toggleFallbackAudioPreview);

  els.songRemoveBtn.addEventListener("click", () => {
    setSelectedSong(null);
    if (songPickerMode === "link") els.songLinkInput.focus();
    else els.songSearchInput.focus();
  });

  els.holdLightBtn.addEventListener("pointerdown", startHold);
  window.addEventListener("pointerup", cancelHold);
  window.addEventListener("pointercancel", cancelHold);
  els.holdLightBtn.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "mouse") cancelHold();
  });
  els.holdLightBtn.addEventListener("keydown", (e) => {
    if ((e.key === " " || e.key === "Enter") && !e.repeat) {
      startHold(e);
    }
  });
  els.holdLightBtn.addEventListener("keyup", (e) => {
    if (e.key === " " || e.key === "Enter") {
      cancelHold();
    }
  });

  // Reader
  els.readerClose.addEventListener("click", closeReader);
  els.readerBackdrop.addEventListener("click", (e) => {
    if (e.target === els.readerBackdrop) closeReader();
  });
  els.readerSongPlay.addEventListener("click", toggleReaderAudioPlay);
  els.readerSongTrack.addEventListener("click", (e) => {
    const rect = els.readerSongTrack.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    if (ytAudio.mode === "reader" && ytAudio.videoId) {
      const targetSec = ytAudio.start + ratio * Math.max(1, ytAudio.end - ytAudio.start);
      ytAudio.ended = false;
      ytAudio.seekGuardUntil = performance.now() + 900;
      sendYtCommand("seekTo", [targetSec, true]);
      sendYtCommand("playVideo");
      els.readerSongFill.style.width = `${(ratio * 100).toFixed(1)}%`;
      return;
    }
    if (!lanternAudio.src || !lanternAudio.duration) return;
    const { start, end } = getReaderClipBounds();
    try {
      lanternAudio.currentTime = start + ratio * (end - start);
    } catch (_) { }
  });
  els.readerWitnessBtn.addEventListener("click", handleWitnessClick);
  els.readerCopyLinkBtn.addEventListener("click", handleCopyLanternLink);
  els.readerKeepsakeBtn.addEventListener("click", handleKeepsakeDownload);
  els.readerReleaseBtn.addEventListener("click", handleReleaseExisting);

  // Whispers (Visitor comfort phrase chips & send)
  els.whisperChips.addEventListener("click", (e) => {
    const chip = e.target.closest(".whisper-chip");
    if (!chip) return;
    els.whisperTextInput.value = chip.dataset.phrase || chip.textContent;
    els.whisperTextInput.focus();
  });
  els.whisperSendBtn.addEventListener("click", handleSendWhisper);
  els.whisperTextInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSendWhisper();
    }
  });

  // Receiver-Only Sealed Envelope
  els.envelopeCloseBtn.addEventListener("click", () => closeSharedEnvelope(true));
  els.envelopeBackdrop.addEventListener("click", (e) => {
    if (e.target === els.envelopeBackdrop) closeSharedEnvelope(true);
  });
  els.envelopeOpenBtn.addEventListener("click", () => {
    if (state.sharedLantern) {
      openReader(state.sharedLantern);
    }
  });

  // Global Keyboard Shortcuts
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (els.envelopeBackdrop.classList.contains("is-open")) {
        closeSharedEnvelope(true);
      } else if (els.composerBackdrop.classList.contains("is-open")) {
        closeComposer();
      } else if (els.readerBackdrop.classList.contains("is-open")) {
        closeReader();
      } else if (state.searchOpen || state.searchQuery) {
        clearSearch();
        closeSearchPanel();
        els.searchInput.blur();
      } else if (state.breathActive) {
        setBreathMode(false);
      } else if (state.quietView) {
        setQuietView(false);
      }
      return;
    }

    const activeTag = document.activeElement ? document.activeElement.tagName : "";
    if (activeTag === "INPUT" || activeTag === "TEXTAREA") return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const key = e.key.toLowerCase();
    if (key === "/") {
      e.preventDefault();
      els.searchInput.focus();
    } else if (key === "l") {
      e.preventDefault();
      openComposer();
    } else if (key === "m") {
      e.preventDefault();
      toggleSound();
    } else if (key === "b") {
      e.preventDefault();
      setBreathMode(!state.breathActive);
    } else if (key === "h") {
      e.preventDefault();
      setQuietView(!state.quietView);
    }
  });

  // =========================================================================
  // Boot
  // =========================================================================

  if (window.location.search.includes("framed=ios")) {
    document.body.classList.add("is-ios-frame");
  }

  renderPigmentSwatches();
  selectRitual("keep");
  selectPigment("beeswax");
  const initialAtmo = harbor.getCurrentAtmosphere ? harbor.getCurrentAtmosphere() : ATMOSPHERES[0];
  document.documentElement.setAttribute("data-atmosphere", initialAtmo.id);
  els.tideNote.textContent = initialAtmo.tideNote;
  audio.setAtmosphere(initialAtmo.id);
  applyCompanions(state.showSeededCompany, false);
  armFirstGestureMusic();
  harbor.start();
  hydrateHarbor().then(() => {
    checkSharedLinkOnBoot();
    connectLiveStream();
  });
})();
