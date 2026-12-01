/* Tidepost — Living Shin-Hanga Harbor Canvas & Buoyancy Engine
 * Features an automatic coastal weather/time cycle (Blue Hour -> Soft Rain -> Still Mist -> First Light),
 * distant coastal city skyline with twinkling lights & water reflections, lighthouse sweep,
 * shimmering lantern reflections, perspective ripples, rain, fireflies, and search highlighting.
 */

window.Tidepost = window.Tidepost || {};

(function () {
  const { PIGMENTS, ATMOSPHERES } = window.Tidepost;

  function hexToRgb(hex) {
    const clean = hex.replace("#", "");
    const n = parseInt(clean, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(t) {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  }

  function lerpRgb(c1, c2, t) {
    return [
      Math.round(lerp(c1[0], c2[0], t)),
      Math.round(lerp(c1[1], c2[1], t)),
      Math.round(lerp(c1[2], c2[2], t))
    ];
  }

  function rgbStr(rgb, a = 1) {
    return a >= 0.999
      ? `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`
      : `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a.toFixed(3)})`;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function pigmentById(id) {
    return PIGMENTS.find((p) => p.id === id) || PIGMENTS[0];
  }

  function parseAtmo(atmo) {
    return {
      id: atmo.id,
      label: atmo.label,
      tideNote: atmo.tideNote,
      skyTop: hexToRgb(atmo.skyTop),
      skyMid: hexToRgb(atmo.skyMid),
      skyHorizon: hexToRgb(atmo.skyHorizon),
      skyGlow: hexToRgb(atmo.skyGlow),
      waterTop: hexToRgb(atmo.waterTop),
      waterMid: hexToRgb(atmo.waterMid),
      waterDeep: hexToRgb(atmo.waterDeep),
      hillFar: hexToRgb(atmo.hillFar),
      hillNear: hexToRgb(atmo.hillNear),
      moonColor: hexToRgb(atmo.moonColor),
      mistAlpha: atmo.mistAlpha,
      starAlpha: atmo.starAlpha,
      rainCount: atmo.rainCount,
      fireflyCount: atmo.fireflyCount,
      lighthouseAlpha: atmo.lighthouseAlpha,
      moonAlpha: atmo.moonAlpha,
      villageGlow: atmo.villageGlow
    };
  }

  class HarborEngine {
    constructor(canvas, callbacks = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d", { alpha: false });
      this.callbacks = callbacks;

      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.isMobile =
        window.innerWidth <= 768 ||
        (window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
      this.dpr = this.isMobile
        ? Math.min(window.devicePixelRatio || 1, 1.5)
        : Math.min(window.devicePixelRatio || 1, 2);

      this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      this.time = 0;
      this.lastFrame = performance.now();
      this.lastRenderTime = 0;
      this.rafId = null;
      this.backgroundMode = false;
      this.isPaused = false;
      this._distantNeedsSort = true;
      this._lastMoonKey = "";

      // Automatic continuous coastal atmosphere cycle:
      // Each phase holds smoothly then crossfades over ~12s into the next mood
      this.parsedAtmos = ATMOSPHERES.map(parseAtmo);
      this.cyclePhaseDuration = 36; // seconds per mood (24s hold + 12s crossfade)
      this.cycleClock = 0;
      this.activeAtmoIndex = 0;
      this.currentAtmo = this._blendAtmos(this.parsedAtmos[0], this.parsedAtmos[0], 0);

      // Entities
      this.stars = [];
      this.clouds = [];
      this.cityBuildings = [];
      this.promenadeLights = [];
      this.distantLanterns = [];
      this.raindrops = [];
      this.fireflies = [];
      this.ripples = [];
      this.witnessWaves = [];
      this.embers = [];
      this.lanterns = [];

      // Search highlight filter (Set of matching IDs or null)
      this.highlightIds = null;

      // Receiver-only spotlight for a shared ?lantern=<id> link (glows brighter than all others)
      this.sharedSpotlightId = null;

      // Interaction state
      this.hoveredLantern = null;
      this.draggedLantern = null;
      this.pointerDownPos = null;
      this.pointerMoved = false;
      this.lastTrailTime = 0;

      // Breathing mode sync
      this.breathActive = false;
      this.breathPhase = 0;

      this._buildSprites();
      this._initStaticScenery();
      this.resize();
      this._bindEvents();
    }

    _makeRadialSprite(size, stops) {
      const c = document.createElement("canvas");
      c.width = size;
      c.height = size;
      const gCtx = c.getContext("2d");
      const half = size * 0.5;
      const g = gCtx.createRadialGradient(half, half, 0, half, half, half);
      for (const [offset, color] of stops) {
        g.addColorStop(offset, color);
      }
      gCtx.fillStyle = g;
      gCtx.fillRect(0, 0, size, size);
      return c;
    }

    _buildSprites() {
      this.glowSprites = {};
      for (const p of PIGMENTS) {
        this.glowSprites[p.id] = this._makeRadialSprite(96, [
          [0, `rgba(${p.glow}, 1)`],
          [0.36, `rgba(${p.glow}, 0.42)`],
          [0.72, `rgba(${p.glow}, 0.1)`],
          [1, `rgba(${p.glow}, 0)`]
        ]);
      }

      this.coreSprite = this._makeRadialSprite(64, [
        [0, "rgba(255, 252, 236, 0.98)"],
        [0.42, "rgba(255, 234, 178, 0.52)"],
        [1, "rgba(255, 220, 140, 0)"]
      ]);

      this.warmLampSprite = this._makeRadialSprite(48, [
        [0, "rgba(255, 230, 158, 0.95)"],
        [0.42, "rgba(244, 188, 92, 0.34)"],
        [1, "rgba(244, 188, 92, 0)"]
      ]);

      this.cloudSprite = this._makeRadialSprite(96, [
        [0, "rgba(195, 206, 218, 0.85)"],
        [0.55, "rgba(175, 188, 204, 0.28)"],
        [1, "rgba(175, 188, 204, 0)"]
      ]);

      this.moonHaloSprite = this._makeRadialSprite(128, [
        [0, "rgba(245, 235, 212, 0.95)"],
        [0.38, "rgba(245, 235, 212, 0.28)"],
        [1, "rgba(245, 235, 212, 0)"]
      ]);
    }

    setBackgroundMode(active) {
      this.backgroundMode = Boolean(active);
    }

    _blendAtmos(a, b, t) {
      return {
        skyTop: lerpRgb(a.skyTop, b.skyTop, t),
        skyMid: lerpRgb(a.skyMid, b.skyMid, t),
        skyHorizon: lerpRgb(a.skyHorizon, b.skyHorizon, t),
        skyGlow: lerpRgb(a.skyGlow, b.skyGlow, t),
        waterTop: lerpRgb(a.waterTop, b.waterTop, t),
        waterMid: lerpRgb(a.waterMid, b.waterMid, t),
        waterDeep: lerpRgb(a.waterDeep, b.waterDeep, t),
        hillFar: lerpRgb(a.hillFar, b.hillFar, t),
        hillNear: lerpRgb(a.hillNear, b.hillNear, t),
        moonColor: lerpRgb(a.moonColor, b.moonColor, t),
        mistAlpha: lerp(a.mistAlpha, b.mistAlpha, t),
        starAlpha: lerp(a.starAlpha, b.starAlpha, t),
        rainCount: lerp(a.rainCount, b.rainCount, t),
        fireflyCount: lerp(a.fireflyCount, b.fireflyCount, t),
        lighthouseAlpha: lerp(a.lighthouseAlpha, b.lighthouseAlpha, t),
        moonAlpha: lerp(a.moonAlpha, b.moonAlpha, t),
        villageGlow: lerp(a.villageGlow, b.villageGlow, t)
      };
    }

    _initStaticScenery() {
      let seed = 4219;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };

      // Stars across upper twilight sky
      this.stars = Array.from({ length: 84 }, () => ({
        nx: rand(),
        ny: rand() * 0.41,
        r: 0.6 + rand() * 1.2,
        phase: rand() * Math.PI * 2,
        speed: 0.35 + rand() * 0.85,
        warm: rand() > 0.6
      }));

      // Layered drifting clouds
      this.clouds = Array.from({ length: 6 }, (_, i) => ({
        nx: rand(),
        ny: 0.09 + i * 0.052 + rand() * 0.028,
        w: 0.22 + rand() * 0.24,
        h: 0.024 + rand() * 0.026,
        speed: 0.0018 + rand() * 0.0022,
        alpha: 0.045 + rand() * 0.045
      }));

      // Distant coastal city skyline:
      // Main waterfront skyline along left-to-center bay + smaller coastal town along far right bay
      const skylineSpecs = [
        // Left harbor district (rising organically toward mid-left)
        { nx: 0.012, nw: 0.022, nh: 0.032, spire: false },
        { nx: 0.033, nw: 0.018, nh: 0.048, spire: false },
        { nx: 0.050, nw: 0.026, nh: 0.038, spire: false },
        { nx: 0.075, nw: 0.021, nh: 0.068, spire: true },
        { nx: 0.095, nw: 0.019, nh: 0.052, spire: false },
        { nx: 0.113, nw: 0.024, nh: 0.086, spire: true },
        { nx: 0.136, nw: 0.018, nh: 0.060, spire: false },
        { nx: 0.153, nw: 0.025, nh: 0.075, spire: false },
        { nx: 0.177, nw: 0.020, nh: 0.046, spire: false },
        { nx: 0.196, nw: 0.023, nh: 0.062, spire: false },
        { nx: 0.218, nw: 0.017, nh: 0.039, spire: false },
        { nx: 0.234, nw: 0.022, nh: 0.049, spire: false },
        { nx: 0.255, nw: 0.018, nh: 0.031, spire: false },
        { nx: 0.272, nw: 0.020, nh: 0.024, spire: false },
        { nx: 0.292, nw: 0.016, nh: 0.019, spire: false },
        // Distant right-bay coastal town past the lighthouse
        { nx: 0.822, nw: 0.018, nh: 0.024, spire: false },
        { nx: 0.840, nw: 0.021, nh: 0.035, spire: false },
        { nx: 0.860, nw: 0.019, nh: 0.044, spire: true },
        { nx: 0.879, nw: 0.023, nh: 0.031, spire: false },
        { nx: 0.902, nw: 0.020, nh: 0.048, spire: false },
        { nx: 0.922, nw: 0.024, nh: 0.036, spire: false },
        { nx: 0.946, nw: 0.020, nh: 0.028, spire: false },
        { nx: 0.966, nw: 0.022, nh: 0.022, spire: false }
      ];

      const windowPalettes = [
        "255, 224, 162", // warm apartment tungsten
        "248, 200, 126", // amber gold
        "255, 240, 208", // pale ivory lamp
        "238, 176, 118", // soft sunset ochre
        "198, 224, 240"  // occasional cool pale office window
      ];

      this.cityBuildings = skylineSpecs.map((b, idx) => {
        const cols = Math.max(2, Math.round(b.nw * 200));
        const rows = Math.max(3, Math.round(b.nh * 175));
        const windows = [];

        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            // Keep realistic lit occupancy (~38% lit) with varied warm tones
            if (rand() < 0.38) {
              const colorIdx = rand() < 0.08 ? 4 : Math.floor(rand() * 4);
              windows.push({
                fx: (c + 0.5) / cols,
                fy: (r + 0.45) / rows,
                color: windowPalettes[colorIdx],
                brightness: 0.52 + rand() * 0.48,
                twinklePhase: rand() * Math.PI * 2,
                twinkleSpeed: 0.35 + rand() * 0.75
              });
            }
          }
        }

        return {
          ...b,
          shadeOffset: (idx % 3) * 0.07,
          beaconPhase: rand() * Math.PI * 2,
          windows
        };
      });

      // Waterfront promenade streetlamps along both bay shorelines
      this.promenadeLights = [];
      for (let x = 0.02; x <= 0.31; x += 0.018) {
        this.promenadeLights.push({
          nx: x + (rand() - 0.5) * 0.004,
          color: rand() > 0.25 ? "248, 198, 116" : "255, 232, 184",
          phase: rand() * Math.PI * 2,
          strength: 0.65 + rand() * 0.35
        });
      }
      for (let x = 0.815; x <= 0.98; x += 0.021) {
        this.promenadeLights.push({
          nx: x + (rand() - 0.5) * 0.004,
          color: rand() > 0.25 ? "248, 198, 116" : "255, 232, 184",
          phase: rand() * Math.PI * 2,
          strength: 0.6 + rand() * 0.35
        });
      }

      // Raindrop pool
      this.raindrops = Array.from({ length: 120 }, () => ({
        x: Math.random(),
        y: Math.random(),
        len: 12 + Math.random() * 18,
        speed: 0.72 + Math.random() * 0.45,
        alpha: 0.14 + Math.random() * 0.2
      }));

      // Gentle coastal fireflies near pier edges
      this.fireflies = Array.from({ length: 12 }, (_, i) => ({
        nx: i % 2 === 0 ? 0.04 + Math.random() * 0.2 : 0.76 + Math.random() * 0.2,
        ny: 0.62 + Math.random() * 0.3,
        phase: Math.random() * Math.PI * 2,
        driftX: (Math.random() - 0.5) * 0.01,
        driftY: (Math.random() - 0.5) * 0.008
      }));

      // Infinite stream of ~110 tiny distant background lanterns drifting and fading toward the horizon
      const distantPigmentWeights = [0, 0, 0, 1, 1, 4, 4, 2, 3]; // Mostly warm beeswax/persimmon/seasalt
      this.distantLanterns = Array.from({ length: 112 }, (_, i) => {
        const pigment = PIGMENTS[distantPigmentWeights[i % distantPigmentWeights.length]];
        // Distribute across depth [0..1] evenly with slight organic jitter
        const dist = (i / 112 + rand() * (1 / 112)) % 1;
        return {
          dist,
          lane: (rand() - 0.5) * 2, // -1..1 lateral distribution across cove
          speed: 0.012 + rand() * 0.014,
          size: 0.78 + rand() * 0.44,
          phase: rand() * Math.PI * 2,
          flickerSpeed: 2.2 + rand() * 3.4,
          swayAmp: 0.004 + rand() * 0.008,
          pigment
        };
      });
    }

    resize() {
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.isMobile =
        this.width <= 768 ||
        (window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
      this.dpr = this.isMobile
        ? Math.min(window.devicePixelRatio || 1, 1.5)
        : Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    getHorizonY() {
      return this.height * 0.46;
    }

    setHighlightIds(idSetOrNull) {
      this.highlightIds = idSetOrNull;
    }

    setSharedSpotlightId(lanternId) {
      this.sharedSpotlightId = lanternId || null;
      if (!lanternId) return;
      const node = this.lanterns.find((l) => l.id === lanternId);
      if (node) {
        // Bring the receiver's shared lantern gracefully into foreground-center cove
        node.nx = 0.5;
        node.ny = 0.72;
        node.warmBoost = 1.25;
        // Gently part nearby lanterns so the receiver's shared lantern floats clearly on open water
        for (const other of this.lanterns) {
          if (other.id === lanternId) continue;
          const dx = other.nx - node.nx;
          const dy = other.ny - node.ny;
          if (Math.hypot(dx, dy) < 0.16) {
            const dir = dx >= 0 ? 1 : -1;
            other.nx = clamp(node.nx + dir * (0.19 + Math.abs(dx) * 0.4), 0.1, 0.9);
          }
        }
        this.spawnRipple(node.nx * this.width, node.ny * this.height, {
          color: node.pigment.reflection,
          maxRadius: 128,
          strength: 1.2
        });
      }
    }

    setCyclePhase(phaseIndex) {
      const idx = ((phaseIndex % this.parsedAtmos.length) + this.parsedAtmos.length) % this.parsedAtmos.length;
      this.cycleClock = idx * this.cyclePhaseDuration;
      this._updateAtmosphereCycle(0);
    }

    setBreathState(active, phase = 0) {
      this.breathActive = active;
      this.breathPhase = phase;
    }

    setLanterns(lanternDataList) {
      const existingMap = new Map(this.lanterns.map((l) => [l.id, l]));
      const nextList = [];

      lanternDataList.forEach((data, idx) => {
        const prev = existingMap.get(data.id);
        if (prev) {
          prev.data = data;
          prev.pigment = pigmentById(data.pigment);
          nextList.push(prev);
        } else {
          nextList.push(this._createLanternNode(data, idx, lanternDataList.length, false));
        }
      });

      this.lanterns = nextList;
    }

    launchLantern(data) {
      const node = this._createLanternNode(data, 0, 1, true);
      this.lanterns = this.lanterns.filter((l) => l.id !== data.id);
      this.lanterns.push(node);

      const px = node.nx * this.width;
      const py = node.ny * this.height;
      this.spawnRipple(px, py, { color: node.pigment.reflection, maxRadius: 96, strength: 1.1 });
      setTimeout(() => {
        this.spawnRipple(px, py - 4, { color: node.pigment.reflection, maxRadius: 68, strength: 0.7 });
      }, 280);

      return node;
    }

    beginReleaseLantern(lanternId) {
      const node = this.lanterns.find((l) => l.id === lanternId);
      if (!node) return;
      node.releasing = true;
      node.releaseProgress = 0;
      node.vx = (0.58 - node.nx) * 0.015;
      node.vy = -0.018;
      this.spawnRipple(node.nx * this.width, node.ny * this.height, {
        color: node.pigment.reflection,
        maxRadius: 85,
        strength: 0.9
      });
    }

    focusLantern(lanternId) {
      const node = this.lanterns.find((l) => l.id === lanternId);
      if (!node) return null;
      node.warmBoost = 1.1;
      if (node.nx < 0.16) node.vx += 0.02;
      if (node.nx > 0.84) node.vx -= 0.02;
      this.spawnRipple(node.nx * this.width, node.ny * this.height, {
        color: node.pigment.reflection,
        maxRadius: 112,
        strength: 1.15
      });
      return node;
    }

    sendWitnessLight(lanternId) {
      const node = this.lanterns.find((l) => l.id === lanternId);
      if (!node) return;
      this.witnessWaves.push({
        startX: this.width * 0.5,
        startY: this.height * 0.96,
        targetId: lanternId,
        progress: 0,
        color: node.pigment.reflection
      });
    }

    updateLanternWitnessCount(lanternId, witnessCount) {
      const node = this.lanterns.find((l) => l.id === lanternId);
      if (node && node.data && typeof witnessCount === "number") {
        node.data.witnessCount = witnessCount;
      }
    }

    _createLanternNode(data, index, total, justLaunched) {
      const pigment = pigmentById(data.pigment);
      const isLetGo = data.ritual === "letgo";
      let nx;
      let ny;

      if (justLaunched) {
        nx = 0.44 + Math.random() * 0.12;
        ny = 0.83;
      } else if (data.isCompanion) {
        const band = (index + 0.5) / Math.max(total, 1);
        nx = clamp(0.11 + band * 0.78 + (Math.random() - 0.5) * 0.08, 0.08, 0.92);
        ny = 0.54 + (index % 3) * 0.082 + Math.random() * 0.045;
      } else {
        const spread = (index + 0.5) / Math.max(total, 1);
        nx = clamp(0.18 + spread * 0.64 + (Math.random() - 0.5) * 0.1, 0.12, 0.88);
        ny = data.ritual === "keep"
          ? 0.64 + Math.random() * 0.15
          : 0.57 + Math.random() * 0.14;
      }

      const wanderAngle = Math.random() * Math.PI * 2;
      const wanderSpeed = 0.0032 + Math.random() * 0.0036;

      return {
        id: data.id,
        data,
        pigment,
        nx,
        ny,
        vx: Math.cos(wanderAngle) * wanderSpeed,
        vy: justLaunched ? -0.036 : Math.sin(wanderAngle) * wanderSpeed * 0.42,
        wanderAngle,
        wanderSpeed,
        wanderTurnRate: (Math.random() - 0.5) * 0.24,
        wanderTimer: 4 + Math.random() * 10,
        bobPhase: Math.random() * Math.PI * 2,
        flickerSeed: Math.random() * 100,
        scaleOffset: 0.94 + Math.random() * 0.14,
        enterProgress: justLaunched ? 0 : 1,
        warmBoost: justLaunched ? 1.0 : 0,
        releasing: isLetGo && justLaunched,
        releaseProgress: 0,
        opacity: justLaunched ? 0.15 : 1
      };
    }

    spawnRipple(x, y, opts = {}) {
      const horizonY = this.getHorizonY();
      if (y < horizonY + 4) return;
      const depth = clamp((y - horizonY) / (this.height - horizonY), 0.05, 1);
      this.ripples.push({
        x,
        y,
        radius: 3,
        maxRadius: (opts.maxRadius || 76) * (0.45 + depth * 0.7),
        alpha: (opts.strength || 0.75) * 0.55,
        color: opts.color || "196, 218, 232",
        depth,
        speed: (opts.speed || 46) * (0.55 + depth * 0.6)
      });

      if (opts.nudge) {
        const pushRange = 135;
        for (const l of this.lanterns) {
          if (l === this.draggedLantern) continue;
          const lx = l.nx * this.width;
          const ly = l.ny * this.height;
          const dx = lx - x;
          const dy = ly - y;
          const dist = Math.hypot(dx, dy);
          if (dist > 6 && dist < pushRange) {
            const force = (1 - dist / pushRange) * 0.012;
            l.vx += (dx / dist) * force;
            l.vy += (dy / dist) * force * 0.45;
          }
        }
      }
    }

    _spawnReleaseEmbers(x, y, pigment) {
      for (let i = 0; i < 20; i++) {
        this.embers.push({
          x: x + (Math.random() - 0.5) * 14,
          y: y + (Math.random() - 0.5) * 10,
          vx: (Math.random() - 0.5) * 18,
          vy: -(16 + Math.random() * 34),
          life: 1,
          decay: 0.28 + Math.random() * 0.32,
          r: 1.1 + Math.random() * 1.9,
          color: pigment.reflection
        });
      }
    }

    _hitTestLantern(clientX, clientY) {
      const sorted = [...this.lanterns].sort((a, b) => b.ny - a.ny);
      const horizonY = this.getHorizonY();
      for (const l of sorted) {
        if (l.opacity < 0.2) continue;
        const x = l.nx * this.width;
        const y = l.ny * this.height;
        const depth = clamp((y - horizonY) / (this.height - horizonY), 0.08, 1);
        const radius = Math.max(26, (14 + depth * 22) * l.scaleOffset);
        if (Math.hypot(clientX - x, clientY - (y - radius * 0.35)) <= radius) {
          return l;
        }
      }
      return null;
    }

    _bindEvents() {
      const getPos = (e) => {
        const rect = this.canvas.getBoundingClientRect();
        return {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top
        };
      };

      this.canvas.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        const pos = getPos(e);
        this.pointerDownPos = pos;
        this.pointerMoved = false;

        const hit = this._hitTestLantern(pos.x, pos.y);
        if (hit) {
          this.draggedLantern = hit;
          this.canvas.classList.add("is-dragging-lantern");
          this.canvas.setPointerCapture(e.pointerId);
        } else if (pos.y > this.getHorizonY() + 8) {
          this.spawnRipple(pos.x, pos.y, { maxRadius: 88, strength: 0.9, nudge: true });
          if (this.callbacks.onWaterTouch) {
            this.callbacks.onWaterTouch(clamp(pos.x / this.width, 0, 1));
          }
        }
      });

      this.canvas.addEventListener("pointermove", (e) => {
        const pos = getPos(e);
        const now = performance.now();

        if (this.draggedLantern) {
          const dist = this.pointerDownPos
            ? Math.hypot(pos.x - this.pointerDownPos.x, pos.y - this.pointerDownPos.y)
            : 0;
          if (dist > 6) this.pointerMoved = true;

          const horizonY = this.getHorizonY();
          const targetNx = clamp(pos.x / this.width, 0.05, 0.95);
          const targetNy = clamp(pos.y / this.height, (horizonY + 26) / this.height, 0.89);

          this.draggedLantern.vx = (targetNx - this.draggedLantern.nx) * 0.35;
          this.draggedLantern.vy = (targetNy - this.draggedLantern.ny) * 0.35;
          this.draggedLantern.nx = targetNx;
          this.draggedLantern.ny = targetNy;

          if (now - this.lastTrailTime > 110) {
            this.lastTrailTime = now;
            this.spawnRipple(pos.x, pos.y + 8, {
              color: this.draggedLantern.pigment.reflection,
              maxRadius: 46,
              strength: 0.55
            });
          }
          return;
        }

        if (e.buttons === 1 && pos.y > this.getHorizonY() + 8 && now - this.lastTrailTime > 95) {
          this.lastTrailTime = now;
          this.spawnRipple(pos.x, pos.y, { maxRadius: 56, strength: 0.5, nudge: true });
        }

        const hit = this._hitTestLantern(pos.x, pos.y);
        if (hit !== this.hoveredLantern) {
          this.hoveredLantern = hit;
          this.canvas.classList.toggle("is-hovering-lantern", Boolean(hit));
          if (this.callbacks.onLanternHover) {
            this.callbacks.onLanternHover(hit ? hit.data : null, e.clientX, e.clientY);
          }
        } else if (hit && this.callbacks.onLanternHover) {
          this.callbacks.onLanternHover(hit.data, e.clientX, e.clientY);
        }
      });

      const releasePointer = (e) => {
        if (this.draggedLantern) {
          const clicked = this.draggedLantern;
          this.draggedLantern = null;
          this.canvas.classList.remove("is-dragging-lantern");
          try {
            this.canvas.releasePointerCapture(e.pointerId);
          } catch (_) {
            // ignore
          }
          if (!this.pointerMoved && this.callbacks.onLanternClick) {
            this.callbacks.onLanternClick(clicked.data);
          }
        }
        this.pointerDownPos = null;
      };

      this.canvas.addEventListener("pointerup", releasePointer);
      this.canvas.addEventListener("pointercancel", releasePointer);
      this.canvas.addEventListener("pointerleave", () => {
        if (!this.draggedLantern && this.hoveredLantern) {
          this.hoveredLantern = null;
          this.canvas.classList.remove("is-hovering-lantern");
          if (this.callbacks.onLanternHover) {
            this.callbacks.onLanternHover(null, 0, 0);
          }
        }
      });

      window.addEventListener("resize", () => this.resize());
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
          this.isPaused = true;
          if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
          }
        } else {
          this.isPaused = false;
          this.lastFrame = performance.now();
          this.start();
        }
      });
    }

    start() {
      if (this.rafId || this.isPaused) return;
      this.lastFrame = performance.now();
      const loop = (now) => {
        if (this.isPaused) {
          this.rafId = null;
          return;
        }
        // Step down gently to ~24fps behind open modal sheets so mobile scrolling & audio stay silky
        const minFrameGap = this.backgroundMode ? 40 : 0;
        if (minFrameGap > 0 && now - this.lastRenderTime < minFrameGap) {
          this.rafId = requestAnimationFrame(loop);
          return;
        }
        const dt = Math.max(0, Math.min((now - this.lastFrame) / 1000, 0.05));
        this.lastFrame = now;
        this.lastRenderTime = now;
        this.update(dt);
        this.render();
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    }

    _updateAtmosphereCycle(dt) {
      const count = this.parsedAtmos.length;
      const totalCycle = count * this.cyclePhaseDuration;
      this.cycleClock = (((this.cycleClock + Math.max(0, dt)) % totalCycle) + totalCycle) % totalCycle;

      const phaseFloat = this.cycleClock / this.cyclePhaseDuration;
      const idxA = Math.floor(phaseFloat) % count;
      const idxB = (idxA + 1) % count;
      const within = phaseFloat - Math.floor(phaseFloat); // 0..1

      // Hold the current mood cleanly for 66% of the phase, then crossfade seamlessly over the final 34%
      const holdShare = 0.66;
      const blendT = within <= holdShare ? 0 : smoothstep((within - holdShare) / (1 - holdShare));

      this.currentAtmo = this._blendAtmos(this.parsedAtmos[idxA], this.parsedAtmos[idxB], blendT);

      // Determine dominant mood for CSS attribute, tide whisper & rain audio
      const dominantIdx = blendT > 0.52 ? idxB : idxA;
      if (dominantIdx !== this.activeAtmoIndex) {
        this.activeAtmoIndex = dominantIdx;
        if (this.callbacks.onAtmosphereChange) {
          this.callbacks.onAtmosphereChange(ATMOSPHERES[dominantIdx]);
        }
      }
    }

    update(dt) {
      const motionScale = this.reducedMotion ? 0.25 : 1;
      this.time += dt * motionScale;

      // 1. Automatic continuous coastal cycle
      this._updateAtmosphereCycle(dt);
      const c = this.currentAtmo;

      // 2. Clouds drift
      for (const cl of this.clouds) {
        cl.nx += cl.speed * dt * motionScale;
        if (cl.nx > 1.25) cl.nx = -0.25;
      }

      // 2b. Infinite stream of distant fading background lanterns
      const distantCount = this.isMobile ? 68 : this.distantLanterns.length;
      for (let i = 0; i < distantCount; i++) {
        const d = this.distantLanterns[i];
        d.dist += d.speed * dt * motionScale;
        if (d.dist >= 1) {
          d.dist -= 1;
          d.lane = (Math.random() - 0.5) * 2;
          d.phase = Math.random() * Math.PI * 2;
          this._distantNeedsSort = true;
        }
      }

      // 3. Rain updates + raindrop ripples
      const activeRain = Math.round(c.rainCount);
      if (activeRain > 1 && !this.reducedMotion) {
        const horizonY = this.getHorizonY();
        for (let i = 0; i < activeRain; i++) {
          const r = this.raindrops[i];
          r.x -= dt * 0.08 * r.speed;
          r.y += dt * 0.92 * r.speed;
          if (r.y > 0.96 || r.x < -0.05) {
            if (Math.random() < 0.24) {
              const rx = Math.random() * this.width;
              const ry = horizonY + 14 + Math.random() * (this.height - horizonY - 26);
              this.spawnRipple(rx, ry, { maxRadius: 24, strength: 0.34, speed: 32 });
            }
            r.x = Math.random() * 1.15;
            r.y = -0.05 - Math.random() * 0.2;
          }
        }
      }

      // 4. Fireflies drift
      const activeFlies = Math.round(c.fireflyCount);
      for (let i = 0; i < activeFlies; i++) {
        const f = this.fireflies[i];
        f.nx += (f.driftX + Math.sin(this.time * 0.7 + f.phase) * 0.004) * dt;
        f.ny += (f.driftY + Math.cos(this.time * 0.55 + f.phase) * 0.004) * dt;
        if (f.nx < 0.02 || f.nx > 0.98) f.driftX *= -1;
        if (f.ny < 0.56 || f.ny > 0.93) f.driftY *= -1;
      }

      // 5. Ripples expand & fade
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const rp = this.ripples[i];
        rp.radius += rp.speed * dt;
        if (rp.radius / rp.maxRadius >= 1) this.ripples.splice(i, 1);
      }

      // 6. Witness light waves
      for (let i = this.witnessWaves.length - 1; i >= 0; i--) {
        const w = this.witnessWaves[i];
        w.progress += dt * 0.72;
        const target = this.lanterns.find((l) => l.id === w.targetId);
        if (!target || w.progress >= 1) {
          if (target) {
            target.warmBoost = 1.25;
            this.spawnRipple(target.nx * this.width, target.ny * this.height, {
              color: target.pigment.reflection,
              maxRadius: 118,
              strength: 1.25,
              speed: 42
            });
          }
          this.witnessWaves.splice(i, 1);
        }
      }

      // 7. Rising embers
      for (let i = this.embers.length - 1; i >= 0; i--) {
        const em = this.embers[i];
        em.x += (em.vx + Math.sin(this.time * 2.4 + i) * 8) * dt;
        em.y += em.vy * dt;
        em.life -= em.decay * dt;
        if (em.life <= 0) this.embers.splice(i, 1);
      }

      // 8. Buoyant Lantern Physics
      const horizonNorm = (this.getHorizonY() + 18) / this.height;
      for (let i = this.lanterns.length - 1; i >= 0; i--) {
        const l = this.lanterns[i];
        if (l.enterProgress < 1) {
          l.enterProgress = Math.min(1, l.enterProgress + dt * 0.9);
          l.opacity = lerp(0.15, 1, l.enterProgress);
        }
        if (l.warmBoost > 0) {
          l.warmBoost = Math.max(0, l.warmBoost - dt * 0.36);
        }

        if (l === this.draggedLantern) continue;

        if (l.releasing) {
          l.releaseProgress += dt * 0.036;
          l.vx += (0.59 - l.nx) * 0.008 * dt;
          l.vy = lerp(l.vy, -0.0115, dt * 1.4);
          l.nx += l.vx * dt;
          l.ny += l.vy * dt;
          l.vx *= Math.pow(0.88, dt);

          const distToHorizon = (l.ny - horizonNorm) / 0.32;
          if (distToHorizon < 0.25) {
            l.opacity = Math.max(0, distToHorizon / 0.25);
          }

          if (l.ny <= horizonNorm + 0.018 || l.releaseProgress >= 1) {
            this._spawnReleaseEmbers(l.nx * this.width, l.ny * this.height, l.pigment);
            const finishedData = l.data;
            this.lanterns.splice(i, 1);
            if (this.callbacks.onLanternDissolved) {
              this.callbacks.onLanternDissolved(finishedData);
            }
          }
          continue;
        }

        const hoverSlow = l === this.hoveredLantern ? 0.25 : 1;
        const minY = horizonNorm + 0.04;
        const maxY = 0.85;

        // Organic zero-bias multi-directional wandering across the entire harbor
        l.wanderTimer -= dt * motionScale;
        if (l.wanderTimer <= 0) {
          l.wanderTurnRate = (Math.random() - 0.5) * 0.34;
          l.wanderAngle += (Math.random() - 0.5) * 1.45;
          l.wanderSpeed = 0.003 + Math.random() * 0.0038;
          l.wanderTimer = 5 + Math.random() * 11;
        }
        l.wanderAngle += l.wanderTurnRate * dt * motionScale;

        let tideX =
          Math.cos(l.wanderAngle) * l.wanderSpeed +
          Math.sin(this.time * 0.14 + l.bobPhase) * 0.002;
        let tideY =
          Math.sin(l.wanderAngle) * (l.wanderSpeed * 0.42) +
          Math.cos(this.time * 0.12 + l.bobPhase * 1.3) * 0.0012;

        // Soft shoreline repulsion so lanterns curve gently back into open water instead of hugging any edge
        if (l.nx < 0.13) tideX += (0.13 - l.nx) * 0.045;
        else if (l.nx > 0.87) tideX -= (l.nx - 0.87) * 0.045;
        if (l.ny < minY + 0.04) tideY += (minY + 0.04 - l.ny) * 0.035;
        else if (l.ny > maxY - 0.04) tideY -= (l.ny - (maxY - 0.04)) * 0.035;

        l.vx = lerp(l.vx, tideX, dt * 0.7);
        l.vy = lerp(l.vy, tideY, dt * 0.9);
        l.nx += l.vx * dt * hoverSlow * motionScale;
        l.ny += l.vy * dt * hoverSlow * motionScale;

        if (l.nx < 0.06) {
          l.nx = 0.06;
          l.vx = Math.abs(l.vx) + 0.0025;
          l.wanderAngle = Math.PI - l.wanderAngle + (Math.random() - 0.5) * 0.4;
        } else if (l.nx > 0.94) {
          l.nx = 0.94;
          l.vx = -Math.abs(l.vx) - 0.0025;
          l.wanderAngle = Math.PI - l.wanderAngle + (Math.random() - 0.5) * 0.4;
        }

        if (l.ny < minY) {
          l.ny = minY;
          l.vy = Math.abs(l.vy) + 0.0018;
          l.wanderAngle = -l.wanderAngle + (Math.random() - 0.5) * 0.4;
        } else if (l.ny > maxY) {
          l.ny = maxY;
          l.vy = -Math.abs(l.vy) - 0.0018;
          l.wanderAngle = -l.wanderAngle + (Math.random() - 0.5) * 0.4;
        }

        for (let j = i - 1; j >= 0; j--) {
          const other = this.lanterns[j];
          if (other.releasing) continue;
          const dx = l.nx - other.nx;
          const dy = (l.ny - other.ny) * 1.4;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.0001 && dist < 0.075) {
            const push = (0.075 - dist) * 0.065 * dt;
            l.nx += (dx / dist) * push;
            other.nx -= (dx / dist) * push;
            l.ny += (dy / dist) * push * 0.35;
            other.ny -= (dy / dist) * push * 0.35;
          }
        }
      }
    }

    render() {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      const horizonY = this.getHorizonY();
      const a = this.currentAtmo;

      // 1. Sky Gradient
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, rgbStr(a.skyTop));
      skyGrad.addColorStop(0.55, rgbStr(a.skyMid));
      skyGrad.addColorStop(0.87, rgbStr(a.skyHorizon));
      skyGrad.addColorStop(1, rgbStr(a.skyGlow));
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, horizonY + 2);

      // 2. Stars (fast fillRect for crisp 1-2px stars, skipping faint mobile stars)
      if (a.starAlpha > 0.02) {
        const minStarAlpha = this.isMobile ? 0.04 : 0.015;
        for (const s of this.stars) {
          const tw = 0.55 + 0.45 * Math.sin(this.time * s.speed + s.phase);
          const alpha = a.starAlpha * tw * (1 - s.ny / 0.48);
          if (alpha <= minStarAlpha) continue;
          ctx.fillStyle = s.warm
            ? `rgba(255, 240, 210, ${alpha.toFixed(2)})`
            : `rgba(215, 232, 248, ${alpha.toFixed(2)})`;
          const d = s.r * 1.75;
          ctx.fillRect(s.nx * w - d * 0.5, s.ny * h - d * 0.5, d, d);
        }
      }

      // 3. True Geometric Crescent Moon (cached offscreen canvas + pre-rendered halo sprite)
      const moonX = w < 640 ? w * 0.84 : w * 0.165;
      const moonY = horizonY * (w < 640 ? 0.65 : 0.34);
      if (a.moonAlpha > 0.03) {
        ctx.save();
        ctx.globalAlpha = a.moonAlpha * 0.3;
        ctx.drawImage(this.moonHaloSprite, moonX - 118, moonY - 118, 236, 236);

        const moonKey = `${a.moonColor[0]},${a.moonColor[1]},${a.moonColor[2]}`;
        if (!this._moonCanvas || this._lastMoonKey !== moonKey) {
          this._lastMoonKey = moonKey;
          if (!this._moonCanvas) {
            this._moonCanvas = document.createElement("canvas");
            this._moonCanvas.width = 64;
            this._moonCanvas.height = 64;
          }
          const mCtx = this._moonCanvas.getContext("2d");
          mCtx.clearRect(0, 0, 64, 64);
          mCtx.globalCompositeOperation = "source-over";
          mCtx.fillStyle = rgbStr(a.moonColor);
          mCtx.beginPath();
          mCtx.arc(32, 32, 13, 0, Math.PI * 2);
          mCtx.fill();
          mCtx.globalCompositeOperation = "destination-out";
          mCtx.beginPath();
          mCtx.arc(38, 28.5, 11.6, 0, Math.PI * 2);
          mCtx.fill();
          mCtx.globalCompositeOperation = "source-over";
        }

        ctx.globalAlpha = a.moonAlpha * 0.94;
        ctx.drawImage(this._moonCanvas, moonX - 32, moonY - 32);
        ctx.restore();
      }

      // 4. Soft Drifting Clouds (cached radial sprite — zero gradient churn)
      ctx.save();
      for (const cl of this.clouds) {
        const cx = cl.nx * w;
        const cy = cl.ny * h;
        const cw = cl.w * w;
        const ch = cl.h * h;
        ctx.globalAlpha = cl.alpha * 1.25;
        ctx.drawImage(this.cloudSprite, cx - cw * 0.5, cy - ch, cw, ch * 2);
      }
      ctx.restore();

      // 5. Distant Headlands, Glowing Coastal City Skyline & Lighthouse
      this._drawHeadlandsAndCity(ctx, w, h, horizonY, a);

      // 6. Water Plane
      const waterGrad = ctx.createLinearGradient(0, horizonY, 0, h);
      waterGrad.addColorStop(0, rgbStr(a.waterTop));
      waterGrad.addColorStop(0.45, rgbStr(a.waterMid));
      waterGrad.addColorStop(1, rgbStr(a.waterDeep));
      ctx.fillStyle = waterGrad;
      ctx.fillRect(0, horizonY, w, h - horizonY);

      // Horizon sheen on upper water
      const sheenGrad = ctx.createLinearGradient(0, horizonY, 0, horizonY + (h - horizonY) * 0.34);
      sheenGrad.addColorStop(0, rgbStr(a.skyGlow, 0.22));
      sheenGrad.addColorStop(1, rgbStr(a.skyGlow, 0));
      ctx.fillStyle = sheenGrad;
      ctx.fillRect(0, horizonY, w, (h - horizonY) * 0.34);

      // Organic moonlight shimmer glints on water (zero per-line gradients)
      if (a.moonAlpha > 0.08) {
        const glintCount = this.isMobile ? 16 : 24;
        ctx.save();
        ctx.lineCap = "round";
        for (let i = 0; i < glintCount; i++) {
          const f = i / glintCount;
          const ry = horizonY + 10 + Math.pow(f, 1.55) * (h - horizonY - 48);
          const sway = Math.sin(this.time * 0.72 + i * 1.15) * (5 + f * 16) + Math.cos(i * 2.7) * (3 + f * 9);
          const segW = (10 + f * 44) * (0.45 + 0.55 * Math.abs(Math.sin(this.time * 0.9 + i * 1.4)));
          const glintAlpha = a.moonAlpha * (0.095 - f * 0.072) * (0.55 + 0.45 * Math.sin(this.time * 1.3 + i * 2.1));
          if (glintAlpha <= 0.008) continue;

          ctx.strokeStyle = rgbStr(a.moonColor, glintAlpha);
          ctx.lineWidth = 1.2 + f * 1.1;
          ctx.beginPath();
          ctx.moveTo(moonX + sway - segW * 0.5, ry);
          ctx.lineTo(moonX + sway + segW * 0.5, ry);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Shimmering City Lights Water Reflections beneath distant skyline
      this._drawCityWaterReflections(ctx, w, h, horizonY, a);

      // Gentle horizontal water glints (single batched path!)
      ctx.save();
      ctx.strokeStyle = rgbStr(a.skyGlow, 0.085);
      ctx.lineWidth = 1;
      ctx.beginPath();
      const waveGlints = this.isMobile ? 10 : 16;
      for (let i = 0; i < waveGlints; i++) {
        const f = (i + 0.5) / waveGlints;
        const y = horizonY + 12 + Math.pow(f, 1.35) * (h - horizonY - 22);
        const offset = ((this.time * (4 + f * 8) + i * 97) % (w + 180)) - 90;
        const len = 36 + f * 74;
        ctx.moveTo(offset, y);
        ctx.lineTo(offset + len, y);
      }
      ctx.stroke();
      ctx.restore();

      // 7. Physical Ripples
      for (const rp of this.ripples) {
        const pct = rp.radius / rp.maxRadius;
        const fade = (1 - pct) * (1 - pct) * rp.alpha;
        if (fade <= 0.004) continue;
        const rx = rp.radius;
        const ry = rp.radius * (0.2 + rp.depth * 0.22);
        ctx.strokeStyle = `rgba(${rp.color}, ${fade.toFixed(3)})`;
        ctx.lineWidth = 1 + rp.depth * 0.6;
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 8. Witness Light Waves (cached warm glow sprite)
      if (this.witnessWaves.length > 0) {
        ctx.save();
        for (const wave of this.witnessWaves) {
          const target = this.lanterns.find((l) => l.id === wave.targetId);
          if (!target) continue;
          const tx = target.nx * w;
          const ty = target.ny * h;
          const eased = 1 - Math.pow(1 - wave.progress, 2.2);
          const cx = lerp(wave.startX, tx, eased);
          const cy = lerp(wave.startY, ty, eased);
          const r = 14 + (1 - wave.progress) * 28;
          const alpha = Math.sin(wave.progress * Math.PI) * 0.72;
          const sprite = this.glowSprites[target.pigment.id] || this.warmLampSprite;
          ctx.globalAlpha = alpha * 0.85;
          ctx.drawImage(sprite, cx - r * 2.1, cy - r * 0.75, r * 4.2, r * 1.5);
        }
        ctx.restore();
      }

      // 9. Low Coastal Mist Band along Horizon
      if (a.mistAlpha > 0.02) {
        const mistGrad = ctx.createLinearGradient(0, horizonY - 48, 0, horizonY + 64);
        mistGrad.addColorStop(0, rgbStr(a.skyGlow, 0));
        mistGrad.addColorStop(0.5, rgbStr(lerpRgb(a.skyHorizon, a.moonColor, 0.35), a.mistAlpha * 0.55));
        mistGrad.addColorStop(1, rgbStr(a.skyGlow, 0));
        ctx.fillStyle = mistGrad;
        ctx.fillRect(0, horizonY - 48, w, 112);
      }

      // 9b. Infinite stream of tiny distant lanterns fading away toward the horizon
      this._drawDistantLanterns(ctx, w, h, horizonY, a);

      // 10. Depth-Sorted Foreground Interactive Lanterns
      const sortedLanterns = [...this.lanterns].sort((aNode, bNode) => aNode.ny - bNode.ny);
      for (const lantern of sortedLanterns) {
        this._drawLantern(ctx, lantern, horizonY);
      }

      // 11. Rising Release Embers
      for (const em of this.embers) {
        ctx.fillStyle = `rgba(${em.color}, ${(em.life * 0.9).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(em.x, em.y, em.r * em.life, 0, Math.PI * 2);
        ctx.fill();
      }

      // 12. Soft Rain Streaks (single batched draw call!)
      const activeRain = Math.round(this.isMobile ? a.rainCount * 0.6 : a.rainCount);
      if (activeRain > 1) {
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineWidth = 1;
        ctx.strokeStyle = `rgba(210, 226, 238, ${(0.22 * Math.min(1, a.rainCount / 60)).toFixed(3)})`;
        ctx.beginPath();
        for (let i = 0; i < activeRain; i++) {
          const r = this.raindrops[i];
          const rx = r.x * w;
          const ry = r.y * h;
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - r.len * 0.16, ry + r.len);
        }
        ctx.stroke();
        ctx.restore();
      }

      // 13. Subtle Pier Pilings & Reeds Framing Foreground Corners
      this._drawPierFraming(ctx, w, h, a);

      // 14. Coastal Fireflies (cached warm sprite — zero gradients)
      const activeFlies = Math.round(this.isMobile ? a.fireflyCount * 0.7 : a.fireflyCount);
      if (activeFlies > 0) {
        ctx.save();
        for (let i = 0; i < activeFlies; i++) {
          const f = this.fireflies[i];
          const pulse = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(this.time * 1.45 + f.phase), 2);
          ctx.globalAlpha = pulse * 0.85;
          ctx.drawImage(this.warmLampSprite, f.nx * w - 11, f.ny * h - 11, 22, 22);
        }
        ctx.restore();
      }
    }

    _drawHeadlandsAndCity(ctx, w, h, horizonY, a) {
      // Soft warm urban nightglow dome rising behind left city skyline & right town
      if (a.villageGlow > 0.08) {
        const leftGlow = ctx.createRadialGradient(
          w * 0.145,
          horizonY - h * 0.01,
          8,
          w * 0.145,
          horizonY - h * 0.01,
          w * 0.24
        );
        leftGlow.addColorStop(0, `rgba(242, 178, 102, ${(a.villageGlow * 0.22).toFixed(3)})`);
        leftGlow.addColorStop(0.48, `rgba(218, 142, 92, ${(a.villageGlow * 0.08).toFixed(3)})`);
        leftGlow.addColorStop(1, "rgba(218, 142, 92, 0)");
        ctx.fillStyle = leftGlow;
        ctx.fillRect(0, horizonY - h * 0.25, w * 0.45, h * 0.26);

        const rightGlow = ctx.createRadialGradient(
          w * 0.9,
          horizonY - h * 0.01,
          6,
          w * 0.9,
          horizonY - h * 0.01,
          w * 0.14
        );
        rightGlow.addColorStop(0, `rgba(240, 176, 106, ${(a.villageGlow * 0.15).toFixed(3)})`);
        rightGlow.addColorStop(1, "rgba(240, 176, 106, 0)");
        ctx.fillStyle = rightGlow;
        ctx.fillRect(w * 0.72, horizonY - h * 0.18, w * 0.28, h * 0.19);
      }

      // Far coastal mountain ridge behind city
      ctx.fillStyle = rgbStr(a.hillFar);
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 1);
      ctx.lineTo(0, horizonY - h * 0.095);
      ctx.bezierCurveTo(w * 0.11, horizonY - h * 0.132, w * 0.24, horizonY - h * 0.052, w * 0.36, horizonY - h * 0.016);
      ctx.bezierCurveTo(w * 0.43, horizonY - h * 0.002, w * 0.48, horizonY, w * 0.53, horizonY + 1);
      ctx.lineTo(w * 0.67, horizonY + 1);
      ctx.bezierCurveTo(w * 0.75, horizonY - h * 0.044, w * 0.88, horizonY - h * 0.105, w, horizonY - h * 0.068);
      ctx.lineTo(w, horizonY + 1);
      ctx.closePath();
      ctx.fill();

      // Distant City Skyline Silhouettes + Lit Windows
      const baseCityColor = lerpRgb(a.hillNear, a.hillFar, 0.35);
      for (const b of this.cityBuildings) {
        const bx = b.nx * w;
        const bw = Math.max(7, b.nw * w);
        const bh = Math.max(12, b.nh * h);
        const by = horizonY - bh + 2;

        ctx.fillStyle = rgbStr(lerpRgb(baseCityColor, [7, 13, 20], b.shadeOffset));
        ctx.fillRect(bx, by, bw, bh);

        // Optional subtle rooftop antenna & gentle red harbor beacon on tallest towers
        if (b.spire) {
          const sx = bx + bw * 0.5;
          ctx.strokeStyle = rgbStr(a.hillNear, 0.85);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx, by);
          ctx.lineTo(sx, by - 9);
          ctx.stroke();

          if (a.villageGlow > 0.12) {
            const blink = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(this.time * 1.4 + b.beaconPhase), 3);
            ctx.fillStyle = `rgba(235, 112, 92, ${(a.villageGlow * blink * 0.85).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(sx, by - 9.5, 1.35, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Tiny glowing apartment & office windows
        if (a.villageGlow > 0.06) {
          const winW = Math.max(1.2, Math.min(2.4, bw * 0.14));
          const winH = Math.max(1.3, Math.min(2.6, bh * 0.045));
          for (const win of b.windows) {
            const flick = 0.78 + 0.22 * Math.sin(this.time * win.twinkleSpeed + win.twinklePhase);
            const alpha = a.villageGlow * win.brightness * flick * 0.92;
            const wx = bx + 2 + win.fx * Math.max(2, bw - 4) - winW * 0.5;
            const wy = by + 3 + win.fy * Math.max(4, bh - 7) - winH * 0.5;
            ctx.fillStyle = `rgba(${win.color}, ${alpha.toFixed(3)})`;
            ctx.fillRect(wx, wy, winW, winH);
          }
        }
      }

      // Near coastal headland lip along shoreline
      ctx.fillStyle = rgbStr(a.hillNear);
      ctx.beginPath();
      ctx.moveTo(w * 0.71, horizonY + 2);
      ctx.bezierCurveTo(w * 0.78, horizonY - h * 0.036, w * 0.85, horizonY - h * 0.025, w * 0.91, horizonY + 2);
      ctx.closePath();
      ctx.fill();

      // Waterfront Promenade Streetlamps ribbon (cached warm sprite — zero gradients)
      if (a.villageGlow > 0.06) {
        ctx.save();
        for (const lamp of this.promenadeLights) {
          const lx = lamp.nx * w;
          const ly = horizonY - 2.2;
          const flick = 0.82 + 0.18 * Math.sin(this.time * 1.1 + lamp.phase);
          const alpha = a.villageGlow * lamp.strength * flick;

          ctx.globalAlpha = alpha * 0.82;
          ctx.drawImage(this.warmLampSprite, lx - 6.5, ly - 6.5, 13, 13);

          ctx.globalAlpha = alpha * 0.95;
          ctx.fillStyle = "#fff5dc";
          ctx.fillRect(lx - 1, ly - 1, 2, 2);
        }
        ctx.restore();
      }

      // Headland Lighthouse on right promontory
      const lhX = w * 0.775;
      const lhBaseY = horizonY - h * 0.024;
      const lhH = Math.max(18, h * 0.034);
      const lhTopY = lhBaseY - lhH;

      const sweepPhase = this.breathActive
        ? this.breathPhase
        : 0.5 + 0.5 * Math.sin(this.time * 0.42);
      const beamAlpha = a.lighthouseAlpha * (0.45 + 0.55 * sweepPhase);

      if (beamAlpha > 0.02) {
        ctx.save();
        const beamLen = w * 0.34;
        const spread = h * 0.072;
        const gradLeft = ctx.createLinearGradient(lhX, lhTopY, lhX - beamLen, lhTopY - spread * 0.3);
        gradLeft.addColorStop(0, `rgba(255, 232, 178, ${(beamAlpha * 0.72).toFixed(3)})`);
        gradLeft.addColorStop(0.55, `rgba(245, 212, 146, ${(beamAlpha * 0.18).toFixed(3)})`);
        gradLeft.addColorStop(1, "rgba(245, 212, 146, 0)");

        ctx.fillStyle = gradLeft;
        ctx.beginPath();
        ctx.moveTo(lhX, lhTopY);
        ctx.lineTo(lhX - beamLen, lhTopY - spread);
        ctx.lineTo(lhX - beamLen, lhTopY + spread * 0.45);
        ctx.closePath();
        ctx.fill();

        const gradRight = ctx.createLinearGradient(lhX, lhTopY, lhX + beamLen * 0.45, lhTopY - spread * 0.2);
        gradRight.addColorStop(0, `rgba(255, 232, 178, ${(beamAlpha * 0.42).toFixed(3)})`);
        gradRight.addColorStop(1, "rgba(245, 212, 146, 0)");
        ctx.fillStyle = gradRight;
        ctx.beginPath();
        ctx.moveTo(lhX, lhTopY);
        ctx.lineTo(lhX + beamLen * 0.45, lhTopY - spread * 0.45);
        ctx.lineTo(lhX + beamLen * 0.45, lhTopY + spread * 0.22);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = rgbStr(a.hillNear);
      ctx.beginPath();
      ctx.moveTo(lhX - 3.6, lhBaseY + 3);
      ctx.lineTo(lhX - 2.1, lhTopY);
      ctx.lineTo(lhX + 2.1, lhTopY);
      ctx.lineTo(lhX + 3.6, lhBaseY + 3);
      ctx.closePath();
      ctx.fill();

      ctx.save();
      ctx.globalAlpha = 0.88 * (0.55 + 0.45 * sweepPhase);
      ctx.drawImage(this.warmLampSprite, lhX - 16, lhTopY - 16, 32, 32);
      ctx.restore();
    }

    _drawCityWaterReflections(ctx, w, h, horizonY, a) {
      if (a.villageGlow <= 0.05) return;
      ctx.save();
      ctx.lineCap = "round";

      // Soft feathered elliptical warm glows beneath left city skyline & right town (no hard edges)
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, horizonY, w, h - horizonY);
      ctx.clip();

      const drawShoreGlow = (cx, rx, ry, alpha) => {
        ctx.save();
        ctx.translate(cx, horizonY);
        ctx.scale(1, ry / rx);
        const g = ctx.createRadialGradient(0, 0, rx * 0.06, 0, 0, rx);
        g.addColorStop(0, `rgba(242, 186, 110, ${alpha.toFixed(3)})`);
        g.addColorStop(0.55, `rgba(232, 168, 96, ${(alpha * 0.42).toFixed(3)})`);
        g.addColorStop(1, "rgba(232, 168, 96, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      drawShoreGlow(w * 0.14, w * 0.24, h * 0.145, a.villageGlow * 0.2);
      drawShoreGlow(w * 0.91, w * 0.15, h * 0.105, a.villageGlow * 0.15);
      ctx.restore();

      // Vertical dancing shimmer reflections of promenade & skyline lights
      const stepStride = this.isMobile ? 2 : 1;
      for (let i = 0; i < this.promenadeLights.length; i += stepStride) {
        const lamp = this.promenadeLights[i];
        const lx = lamp.nx * w;
        const flick = 0.72 + 0.28 * Math.sin(this.time * 1.15 + lamp.phase);
        const isTallDistrict = lamp.nx > 0.06 && lamp.nx < 0.22;
        const depthSteps = this.isMobile
          ? (isTallDistrict ? 5 : 4)
          : (isTallDistrict ? 8 : 5);
        const maxLen = (isTallDistrict ? 62 : 34) * (h / 820);

        for (let s = 0; s < depthSteps; s++) {
          const sf = s / depthSteps;
          const ry = horizonY + 4 + Math.pow(sf, 1.2) * maxLen;
          const sway = Math.sin(this.time * 1.85 + s * 0.9 + lamp.phase) * (1.5 + sf * 4.2);
          const sw = (2.8 + sf * 5.2) * (0.7 + 0.3 * Math.sin(this.time * 2.4 + s + i));
          const segAlpha = a.villageGlow * lamp.strength * flick * (1 - sf) * (1 - sf) * 0.32;
          if (segAlpha <= 0.01) continue;

          ctx.strokeStyle = `rgba(${lamp.color}, ${segAlpha.toFixed(2)})`;
          ctx.lineWidth = 1.2 + sf * 0.6;
          ctx.beginPath();
          ctx.moveTo(lx + sway - sw * 0.5, ry);
          ctx.lineTo(lx + sway + sw * 0.5, ry);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawDistantLanterns(ctx, w, h, horizonY, a) {
      const waterH = h - horizonY;
      // Sort in place ONLY when a lantern wraps around (avoids cloning + sorting 60x/sec!)
      if (this._distantNeedsSort) {
        this.distantLanterns.sort((x, y) => y.dist - x.dist);
        this._distantNeedsSort = false;
      }
      const searchDim = this.highlightIds ? 0.42 : 1;
      const atmoVis = 0.55 + a.villageGlow * 0.45;
      const channelCenter = 0.53;
      const count = this.isMobile ? 68 : this.distantLanterns.length;

      ctx.save();
      ctx.lineCap = "round";

      for (let i = 0; i < count; i++) {
        const d = this.distantLanterns[i];
        const p = 1 - d.dist; // 1 = closer mid-far water, 0 = vanishing horizon
        const fadeIn = smoothstep(d.dist / 0.14);
        const fadeOut = Math.pow(1 - smoothstep((d.dist - 0.18) / 0.82), 1.35);
        const flicker = 0.84 + 0.16 * Math.sin(this.time * d.flickerSpeed + d.phase);
        const alpha = fadeIn * fadeOut * flicker * searchDim * atmoVis * 0.86;
        if (alpha <= 0.015) continue;

        const y = horizonY + 2 + Math.pow(p, 2.35) * waterH * 0.52;
        const spread = 0.14 + Math.pow(p, 0.78) * 0.4;
        const sway = Math.sin(this.time * 0.48 + d.phase) * d.swayAmp * (0.4 + p);
        const nx = channelCenter + d.lane * spread + sway;
        if (nx < -0.02 || nx > 1.02) continue;
        const x = nx * w;

        const scale = (0.14 + Math.pow(p, 1.35) * 0.52) * d.size;
        const bodyW = Math.max(1.5, 11.5 * scale);
        const bodyH = Math.max(1.8, 13.5 * scale);

        // Cached radial glow sprite (ZERO createRadialGradient allocations per frame!)
        const glowR = Math.max(3.5, 17 * scale);
        const sprite = this.glowSprites[d.pigment.id] || this.warmLampSprite;
        ctx.globalAlpha = alpha * 0.58;
        ctx.drawImage(sprite, x - glowR, y - bodyH * 0.4 - glowR, glowR * 2, glowR * 2);

        // Delicate water reflection beneath closer distant lanterns (ZERO linear gradients!)
        if (p > 0.26) {
          const reflH = (5 + p * 18) * d.size;
          ctx.globalAlpha = alpha * 0.26;
          ctx.strokeStyle = d.pigment.paper;
          ctx.lineWidth = Math.max(1, bodyW * 0.5);
          ctx.beginPath();
          ctx.moveTo(x, y + 1);
          ctx.lineTo(x + Math.sin(this.time * 1.6 + d.phase) * 1.3, y + 1 + reflH);
          ctx.stroke();
        }

        // Tiny luminous lantern silhouette
        if (bodyW < 2.6) {
          ctx.globalAlpha = alpha * 0.95;
          ctx.fillStyle = "#fff2d4";
          const sz = Math.max(1.8, bodyW * 0.92);
          ctx.fillRect(x - sz * 0.5, y - bodyH * 0.45 - sz * 0.5, sz, sz);
        } else {
          ctx.globalAlpha = alpha;
          ctx.fillStyle = d.pigment.paper;
          ctx.fillRect(x - bodyW * 0.5, y - bodyH, bodyW, bodyH);
          ctx.fillStyle = d.pigment.core;
          ctx.fillRect(x - bodyW * 0.26, y - bodyH * 0.72, bodyW * 0.52, bodyH * 0.48);
          ctx.fillStyle = "rgba(18, 28, 36, 0.72)";
          ctx.fillRect(x - bodyW * 0.62, y - 0.6, bodyW * 1.24, Math.max(1, 1.8 * scale));
        }
      }

      ctx.restore();
    }

    _drawLantern(ctx, l, horizonY) {
      const w = this.width;
      const h = this.height;
      const depth = clamp((l.ny * h - horizonY) / (h - horizonY), 0.06, 1);
      const scale = (0.42 + depth * 0.85) * l.scaleOffset;

      const bobY = Math.sin(this.time * 1.35 + l.bobPhase) * (1.8 * scale);
      const tilt = Math.sin(this.time * 0.95 + l.bobPhase * 1.4) * 0.045;
      const launchLift = (1 - l.enterProgress) * -28;

      const x = l.nx * w;
      const y = l.ny * h + bobY + launchLift;

      const flicker =
        0.92 +
        0.05 * Math.sin(this.time * 5.2 + l.flickerSeed) +
        0.03 * Math.sin(this.time * 11.4 + l.flickerSeed * 1.7);

      const isHovered = l === this.hoveredLantern;
      const isSearchMatch = this.highlightIds ? this.highlightIds.has(l.id) : false;
      const isDimmedBySearch = this.highlightIds ? !isSearchMatch : false;
      const isSharedSpotlight = Boolean(this.sharedSpotlightId && l.id === this.sharedSpotlightId);
      const witnessWarmth = Math.min(0.26, ((l.data && l.data.witnessCount) || 0) * 0.045);
      const spotlightPulse = isSharedSpotlight ? 0.5 + 0.5 * Math.sin(this.time * 1.9) : 0;

      const boost =
        1 +
        witnessWarmth +
        l.warmBoost * 0.55 +
        (isHovered ? 0.25 : 0) +
        (isSearchMatch ? 0.42 : 0) +
        (isSharedSpotlight ? 0.65 + spotlightPulse * 0.22 : 0);
      const alpha = l.opacity * (isDimmedBySearch && !isSharedSpotlight ? 0.36 : 1);

      const bodyW = 24 * scale;
      const bodyH = 29 * scale;
      const baseW = 28 * scale;
      const baseH = 4.2 * scale;
      const glowSprite = this.glowSprites[l.pigment.id] || this.warmLampSprite;

      ctx.save();
      ctx.globalAlpha = alpha;

      // 1. Soft Shimmering Vertical Water Reflection (sprite column + zero-gradient ripple bands!)
      const reflLen = (44 + depth * 82) * scale * boost;
      ctx.globalAlpha = alpha * 0.26 * flicker;
      ctx.drawImage(glowSprite, x - bodyW * 0.9, y + baseH * 0.2, bodyW * 1.8, reflLen * 1.05);

      const bands = this.isMobile
        ? Math.max(6, Math.round(8 * scale))
        : Math.max(8, Math.round(12 * scale));
      ctx.lineCap = "round";
      for (let b = 0; b < bands; b++) {
        const bf = b / bands;
        const ry = y + baseH * 0.9 + Math.pow(bf, 1.15) * reflLen;
        const waveShift = Math.sin(this.time * 2.0 + b * 0.9 + l.bobPhase) * (1.8 + bf * 5.2) * scale;
        const segW = bodyW * (0.86 - bf * 0.42) * (0.7 + 0.3 * Math.sin(this.time * 2.8 + b * 1.7));
        const segAlpha = (1 - bf) * (1 - bf) * 0.28 * flicker * Math.min(1.4, boost);
        if (segAlpha <= 0.01) continue;
        ctx.globalAlpha = alpha * segAlpha;
        ctx.strokeStyle = l.pigment.paper;
        ctx.lineWidth = Math.max(1.2, (2.3 - bf * 0.9) * scale);
        ctx.beginPath();
        ctx.moveTo(x + waveShift - segW * 0.5, ry);
        ctx.lineTo(x + waveShift + segW * 0.5, ry);
        ctx.stroke();
      }

      // 2. Soft Ambient Glow Aura (cached sprite — ZERO radial gradients!)
      const glowR =
        (38 +
          witnessWarmth * 30 +
          l.warmBoost * 24 +
          (isHovered ? 12 : 0) +
          (isSearchMatch ? 16 : 0) +
          (isSharedSpotlight ? 46 + spotlightPulse * 14 : 0)) *
        scale;
      const auraCoreAlpha = Math.min(0.86, (0.52 + (isSharedSpotlight ? 0.26 : 0)) * flicker * Math.min(1.55, boost));
      ctx.globalAlpha = alpha * auraCoreAlpha;
      ctx.drawImage(glowSprite, x - glowR, y - bodyH * 0.45 - glowR, glowR * 2, glowR * 2);
      ctx.globalAlpha = alpha;

      // Receiver-only gentle breathing light halo rings on water
      if (isSharedSpotlight) {
        const ringExpand = 1.15 + spotlightPulse * 0.45;
        ctx.strokeStyle = `rgba(255, 238, 192, ${(0.52 - spotlightPulse * 0.22).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(x, y + 1.8 * scale, baseW * ringExpand, baseH * (1.7 + spotlightPulse * 0.7), 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(${l.pigment.glow}, ${(0.28 - spotlightPulse * 0.12).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(x, y + 1.8 * scale, baseW * (ringExpand + 0.55), baseH * (2.5 + spotlightPulse * 1.0), 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 3. Faint Water Contact Meniscus Ring
      ctx.strokeStyle = `rgba(${l.pigment.reflection}, ${(0.18 * flicker).toFixed(2)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x, y + 1.5 * scale, baseW * 0.72, baseH * 0.9, 0, 0, Math.PI * 2);
      ctx.stroke();

      // 4. Tilted Lantern Craft
      ctx.translate(x, y);
      ctx.rotate(tilt);

      if (isHovered || isSearchMatch) {
        ctx.strokeStyle = isSearchMatch ? "rgba(255, 232, 168, 0.78)" : "rgba(255, 244, 214, 0.52)";
        ctx.lineWidth = isSearchMatch ? 1.5 : 1.2;
        ctx.beginPath();
        ctx.ellipse(0, 1.8 * scale, baseW * 1.04, baseH * 1.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Cedar raft tray
      ctx.fillStyle = "#162028";
      ctx.beginPath();
      ctx.moveTo(-baseW * 0.52, -baseH * 0.35);
      ctx.lineTo(baseW * 0.52, -baseH * 0.35);
      ctx.lineTo(baseW * 0.44, baseH * 0.85);
      ctx.lineTo(-baseW * 0.44, baseH * 0.85);
      ctx.closePath();
      ctx.fill();

      // Paper lantern body (crisp paper fill + cached inner candle core sprite — ZERO gradients!)
      const topW = bodyW * 0.88;
      const botW = bodyW;
      ctx.fillStyle = l.pigment.paper;
      ctx.beginPath();
      ctx.moveTo(-botW * 0.48, -baseH * 0.25);
      ctx.lineTo(-topW * 0.5, -bodyH);
      ctx.lineTo(topW * 0.5, -bodyH);
      ctx.lineTo(botW * 0.48, -baseH * 0.25);
      ctx.closePath();
      ctx.fill();

      // Inner warm candle core (cached sprite)
      const flameR = bodyW * 0.48 * flicker;
      ctx.drawImage(this.coreSprite, -flameR, -bodyH * 0.4 - flameR, flameR * 2, flameR * 2);

      // Fine vertical bamboo frame ribs
      ctx.strokeStyle = "rgba(26, 31, 36, 0.32)";
      ctx.lineWidth = Math.max(0.8, 1.05 * scale);
      ctx.beginPath();
      ctx.moveTo(-botW * 0.48, -baseH * 0.25);
      ctx.lineTo(-topW * 0.5, -bodyH);
      ctx.lineTo(topW * 0.5, -bodyH);
      ctx.lineTo(botW * 0.48, -baseH * 0.25);
      ctx.moveTo(-botW * 0.18, -baseH * 0.25);
      ctx.lineTo(-topW * 0.19, -bodyH);
      ctx.moveTo(botW * 0.18, -baseH * 0.25);
      ctx.lineTo(topW * 0.19, -bodyH);
      ctx.stroke();

      if (!l.data.isCompanion) {
        ctx.fillStyle = "rgba(255, 248, 224, 0.82)";
        ctx.beginPath();
        ctx.arc(0, -bodyH - 4.2 * scale, 1.6 * scale, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    _drawPierFraming(ctx, w, h, a) {
      const woodColor = rgbStr(lerpRgb(a.waterDeep, [9, 14, 20], 0.65));
      ctx.save();
      ctx.fillStyle = woodColor;

      const pW = clamp(w * 0.018, 12, 22);
      ctx.fillRect(w * 0.025, h - 78, pW, 82);
      ctx.fillRect(w * 0.025 + pW * 1.9, h - 46, pW * 0.75, 50);
      ctx.fillRect(w - w * 0.025 - pW, h - 72, pW, 76);

      ctx.strokeStyle = woodColor;
      ctx.lineWidth = 1.6;
      const sway = Math.sin(this.time * 0.8) * 5;
      const reeds = [
        [w * 0.014, 92, -6],
        [w * 0.022, 114, 4],
        [w * 0.058, 68, 7],
        [w * 0.962, 86, -5],
        [w * 0.981, 108, -9]
      ];
      for (const [rx, rh, lean] of reeds) {
        ctx.beginPath();
        ctx.moveTo(rx, h + 4);
        ctx.quadraticCurveTo(rx + lean + sway * 0.4, h - rh * 0.55, rx + lean * 1.6 + sway, h - rh);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  window.Tidepost.HarborEngine = HarborEngine;
})();
