// ================================================================
//  SETTE E MEZZO — PewPlay
//  @bg #3a1f12
//  @accent #e2b13c
//  @files art.js itcards.js
//  Il gioco natalizio italiano contro il banco: avvicinati a 7½ senza
//  sballare. Figure = mezzo punto. Opzione "matta" (Re di denari jolly).
//  Gettoni solo per gioco.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store, lerp, easeInOut } = PP;
  const A = PP.art, I = window.ItCards;

  const GAME_ID = 'sette-e-mezzo';
  const RULES = [{ label: 'Classic', desc: 'Picture cards are worth ½' }, { label: 'With the Matta', desc: 'The King of Coins is wild' }];
  const CHIPS = [5, 10, 25, 50];
  const START = 200;

  let rule = 0;
  let deck, player, bank, bet, credits, phase, msg, msgCol, flying, wait, revealed, lastWin, streak;
  let geo = {}, btns = {}, chipBtns = [];

  const isMatta = c => rule === 1 && c.v === 10 && c.s === 0;
  // valore migliore della mano (la matta prende il valore più utile)
  function total(h) {
    let t = 0, m = 0;
    for (const c of h) { if (isMatta(c)) m++; else t += c.v >= 8 ? 0.5 : c.v; }
    if (!m) return t;
    let best = t + 0.5;
    for (const v of [7, 6, 5, 4, 3, 2, 1, 0.5]) if (t + v <= 7.5) { best = t + v; break; }
    return best;
  }
  const fmtT = t => (t % 1 ? `${Math.floor(t) || ''}½` : `${t}`);
  const reale = h => h.length === 2 && total(h) === 7.5 && h.some(c => c.v === 7 && !isMatta(c)) && h.some(c => c.v >= 8);

  function start() {
    credits = store.get('credits', START); if (credits < CHIPS[0]) credits = START;
    bet = store.get('bet', 10);
    phase = 'bet'; player = []; bank = []; flying = []; msg = 'Place your bet'; msgCol = '#fff'; wait = 0; lastWin = 0;
    streak = 0;
  }
  function save() { store.set('credits', credits); store.set('bet', bet); if (credits > store.get('best', START)) store.set('best', credits); }
  function newDeck() { deck = PP.shuffle(I.deck()); }

  function deal() {
    if (credits < bet) bet = CHIPS.filter(c => c <= credits).pop() || CHIPS[0];
    if (credits < bet) { credits = START; }
    credits -= bet; save();
    newDeck();
    player = []; bank = []; revealed = false; lastWin = 0;
    give(player, false); give(bank, true);
    phase = 'player'; msg = ''; wait = 0;
    sfx.tone(380, 0.05, 'triangle', 0.08);
    if (total(player) === 7.5) { msg = 'Seven and a half!'; msgCol = '#ffd166'; }
  }
  function give(hand, hidden) {
    const c = deck.pop();
    hand.push(c);
    const to = slotPos(hand === player ? 'p' : 'b', hand.length - 1, hand.length);
    flying.push({ card: c, x: geo.deck.x, y: geo.deck.y, tx: to.x, ty: to.y, t: 0, hidden });
    sfx.tone(300 + Math.random() * 60, 0.04, 'triangle', 0.06);
    return c;
  }

  function hit() {
    if (phase !== 'player') return;
    give(player, false);
    const t = total(player);
    if (t > 7.5) { msg = `Bust with ${fmtT(t)}!`; msgCol = '#ff8a8a'; sfx.tone(180, 0.25, 'sawtooth', 0.07, 110); return settle(-1); }
    if (t === 7.5) { msg = 'Seven and a half!'; msgCol = '#ffd166'; stand(); }
  }
  function stand() {
    if (phase !== 'player') return;
    phase = 'bank'; revealed = true; wait = 0.7;
  }
  // il banco pesca finché non batte il giocatore o arriva ad almeno 5½ senza rischi inutili
  function bankStep() {
    const pt = total(player), bt = total(bank);
    if (bt > 7.5) { msg = `The bank busts with ${fmtT(bt)}!`; msgCol = '#7cf0a4'; return settle(1); }
    const needs = bt < pt || (bt < 5 && bt <= pt);
    if (needs && bank.length < 8) { give(bank, false); wait = 0.75; return; }
    if (pt > bt) { msg = `You win: ${fmtT(pt)} against ${fmtT(bt)}`; msgCol = '#7cf0a4'; settle(1); }
    else { msg = pt === bt ? `Tie at ${fmtT(pt)}: the bank wins ties` : `The bank wins with ${fmtT(bt)}`; msgCol = '#ff8a8a'; settle(-1); }
  }
  function settle(res) {
    phase = 'done'; revealed = true;
    if (res > 0) {
      const mult = reale(player) ? 3 : 2;
      lastWin = bet * mult; credits += lastWin; streak++;
      if (mult === 3) { msg = 'Royal seven and a half! Paid double'; msgCol = '#ffd166'; }
      sfx.win(); PP.burst(PP.W / 2, geo.py + geo.ch / 2, ['#e2b13c', '#fff', '#7cf0a4'], 40, 360, 4, 1.1, 300);
      store.set('wins', store.get('wins', 0) + 1);
    } else { streak = 0; sfx.lose(); }
    store.set('hands', store.get('hands', 0) + 1);
    save();
    wait = 0;
  }

  // ── GEOMETRIA ───────────────────────────────────
  function layout() {
    const W = PP.W, H = PP.H;
    const cw = clamp(Math.min(W / 4.4, (H - 250) / 2 / 1.65), 40, 120), ch = cw * 1.65;
    const by = Math.max(60, H * 0.08), py = H - ch - Math.max(90, H * 0.14);
    geo = { W, H, cw, ch, by, py, deck: { x: W - cw * 0.8 - Math.max(24, W * 0.04), y: by }, mid: (by + ch + py) / 2 };
  }
  function slotPos(who, i, n) {
    const { W, cw } = geo, step = Math.min(cw * 0.62, (W - 60 - cw) / Math.max(1, n - 1));
    const x0 = W / 2 - ((n - 1) * step + cw) / 2;
    return { x: x0 + i * step, y: who === 'p' ? geo.py : geo.by };
  }

  // ── DISEGNO ─────────────────────────────────────
  function draw(ctx, W, H) {
    layout();
    // tavolo in legno con panno verde
    A.fillTex(ctx, 'wood', { color: '#7a4a2a' }, 0, 0, W, H);
    const m = Math.min(W, H) * 0.035;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(m, m, W - m * 2, H - m * 2, 26); ctx.clip();
    A.table(ctx, W, H, '#1e5b3c');
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(m, m, W - m * 2, H - m * 2, 26); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,230,180,.18)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.roundRect(m + 3, m + 3, W - m * 2 - 6, H - m * 2 - 6, 24); ctx.stroke();
    if (credits === undefined) return;
    const { cw, ch } = geo;
    // scritta sul panno
    if (!msg) { ctx.save(); ctx.globalAlpha = 0.14;
    PP.text('SETTE E MEZZO', W / 2, geo.mid - 12, Math.min(34, W / 14), '#fff3c4', 'center', 900);
    PP.text('the bank wins ties · royal 7½ pays double', W / 2, geo.mid + 16, Math.min(13, W / 32), '#fff3c4', 'center', 700);
    ctx.restore(); }
    // mazzo
    for (let k = 3; k >= 0; k--) I.back(ctx, geo.deck.x - k * 1.5, geo.deck.y - k * 1.5, cw * 0.8, ch * 0.8);
    const flyingSet = new Set(flying.map(f => f.card));
    const drawHand = (h, who) => h.forEach((c, i) => {
      if (flyingSet.has(c)) return;
      const q = slotPos(who, i, h.length);
      if (who === 'b' && i === 0 && !revealed) I.back(ctx, q.x, q.y, cw, ch);
      else I.face(ctx, q.x, q.y, cw, ch, c, isMatta(c) ? 'sel' : null);
    });
    drawHand(bank, 'b'); drawHand(player, 'p');
    for (const f of flying) {
      const t = easeInOut(clamp(f.t, 0, 1));
      const x = lerp(f.x, f.tx, t), y = lerp(f.y, f.ty, t);
      if (f.hidden) I.back(ctx, x, y, cw, ch); else I.face(ctx, x, y, cw, ch, f.card);
    }
    // punteggi
    if (bank.length) badge(ctx, W / 2, geo.by + ch + 16, `Bank ${revealed ? fmtT(total(bank)) : '?'}`, false);
    if (player.length) badge(ctx, W / 2, geo.py - 18, `You ${fmtT(total(player))}`, phase === 'player');
    if (msg) PP.text(msg, W / 2, geo.mid + (phase === 'bet' ? 40 : 0), Math.min(22, W / 20), msgCol, 'center', 850);
    // comandi
    const by = H - Math.max(62, H * 0.1);
    btns = {}; chipBtns = [];
    if (phase === 'player') {
      btns.hit = A.button(ctx, W / 2 - 150, by, 140, 48, 'Card', { primary: true, color: '#e2b13c' });
      btns.stand = A.button(ctx, W / 2 + 10, by, 140, 48, 'Stand');
    } else if (phase === 'bet' || phase === 'done') {
      const cs = Math.min(52, (W - 210) / 4.4), x0 = W / 2 - (4 * (cs + 6) + 150) / 2 + cs / 2;
      CHIPS.forEach((v, i) => {
        const x = x0 + i * (cs + 6), y = by + 24;
        chip(ctx, x, y, cs / 2, v, v === bet, v > credits);
        chipBtns.push({ x: x - cs / 2, y: y - cs / 2, w: cs, h: cs, v, disabled: v > credits });
      });
      btns.deal = A.button(ctx, x0 - cs / 2 + 4 * (cs + 6), by, 150, 48, phase === 'done' ? `Deal again · ${bet}` : `Deal · ${bet}`, { primary: true, color: '#e2b13c' });
    }
    PP.text(`${credits}`, 22, 30, 22, '#ffd166', 'left', 900);
    PP.text(`chips${lastWin ? ` · won ${lastWin}` : ''}${streak > 1 ? ` · ${streak} in a row` : ''}`, 22, 51, 11.5, 'rgba(255,255,255,.78)', 'left', 650);
    PP.drawFx();
    A.grain(ctx, W, H, 0.045);
  }
  function badge(ctx, x, y, t, on) {
    ctx.font = `800 14px ${PP.FONT}`;
    const w = ctx.measureText(t).width + 24;
    ctx.fillStyle = on ? 'rgba(226,177,60,.95)' : 'rgba(0,0,0,.4)';
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - 13, w, 26, 13); ctx.fill();
    PP.text(t, x, y + 0.5, 14, on ? '#2a1a00' : '#fff', 'center', 800);
  }
  function chip(ctx, x, y, r, v, on, off) {
    const col = { 5: '#d23b3b', 10: '#2f6db5', 25: '#2e8b4a', 50: '#1d1d24' }[v];
    ctx.save();
    if (off) ctx.globalAlpha = 0.35;
    if (on) A.glow(ctx, x, y, r * 1.9, '#ffd166', 0.5);
    A.disc(ctx, x, y - (on ? 4 : 0), r, col, { depth: r * 0.2 });
    ctx.strokeStyle = '#fff'; ctx.setLineDash([r * 0.25, r * 0.25]); ctx.lineWidth = r * 0.16;
    ctx.beginPath(); ctx.arc(x, y - (on ? 4 : 0), r * 0.86, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    PP.text(`${v}`, x, y - (on ? 4 : 0) + 1, r * 0.62, '#fff', 'center', 900);
    ctx.restore();
  }

  // ── INPUT ───────────────────────────────────────
  function pointerDown(p) {
    if (credits === undefined || flying.length) return;
    if (A.hit(p, btns.hit)) return hit();
    if (A.hit(p, btns.stand)) return stand();
    if (A.hit(p, btns.deal)) return deal();
    const c = chipBtns.find(b => A.hit(p, b));
    if (c) { bet = c.v; save(); sfx.tone(520 + c.v * 4, 0.04, 'triangle', 0.08); }
  }
  function keyDown(code) {
    if (flying.length) return;
    if (phase === 'player') { if (code === 'KeyC' || code === 'KeyH' || code === 'Space') hit(); else if (code === 'KeyS' || code === 'Enter') stand(); }
    else if (code === 'Enter' || code === 'Space') deal();
    else if (/^Digit[1-4]$/.test(code)) { const v = CHIPS[+code.slice(5) - 1]; if (v <= credits) { bet = v; save(); } }
  }
  function update(dt) {
    if (!flying) return;
    for (const f of flying) f.t += dt * 4.5;
    flying = flying.filter(f => f.t < 1);
    if (phase === 'bank' && !flying.length) { wait -= dt; if (wait <= 0) bankStep(); }
  }

  function demo(n) {
    start();
    if (n === 0) return;
    credits = [0, 185, 240, 160][n];
    const V = (v, s) => ({ v, s });
    newDeck(); revealed = n !== 1; flying = [];
    if (n === 1) { player = [V(4, 1), V(2, 3)]; bank = [V(6, 0), V(9, 2)]; phase = 'player'; msg = ''; }
    if (n === 2) { player = [V(7, 0), V(10, 1)]; bank = [V(5, 2), V(8, 3), V(1, 1)]; phase = 'done'; lastWin = 30; msg = 'Royal seven and a half! Paid double'; msgCol = '#ffd166'; }
    if (n === 3) { player = [V(3, 2), V(4, 3), V(6, 1)]; bank = [V(5, 1)]; phase = 'done'; msg = 'Bust with 13!'; msgCol = '#ff8a8a'; }
  }

  function icon(c, S) {
    A.fillTex(c, 'wood', { color: '#7a4a2a' }, 0, 0, S, S);
    c.save(); c.beginPath(); c.roundRect(S * 0.05, S * 0.05, S * 0.9, S * 0.9, S * 0.08); c.clip(); A.table(c, S, S, '#1e5b3c', { vignette: 0.6 }); c.restore();
    const w = S * 0.32, h = w * 1.65;
    c.save(); c.translate(S * 0.36, S * 0.52); c.rotate(-0.16); I.face(c, -w / 2, -h / 2, w, h, { v: 7, s: 0 }); c.restore();
    c.save(); c.translate(S * 0.62, S * 0.5); c.rotate(0.14); I.face(c, -w / 2, -h / 2, w, h, { v: 10, s: 1 }); c.restore();
  }

  PP.run({
    id: GAME_ID,
    title: 'Sette e Mezzo',
    intro: 'Get as close as you can to seven and a half without going over, then beat the bank.\nNumber cards count their value, picture cards count one half.',
    stats: () => [{ label: 'Chips', value: store.get('credits', START), hi: true }, { label: 'Hands won', value: store.get('wins', 0) }, { label: 'Best', value: store.get('best', START) }],
    choices: () => [{ label: 'Rules', style: 'cards', value: rule, options: RULES, onChange: i => { rule = i; store.set('rule', i); } }],
    menuButtons: () => (store.get('credits', START) !== START ? [{ label: 'Reset chips', onClick: () => { store.set('credits', START); PP.showMain(); } }] : []),
    pauseText: () => `${credits} chips`,
    init() { rule = store.get('rule', 0); },
    start, update, draw, pointerDown, keyDown, demo, icon,
  });
})();
