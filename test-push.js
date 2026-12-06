'use strict';
/* Lokalni preizkus logike potisnih obvestil. Zagon: node functions/test-push.js  (brez omrežja, brez namestitve paketov).
   Firebase paketi so nadomeščeni z lažnimi, zato preizkus ne pošlje ničesar in ne potrebuje računa. */
const assert = require('assert'), Module = require('module'), path = require('path');
const lib = require('./push-lib.js');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('  ok  ' + name); };

/* ---------- 1) čista logika ---------- */
const doc = (o = {}) => Object.assign({ date: '2026-12-07', uid: 'u1', vehName: 'Avto 04', depart: '06:30', names: ['A', 'B'], pubAt: 'p1', at: 'a1', by: 'disp',
  rides: { r1: { nr: 1, name: 'Pacient 1', pickT: '07:00', dropT: '07:40', time: '08:00', from: 'X', to: 'Y', mode: 'sede', note: '' } },
  trips: [{ kind: 'to', depart: '06:30', stops: [{ t: '07:00', rideIds: ['r1'] }, { t: '07:40', rideIds: [] }] }] }, o);
ok('tokenMap: vsi viri, brez dvojnikov', () => {
  const m = lib.tokenMap({ fcmToken: 'A', webToken: 'B', webTokens: { d1: { t: 'B', at: 'x' }, d2: { t: 'C', at: 'x' } }, tokens: ['D', 'A'] });
  assert.deepStrictEqual([...m.keys()].sort(), ['A', 'B', 'C', 'D']);
  assert.strictEqual(m.get('B').length, 2);
  assert.deepStrictEqual(lib.tokenMap({}).size, 0);
});
ok('deadPatch odstrani žeton z vseh mest', () => {
  const fv = { delete: () => '__DEL__', arrayRemove: t => ({ rm: t }) };
  const p = lib.deadPatch('B', [{ f: 'webToken' }, { f: 'webTokens', k: 'dev1' }, { f: 'webTokens', k: 'bad key!' }], fv);
  assert.deepStrictEqual(p, { webToken: null, 'webTokens.dev1': '__DEL__' });
});
ok('prva objava → »Razpored je objavljen«', () => assert.strictEqual(lib.buildMessage(null, doc(), false).title, 'Razpored je objavljen'));
ok('ponovna objava brez sprememb → obvestilo', () => assert.strictEqual(lib.buildMessage(doc(), doc({ pubAt: 'p2' }), true).title, 'Razpored je objavljen'));
ok('sprememba ure brez nove objave → »posodobljen«', () => {
  const b = doc(), a = doc({ rides: { r1: Object.assign({}, doc().rides.r1, { pickT: '07:10' }) } });
  const m = lib.buildMessage(b, a, false); assert.strictEqual(m.title, 'Razpored je posodobljen'); assert.ok(/sprememba/.test(m.body));
});
ok('spremenjena ura postanka (trips) brez drugih sprememb → obvestilo', () => {
  const a = doc({ trips: [{ kind: 'to', depart: '06:30', stops: [{ t: '07:05', rideIds: ['r1'] }, { t: '07:40', rideIds: [] }] }] });
  assert.ok(lib.buildMessage(doc(), a, false));
});
ok('samo nr ali samo ocena (est) → brez obvestila', () => {
  const a = doc({ rides: { r1: Object.assign({}, doc().rides.r1, { nr: 9 }) }, trips: [{ kind: 'to', depart: '06:30', est: true, stops: [{ t: '07:00', rideIds: ['r1'] }, { t: '07:40', rideIds: [] }] }] });
  assert.strictEqual(lib.buildMessage(doc(), a, false), null);
});

/* ---------- 2) strežniška funkcija z lažnimi paketi ---------- */
const calls = [], updates = [], writes = [], logs = [];
let users = {}, respond = null;
const FV = { delete: () => '__DEL__', arrayRemove: (...a) => ({ rm: a }) };
const fakeDb = { collection: name => ({ doc: id => ({
  get: async () => ({ exists: name === 'users' && !!users[id], data: () => users[id] }),
  update: async p => { updates.push({ name, id, p }); },
  set: async p => { writes.push({ name, id, p }); } }) }) };
const stubs = {
  'firebase-functions/v2/firestore': { onDocumentWritten: (opts, fn) => { fn.opts = opts; return fn; } },
  'firebase-admin/app': { initializeApp: () => {} },
  'firebase-admin/firestore': { getFirestore: () => fakeDb, FieldValue: FV },
  'firebase-admin/messaging': { getMessaging: () => ({ sendEachForMulticast: async m => { calls.push(m); return respond ? respond(m) : { responses: m.tokens.map(() => ({ success: true })) }; } }) }
};
const origLoad = Module._load;
Module._load = function(req, ...rest){ return stubs[req] || origLoad.call(this, req, ...rest); };
const origLog = console.log; console.log = (...a) => logs.push(a);
const fns = require(path.join(__dirname, 'functions', 'index.js'));
console.log = origLog;
Module._load = origLoad;

const snap = d => ({ exists: !!d, data: () => d });
const ev = (before, after, params) => ({ data: { before: snap(before), after: snap(after) }, params });
const reset = () => { calls.length = 0; updates.length = 0; writes.length = 0; logs.length = 0; respond = null; };
const run = async (fn, e) => { const q = console.log; console.log = (...a) => logs.push(a); try { await fn(e); } finally { console.log = q; } };
(async () => {
  ok('funkciji sta v regiji europe-west1', () => { assert.strictEqual(fns.notifyCrewChange.opts.region, 'europe-west1'); assert.strictEqual(fns.pushSelfTest.opts.region, 'europe-west1'); });

  reset(); users.u1 = { active: true, fcmToken: 'andr', webToken: 'iphone', webTokens: { devA: { t: 'iphone', at: 'x' }, devB: { t: 'ipad', at: 'x' } } };
  await run(fns.notifyCrewChange, ev(null, doc(), { docId: '2026-12-07_u1' }));
  ok('prva objava: sporočilo gre na VSE naprave (Android, iPhone, iPad)', () => {
    assert.strictEqual(calls.length, 1); assert.deepStrictEqual([...calls[0].tokens].sort(), ['andr', 'ipad', 'iphone']);
    assert.strictEqual(calls[0].webpush.data.title, 'Razpored je objavljen'); assert.strictEqual(calls[0].webpush.headers.Urgency, 'high');
    assert.ok(Object.values(calls[0].data).every(v => typeof v === 'string'));
  });

  reset();
  await run(fns.notifyCrewChange, ev(doc(), doc({ pubAt: 'p2', at: 'a2' }), { docId: '2026-12-07_u1' }));
  ok('ponovna objava enakega razporeda (nov pubAt) → obvestilo', () => assert.strictEqual(calls.length, 1));

  reset();
  await run(fns.notifyCrewChange, ev(doc(), doc({ at: 'a3', by: 'drugi' }), { docId: '2026-12-07_u1' }));
  ok('zapis samo z novim at/by (brez nove objave) → brez obvestila', () => assert.strictEqual(calls.length, 0));

  reset();
  const ch = doc({ rides: { r1: Object.assign({}, doc().rides.r1, { time: '09:00' }) } });
  await run(fns.notifyCrewChange, ev(doc(), ch, { docId: '2026-12-07_u1' }));
  ok('sprememba razporeda → obvestilo »posodobljen«', () => { assert.strictEqual(calls.length, 1); assert.strictEqual(calls[0].notification.title, 'Razpored je posodobljen'); });

  reset(); users.u1 = { active: true, webToken: 'iphone', webTokens: { devA: { t: 'iphone', at: 'x' }, devB: { t: 'ipad', at: 'x' } } };
  respond = m => ({ responses: m.tokens.map(t => t === 'ipad' ? { success: false, error: { code: 'messaging/registration-token-not-registered', message: 'gone' } } : { success: true }) });
  await run(fns.notifyCrewChange, ev(null, doc(), { docId: '2026-12-07_u1' }));
  ok('mrtev žeton se odstrani, živi ostane', () => {
    assert.strictEqual(updates.length, 1); assert.deepStrictEqual(updates[0].p, { 'webTokens.devB': '__DEL__' });
    const l = logs.find(x => x[0] === 'notifyCrewChange'); assert.strictEqual(l[1].uspeh, 1); assert.strictEqual(l[1].neuspeh, 1); assert.strictEqual(l[1].pociscenih, 1);
  });

  reset(); users.u1 = { active: true };
  await run(fns.notifyCrewChange, ev(null, doc(), { docId: '2026-12-07_u1' }));
  ok('račun brez žetona: nič ne gre, v dnevniku pa piše zetonov: 0', () => { assert.strictEqual(calls.length, 0); assert.strictEqual(logs.find(x => x[0] === 'notifyCrewChange')[1].zetonov, 0); });

  reset(); users.u1 = { active: false, webToken: 'x' };
  await run(fns.notifyCrewChange, ev(null, doc(), { docId: '2026-12-07_u1' }));
  ok('onemogočen račun ne dobi obvestil', () => assert.strictEqual(calls.length, 0));

  reset(); users.u1 = { active: true, webTokens: { devA: { t: 'iphone', at: 'x' } } };
  await run(fns.pushSelfTest, ev(null, { at: 'T1' }, { uid: 'u1' }));
  ok('preizkus: pošlje sporočilo in zapiše rezultat za pravi »at«', () => {
    assert.strictEqual(calls.length, 1); assert.strictEqual(updates.length, 1);
    const r = updates[0].p.result; assert.strictEqual(updates[0].name, 'pushTests'); assert.strictEqual(r.for, 'T1'); assert.strictEqual(r.success, 1); assert.strictEqual(r.tokens, 1);
  });
  reset();
  await run(fns.pushSelfTest, ev(null, { at: 'T1', result: { for: 'T1' } }, { uid: 'u1' }));
  ok('preizkus se ob zapisu rezultata ne sproži znova (brez zanke)', () => { assert.strictEqual(calls.length, 0); assert.strictEqual(updates.length, 0); });

  reset(); users.u1 = { active: true };
  await run(fns.pushSelfTest, ev(null, { at: 'T2' }, { uid: 'u1' }));
  ok('preizkus brez žetona: tokens 0', () => assert.strictEqual(updates[0].p.result.tokens, 0));

  reset(); users.u1 = { active: true, webToken: 'iphone' };
  respond = () => { throw new Error('messaging/internal'); };
  await run(fns.pushSelfTest, ev(null, { at: 'T3' }, { uid: 'u1' }));
  ok('preizkus: izjema se zapiše kot rezultat (aplikacija ne čaka v prazno)', () => assert.ok(/izjema/.test(updates[0].p.result.codes[0])));

  console.log(`\n${n} preizkusov uspešnih`);
})().catch(e => { console.error('NEUSPEH:', e); process.exit(1); });
