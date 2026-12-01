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

    // Sky
    const sky = ctx.createLinearGradient(0, plateY, 0, plateHorizon);
    sky.addColorStop(0, "#0b1724");
    sky.addColorStop(0.6, "#172d42");
    sky.addColorStop(0.9, "#3d4d5c");
    sky.addColorStop(1, "#856a5e");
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

    // Soft urban nightglow behind coastal skyline
    const leftGlow = ctx.createRadialGradient(
      plateX + plateW * 0.16,
      plateHorizon - 4,
      10,
      plateX + plateW * 0.16,
      plateHorizon - 4,
      plateW * 0.25
    );
    leftGlow.addColorStop(0, "rgba(242, 178, 102, 0.22)");
    leftGlow.addColorStop(0.55, "rgba(218, 142, 92, 0.08)");
    leftGlow.addColorStop(1, "rgba(218, 142, 92, 0)");
    ctx.fillStyle = leftGlow;
    ctx.fillRect(plateX, plateHorizon - 140, plateW * 0.45, 142);

    // Far coastal headlands
    ctx.fillStyle = "#101e2c";
    ctx.beginPath();
    ctx.moveTo(plateX, plateHorizon + 1);
    ctx.lineTo(plateX, plateHorizon - 58);
    ctx.bezierCurveTo(
      plateX + plateW * 0.14,
      plateHorizon - 78,
      plateX + plateW * 0.27,
      plateHorizon - 20,
      plateX + plateW * 0.43,
      plateHorizon + 1
    );
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(plateX + plateW * 0.67, plateHorizon + 1);
    ctx.bezierCurveTo(
      plateX + plateW * 0.79,
      plateHorizon - 42,
      plateX + plateW * 0.9,
      plateHorizon - 62,
      plateX + plateW,
      plateHorizon - 38
    );
    ctx.lineTo(plateX + plateW, plateHorizon + 1);
    ctx.closePath();
    ctx.fill();

    // Distant Coastal City Skyline Buildings & Glowing Windows
    const skylineSpecs = [
      { nx: 0.015, nw: 0.024, nh: 28, spire: false },
      { nx: 0.039, nw: 0.020, nh: 44, spire: false },
      { nx: 0.059, nw: 0.028, nh: 34, spire: false },
      { nx: 0.087, nw: 0.022, nh: 64, spire: true },
      { nx: 0.109, nw: 0.021, nh: 48, spire: false },
      { nx: 0.130, nw: 0.026, nh: 78, spire: true },
      { nx: 0.156, nw: 0.020, nh: 54, spire: false },
      { nx: 0.176, nw: 0.026, nh: 66, spire: false },
      { nx: 0.202, nw: 0.022, nh: 42, spire: false },
      { nx: 0.224, nw: 0.024, nh: 52, spire: false },
      { nx: 0.248, nw: 0.019, nh: 32, spire: false },
      { nx: 0.267, nw: 0.021, nh: 24, spire: false },
      // Far right coastal town past the lighthouse
      { nx: 0.825, nw: 0.020, nh: 24, spire: false },
      { nx: 0.845, nw: 0.023, nh: 36, spire: false },
      { nx: 0.868, nw: 0.021, nh: 44, spire: true },
      { nx: 0.889, nw: 0.024, nh: 30, spire: false },
      { nx: 0.913, nw: 0.022, nh: 40, spire: false },
      { nx: 0.935, nw: 0.025, nh: 28, spire: false },
      { nx: 0.960, nw: 0.024, nh: 22, spire: false }
    ];

    const winTones = ["255, 224, 162", "248, 200, 126", "255, 240, 208", "238, 176, 118"];
    for (const b of skylineSpecs) {
      const bx = plateX + b.nx * plateW;
      const bw = b.nw * plateW;
      const bh = b.nh;
      const by = plateHorizon - bh + 2;

      ctx.fillStyle = "#0b1622";
      ctx.fillRect(bx, by, bw, bh);

      if (b.spire) {
        const sx = bx + bw * 0.5;
        ctx.strokeStyle = "#0a141e";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(sx, by);
        ctx.lineTo(sx, by - 11);
        ctx.stroke();

        ctx.fillStyle = "rgba(235, 112, 92, 0.82)";
        ctx.beginPath();
        ctx.arc(sx, by - 11.5, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      const cols = Math.max(2, Math.round(bw / 6));
      const rows = Math.max(3, Math.round(bh / 7));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rand() < 0.4) {
            const wx = bx + 3 + ((c + 0.5) / cols) * Math.max(4, bw - 6);
            const wy = by + 4 + ((r + 0.5) / rows) * Math.max(4, bh - 8);
            ctx.fillStyle = `rgba(${winTones[Math.floor(rand() * winTones.length)]}, ${(0.55 + rand() * 0.4).toFixed(2)})`;
            ctx.fillRect(wx - 1.1, wy - 1.1, 2.2, 2.2);
          }
        }
      }
    }

    // Subtle Headland Lighthouse + Volumetric Beam
    const lhX = plateX + plateW * 0.775;
    const lhBaseY = plateHorizon - 14;
    const lhTopY = lhBaseY - 24;

    const beam = ctx.createLinearGradient(lhX, lhTopY, lhX - plateW * 0.32, lhTopY - 24);
    beam.addColorStop(0, "rgba(255, 232, 178, 0.28)");
    beam.addColorStop(0.6, "rgba(245, 212, 146, 0.07)");
    beam.addColorStop(1, "rgba(245, 212, 146, 0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(lhX, lhTopY);
    ctx.lineTo(lhX - plateW * 0.32, lhTopY - 40);
    ctx.lineTo(lhX - plateW * 0.32, lhTopY + 18);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#0a151f";
    ctx.beginPath();
    ctx.moveTo(lhX - 3.6, lhBaseY + 3);
    ctx.lineTo(lhX - 2, lhTopY);
    ctx.lineTo(lhX + 2, lhTopY);
    ctx.lineTo(lhX + 3.6, lhBaseY + 3);
    ctx.closePath();
    ctx.fill();

    const lhHalo = ctx.createRadialGradient(lhX, lhTopY, 0.5, lhX, lhTopY, 16);
    lhHalo.addColorStop(0, "rgba(255, 240, 198, 0.85)");
    lhHalo.addColorStop(0.4, "rgba(242, 186, 94, 0.25)");
    lhHalo.addColorStop(1, "rgba(242, 186, 94, 0)");
    ctx.fillStyle = lhHalo;
    ctx.beginPath();
    ctx.arc(lhX, lhTopY, 16, 0, Math.PI * 2);
    ctx.fill();

    // Waterfront Promenade Lamps
    const promLamps = [];
    for (let x = 0.02; x <= 0.29; x += 0.022) promLamps.push(x);
    for (let x = 0.82; x <= 0.98; x += 0.025) promLamps.push(x);
    for (const nx of promLamps) {
      const px = plateX + nx * plateW;
      const py = plateHorizon - 2;
      const g = ctx.createRadialGradient(px, py, 0.5, px, py, 7);
      g.addColorStop(0, "rgba(250, 206, 128, 0.78)");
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

    // Stream of Tiny Distant Fading Lanterns stretching toward the horizon
    const waterH = plateY + plateH - plateHorizon;
    const distantTones = [
      { paper: "#f5cd82", glow: "242, 176, 78" },
      { paper: "#ec9575", glow: "234, 126, 82" },
      { paper: "#efe8d8", glow: "235, 222, 192" },
      { paper: "#b5d6c2", glow: "152, 210, 178" }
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

    // Main inscription (dynamically sized slightly for very long notes)
    const message = (lantern.message || "").trim();
    const fontSize = message.length > 260 ? 31 : message.length > 150 ? 35 : 40;
    const lineHeight = Math.round(fontSize * 1.62);
    ctx.fillStyle = "#1d2730";
    ctx.font = `400 ${fontSize}px "Shippori Mincho", Georgia, serif`;

    const lines = wrapLines(ctx, message, contentW);
    const maxLines = Math.floor((H - 190 - cursorY) / lineHeight);
    lines.slice(0, Math.max(1, maxLines)).forEach((line, i) => {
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
