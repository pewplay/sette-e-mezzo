// ================================================================
//  Carte italiane (40 carte) disegnate da codice.
//  card = { v: 1..10, s: 0..3 }  semi: 0 denari (coins), 1 coppe (cups),
//  2 spade (swords), 3 bastoni (clubs). 8 = fante, 9 = cavallo, 10 = re.
// ================================================================
(function () {
  'use strict';
  const SUIT_NAMES = ['Coins', 'Cups', 'Swords', 'Clubs'];
  const FIG = { 8: 'Jack', 9: 'Knight', 10: 'King' };
  const SUIT_COL = ['#c9961a', '#c0392b', '#2f6db5', '#2e8b4a'];

  function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

  // simbolo del seme centrato in (x, y), alto circa size
  function symbol(c, s, x, y, size) {
    c.save(); c.translate(x, y); const k = size / 100; c.scale(k, k);
    if (s === 0) { // moneta
      c.beginPath(); c.arc(0, 0, 44, 0, 7); c.fillStyle = '#e8b923'; c.fill();
      c.lineWidth = 6; c.strokeStyle = '#a8740d'; c.stroke();
      c.beginPath(); c.arc(0, 0, 28, 0, 7); c.strokeStyle = '#c48c12'; c.lineWidth = 5; c.stroke();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; c.beginPath(); c.arc(Math.cos(a) * 36, Math.sin(a) * 36, 3.5, 0, 7); c.fillStyle = '#a8740d'; c.fill(); }
      c.beginPath(); c.arc(0, 0, 11, 0, 7); c.fillStyle = '#c0392b'; c.fill();
    } else if (s === 1) { // coppa
      c.fillStyle = '#c0392b';
      c.beginPath(); c.moveTo(-34, -40); c.lineTo(34, -40); c.quadraticCurveTo(34, 2, 0, 8); c.quadraticCurveTo(-34, 2, -34, -40); c.fill();
      c.fillStyle = '#e8b923'; c.fillRect(-36, -46, 72, 9);
      c.fillStyle = '#a8740d'; c.fillRect(-6, 6, 12, 22);
      c.fillStyle = '#e8b923'; c.beginPath(); c.ellipse(0, 36, 26, 9, 0, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.ellipse(-14, -24, 6, 12, -0.3, 0, 7); c.fill();
    } else if (s === 2) { // spada
      c.rotate(-0.55);
      c.fillStyle = '#cfd8e3'; c.beginPath(); c.moveTo(-7, -30); c.lineTo(7, -30); c.lineTo(5, 44); c.lineTo(0, 54); c.lineTo(-5, 44); c.closePath(); c.fill();
      c.strokeStyle = '#7d8a99'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -28); c.lineTo(0, 46); c.stroke();
      c.fillStyle = '#2f6db5'; c.fillRect(-26, -38, 52, 10);
      c.fillStyle = '#8a5a2b'; c.fillRect(-5, -60, 10, 22);
      c.fillStyle = '#e8b923'; c.beginPath(); c.arc(0, -63, 7, 0, 7); c.fill();
    } else { // bastone
      c.rotate(0.5);
      c.fillStyle = '#7a4a1f'; c.beginPath(); c.moveTo(-9, -54); c.quadraticCurveTo(0, -60, 9, -54); c.lineTo(13, 54); c.quadraticCurveTo(0, 60, -13, 54); c.closePath(); c.fill();
      c.fillStyle = '#2e8b4a';
      for (const [dx, dy] of [[-12, -30], [13, -8], [-14, 16], [12, 36]]) { c.beginPath(); c.ellipse(dx, dy, 9, 5, dx > 0 ? 0.6 : -0.6, 0, 7); c.fill(); }
    }
    c.restore();
  }

  const LAYOUT = {
    1: [[0.5, 0.5, 1.6]], 2: [[0.5, 0.3], [0.5, 0.7]], 3: [[0.5, 0.22], [0.5, 0.5], [0.5, 0.78]],
    4: [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]], 5: [[0.3, 0.27], [0.7, 0.27], [0.5, 0.5], [0.3, 0.73], [0.7, 0.73]],
    6: [[0.3, 0.24], [0.7, 0.24], [0.3, 0.5], [0.7, 0.5], [0.3, 0.76], [0.7, 0.76]],
    7: [[0.3, 0.22], [0.7, 0.22], [0.5, 0.37], [0.3, 0.52], [0.7, 0.52], [0.3, 0.78], [0.7, 0.78]],
  };

  const INK = '#2a2018', SKIN = '#f2cfae', GOLD = '#e2b13c';
  // figura intera (fante, cavallo, re) nel riquadro fw×fh con origine in (0,0)
  function figure(c, v, s, fw, fh) {
    const col = SUIT_COL[s], alt = ['#2f6db5', '#c8a02a', '#c0392b', '#c0392b'][s];
    c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = INK; c.lineWidth = Math.max(0.7, fw * 0.016);
    const cx = fw * 0.5;
    const path = (pts, fill) => { c.beginPath(); c.moveTo(pts[0][0] * fw, pts[0][1] * fh); for (const p of pts.slice(1)) c.lineTo(p[0] * fw, p[1] * fh); c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); } c.stroke(); };
    if (v === 9) {
      // cavallo
      const hc = '#f4efe4';
      c.beginPath(); c.ellipse(fw * 0.5, fh * 0.66, fw * 0.32, fh * 0.11, 0, 0, Math.PI * 2); c.fillStyle = hc; c.fill(); c.stroke();
      for (const lx of [0.27, 0.37, 0.62, 0.72]) { c.beginPath(); c.moveTo(lx * fw, fh * 0.72); c.lineTo((lx + (lx < 0.5 ? -0.03 : 0.03)) * fw, fh * 0.95); c.lineWidth = Math.max(1.5, fw * 0.05); c.strokeStyle = INK; c.stroke(); c.lineWidth = Math.max(0.9, fw * 0.035); c.strokeStyle = hc; c.stroke(); }
      c.strokeStyle = INK; c.lineWidth = Math.max(0.7, fw * 0.016);
      path([[0.74, 0.62], [0.86, 0.42], [0.95, 0.44], [0.97, 0.5], [0.88, 0.52], [0.82, 0.66]], hc);
      c.beginPath(); c.moveTo(0.83 * fw, 0.43 * fh); c.quadraticCurveTo(0.76 * fw, 0.5 * fh, 0.72 * fw, 0.58 * fh); c.strokeStyle = '#7a4a1f'; c.lineWidth = Math.max(1, fw * 0.03); c.stroke();
      c.strokeStyle = INK; c.lineWidth = Math.max(0.7, fw * 0.016);
      c.beginPath(); c.moveTo(0.18 * fw, 0.62 * fh); c.quadraticCurveTo(0.08 * fw, 0.72 * fh, 0.12 * fw, 0.84 * fh); c.stroke();
      // gualdrappa
      path([[0.32, 0.56], [0.66, 0.56], [0.62, 0.76], [0.36, 0.76]], col);
      // cavaliere
      path([[0.42, 0.56], [0.58, 0.56], [0.56, 0.36], [0.44, 0.36]], alt);
      path([[0.44, 0.6], [0.4, 0.78], [0.45, 0.78], [0.5, 0.6]], col);
      c.beginPath(); c.arc(cx, fh * 0.3, fw * 0.08, 0, Math.PI * 2); c.fillStyle = SKIN; c.fill(); c.stroke();
      path([[0.4, 0.27], [0.6, 0.27], [0.55, 0.19], [0.45, 0.19]], col);
      symbol(c, s, fw * 0.25, fh * 0.32, fw * 0.28);
      return;
    }
    const king = v === 10;
    // gambe e scarpe
    path([[0.4, 0.74], [0.47, 0.74], [0.46, 0.95], [0.38, 0.95]], king ? col : alt);
    path([[0.53, 0.74], [0.6, 0.74], [0.62, 0.95], [0.54, 0.95]], king ? col : alt);
    // mantello
    if (king) path([[0.26, 0.3], [0.74, 0.3], [0.86, 0.9], [0.14, 0.9]], alt);
    // tunica
    path([[0.36, 0.3], [0.64, 0.3], [0.7, 0.76], [0.3, 0.76]], col);
    c.fillStyle = GOLD; c.fillRect(0.33 * fw, 0.52 * fh, 0.34 * fw, 0.035 * fh); c.strokeRect(0.33 * fw, 0.52 * fh, 0.34 * fw, 0.035 * fh);
    for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(cx, (0.36 + k * 0.05) * fh, fw * 0.018, 0, Math.PI * 2); c.fillStyle = GOLD; c.fill(); }
    // braccio con il simbolo
    path([[0.62, 0.32], [0.72, 0.36], [0.76, 0.5], [0.7, 0.52], [0.66, 0.4]], col);
    c.beginPath(); c.arc(0.74 * fw, 0.53 * fh, fw * 0.035, 0, Math.PI * 2); c.fillStyle = SKIN; c.fill(); c.stroke();
    symbol(c, s, fw * 0.76, fh * (s === 2 || s === 3 ? 0.44 : 0.62), fw * 0.34);
    // testa
    c.beginPath(); c.ellipse(cx, fh * 0.2, fw * 0.09, fh * 0.065, 0, 0, Math.PI * 2); c.fillStyle = king ? '#e9e3d6' : '#8a5a2b'; c.fill();
    c.beginPath(); c.ellipse(cx, fh * 0.215, fw * 0.075, fh * 0.055, 0, 0, Math.PI * 2); c.fillStyle = SKIN; c.fill(); c.stroke();
    c.fillStyle = INK; c.beginPath(); c.arc(cx - fw * 0.028, fh * 0.21, Math.max(0.5, fw * 0.011), 0, 7); c.arc(cx + fw * 0.028, fh * 0.21, Math.max(0.5, fw * 0.011), 0, 7); c.fill();
    if (king) { c.beginPath(); c.moveTo(cx - fw * 0.07, fh * 0.225); c.quadraticCurveTo(cx, fh * 0.32, cx + fw * 0.07, fh * 0.225); c.quadraticCurveTo(cx, fh * 0.255, cx - fw * 0.07, fh * 0.225); c.fillStyle = '#e9e3d6'; c.fill(); c.stroke(); }
    if (king) path([[0.41, 0.17], [0.41, 0.1], [0.45, 0.13], [0.5, 0.08], [0.55, 0.13], [0.59, 0.1], [0.59, 0.17]], GOLD);
    else path([[0.4, 0.17], [0.6, 0.17], [0.62, 0.13], [0.5, 0.1], [0.38, 0.13]], alt);
  }

  function face(c, x, y, w, h, card, hl) {
    const r = w * 0.08;
    c.save();
    c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = w * 0.09; c.shadowOffsetY = w * 0.035;
    rr(c, x, y, w, h, r); c.fillStyle = '#fbf6e9'; c.fill();
    c.restore();
    /* paper tint from code (no external art helper) */
    c.save(); rr(c, x, y, w, h, r); c.clip();
    var pg = c.createLinearGradient(x, y, x + w, y + h);
    pg.addColorStop(0, '#fcf6e6'); pg.addColorStop(1, '#f3e8cf');
    c.fillStyle = pg; c.fillRect(x, y, w, h); c.restore();
    rr(c, x + 0.5, y + 0.5, w - 1, h - 1, r); c.strokeStyle = 'rgba(60,50,30,.28)'; c.lineWidth = 1; c.stroke();
    // numero nell'angolo
    c.fillStyle = SUIT_COL[card.s];
    c.font = `900 ${Math.max(10, w * 0.22)}px Georgia, "Times New Roman", serif`;
    c.textAlign = 'left'; c.textBaseline = 'top';
    c.fillText(String(card.v), x + w * 0.08, y + w * 0.06);
    const small = h < 64;
    if (card.v <= 7) {
      if (small) symbol(c, card.s, x + w * 0.56, y + h * 0.6, w * 0.5);
      else for (const [px, py, sc] of LAYOUT[card.v]) symbol(c, card.s, x + px * w, y + h * (0.12 + py * 0.8), w * (sc ? 0.46 : card.v > 4 ? 0.25 : 0.29));
    } else {
      const fx = x + w * 0.12, fy = y + h * (small ? 0.24 : 0.17), fw = w * 0.76, fh = h * (small ? 0.7 : 0.7);
      c.save();
      rr(c, fx, fy, fw, fh, w * 0.04); c.clip();
      const g = c.createLinearGradient(fx, fy, fx, fy + fh); g.addColorStop(0, '#f7ecd2'); g.addColorStop(1, '#ecd9ac');
      c.fillStyle = g; c.fillRect(fx, fy, fw, fh);
      c.translate(fx, fy); figure(c, card.v, card.s, fw, fh);
      c.restore();
      rr(c, fx, fy, fw, fh, w * 0.04); c.strokeStyle = SUIT_COL[card.s]; c.lineWidth = Math.max(1, w * 0.02); c.stroke();
      if (!small) { c.fillStyle = SUIT_COL[card.s]; c.font = `italic 700 ${Math.max(8, w * 0.11)}px Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(FIG[card.v], x + w / 2, y + h * 0.935); }
    }
    if (hl) {
      rr(c, x - 1, y - 1, w + 2, h + 2, r);
      c.lineWidth = Math.max(2.5, w * 0.05);
      c.strokeStyle = hl === 'sel' ? '#ffb400' : hl === 'take' ? '#2fd47a' : '#5ab8ff';
      c.stroke();
    }
  }

  function back(c, x, y, w, h, color) {
    const r = w * 0.08, col = color || '#1f4f9a';
    c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = w * 0.09; c.shadowOffsetY = w * 0.035;
    rr(c, x, y, w, h, r); c.fillStyle = '#fbf6e9'; c.fill(); c.restore();
    rr(c, x + 0.5, y + 0.5, w - 1, h - 1, r); c.strokeStyle = 'rgba(60,50,30,.28)'; c.lineWidth = 1; c.stroke();
    const m = w * 0.07;
    c.save(); rr(c, x + m, y + m, w - 2 * m, h - 2 * m, r * 0.5); c.clip();
    c.fillStyle = col; c.fillRect(x, y, w, h);
    // motivo a scaglie
    c.strokeStyle = 'rgba(232,185,35,.5)'; c.lineWidth = Math.max(0.6, w * 0.012);
    const st = Math.max(5, w * 0.12);
    for (let yy = y; yy < y + h + st; yy += st * 0.5) {
      const off = (Math.round((yy - y) / (st * 0.5)) % 2) * st * 0.5;
      for (let xx = x - st + off; xx < x + w + st; xx += st) { c.beginPath(); c.arc(xx, yy, st * 0.5, 0, Math.PI); c.stroke(); }
    }
    c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = Math.max(1, w * 0.02);
    rr(c, x + w * 0.12, y + w * 0.12, w * 0.76, h - w * 0.24, r * 0.4); c.stroke();
    if (h > 50) { c.fillStyle = col; c.beginPath(); c.arc(x + w / 2, y + h / 2, w * 0.2, 0, 7); c.fill(); c.stroke(); symbol(c, 0, x + w / 2, y + h / 2, w * 0.28); }
    const g = c.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, 'rgba(255,255,255,.14)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.15)');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.restore();
  }

  function deck() { const d = []; for (let s = 0; s < 4; s++) for (let v = 1; v <= 10; v++) d.push({ v, s }); return d; }

  window.ItCards = { face, back, symbol, deck, SUIT_NAMES, FIG, SUIT_COL };
})();
