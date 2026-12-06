// Preizkus potisnih obvestil na strani aplikacije (Chromium + lažni Firebase SDK + lažen service worker in FCM).
// Preveri: žeton vsake naprave se shrani posebej (iPhone in drug telefon se ne prepisujeta), stanje »ok« samo ob uspešnem
// shranjevanju, rezerva za starejša pravila Firestore ter gumb »Preizkusi strežnik« v vseh štirih izidih.
// Zagon: node push-test.js   (potrebuje Node 18+ in paket playwright z Chromiumom; omrežja ne uporablja)
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { install } = require('./mock-firebase.js');
const ROOT = __dirname;
const CFG = `window.KP_CONFIG={mode:'firebase',userDomain:'rp-brezice.example',sdkVersion:'10.14.1',offline:true,webPush:{vapidKey:'BTEST-vapid-key'},firebase:{apiKey:'AIzaSyD-test1234567890abcdefghijklmnopq',authDomain:'moj.firebaseapp.com',projectId:'moj',appId:'1:123456789012:web:abcdef1234567890',messagingSenderId:'123456789012'}};`;
const MIME = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.png':'image/png', '.webmanifest':'application/manifest+json', '.svg':'image/svg+xml' };
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  if (p === '/config.js'){ s.writeHead(200, { 'content-type':'text/javascript' }); return s.end(CFG); }
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
/* firebase-messaging.js: getToken vrne žeton naprave in ustvari naročnino (kot pravi iPhone po dovoljenju) */
const MSG = `export const getMessaging = () => ({}); export const isSupported = async () => true;
export const getToken = async () => { const g = globalThis; if (g.__tokenErr) throw new Error(g.__tokenErr); g.__reg.pushManager._s = g.__reg.pushManager._s || { endpoint:'https://web.push.apple.com/x', unsubscribe: async () => { g.__reg.pushManager._s = null; return true; } }; return g.__TOKEN; };
export const deleteToken = async () => true;`;
const UID = 'uid-voznik-0001', EMAIL = 'voznik@rp-brezice.example', PW = 'dolgo-geslo-123';
const state = (o, docs) => Object.assign({ users:[{ email:EMAIL, pw:PW, uid:UID }], docs:Object.assign({ ['users/' + UID]:{ name:'Voznik Test', role:'voznik', active:true } }, docs || {}) }, o || {});
let ok = 0, bad = 0;
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const b = await chromium.launch();
  /* Nova naprava = nov brskalniški kontekst (lasten localStorage, torej lasten deviceId). */
  const device = async (token, st) => {
    const c = await b.newContext({ serviceWorkers:'block' });
    await c.route(u => !/127\.0\.0\.1|gstatic\.com/.test(u.hostname), r => r.abort());
    await c.route(/^https:\/\/www\.gstatic\.com\/firebasejs\/10\.14\.1\/firebase-messaging\.js$/, r => r.fulfill({ status:200, contentType:'text/javascript', headers:{ 'access-control-allow-origin':'*' }, body:MSG }));
    await install(c, st);
    await c.addInitScript(t => {
      globalThis.__TOKEN = t;
      const reg = { installing:null, waiting:null, active:{ state:'activated', scriptURL:location.origin + '/sw.js', addEventListener(){} }, scope:location.origin + '/',
        pushManager:{ _s:null, getSubscription: async () => reg.pushManager._s, subscribe: async () => (reg.pushManager._s = { endpoint:'x', unsubscribe: async () => { reg.pushManager._s = null; return true; } }) },
        showNotification: async (title, o) => { (globalThis.__shown = globalThis.__shown || []).push([title, o && o.body]); }, addEventListener(){}, update: async () => {} };
      globalThis.__reg = reg;
      const sw = { register: async () => reg, getRegistrations: async () => [], getRegistration: async () => reg, ready: Promise.resolve(reg), controller:{}, addEventListener(){}, removeEventListener(){} };
      Object.defineProperty(navigator, 'serviceWorker', { value:sw, configurable:true });
      Object.defineProperty(Notification, 'permission', { get: () => 'granted', configurable:true });
    }, token);
    const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://127.0.0.1:' + srv.address().port + '/'); await p.waitForSelector('#loginForm');
    await p.fill('#lu', 'voznik'); await p.fill('#lp', PW); await p.click('#loginForm button[type=submit]');
    await p.waitForFunction(() => typeof ME !== 'undefined' && ME && typeof NOTIF !== 'undefined' && !['idle', 'busy'].includes(NOTIF.pushState), null, { timeout:15000 }).catch(() => {});
    await p.waitForTimeout(600);
    return { c, p, errs };
  };
  const info = p => p.evaluate(u => ({ push:NOTIF.pushState, user:globalThis.__FB.docs['users/' + u], docs:globalThis.__FB.docs }), UID);
  const test = async (name, fn) => { try { await fn(); ok++; console.log('  ✓ ' + name); } catch(e){ bad++; console.log('  ✗ ' + name + ' – ' + String(e.message).slice(0, 700)); } };

  let docsAfterA = null;
  await test('prva naprava (iPhone): žeton se shrani v webTokens in webToken, stanje je »ok«', async () => {
    const d = await device('TOKEN-A', state()); const t = await info(d.p);
    assert.strictEqual(t.push, 'ok'); assert.strictEqual(t.user.webToken, 'TOKEN-A');
    const ent = Object.values(t.user.webTokens || {}); assert.strictEqual(ent.length, 1); assert.strictEqual(ent[0].t, 'TOKEN-A');
    assert.deepStrictEqual(d.errs, []); docsAfterA = t.docs; await d.c.close();
  });
  await test('druga naprava istega računa NE prepiše prve: v webTokens sta oba žetona', async () => {
    const d = await device('TOKEN-B', state({}, JSON.parse(JSON.stringify(docsAfterA)))); const t = await info(d.p);
    const toks = Object.values(t.user.webTokens || {}).map(x => x.t).sort(); assert.deepStrictEqual(toks, ['TOKEN-A', 'TOKEN-B']); assert.strictEqual(t.push, 'ok'); await d.c.close();
  });
  await test('starejša pravila Firestore (polje webTokens zavrnjeno): shrani se vsaj webToken, stanje »ok«', async () => {
    const d = await device('TOKEN-C', state({ denyWrite:[{ path:'^users/', keys:['webTokens'] }] })); const t = await info(d.p);
    assert.strictEqual(t.user.webToken, 'TOKEN-C'); assert.ok(!t.user.webTokens); assert.strictEqual(t.push, 'ok'); await d.c.close();
  });
  await test('shranjevanje žetona ne uspe: stanje je »savefail« in kartica to pove (ne več lažni »ok«)', async () => {
    const d = await device('TOKEN-D', state({ denyWrite:[{ path:'^users/' }] })); const t = await info(d.p);
    assert.strictEqual(t.push, 'savefail');
    const txt = await d.p.evaluate(() => document.getElementById('view').innerText); assert.ok(/ni bilo mogoče shraniti v bazo/.test(txt), txt.slice(0, 300)); await d.c.close();
  });
  await test('savefail: na kartici je gumb »Vklopi obvestila«; ko se zapis spet dovoli, ponovni pritisk takoj shrani žeton (brez čakanja 2 minut)', async () => {
    const d = await device('TOKEN-G', state({ denyWrite:[{ path:'^users/' }] })); let t = await info(d.p);
    assert.strictEqual(t.push, 'savefail');
    await d.p.evaluate(() => { document.querySelectorAll('#view details').forEach(x => { x.open = true; }); });
    const btn = await d.p.$('button[data-act="notifOn"]'); assert.ok(btn, 'gumb »Vklopi obvestila« manjka ob težavi');
    await d.p.evaluate(() => { globalThis.__FB.denyWrite = []; });   // pravila so zdaj objavljena
    await btn.click();
    await d.p.waitForFunction(() => NOTIF.pushState === 'ok', null, { timeout:8000 });
    t = await info(d.p); assert.strictEqual(t.user.webToken, 'TOKEN-G'); assert.strictEqual(Object.values(t.user.webTokens || {})[0].t, 'TOKEN-G'); await d.c.close();
  });
  const serverRun = async (mode, wait) => {
    const d = await device('TOKEN-E', state({ pushServer:{ mode } }));
    await d.p.evaluate(() => { document.querySelectorAll('#view details').forEach(x => { x.open = true; }); });
    const btn = await d.p.$('button[data-act="pushTest"]'); assert.ok(btn, 'gumb »Preizkusi strežnik« manjka');
    await btn.click();
    await d.p.waitForFunction(() => NOTIF.testState !== 'wait' && NOTIF.testState !== 'idle', null, { timeout:wait });
    /* kartica se osveži z zamikom (scheduleRender, 60 ms), zato počakamo, da je rezultat res izpisan */
    await d.p.waitForFunction(() => document.getElementById('view').innerText.includes(NOTIF.testMsg.slice(0, 40)), null, { timeout:3000 }).catch(() => {});
    const r = await d.p.evaluate(() => ({ st:NOTIF.testState, msg:NOTIF.testMsg, view:document.getElementById('view').innerText, rec:globalThis.__FB.docs }));
    assert.ok(r.view.includes(r.msg.slice(0, 40)), 'rezultat ni viden v kartici'); await d.c.close(); return r;
  };
  await test('preizkus strežnika, vse v redu: »Strežnik deluje« in navodilo za iPhone nastavitve', async () => { const r = await serverRun('ok', 15000); assert.strictEqual(r.st, 'ok'); assert.ok(/oddal na 1 napravo/.test(r.msg) && /Nastavitve → Obvestila/.test(r.msg)); assert.ok(/Strežnik deluje/.test(r.view)); });
  await test('preizkus strežnika, žeton mrtev: težava z Apple/Google kodo', async () => { const r = await serverRun('dead', 15000); assert.strictEqual(r.st, 'bad'); assert.ok(/registration-token-not-registered/.test(r.msg) && /Vklopi obvestila/.test(r.msg)); });
  await test('preizkus strežnika, žetona ni v profilu: pove, kaj storiti', async () => { const r = await serverRun('notokens', 15000); assert.strictEqual(r.st, 'bad'); assert.ok(/ni nobenega potisnega žetona/.test(r.msg)); });
  await test('preizkus strežnika, funkcija ni nameščena (ni odziva): po 25 s pove, da funkcija pushSelfTest verjetno ni nameščena', async () => { const r = await serverRun('silent', 40000); assert.strictEqual(r.st, 'noreply'); assert.ok(/pushSelfTest/.test(r.msg) && /Blaze/.test(r.msg)); });
  await test('pravila Firestore še brez pushTests: jasno sporočilo namesto tihe napake', async () => {
    const d = await device('TOKEN-F', state({ denyWrite:[{ path:'^pushTests/' }] }));
    await d.p.evaluate(() => { document.querySelectorAll('#view details').forEach(x => { x.open = true; }); }); await d.p.click('button[data-act="pushTest"]');
    await d.p.waitForFunction(() => NOTIF.testState !== 'wait' && NOTIF.testState !== 'idle', null, { timeout:15000 });
    const m = await d.p.evaluate(() => NOTIF.testMsg); assert.ok(/firestore\.rules/.test(m), m); await d.c.close();
  });
  await b.close(); srv.close(); console.log(`\n${ok} uspešnih, ${bad} neuspešnih`); process.exit(bad ? 1 : 0);
})();
