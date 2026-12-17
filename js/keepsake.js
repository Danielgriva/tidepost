/* Tidepost — High-Resolution Woodblock Keepsake Card Exporter (1200 x 1500 PNG)
 * Renders any lantern into a print-worthy twilight postcard on mulberry paper
 * so users can keep it or send it to someone they love.
 */

window.Tidepost = window.Tidepost || {};

(function () {
  const { PIGMENTS, RITUALS } = window.Tidepost;

  function pigmentById(id) {
    return PIGMENTS.find((p) => p.id === id) || PIGMENTS[0];
  }

  function wrapLines(ctx, text, maxWidth) {
    const paragraphs = String(text || "").split(/\n/);
    const lines = [];

    for (const para of paragraphs) {
      if (!para.trim()) {
        lines.push("");
        continue;
      }
      const words = para.split(/\s+/);
      let current = "";
      for (const word of words) {
        const test = current ? `${current} ${word}` : word;
        if (ctx.measureText(test).width <= maxWidth) {
          current = test;
        } else {
          if (current) lines.push(current);
          // Break single very long word safely
          if (ctx.measureText(word).width > maxWidth) {
            let chunk = "";
            for (const ch of word) {
              if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
                lines.push(chunk);
                chunk = ch;
              } else {
                chunk += ch;
              }
            }
            current = chunk;
          } else {
            current = word;
          }
        }
      }
      if (current) lines.push(current);
    }
    return lines;
  }

  function formatCardDate(iso) {
    if (!iso) return "Tidepost";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "Tidepost";
    return d.toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric"
    });
  }

  function renderKeepsakeCard(lantern) {
    const W = 1200;
    const H = 1500;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    const pigment = pigmentById(lantern.pigment);
    const ritual = RITUALS[lantern.ritual] || RITUALS.keep;

    // 1. Warm Mulberry Paper Background
    ctx.fillStyle = "#f3ece0";
    ctx.fillRect(0, 0, W, H);

    // Subtle paper warmth gradient
    const paperGrad = ctx.createLinearGradient(0, 0, W, H);
    paperGrad.addColorStop(0, "rgba(255, 250, 240, 0.35)");
    paperGrad.addColorStop(1, "rgba(218, 204, 180, 0.28)");
    ctx.fillStyle = paperGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle woodblock outer double frame
    ctx.strokeStyle = "rgba(29, 39, 48, 0.22)";
    ctx.lineWidth = 2;
    ctx.strokeRect(42, 42, W - 84, H - 84);
    ctx.strokeStyle = "rgba(29, 39, 48, 0.1)";
    ctx.lineWidth = 1;
    ctx.strokeRect(52, 52, W - 104, H - 104);

    // 2. Top Shin-Hanga Harbor Plate
    const plateX = 86;
    const plateY = 86;
    const plateW = W - 172;
    const plateH = 510;
    const plateHorizon = plateY + plateH * 0.47;

    ctx.save();
    ctx.beginPath();
    ctx.rect(plateX, plateY, plateW, plateH);
    ctx.clip();

    // Rich Blue-Hour Twilight Sky (indigo -> cobalt -> violet dusk -> coral-apricot afterglow)
    const sky = ctx.createLinearGradient(0, plateY, 0, plateHorizon);
    sky.addColorStop(0, "#0a1730");
    sky.addColorStop(0.46, "#19355c");
    sky.addColorStop(0.80, "#53486e");
    sky.addColorStop(1, "#c87d68");
    ctx.fillStyle = sky;
    ctx.fillRect(plateX, plateY, plateW, plateHorizon - plateY + 2);

    // Subtle stars
    let seed = 9182;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 48; i++) {
      const sx = plateX + rand() * plateW;
      const sy = plateY + rand() * (plateHorizon - plateY) * 0.82;
      const sr = 0.8 + rand() * 1.4;
      ctx.fillStyle = `rgba(250, 240, 218, ${(0.25 + rand() * 0.55).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // True luminous crescent moon (offscreen cutout so no dark circle sits inside halo)
    const mx = plateX + plateW * 0.22;
    const my = plateY + 102;
    const mHalo = ctx.createRadialGradient(mx, my, 4, mx, my, 96);
    mHalo.addColorStop(0, "rgba(246, 236, 212, 0.28)");
    mHalo.addColorStop(0.4, "rgba(246, 236, 212, 0.08)");
    mHalo.addColorStop(1, "rgba(246, 236, 212, 0)");
    ctx.fillStyle = mHalo;
    ctx.beginPath();
    ctx.arc(mx, my, 96, 0, Math.PI * 2);
    ctx.fill();

    const moonCut = document.createElement("canvas");
    moonCut.width = 72;
    moonCut.height = 72;
    const mCtx = moonCut.getContext("2d");
    mCtx.fillStyle = "#f6ecd4";
    mCtx.beginPath();
    mCtx.arc(36, 36, 15, 0, Math.PI * 2);
    mCtx.fill();
    mCtx.globalCompositeOperation = "destination-out";
    mCtx.beginPath();
    mCtx.arc(43, 32, 13.4, 0, Math.PI * 2);
    mCtx.fill();
    ctx.drawImage(moonCut, mx - 36, my - 36);

    // Soft warm coastal mist glow behind small seaside town
    const leftGlow = ctx.createRadialGradient(
      plateX + plateW * 0.14,
      plateHorizon - 6,
      8,
      plateX + plateW * 0.14,
      plateHorizon - 6,
      plateW * 0.24
    );
    leftGlow.addColorStop(0, "rgba(240, 178, 108, 0.16)");
    leftGlow.addColorStop(0.55, "rgba(210, 142, 94, 0.05)");
    leftGlow.addColorStop(1, "rgba(210, 142, 94, 0)");
    ctx.fillStyle = leftGlow;
    ctx.fillRect(plateX, plateHorizon - 140, plateW * 0.44, 142);

    // Far hazy mountain ridge (aerial perspective)
    ctx.fillStyle = "#1c2c3c";
    ctx.beginPath();
    ctx.moveTo(plateX, plateHorizon + 1);
    ctx.lineTo(plateX, plateHorizon - 64);
    ctx.bezierCurveTo(
      plateX + plateW * 0.14,
      plateHorizon - 92,
      plateX + plateW * 0.28,
      plateHorizon - 42,
      plateX + plateW * 0.47,
      plateHorizon + 1
    );
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(plateX + plateW * 0.67, plateHorizon + 1);
    ctx.bezierCurveTo(
      plateX + plateW * 0.79,
      plateHorizon - 48,
      plateX + plateW * 0.90,
      plateHorizon - 72,
      plateX + plateW,
      plateHorizon - 46
    );
    ctx.lineTo(plateX + plateW, plateHorizon + 1);
    ctx.closePath();
    ctx.fill();

    // Mid wooded coastal headlands with organic pine-crest silhouette (tapers smoothly to sea!)
    ctx.fillStyle = "#101e2c";
    ctx.beginPath();
    ctx.moveTo(plateX, plateHorizon + 1);
    for (let i = 0; i <= 56; i++) {
      const nx = (i / 56) * 0.45;
      const t = nx / 0.45;
      const taper = Math.pow(Math.cos(t * Math.PI * 0.5), 1.35);
      const shoulder = Math.sin(t * Math.PI) * 20;
      const elev = Math.max(0, taper * 52 + shoulder * taper) + Math.sin(nx * 220) * 1.6 * taper;
      ctx.lineTo(plateX + nx * plateW, Math.min(plateHorizon + 1, plateHorizon - elev));
    }
    ctx.lineTo(plateX + plateW * 0.45, plateHorizon + 1);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(plateX + plateW * 0.69, plateHorizon + 1);
    for (let i = 0; i <= 36; i++) {
      const nx = 0.69 + (i / 36) * 0.31;
      const t = (nx - 0.69) / 0.31;
      const taper = Math.pow(Math.sin(t * Math.PI * 0.5), 1.35);
      const shoulder = Math.sin(t * Math.PI) * 16;
      const elev = Math.max(0, taper * 46 + shoulder * taper) + Math.cos(nx * 240) * 1.5 * taper;
      ctx.lineTo(plateX + nx * plateW, Math.min(plateHorizon + 1, plateHorizon - elev));
    }
    ctx.lineTo(plateX + plateW, plateHorizon + 1);
    ctx.closePath();
    ctx.fill();

    // Small Coastal Town Grounded on Layered Hillside Terraces (ZERO floating houses!)
    const villageSpecs = [
      // Tier 2 (Upper slope)
      { tier: 2, nx: 0.036, nw: 0.016, nh: 10, roof: "gable", elev: 28, tone: 0 },
      { tier: 2, nx: 0.072, nw: 0.017, nh: 11, roof: "hip", elev: 30, tone: 1 },
      { tier: 2, nx: 0.112, nw: 0.016, nh: 10, roof: "gable", elev: 27, tone: 2 },
      // Tier 1 (Mid hillside lane)
      { tier: 1, nx: 0.018, nw: 0.018, nh: 12, roof: "gable", elev: 14, tone: 2 },
      { tier: 1, nx: 0.048, nw: 0.019, nh: 13, roof: "hip", elev: 17, tone: 0 },
      { tier: 1, nx: 0.076, nw: 0.020, nh: 14, roof: "gable", elev: 19, tone: 1 },
      { tier: 1, nx: 0.105, nw: 0.018, nh: 15, roof: "chapel", elev: 20, tone: 3 },
      { tier: 1, nx: 0.132, nw: 0.019, nh: 13, roof: "gable", elev: 17, tone: 0 },
      { tier: 1, nx: 0.160, nw: 0.018, nh: 11, roof: "hip", elev: 13, tone: 2 },
      { tier: 1, nx: 0.192, nw: 0.016, nh: 10, roof: "gable", elev: 9, tone: 1 },
      { tier: 1, nx: 0.888, nw: 0.016, nh: 10, roof: "gable", elev: 12, tone: 1 },
      { tier: 1, nx: 0.928, nw: 0.016, nh: 10, roof: "hip", elev: 12, tone: 0 },
      // Tier 0 (Waterfront cottages solidly on stone seawall)
      { tier: 0, nx: 0.012, nw: 0.020, nh: 12, roof: "gable", elev: 1, tone: 1 },
      { tier: 0, nx: 0.036, nw: 0.018, nh: 14, roof: "gable", elev: 1, tone: 0 },
      { tier: 0, nx: 0.058, nw: 0.022, nh: 11, roof: "shed", elev: 1, tone: 2 },
      { tier: 0, nx: 0.084, nw: 0.020, nh: 15, roof: "gable", elev: 1, tone: 3 },
      { tier: 0, nx: 0.108, nw: 0.019, nh: 13, roof: "hip", elev: 1, tone: 0 },
      { tier: 0, nx: 0.131, nw: 0.023, nh: 16, roof: "gable", elev: 1, tone: 1 },
      { tier: 0, nx: 0.158, nw: 0.018, nh: 12, roof: "gable", elev: 1, tone: 2 },
      { tier: 0, nx: 0.181, nw: 0.021, nh: 14, roof: "hip", elev: 1, tone: 0 },
      { tier: 0, nx: 0.207, nw: 0.019, nh: 11, roof: "shed", elev: 1, tone: 1 },
      { tier: 0, nx: 0.231, nw: 0.018, nh: 12, roof: "gable", elev: 1, tone: 3 },
      { tier: 0, nx: 0.255, nw: 0.017, nh: 10, roof: "hip", elev: 1, tone: 2 },
      { tier: 0, nx: 0.836, nw: 0.018, nh: 10, roof: "gable", elev: 1, tone: 0 },
      { tier: 0, nx: 0.858, nw: 0.020, nh: 12, roof: "gable", elev: 1, tone: 2 },
      { tier: 0, nx: 0.882, nw: 0.019, nh: 11, roof: "hip", elev: 1, tone: 1 },
      { tier: 0, nx: 0.905, nw: 0.021, nh: 13, roof: "gable", elev: 1, tone: 3 },
      { tier: 0, nx: 0.930, nw: 0.019, nh: 11, roof: "shed", elev: 1, tone: 0 },
      { tier: 0, nx: 0.954, nw: 0.018, nh: 11, roof: "gable", elev: 1, tone: 1 }
    ];

    const cardWalls = ["#252e44", "#322e3e", "#223447", "#363642"];
    const cardRoofs = ["#151422", "#1e1620", "#0f1927"];
    const winTones = ["255, 214, 142", "255, 232, 178", "245, 186, 114", "255, 242, 214"];

    const drawCardHouse = (hSpec) => {
      const bx = plateX + hSpec.nx * plateW;
      const bw = hSpec.nw * plateW;
      const bh = hSpec.nh;
      const terraceY = plateHorizon - hSpec.elev;
      const wallTop = terraceY - bh;
      const footY = Math.min(plateHorizon + 2, terraceY + bh * 1.4 + 8);
      const roofH = hSpec.roof === "chapel" ? bh * 0.82 : hSpec.roof === "shed" ? bh * 0.3 : bh * 0.46;

      ctx.fillStyle = cardWalls[hSpec.tone % cardWalls.length];
      ctx.fillRect(bx, wallTop, bw, footY - wallTop);
      ctx.fillStyle = "rgba(6, 12, 20, 0.24)";
      ctx.fillRect(bx + bw * 0.68, wallTop, bw * 0.32, footY - wallTop);

      ctx.fillStyle = cardRoofs[hSpec.tone % cardRoofs.length];
      ctx.beginPath();
      if (hSpec.roof === "gable") {
        ctx.moveTo(bx - 1, wallTop + 1);
        ctx.lineTo(bx + bw * 0.5, wallTop - roofH);
        ctx.lineTo(bx + bw + 1, wallTop + 1);
      } else if (hSpec.roof === "hip") {
        ctx.moveTo(bx - 1, wallTop + 1);
        ctx.lineTo(bx + bw * 0.22, wallTop - roofH);
        ctx.lineTo(bx + bw * 0.78, wallTop - roofH);
        ctx.lineTo(bx + bw + 1, wallTop + 1);
      } else if (hSpec.roof === "chapel") {
        ctx.moveTo(bx - 1, wallTop + 1);
        ctx.lineTo(bx + bw * 0.36, wallTop - roofH * 0.45);
        ctx.lineTo(bx + bw * 0.5, wallTop - roofH * 1.45);
        ctx.lineTo(bx + bw * 0.64, wallTop - roofH * 0.45);
        ctx.lineTo(bx + bw + 1, wallTop + 1);
      } else {
        ctx.moveTo(bx - 1, wallTop - roofH);
        ctx.lineTo(bx + bw + 1, wallTop + 1);
        ctx.lineTo(bx - 1, wallTop + 1);
      }
      ctx.closePath();
      ctx.fill();

      const wins = rand() < 0.35 ? 1 : 2;
      for (let k = 0; k < wins; k++) {
        if (rand() < 0.14) continue;
        const wx = bx + bw * (wins === 1 ? 0.5 : k === 0 ? 0.32 : 0.68);
        const wy = wallTop + bh * (0.36 + rand() * 0.34);
        const tone = winTones[Math.floor(rand() * winTones.length)];
        ctx.fillStyle = `rgba(${tone}, ${(0.65 + rand() * 0.32).toFixed(2)})`;
        ctx.fillRect(wx - 1.1, wy - 1.1, 2.2, 2.2);
      }
    };

    // Tier 2 -> Solid Mid Slope -> Tier 1 -> Solid Lower Slope -> Tier 0
    for (const h of villageSpecs) if (h.tier === 2) drawCardHouse(h);
    ctx.fillStyle = "#122136";
    ctx.beginPath();
    ctx.moveTo(plateX, plateHorizon + 1);
    ctx.lineTo(plateX, plateHorizon - 24);
    ctx.bezierCurveTo(plateX + plateW * 0.09, plateHorizon - 31, plateX + plateW * 0.19, plateHorizon - 20, plateX + plateW * 0.31, plateHorizon + 1);
    ctx.closePath();
    ctx.fill();

    for (const h of villageSpecs) if (h.tier === 1) drawCardHouse(h);
    ctx.fillStyle = "#0e1a2c";
    ctx.beginPath();
    ctx.moveTo(plateX, plateHorizon + 1);
    ctx.lineTo(plateX, plateHorizon - 14);
    ctx.bezierCurveTo(plateX + plateW * 0.10, plateHorizon - 19, plateX + plateW * 0.21, plateHorizon - 10, plateX + plateW * 0.32, plateHorizon + 1);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(plateX + plateW * 0.82, plateHorizon + 1);
    ctx.bezierCurveTo(plateX + plateW * 0.90, plateHorizon - 13, plateX + plateW * 0.96, plateHorizon - 13, plateX + plateW, plateHorizon - 10);
    ctx.lineTo(plateX + plateW, plateHorizon + 1);
    ctx.closePath();
    ctx.fill();

    for (const h of villageSpecs) if (h.tier === 0) drawCardHouse(h);

    // Stone seawall, wooden breakwater jetty & tiny moored fishing boats
    ctx.fillStyle = "#09131d";
    ctx.fillRect(plateX, plateHorizon - 2.5, plateW * 0.295, 4);
    ctx.fillRect(plateX + plateW * 0.293, plateHorizon - 1.5, plateW * 0.036, 2.4);

    // Subtle Headland Stone Lighthouse + Volumetric Beam
    const lhX = plateX + plateW * 0.775;
    const lhBaseY = plateHorizon - 14;
    const lhTopY = lhBaseY - 26;

    const beam = ctx.createLinearGradient(lhX, lhTopY, lhX - plateW * 0.32, lhTopY - 24);
    beam.addColorStop(0, "rgba(255, 232, 178, 0.26)");
    beam.addColorStop(0.6, "rgba(245, 212, 146, 0.06)");
    beam.addColorStop(1, "rgba(245, 212, 146, 0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(lhX, lhTopY);
    ctx.lineTo(lhX - plateW * 0.32, lhTopY - 38);
    ctx.lineTo(lhX - plateW * 0.32, lhTopY + 16);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#0e1a26";
    ctx.beginPath();
    ctx.moveTo(lhX - 4, lhBaseY + 3);
    ctx.lineTo(lhX - 2.4, lhTopY + 3);
    ctx.lineTo(lhX + 2.4, lhTopY + 3);
    ctx.lineTo(lhX + 4, lhBaseY + 3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#08121b";
    ctx.fillRect(lhX - 3.8, lhTopY + 2, 7.6, 1.6);
    ctx.beginPath();
    ctx.moveTo(lhX - 2.8, lhTopY - 1.2);
    ctx.lineTo(lhX, lhTopY - 4.6);
    ctx.lineTo(lhX + 2.8, lhTopY - 1.2);
    ctx.closePath();
    ctx.fill();

    const lhHalo = ctx.createRadialGradient(lhX, lhTopY, 0.5, lhX, lhTopY, 16);
    lhHalo.addColorStop(0, "rgba(255, 240, 198, 0.85)");
    lhHalo.addColorStop(0.4, "rgba(242, 186, 94, 0.24)");
    lhHalo.addColorStop(1, "rgba(242, 186, 94, 0)");
    ctx.fillStyle = lhHalo;
    ctx.beginPath();
    ctx.arc(lhX, lhTopY, 16, 0, Math.PI * 2);
    ctx.fill();

    // Unevenly spaced cozy harbor dock lamps
    const promLamps = [0.025, 0.062, 0.104, 0.145, 0.186, 0.232, 0.278, 0.848, 0.892, 0.934, 0.968];
    for (const nx of promLamps) {
      const px = plateX + nx * plateW;
      const py = plateHorizon - 2.2;
      const g = ctx.createRadialGradient(px, py, 0.5, px, py, 7);
      g.addColorStop(0, "rgba(250, 206, 128, 0.72)");
      g.addColorStop(1, "rgba(250, 206, 128, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Water
    const water = ctx.createLinearGradient(0, plateHorizon, 0, plateY + plateH);
    water.addColorStop(0, "#152a3d");
    water.addColorStop(0.5, "#0d1b29");
    water.addColorStop(1, "#08121b");
    ctx.fillStyle = water;
    ctx.fillRect(plateX, plateHorizon, plateW, plateY + plateH - plateHorizon);

    // Feathered City Lights Water Reflections (clipped below horizon)
    ctx.save();
    ctx.beginPath();
    ctx.rect(plateX, plateHorizon, plateW, plateY + plateH - plateHorizon);
    ctx.clip();

    const drawCardShoreGlow = (cx, rx, ry, alpha) => {
      ctx.save();
      ctx.translate(cx, plateHorizon);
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
    drawCardShoreGlow(plateX + plateW * 0.14, plateW * 0.22, 85, 0.22);
    drawCardShoreGlow(plateX + plateW * 0.91, plateW * 0.14, 62, 0.16);

    ctx.lineCap = "round";
    for (const nx of promLamps) {
      const px = plateX + nx * plateW;
      const maxLen = nx < 0.3 ? 46 : 28;
      for (let s = 0; s < 7; s++) {
        const sf = s / 7;
        const ry = plateHorizon + 5 + Math.pow(sf, 1.2) * maxLen;
        const sw = 3.5 + sf * 5.5;
        ctx.strokeStyle = `rgba(248, 198, 116, ${((1 - sf) * (1 - sf) * 0.3).toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(px - sw * 0.5, ry);
        ctx.lineTo(px + sw * 0.5, ry);
        ctx.stroke();
      }
    }

    // Two small background boats: one parked beside the jetty, one gliding across the distant cove
    const drawCardBoat = (bx, by, len, isMoving) => {
      ctx.save();
      if (isMoving) {
        ctx.strokeStyle = "rgba(240, 232, 212, 0.16)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(bx - len * 0.48, by + 1.8);
        ctx.lineTo(bx - len * 3.1, by + 3.8);
        ctx.moveTo(bx - len * 0.48, by + 1.4);
        ctx.lineTo(bx - len * 2.4, by + 0.5);
        ctx.stroke();
      }
      ctx.fillStyle = "#08121b";
      ctx.beginPath();
      ctx.moveTo(bx - len * 0.5, by - 1.6);
      ctx.quadraticCurveTo(bx, by - 0.8, bx + len * 0.56, by - 2.6);
      ctx.lineTo(bx + len * 0.4, by + 1.9);
      ctx.lineTo(bx - len * 0.42, by + 1.9);
      ctx.closePath();
      ctx.fill();
      const cabW = len * 0.34;
      const cabH = 3.8;
      const cabX = bx - len * 0.18;
      ctx.fillStyle = "#0d1a26";
      ctx.fillRect(cabX, by - 1.4 - cabH, cabW, cabH);
      ctx.fillStyle = "#ffe5a8";
      ctx.fillRect(cabX + cabW * 0.45, by - 1.4 - cabH * 0.65, 2.2, 1.8);
      const bHalo = ctx.createRadialGradient(cabX + cabW * 0.55, by - 1.4 - cabH * 0.55, 0.4, cabX + cabW * 0.55, by - 1.4 - cabH * 0.55, 7);
      bHalo.addColorStop(0, "rgba(255, 224, 150, 0.62)");
      bHalo.addColorStop(1, "rgba(255, 224, 150, 0)");
      ctx.fillStyle = bHalo;
      ctx.beginPath();
      ctx.arc(cabX + cabW * 0.55, by - 1.4 - cabH * 0.55, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    drawCardBoat(plateX + plateW * 0.346, plateHorizon + 8, 17, false);
    drawCardBoat(plateX + plateW * 0.61, plateHorizon + 16, 16, true);

    // Stream of Tiny Distant Fading Lanterns stretching toward the horizon
    const waterH = plateY + plateH - plateHorizon;
    const distantTones = [
      { paper: "#ffd26e", glow: "255, 184, 68" },
      { paper: "#ff8666", glow: "252, 114, 74" },
      { paper: "#ffa3ba", glow: "255, 136, 170" },
      { paper: "#ffa556", glow: "255, 148, 58" },
      { paper: "#8ce8c6", glow: "102, 224, 184" },
      { paper: "#8ac8ff", glow: "110, 184, 255" },
      { paper: "#e39cd2", glow: "224, 134, 202" },
      { paper: "#f7ecd6", glow: "244, 226, 186" }
    ];
    for (let i = 0; i < 64; i++) {
      const dist = 0.08 + (i / 64) * 0.88; // 0 = closer, 1 = vanishing horizon
      const p = 1 - dist;
      const lane = (rand() - 0.5) * 2;
      const spread = 0.16 + Math.pow(p, 0.8) * 0.36;
      const dlx = plateX + (0.52 + lane * spread) * plateW;
      const dly = plateHorizon + 3 + Math.pow(p, 2.2) * waterH * 0.58;
      // Leave calm breathing room right behind the hero lantern
      if (Math.hypot(dlx - (plateX + plateW * 0.5), dly - (plateY + plateH * 0.72)) < 96) continue;

      const fade = Math.pow(p, 1.15) * (0.45 + rand() * 0.45);
      const tone = distantTones[i % distantTones.length];
      const sc = 0.18 + Math.pow(p, 1.35) * 0.55;
      const bw = Math.max(1.8, 11 * sc);
      const bh = Math.max(2.2, 13 * sc);

      const dg = ctx.createRadialGradient(dlx, dly - bh * 0.4, 0.4, dlx, dly - bh * 0.4, Math.max(5, 18 * sc));
      dg.addColorStop(0, `rgba(${tone.glow}, ${(fade * 0.58).toFixed(3)})`);
      dg.addColorStop(1, `rgba(${tone.glow}, 0)`);
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.arc(dlx, dly - bh * 0.4, Math.max(5, 18 * sc), 0, Math.PI * 2);
      ctx.fill();

      if (p > 0.28) {
        const rg = ctx.createLinearGradient(dlx, dly + 1, dlx, dly + 1 + 18 * p);
        rg.addColorStop(0, `rgba(${tone.glow}, ${(fade * 0.32).toFixed(3)})`);
        rg.addColorStop(1, `rgba(${tone.glow}, 0)`);
        ctx.strokeStyle = rg;
        ctx.lineWidth = Math.max(1, bw * 0.55);
        ctx.beginPath();
        ctx.moveTo(dlx, dly + 1);
        ctx.lineTo(dlx, dly + 1 + 18 * p);
        ctx.stroke();
      }

      ctx.globalAlpha = fade;
      ctx.fillStyle = tone.paper;
      ctx.fillRect(dlx - bw * 0.5, dly - bh, bw, bh);
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // Center Floating Lantern Illustration
    const lx = plateX + plateW * 0.5;
    const ly = plateY + plateH * 0.72;

    // Soft liquid shimmer column + reflection bands
    const softRefl = ctx.createLinearGradient(lx, ly + 8, lx, ly + 150);
    softRefl.addColorStop(0, `rgba(${pigment.reflection}, 0.26)`);
    softRefl.addColorStop(0.55, `rgba(${pigment.reflection}, 0.08)`);
    softRefl.addColorStop(1, `rgba(${pigment.reflection}, 0)`);
    ctx.fillStyle = softRefl;
    ctx.beginPath();
    ctx.ellipse(lx, ly + 74, 34, 70, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineCap = "round";
    for (let i = 0; i < 16; i++) {
      const f = i / 16;
      const ry = ly + 12 + Math.pow(f, 1.15) * 126;
      const sw = 48 * (1 - f * 0.48) * (0.78 + 0.22 * Math.sin(i * 1.5));
      const sx = lx + Math.sin(i * 0.95) * (3 + f * 7);
      const rg = ctx.createLinearGradient(sx - sw * 0.5, ry, sx + sw * 0.5, ry);
      rg.addColorStop(0, `rgba(${pigment.reflection}, 0)`);
      rg.addColorStop(0.5, `rgba(${pigment.reflection}, ${((1 - f) * (1 - f) * 0.42).toFixed(3)})`);
      rg.addColorStop(1, `rgba(${pigment.reflection}, 0)`);
      ctx.strokeStyle = rg;
      ctx.lineWidth = Math.max(2, 4.2 - f * 1.6);
      ctx.beginPath();
      ctx.moveTo(sx - sw * 0.5, ry);
      ctx.lineTo(sx + sw * 0.5, ry);
      ctx.stroke();
    }

    // Ripple ellipses
    ctx.strokeStyle = `rgba(${pigment.reflection}, 0.28)`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(lx, ly + 4, 52, 12, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(${pigment.reflection}, 0.14)`;
    ctx.beginPath();
    ctx.ellipse(lx, ly + 4, 88, 20, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Warm halo
    const aura = ctx.createRadialGradient(lx, ly - 32, 6, lx, ly - 32, 130);
    aura.addColorStop(0, `rgba(${pigment.glow}, 0.55)`);
    aura.addColorStop(0.45, `rgba(${pigment.glow}, 0.16)`);
    aura.addColorStop(1, `rgba(${pigment.glow}, 0)`);
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(lx, ly - 32, 130, 0, Math.PI * 2);
    ctx.fill();

    // Raft base
    ctx.fillStyle = "#162028";
    ctx.beginPath();
    ctx.moveTo(lx - 32, ly - 4);
    ctx.lineTo(lx + 32, ly - 4);
    ctx.lineTo(lx + 26, ly + 7);
    ctx.lineTo(lx - 26, ly + 7);
    ctx.closePath();
    ctx.fill();

    // Lantern paper box
    const bodyGrad = ctx.createRadialGradient(lx, ly - 30, 4, lx, ly - 34, 48);
    bodyGrad.addColorStop(0, pigment.core);
    bodyGrad.addColorStop(0.55, pigment.paper);
    bodyGrad.addColorStop(1, pigment.paperEdge);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(lx - 26, ly - 3);
    ctx.lineTo(lx - 23, ly - 66);
    ctx.lineTo(lx + 23, ly - 66);
    ctx.lineTo(lx + 26, ly - 3);
    ctx.closePath();
    ctx.fill();

    // Bamboo ribs
    ctx.strokeStyle = "rgba(24, 30, 36, 0.34)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(lx - 26, ly - 3);
    ctx.lineTo(lx - 23, ly - 66);
    ctx.lineTo(lx + 23, ly - 66);
    ctx.lineTo(lx + 26, ly - 3);
    ctx.moveTo(lx - 9, ly - 3);
    ctx.lineTo(lx - 8, ly - 66);
    ctx.moveTo(lx + 9, ly - 3);
    ctx.lineTo(lx + 8, ly - 66);
    ctx.stroke();

    ctx.restore();

    // Plate border hairline
    ctx.strokeStyle = "rgba(29, 39, 48, 0.25)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(plateX, plateY, plateW, plateH);

    // 3. Lower Letterpress Inscription Area
    const contentX = 110;
    const contentW = W - 220;
    let cursorY = plateY + plateH + 74;

    // Ritual stamp dot + label
    ctx.fillStyle = ritual.stampColor;
    ctx.beginPath();
    ctx.arc(contentX + 7, cursorY - 6, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#4a5966";
    ctx.font = '600 22px "Karla", "Segoe UI", sans-serif';
    ctx.fillText(ritual.badge, contentX + 24, cursorY);

    cursorY += 56;

    // Recipient line (if present)
    if (lantern.recipient && lantern.recipient.trim()) {
      ctx.fillStyle = "#a14027";
      ctx.font = '500 30px "Shippori Mincho", Georgia, serif';
      ctx.fillText(lantern.recipient.trim(), contentX, cursorY);
      cursorY += 54;
    }

    // Main inscription (dynamically sized cleanly for messages up to 1000 chars)
    const message = (lantern.message || "").trim();
    const len = message.length;
    const fontSize =
      len > 720 ? 21 : len > 460 ? 25 : len > 280 ? 29 : len > 150 ? 34 : 40;
    const lineMult = len > 720 ? 1.38 : len > 460 ? 1.44 : len > 280 ? 1.5 : 1.6;
    const lineHeight = Math.round(fontSize * lineMult);
    ctx.fillStyle = "#1d2730";
    ctx.font = `400 ${fontSize}px "Shippori Mincho", Georgia, serif`;

    const lines = wrapLines(ctx, message, contentW);
    const footerReserve = lantern.song && lantern.song.title ? 248 : 190;
    const maxLines = Math.max(1, Math.floor((H - footerReserve - cursorY) / lineHeight));
    const displayLines = lines.slice(0, maxLines);
    if (lines.length > maxLines && displayLines.length > 0) {
      const last = displayLines[displayLines.length - 1];
      displayLines[displayLines.length - 1] = `${last.replace(/\s+\S*$/, "")}…`;
    }
    displayLines.forEach((line, i) => {
      ctx.fillText(line, contentX, cursorY + i * lineHeight);
    });

    // 4. Footer Colophon (plus subtle song dedication & lyric line if attached)
    const footerY = H - 118;
    if (lantern.song && lantern.song.title) {
      const songLine = lantern.song.artist
        ? `♪ ${lantern.song.title} — ${lantern.song.artist}`
        : `♪ ${lantern.song.title}`;
      if (lantern.song.lyric && lantern.song.lyric.trim()) {
        ctx.fillStyle = "#4a5966";
        ctx.font = 'italic 400 22px "Shippori Mincho", Georgia, serif';
        ctx.fillText(`“${lantern.song.lyric.trim().slice(0, 74)}”`, contentX, footerY - 94);
      }
      ctx.fillStyle = "#5f6f7d";
      ctx.font = '500 21px "Karla", "Segoe UI", sans-serif';
      ctx.fillText(songLine.slice(0, 74), contentX, footerY - 60);
    }

    ctx.strokeStyle = "rgba(29, 39, 48, 0.14)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(contentX, footerY - 36);
    ctx.lineTo(W - contentX, footerY - 36);
    ctx.stroke();

    ctx.fillStyle = "#5f6f7d";
    ctx.font = '500 22px "Karla", "Segoe UI", sans-serif';
    ctx.fillText(
      lantern.isCompanion ? lantern.stamp : formatCardDate(lantern.createdAt),
      contentX,
      footerY
    );

    ctx.textAlign = "right";
    ctx.fillStyle = "#1d2730";
    ctx.font = '500 26px "Shippori Mincho", Georgia, serif';
    ctx.fillText("Tidepost", W - contentX, footerY);
    ctx.textAlign = "left";

    return canvas;
  }

  function downloadKeepsakeCard(lantern) {
    const canvas = renderKeepsakeCard(lantern);
    const dateSlug = lantern.createdAt
      ? new Date(lantern.createdAt).toISOString().slice(0, 10)
      : "keepsake";
    const filename = `tidepost-${lantern.ritual || "lantern"}-${dateSlug}.png`;

    if (canvas.toBlob) {
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      }, "image/png");
    } else {
      const link = document.createElement("a");
      link.href = canvas.toDataURL("image/png");
      link.download = filename;
      link.click();
    }
  }

  window.Tidepost.Keepsake = {
    renderKeepsakeCard,
    downloadKeepsakeCard
  };
})();
