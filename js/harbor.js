/* Tidepost — Living Shin-Hanga Harbor Canvas & Buoyancy Engine
 * Features a realistic 24-hour coastal day-night cycle (sun & moon arcs, dawn, daylight,
 * golden hour, sunset, blue hour, starry midnight with Milky Way & shooting stars),
 * coastal village lights & water reflections, lighthouse sweep, shimmering lantern reflections,
 * perspective ripples, fireflies, and search highlighting — engineered for smooth high FPS.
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
      hour: typeof atmo.hour === "number" ? atmo.hour : 0,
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
      sunColor: hexToRgb(atmo.sunColor || "#fff4d2"),
      cloudTint: hexToRgb(atmo.cloudTint || "#9ea8be"),
      cloudAlpha: typeof atmo.cloudAlpha === "number" ? atmo.cloudAlpha : 0.3,
      mistAlpha: atmo.mistAlpha,
      starAlpha: atmo.starAlpha,
      milkyWayAlpha: typeof atmo.milkyWayAlpha === "number" ? atmo.milkyWayAlpha : 0,
      rainCount: atmo.rainCount,
      fireflyCount: atmo.fireflyCount,
      lighthouseAlpha: atmo.lighthouseAlpha,
      moonAlpha: atmo.moonAlpha,
      sunAlpha: typeof atmo.sunAlpha === "number" ? atmo.sunAlpha : 0,
      daylight: typeof atmo.daylight === "number" ? atmo.daylight : 0,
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

      // Realistic accelerated 24-hour coastal day-night cycle:
      // 216 seconds (3m 36s) per full 24h day (~9s per simulated hour), starting at Blue Hour (19.6)
      // so visitors arrive to glowing lanterns & emerging stars, then move through starry midnight,
      // dawn mist, sunrise, crisp coastal midday, golden hour, sunset, and back to dusk.
      this.parsedAtmos = ATMOSPHERES.map(parseAtmo).sort((a, b) => a.hour - b.hour);
      this.dayCycleDuration = 216;
      this.cycleHour = 19.6;
      this.activeAtmoIndex = -1;
      this.currentAtmo = this._sampleDayCycle(this.cycleHour);
      this.activeAtmoIndex = this._findDominantAtmoIndex(this.cycleHour);

      // Entities
      this.twinkleStars = [];
      this.starReflections = [];
      this.shootingStar = null;
      this.nextShootingStarIn = 10 + Math.random() * 10;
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
      this.lanternPool = [];
      this.cycleCursor = 0;
      this.cycleCooldown = 3.5;
      this.pinnedLanternId = null;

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

      // Split offscreen caches for silky 60fps:
      // _skyCanvas (1x res, re-baked ~1x/sec), _starfieldCanvas & _milkyWayCanvas (built once per resize),
      // _landscapeCanvas (hills/village/ocean, re-baked ~1x/sec so sun/moon/stars sit naturally behind hills!)
      this._skyCanvas = null;
      this._skyKey = "";
      this._landscapeCanvas = null;
      this._landscapeKey = "";
      this._starfieldCanvas = null;
      this._milkyWayCanvas = null;
      this._starfieldKey = "";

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

    _makeLanternSprite(p) {
      // Pre-rendered realistic 3D-shaded mulberry-paper lantern on a dark cedar raft
      // Anchored at (cx = 40, baseY = 82) with base body size 24x29 scaled 2.2x for Retina sharpness
      const s = 2.2;
      const c = document.createElement("canvas");
      c.width = 80;
      c.height = 96;
      const g = c.getContext("2d");
      const cx = 40;
      const by = 82;
      const bodyW = 24 * s;
      const bodyH = 29 * s;
      const topW = bodyW * 0.88;
      const botW = bodyW;
      const baseW = 28 * s;
      const baseH = 4.2 * s;

      // 1. Cedar wooden raft tray with subtle bevel highlight
      g.fillStyle = "#111920";
      g.beginPath();
      g.moveTo(cx - baseW * 0.52, by - baseH * 0.35);
      g.lineTo(cx + baseW * 0.52, by - baseH * 0.35);
      g.lineTo(cx + baseW * 0.44, by + baseH * 0.88);
      g.lineTo(cx - baseW * 0.44, by + baseH * 0.88);
      g.closePath();
      g.fill();

      // Warm candle spill catching top lip of cedar tray
      const rimGrad = g.createLinearGradient(cx - baseW * 0.48, 0, cx + baseW * 0.48, 0);
      rimGrad.addColorStop(0, "rgba(255, 224, 165, 0.04)");
      rimGrad.addColorStop(0.5, `rgba(${p.glow}, 0.46)`);
      rimGrad.addColorStop(1, "rgba(255, 224, 165, 0.04)");
      g.fillStyle = rimGrad;
      g.fillRect(cx - baseW * 0.48, by - baseH * 0.35, baseW * 0.96, 2.2);

      // 2. Translucent mulberry paper body with realistic internal candle luminance gradient
      g.save();
      g.beginPath();
      g.moveTo(cx - botW * 0.48, by - baseH * 0.25);
      g.lineTo(cx - topW * 0.5, by - bodyH);
      g.lineTo(cx + topW * 0.5, by - bodyH);
      g.lineTo(cx + botW * 0.48, by - baseH * 0.25);
      g.closePath();
      g.clip();

      const bodyGrad = g.createRadialGradient(
        cx,
        by - bodyH * 0.38,
        2,
        cx,
        by - bodyH * 0.48,
        bodyH * 0.84
      );
      bodyGrad.addColorStop(0, p.core);
      bodyGrad.addColorStop(0.42, p.paper);
      bodyGrad.addColorStop(0.84, p.paperEdge);
      bodyGrad.addColorStop(1, "rgba(42, 34, 30, 0.65)");
      g.fillStyle = bodyGrad;
      g.fillRect(cx - botW * 0.55, by - bodyH - 2, botW * 1.1, bodyH + 4);

      // Subtle 3D cylindrical side-panel shading (darkens left & right outer edges softly)
      const sideGrad = g.createLinearGradient(cx - botW * 0.5, 0, cx + botW * 0.5, 0);
      sideGrad.addColorStop(0, "rgba(18, 22, 28, 0.34)");
      sideGrad.addColorStop(0.2, "rgba(18, 22, 28, 0.06)");
      sideGrad.addColorStop(0.5, "rgba(255, 250, 232, 0.08)");
      sideGrad.addColorStop(0.8, "rgba(18, 22, 28, 0.06)");
      sideGrad.addColorStop(1, "rgba(18, 22, 28, 0.34)");
      g.fillStyle = sideGrad;
      g.fillRect(cx - botW * 0.55, by - bodyH - 2, botW * 1.1, bodyH + 4);

      // Subtle darker top paper hem & faint horizontal rice-paper creases
      const topShade = g.createLinearGradient(0, by - bodyH, 0, by - bodyH * 0.72);
      topShade.addColorStop(0, "rgba(24, 26, 30, 0.28)");
      topShade.addColorStop(1, "rgba(24, 26, 30, 0)");
      g.fillStyle = topShade;
      g.fillRect(cx - botW * 0.55, by - bodyH, botW * 1.1, bodyH * 0.3);

      // Subtle inner horizontal mulberry fiber lines
      g.strokeStyle = "rgba(255, 250, 238, 0.1)";
      g.lineWidth = 1;
      for (let f = 0.26; f <= 0.76; f += 0.25) {
        g.beginPath();
        g.moveTo(cx - botW * 0.48, by - bodyH * f);
        g.lineTo(cx + botW * 0.48, by - bodyH * f);
        g.stroke();
      }
      g.restore();

      // 3. Delicate dark bamboo corner & side frame ribs
      g.strokeStyle = "rgba(22, 26, 32, 0.42)";
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(cx - botW * 0.48, by - baseH * 0.25);
      g.lineTo(cx - topW * 0.5, by - bodyH);
      g.lineTo(cx + topW * 0.5, by - bodyH);
      g.lineTo(cx + botW * 0.48, by - baseH * 0.25);
      g.moveTo(cx - botW * 0.2, by - baseH * 0.25);
      g.lineTo(cx - topW * 0.21, by - bodyH);
      g.moveTo(cx + botW * 0.2, by - baseH * 0.25);
      g.lineTo(cx + topW * 0.21, by - bodyH);
      g.stroke();

      return c;
    }

    _buildSprites() {
      this.glowSprites = {};
      this.lanternSprites = {};
      for (const p of PIGMENTS) {
        this.glowSprites[p.id] = this._makeRadialSprite(96, [
          [0, `rgba(${p.glow}, 1)`],
          [0.36, `rgba(${p.glow}, 0.42)`],
          [0.72, `rgba(${p.glow}, 0.1)`],
          [1, `rgba(${p.glow}, 0)`]
        ]);
        this.lanternSprites[p.id] = this._makeLanternSprite(p);
      }

      this.coreSprite = this._makeRadialSprite(64, [
        [0, "rgba(255, 252, 236, 0.96)"],
        [0.42, "rgba(255, 234, 178, 0.48)"],
        [1, "rgba(255, 220, 140, 0)"]
      ]);

      this.warmLampSprite = this._makeRadialSprite(48, [
        [0, "rgba(255, 226, 152, 0.92)"],
        [0.4, "rgba(244, 184, 92, 0.30)"],
        [1, "rgba(244, 184, 92, 0)"]
      ]);

      this.cloudDaySprite = this._makeRadialSprite(96, [
        [0, "rgba(255, 255, 255, 0.78)"],
        [0.46, "rgba(232, 242, 250, 0.36)"],
        [1, "rgba(220, 234, 246, 0)"]
      ]);

      this.cloudWarmSprite = this._makeRadialSprite(96, [
        [0, "rgba(252, 186, 150, 0.78)"],
        [0.48, "rgba(218, 134, 146, 0.34)"],
        [1, "rgba(176, 118, 148, 0)"]
      ]);

      this.cloudNightSprite = this._makeRadialSprite(96, [
        [0, "rgba(86, 110, 146, 0.56)"],
        [0.5, "rgba(48, 66, 98, 0.24)"],
        [1, "rgba(28, 42, 68, 0)"]
      ]);

      this.portLampSprite = this._makeRadialSprite(32, [
        [0, "rgba(255, 112, 96, 0.95)"],
        [0.45, "rgba(236, 74, 62, 0.34)"],
        [1, "rgba(236, 74, 62, 0)"]
      ]);

      this.starboardLampSprite = this._makeRadialSprite(32, [
        [0, "rgba(128, 244, 196, 0.95)"],
        [0.45, "rgba(62, 206, 152, 0.34)"],
        [1, "rgba(62, 206, 152, 0)"]
      ]);

      this.moonHaloSprite = this._makeRadialSprite(128, [
        [0, "rgba(255, 242, 212, 0.94)"],
        [0.36, "rgba(232, 214, 198, 0.26)"],
        [1, "rgba(220, 198, 188, 0)"]
      ]);

      this.sunCoreSprite = this._makeRadialSprite(96, [
        [0, "rgba(255, 254, 246, 1)"],
        [0.24, "rgba(255, 250, 232, 0.98)"],
        [0.34, "rgba(255, 232, 178, 0.52)"],
        [0.62, "rgba(255, 212, 142, 0.14)"],
        [1, "rgba(255, 200, 128, 0)"]
      ]);

      this.sunDayBloomSprite = this._makeRadialSprite(160, [
        [0, "rgba(255, 252, 236, 0.72)"],
        [0.3, "rgba(255, 242, 204, 0.26)"],
        [0.65, "rgba(246, 234, 210, 0.08)"],
        [1, "rgba(240, 230, 214, 0)"]
      ]);

      this.sunWarmBloomSprite = this._makeRadialSprite(160, [
        [0, "rgba(255, 218, 146, 0.84)"],
        [0.28, "rgba(252, 158, 102, 0.38)"],
        [0.62, "rgba(224, 118, 104, 0.12)"],
        [1, "rgba(210, 108, 106, 0)"]
      ]);

      this.starCoolSprite = this._makeRadialSprite(32, [
        [0, "rgba(244, 250, 255, 1)"],
        [0.25, "rgba(204, 228, 255, 0.52)"],
        [0.6, "rgba(180, 212, 250, 0.12)"],
        [1, "rgba(180, 212, 250, 0)"]
      ]);

      this.starWarmSprite = this._makeRadialSprite(32, [
        [0, "rgba(255, 252, 242, 1)"],
        [0.25, "rgba(255, 232, 192, 0.52)"],
        [0.6, "rgba(255, 210, 152, 0.12)"],
        [1, "rgba(255, 210, 152, 0)"]
      ]);

      // Pre-baked ocean specular sheen sprites for realistic sun & moon water paths (0 per-frame gradients)
      this.sunDayWaterSprite = this._makeRadialSprite(128, [
        [0, "rgba(255, 253, 242, 0.85)"],
        [0.2, "rgba(255, 244, 212, 0.40)"],
        [0.45, "rgba(224, 238, 250, 0.14)"],
        [0.72, "rgba(206, 228, 246, 0.035)"],
        [1, "rgba(200, 224, 244, 0)"]
      ]);

      this.sunWarmWaterSprite = this._makeRadialSprite(128, [
        [0, "rgba(255, 236, 182, 0.88)"],
        [0.2, "rgba(255, 180, 112, 0.42)"],
        [0.45, "rgba(232, 130, 96, 0.14)"],
        [0.72, "rgba(210, 114, 98, 0.035)"],
        [1, "rgba(204, 106, 96, 0)"]
      ]);

      this.moonWaterSprite = this._makeRadialSprite(128, [
        [0, "rgba(255, 248, 228, 0.82)"],
        [0.22, "rgba(216, 228, 244, 0.34)"],
        [0.48, "rgba(162, 188, 224, 0.11)"],
        [0.74, "rgba(130, 162, 206, 0.028)"],
        [1, "rgba(120, 154, 202, 0)"]
      ]);

      // Vertical linear-fade mist sprite (eliminates per-frame createLinearGradient in render())
      const mistC = document.createElement("canvas");
      mistC.width = 4;
      mistC.height = 128;
      const mCtx = mistC.getContext("2d");
      const mg = mCtx.createLinearGradient(0, 0, 0, 128);
      mg.addColorStop(0, "rgba(224, 232, 240, 0)");
      mg.addColorStop(0.5, "rgba(224, 232, 240, 0.55)");
      mg.addColorStop(1, "rgba(224, 232, 240, 0)");
      mCtx.fillStyle = mg;
      mCtx.fillRect(0, 0, 4, 128);
      this.mistBandSprite = mistC;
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
        sunColor: lerpRgb(a.sunColor, b.sunColor, t),
        cloudTint: lerpRgb(a.cloudTint, b.cloudTint, t),
        cloudAlpha: lerp(a.cloudAlpha, b.cloudAlpha, t),
        mistAlpha: lerp(a.mistAlpha, b.mistAlpha, t),
        starAlpha: lerp(a.starAlpha, b.starAlpha, t),
        milkyWayAlpha: lerp(a.milkyWayAlpha, b.milkyWayAlpha, t),
        rainCount: lerp(a.rainCount, b.rainCount, t),
        fireflyCount: lerp(a.fireflyCount, b.fireflyCount, t),
        lighthouseAlpha: lerp(a.lighthouseAlpha, b.lighthouseAlpha, t),
        moonAlpha: lerp(a.moonAlpha, b.moonAlpha, t),
        sunAlpha: lerp(a.sunAlpha, b.sunAlpha, t),
        daylight: lerp(a.daylight, b.daylight, t),
        villageGlow: lerp(a.villageGlow, b.villageGlow, t)
      };
    }

    _sampleDayCycle(hour) {
      const h = ((hour % 24) + 24) % 24;
      const list = this.parsedAtmos;
      const n = list.length;
      if (n === 1) return this._blendAtmos(list[0], list[0], 0);

      let idxA = n - 1;
      for (let i = 0; i < n; i++) {
        if (list[i].hour <= h) idxA = i;
        else break;
      }
      const idxB = (idxA + 1) % n;
      const a = list[idxA];
      const b = list[idxB];
      const hA = a.hour;
      const hB = idxB === 0 ? b.hour + 24 : b.hour;
      const hCur = h < hA ? h + 24 : h;
      const span = Math.max(0.001, hB - hA);
      const t = smoothstep((hCur - hA) / span);
      return this._blendAtmos(a, b, t);
    }

    _findDominantAtmoIndex(hour) {
      const h = ((hour % 24) + 24) % 24;
      const list = this.parsedAtmos;
      let bestIdx = 0;
      let bestDist = 99;
      for (let i = 0; i < list.length; i++) {
        let d = Math.abs(h - list[i].hour);
        if (d > 12) d = 24 - d;
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      return bestIdx;
    }

    getCurrentAtmosphere() {
      const parsed = this.parsedAtmos[this.activeAtmoIndex] || this.parsedAtmos[0];
      return ATMOSPHERES.find((item) => item.id === parsed.id) || ATMOSPHERES[0];
    }

    _getSunArc(w, horizonY) {
      // Genuine East-to-West solar arc: sunrise ~5:40, solar noon ~12:15, sunset ~18:50
      const progress = (this.cycleHour - 5.65) / 13.2;
      const inRange = progress > -0.06 && progress < 1.06;
      const elevation = inRange ? Math.sin(clamp(progress, 0, 1) * Math.PI) : -1;
      const x = w * lerp(0.15, 0.85, clamp(progress, -0.04, 1.04));
      const y = horizonY + 12 - Math.max(-0.18, elevation) * (horizonY * 0.82);
      // Warmth factor is highest near horizon (sunrise/sunset Rayleigh scattering) and drops toward noon
      const warmth = clamp(1 - Math.max(0, elevation) * 1.45, 0, 1);
      return { x, y, elevation, progress, warmth, visible: elevation > -0.04 };
    }

    _getMoonArc(w, horizonY) {
      // Genuine East-to-West lunar arc: rises ~18:20, peaks ~00:30, sets ~06:40
      const nightHours = ((this.cycleHour - 18.33) + 24) % 24;
      const progress = nightHours / 12.34;
      const inRange = progress > -0.04 && progress < 1.04;
      const elevation = inRange ? Math.sin(clamp(progress, 0, 1) * Math.PI) : -1;
      const x = w * lerp(0.16, 0.84, clamp(progress, -0.03, 1.03));
      const y = horizonY + 10 - Math.max(-0.14, elevation) * (horizonY * 0.81);
      return { x, y, elevation, progress, visible: elevation > -0.04 };
    }

    _initStaticScenery() {
      let seed = 4219;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };

      // Hero twinkling stars rendered live over the pre-baked 380+ static starfield canvas:
      // Realistic astronomical spectral distribution (blue-white, pure white, cream, warm amber)
      const starColors = ["#d2e6ff", "#f4f8ff", "#fff3da", "#ffdba8"];
      this.twinkleStars = Array.from({ length: 58 }, (_, idx) => {
        const isHero = idx < 16;
        const mag = isHero ? 0.65 + rand() * 0.35 : 0.25 + Math.pow(rand(), 1.6) * 0.55;
        const colorIdx = rand() < 0.26 ? 0 : rand() < 0.62 ? 1 : rand() < 0.86 ? 2 : 3;
        return {
          nx: 0.015 + rand() * 0.97,
          ny: 0.018 + Math.pow(rand(), 1.15) * 0.39,
          size: isHero ? 1.5 + mag * 1.0 : 1.0 + mag * 0.8,
          brightness: isHero ? 0.78 + rand() * 0.22 : 0.45 + mag * 0.45,
          phase: rand() * Math.PI * 2,
          speed: 0.85 + rand() * 1.9,
          speed2: 2.1 + rand() * 2.8,
          color: starColors[colorIdx],
          warm: colorIdx >= 2,
          isHero,
          sparkle: idx < 7,
          mobileKeep: idx < 36
        };
      });

      // Subtle midnight star-glint reflections shimmering on calm dark cove water
      this.starReflections = Array.from({ length: 16 }, () => ({
        nx: 0.26 + rand() * 0.52,
        depth: 0.06 + Math.pow(rand(), 1.35) * 0.62,
        phase: rand() * Math.PI * 2,
        speed: 1.4 + rand() * 1.8,
        warm: rand() > 0.55
      }));

      // Layered drifting coastal clouds (7 bands across upper & mid sky)
      this.clouds = Array.from({ length: 7 }, (_, i) => ({
        nx: rand(),
        ny: 0.075 + i * 0.044 + rand() * 0.022,
        w: 0.22 + rand() * 0.26,
        h: 0.019 + rand() * 0.022,
        speed: 0.0012 + rand() * 0.0018,
        alpha: 0.35 + rand() * 0.45
      }));

      // Smooth organic left-cove & right-cove hillside contour (tapers naturally to 0 at cove water!)
      this._hillElevAt = (nx) => {
        if (nx < 0.45) {
          const t = clamp(nx / 0.45, 0, 1);
          const taper = Math.pow(Math.cos(t * Math.PI * 0.5), 1.35);
          const shoulder = Math.sin(t * Math.PI) * 0.032;
          return (
            Math.max(0, taper * 0.078 + shoulder * taper) +
            Math.sin(nx * 34) * 0.0024 * taper
          );
        }
        if (nx > 0.69) {
          const t = clamp((nx - 0.69) / 0.31, 0, 1);
          const taper = Math.pow(Math.sin(t * Math.PI * 0.5), 1.35);
          const shoulder = Math.sin(t * Math.PI) * 0.024;
          return (
            Math.max(0, taper * 0.072 + shoulder * taper) +
            Math.cos(nx * 39) * 0.0022 * taper
          );
        }
        return 0;
      };

      // Small coastal town cottages nestled into 3 SOLID terraced seaside slopes (ZERO floating houses!)
      // Each house sits on its hillside tier with continuous terraced ground & trees anchoring it below.
      const villageSpecs = [
        // --- LEFT COVE: TIER 2 (Upper hillside ridge cottages) ---
        { side: "left", tier: 2, nx: 0.036, nw: 0.015, nh: 0.011, roof: "gable", elev: 0.038, chimney: true, tone: 0 },
        { side: "left", tier: 2, nx: 0.072, nw: 0.016, nh: 0.012, roof: "hip", elev: 0.041, chimney: false, tone: 1 },
        { side: "left", tier: 2, nx: 0.112, nw: 0.015, nh: 0.011, roof: "gable", elev: 0.037, chimney: true, tone: 2 },
        { side: "left", tier: 2, nx: 0.150, nw: 0.014, nh: 0.010, roof: "gable", elev: 0.030, chimney: false, tone: 0 },
        // --- LEFT COVE: TIER 1 (Mid hillside lane cottages & modest harbor chapel) ---
        { side: "left", tier: 1, nx: 0.016, nw: 0.017, nh: 0.013, roof: "gable", elev: 0.019, chimney: false, tone: 2 },
        { side: "left", tier: 1, nx: 0.044, nw: 0.018, nh: 0.014, roof: "hip", elev: 0.022, chimney: true, tone: 0 },
        { side: "left", tier: 1, nx: 0.070, nw: 0.019, nh: 0.015, roof: "gable", elev: 0.024, chimney: true, tone: 1 },
        { side: "left", tier: 1, nx: 0.098, nw: 0.017, nh: 0.016, roof: "chapel", elev: 0.025, chimney: false, tone: 3 },
        { side: "left", tier: 1, nx: 0.125, nw: 0.019, nh: 0.014, roof: "gable", elev: 0.022, chimney: false, tone: 0 },
        { side: "left", tier: 1, nx: 0.153, nw: 0.017, nh: 0.013, roof: "hip", elev: 0.018, chimney: true, tone: 2 },
        { side: "left", tier: 1, nx: 0.181, nw: 0.016, nh: 0.012, roof: "gable", elev: 0.014, chimney: false, tone: 1 },
        { side: "left", tier: 1, nx: 0.210, nw: 0.015, nh: 0.011, roof: "gable", elev: 0.010, chimney: false, tone: 0 },
        // --- LEFT COVE: TIER 0 (Waterfront boathouses & quay cottages solidly on stone seawall) ---
        { side: "left", tier: 0, nx: 0.010, nw: 0.019, nh: 0.013, roof: "gable", elev: 0.002, chimney: true, tone: 1 },
        { side: "left", tier: 0, nx: 0.032, nw: 0.018, nh: 0.015, roof: "gable", elev: 0.002, chimney: false, tone: 0 },
        { side: "left", tier: 0, nx: 0.054, nw: 0.022, nh: 0.012, roof: "shed", elev: 0.002, chimney: false, tone: 2 },
        { side: "left", tier: 0, nx: 0.080, nw: 0.020, nh: 0.016, roof: "gable", elev: 0.002, chimney: true, tone: 3 },
        { side: "left", tier: 0, nx: 0.104, nw: 0.018, nh: 0.014, roof: "hip", elev: 0.002, chimney: false, tone: 0 },
        { side: "left", tier: 0, nx: 0.126, nw: 0.022, nh: 0.017, roof: "gable", elev: 0.002, chimney: true, tone: 1 },
        { side: "left", tier: 0, nx: 0.152, nw: 0.017, nh: 0.013, roof: "gable", elev: 0.002, chimney: false, tone: 2 },
        { side: "left", tier: 0, nx: 0.173, nw: 0.021, nh: 0.015, roof: "hip", elev: 0.002, chimney: false, tone: 0 },
        { side: "left", tier: 0, nx: 0.198, nw: 0.019, nh: 0.012, roof: "shed", elev: 0.002, chimney: false, tone: 1 },
        { side: "left", tier: 0, nx: 0.221, nw: 0.017, nh: 0.014, roof: "gable", elev: 0.002, chimney: true, tone: 3 },
        { side: "left", tier: 0, nx: 0.243, nw: 0.018, nh: 0.011, roof: "gable", elev: 0.002, chimney: false, tone: 0 },
        { side: "left", tier: 0, nx: 0.266, nw: 0.016, nh: 0.010, roof: "hip", elev: 0.002, chimney: false, tone: 2 },
        { side: "left", tier: 0, nx: 0.287, nw: 0.015, nh: 0.009, roof: "gable", elev: 0.002, chimney: false, tone: 1 },
        // --- RIGHT COVE HAMLET: TIER 1 & TIER 0 ---
        { side: "right", tier: 1, nx: 0.884, nw: 0.015, nh: 0.011, roof: "gable", elev: 0.015, chimney: false, tone: 1 },
        { side: "right", tier: 1, nx: 0.916, nw: 0.016, nh: 0.011, roof: "hip", elev: 0.017, chimney: true, tone: 0 },
        { side: "right", tier: 1, nx: 0.950, nw: 0.015, nh: 0.010, roof: "gable", elev: 0.014, chimney: false, tone: 2 },
        { side: "right", tier: 0, nx: 0.834, nw: 0.016, nh: 0.010, roof: "gable", elev: 0.002, chimney: false, tone: 0 },
        { side: "right", tier: 0, nx: 0.855, nw: 0.018, nh: 0.012, roof: "gable", elev: 0.002, chimney: true, tone: 2 },
        { side: "right", tier: 0, nx: 0.878, nw: 0.017, nh: 0.011, roof: "hip", elev: 0.002, chimney: false, tone: 1 },
        { side: "right", tier: 0, nx: 0.900, nw: 0.019, nh: 0.013, roof: "gable", elev: 0.002, chimney: true, tone: 3 },
        { side: "right", tier: 0, nx: 0.924, nw: 0.018, nh: 0.011, roof: "shed", elev: 0.002, chimney: false, tone: 0 },
        { side: "right", tier: 0, nx: 0.947, nw: 0.017, nh: 0.012, roof: "gable", elev: 0.002, chimney: false, tone: 1 },
        { side: "right", tier: 0, nx: 0.969, nw: 0.016, nh: 0.010, roof: "gable", elev: 0.002, chimney: false, tone: 2 }
      ];

      const cottageLightTones = [
        "255, 214, 142", // warm hearth amber
        "255, 232, 178", // cozy incandescent cream
        "245, 186, 114", // soft lantern ochre
        "255, 242, 214", // pale kitchen lamp
        "208, 224, 238"  // rare soft cool twilight window
      ];

      this.villageHouses = [];
      this.townLights = [];

      villageSpecs.forEach((hSpec, idx) => {
        const house = {
          ...hSpec,
          shade: (idx % 3) * 0.08
        };
        this.villageHouses.push(house);

        // Give each cottage 1-3 organically placed tiny warm home windows (not a rigid grid!)
        const winCount = rand() < 0.22 ? 1 : rand() < 0.72 ? 2 : 3;
        for (let k = 0; k < winCount; k++) {
          if (rand() < 0.16) continue; // some rooms are dark at night
          const fx = winCount === 1
            ? 0.42 + rand() * 0.18
            : (k + 0.5) / winCount + (rand() - 0.5) * 0.14;
          const fy = 0.34 + rand() * 0.42;
          const toneIdx = rand() < 0.06 ? 4 : Math.floor(rand() * 4);
          this.townLights.push({
            nx: hSpec.nx + clamp(fx, 0.18, 0.82) * hSpec.nw,
            elev: hSpec.elev + (1 - fy) * hSpec.nh,
            w: 1.3 + rand() * 1.1,
            h: 1.4 + rand() * 1.1,
            color: cottageLightTones[toneIdx],
            brightness: 0.58 + rand() * 0.42,
            glowSize: 4.5 + rand() * 4.5,
            phase: rand() * Math.PI * 2,
            speed: 0.28 + rand() * 0.55,
            isLamp: false
          });
        }
      });

      // Sparse organic hillside lane lamps sitting directly along the two terraced slopes
      const hillLaneLamps = [
        { nx: 0.031, elev: 0.020 },
        { nx: 0.064, elev: 0.024 },
        { nx: 0.115, elev: 0.024 },
        { nx: 0.145, elev: 0.020 },
        { nx: 0.175, elev: 0.015 },
        { nx: 0.202, elev: 0.011 },
        { nx: 0.058, elev: 0.039 },
        { nx: 0.095, elev: 0.040 },
        { nx: 0.135, elev: 0.033 },
        { nx: 0.875, elev: 0.015 },
        { nx: 0.908, elev: 0.017 },
        { nx: 0.942, elev: 0.015 }
      ];
      for (const lp of hillLaneLamps) {
        this.townLights.push({
          nx: lp.nx + (rand() - 0.5) * 0.004,
          elev: lp.elev,
          w: 1.6,
          h: 1.6,
          color: rand() > 0.3 ? "250, 198, 118" : "255, 228, 174",
          brightness: 0.72 + rand() * 0.28,
          glowSize: 6.5 + rand() * 3.5,
          phase: rand() * Math.PI * 2,
          speed: 0.45 + rand() * 0.55,
          isLamp: true
        });
      }

      // Unevenly spaced cozy harbor dock & seawall lamps (leaving natural dark gaps between cottages)
      this.dockLamps = [];
      const leftDockXs = [0.022, 0.052, 0.091, 0.129, 0.162, 0.205, 0.244, 0.282, 0.318];
      const rightDockXs = [0.842, 0.884, 0.922, 0.962];
      for (const lx of [...leftDockXs, ...rightDockXs]) {
        this.dockLamps.push({
          nx: lx + (rand() - 0.5) * 0.005,
          color: rand() > 0.3 ? "248, 196, 116" : "255, 228, 176",
          phase: rand() * Math.PI * 2,
          strength: 0.62 + rand() * 0.38,
          reflDepth: lx < 0.24 ? 42 + rand() * 24 : 26 + rand() * 18
        });
      }

      // Small background boats:
      // 1) One small wooden boat moored quietly beside the left harbor jetty (gently bobbing)
      this.parkedBoat = {
        nx: 0.348,
        yOffset: 9,
        len: 17,
        phase: 0.8
      };
      // 2) One small coastal boat gliding slowly & continuously across the distant bay
      this.movingBoat = {
        nx: 0.57,
        yOffset: 17,
        len: 16,
        dir: 1,
        speed: 0.0085,
        phase: 2.1
      };

      // Subtle organic water swell facets (pre-seeded so they glide smoothly across the bay)
      this.waterFacets = Array.from({ length: 26 }, (_, i) => ({
        fx: rand(),
        depth: Math.pow((i + 0.5) / 26, 1.35),
        len: 28 + rand() * 68,
        speed: 2.8 + rand() * 6.5,
        phase: rand() * Math.PI * 2
      }));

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

      // Infinite stream of ~132 tiny drifting background lanterns spanning all 8 luminous pigments
      const distantPigmentWeights = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 3, 4, 5, 6];
      const distantTotal = 132;
      this.distantLanterns = Array.from({ length: distantTotal }, (_, i) => {
        const pigment = PIGMENTS[distantPigmentWeights[i % distantPigmentWeights.length] % PIGMENTS.length];
        // Distribute across depth [0..1] evenly with slight organic jitter
        const dist = (i / distantTotal + rand() * (1 / distantTotal)) % 1;
        return {
          dist,
          lane: (rand() - 0.5) * 2, // -1..1 lateral distribution across cove
          speed: 0.009 + rand() * 0.011,
          size: 0.78 + rand() * 0.42,
          phase: rand() * Math.PI * 2,
          flickerSpeed: 2.2 + rand() * 3.4,
          swayAmp: 0.004 + rand() * 0.008,
          mobileKeep: i % 3 !== 2, // Keeps ~88 lanterns across FULL foreground-to-horizon depth on mobile
          pigment
        };
      });
    }

    resize() {
      const prevMax = this.getMaxVisibleLanterns();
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
      this._skyKey = "";
      this._landscapeKey = "";
      this._starfieldKey = "";
      if (this.getMaxVisibleLanterns() !== prevMax && this.lanternPool.length > 0) {
        this._reconcileVisibleCount();
      }
    }

    getMaxVisibleLanterns() {
      return this.isMobile ? 8 : 15;
    }

    setPinnedLanternId(lanternId) {
      this.pinnedLanternId = lanternId || null;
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
      let node = this.lanterns.find((l) => l.id === lanternId);
      if (!node) {
        const pooled = this.lanternPool.find((d) => d.id === lanternId);
        if (pooled) {
          node = this._spawnCycledLantern(pooled, false);
          this._trimToCap(lanternId);
        }
      }
      if (node) {
        node.cycleExiting = false;
        node.cycleExitProgress = 0;
        node.opacity = 1;
        node.dwellTime = -30;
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
      this.cycleHour = this.parsedAtmos[idx].hour;
      this._updateAtmosphereCycle(0);
    }

    setCycleHour(hour) {
      this.cycleHour = ((hour % 24) + 24) % 24;
      this._updateAtmosphereCycle(0);
    }

    setBreathState(active, phase = 0) {
      this.breathActive = active;
      this.breathPhase = phase;
    }

    _orderPoolByPriority(list) {
      const community = [];
      const quiet = [];
      for (const item of list) {
        if (!item || !item.id) continue;
        if (item.isSeed) quiet.push(item);
        else community.push(item);
      }
      return [...community, ...quiet];
    }

    _isLanternProtected(l) {
      if (!l) return true;
      if (l.releasing || l.cycleExiting) return true;
      if (l === this.hoveredLantern || l === this.draggedLantern) return true;
      if (l.id === this.pinnedLanternId || l.id === this.sharedSpotlightId) return true;
      if (this.highlightIds && this.highlightIds.has(l.id)) return true;
      return false;
    }

    _pickOpenCycleSpot() {
      let bestNx = 0.14 + Math.random() * 0.72;
      let bestNy = 0.72 + Math.random() * 0.11;
      let bestScore = -1;
      const attempts = 14;
      for (let k = 0; k < attempts; k++) {
        const cx = 0.1 + Math.random() * 0.8;
        const cy = 0.66 + Math.random() * 0.17;
        let minDist = 999;
        for (const other of this.lanterns) {
          const d = Math.hypot(cx - other.nx, (cy - other.ny) * 1.35);
          if (d < minDist) minDist = d;
        }
        if (minDist > bestScore) {
          bestScore = minDist;
          bestNx = cx;
          bestNy = cy;
        }
      }
      return { nx: bestNx, ny: bestNy };
    }

    _spawnCycledLantern(data, softFade = true) {
      const spot = this._pickOpenCycleSpot();
      const node = this._createLanternNode(data, 0, this.getMaxVisibleLanterns(), false);
      node.nx = spot.nx;
      node.ny = spot.ny;
      node.justLaunched = false;
      node.dwellTime = 0;
      if (softFade) {
        node.cycleEntering = true;
        node.enterProgress = 0;
        node.opacity = 0;
        node.vy = -0.008;
        this.spawnRipple(node.nx * this.width, node.ny * this.height, {
          color: node.pigment.reflection,
          maxRadius: 62,
          strength: 0.6
        });
      }
      this.lanterns = this.lanterns.filter((l) => l.id !== data.id);
      this.lanterns.push(node);
      return node;
    }

    _pickExitCandidate(preferSeedOnly = false) {
      const eligible = this.lanterns.filter((l) => !this._isLanternProtected(l) && !l.cycleEntering);
      if (eligible.length === 0) return null;

      if (preferSeedOnly) {
        // When all community lanterns fit within the cap, keep every community lantern on the water
        // and only cycle Quiet Company lanterns in the remaining slots.
        const quietEligible = eligible.filter((l) => Boolean(l.data && l.data.isSeed));
        if (quietEligible.length === 0) return null;
        quietEligible.sort((a, b) => (b.dwellTime || 0) - (a.dwellTime || 0));
        return quietEligible[0];
      }

      // When cycling across a large harbor, rotate smoothly by dwell time with a gentle community priority
      // (Quiet Company lanterns rotate out slightly earlier than community lanterns, while still getting a full calm turn).
      eligible.sort((a, b) => {
        const scoreA = (a.dwellTime || 0) + (a.data && a.data.isSeed ? 12 : 0);
        const scoreB = (b.dwellTime || 0) + (b.data && b.data.isSeed ? 12 : 0);
        return scoreB - scoreA;
      });
      return eligible[0];
    }

    _trimToCap(protectId = null) {
      const maxVisible = this.getMaxVisibleLanterns();
      while (this.lanterns.length > maxVisible) {
        const removable = this.lanterns.filter(
          (l) => l.id !== protectId && l.id !== this.pinnedLanternId && l.id !== this.sharedSpotlightId && !l.releasing
        );
        if (removable.length === 0) break;
        // Prefer trimming Quiet Company first, then longest-dwelling lantern
        removable.sort((a, b) => {
          const seedDiff = (b.data && b.data.isSeed ? 1 : 0) - (a.data && a.data.isSeed ? 1 : 0);
          if (seedDiff !== 0) return seedDiff;
          return (b.dwellTime || 0) - (a.dwellTime || 0);
        });
        const victim = removable[0];
        this.lanterns = this.lanterns.filter((l) => l.id !== victim.id);
      }
    }

    _spawnNextQueuedLantern(softFade = true) {
      if (this.lanternPool.length === 0) return null;
      const maxVisible = this.getMaxVisibleLanterns();
      if (this.lanterns.length >= maxVisible) return null;

      const visibleIds = new Set(this.lanterns.map((l) => l.id));
      const poolLen = this.lanternPool.length;
      if (this.cycleCursor >= poolLen || this.cycleCursor < 0) this.cycleCursor = 0;

      // First check if any off-water community lantern is waiting when fewer than maxVisible community lanterns are shown
      // Otherwise advance infinitely round-robin through the prioritized pool [community..., quiet...]
      for (let step = 0; step < poolLen; step++) {
        const idx = (this.cycleCursor + step) % poolLen;
        const candidate = this.lanternPool[idx];
        if (!visibleIds.has(candidate.id)) {
          this.cycleCursor = (idx + 1) % poolLen;
          return this._spawnCycledLantern(candidate, softFade);
        }
      }
      return null;
    }

    _reconcileVisibleCount() {
      const maxVisible = this.getMaxVisibleLanterns();
      if (this.lanterns.length > maxVisible) {
        this._trimToCap();
      } else {
        while (this.lanterns.length < Math.min(maxVisible, this.lanternPool.length)) {
          const added = this._spawnNextQueuedLantern(false);
          if (!added) break;
        }
      }
    }

    setLanterns(lanternDataList) {
      const orderedPool = this._orderPoolByPriority(lanternDataList || []);
      this.lanternPool = orderedPool;
      const poolMap = new Map(orderedPool.map((d) => [d.id, d]));
      const maxVisible = this.getMaxVisibleLanterns();
      const wasEmpty = this.lanterns.length === 0;

      // Keep currently floating lanterns that still belong in the pool (or are actively releasing)
      const retained = [];
      for (const node of this.lanterns) {
        const fresh = poolMap.get(node.id);
        if (fresh) {
          node.data = fresh;
          node.pigment = pigmentById(fresh.pigment);
          retained.push(node);
        } else if (node.releasing || (node.data && node.data.noTrace)) {
          retained.push(node);
        }
      }
      this.lanterns = retained;

      // If switching from 0 lanterns (initial boot), fill top prioritized lanterns cleanly with staggered dwell times
      if (wasEmpty) {
        const initialCount = Math.min(maxVisible, orderedPool.length);
        for (let i = 0; i < initialCount; i++) {
          const data = orderedPool[i];
          const node = this._createLanternNode(data, i, initialCount, false);
          // Stagger dwellTime so lanterns exit one-by-one calmly (older / quiet-company exit first)
          node.dwellTime = (initialCount - 1 - i) * 3.8 + (data.isSeed ? 18 : 0);
          this.lanterns.push(node);
        }
        this.cycleCursor = orderedPool.length > 0 ? initialCount % orderedPool.length : 0;
        this.cycleCooldown = 3.5;
        return;
      }

      // If a brand-new community lantern arrived while Quiet Company lanterns are occupying slots,
      // make room for community priority cleanly!
      if (this.lanterns.length > maxVisible) {
        this._trimToCap();
      }
      while (this.lanterns.length < Math.min(maxVisible, orderedPool.length)) {
        const spawned = this._spawnNextQueuedLantern(true);
        if (!spawned) break;
      }
      if (orderedPool.length > 0) {
        this.cycleCursor = this.cycleCursor % orderedPool.length;
      } else {
        this.cycleCursor = 0;
      }
    }

    launchLantern(data) {
      // Ensure launched community lantern is prioritized at the front of the pool too
      if (data && data.id && !data.noTrace && !this.lanternPool.some((d) => d.id === data.id)) {
        this.lanternPool = this._orderPoolByPriority([data, ...this.lanternPool]);
      }
      const node = this._createLanternNode(data, 0, 1, true);
      node.dwellTime = -25; // Newly lit lantern stays visible generously before entering rotation
      this.lanterns = this.lanterns.filter((l) => l.id !== data.id);
      this.lanterns.push(node);

      // Keep active count strictly within desktop (15) / mobile (8) cap!
      const maxVisible = this.getMaxVisibleLanterns();
      if (this.lanterns.length > maxVisible) {
        const victim = this._pickExitCandidate(false);
        if (victim && victim.id !== data.id) {
          victim.cycleExiting = true;
          victim.cycleExitProgress = 0;
          this.lanterns = this.lanterns.filter((l) => l.id !== victim.id);
        } else {
          this._trimToCap(data.id);
        }
      }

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
        const fracY = (index * 0.61803398875 + 0.17) % 1;
        nx = clamp(0.07 + band * 0.86 + (Math.random() - 0.5) * 0.06, 0.05, 0.95);
        ny = 0.505 + fracY * 0.315;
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
        justLaunched: Boolean(justLaunched),
        cycleEntering: false,
        cycleExiting: false,
        cycleExitProgress: 0,
        dwellTime: 0,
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
      const hoursPerSec = 24 / this.dayCycleDuration;
      const step = this.reducedMotion ? dt * 0.35 : dt;
      this.cycleHour = (((this.cycleHour + Math.max(0, step) * hoursPerSec) % 24) + 24) % 24;
      this.currentAtmo = this._sampleDayCycle(this.cycleHour);

      // Determine dominant phase for CSS attribute, tide whisper & coastal soundscape
      const dominantIdx = this._findDominantAtmoIndex(this.cycleHour);
      if (dominantIdx !== this.activeAtmoIndex) {
        this.activeAtmoIndex = dominantIdx;
        if (this.callbacks.onAtmosphereChange) {
          this.callbacks.onAtmosphereChange(this.getCurrentAtmosphere());
        }
      }
    }

    update(dt) {
      const motionScale = this.reducedMotion ? 0.25 : 1;
      this.time += dt * motionScale;

      // 1. Continuous realistic 24-hour coastal day-night cycle
      this._updateAtmosphereCycle(dt);
      const c = this.currentAtmo;

      // 1b. Occasional quiet shooting star during dark starry nights
      if (this.shootingStar) {
        this.shootingStar.age += dt;
        if (this.shootingStar.age >= this.shootingStar.duration) {
          this.shootingStar = null;
        }
      } else if (c.starAlpha > 0.65 && !this.reducedMotion) {
        this.nextShootingStarIn -= dt;
        if (this.nextShootingStarIn <= 0) {
          const fromLeft = Math.random() > 0.42;
          const startX = fromLeft ? 0.12 + Math.random() * 0.45 : 0.45 + Math.random() * 0.42;
          const startY = 0.04 + Math.random() * 0.16;
          const dir = fromLeft ? 1 : -1;
          this.shootingStar = {
            x0: startX,
            y0: startY,
            dx: dir * (0.12 + Math.random() * 0.10),
            dy: 0.055 + Math.random() * 0.055,
            age: 0,
            duration: 0.65 + Math.random() * 0.35
          };
          this.nextShootingStarIn = 14 + Math.random() * 14;
        }
      }

      // 2. Clouds drift
      for (const cl of this.clouds) {
        cl.nx += cl.speed * dt * motionScale;
        if (cl.nx > 1.25) cl.nx = -0.25;
      }

      // 2a. Small background boat gliding continuously across the far bay
      if (this.movingBoat) {
        this.movingBoat.nx += this.movingBoat.dir * this.movingBoat.speed * dt * motionScale;
        if (this.movingBoat.nx > 1.05) {
          this.movingBoat.nx = 1.05;
          this.movingBoat.dir = -1;
        } else if (this.movingBoat.nx < -0.05) {
          this.movingBoat.nx = -0.05;
          this.movingBoat.dir = 1;
        }
      }

      // 2b. Infinite stream of distant fading background lanterns (full depth on both desktop & mobile)
      for (let i = 0; i < this.distantLanterns.length; i++) {
        const d = this.distantLanterns[i];
        if (this.isMobile && !d.mobileKeep) continue;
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

      // 8. Infinite Lantern Cycle (max 15 desktop / 8 mobile, community prioritized)
      const maxVisible = this.getMaxVisibleLanterns();
      if (this.lanternPool.length > maxVisible) {
        const hasExiting = this.lanterns.some((l) => l.cycleExiting);
        if (!hasExiting) {
          this.cycleCooldown -= dt * motionScale;
          if (this.cycleCooldown <= 0) {
            // If community count < maxVisible, keep community lanterns on water & cycle Quiet Company slots only!
            const communityTotal = this.lanternPool.filter((d) => !d.isSeed).length;
            const preferSeedOnly = communityTotal > 0 && communityTotal <= maxVisible;
            const candidate = this._pickExitCandidate(preferSeedOnly);
            if (candidate) {
              candidate.cycleExiting = true;
              candidate.cycleExitProgress = 0;
            }
            this.cycleCooldown = this.isMobile ? 5.2 : 4.5;
          }
        }
      }

      // 8b. Buoyant Lantern Physics
      const horizonNorm = (this.getHorizonY() + 18) / this.height;
      const minSep = this.isMobile ? 0.14 : 0.11;
      for (let i = this.lanterns.length - 1; i >= 0; i--) {
        const l = this.lanterns[i];
        l.dwellTime = (l.dwellTime || 0) + dt * motionScale;
        if (l.enterProgress < 1) {
          const enterRate = l.cycleEntering ? 0.48 : 0.9;
          l.enterProgress = Math.min(1, l.enterProgress + dt * enterRate);
          l.opacity = l.cycleEntering
            ? smoothstep(l.enterProgress)
            : lerp(0.15, 1, l.enterProgress);
          if (l.enterProgress >= 1) {
            l.cycleEntering = false;
            l.justLaunched = false;
          }
        }
        if (l.warmBoost > 0) {
          l.warmBoost = Math.max(0, l.warmBoost - dt * 0.36);
        }

        if (l === this.draggedLantern) continue;

        // Smooth end-of-cycle disappearance toward the far end of the cove -> spawns next lantern infinitely!
        if (l.cycleExiting) {
          l.cycleExitProgress += dt / 3.0;
          l.vx = lerp(l.vx, (0.52 - l.nx) * 0.014, dt * 1.2);
          l.vy = lerp(l.vy, -0.026, dt * 1.8);
          l.nx += l.vx * dt * motionScale;
          l.ny = Math.max(horizonNorm + 0.008, l.ny + l.vy * dt * motionScale);
          l.opacity = Math.max(0, 1 - smoothstep(l.cycleExitProgress));

          if (l.cycleExitProgress >= 1) {
            this.lanterns.splice(i, 1);
            if (this.lanternPool.length > 0 && this.lanterns.length < maxVisible) {
              this._spawnNextQueuedLantern(true);
            }
          }
          continue;
        }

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
            if (this.lanternPool.length > 0 && this.lanterns.length < maxVisible) {
              this._spawnNextQueuedLantern(true);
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
          if (other.releasing || other.cycleExiting) continue;
          const dx = l.nx - other.nx;
          const dy = (l.ny - other.ny) * 1.4;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.0001 && dist < minSep) {
            const push = (minSep - dist) * 0.08 * dt;
            l.nx += (dx / dist) * push;
            other.nx -= (dx / dist) * push;
            l.ny += (dy / dist) * push * 0.35;
            other.ny -= (dy / dist) * push * 0.35;
          }
        }
      }
    }

    _ensureStarfield(w, horizonY) {
      const skyH = Math.max(1, Math.ceil(horizonY + 2));
      const key = `${w}x${skyH}@${this.dpr}|${this.isMobile ? 1 : 0}`;
      if (this._starfieldCanvas && this._milkyWayCanvas && this._starfieldKey === key) return;

      this._starfieldKey = key;

      // 1. Pre-rendered genuine dark-sky Milky Way arch (1x CSS resolution, built ONCE per resize = 1 drawImage!)
      if (!this._milkyWayCanvas) {
        this._milkyWayCanvas = document.createElement("canvas");
      }
      if (this._milkyWayCanvas.width !== w || this._milkyWayCanvas.height !== skyH) {
        this._milkyWayCanvas.width = w;
        this._milkyWayCanvas.height = skyH;
      }
      const mw = this._milkyWayCanvas.getContext("2d");
      mw.clearRect(0, 0, w, skyH);

      let seed = 8831;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };

      // Gently curved galactic arch rising from left-mid horizon toward upper-right coastal zenith
      const mwPoint = (t) => {
        const x = lerp(w * 0.08, w * 0.86, t);
        const y = lerp(skyH * 0.98, -skyH * 0.06, t) - Math.sin(t * Math.PI) * skyH * 0.14;
        return { x, y };
      };
      const bandAngle = Math.atan2(-skyH * 1.04, w * 0.78);

      // Layer A: Broad soft outer galactic sapphire-indigo haze
      const outerPuffs = this.isMobile ? 16 : 24;
      for (let i = 0; i < outerPuffs; i++) {
        const t = (i + 0.3 + (rand() - 0.5) * 0.35) / outerPuffs;
        const pt = mwPoint(t);
        const px = pt.x + (rand() - 0.5) * w * 0.04;
        const py = pt.y + (rand() - 0.5) * skyH * 0.06;
        const rx = w * (0.085 + rand() * 0.065);
        const ry = skyH * (0.16 + rand() * 0.11);
        const ext = smoothstep(1 - clamp(py / skyH, 0, 1) * 0.94);
        const alpha = (0.065 + rand() * 0.045) * ext;
        if (alpha <= 0.005) continue;

        mw.save();
        mw.translate(px, py);
        mw.rotate(bandAngle + (rand() - 0.5) * 0.18);
        mw.scale(1, ry / Math.max(1, rx));
        const g = mw.createRadialGradient(0, 0, 0, 0, 0, rx);
        g.addColorStop(0, `rgba(136, 174, 228, ${alpha.toFixed(3)})`);
        g.addColorStop(0.48, `rgba(104, 138, 198, ${(alpha * 0.48).toFixed(3)})`);
        g.addColorStop(1, "rgba(80, 112, 174, 0)");
        mw.fillStyle = g;
        mw.beginPath();
        mw.arc(0, 0, rx, 0, Math.PI * 2);
        mw.fill();
        mw.restore();
      }

      // Layer B: Luminous irregular galactic star-clouds (warmer golden-ivory near lower core, silver-blue higher up)
      const cloudPuffs = this.isMobile ? 22 : 34;
      for (let i = 0; i < cloudPuffs; i++) {
        const t = (i + 0.25 + (rand() - 0.5) * 0.45) / cloudPuffs;
        const pt = mwPoint(t);
        // Slightly cluster along twin galactic banks offset from the central dust rift
        const bank = (rand() > 0.5 ? 1 : -1) * (0.012 + rand() * 0.028);
        const px = pt.x + bank * w + (rand() - 0.5) * w * 0.025;
        const py = pt.y - bank * skyH * 0.7 + (rand() - 0.5) * skyH * 0.04;
        const rx = w * (0.042 + rand() * 0.048);
        const ry = skyH * (0.075 + rand() * 0.068);
        const ext = smoothstep(1 - clamp(py / skyH, 0, 1) * 0.94);
        // Galactic bulge is subtly richer in the lower-to-mid stretch (t ~ 0.18..0.62)
        const coreBoost = 0.78 + 0.42 * Math.sin(clamp((t - 0.05) / 0.85, 0, 1) * Math.PI);
        const alpha = (0.058 + rand() * 0.052) * ext * coreBoost;
        if (alpha <= 0.005) continue;

        const warmCore = t < 0.58 && rand() < 0.62;
        mw.save();
        mw.translate(px, py);
        mw.rotate(bandAngle + (rand() - 0.5) * 0.35);
        mw.scale(1, ry / Math.max(1, rx));
        const g = mw.createRadialGradient(0, 0, 0, 0, 0, rx);
        if (warmCore) {
          g.addColorStop(0, `rgba(246, 232, 212, ${alpha.toFixed(3)})`);
          g.addColorStop(0.45, `rgba(202, 206, 232, ${(alpha * 0.52).toFixed(3)})`);
          g.addColorStop(1, "rgba(150, 174, 216, 0)");
        } else {
          g.addColorStop(0, `rgba(218, 234, 255, ${alpha.toFixed(3)})`);
          g.addColorStop(0.48, `rgba(166, 194, 238, ${(alpha * 0.48).toFixed(3)})`);
          g.addColorStop(1, "rgba(128, 160, 214, 0)");
        }
        mw.fillStyle = g;
        mw.beginPath();
        mw.arc(0, 0, rx, 0, Math.PI * 2);
        mw.fill();
        mw.restore();
      }

      // Layer C: Authentic Great Rift dark cosmic dust lane weaving softly down the center spine
      mw.save();
      mw.globalCompositeOperation = "destination-out";
      const riftPuffs = this.isMobile ? 16 : 24;
      for (let i = 0; i < riftPuffs; i++) {
        const t = 0.08 + (i / riftPuffs) * 0.84 + (rand() - 0.5) * 0.03;
        const pt = mwPoint(t);
        const wiggle = Math.sin(t * 14) * w * 0.008;
        const px = pt.x + wiggle + (rand() - 0.5) * w * 0.012;
        const py = pt.y + (rand() - 0.5) * skyH * 0.025;
        const rx = w * (0.022 + rand() * 0.024);
        const ry = skyH * (0.026 + rand() * 0.028);
        const cutAlpha = 0.24 + rand() * 0.22;

        mw.save();
        mw.translate(px, py);
        mw.rotate(bandAngle + (rand() - 0.5) * 0.3);
        mw.scale(1, ry / Math.max(1, rx));
        const g = mw.createRadialGradient(0, 0, 0, 0, 0, rx);
        g.addColorStop(0, `rgba(0, 0, 0, ${cutAlpha.toFixed(2)})`);
        g.addColorStop(0.55, `rgba(0, 0, 0, ${(cutAlpha * 0.45).toFixed(2)})`);
        g.addColorStop(1, "rgba(0, 0, 0, 0)");
        mw.fillStyle = g;
        mw.beginPath();
        mw.arc(0, 0, rx, 0, Math.PI * 2);
        mw.fill();
        mw.restore();
      }
      mw.restore();

      // Layer D: Rich fine Milky Way stardust micro-stars sparkling densely along the galactic arch
      const dustStars = this.isMobile ? 210 : 380;
      for (let i = 0; i < dustStars; i++) {
        const t = rand();
        const pt = mwPoint(t);
        // Gaussian-like cross-section around the galactic arch
        const spread = (rand() + rand() + rand() - 1.5) * 0.068;
        const sx = pt.x + spread * w;
        const sy = pt.y - spread * skyH * 0.65 + (rand() - 0.5) * skyH * 0.09;
        if (sx < 0 || sx > w || sy < 0 || sy > skyH * 0.95) continue;
        const ext = smoothstep(1 - sy / (skyH * 0.96));
        // Slightly dimmer right inside the dark central dust rift
        const riftAtten = Math.abs(spread) < 0.011 ? 0.58 : 1.0;
        const aVal = (0.18 + Math.pow(rand(), 1.9) * 0.54) * ext * riftAtten;
        if (aVal < 0.05) continue;
        const sz = 0.6 + Math.pow(rand(), 2.2) * 0.9;
        const cPick = rand();
        mw.fillStyle = cPick < 0.52
          ? `rgba(214, 232, 255, ${aVal.toFixed(2)})`
          : cPick < 0.84
            ? `rgba(246, 248, 255, ${aVal.toFixed(2)})`
            : `rgba(255, 236, 206, ${aVal.toFixed(2)})`;
        mw.fillRect(sx, sy, sz, sz);
      }

      // 2. Crisp DPR pre-rendered static starfield (~390 stars desktop / ~245 mobile — 1 draw call!)
      if (!this._starfieldCanvas) {
        this._starfieldCanvas = document.createElement("canvas");
      }
      const sw = Math.round(w * this.dpr);
      const sh = Math.round(skyH * this.dpr);
      if (this._starfieldCanvas.width !== sw || this._starfieldCanvas.height !== sh) {
        this._starfieldCanvas.width = sw;
        this._starfieldCanvas.height = sh;
      }
      const sc = this._starfieldCanvas.getContext("2d");
      sc.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      sc.clearRect(0, 0, w, skyH);

      const spectralColors = [
        [202, 226, 255], // O/B/A blue-white
        [242, 247, 255], // F crisp white
        [255, 241, 216], // G warm cream
        [255, 216, 166]  // K/M soft amber
      ];

      const starCount = this.isMobile ? 245 : 390;
      for (let i = 0; i < starCount; i++) {
        const nx = rand();
        const nyFrac = Math.pow(rand(), 0.92) * 0.95;
        const sx = nx * w;
        const sy = nyFrac * skyH;
        // Realistic atmospheric horizon extinction (zenith crisp -> horizon gently softened)
        const ext = smoothstep(1 - nyFrac * 0.96);
        const mag = Math.pow(rand(), 2.8);
        const radius = 0.38 + mag * 1.15;
        const brightness = (0.24 + mag * 0.72) * ext;
        if (brightness < 0.04) continue;

        const cPick = rand();
        const rgb = cPick < 0.25
          ? spectralColors[0]
          : cPick < 0.62
            ? spectralColors[1]
            : cPick < 0.87
              ? spectralColors[2]
              : spectralColors[3];

        if (radius > 1.05) {
          // Delicate soft halo around brighter static stars
          const g = sc.createRadialGradient(sx, sy, 0, sx, sy, radius * 3.1);
          g.addColorStop(0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${(brightness * 0.95).toFixed(2)})`);
          g.addColorStop(0.38, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${(brightness * 0.28).toFixed(2)})`);
          g.addColorStop(1, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`);
          sc.fillStyle = g;
          sc.beginPath();
          sc.arc(sx, sy, radius * 3.1, 0, Math.PI * 2);
          sc.fill();
        }

        sc.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${brightness.toFixed(2)})`;
        sc.beginPath();
        sc.arc(sx, sy, radius, 0, Math.PI * 2);
        sc.fill();
      }

      // Subtle natural coastal open star cluster (reminiscent of Pleiades in upper-left sky)
      const clusterCx = w * 0.27;
      const clusterCy = skyH * 0.24;
      for (let k = 0; k < 14; k++) {
        const ang = rand() * Math.PI * 2;
        const dist = Math.pow(rand(), 1.3) * Math.min(w * 0.04, 38);
        const sx = clusterCx + Math.cos(ang) * dist;
        const sy = clusterCy + Math.sin(ang) * dist * 0.72;
        const sr = 0.45 + Math.pow(rand(), 2) * 0.75;
        const sa = 0.35 + rand() * 0.55;
        sc.fillStyle = `rgba(214, 234, 255, ${sa.toFixed(2)})`;
        sc.beginPath();
        sc.arc(sx, sy, sr, 0, Math.PI * 2);
        sc.fill();
      }
    }

    _ensureSky(w, h, horizonY, a, sun) {
      // 1x CSS resolution for smooth sky gradients (4x faster to re-bake than 2x DPR, visually identical)
      const skyH = Math.max(1, Math.ceil(horizonY + 4));
      const q = (rgb) => `${rgb[0] >> 1},${rgb[1] >> 1},${rgb[2] >> 1}`;
      const vg = Math.round(a.villageGlow * 16);
      const sxQ = sun.visible && a.sunAlpha > 0.04 ? Math.round(sun.x / 18) : -1;
      const syQ = sun.visible && a.sunAlpha > 0.04 ? Math.round(sun.y / 14) : -1;
      const key = `${w}x${skyH}|${q(a.skyTop)}|${q(a.skyMid)}|${q(a.skyHorizon)}|${q(a.skyGlow)}|${vg}|${sxQ},${syQ}`;
      if (this._skyCanvas && this._skyKey === key) return;

      this._skyKey = key;
      if (!this._skyCanvas) {
        this._skyCanvas = document.createElement("canvas");
      }
      if (this._skyCanvas.width !== w || this._skyCanvas.height !== skyH) {
        this._skyCanvas.width = w;
        this._skyCanvas.height = skyH;
      }

      const b = this._skyCanvas.getContext("2d", { alpha: false });

      // 1. Realistic multi-stop sky dome gradient
      const skyGrad = b.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, rgbStr(a.skyTop));
      skyGrad.addColorStop(0.46, rgbStr(a.skyMid));
      skyGrad.addColorStop(0.80, rgbStr(a.skyHorizon));
      skyGrad.addColorStop(1, rgbStr(a.skyGlow));
      b.fillStyle = skyGrad;
      b.fillRect(0, 0, w, skyH);

      // 2. Directional solar horizon glow (tracks sun at sunrise/golden hour/sunset; gentle bay glow at dusk)
      const glowCx = sun.visible && a.sunAlpha > 0.05 ? sun.x : w * 0.54;
      const glowCy = sun.visible && a.sunAlpha > 0.05
        ? clamp(sun.y + 18, horizonY * 0.55, horizonY + 8)
        : horizonY + 4;
      const glowStrength = sun.visible && a.sunAlpha > 0.05
        ? lerp(0.24, 0.46, sun.warmth) * a.sunAlpha
        : 0.32 * (1 - a.daylight * 0.5);
      const horizonAfterglow = b.createRadialGradient(
        glowCx,
        glowCy,
        12,
        glowCx,
        glowCy,
        w * 0.48
      );
      horizonAfterglow.addColorStop(0, rgbStr(a.skyGlow, glowStrength));
      horizonAfterglow.addColorStop(0.48, rgbStr(a.skyHorizon, glowStrength * 0.42));
      horizonAfterglow.addColorStop(1, rgbStr(a.skyHorizon, 0));
      b.fillStyle = horizonAfterglow;
      b.fillRect(0, 0, w, skyH);

      // 3. Soft warm coastal village sky-haze hugging the hills at dusk/night
      if (a.villageGlow > 0.08) {
        const leftHaze = b.createRadialGradient(
          w * 0.14,
          horizonY - h * 0.015,
          6,
          w * 0.14,
          horizonY - h * 0.015,
          w * 0.25
        );
        leftHaze.addColorStop(0, `rgba(255, 178, 98, ${(a.villageGlow * 0.22).toFixed(3)})`);
        leftHaze.addColorStop(0.5, `rgba(232, 134, 96, ${(a.villageGlow * 0.08).toFixed(3)})`);
        leftHaze.addColorStop(1, "rgba(232, 134, 96, 0)");
        b.fillStyle = leftHaze;
        b.fillRect(0, 0, w, skyH);

        const rightHaze = b.createRadialGradient(
          w * 0.91,
          horizonY - h * 0.01,
          4,
          w * 0.91,
          horizonY - h * 0.01,
          w * 0.15
        );
        rightHaze.addColorStop(0, `rgba(252, 176, 102, ${(a.villageGlow * 0.16).toFixed(3)})`);
        rightHaze.addColorStop(1, "rgba(252, 176, 102, 0)");
        b.fillStyle = rightHaze;
        b.fillRect(0, 0, w, skyH);
      }
    }

    _ensureLandscape(w, h, horizonY, a) {
      // Cached transparent-sky foreground terrain + village + ocean base:
      // Allows sun, moon, stars, and clouds to sit naturally BEHIND the coastal hills & horizon!
      // Quantized RGB key ensures re-bakes happen only ~1x/sec during smooth transitions.
      const q = (rgb) => `${rgb[0] >> 1},${rgb[1] >> 1},${rgb[2] >> 1}`;
      const dl = Math.round(a.daylight * 20);
      const key = `${w}x${h}@${this.dpr}|${q(a.hillFar)}|${q(a.hillNear)}|${q(a.skyHorizon)}|${q(a.skyGlow)}|${q(a.waterTop)}|${q(a.waterDeep)}|${dl}`;
      if (this._landscapeCanvas && this._landscapeKey === key) return;

      this._landscapeKey = key;
      if (!this._landscapeCanvas) {
        this._landscapeCanvas = document.createElement("canvas");
      }
      const bw = Math.round(w * this.dpr);
      const bh = Math.round(h * this.dpr);
      if (this._landscapeCanvas.width !== bw || this._landscapeCanvas.height !== bh) {
        this._landscapeCanvas.width = bw;
        this._landscapeCanvas.height = bh;
      }

      const b = this._landscapeCanvas.getContext("2d");
      b.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      b.clearRect(0, 0, w, h);

      const day = a.daylight;

      // 1. Far atmospheric misty coastal mountain ridge (aerial perspective)
      const farRidgeColor = lerpRgb(a.hillFar, a.skyHorizon, lerp(0.36, 0.56, day));
      b.fillStyle = rgbStr(farRidgeColor);
      b.beginPath();
      b.moveTo(0, horizonY + 1);
      b.lineTo(0, horizonY - h * 0.102);
      b.bezierCurveTo(w * 0.13, horizonY - h * 0.142, w * 0.28, horizonY - h * 0.068, w * 0.44, horizonY - h * 0.024);
      b.bezierCurveTo(w * 0.50, horizonY - h * 0.010, w * 0.56, horizonY - h * 0.004, w * 0.63, horizonY + 1);
      b.lineTo(w * 0.68, horizonY + 1);
      b.bezierCurveTo(w * 0.78, horizonY - h * 0.058, w * 0.90, horizonY - h * 0.118, w, horizonY - h * 0.082);
      b.lineTo(w, horizonY + 1);
      b.closePath();
      b.fill();

      // 2. Mid wooded coastal hillside with subtle organic pine/ridge contour (tapers smoothly to sea!)
      b.fillStyle = rgbStr(a.hillFar);
      b.beginPath();
      b.moveTo(0, horizonY + 1);
      const ridgeSteps = 72;
      for (let i = 0; i <= ridgeSteps; i++) {
        const nx = (i / ridgeSteps) * 0.45;
        const fade = smoothstep((0.45 - nx) / 0.09);
        const treeJitter = (Math.sin(nx * 240) * 0.0018 + Math.cos(nx * 410) * 0.0011) * fade;
        const y = horizonY - (this._hillElevAt(nx) + Math.max(0, treeJitter)) * h;
        b.lineTo(nx * w, Math.min(horizonY + 1, y));
      }
      b.lineTo(w * 0.45, horizonY + 1);
      b.closePath();
      b.fill();

      // Right wooded headland hill (tapers smoothly down to the cove inlet)
      b.beginPath();
      b.moveTo(w * 0.69, horizonY + 1);
      for (let i = 0; i <= 48; i++) {
        const nx = 0.69 + (i / 48) * 0.31;
        const fade = smoothstep((nx - 0.69) / 0.08);
        const treeJitter = (Math.sin(nx * 260) * 0.0017 + Math.cos(nx * 430) * 0.0011) * fade;
        const y = horizonY - (this._hillElevAt(nx) + Math.max(0, treeJitter)) * h;
        b.lineTo(nx * w, Math.min(horizonY + 1, y));
      }
      b.lineTo(w, horizonY + 1);
      b.closePath();
      b.fill();

      // 3. Small Coastal Town Grounded Back-to-Front on Solid Layered Hillside Terraces
      // Sunlit coastal stucco & terracotta during daytime, mellowing seamlessly into twilight stone at night
      const townHScale = Math.min(h, w * 0.92);
      const nightWalls = [
        lerpRgb(a.hillFar, [64, 58, 72], 0.36),
        lerpRgb(a.hillFar, [84, 68, 66], 0.32),
        lerpRgb(a.hillFar, [58, 72, 86], 0.32),
        lerpRgb(a.hillFar, [92, 82, 76], 0.30)
      ];
      const dayWalls = [
        [188, 180, 166], // coastal cream stone
        [198, 168, 148], // warm sunlit plaster
        [152, 172, 184], // harbor slate stucco
        [208, 192, 164]  // warm sand ochre
      ];
      const wallPalette = nightWalls.map((nw, idx) => lerpRgb(nw, dayWalls[idx], day * 0.72));

      const nightRoofs = [
        lerpRgb(a.hillNear, [34, 24, 34], 0.42),
        lerpRgb(a.hillNear, [46, 26, 26], 0.38),
        lerpRgb(a.hillNear, [16, 26, 38], 0.48)
      ];
      const dayRoofs = [
        [72, 82, 96],   // coastal slate shingle
        [134, 78, 64],  // weathered terracotta tile
        [56, 70, 84]    // harbor cedar-slate
      ];
      const roofPalette = nightRoofs.map((nr, idx) => lerpRgb(nr, dayRoofs[idx], day * 0.68));

      const drawTerracedCottage = (hSpec) => {
        const bx = hSpec.nx * w;
        const bw = Math.max(5.5, hSpec.nw * w);
        const bh = Math.max(4.5, hSpec.nh * townHScale);
        const terraceY = horizonY - hSpec.elev * townHScale;
        const wallTop = terraceY - bh;
        const footY = Math.min(horizonY + 2, terraceY + bh * 1.45 + 6);
        const roofH = hSpec.roof === "chapel" ? bh * 0.8 : hSpec.roof === "shed" ? bh * 0.3 : bh * 0.46;

        const wallColor = wallPalette[hSpec.tone % wallPalette.length];
        b.fillStyle = rgbStr(wallColor);
        b.fillRect(bx, wallTop, bw, footY - wallTop);
        // Subtle darker right side shadow for 3D depth
        b.fillStyle = `rgba(6, 12, 20, ${(0.24 - day * 0.04).toFixed(2)})`;
        b.fillRect(bx + bw * 0.68, wallTop, bw * 0.32, footY - wallTop);

        const roofColor = roofPalette[(hSpec.tone + (hSpec.chimney ? 1 : 0)) % roofPalette.length];
        b.fillStyle = rgbStr(roofColor);
        b.beginPath();
        if (hSpec.roof === "gable") {
          b.moveTo(bx - 0.9, wallTop + 0.8);
          b.lineTo(bx + bw * 0.5, wallTop - roofH);
          b.lineTo(bx + bw + 0.9, wallTop + 0.8);
        } else if (hSpec.roof === "hip") {
          b.moveTo(bx - 0.9, wallTop + 0.8);
          b.lineTo(bx + bw * 0.2, wallTop - roofH);
          b.lineTo(bx + bw * 0.8, wallTop - roofH);
          b.lineTo(bx + bw + 0.9, wallTop + 0.8);
        } else if (hSpec.roof === "chapel") {
          b.moveTo(bx - 0.8, wallTop + 0.8);
          b.lineTo(bx + bw * 0.35, wallTop - roofH * 0.48);
          b.lineTo(bx + bw * 0.5, wallTop - roofH * 1.45);
          b.lineTo(bx + bw * 0.65, wallTop - roofH * 0.48);
          b.lineTo(bx + bw + 0.8, wallTop + 0.8);
        } else {
          b.moveTo(bx - 0.7, wallTop - roofH);
          b.lineTo(bx + bw + 0.7, wallTop + 0.8);
          b.lineTo(bx - 0.7, wallTop + 0.8);
        }
        b.closePath();
        b.fill();

        if (hSpec.chimney) {
          const chW = Math.max(1.3, bw * 0.11);
          b.fillRect(bx + bw * 0.72, wallTop - roofH * 0.92, chW, roofH * 0.68);
        }
      };

      const drawCoastalTrees = (xs, baseElev, shadeColor) => {
        b.fillStyle = rgbStr(shadeColor);
        for (const [tx, th] of xs) {
          const cx = tx * w;
          const cy = horizonY - baseElev * townHScale + 2;
          const hPx = th * townHScale;
          b.beginPath();
          b.moveTo(cx - hPx * 0.32, cy + 4);
          b.quadraticCurveTo(cx - hPx * 0.22, cy - hPx * 0.55, cx, cy - hPx);
          b.quadraticCurveTo(cx + hPx * 0.22, cy - hPx * 0.55, cx + hPx * 0.32, cy + 4);
          b.closePath();
          b.fill();
        }
      };

      // --- PASS A: Tier 2 (Upper hillside cottages) -> grounded by solid Mid-Hillside Terrace Slope ---
      for (const hSpec of this.villageHouses) {
        if (hSpec.tier === 2) drawTerracedCottage(hSpec);
      }
      drawCoastalTrees(
        [[0.026, 0.015], [0.058, 0.014], [0.098, 0.016], [0.136, 0.013], [0.172, 0.014]],
        0.033,
        lerpRgb(a.hillFar, a.hillNear, 0.45)
      );

      const midSlopeColor = lerpRgb(a.hillFar, a.hillNear, 0.48);
      b.fillStyle = rgbStr(midSlopeColor);
      b.beginPath();
      b.moveTo(0, horizonY + 1);
      b.lineTo(0, horizonY - 0.031 * townHScale);
      b.bezierCurveTo(
        w * 0.08, horizonY - 0.040 * townHScale,
        w * 0.18, horizonY - 0.026 * townHScale,
        w * 0.31, horizonY + 1
      );
      b.closePath();
      b.fill();

      b.beginPath();
      b.moveTo(w * 0.81, horizonY + 1);
      b.bezierCurveTo(
        w * 0.88, horizonY - 0.022 * townHScale,
        w * 0.94, horizonY - 0.024 * townHScale,
        w, horizonY - 0.018 * townHScale
      );
      b.lineTo(w, horizonY + 1);
      b.closePath();
      b.fill();

      // --- PASS B: Tier 1 (Mid hillside lane cottages) -> grounded by solid Lower Harbor Slope ---
      for (const hSpec of this.villageHouses) {
        if (hSpec.tier === 1) drawTerracedCottage(hSpec);
      }
      drawCoastalTrees(
        [[0.036, 0.014], [0.064, 0.013], [0.118, 0.015], [0.173, 0.012], [0.232, 0.011], [0.875, 0.012], [0.938, 0.012]],
        0.015,
        lerpRgb(a.hillFar, a.hillNear, 0.72)
      );

      const lowSlopeColor = lerpRgb(a.hillFar, a.hillNear, 0.78);
      b.fillStyle = rgbStr(lowSlopeColor);
      b.beginPath();
      b.moveTo(0, horizonY + 1);
      b.lineTo(0, horizonY - 0.018 * townHScale);
      b.bezierCurveTo(
        w * 0.10, horizonY - 0.024 * townHScale,
        w * 0.21, horizonY - 0.013 * townHScale,
        w * 0.325, horizonY + 1
      );
      b.closePath();
      b.fill();

      b.beginPath();
      b.moveTo(w * 0.815, horizonY + 1);
      b.bezierCurveTo(
        w * 0.89, horizonY - 0.015 * townHScale,
        w * 0.95, horizonY - 0.016 * townHScale,
        w, horizonY - 0.012 * townHScale
      );
      b.lineTo(w, horizonY + 1);
      b.closePath();
      b.fill();

      // --- PASS C: Tier 0 (Waterfront cottages & boathouses sitting directly on solid stone quay) ---
      for (const hSpec of this.villageHouses) {
        if (hSpec.tier === 0) drawTerracedCottage(hSpec);
      }
      drawCoastalTrees(
        [[0.005, 0.011], [0.075, 0.010], [0.148, 0.010], [0.216, 0.009], [0.302, 0.008], [0.830, 0.009], [0.986, 0.009]],
        0.002,
        a.hillNear
      );

      // 4. Stone Harbor Seawall, Small Wooden Jetty & Near Headland Lip
      b.fillStyle = rgbStr(a.hillNear);
      b.fillRect(0, horizonY - 2.6, w * 0.305, 4);
      b.fillRect(w * 0.302, horizonY - 1.5, w * 0.036, 2.4);
      for (let p = 0; p < 5; p++) {
        b.fillRect(w * (0.305 + p * 0.008), horizonY - 3.2, 1.4, 4.5);
      }

      b.beginPath();
      b.moveTo(w * 0.71, horizonY + 2);
      b.bezierCurveTo(w * 0.775, horizonY - h * 0.034, w * 0.85, horizonY - h * 0.022, w * 0.92, horizonY + 2);
      b.closePath();
      b.fill();

      // 5. Realistic Tapered Stone Headland Lighthouse (whitewashed stone catches daylight naturally!)
      const lhX = w * 0.775;
      const lhBaseY = horizonY - h * 0.023;
      const lhH = Math.max(19, h * 0.036);
      const lhTopY = lhBaseY - lhH;
      const lhBody = lerpRgb(lerpRgb(a.hillNear, [28, 38, 48], 0.25), [224, 222, 212], day * 0.72);

      b.fillStyle = rgbStr(lhBody);
      b.beginPath();
      b.moveTo(lhX - 3.8, lhBaseY + 3);
      b.lineTo(lhX - 2.3, lhTopY + 3);
      b.lineTo(lhX + 2.3, lhTopY + 3);
      b.lineTo(lhX + 3.8, lhBaseY + 3);
      b.closePath();
      b.fill();

      b.fillStyle = rgbStr(a.hillNear);
      b.fillRect(lhX - 3.6, lhTopY + 2.2, 7.2, 1.5);
      b.beginPath();
      b.moveTo(lhX - 2.6, lhTopY - 1.2);
      b.lineTo(lhX, lhTopY - 4.4);
      b.lineTo(lhX + 2.6, lhTopY - 1.2);
      b.closePath();
      b.fill();

      // 6. Realistic Deep Coastal Ocean Base + Horizon Skylight Sheen + Shoreline Ambient Shadow
      const waterGrad = b.createLinearGradient(0, horizonY, 0, h);
      waterGrad.addColorStop(0, rgbStr(a.waterTop));
      waterGrad.addColorStop(0.38, rgbStr(a.waterMid));
      waterGrad.addColorStop(1, rgbStr(a.waterDeep));
      b.fillStyle = waterGrad;
      b.fillRect(0, horizonY, w, h - horizonY);

      const sheenGrad = b.createLinearGradient(0, horizonY, 0, horizonY + (h - horizonY) * 0.42);
      sheenGrad.addColorStop(0, rgbStr(a.skyGlow, lerp(0.34, 0.24, day)));
      sheenGrad.addColorStop(0.45, rgbStr(a.skyHorizon, 0.14));
      sheenGrad.addColorStop(1, rgbStr(a.skyGlow, 0));
      b.fillStyle = sheenGrad;
      b.fillRect(0, horizonY, w, (h - horizonY) * 0.42);

      const drawFeatheredShadow = (cx, rx, ry, alpha) => {
        b.save();
        b.beginPath();
        b.rect(0, horizonY, w, ry + 2);
        b.clip();
        b.translate(cx, horizonY);
        b.scale(1, ry / rx);
        const g = b.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
        g.addColorStop(0, `rgba(4, 10, 18, ${alpha})`);
        g.addColorStop(0.55, `rgba(4, 10, 18, ${(alpha * 0.42).toFixed(3)})`);
        g.addColorStop(1, "rgba(4, 10, 18, 0)");
        b.fillStyle = g;
        b.beginPath();
        b.arc(0, 0, rx, 0, Math.PI * 2);
        b.fill();
        b.restore();
      };
      const aoScale = lerp(1.0, 0.55, day);
      drawFeatheredShadow(w * 0.16, w * 0.30, 26, 0.34 * aoScale);
      drawFeatheredShadow(w * 0.88, w * 0.22, 22, 0.30 * aoScale);
    }

    _drawStarfield(ctx, w, h, horizonY, a) {
      if (a.starAlpha <= 0.015) return;

      this._ensureStarfield(w, horizonY);
      const skyH = Math.ceil(horizonY + 2);

      ctx.save();
      // 1. Subtle Milky Way dust band (appears only during dark starlight & midnight hours — 1 draw call!)
      if (a.milkyWayAlpha > 0.01) {
        ctx.globalAlpha = a.milkyWayAlpha;
        ctx.drawImage(this._milkyWayCanvas, 0, 0, w, skyH);
      }

      // 2. Dense pre-baked crisp static starfield (~390 stars desktop / ~245 mobile — 1 draw call!)
      ctx.globalAlpha = a.starAlpha;
      ctx.drawImage(this._starfieldCanvas, 0, 0, w, skyH);

      // 3. Live twinkling hero & mid stars (zero ctx.arc / zero string allocations!)
      const minAlpha = this.isMobile ? 0.06 : 0.03;
      const t = this.time;
      for (let i = 0; i < this.twinkleStars.length; i++) {
        const s = this.twinkleStars[i];
        if (this.isMobile && !s.mobileKeep) continue;
        // Multi-frequency atmospheric scintillation
        const tw =
          0.58 +
          0.26 * Math.sin(t * s.speed + s.phase) +
          0.16 * Math.sin(t * s.speed2 + s.phase * 1.7);
        const ext = 1 - s.ny / 0.45;
        const alpha = a.starAlpha * s.brightness * tw * ext;
        if (alpha <= minAlpha) continue;

        const sx = s.nx * w;
        const sy = s.ny * h;

        if (s.isHero) {
          const haloR = (4.2 + s.size * 2.2) * (0.85 + 0.22 * tw);
          ctx.globalAlpha = alpha * 0.72;
          ctx.drawImage(
            s.warm ? this.starWarmSprite : this.starCoolSprite,
            sx - haloR,
            sy - haloR,
            haloR * 2,
            haloR * 2
          );
          // Subtle astronomical diffraction glint on the brightest 1st-magnitude stars in deep dark sky
          if (s.sparkle && a.starAlpha > 0.65 && !this.isMobile) {
            const spike = (3.4 + s.size * 1.8) * tw;
            ctx.globalAlpha = alpha * 0.34;
            ctx.fillStyle = s.color;
            ctx.fillRect(sx - spike, sy - 0.35, spike * 2, 0.7);
            ctx.fillRect(sx - 0.35, sy - spike, 0.7, spike * 2);
          }
        }

        ctx.globalAlpha = Math.min(1, alpha * 1.08);
        ctx.fillStyle = s.color;
        const sz = s.size;
        ctx.fillRect(sx - sz * 0.5, sy - sz * 0.5, sz, sz);
      }

      // 4. Occasional delicate shooting star across dark starry sky
      if (this.shootingStar && a.starAlpha > 0.4) {
        const st = this.shootingStar;
        const p = clamp(st.age / st.duration, 0, 1);
        const fade = Math.sin(p * Math.PI);
        const headX = (st.x0 + st.dx * p) * w;
        const headY = (st.y0 + st.dy * p) * h;
        const tailP = Math.max(0, p - 0.26);
        const tailX = (st.x0 + st.dx * tailP) * w;
        const tailY = (st.y0 + st.dy * tailP) * h;

        ctx.globalAlpha = fade * a.starAlpha * 0.78;
        ctx.strokeStyle = "#e8f2ff";
        ctx.lineWidth = 1.25;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(headX, headY);
        ctx.stroke();

        ctx.globalAlpha = fade * a.starAlpha * 0.95;
        ctx.drawImage(this.starCoolSprite, headX - 6, headY - 6, 12, 12);
      }

      ctx.restore();
    }

    _drawSun(ctx, sun, a) {
      if (!sun.visible || a.sunAlpha <= 0.015) return;
      // Soft atmospheric extinction right at the horizon edge
      const horizonFade = smoothstep((sun.elevation + 0.04) / 0.14);
      const vis = a.sunAlpha * horizonFade;
      if (vis <= 0.015) return;

      const scale = this.isMobile ? 0.84 : 1;
      const bloomR = lerp(148, 198, sun.warmth) * scale;
      const coreR = lerp(28, 35, sun.warmth) * scale;

      ctx.save();
      // Wide Mie atmospheric scattering bloom (warm amber-coral at sunrise/sunset, crisp gold-white at midday)
      if (sun.warmth > 0.04) {
        ctx.globalAlpha = vis * sun.warmth * 0.78;
        ctx.drawImage(this.sunWarmBloomSprite, sun.x - bloomR, sun.y - bloomR, bloomR * 2, bloomR * 2);
      }
      const dayBloom = 1 - sun.warmth * 0.65;
      if (dayBloom > 0.04) {
        ctx.globalAlpha = vis * dayBloom * 0.62;
        ctx.drawImage(this.sunDayBloomSprite, sun.x - bloomR * 0.95, sun.y - bloomR * 0.95, bloomR * 1.9, bloomR * 1.9);
      }

      // Luminous solar disc & soft corona
      ctx.globalAlpha = Math.min(1, vis * 0.98);
      ctx.drawImage(this.sunCoreSprite, sun.x - coreR, sun.y - coreR, coreR * 2, coreR * 2);
      ctx.restore();
    }

    _drawMoon(ctx, moon, a) {
      if (!moon.visible || a.moonAlpha <= 0.025) return;
      const horizonFade = smoothstep((moon.elevation + 0.04) / 0.15);
      const vis = a.moonAlpha * horizonFade;
      if (vis <= 0.02) return;

      ctx.save();
      ctx.globalAlpha = vis * 0.28;
      ctx.drawImage(this.moonHaloSprite, moon.x - 110, moon.y - 110, 220, 220);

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
        // Luminous sunlit crescent
        mCtx.globalCompositeOperation = "source-over";
        mCtx.fillStyle = rgbStr(a.moonColor);
        mCtx.beginPath();
        mCtx.arc(32, 32, 12.5, 0, Math.PI * 2);
        mCtx.fill();
        mCtx.globalCompositeOperation = "destination-out";
        mCtx.beginPath();
        mCtx.arc(37.6, 28.6, 11.1, 0, Math.PI * 2);
        mCtx.fill();
        // Faint realistic earthshine on the shadowed lunar disc
        mCtx.globalCompositeOperation = "destination-over";
        mCtx.fillStyle = rgbStr(a.moonColor, 0.09);
        mCtx.beginPath();
        mCtx.arc(32, 32, 12.2, 0, Math.PI * 2);
        mCtx.fill();
        mCtx.globalCompositeOperation = "source-over";
      }

      ctx.globalAlpha = vis * 0.94;
      ctx.drawImage(this._moonCanvas, moon.x - 32, moon.y - 32);
      ctx.restore();
    }

    _drawClouds(ctx, w, h, a, sun) {
      // Choose time-of-day cloud tint weights cleanly (zero gradients per frame!)
      const warmWeight = sun.visible
        ? sun.warmth * clamp(a.sunAlpha * 1.15, 0, 1)
        : clamp(1 - Math.abs(this.cycleHour - 19.3) / 1.4, 0, 0.45);
      const dayWeight = clamp(a.daylight - warmWeight * 0.65, 0, 1);
      const nightWeight = clamp(1 - dayWeight - warmWeight, 0, 1);

      ctx.save();
      for (const cl of this.clouds) {
        const cx = cl.nx * w;
        const cy = cl.ny * h;
        const cw = cl.w * w;
        const ch = cl.h * h;
        const baseAlpha = cl.alpha * a.cloudAlpha * 0.34;
        if (baseAlpha <= 0.008) continue;

        if (dayWeight > 0.04) {
          ctx.globalAlpha = baseAlpha * dayWeight * 1.05;
          ctx.drawImage(this.cloudDaySprite, cx - cw * 0.5, cy - ch, cw, ch * 2);
        }
        if (warmWeight > 0.04) {
          ctx.globalAlpha = baseAlpha * warmWeight * 1.15;
          ctx.drawImage(this.cloudWarmSprite, cx - cw * 0.5, cy - ch, cw, ch * 2);
        }
        if (nightWeight > 0.04) {
          ctx.globalAlpha = baseAlpha * nightWeight * 0.85;
          ctx.drawImage(this.cloudNightSprite, cx - cw * 0.5, cy - ch, cw, ch * 2);
        }
      }
      ctx.restore();
    }

    _drawCelestialReflectionPath(ctx, opts) {
      const {
        w,
        h,
        horizonY,
        x,
        y,
        elevation,
        strength,
        warmth,
        isSun,
        outerRgb,
        coreRgb,
        sparkleColor,
        sheenSprite,
        warmSheenSprite
      } = opts;
      if (strength <= 0.015) return;

      const waterH = h - horizonY;
      const mobileScale = this.isMobile ? 0.78 : 1;
      const t = this.time;

      // Realistic ridge clearance: dims softly if the orb is partially tucked behind a coastal hill
      const hillTopY = horizonY - this._hillElevAt(clamp(x / w, 0, 1)) * h;
      const ridgeClear = lerp(0.24, 1.0, smoothstep((hillTopY + 14 - y) / 34));
      const vis = strength * ridgeClear;
      if (vis <= 0.015) return;

      // Grazing Fresnel reflection stretches further across the ocean when sun/moon is low
      const lowFactor = clamp(1 - Math.max(0, elevation) * 0.9, 0, 1);
      const pathDepth = waterH * lerp(isSun ? 0.68 : 0.62, isSun ? 0.94 : 0.86, lowFactor);
      const horizonPoolW = lerp(isSun ? 120 : 88, isSun ? 210 : 138, lowFactor) * mobileScale;
      const columnW = lerp(isSun ? 132 : 96, isSun ? 230 : 152, lowFactor) * mobileScale;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, horizonY, w, waterH);
      ctx.clip();

      // Layer 1: Soft diffuse water-surface sheen anchored at the horizon (0 per-frame gradients!)
      const drawSheen = (sprite, alpha) => {
        if (!sprite || alpha <= 0.008) return;
        // Bright compressed entry pool right below the horizon line
        ctx.globalAlpha = Math.min(0.95, alpha * (isSun ? 0.62 : 0.46));
        ctx.drawImage(sprite, x - horizonPoolW * 0.5, horizonY - 22, horizonPoolW, 64 * mobileScale);
        // Elongated specular reflection cone stretching down the water
        ctx.globalAlpha = Math.min(0.95, alpha * (isSun ? 0.36 : 0.28));
        ctx.drawImage(sprite, x - columnW * 0.5, horizonY - pathDepth * 0.16, columnW, pathDepth * 1.12);
      };

      if (isSun && warmSheenSprite) {
        if (warmth > 0.04) drawSheen(warmSheenSprite, vis * warmth * 1.12);
        const dayShare = 1 - warmth * 0.62;
        if (dayShare > 0.04) drawSheen(sheenSprite, vis * dayShare * 0.92);
      } else {
        drawSheen(sheenSprite, vis * 0.95);
      }

      // Layer 2: Perspective-compressed undulating wave-crest ribbons (two-tone soft halo + bright core)
      const rows = this.isMobile ? (isSun ? 22 : 20) : (isSun ? 36 : 30);
      const maxConeHalfW = lerp(isSun ? 52 : 36, isSun ? 96 : 64, lowFactor) * mobileScale;
      const baseAlpha = vis * (isSun ? lerp(0.56, 0.78, warmth) : 0.46);
      const outerStroke = rgbStr(outerRgb, 1);
      const coreStroke = rgbStr(coreRgb, 1);

      ctx.lineCap = "round";
      for (let i = 0; i < rows; i++) {
        const u = (i + 0.35) / rows;
        const f = Math.pow(u, 1.72); // tightly packed near horizon, naturally spaced in foreground
        const ry = horizonY + 2 + f * pathDepth;
        if (ry > h - 6) break;

        // Traveling swell phase so glints roll organically toward the viewer
        const swellPhase = t * (isSun ? 1.35 : 0.95) - u * 11.5;
        const waveMod = 0.55 + 0.45 * Math.sin(swellPhase + i * 1.37);
        const shimmer = 0.62 + 0.38 * Math.sin(t * (isSun ? 2.2 : 1.5) + i * 2.41);
        const rowAlpha = baseAlpha * Math.pow(1 - u * 0.84, 1.25) * waveMod * shimmer;
        if (rowAlpha <= 0.015) continue;

        const coneHalf = (isSun ? 10 : 7) * mobileScale + Math.pow(f, 0.78) * maxConeHalfW;
        const drift =
          Math.sin(t * (isSun ? 0.95 : 0.72) + i * 1.18) * (2.5 + f * 16 * mobileScale) +
          Math.cos(i * 2.73 - t * 0.55) * (1.8 + f * 9 * mobileScale);
        const segW = coneHalf * lerp(0.92, 0.52, u) * (0.45 + 0.55 * Math.abs(Math.sin(t * 1.1 + i * 1.67)));
        const lw = (1.1 + f * (isSun ? 2.4 : 1.7)) * mobileScale;

        // Soft tinted water reflection ribbon
        ctx.globalAlpha = Math.min(0.92, rowAlpha * 0.72);
        ctx.strokeStyle = outerStroke;
        ctx.lineWidth = lw * 1.85;
        ctx.beginPath();
        ctx.moveTo(x + drift - segW * 0.62, ry);
        ctx.lineTo(x + drift + segW * 0.62, ry);
        ctx.stroke();

        // Crisp luminous inner wave-crest core
        ctx.globalAlpha = Math.min(0.96, rowAlpha * 0.95);
        ctx.strokeStyle = coreStroke;
        ctx.lineWidth = lw * 0.95;
        ctx.beginPath();
        ctx.moveTo(x + drift - segW * 0.34, ry);
        ctx.lineTo(x + drift + segW * 0.34, ry);
        ctx.stroke();

        // In mid-to-foreground water, add a realistic secondary offset wavelet broken by chop
        if (u > 0.26) {
          const side = i % 2 === 0 ? 1 : -1;
          const subOffset = side * (coneHalf * (0.34 + 0.38 * ((i * 0.618) % 1)));
          const subW = segW * (0.32 + 0.26 * Math.abs(Math.cos(t * 1.25 + i * 2.1)));
          const subAlpha = rowAlpha * 0.58;
          if (subAlpha > 0.02) {
            ctx.globalAlpha = subAlpha;
            ctx.strokeStyle = outerStroke;
            ctx.lineWidth = lw * 0.95;
            ctx.beginPath();
            ctx.moveTo(x + drift * 0.65 + subOffset - subW * 0.5, ry + 0.6);
            ctx.lineTo(x + drift * 0.65 + subOffset + subW * 0.5, ry + 0.6);
            ctx.stroke();
          }
        }
      }

      // Layer 3: Crisp specular wave-facet sparkles (brief diamond flashes catching mirror angle)
      const sparkleCount = this.isMobile ? (isSun ? 14 : 10) : (isSun ? 24 : 16);
      ctx.fillStyle = sparkleColor;
      for (let k = 0; k < sparkleCount; k++) {
        const frac = (k + 0.5) / sparkleCount;
        const depth = Math.pow(frac, 1.55);
        const sy = horizonY + 4 + depth * (pathDepth * 0.92);
        if (sy > h - 10) break;

        // Sharp specular flash curve so each sparkle glints briefly like a real ocean facet
        const glintPulse = Math.pow(0.5 + 0.5 * Math.sin(t * (isSun ? 2.9 : 1.9) + k * 2.618), 4.5);
        const spAlpha = vis * (isSun ? 0.92 : 0.72) * glintPulse * (1 - frac * 0.62);
        if (spAlpha <= 0.04) continue;

        const spread = (6 + Math.pow(depth, 0.8) * maxConeHalfW * 0.85);
        const lateral = Math.sin(k * 4.37 + t * 0.35) * spread;
        const sw = (2.4 + depth * (isSun ? 6.2 : 4.2)) * mobileScale;
        const sh = (1.0 + depth * 0.65) * mobileScale;
        ctx.globalAlpha = Math.min(1, spAlpha);
        ctx.fillRect(x + lateral - sw * 0.5, sy - sh * 0.5, sw, sh);
      }

      ctx.restore();
    }

    _drawCelestialWaterGlints(ctx, w, h, horizonY, a, sun, moon) {
      // 1. Realistic sunlight reflection path on the ocean tracking sun.x & solar elevation
      if (sun.visible && a.sunAlpha > 0.03) {
        const horizonFade = smoothstep((sun.elevation + 0.03) / 0.14);
        const sunStrength = a.sunAlpha * horizonFade;
        if (sunStrength > 0.015) {
          const outerRgb = lerpRgb(a.sunColor, [255, 198, 128], sun.warmth * 0.55);
          const coreRgb = lerpRgb([255, 253, 240], [255, 236, 192], sun.warmth * 0.65);
          this._drawCelestialReflectionPath(ctx, {
            w,
            h,
            horizonY,
            x: sun.x,
            y: sun.y,
            elevation: sun.elevation,
            strength: sunStrength,
            warmth: sun.warmth,
            isSun: true,
            outerRgb,
            coreRgb,
            sparkleColor: sun.warmth > 0.45 ? "#fff1d0" : "#ffffff",
            sheenSprite: this.sunDayWaterSprite,
            warmSheenSprite: this.sunWarmWaterSprite
          });
        }
      }

      // 2. Realistic silvery moonlight reflection path on dark water tracking moon.x & lunar elevation
      if (moon.visible && a.moonAlpha > 0.04) {
        const horizonFade = smoothstep((moon.elevation + 0.03) / 0.15);
        const moonStrength = a.moonAlpha * horizonFade;
        if (moonStrength > 0.02) {
          const outerRgb = lerpRgb(a.moonColor, [186, 208, 236], 0.35);
          const coreRgb = lerpRgb(a.moonColor, [255, 252, 244], 0.55);
          this._drawCelestialReflectionPath(ctx, {
            w,
            h,
            horizonY,
            x: moon.x,
            y: moon.y,
            elevation: moon.elevation,
            strength: moonStrength,
            warmth: 0,
            isSun: false,
            outerRgb,
            coreRgb,
            sparkleColor: "#f8f4e8",
            sheenSprite: this.moonWaterSprite,
            warmSheenSprite: null
          });
        }
      }

      // 3. Faint shimmering starlight pinpoints on calm midnight water
      if (a.starAlpha > 0.58) {
        const starReflVis = smoothstep((a.starAlpha - 0.58) / 0.35);
        const count = this.isMobile ? 10 : this.starReflections.length;
        ctx.save();
        for (let i = 0; i < count; i++) {
          const sr = this.starReflections[i];
          const flick = Math.pow(0.5 + 0.5 * Math.sin(this.time * sr.speed + sr.phase), 2);
          const alpha = starReflVis * flick * 0.24 * (1 - sr.depth * 0.55);
          if (alpha <= 0.03) continue;
          const rx = sr.nx * w + Math.sin(this.time * 1.1 + sr.phase) * 2.5;
          const ry = horizonY + 12 + sr.depth * (h - horizonY - 36);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = sr.warm ? "#fff0d2" : "#d4e8ff";
          ctx.fillRect(rx - 1.2, ry - 0.5, 2.4, 1);
        }
        ctx.restore();
      }
    }

    render() {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      const horizonY = this.getHorizonY();
      const a = this.currentAtmo;
      const sun = this._getSunArc(w, horizonY);
      const moon = this._getMoonArc(w, horizonY);

      // 1. Blit Cached Realistic Sky Dome (1x res, 1 draw call!)
      this._ensureSky(w, h, horizonY, a, sun);
      ctx.drawImage(this._skyCanvas, 0, 0, w, Math.ceil(horizonY + 4));

      // 2. Rich Starfield + Subtle Milky Way + Live Twinkling Hero Stars + Rare Shooting Star
      this._drawStarfield(ctx, w, h, horizonY, a);

      // 3. Realistic Sun & Crescent Moon moving along genuine arcs BEHIND the coastal hills
      this._drawSun(ctx, sun, a);
      this._drawMoon(ctx, moon, a);

      // 4. Soft Drifting Clouds catching sunrise/day/sunset/night light (cached sprites — 0 gradients)
      this._drawClouds(ctx, w, h, a, sun);

      // 5. Blit Cached Layered Hills + Small Coastal Town + Ocean Base (1 draw call!)
      this._ensureLandscape(w, h, horizonY, a);
      ctx.drawImage(this._landscapeCanvas, 0, 0, w, h);

      // 6. Animated Small-Town Cottage Lights, Dock Lamps & Sweeping Lighthouse Beam
      this._drawTownLightsAndLighthouse(ctx, w, h, horizonY, a);

      // 7. Dynamic Solar, Lunar & Starlight Specular Reflections on Water
      this._drawCelestialWaterGlints(ctx, w, h, horizonY, a, sun, moon);

      // Shimmering Broken Small-Town Water Reflections beneath Waterfront & Cottages
      this._drawTownWaterReflections(ctx, w, h, horizonY, a);

      // Subtle Moving Ocean Wave Facets catching sky light (single batched path!)
      ctx.save();
      ctx.strokeStyle = rgbStr(a.skyGlow, lerp(0.068, 0.14, a.daylight));
      ctx.lineWidth = 1;
      ctx.beginPath();
      const facetCount = this.isMobile ? 14 : this.waterFacets.length;
      for (let i = 0; i < facetCount; i++) {
        const wf = this.waterFacets[i];
        const y = horizonY + 10 + wf.depth * (h - horizonY - 20);
        const x = ((wf.fx * (w + 160) + this.time * wf.speed) % (w + 160)) - 80;
        const waveLen = wf.len * (0.65 + 0.35 * Math.sin(this.time * 0.6 + wf.phase));
        ctx.moveTo(x, y);
        ctx.lineTo(x + waveLen, y);
      }
      ctx.stroke();
      ctx.restore();

      // 7b. Small Background Boats (one moored/parked near jetty + one gliding continuously across the bay)
      this._drawBackgroundBoats(ctx, w, h, horizonY, a);

      // 8. Physical Ripples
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

      // 9. Witness Light Waves (cached warm glow sprite)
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

      // 10. Low Coastal Mist Band along Horizon (cached sprite — zero per-frame gradient!)
      if (a.mistAlpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = a.mistAlpha;
        ctx.drawImage(this.mistBandSprite, 0, horizonY - 48, w, 112);
        ctx.restore();
      }

      // 10b. Infinite stream of tiny distant lanterns fading away toward the horizon
      this._drawDistantLanterns(ctx, w, h, horizonY, a);

      // 11. Depth-Sorted Foreground Interactive Lanterns
      const sortedLanterns = [...this.lanterns].sort((aNode, bNode) => aNode.ny - bNode.ny);
      for (const lantern of sortedLanterns) {
        this._drawLantern(ctx, lantern, horizonY);
      }

      // 12. Rising Release Embers
      for (const em of this.embers) {
        ctx.fillStyle = `rgba(${em.color}, ${(em.life * 0.9).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(em.x, em.y, em.r * em.life, 0, Math.PI * 2);
        ctx.fill();
      }

      // 13. Soft Rain Streaks (single batched draw call!)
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

      // 14. Subtle Pier Pilings & Reeds Framing Foreground Corners
      this._drawPierFraming(ctx, w, h, a);

      // 15. Coastal Fireflies (cached warm sprite — zero gradients)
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

    _drawBackgroundBoats(ctx, w, h, horizonY, a) {
      const mobileScale = this.isMobile ? 0.76 : 1;
      const hullColor = rgbStr(lerpRgb(a.hillNear, [5, 10, 15], 0.52));
      const cabinColor = rgbStr(lerpRgb(a.hillNear, [10, 16, 23], 0.35));
      const lampVis = clamp(a.villageGlow * 0.95 + (1 - a.daylight) * 0.14, 0, 1);

      const drawSmallBoat = (boat, isMoving) => {
        const bx = boat.nx * w;
        const by = horizonY + boat.yOffset * mobileScale;
        const len = boat.len * mobileScale;
        const dir = isMoving ? boat.dir : 1;
        const bobY = Math.sin(this.time * (isMoving ? 1.55 : 1.05) + boat.phase) * (isMoving ? 0.65 : 0.85);
        const tilt = Math.sin(this.time * (isMoving ? 1.2 : 0.88) + boat.phase * 1.3) * (isMoving ? 0.018 : 0.028);

        ctx.save();

        // 1. Subtle water shadow & trailing V-wake (for the continuously moving boat)
        if (isMoving) {
          const wakeLen = len * 2.9;
          const sternX = bx - dir * (len * 0.48);
          ctx.lineCap = "round";
          ctx.strokeStyle = rgbStr(a.daylight > 0.4 ? a.skyGlow : a.moonColor, lerp(0.14, 0.24, a.daylight));
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sternX, by + 1.8);
          ctx.lineTo(sternX - dir * wakeLen, by + 3.6);
          ctx.moveTo(sternX, by + 1.4);
          ctx.lineTo(sternX - dir * (wakeLen * 0.78), by + 0.4);
          ctx.stroke();

          // Tiny delicate foam dashes dissolving behind the stern
          ctx.strokeStyle = rgbStr(a.skyGlow, lerp(0.12, 0.22, a.daylight));
          ctx.beginPath();
          for (let k = 1; k <= 3; k++) {
            const fx = sternX - dir * (k * len * 0.72 + ((this.time * 8) % (len * 0.65)));
            ctx.moveTo(fx, by + 1.8 + k * 0.4);
            ctx.lineTo(fx - dir * (4.5 - k), by + 1.8 + k * 0.4);
          }
          ctx.stroke();
        } else {
          // Soft mooring line connecting parked boat back toward the wooden harbor jetty
          const jettyTipX = w * 0.336;
          ctx.strokeStyle = "rgba(18, 28, 38, 0.55)";
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(jettyTipX, horizonY - 1);
          ctx.quadraticCurveTo((jettyTipX + bx) * 0.5, by + 1.8, bx - len * 0.42, by + bobY - 1.2);
          ctx.stroke();
        }

        // Faint shimmering vertical reflection of the boat's warm cabin lamp on dark water
        if (lampVis > 0.04) {
          const reflX = bx + dir * (isMoving ? len * 0.06 : -len * 0.08);
          ctx.lineCap = "round";
          for (let r = 0; r < 4; r++) {
            const rf = r / 4;
            const ry = by + 3.2 + r * 3.4 * mobileScale;
            const sway = Math.sin(this.time * 2.1 + r * 1.1 + boat.phase) * (0.9 + rf * 1.8);
            const segW = (2.8 + rf * 2.4) * mobileScale;
            ctx.strokeStyle = `rgba(250, 206, 132, ${(lampVis * (1 - rf) * 0.28).toFixed(2)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(reflX + sway - segW * 0.5, ry);
            ctx.lineTo(reflX + sway + segW * 0.5, ry);
            ctx.stroke();
          }
        }

        // 2. Miniature wooden hull, small cabin & warm light (zero gradients — uses cached warmLampSprite!)
        ctx.translate(bx, by + bobY);
        ctx.rotate(tilt);
        ctx.scale(dir, 1);

        // Gently curved wooden boat hull
        ctx.fillStyle = hullColor;
        ctx.beginPath();
        ctx.moveTo(-len * 0.5, -1.6 * mobileScale);
        ctx.quadraticCurveTo(0, -0.8 * mobileScale, len * 0.56, -2.5 * mobileScale); // subtle lifted bow
        ctx.lineTo(len * 0.4, 1.8 * mobileScale);
        ctx.lineTo(-len * 0.42, 1.8 * mobileScale);
        ctx.closePath();
        ctx.fill();

        // Tiny wheelhouse / cabin
        const cabW = len * 0.34;
        const cabH = 3.5 * mobileScale;
        const cabX = isMoving ? -len * 0.16 : -len * 0.24;
        ctx.fillStyle = cabinColor;
        ctx.fillRect(cabX, -1.4 * mobileScale - cabH, cabW, cabH);
        // Subtle cabin roof overhang
        ctx.fillRect(cabX - 0.8, -1.5 * mobileScale - cabH, cabW + 1.6, 1);

        // Slender mast / anchor pole
        const mastX = isMoving ? cabX + cabW * 0.45 : len * 0.08;
        const mastH = (isMoving ? 5.5 : 8.5) * mobileScale;
        ctx.fillStyle = hullColor;
        ctx.fillRect(mastX - 0.45, -1.5 * mobileScale - mastH, 0.9, mastH);

        if (lampVis > 0.04) {
          // Warm glowing miniature cabin window + tiny soft lamp halo
          const winX = cabX + cabW * 0.56;
          const winY = -1.4 * mobileScale - cabH * 0.55;
          ctx.globalAlpha = lampVis * 0.58;
          ctx.drawImage(this.warmLampSprite, winX - 6.5, winY - 6.5, 13, 13);
          ctx.globalAlpha = lampVis * 0.95;
          ctx.fillStyle = "#ffe5a8";
          ctx.fillRect(winX - 1.1, winY - 0.9, 2.2, 1.7);

          // Tiny masthead / maritime bow navigation pinpoint (subtle emerald starboard / ruby port!)
          const tipX = isMoving ? len * 0.48 : mastX;
          const tipY = isMoving ? -2.9 * mobileScale : -1.5 * mobileScale - mastH;
          const navSprite = isMoving
            ? (dir > 0 ? this.starboardLampSprite : this.portLampSprite)
            : this.warmLampSprite;
          ctx.globalAlpha = lampVis * 0.62;
          ctx.drawImage(navSprite, tipX - 5, tipY - 5, 10, 10);
          ctx.globalAlpha = lampVis * 0.95;
          ctx.fillStyle = isMoving ? (dir > 0 ? "#b8ffe0" : "#ffc2b8") : "#fff4d6";
          ctx.fillRect(tipX - 0.8, tipY - 0.8, 1.6, 1.6);
        }

        ctx.restore();
      };

      if (this.parkedBoat) drawSmallBoat(this.parkedBoat, false);
      if (this.movingBoat) drawSmallBoat(this.movingBoat, true);
    }

    _drawTownLightsAndLighthouse(ctx, w, h, horizonY, a) {
      // 1. Scattered Warm Small-Town Cottage Windows & Winding Hillside Lane Lamps
      const townHScale = Math.min(h, w * 0.92);
      if (a.villageGlow > 0.06) {
        ctx.save();
        for (const lt of this.townLights) {
          const lx = lt.nx * w;
          const ly = horizonY - lt.elev * townHScale;
          const flick = 0.84 + 0.16 * Math.sin(this.time * lt.speed + lt.phase);
          const alpha = a.villageGlow * lt.brightness * flick;

          // Subtle soft halo on hill lamps & brighter cottage panes (cached sprite — 0 gradients!)
          if (lt.isLamp || lt.brightness > 0.78) {
            const gR = lt.glowSize * (this.isMobile ? 0.82 : 1);
            ctx.globalAlpha = alpha * (lt.isLamp ? 0.46 : 0.26);
            ctx.drawImage(this.warmLampSprite, lx - gR, ly - gR, gR * 2, gR * 2);
          }

          ctx.globalAlpha = alpha * 0.94;
          ctx.fillStyle = `rgb(${lt.color})`;
          ctx.fillRect(lx - lt.w * 0.5, ly - lt.h * 0.5, lt.w, lt.h);
        }

        // 2. Cozy Harbor Seawall & Jetty Lamps (unevenly spaced like a real sleepy port)
        for (const lamp of this.dockLamps) {
          const lx = lamp.nx * w;
          const ly = horizonY - 2.6;
          const flick = 0.84 + 0.16 * Math.sin(this.time * 1.05 + lamp.phase);
          const alpha = a.villageGlow * lamp.strength * flick;

          ctx.globalAlpha = alpha * 0.72;
          ctx.drawImage(this.warmLampSprite, lx - 6.5, ly - 6.5, 13, 13);

          ctx.globalAlpha = alpha * 0.96;
          ctx.fillStyle = "#fff4d8";
          ctx.fillRect(lx - 1, ly - 1, 2, 2);
        }

        // Tiny ruby maritime harbor-entrance marker on the tip of the left wooden jetty
        const jx = w * 0.336;
        const jy = horizonY - 3.6;
        const jPulse = 0.72 + 0.28 * Math.sin(this.time * 1.9);
        ctx.globalAlpha = a.villageGlow * jPulse * 0.78;
        ctx.drawImage(this.portLampSprite, jx - 6, jy - 6, 12, 12);
        ctx.globalAlpha = a.villageGlow * 0.96;
        ctx.fillStyle = "#ff9c8e";
        ctx.fillRect(jx - 0.9, jy - 0.9, 1.8, 1.8);
        ctx.restore();
      }

      // 3. Sweeping Volumetric Lighthouse Beam & Glowing Glass Lantern Room
      const lhX = w * 0.775;
      const lhBaseY = horizonY - h * 0.023;
      const lhH = Math.max(19, h * 0.036);
      const lhTopY = lhBaseY - lhH;

      const sweepPhase = this.breathActive
        ? this.breathPhase
        : 0.5 + 0.5 * Math.sin(this.time * 0.42);
      const beamAlpha = a.lighthouseAlpha * (0.42 + 0.58 * sweepPhase);

      if (beamAlpha > 0.02) {
        ctx.save();
        const beamLen = w * 0.34;
        const spread = h * 0.068;
        const gradLeft = ctx.createLinearGradient(lhX, lhTopY, lhX - beamLen, lhTopY - spread * 0.3);
        gradLeft.addColorStop(0, `rgba(255, 232, 178, ${(beamAlpha * 0.68).toFixed(3)})`);
        gradLeft.addColorStop(0.55, `rgba(245, 212, 146, ${(beamAlpha * 0.16).toFixed(3)})`);
        gradLeft.addColorStop(1, "rgba(245, 212, 146, 0)");

        ctx.fillStyle = gradLeft;
        ctx.beginPath();
        ctx.moveTo(lhX, lhTopY);
        ctx.lineTo(lhX - beamLen, lhTopY - spread);
        ctx.lineTo(lhX - beamLen, lhTopY + spread * 0.42);
        ctx.closePath();
        ctx.fill();

        const gradRight = ctx.createLinearGradient(lhX, lhTopY, lhX + beamLen * 0.42, lhTopY - spread * 0.2);
        gradRight.addColorStop(0, `rgba(255, 232, 178, ${(beamAlpha * 0.36).toFixed(3)})`);
        gradRight.addColorStop(1, "rgba(245, 212, 146, 0)");
        ctx.fillStyle = gradRight;
        ctx.beginPath();
        ctx.moveTo(lhX, lhTopY);
        ctx.lineTo(lhX + beamLen * 0.42, lhTopY - spread * 0.42);
        ctx.lineTo(lhX + beamLen * 0.42, lhTopY + spread * 0.2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Warm glass lantern room core & subtle halo (only lit from dusk through dawn)
      const lhCoreVis = clamp(Math.max(a.lighthouseAlpha * 2.8, a.villageGlow * 0.9), 0, 1);
      if (lhCoreVis > 0.04) {
        ctx.save();
        ctx.globalAlpha = lhCoreVis * 0.85 * (0.55 + 0.45 * sweepPhase);
        ctx.drawImage(this.warmLampSprite, lhX - 15, lhTopY - 15, 30, 30);
        ctx.globalAlpha = lhCoreVis * 0.95;
        ctx.fillStyle = "#fff6de";
        ctx.fillRect(lhX - 1.4, lhTopY - 1, 2.8, 2.8);
        ctx.restore();
      }
    }

    _drawTownWaterReflections(ctx, w, h, horizonY, a) {
      if (a.villageGlow <= 0.05) return;
      ctx.save();
      ctx.lineCap = "round";

      // Soft warm coastal bounce on dark water directly under the village & hamlet (cached sprite, 0 gradients!)
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, horizonY, w, h - horizonY);
      ctx.clip();
      ctx.globalAlpha = a.villageGlow * 0.14;
      ctx.drawImage(this.warmLampSprite, w * -0.05, horizonY - h * 0.08, w * 0.42, h * 0.18);
      ctx.globalAlpha = a.villageGlow * 0.1;
      ctx.drawImage(this.warmLampSprite, w * 0.78, horizonY - h * 0.06, w * 0.26, h * 0.13);
      ctx.restore();

      // Delicate broken undulating water reflections beneath dock lamps & cottage windows
      for (let i = 0; i < this.dockLamps.length; i++) {
        const lamp = this.dockLamps[i];
        const lx = lamp.nx * w;
        const flick = 0.76 + 0.24 * Math.sin(this.time * 1.15 + lamp.phase);
        const depthSteps = this.isMobile ? 5 : 8;
        const maxLen = lamp.reflDepth * (h / 820);

        for (let s = 0; s < depthSteps; s++) {
          const sf = s / depthSteps;
          const ry = horizonY + 3 + Math.pow(sf, 1.25) * maxLen;
          const sway = Math.sin(this.time * 1.85 + s * 1.1 + lamp.phase) * (1.2 + sf * 3.8);
          const sw = (2.2 + sf * 4.4) * (0.65 + 0.35 * Math.sin(this.time * 2.3 + s + i));
          const segAlpha = a.villageGlow * lamp.strength * flick * (1 - sf) * (1 - sf) * 0.3;
          if (segAlpha <= 0.01) continue;

          ctx.strokeStyle = `rgba(${lamp.color}, ${segAlpha.toFixed(2)})`;
          ctx.lineWidth = 1.05 + sf * 0.45;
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
      const channelCenter = this.isMobile ? 0.5 : 0.53;

      ctx.save();
      ctx.lineCap = "round";

      for (let i = 0; i < this.distantLanterns.length; i++) {
        const d = this.distantLanterns[i];
        if (this.isMobile && !d.mobileKeep) continue;
        const p = 1 - d.dist; // 1 = bottom foreground water, 0 = vanishing horizon
        const fadeIn = smoothstep(d.dist / 0.06);
        const fadeOut = Math.pow(1 - smoothstep((d.dist - 0.2) / 0.8), 1.35);
        const flicker = 0.84 + 0.16 * Math.sin(this.time * d.flickerSpeed + d.phase);
        const alpha = fadeIn * fadeOut * flicker * searchDim * atmoVis * 0.86;
        if (alpha <= 0.015) continue;

        const y = horizonY + 2 + Math.pow(p, 2.05) * waterH * 1.03;
        const spread = (this.isMobile ? 0.18 : 0.14) + Math.pow(p, 0.74) * (this.isMobile ? 0.38 : 0.42);
        const sway = Math.sin(this.time * 0.48 + d.phase) * d.swayAmp * (0.4 + p);
        const nx = channelCenter + d.lane * spread + sway;
        if (nx < -0.02 || nx > 1.02) continue;
        const x = nx * w;

        const scale = (0.14 + Math.pow(p, 1.55) * 0.58) * d.size * (this.isMobile ? 0.92 : 1);
        const bodyW = Math.max(1.5, 11.5 * scale);
        const bodyH = Math.max(1.8, 13.5 * scale);

        // Cached radial glow sprite (ZERO createRadialGradient allocations per frame!)
        const dayGlow = lerp(1.0, 0.34, a.daylight);
        const glowR = Math.max(3.5, 17 * scale);
        const sprite = this.glowSprites[d.pigment.id] || this.warmLampSprite;
        ctx.globalAlpha = alpha * 0.58 * dayGlow;
        ctx.drawImage(sprite, x - glowR, y - bodyH * 0.4 - glowR, glowR * 2, glowR * 2);

        // Delicate water reflection beneath closer distant lanterns (ZERO linear gradients!)
        if (p > 0.26) {
          const reflH = (5 + p * 18) * d.size;
          ctx.globalAlpha = alpha * 0.26 * lerp(1.0, 0.55, a.daylight);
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
      const daylight = this.currentAtmo ? this.currentAtmo.daylight : 0;
      const dayGlow = lerp(1.0, 0.38, daylight);
      const depth = clamp((l.ny * h - horizonY) / (h - horizonY), 0.06, 1);
      const scale = (0.42 + depth * 0.85) * l.scaleOffset;

      const bobY = Math.sin(this.time * 1.35 + l.bobPhase) * (1.8 * scale);
      const tilt = Math.sin(this.time * 0.95 + l.bobPhase * 1.4) * 0.045;
      const launchLift = l.justLaunched ? (1 - l.enterProgress) * -28 : 0;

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

      // 1. Soft Shimmering Vertical Water Reflection (rich luminous column + zero-gradient ripple bands!)
      const reflLen = (46 + depth * 86) * scale * boost;
      ctx.globalAlpha = alpha * 0.35 * flicker * lerp(1.0, 0.52, daylight);
      ctx.drawImage(glowSprite, x - bodyW * 0.98, y + baseH * 0.15, bodyW * 1.96, reflLen * 1.08);

      const bands = this.isMobile
        ? Math.max(6, Math.round(8 * scale))
        : Math.max(8, Math.round(12 * scale));
      ctx.lineCap = "round";
      for (let b = 0; b < bands; b++) {
        const bf = b / bands;
        const ry = y + baseH * 0.9 + Math.pow(bf, 1.15) * reflLen;
        const waveShift = Math.sin(this.time * 2.0 + b * 0.9 + l.bobPhase) * (1.8 + bf * 5.2) * scale;
        const segW = bodyW * (0.86 - bf * 0.42) * (0.7 + 0.3 * Math.sin(this.time * 2.8 + b * 1.7));
        const segAlpha = (1 - bf) * (1 - bf) * 0.35 * flicker * Math.min(1.4, boost) * lerp(1.0, 0.62, daylight);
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
      const auraCoreAlpha = Math.min(0.86, (0.52 + (isSharedSpotlight ? 0.26 : 0)) * flicker * Math.min(1.55, boost) * dayGlow);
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

      // Pre-rendered 3D-shaded mulberry-paper lantern craft + subtle flickering candle core
      const craftSprite = this.lanternSprites[l.pigment.id];
      if (craftSprite) {
        const drawW = (80 / 2.2) * scale;
        const drawH = (96 / 2.2) * scale;
        const anchorY = (82 / 2.2) * scale;
        ctx.drawImage(craftSprite, -drawW * 0.5, -anchorY, drawW, drawH);
      }

      // Live flickering candle heart inside translucent mulberry paper
      const flameR = bodyW * 0.44 * flicker;
      ctx.globalAlpha = alpha * (0.48 + 0.34 * flicker) * lerp(1.0, 0.55, daylight);
      ctx.drawImage(this.coreSprite, -flameR, -bodyH * 0.4 - flameR, flameR * 2, flameR * 2);
      ctx.globalAlpha = alpha;

      if (!l.data.isCompanion) {
        ctx.fillStyle = "rgba(255, 248, 224, 0.82)";
        ctx.beginPath();
        ctx.arc(0, -bodyH - 4.2 * scale, 1.6 * scale, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    _drawPierFraming(ctx, w, h, a) {
      const woodColor = rgbStr(lerpRgb(a.waterDeep, [7, 11, 16], 0.72));
      const rimColor = rgbStr(lerpRgb(a.moonColor, a.skyHorizon, 0.55), 0.14);
      ctx.save();

      const pW = clamp(w * 0.016, 11, 20);
      const drawPiling = (px, ph, widthFactor = 1, moonLeft = true) => {
        const pw = pW * widthFactor;
        const py = h - ph;
        ctx.fillStyle = woodColor;
        ctx.fillRect(px, py, pw, ph + 4);
        // Subtle weathered rounded top cap & moonlit edge catch
        ctx.beginPath();
        ctx.ellipse(px + pw * 0.5, py, pw * 0.5, 2.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rimColor;
        ctx.fillRect(moonLeft ? px + pw - 1.5 : px, py + 1, 1.5, ph);
      };

      drawPiling(w * 0.022, 74, 1, true);
      drawPiling(w * 0.022 + pW * 1.85, 44, 0.76, true);
      drawPiling(w - w * 0.022 - pW, 68, 1, false);

      ctx.strokeStyle = woodColor;
      ctx.lineWidth = 1.5;
      const sway = Math.sin(this.time * 0.8) * 5;
      const reeds = [
        [w * 0.014, 90, -6],
        [w * 0.022, 110, 4],
        [w * 0.056, 66, 7],
        [w * 0.962, 84, -5],
        [w * 0.981, 104, -9]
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
