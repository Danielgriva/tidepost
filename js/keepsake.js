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

    // Headlands
    ctx.fillStyle = "#0e1c29";
    ctx.beginPath();
    ctx.moveTo(plateX, plateHorizon + 1);
    ctx.lineTo(plateX, plateHorizon - 54);
    ctx.bezierCurveTo(
      plateX + plateW * 0.14,
      plateHorizon - 72,
      plateX + plateW * 0.26,
      plateHorizon - 18,
      plateX + plateW * 0.42,
      plateHorizon + 1
    );
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(plateX + plateW * 0.68, plateHorizon + 1);
    ctx.bezierCurveTo(
      plateX + plateW * 0.8,
      plateHorizon - 42,
      plateX + plateW * 0.9,
      plateHorizon - 60,
      plateX + plateW,
      plateHorizon - 38
    );
    ctx.lineTo(plateX + plateW, plateHorizon + 1);
    ctx.closePath();
    ctx.fill();

    // Water
    const water = ctx.createLinearGradient(0, plateHorizon, 0, plateY + plateH);
    water.addColorStop(0, "#152a3d");
    water.addColorStop(0.5, "#0d1b29");
    water.addColorStop(1, "#08121b");
    ctx.fillStyle = water;
    ctx.fillRect(plateX, plateHorizon, plateW, plateY + plateH - plateHorizon);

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
