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
  const PREFS_KEY = "tidepost.prefs.v1";
  const LOCAL_FALLBACK_KEY = "tidepost.harbor.v1";
  const RING_CIRCUMFERENCE = 2 * Math.PI * 22; // r=22 -> 138.23
  const MAX_WATER_LANTERNS = 38;
  const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
  const SP_ID_RE = /^[a-zA-Z0-9]{22}$/;
  const DZ_ID_RE = /^\d{1,15}$/;

  const isServerBacked =
    window.location.protocol === "http:" || window.location.protocol === "https:";

  const state = {
    publicLanterns: [],
    ownerTokens: {},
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
    activeReaderLantern: null
  };

  function loadLocalMeta() {
    try {
      const owners = JSON.parse(localStorage.getItem(OWNERS_KEY) || "{}");
      if (owners && typeof owners === "object") state.ownerTokens = owners;
    } catch (_) {}

    try {
      const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
      if (typeof prefs.showSeededCompany === "boolean") {
        state.showSeededCompany = prefs.showSeededCompany;
      }
    } catch (_) {}
  }

  function saveOwnerTokens() {
    try {
      localStorage.setItem(OWNERS_KEY, JSON.stringify(state.ownerTokens));
    } catch (_) {}
  }

  function savePrefs() {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({ showSeededCompany: state.showSeededCompany })
      );
    } catch (_) {}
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

    // Dedicated Music Search Bar (Composer)
    songSearchBox: document.getElementById("song-search-box"),
    songSearchInput: document.getElementById("song-search-input"),
    songSearchStatus: document.getElementById("song-search-status"),
    songResultsList: document.getElementById("song-results-list"),
    songSelectedWrap: document.getElementById("song-selected-wrap"),
    songSelectedProvider: document.getElementById("song-selected-provider"),
    songSelectedArt: document.getElementById("song-selected-art"),
    songSelectedTitle: document.getElementById("song-selected-title"),
    songSelectedArtist: document.getElementById("song-selected-artist"),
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
    readerSongFill: document.getElementById("reader-song-fill"),
    readerAudioStatus: document.getElementById("reader-audio-status"),
    readerYtListen: document.getElementById("reader-yt-listen"),
    readerSpListen: document.getElementById("reader-sp-listen"),

    readerEmbedWrap: document.getElementById("reader-embed-wrap"),
    readerSongProvider: document.getElementById("reader-song-provider"),
    readerSongTitle: document.getElementById("reader-song-title"),
    readerSongArtist: document.getElementById("reader-song-artist"),
    readerSongCredit: document.getElementById("reader-song-credit"),
    readerEmbedFrame: document.getElementById("reader-embed-frame"),

    readerWitnessBtn: document.getElementById("reader-witness-btn"),
    readerWitnessLabel: document.getElementById("reader-witness-label"),
    readerKeepsakeBtn: document.getElementById("reader-keepsake-btn"),
    readerReleaseBtn: document.getElementById("reader-release-btn")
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
    const visible = state.publicLanterns.filter((l) => {
      if (l.released) return false;
      if (!state.showSeededCompany && l.isSeed) return false;
      return true;
    });
    return visible.slice(0, MAX_WATER_LANTERNS).map(decorateForCanvas);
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
    audio.setDucked(isLanternAudioPlaying);
  }

  function stopAllReaderMusic() {
    try {
      lanternAudio.pause();
      lanternAudio.removeAttribute("src");
      lanternAudio.load();
    } catch (_) {}
    els.readerSongFill.style.width = "0%";
    els.readerEmbedFrame.innerHTML = "";
    els.readerEmbedFrame.className = "reader-embed-frame";
    setLanternAudioUI(false, "Tap play to listen");
  }

  lanternAudio.addEventListener("playing", () => {
    setLanternAudioUI(true, "Playing dedicated song");
  });
  lanternAudio.addEventListener("pause", () => {
    if (lanternAudio.src) {
      setLanternAudioUI(false, "Paused");
    }
  });
  lanternAudio.addEventListener("ended", () => {
    els.readerSongFill.style.width = "0%";
    setLanternAudioUI(false, "Tap play to replay");
  });
  lanternAudio.addEventListener("timeupdate", () => {
    if (lanternAudio.duration && Number.isFinite(lanternAudio.duration)) {
      const pct = Math.min(100, (lanternAudio.currentTime / lanternAudio.duration) * 100);
      els.readerSongFill.style.width = `${pct.toFixed(1)}%`;
    }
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
      openReader(data);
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

  function connectLiveStream() {
    if (!isServerBacked || typeof EventSource === "undefined") return;
    let source;
    try {
      source = new EventSource("/api/events");
    } catch (_) {
      return;
    }

    source.addEventListener("lantern:created", (e) => {
      try {
        const incoming = JSON.parse(e.data);
        if (!incoming || !incoming.id) return;
        if (state.publicLanterns.some((l) => l.id === incoming.id)) return;

        state.publicLanterns.unshift(incoming);
        harbor.launchLantern(decorateForCanvas(incoming));
        if (state.searchOpen) refreshSearchResults();
        if (!isOwnedByMe(incoming.id)) {
          const who = incoming.recipient ? ` (${incoming.recipient})` : "";
          showToast(`A new lantern was just set afloat${who}.`);
        }
      } catch (_) {}
    });

    source.addEventListener("lantern:witnessed", (e) => {
      try {
        const { id } = JSON.parse(e.data);
        if (id) harbor.sendWitnessLight(id);
      } catch (_) {}
    });

    source.addEventListener("lantern:released", (e) => {
      try {
        const { id } = JSON.parse(e.data);
        if (!id) return;
        state.publicLanterns = state.publicLanterns.filter((l) => l.id !== id);
        harbor.beginReleaseLantern(id);
        if (state.searchOpen) refreshSearchResults();
      } catch (_) {}
    });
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
      } catch (_) {}
    }, 180);
  }

  // =========================================================================
  // Dedicated Live Music Search Bar (Composer — Zero Link Pasting!)
  // =========================================================================

  let songSearchTimer = null;

  function setSelectedSong(song) {
    state.selectedSong = song;
    if (!song) {
      els.songSelectedWrap.hidden = true;
      els.songSearchBox.hidden = false;
      els.songSearchInput.value = "";
      els.songLyricInput.value = "";
      els.songSearchStatus.textContent = "";
      els.songResultsList.hidden = true;
      els.songResultsList.innerHTML = "";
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

    els.songSelectedWrap.hidden = false;
    els.songSearchBox.hidden = true;
    els.songResultsList.hidden = true;
    els.songResultsList.innerHTML = "";
  }

  function renderSongSearchResults(results, query) {
    els.songResultsList.innerHTML = "";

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

      btn.addEventListener("click", () => {
        setSelectedSong(track);
        els.songLyricInput.focus();
      });

      els.songResultsList.appendChild(btn);
    }

    if (results.length === 0 && query.length >= 2) {
      const empty = document.createElement("div");
      empty.className = "song-empty-msg";
      empty.textContent = `No songs found for "${query}". Try a different song title or artist name.`;
      els.songResultsList.appendChild(empty);
    }

    els.songResultsList.hidden = els.songResultsList.children.length === 0;
    if (!els.songResultsList.hidden) {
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

    if (!isServerBacked) {
      els.songSearchStatus.textContent = "";
      els.songResultsList.innerHTML = "";
      const msg = document.createElement("div");
      msg.className = "song-empty-msg";
      msg.textContent = "Open Tidepost at http://localhost:8742 to use live music search.";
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
      errDiv.textContent = "Could not reach the music server. Make sure Tidepost is open at http://localhost:8742.";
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

  function openComposer() {
    setBreathMode(false);
    closeSearchPanel();
    closeReader();
    dismissWhisper();

    els.composerSheet.classList.remove("is-launching");
    els.composerBackdrop.classList.add("is-open");
    els.composerBackdrop.setAttribute("aria-hidden", "false");
    els.composerError.textContent = "";
    resetIgnitionUI();
    setTimeout(() => els.messageInput.focus(), 80);
  }

  function closeComposer() {
    cancelHold();
    els.composerBackdrop.classList.remove("is-open");
    els.composerBackdrop.setAttribute("aria-hidden", "true");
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
    const song = state.selectedSong
      ? { ...state.selectedSong, lyric: lyricText }
      : null;
    const isPrivateDissolve = ritual === "letgo" && els.noTraceCheck.checked;

    let launchedLantern = {
      id: `lantern-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ritual,
      pigment,
      recipient,
      message,
      song,
      createdAt: new Date().toISOString(),
      released: false,
      noTrace: isPrivateDissolve
    };

    if (!isPrivateDissolve && isServerBacked) {
      try {
        const res = await fetch("/api/lanterns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ritual, pigment, recipient, message, song })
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
      els.charCount.textContent = "0 / 420";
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

    // 1. Deezer catalog track OR legacy direct previewUrl track -> synchronous auto-playing audio!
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

      els.readerAudioPlayer.hidden = false;
      els.readerSongCard.hidden = false;

      // Call play() synchronously inside user click gesture for reliable autoplay on PC & Mobile
      setLanternAudioUI(false, "Starting song...");
      lanternAudio.src = isDeezer ? `/api/songs/stream/deezer/${song.id}` : song.previewUrl;
      const playPromise = lanternAudio.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          setLanternAudioUI(false, "Tap play to listen");
        });
      }
      return;
    }

    // 2. Official YouTube / Spotify Embed (when YouTube/Spotify API keys are configured in .env)
    const isSpotify = song.provider === "spotify" && SP_ID_RE.test(song.id);
    const isYouTube = song.provider === "youtube" && YT_ID_RE.test(song.id);
    if (!isSpotify && !isYouTube) {
      els.readerSongCard.hidden = true;
      return;
    }

    els.readerSongProvider.textContent = isSpotify ? "Spotify" : "YouTube";
    els.readerSongProvider.setAttribute("data-provider", song.provider);
    els.readerSongTitle.textContent = song.title;
    els.readerSongArtist.textContent = song.artist || (isSpotify ? "Spotify" : "YouTube");
    els.readerSongCredit.href =
      song.trackUrl ||
      (isSpotify
        ? `https://open.spotify.com/track/${song.id}`
        : `https://www.youtube.com/watch?v=${song.id}`);
    els.readerSongCredit.textContent = isSpotify ? "Open on Spotify ↗" : "Open on YouTube ↗";

    const iframe = document.createElement("iframe");
    iframe.loading = "eager";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    if (isYouTube) {
      els.readerEmbedFrame.classList.add("is-youtube");
      iframe.src = `https://www.youtube.com/embed/${song.id}?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1`;
      iframe.title = `${song.title} on YouTube`;
      iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
      iframe.allowFullscreen = true;
    } else {
      els.readerEmbedFrame.classList.add("is-spotify");
      iframe.src = `https://open.spotify.com/embed/track/${song.id}?utm_source=generator&theme=0`;
      iframe.title = `${song.title} on Spotify`;
      iframe.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
    }
    els.readerEmbedFrame.appendChild(iframe);
    els.readerEmbedWrap.hidden = false;
    els.readerSongCard.hidden = false;
    audio.setDucked(true);
  }

  function openReader(lantern) {
    closeComposer();
    closeSearchPanel();
    dismissWhisper();

    state.activeReaderLantern = lantern;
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

    els.readerWitnessBtn.classList.remove("is-sent");
    els.readerWitnessLabel.textContent = "Send warm light";
    els.readerWitnessBtn.hidden = Boolean(lantern.released);
    els.readerReleaseBtn.hidden = Boolean(!mine || lantern.released);

    els.readerBackdrop.classList.add("is-open");
    els.readerBackdrop.setAttribute("aria-hidden", "false");
    setTimeout(() => els.readerClose.focus(), 60);
  }

  function closeReader() {
    stopAllReaderMusic();
    els.readerBackdrop.classList.remove("is-open");
    els.readerBackdrop.setAttribute("aria-hidden", "true");
  }

  function toggleReaderAudioPlay() {
    if (!lanternAudio.src) return;
    if (isLanternAudioPlaying) {
      lanternAudio.pause();
    } else {
      lanternAudio.play().catch(() => {
        showToast("Tap play again to listen.");
      });
    }
  }

  function handleWitnessClick() {
    const lantern = state.activeReaderLantern;
    if (!lantern) return;
    els.readerWitnessBtn.classList.add("is-sent");
    els.readerWitnessLabel.textContent = "Light sent";
    audio.playWitness();
    harbor.sendWitnessLight(lantern.id);

    if (isServerBacked && !lantern.noTrace) {
      fetch(`/api/lanterns/${encodeURIComponent(lantern.id)}/witness`, {
        method: "POST"
      }).catch(() => {});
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
      } catch (_) {}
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
    els.charCount.textContent = `${els.messageInput.value.length} / 420`;
    if (els.composerError.textContent) els.composerError.textContent = "";
  });

  // Dedicated Music Search Bar
  els.songSearchInput.addEventListener("input", handleSongSearchInput);
  els.songSearchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      clearTimeout(songSearchTimer);
      runSongSearchNow(els.songSearchInput.value.trim());
    }
  });
  els.songRemoveBtn.addEventListener("click", () => {
    setSelectedSong(null);
    els.songSearchInput.focus();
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
  els.readerWitnessBtn.addEventListener("click", handleWitnessClick);
  els.readerKeepsakeBtn.addEventListener("click", handleKeepsakeDownload);
  els.readerReleaseBtn.addEventListener("click", handleReleaseExisting);

  // Global Keyboard Shortcuts
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (els.composerBackdrop.classList.contains("is-open")) {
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
  document.documentElement.setAttribute("data-atmosphere", ATMOSPHERES[0].id);
  els.tideNote.textContent = ATMOSPHERES[0].tideNote;
  applyCompanions(state.showSeededCompany, false);
  armFirstGestureMusic();
  harbor.start();
  hydrateHarbor();
  connectLiveStream();
})();
