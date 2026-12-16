// Automated multiplayer test (two simulated remote users, relay path).
// Run: node tests/multiplayer.test.cjs [--delay ms] [--jitter ms] [--duplicate 0..1] [--seed n]
// See tests/README.md.
// sette-e-mezzo online relay, finto Firebase semantica RTDB vera, diretto off.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  fs.readFile(path.join(root, p), (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'text/plain' }); res.end(d); } });
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const logs = [];
(async () => {
  await new Promise(r => server.listen(0, r));
  const url = 'http://127.0.0.1:' + server.address().port + '/index.html';
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 800, height: 600 }, reducedMotion: 'reduce' });
  const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
  await ctx.addInitScript(() => {
    delete window.RTCPeerConnection;
    window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 100);
    window.__msgs = [];
    try { const bc = new BroadcastChannel('fakefb'); bc.onmessage = m => { try { const s = JSON.stringify(m.data); if (s.includes('"handsTotal"')) window.__msgs.push(s); } catch (e) {} }; } catch (e) {}
    try { localStorage.setItem('sette-e-mezzo:muted', 'true'); } catch (e) {}
  });
  const __arg=(n,d)=>{const i=process.argv.indexOf('--'+n);return i>=0?+process.argv[i+1]:d;};
  await ctx.addInitScript(o=>{window.__FAKE_FB__=o;},{delay:__arg('delay',0),jitter:__arg('jitter',0),duplicate:__arg('duplicate',0),seed:__arg('seed',12345)});
  await ctx.route('https://www.gstatic.com/firebasejs/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: fake }));
  async function mkPage(name) {
    const p = await ctx.newPage();
    p.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !/AudioContext/.test(m.text())) logs.push(name + ' console.' + m.type() + ': ' + m.text()); });
    p.on('pageerror', e => logs.push(name + ' PAGEERROR: ' + e.message + (e.stack ? ' | ' + e.stack.split('\n').slice(0, 3).join(' ') : '')));
    await p.goto(url);
    return p;
  }
  const host = await mkPage('HOST'), guest = await mkPage('GUEST');
  const pages = [host, guest];
  await sleep(500);
  await host.click('.seg-btn.hands[data-level="6"]');
  await host.click('#btn-online');
  await host.waitForSelector('.ppl-btn.primary', { timeout: 20000 });
  await host.click('.ppl-btn.primary');
  await host.waitForSelector('.ppl-code', { timeout: 30000 });
  const code = (await host.$eval('.ppl-code', e => e.textContent)).trim();
  console.log('CODE', code);
  await guest.click('#btn-online');
  await guest.waitForSelector('.ppl-box .ppl-btn', { timeout: 20000 });
  const btns = await guest.$$('.ppl-box .ppl-btn');
  await btns[1].click();
  await guest.fill('.ppl-input', code);
  await guest.keyboard.press('Enter');
  await sleep(3500);
  const info = async p => p.evaluate(() => ({
    result: document.getElementById('result').textContent,
    hud: document.getElementById('scoreboard').textContent.replace(/\s+/g,' '),
    deck: document.getElementById('hud-deck').textContent,
    aria: document.getElementById('game').getAttribute('aria-label'),
    panel: !document.getElementById('overlay').classList.contains('hidden'),
    title: document.getElementById('ov-title').textContent,
    text: document.getElementById('ov-text').textContent.replace(/\n/g, ' | '),
    primary: document.getElementById('ov-primary').textContent,
    controls: [...document.querySelectorAll('#controls button')].map(b => b.textContent + (b.disabled ? '(off)' : '')).join(','),
    msgs: (window.__msgs || []).length,
  }));
  const show = async label => console.log(label, 'HOST', JSON.stringify(await info(host)), 'GUEST', JSON.stringify(await info(guest)));
  await show('join');

  // privacy: snapshot guest: bCards presente solo se revealed; pCards solo se guest bettor o fase bank/done/over
  async function privacyCheck(label) {
    const res = await guest.evaluate(() => {
      let snaps = 0, leak = 0, covered = 0;
      const asArr = v => { if (Array.isArray(v)) return v; const o = []; if (v && typeof v === 'object') for (const k of Object.keys(v)) if (/^\d+$/.test(k)) o[Number(k)] = v[k]; return o; };
      for (const raw of window.__msgs) {
        let m; try { m = JSON.parse(raw); } catch (e) { continue; }
        const v = m && m.v;
        if (v && typeof v === 'object' && 'handsTotal' in v && 'seq' in v) {
          snaps++;
          const b = asArr(v.bCards).filter(c => c && c.v > 0);
          if (b.length && !v.revealed) leak++;
          if ((v.bN || 0) > 0 && !v.revealed) covered++;
          const p = asArr(v.pCards).filter(c => c && c.v > 0);
          const pAllowed = v.bettor === 1 || v.phase === 'bank' || v.phase === 'done' || v.phase === 'over';
          if (p.length && !pAllowed) leak++;
          if ('deck' in v || 'pHand' in v || 'bHand' in v) leak++;
        }
      }
      return { snaps, leak, covered };
    });
    console.log('PRIVACY', label, JSON.stringify(res));
    return res;
  }
  async function latestSnap() {
    return guest.evaluate(() => {
      for (let i = window.__msgs.length - 1; i >= 0; i--) {
        try { const m = JSON.parse(window.__msgs[i]); const v = m && m.v;
          if (v && typeof v === 'object' && 'handsTotal' in v && 'seq' in v)
            return { seq: v.seq, phase: v.phase, bettor: v.bettor, handNo: v.handNo, over: !!v.over,
              stacks: v.stacks, pN: v.pN, bN: v.bN, pTotal: v.pTotal, bTotal: v.bTotal,
              hasPCards: 'pCards' in v, hasBCards: 'bCards' in v, winner: v.winner };
        } catch (e) {}
      }
      return null;
    });
  }
  async function clickBtn(page, re) {
    return page.evaluate(rx => {
      const b = [...document.querySelectorAll('#controls button')].find(x => new RegExp(rx).test(x.textContent) && !x.disabled);
      if (b) { b.click(); return b.textContent; } return null;
    }, re.source);
  }
  async function playMatch(label) {
    let actions = 0, lastSeq = -1, lastProgress = Date.now();
    for (let step = 0; step < 400; step++) {
      const snap = await latestSnap();
      if (snap && snap.over) {
        const h = await info(host), g = await info(guest);
        if (h.panel && g.panel && /Play again/.test(h.primary) && /Play again/.test(g.primary)) {
          await show(label + ' over');
          console.log(label, 'match over, actions', actions, 'snap', JSON.stringify(snap));
          return { ok: true, matchOver: true, stacks: snap.stacks };
        }
        await sleep(400); continue;
      }
      if (!snap) { await sleep(400); continue; }
      if (snap.seq !== lastSeq) { lastSeq = snap.seq; lastProgress = Date.now(); }
      const actor = snap.phase === 'bet' || snap.phase === 'player' ? snap.bettor
        : snap.phase === 'bank' ? 1 - snap.bettor : 0;
      let clicked = null;
      if (snap.phase === 'bet') clicked = await clickBtn(pages[actor], /^Deal/);
      else if (snap.phase === 'player' || snap.phase === 'bank') clicked = await clickBtn(pages[actor], /^Stand$/);
      else if (snap.phase === 'done') clicked = await clickBtn(host, /^Next hand$/);
      if (clicked) { actions++; if (actions % 6 === 0) console.log(label, 'actions', actions, 'snap', JSON.stringify(snap)); }
      await sleep(350);
      if (Date.now() - lastProgress > 30000) {
        await guest.screenshot({ path: 'sette-e-mezzo-stuck-guest.png' }); await host.screenshot({ path: 'sette-e-mezzo-stuck-host.png' });
        await show(label + ' STUCK'); console.log(label, 'snap', JSON.stringify(snap), 'actions', actions);
        return { ok: false };
      }
    }
    await show(label + ' end-loop');
    return { ok: false };
  }

  const r1 = await playMatch('match1');
  console.log('match1', JSON.stringify(r1));
  const priv1 = await privacyCheck('after-match1');
  let r2 = { ok: false };
  if (r1.ok && r1.matchOver) {
    await host.click('#ov-primary'); await sleep(800);
    await guest.click('#ov-primary'); await sleep(2500);
    await show('rematch');
    r2 = await playMatch('match2-rematch');
    console.log('match2', JSON.stringify(r2));
  }
  const priv2 = await privacyCheck('final');
  console.log('--- ERROR LOGS (' + logs.length + ') ---');
  logs.slice(0, 15).forEach(l => console.log(l));
  await browser.close(); server.close();
  process.exit(logs.length || !r1.ok || !r2.ok || priv1.leak || priv2.leak || !priv2.snaps ? 2 : 0);
})().catch(e => { console.error('SCRIPT FAIL', e.message); logs.slice(0, 15).forEach(l => console.log(l)); process.exit(1); });
