/* Sette e Mezzo by PewPlay — original PewPlay game, revised.
   40-card Italian deck (cards drawn from code in itcards.js). Get close
   to seven and a half without going over: number cards count their
   value, picture cards a half, the bank wins ties, a royal seven and
   a half (Seven + picture card in the first two cards) pays double,
   and with the Matta rule the King of Coins is wild.
   Rules, chips (5/10/25/50), the 200-chip start, the computer bank's
   drawing rule and the saved keys are kept from the original; shell
   rebuilt on the common PewPlay UI. For two players (same device or
   online) it becomes a match: both start with 200 chips, each hand
   one player bets against the other, who is the bank and decides
   whether to draw; the bank swaps every hand and the richer stack
   after the last hand wins.
   Sette e Mezzo is turn-based, so there is no pewplay-net.js / latency
   rule 4a: online, the host holds the deck and both hands and
   arbitrates every bet, card and stand; the guest sends only the
   action and receives a redacted snapshot — the bank's covered card
   is never sent before the reveal, and the bettor's cards are not
   sent to the bank while the bettor is still playing. */
(function () {
  'use strict';
  var IC = window.ItCards;
  var GAME_ID = 'sette-e-mezzo';
  var CHIPS = [5, 10, 25, 50];
  var START = 200;
  var RANK = { 1: 'Ace', 8: 'Jack', 9: 'Knight', 10: 'King' };
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function cardName(c) { return (RANK[c.v] || c.v) + ' of ' + IC.SUIT_NAMES[c.s]; }
  function keyOf(c) { return c.v + '-' + c.s; }
  /* old save keys/formats kept: sette-e-mezzo:credits, :bet, :best,
     :wins, :hands, :rule (0 Classic, 1 Matta), :muted (JSON) */
  function store(k, v) {
    try {
      if (v === undefined) {
        var raw = localStorage.getItem(GAME_ID + ':' + k);
        return raw === null ? null : JSON.parse(raw);
      }
      localStorage.setItem(GAME_ID + ':' + k, JSON.stringify(v));
    } catch (e) { return null; }
  }
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- sound (WebAudio, from code) ---------- */
  var muted = store('muted') === true;
  var AC = null;
  function audio() {
    if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } }
    if (AC && AC.state === 'suspended') AC.resume();
    return AC;
  }
  function tone(freq, dur, type, vol, slide) {
    if (muted) return;
    var ac = audio(); if (!ac) return;
    var o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t + dur);
    g.gain.setValueAtTime(vol || 0.05, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur);
  }
  function noise(dur, vol, freq) {
    if (muted) return;
    var ac = audio(); if (!ac) return;
    var n = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = ac.createBufferSource(); src.buffer = buf;
    var f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 1800;
    var g = ac.createGain(); g.gain.value = vol || 0.05;
    src.connect(f); f.connect(g); g.connect(ac.destination); src.start();
  }
  function sClick() { tone(660, 0.07, 'triangle', 0.04); }
  function sDeal() { noise(0.12, 0.05, 2400); tone(360, 0.05, 'triangle', 0.05); }
  function sChip() { tone(1180, 0.05, 'square', 0.025); setTimeout(function () { tone(1560, 0.05, 'square', 0.02); }, 45); }
  function sBust() { tone(180, 0.28, 'sawtooth', 0.06, 110); }
  function sWin() { [392, 523, 659, 784].forEach(function (f, i) { setTimeout(function () { tone(f, 0.2, 'triangle', 0.07); }, i * 110); }); }
  function sLose() { tone(330, 0.28, 'triangle', 0.06, 196); }

  /* ---------- DOM ---------- */
  var startEl = document.getElementById('start');
  var stageEl = document.getElementById('stage');
  var hudEl = document.getElementById('hud');
  var overlayEl = document.getElementById('overlay');
  var passEl = document.getElementById('pass');
  var resultEl = document.getElementById('result');
  var hintEl = document.getElementById('hint');
  var controlsEl = document.getElementById('controls');
  var hudTurn = document.getElementById('hud-turn');
  var hudScore = document.getElementById('hud-score');
  var hudDeck = document.getElementById('hud-deck');
  var recordEl = document.getElementById('record');
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');

  /* ---------- state ---------- */
  var mode = 'cpu';            // cpu | duo | online
  var rule = clamp(store('rule') || 0, 0, 1);
  var matchHands = 10;
  var selBet = CHIPS.indexOf(store('bet')) >= 0 ? store('bet') : 10;
  var playing = false, paused = false, panelOpen = false, passOpen = false;
  var sessionFirst = 0;        // who bets first in a duo match; swaps on rematch
  var viewer = 0;              // whose eyes are on the screen (duo: current actor)
  var room = null, mySlot = 0;
  var stateSeq = 0, appliedSeq = 0, localLock = false;
  var againMe = false, againPeer = false;
  var lastPeerSeen = 0, lastPeerBeat = 0, beatTimer = 0, waitingShown = false, hiddenSince = 0;
  var timers = [];
  function after(sec, fn) { timers.push({ t: sec, fn: fn }); }

  var S = null;   // authoritative state (cpu / duo / online host)
  var G = null;   // guest snapshot view (online guest), already redacted
  var anims = [], bursts = [];
  var controlsSig = '';

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = (Math.random() * (i + 1)) | 0, t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function isMatta(c, r) { return (r === undefined ? rule : r) === 1 && c.v === 10 && c.s === 0; }
  /* best total of a hand; the Matta takes the most useful value (original) */
  function total(h, r) {
    var t = 0, m = 0;
    h.forEach(function (c) { if (isMatta(c, r)) m++; else t += c.v >= 8 ? 0.5 : c.v; });
    if (!m) return t;
    var best = t + 0.5;
    [7, 6, 5, 4, 3, 2, 1, 0.5].forEach(function (v) { if (best === t + 0.5 && t + v <= 7.5 && v > 0.5) best = t + v; });
    return best;
  }
  function fmtT(t) { return t % 1 ? ((Math.floor(t) || '') + '½') : String(t); }
  function reale(h, r) {
    return h.length === 2 && total(h, r) === 7.5 &&
      h.some(function (c) { return c.v === 7 && !isMatta(c, r); }) &&
      h.some(function (c) { return c.v >= 8; });
  }
  function names() {
    if (mode === 'cpu') return ['You', 'Bank'];
    if (mode === 'duo') return ['Player 1', 'Player 2'];
    return mySlot === 0 ? ['You', 'Rival'] : ['Rival', 'You'];
  }
  function marks() { return ['●', '■']; }

  function resetMatch(firstBettor) {
    var stacks;
    if (mode === 'cpu') {
      var credits = store('credits');
      credits = credits === null ? START : credits;
      if (credits < CHIPS[0]) credits = START;
      stacks = [credits, 0];
    } else stacks = [START, START];
    S = {
      phase: 'bet', handNo: 1, handsTotal: mode === 'cpu' ? 0 : matchHands,
      firstBettor: firstBettor, bettor: firstBettor, stacks: stacks, bet: 0,
      deck: [], pHand: [], bHand: [], revealed: false, msg: '', lastWin: 0,
      over: false, winner: -2, streak: 0, moves: 0
    };
    anims = []; bursts = [];
    if (selBet > stacks[S.bettor]) selBet = CHIPS.filter(function (c) { return c <= stacks[S.bettor]; }).pop() || CHIPS[0];
  }
  function bankSlot() { return 1 - S.bettor; }
  function actorOf(st) {
    if (st.phase === 'bet' || st.phase === 'player') return st.bettor;
    if (st.phase === 'bank') return 1 - st.bettor;
    return -1;
  }

  /* view model for drawing/HUD/controls, whatever the mode; hands are
     redacted for whoever is looking: the bank's cards stay covered
     until the reveal, the bettor's cards are hidden from the bank
     while the bettor is still playing. */
  function view() {
    if (mode === 'online' && mySlot === 1) return G;
    if (!S) return null;
    var looker = mode === 'duo' ? viewer : mySlot;
    var pVis = mode === 'cpu' || looker === S.bettor ||
      S.phase === 'bank' || S.phase === 'done' || S.phase === 'over';
    var bVis = S.revealed;
    return {
      phase: S.phase, handNo: S.handNo, handsTotal: S.handsTotal,
      firstBettor: S.firstBettor, bettor: S.bettor, stacks: S.stacks.slice(),
      bet: S.bet, deckN: S.deck.length,
      pCards: pVis ? S.pHand : null, pN: S.pHand.length,
      pTotal: pVis && S.pHand.length ? total(S.pHand) : null,
      bCards: bVis ? S.bHand : null, bN: S.bHand.length,
      bTotal: bVis && S.bHand.length ? total(S.bHand) : null,
      revealed: S.revealed, msg: S.msg, lastWin: S.lastWin,
      over: S.over, winner: S.winner, rule: rule, streak: S.streak, moves: S.moves
    };
  }
  function meSlot() { return mode === 'duo' ? viewer : mySlot; }
  function myTurn() {
    var v = view();
    if (!playing || !v || v.over || panelOpen || passOpen || localLock) return false;
    if (v.phase === 'done') return mode !== 'online' || true;
    return actorOf(v) === meSlot() && !(mode === 'cpu' && v.phase === 'bank');
  }

  /* ---------- authoritative play ---------- */
  function saveCpu() {
    store('credits', S.stacks[0]);
    if (S.stacks[0] > (store('best') === null ? START : store('best'))) store('best', S.stacks[0]);
  }
  function give(side) {
    var c = S.deck.pop();
    var hand = side === 'p' ? S.pHand : S.bHand;
    hand.push(c);
    var g = geo();
    var to = slotPos(side, hand.length - 1, hand.length, g);
    anims.push({ card: c, back: side === 'b' && !S.revealed, fx: g.deckX, fy: g.deckY, tx: to.x, ty: to.y, t: 0 });
    sDeal();
    return c;
  }
  function doDeal(betValue) {
    if (S.phase !== 'bet' && !(mode === 'cpu' && S.phase === 'done')) return false;
    var bet = betValue;
    if (CHIPS.indexOf(bet) < 0 || bet > S.stacks[S.bettor]) return false;
    S.bet = bet;
    S.stacks[S.bettor] -= bet;
    if (mode === 'cpu') { store('bet', bet); saveCpu(); }
    S.deck = shuffle(IC.deck());
    S.pHand = []; S.bHand = []; S.revealed = false; S.lastWin = 0; S.msg = '';
    S.phase = 'player'; S.moves++;
    give('p'); give('b');
    if (total(S.pHand) === 7.5) S.msg = 'Seven and a half! Stand to collect.';
    resultEl.textContent = S.msg || (names()[S.bettor] + ' bet ' + bet + '. Card or stand?');
    afterAction();
    return true;
  }
  function doHit() {
    if (S.phase === 'player') {
      give('p'); S.moves++;
      var t = total(S.pHand);
      if (t > 7.5) { S.msg = 'Bust with ' + fmtT(t) + '!'; sBust(); settle(-1); }
      else if (t === 7.5) { S.msg = 'Seven and a half!'; doStand(true); return true; }
      else resultEl.textContent = names()[S.bettor] + ' draw the ' + cardName(S.pHand[S.pHand.length - 1]) + ' — ' + fmtT(t) + '.';
    } else if (S.phase === 'bank' && mode !== 'cpu') {
      give('b'); S.moves++;
      var bt = total(S.bHand), pt = total(S.pHand);
      if (bt > 7.5) { S.msg = 'The bank busts with ' + fmtT(bt) + '!'; settle(1); }
      else if (bt === 7.5) { S.msg = 'The bank makes seven and a half.'; settle(-1); }
      else resultEl.textContent = 'The bank draws the ' + cardName(S.bHand[S.bHand.length - 1]) + ' — ' + fmtT(bt) + ' against ' + fmtT(pt) + '.';
    } else return false;
    afterAction();
    return true;
  }
  function doStand(auto) {
    if (S.phase === 'player') {
      S.phase = 'bank'; S.revealed = true; S.moves++;
      if (!auto) S.msg = '';
      if (mode === 'cpu') {
        resultEl.textContent = 'You stand on ' + fmtT(total(S.pHand)) + '. The bank reveals ' + fmtT(total(S.bHand)) + '.';
        after(reduced ? 0.35 : 0.75, cpuBankStep);
      } else if (mode === 'duo') {
        var bank = bankSlot();
        resultEl.textContent = names()[S.bettor] + ' stand on ' + fmtT(total(S.pHand)) + '.';
        afterAction();
        passTo(bank, names()[S.bettor] + ' stand on ' + fmtT(total(S.pHand)) +
          '. ' + names()[bank] + ', you are the bank: reveal your card, then draw or stand. The bank wins ties.');
        return true;
      } else {
        resultEl.textContent = names()[S.bettor] + ' stand on ' + fmtT(total(S.pHand)) + '. The bank plays.';
      }
    } else if (S.phase === 'bank' && mode !== 'cpu') {
      S.moves++;
      var pt = total(S.pHand), bt = total(S.bHand);
      if (pt > bt) { S.msg = fmtT(pt) + ' against ' + fmtT(bt) + '.'; settle(1); }
      else { S.msg = pt === bt ? 'Tie at ' + fmtT(pt) + ': the bank wins ties.' : 'The bank wins with ' + fmtT(bt) + ' against ' + fmtT(pt) + '.'; settle(-1); }
    } else return false;
    afterAction();
    return true;
  }
  /* the original computer bank: draws while behind, or below five
     without pointless risk */
  function cpuBankStep() {
    if (!playing || mode !== 'cpu' || S.phase !== 'bank') return;
    var pt = total(S.pHand), bt = total(S.bHand);
    if (bt > 7.5) { S.msg = 'The bank busts with ' + fmtT(bt) + '!'; settle(1); afterAction(); return; }
    var needs = bt < pt || (bt < 5 && bt <= pt);
    if (needs && S.bHand.length < 8) {
      give('b');
      resultEl.textContent = 'The bank draws the ' + cardName(S.bHand[S.bHand.length - 1]) + '.';
      updateUI();
      after(reduced ? 0.35 : 0.75, cpuBankStep);
      return;
    }
    if (pt > bt) { S.msg = 'You win: ' + fmtT(pt) + ' against ' + fmtT(bt) + '.'; settle(1); }
    else { S.msg = pt === bt ? 'Tie at ' + fmtT(pt) + ': the bank wins ties.' : 'The bank wins with ' + fmtT(bt) + '.'; settle(-1); }
    afterAction();
  }
  function settle(res) {
    S.phase = 'done'; S.revealed = true;
    var n = names(), bettor = S.bettor, bank = bankSlot();
    if (res > 0) {
      var royal = reale(S.pHand);
      if (mode === 'cpu') {
        S.lastWin = S.bet * (royal ? 3 : 2);
        S.stacks[0] += S.lastWin; S.streak++;
        if (royal) S.msg = 'Royal seven and a half! Paid double.';
        store('wins', (store('wins') || 0) + 1);
        if (!reduced) burst();
        sWin();
      } else {
        var winnings = S.bet * (royal ? 2 : 1);
        var pay = Math.min(winnings, S.stacks[bank]);
        S.lastWin = S.bet + pay;
        S.stacks[bettor] += S.lastWin;
        S.stacks[bank] -= pay;
        if (royal) S.msg = 'Royal seven and a half! Paid double.';
        S.msg += ' ' + n[bettor] + ' collect ' + S.lastWin + ' chips' +
          (pay < winnings ? ' (the bank could not cover the rest)' : '') + '.';
        if (bettor === meSlot() && !reduced) burst();
        if (mode === 'duo' || bettor === mySlot) sWin(); else sLose();
      }
    } else {
      S.lastWin = 0;
      if (mode === 'cpu') { S.streak = 0; sLose(); }
      else {
        S.stacks[bank] += S.bet;
        S.msg += ' ' + n[bank] + ' keep the ' + S.bet + ' chips.';
        if (mode === 'duo' || bank === mySlot) sWin(); else sLose();
      }
    }
    if (mode === 'cpu') {
      store('hands', (store('hands') || 0) + 1);
      if (S.stacks[0] < CHIPS[0]) { S.stacks[0] = START; S.msg += ' Out of chips — the house refills you to ' + START + '.'; }
      saveCpu(); updateRecord();
    } else if (S.handNo >= S.handsTotal || S.stacks[0] < CHIPS[0] || S.stacks[1] < CHIPS[0]) {
      S.over = true; S.phase = 'over';
      S.winner = S.stacks[0] === S.stacks[1] ? -1 : (S.stacks[0] > S.stacks[1] ? 0 : 1);
      after(1.4, matchOver);
    }
    resultEl.textContent = S.msg;
  }
  function doNext() {
    if (mode === 'cpu' || S.phase !== 'done' || S.over) return false;
    S.handNo++; S.bettor = 1 - S.bettor;
    S.phase = 'bet'; S.bet = 0; S.pHand = []; S.bHand = []; S.revealed = false;
    S.msg = ''; S.lastWin = 0; S.moves++;
    if (selBet > S.stacks[S.bettor]) selBet = CHIPS.filter(function (c) { return c <= S.stacks[S.bettor]; }).pop() || CHIPS[0];
    resultEl.textContent = 'Hand ' + S.handNo + ' of ' + S.handsTotal + ': ' + names()[S.bettor] + ' bet, ' + names()[bankSlot()] + ' are the bank.';
    afterAction();
    if (mode === 'duo') {
      passTo(S.bettor, resultEl.textContent + ' ' + names()[S.bettor] + ', choose your bet. Stacks: ' +
        names()[0] + ' ' + S.stacks[0] + ' · ' + names()[1] + ' ' + S.stacks[1] + '.');
    }
    return true;
  }
  function afterAction() {
    updateUI();
    if (mode === 'online') broadcast();
  }
  function burst() {
    var W = canvas.clientWidth, H = canvas.clientHeight;
    for (var i = 0; i < 26; i++) {
      var ang = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 200;
      bursts.push({ x: W / 2, y: H * 0.62, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 60, t: 0, col: i % 3 ? '#e2b13c' : '#fff' });
    }
  }

  /* ---------- human input ---------- */
  function humanAct(a, v) {
    if (!myTurn()) return;
    if (mode === 'online' && mySlot === 1) {
      localLock = true;
      var m = { k: 'act', a: a, v: v || 0 };
      if (!room.sendDirect(m, { reliable: true })) room.send('act', m);
      updateUI();
      return;
    }
    if (a === 'deal') doDeal(v);
    else if (a === 'hit') doHit();
    else if (a === 'stand') doStand(false);
    else if (a === 'next') doNext();
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
      if (panelOpen && paused) { hidePanel(); e.preventDefault(); return; }
      if (playing && !panelOpen && !passOpen) { pauseGame(); e.preventDefault(); }
      return;
    }
    if (!playing || panelOpen || passOpen || e.repeat) return;
    var v = view(); if (!v) return;
    var betPhase = v.phase === 'bet' || (mode === 'cpu' && v.phase === 'done');
    var i = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
    if (i >= 0 && betPhase && myTurn()) {
      if (CHIPS[i] <= v.stacks[v.bettor]) { selBet = CHIPS[i]; sChip(); controlsSig = ''; updateUI(); }
      e.preventDefault(); return;
    }
    if (!myTurn()) return;
    if (betPhase && (e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); humanAct('deal', selBet); }
    else if ((v.phase === 'player' || v.phase === 'bank') && (e.code === 'KeyC' || e.code === 'KeyH' || e.code === 'Space')) { e.preventDefault(); humanAct('hit'); }
    else if ((v.phase === 'player' || v.phase === 'bank') && (e.code === 'KeyS' || e.code === 'Enter')) { e.preventDefault(); humanAct('stand'); }
    else if (v.phase === 'done' && mode !== 'cpu' && (e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); humanAct('next'); }
  });

  /* ---------- geometry & drawing ---------- */
  function geo() {
    var W = canvas.clientWidth, H = canvas.clientHeight;
    var cw = clamp(Math.min(W / 4.8, (H - 215) / 2 / 1.65), 36, 116), ch = cw * 1.65;
    var bankY = H < 480 ? 46 : 54;
    var handY = H - ch - (H < 480 ? 104 : 148);
    return { W: W, H: H, cw: cw, ch: ch, bankY: bankY, handY: handY,
             deckX: W - cw * 0.8 - Math.max(18, W * 0.035), deckY: (bankY + ch + handY) / 2 - ch * 0.4, midY: (bankY + ch + handY) / 2 };
  }
  function slotPos(side, i, n, g) {
    var step = Math.min(g.cw * 0.62, (g.W - 70 - g.cw) / Math.max(1, n - 1));
    var x0 = g.W / 2 - ((n - 1) * step + g.cw) / 2;
    return { x: x0 + i * step, y: side === 'p' ? g.handY : g.bankY };
  }
  function pill(c, cx, cy, text, fill, col) {
    c.font = '800 13px system-ui, sans-serif';
    var w = Math.max(44, c.measureText(text).width + 24);
    c.fillStyle = fill;
    c.beginPath(); c.roundRect(cx - w / 2, cy - 13, w, 26, 13); c.fill();
    c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, cx, cy + 0.5);
  }
  function drawChip(c, x, y, r, v) {
    var col = { 5: '#d23b3b', 10: '#2f6db5', 25: '#2e8b4a', 50: '#1d1d24' }[v] || '#b97a06';
    c.fillStyle = col;
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    c.strokeStyle = '#fff'; c.setLineDash([r * 0.28, r * 0.28]); c.lineWidth = r * 0.16;
    c.beginPath(); c.arc(x, y, r * 0.84, 0, 7); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#fff'; c.font = '900 ' + Math.round(r * 0.72) + 'px system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(String(v), x, y + 1);
  }
  function draw() {
    var v = view(); if (!v) return;
    var W = canvas.clientWidth, H = canvas.clientHeight;
    var light = document.documentElement.getAttribute('data-theme') === 'light';
    /* the original wooden table with green felt */
    ctx.fillStyle = light ? '#8a5a33' : '#2b1a10';
    ctx.fillRect(0, 0, W, H);
    var m = Math.min(W, H) * 0.03;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(m, m, W - 2 * m, H - 2 * m, 22); ctx.clip();
    ctx.fillStyle = light ? '#276749' : '#1e5b3c';
    ctx.fillRect(0, 0, W, H);
    var vg = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(255,240,200,.07)');
    vg.addColorStop(1, 'rgba(0,0,0,.45)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(m, m, W - 2 * m, H - 2 * m, 22); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,230,180,.18)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(m + 3, m + 3, W - 2 * m - 6, H - 2 * m - 6, 20); ctx.stroke();

    var g = geo(), n = names(), mk = marks();
    var bank = 1 - v.bettor;
    /* felt lettering */
    ctx.save(); ctx.globalAlpha = 0.13;
    ctx.fillStyle = '#fff3c4'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 ' + Math.min(34, W / 14) + 'px system-ui, sans-serif';
    ctx.fillText('SETTE E MEZZO', W / 2, g.midY - 12);
    ctx.font = '700 ' + Math.min(13, W / 32) + 'px system-ui, sans-serif';
    ctx.fillText('the bank wins ties · royal 7½ pays double', W / 2, g.midY + 16);
    ctx.restore();
    /* deck */
    for (var k = 3; k >= 0; k--) IC.back(ctx, g.deckX - k * 1.5, g.deckY - k * 1.5, g.cw * 0.8, g.ch * 0.8);
    var flyingKeys = {};
    anims.forEach(function (a) { if (a.card) flyingKeys[keyOf(a.card)] = 1; });
    function drawHand(cards, count, side) {
      for (var i = 0; i < count; i++) {
        var q = slotPos(side, i, count, g);
        var c = cards && cards[i];
        if (c && flyingKeys[keyOf(c)]) continue;
        if (passOpen || !c) IC.back(ctx, q.x, q.y, g.cw, g.ch);
        else IC.face(ctx, q.x, q.y, g.cw, g.ch, c, isMatta(c, v.rule) ? 'sel' : null);
      }
    }
    drawHand(v.bCards, v.bN, 'b');
    drawHand(v.pCards, v.pN, 'p');
    anims.forEach(function (a) {
      if (a.t < 0) return;
      var t = reduced ? 1 : Math.min(1, a.t);
      var e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      var fx = a.fx + (a.tx - a.fx) * e;
      var fy = a.fy + (a.ty - a.fy) * e - Math.sin(e * Math.PI) * 22;
      if (a.back || passOpen) IC.back(ctx, fx, fy, g.cw, g.ch);
      else IC.face(ctx, fx, fy, g.cw, g.ch, a.card, isMatta(a.card, v.rule) ? 'sel' : null);
    });
    /* the bet, as a chip in the middle */
    if (v.bet > 0 && v.phase !== 'bet') drawChip(ctx, W / 2 - g.cw * 1.5, g.midY, 24, v.bet);
    /* badges */
    var actor = actorOf(v);
    if (v.bN) pill(ctx, W / 2, g.bankY + g.ch + 17,
      mk[bank] + ' ' + n[bank] + ' · bank ' + (passOpen || v.bTotal === null ? '?' : fmtT(v.bTotal)),
      actor === bank ? 'rgba(226,177,60,.95)' : 'rgba(0,0,0,.42)',
      actor === bank ? '#2a1a00' : '#fff');
    if (v.pN) pill(ctx, W / 2, g.handY - 18,
      mk[v.bettor] + ' ' + n[v.bettor] + ' ' + (passOpen || v.pTotal === null ? '?' : fmtT(v.pTotal)),
      actor === v.bettor ? 'rgba(226,177,60,.95)' : 'rgba(0,0,0,.42)',
      actor === v.bettor ? '#2a1a00' : '#fff');
    bursts.forEach(function (b) {
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - b.t);
      ctx.fillStyle = b.col;
      ctx.beginPath(); ctx.arc(b.x, b.y, 4, 0, 7); ctx.fill(); ctx.restore();
    });
  }
  function resize() {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);

  /* ---------- UI ---------- */
  function updateUI() {
    var v = view(); if (!v) return;
    var n = names(), mk = marks(), bank = 1 - v.bettor, actor = actorOf(v);
    var turnText;
    if (v.over) turnText = 'Match over';
    else if (v.phase === 'bet') turnText = mk[v.bettor] + ' ' + n[v.bettor] + ' to bet';
    else if (v.phase === 'player') turnText = mk[v.bettor] + ' ' + n[v.bettor] + ' to play';
    else if (v.phase === 'bank') turnText = mk[bank] + ' ' + n[bank] + ' · bank to play';
    else turnText = 'Hand over';
    if (myTurn() && !v.over && v.phase !== 'done') turnText += ' — your turn';
    hudTurn.textContent = turnText;
    hudScore.textContent = mode === 'cpu'
      ? '● You ' + v.stacks[0] + ' chips' + (v.streak > 1 ? ' · ' + v.streak + ' in a row' : '')
      : mk[0] + ' ' + n[0] + ' ' + v.stacks[0] + ' · ' + mk[1] + ' ' + n[1] + ' ' + v.stacks[1] + ' chips';
    hudDeck.textContent = (mode === 'cpu' ? 'vs the bank' : 'Hand ' + v.handNo + '/' + v.handsTotal) +
      (v.bet ? ' · bet ' + v.bet : '') + (v.rule === 1 ? ' · Matta wild' : '');
    hintEl.textContent = v.over ? ''
      : passOpen ? 'Cards stay hidden until the next player is ready'
      : v.phase === 'bet' || (mode === 'cpu' && v.phase === 'done')
        ? (myTurn() ? 'Pick a chip (keys 1–4), then Deal' : 'Waiting for the bet…')
      : v.phase === 'player'
        ? (myTurn() ? 'Card (C) takes another · Stand (S) keeps your total' : n[v.bettor] + ' is playing…')
      : v.phase === 'bank'
        ? (mode === 'cpu' ? 'The bank reveals and draws…' : myTurn() ? 'Bank: Card (C) draws · Stand (S) settles — you win ties' : 'The bank is playing…')
      : 'Next hand: the bank swaps';
    if (!passOpen) {
      canvas.setAttribute('aria-label', 'Sette e Mezzo table. ' +
        (v.pCards && v.pCards.length ? n[v.bettor] + ': ' + v.pCards.map(cardName).join(', ') + ' (' + fmtT(v.pTotal) + '). ' : n[v.bettor] + ' has ' + v.pN + ' covered cards. ') +
        (v.bCards && v.bCards.length ? 'Bank: ' + v.bCards.map(cardName).join(', ') + ' (' + fmtT(v.bTotal) + ').' : 'The bank card is covered.'));
    }
    renderControls(v);
  }
  function renderControls(v) {
    var sig = [mode, v.phase, v.bettor, v.stacks.join(','), v.bet, selBet, myTurn(), passOpen, panelOpen, v.pTotal, v.over].join('|');
    if (sig === controlsSig) return;
    controlsSig = sig;
    controlsEl.innerHTML = '';
    if (passOpen || v.over) return;
    var betPhase = v.phase === 'bet' || (mode === 'cpu' && v.phase === 'done');
    function btn(label, primary, fn, disabled) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'pp-btn' + (primary ? ' primary' : '');
      b.textContent = label; b.disabled = !!disabled;
      b.addEventListener('click', function () { b.blur(); sClick(); fn(); });
      controlsEl.appendChild(b);
      return b;
    }
    if (betPhase) {
      if (!myTurn()) { btn('Waiting for the bet…', false, function () {}, true); return; }
      CHIPS.forEach(function (c) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'betchip' + (c === selBet ? ' on' : '');
        b.dataset.v = c; b.textContent = c;
        b.disabled = c > v.stacks[v.bettor];
        b.setAttribute('aria-label', 'Bet ' + c + ' chips');
        b.setAttribute('aria-pressed', String(c === selBet));
        b.addEventListener('click', function () { b.blur(); selBet = c; sChip(); controlsSig = ''; updateUI(); });
        controlsEl.appendChild(b);
      });
      btn((v.phase === 'done' ? 'Deal again · ' : 'Deal · ') + selBet, true, function () { humanAct('deal', selBet); });
    } else if (v.phase === 'player' || v.phase === 'bank') {
      if (mode === 'cpu' && v.phase === 'bank') { btn('Bank is playing…', false, function () {}, true); return; }
      if (!myTurn()) { btn('Waiting…', false, function () {}, true); return; }
      var mustStand = v.phase === 'player' && v.pTotal === 7.5;
      if (!mustStand) btn('Card', true, function () { humanAct('hit'); });
      btn('Stand', mustStand, function () { humanAct('stand'); });
    } else if (v.phase === 'done' && mode !== 'cpu') {
      btn('Next hand', true, function () { humanAct('next'); }, !myTurn());
    }
  }
  function updateRecord() {
    var credits = store('credits'); credits = credits === null ? START : credits;
    var wins = store('wins') || 0, hands = store('hands') || 0;
    var best = store('best'); best = best === null ? START : best;
    recordEl.textContent = hands
      ? 'vs the Bank: ' + credits + ' chips · won ' + wins + ' of ' + hands + ' hands · best ' + best
      : 'vs the Bank: ' + credits + ' chips to start';
    if (credits !== START) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'pp-btn'; b.id = 'btn-reset';
      b.textContent = 'Reset chips';
      b.style.marginLeft = '10px';
      b.addEventListener('click', function () {
        b.blur(); store('credits', START); sClick(); updateRecord();
      });
      recordEl.appendChild(b);
    }
  }
  function matchOver() {
    var v = view();
    if (!v || !v.over || panelOpen) return;
    var n = names();
    var youWon = mode === 'duo' ? null : v.winner === mySlot;
    var title = v.winner < 0 ? "It's a draw!"
      : mode === 'duo' ? n[v.winner] + ' win the match!'
      : youWon ? 'You win the match!' : 'Rival wins the match';
    showPanel('Match over',
      title + '  ' + n[0] + ' ' + v.stacks[0] + ' — ' + v.stacks[1] + ' ' + n[1] + ' chips after ' +
      v.handNo + ' hand' + (v.handNo === 1 ? '' : 's') + '.' +
      (mode === 'online' ? '\nPlay again if your rival agrees too — the first bettor swaps.'
                         : '\nThe first bettor swaps next match.'),
      'Play again', function () {
        hidePanel();
        if (mode === 'online') requestRematch(); else startLocal('duo', true);
      },
      'Main menu', openMenu);
  }

  /* ---------- pass the device (duo) ---------- */
  var passPlayer = 0;
  function passTo(p, text) {
    passPlayer = p; passOpen = true;
    document.getElementById('pass-name').textContent = names()[p];
    document.getElementById('pass-text').textContent = text;
    passEl.classList.remove('hidden');
    document.getElementById('pass-ready').focus();
    controlsSig = ''; updateUI();
  }
  document.getElementById('pass-ready').addEventListener('click', function (e) {
    e.currentTarget.blur(); sClick();
    passOpen = false; viewer = passPlayer;
    passEl.classList.add('hidden');
    controlsSig = ''; updateUI();
  });
  document.getElementById('pass-menu').addEventListener('click', function (e) {
    e.currentTarget.blur(); sClick(); openMenu();
  });

  /* ---------- online: host arbitrates (turn-based) ---------- */
  function snapshot() {
    /* redacted for the guest: bank cards only after the reveal, the
       bettor's cards only for the bettor or once the bank plays */
    var pVis = S.bettor === 1 || S.phase === 'bank' || S.phase === 'done' || S.phase === 'over';
    return {
      seq: ++stateSeq, phase: S.phase, handNo: S.handNo, handsTotal: S.handsTotal,
      firstBettor: S.firstBettor, bettor: S.bettor, stacks: S.stacks.slice(),
      bet: S.bet, deckN: S.deck.length,
      pCards: pVis ? S.pHand : null, pN: S.pHand.length,
      pTotal: pVis && S.pHand.length ? total(S.pHand) : null,
      bCards: S.revealed ? S.bHand : null, bN: S.bHand.length,
      bTotal: S.revealed && S.bHand.length ? total(S.bHand) : null,
      revealed: S.revealed, msg: S.msg, lastWin: S.lastWin,
      over: S.over, winner: S.winner, rule: rule, streak: 0, moves: S.moves
    };
  }
  function broadcast() { if (room) room.replaceState(snapshot()); }
  function hostReceiveAct(a, v) {
    if (!room || !room.isHost || S.over) return;
    var actor = actorOf(S);
    if (a === 'next') { if (S.phase === 'done') doNext(); return; }
    if (actor !== 1) return;               // only the guest's turn
    if (a === 'deal') doDeal(v);
    else if (a === 'hit') doHit();
    else if (a === 'stand') doStand(false);
  }
  /* Firebase RTDB relay drops null and empty arrays and stores arrays
     as numeric-keyed objects: rebuild the snapshot shape on receipt
     (covered cards stay absent — redaction is by visibility, below). */
  function asArray(v) {
    if (Array.isArray(v)) return v;
    var out = [];
    if (v && typeof v === 'object') {
      Object.keys(v).forEach(function (k) { if (/^\d+$/.test(k)) out[+k] = v[k]; });
    }
    return out;
  }
  function normalizeSnapshot(snap) {
    var pVis = snap.bettor === 1 || snap.phase === 'bank' || snap.phase === 'done' || snap.phase === 'over';
    snap.stacks = asArray(snap.stacks);
    snap.stacks = [snap.stacks[0] || 0, snap.stacks[1] || 0];
    snap.pN = snap.pN || 0; snap.bN = snap.bN || 0;
    snap.pCards = pVis ? asArray(snap.pCards) : null;
    snap.bCards = snap.revealed ? asArray(snap.bCards) : null;
    snap.pTotal = typeof snap.pTotal === 'number' ? snap.pTotal : null;
    snap.bTotal = typeof snap.bTotal === 'number' ? snap.bTotal : null;
    snap.bet = snap.bet || 0; snap.deckN = snap.deckN || 0;
    snap.msg = snap.msg || ''; snap.lastWin = snap.lastWin || 0;
    snap.revealed = !!snap.revealed; snap.over = !!snap.over;
    snap.winner = typeof snap.winner === 'number' ? snap.winner : -2;
    snap.rule = snap.rule || 0; snap.streak = snap.streak || 0; snap.moves = snap.moves || 0;
    return snap;
  }
  function applySnapshot(snap) {
    if (!snap || snap.seq <= appliedSeq) return;
    snap = normalizeSnapshot(snap);
    if (room && room.isHost) { appliedSeq = snap.seq; return; }
    var prev = G, wasOver = G && G.over;
    appliedSeq = snap.seq; G = snap; localLock = false;
    rule = snap.rule;
    /* animate a newly dealt/drawn card */
    var g = geo();
    [['p', snap.pCards, snap.pN, prev && prev.pN], ['b', snap.bCards, snap.bN, prev && prev.bN]].forEach(function (s) {
      if (prev && s[2] > (s[3] || 0)) {
        var to = slotPos(s[0], s[2] - 1, s[2], g);
        var card = s[1] && s[1][s[2] - 1];
        anims.push({ card: card || null, back: !card, fx: g.deckX, fy: g.deckY, tx: to.x, ty: to.y, t: 0 });
        sDeal();
      }
    });
    if (snap.msg) resultEl.textContent = snap.msg;
    else if (snap.phase === 'bet') resultEl.textContent = 'Hand ' + snap.handNo + ' of ' + snap.handsTotal + ': ' + names()[snap.bettor] + ' bet, ' + names()[1 - snap.bettor] + ' are the bank.';
    else if (snap.phase === 'player') resultEl.textContent = names()[snap.bettor] + ' bet ' + snap.bet + '. Card or stand?';
    else if (snap.phase === 'bank') resultEl.textContent = names()[snap.bettor] + ' stand' + (snap.pTotal !== null ? ' on ' + fmtT(snap.pTotal) : '') + '. The bank plays.';
    if (!snap.over && panelOpen && againMe) hidePanel();
    controlsSig = ''; updateUI();
    if (snap.over && !wasOver) after(1.4, matchOver);
    if (!snap.over) { againMe = false; againPeer = false; }
  }
  function requestRematch() {
    againMe = true;
    if (room) { if (!room.sendDirect({ k: 'again' }, { reliable: true })) room.send('again', { k: 'again' }); }
    showPanel('Match over', 'Waiting for your rival to accept the rematch…', 'Waiting…', function () {}, 'Leave match', openMenu);
    checkRematch();
  }
  function checkRematch() {
    if (!room || !room.isHost || !againMe || !againPeer) return;
    againMe = false; againPeer = false;
    hidePanel(); timers = [];
    resetMatch(1 - S.firstBettor);         // first bettor swaps
    viewer = 0;
    resultEl.textContent = 'New match — ' + names()[S.bettor] + ' bet first.';
    broadcast(); controlsSig = ''; updateUI();
  }
  function startOnline(r) {
    room = r; mode = 'online'; mySlot = r.isHost ? 0 : 1; viewer = mySlot;
    playing = true; paused = false; passOpen = false; localLock = false;
    againMe = false; againPeer = false; timers = [];
    stateSeq = 0; appliedSeq = 0; G = null; waitingShown = false; controlsSig = '';
    lastPeerSeen = performance.now(); lastPeerBeat = 0; beatTimer = 0;
    startEl.classList.add('hidden'); passEl.classList.add('hidden');
    stageEl.classList.remove('hidden'); hudEl.classList.remove('hidden');
    hidePanel(); resize();
    if (r.isHost) {
      resetMatch(0);                       // host bets first
      resultEl.textContent = 'You bet first. ' + matchHands + ' hands, 200 chips each, the bank swaps every hand.';
      broadcast();
    } else {
      resultEl.textContent = 'Your rival bets first; you are the bank.';
    }
    updateUI();
    r.on('state', function (s) { lastPeerSeen = performance.now(); if (s) applySnapshot(s); });
    function onMsg(m) {
      if (!m || m.mine) return;
      lastPeerSeen = performance.now();
      var d = m.d || m;
      if (!d.k && m.type) d = { k: m.type, a: d.a, v: d.v };
      if (d.k === 'act') hostReceiveAct(d.a, d.v);
      else if (d.k === 'again') { againPeer = true; checkRematch(); }
    }
    r.on('event', onMsg);
    r.on('direct-message', onMsg);
    r.on('players-data', function (all) {
      Object.keys(all || {}).forEach(function (uid) {
        if (uid !== r.uid && all[uid] && all[uid].t && all[uid].t !== lastPeerBeat) {
          lastPeerBeat = all[uid].t; lastPeerSeen = performance.now();
        }
      });
    });
    r.on('player-left', function () { leftAlone('Your rival left the game.'); });
    r.on('closed', function (ev) { if (ev && ev.reason !== 'left') leftAlone('The game was closed.'); });
  }
  function leftAlone(text) {
    if (!playing || mode !== 'online') return;
    showPanel('Online', text, 'Main menu', openMenu, 'Main menu', openMenu);
  }
  function leaveOnline() {
    if (room) { var r = room; room = null; try { r.leave(); } catch (e) {} }
  }

  /* ---------- screens ---------- */
  var primaryFn = null, secondaryFn = null;
  function showPanel(eyebrow, text, primary, pf, secondary, sf) {
    document.getElementById('ov-title').textContent = eyebrow;
    document.getElementById('ov-text').textContent = text;
    var p = document.getElementById('ov-primary'), s = document.getElementById('ov-secondary');
    p.textContent = primary; s.textContent = secondary;
    primaryFn = pf; secondaryFn = sf;
    overlayEl.classList.remove('hidden'); panelOpen = true;
    controlsSig = '';
    p.focus();
  }
  function hidePanel() { overlayEl.classList.add('hidden'); panelOpen = false; paused = false; controlsSig = ''; }
  document.getElementById('ov-primary').addEventListener('click', function (e) { e.currentTarget.blur(); sClick(); if (primaryFn) primaryFn(); });
  document.getElementById('ov-secondary').addEventListener('click', function (e) { e.currentTarget.blur(); sClick(); if (secondaryFn) secondaryFn(); });

  function startLocal(m, swapFirst) {
    leaveOnline();
    mode = m; mySlot = 0; playing = true; paused = false; timers = []; passOpen = false;
    sessionFirst = swapFirst ? 1 - sessionFirst : 0;
    viewer = m === 'duo' ? sessionFirst : 0;
    startEl.classList.add('hidden'); passEl.classList.add('hidden');
    stageEl.classList.remove('hidden'); hudEl.classList.remove('hidden');
    hidePanel(); resize();
    resetMatch(m === 'duo' ? sessionFirst : 0);
    resultEl.textContent = m === 'cpu'
      ? 'Place your bet. Get close to 7½ without going over.'
      : 'Hand 1 of ' + matchHands + ': ' + names()[S.bettor] + ' bet, ' + names()[bankSlot()] + ' are the bank. 200 chips each.';
    controlsSig = ''; updateUI();
    if (m === 'duo') {
      passTo(sessionFirst, resultEl.textContent + ' ' + names()[sessionFirst] + ', choose your bet.');
    }
  }
  function openMenu() {
    leaveOnline();
    playing = false; paused = false; passOpen = false; timers = [];
    hidePanel(); passEl.classList.add('hidden');
    stageEl.classList.add('hidden'); hudEl.classList.add('hidden');
    startEl.classList.remove('hidden');
    updateRecord();
  }
  function pauseGame() {
    if (!playing || panelOpen || passOpen) return;
    var v = view(); if (!v || v.over) return;
    if (mode === 'online') {
      showPanel('Paused', 'Online games keep going — your rival can still play.', 'Resume', hidePanel, 'Leave game', openMenu);
    } else {
      paused = true;
      showPanel('Paused', hudScore.textContent + ' · ' + hudDeck.textContent,
        'Resume', hidePanel, 'Main menu', openMenu);
    }
  }
  function segGroup(selector, current, apply) {
    document.querySelectorAll(selector).forEach(function (b) {
      var val = +b.dataset.level;
      b.setAttribute('aria-pressed', String(val === current));
      b.classList.toggle('on', val === current);
      b.addEventListener('click', function () {
        apply(val); sClick();
        document.querySelectorAll(selector).forEach(function (x) {
          var xv = +x.dataset.level;
          x.classList.toggle('on', xv === val);
          x.setAttribute('aria-pressed', String(xv === val));
        });
        b.blur();
      });
    });
  }
  segGroup('.seg-btn.rule', rule, function (v) { rule = v; store('rule', v); });
  segGroup('.seg-btn.hands', matchHands, function (v) { matchHands = v; });
  document.getElementById('btn-cpu').addEventListener('click', function (e) { e.currentTarget.blur(); sClick(); startLocal('cpu'); });
  document.getElementById('btn-duo').addEventListener('click', function (e) { e.currentTarget.blur(); sClick(); startLocal('duo'); });
  document.getElementById('btn-online').addEventListener('click', function (e) {
    e.currentTarget.blur(); sClick();
    if (!window.PewPlayLobby) return;
    window.PewPlayLobby.open({ game: GAME_ID, max: 2, title: 'Play online', gameTitle: 'Sette e Mezzo', onReady: startOnline, onCancel: openMenu });
  });
  document.getElementById('btn-pause').addEventListener('click', function (e) { e.currentTarget.blur(); pauseGame(); });
  var soundBtn = document.getElementById('btn-sound');
  function syncSound() { soundBtn.setAttribute('aria-pressed', String(!muted)); soundBtn.setAttribute('aria-label', muted ? 'Sound off' : 'Sound on'); }
  soundBtn.addEventListener('click', function (e) { e.currentTarget.blur(); muted = !muted; store('muted', muted); syncSound(); if (!muted) sClick(); });
  syncSound(); updateRecord();

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      hiddenSince = performance.now();
      if (playing && mode !== 'online' && !panelOpen && !passOpen) pauseGame();
    } else hiddenSince = 0;
  });
  window.addEventListener('pagehide', leaveOnline);

  /* ---------- main loop: timers, animations, heartbeat ---------- */
  var last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing && (!paused || mode === 'online')) {
      for (var i = timers.length - 1; i >= 0; i--) {
        timers[i].t -= dt;
        if (timers[i].t <= 0) { var fn = timers[i].fn; timers.splice(i, 1); fn(); }
      }
      anims.forEach(function (a) { a.t += dt * 3.8; });
      anims = anims.filter(function (a) { return a.t < 1; });
      bursts.forEach(function (b) { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 260 * dt; });
      bursts = bursts.filter(function (b) { return b.t < 1; });
      if (playing) draw();
    }
    if (mode === 'online' && room && playing) {
      beatTimer -= dt;
      if (beatTimer <= 0) { beatTimer = 2; try { room.setMine({ t: Date.now() }); } catch (e) {} }
      var v = view();
      var silent = (now - lastPeerSeen) / 1000;
      if (silent > 30 && v && !v.over) { leftAlone('Your rival lost the connection or closed the game.'); lastPeerSeen = now; }
      else if (silent > 9 && !panelOpen && v && !v.over && !waitingShown) {
        waitingShown = true;
        showPanel('Online', 'Waiting for your rival…', 'Keep waiting', hidePanel, 'Leave game', openMenu);
      }
      if (silent <= 9) waitingShown = false;
      if (hiddenSince && now - hiddenSince > 15000) openMenu();
    }
  }
  resetMatch(0);
  playing = false;
  resize();
  requestAnimationFrame(frame);
})();
