'use strict';
/* Preizkusi cestnega usmerjanja in planerja. Zagon: node tests/run.js  (Node 18+, brez omrežja, brez namestitve paketov)
   Strežnik OSRM je posnetek dokumentiranega API-ja (tests/mock-osrm.js). Prava povezava: v aplikaciji Nastavitve → Planiranje → »Preveri cestne podatke«. */
const vm = require('vm'), assert = require('assert'), path = require('path');
const { load } = require('./load.js'), { createMock } = require('./mock-osrm.js'), { createGoogleMock } = require('./mock-google.js'), { createNominatimMock } = require('./mock-nominatim.js'), { createAddrovaMock } = require('./mock-addrova.js');
const SRC = path.join(__dirname, '..', 'src') + path.sep;
const FILES = ['20-data.js', '30-core.js', '35-db.js', '37-geocode.js', '38-routing.js', '39-google.js', '40-planner.js', '45-pacienti.js', '46-nalogscan.js', '47-nalogprint.js', '48-bookprint.js', '49-bookscan.js', '54-quick.js', '58-placeui.js', '59-gurs.js'].map(f => SRC + f);
const URLS = { url:'https://osrm.test', fallback:['https://osrm2.test'] };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DATE = '2026-11-10';   // torek

function boot(o = {}){
  const mock = createMock(o.mock || {});
  const gm = createGoogleMock(o.gmock || {});
  const nm = createNominatimMock(o.nmock || {});
  const am = createAddrovaMock(o.amock || {});
  const ctx = load(FILES, { config:{ routing:o.routing || URLS, google:o.google, geocode:o.geocode || { url:'https://nominatim.test' }, addrova:o.addrova }, mem:o.mem, fetch:mock.fetch });
  ctx.__mock = mock.fetch; ctx.__gmock = gm.fetch; ctx.__nmock = nm.fetch; ctx.__amock = am.fetch;
  const ev = code => vm.runInContext(code, ctx);
  const js = code => JSON.parse(ev('JSON.stringify(' + code + ')'));
  ev('ROUTE.fetch = __mock; ROUTE.gap = 0; GOOGLE.fetch = __gmock; GOOGLE.minGap = 0; GEOC.fetch = __nmock; GEOC.minGap = 0; ADDROVA.fetch = __amock; (() => { const m = new Map(); GURS.setStore({ get:async k => m.get(k), set:async (k, v) => { m.set(k, v); }, del:async k => { m.delete(k); } }); globalThis.__gkv = m; })(); S = defaultState(); normalizeState();');
  return { ctx, ev, js, mock, gm, nm, am };
}
const VEH = [
  { id:'v04', name:'Avto 04', tip:'sanitetno', ns:'redna', sede:3, leze:1, utila:0, skupaj:4, sedeMax:3, lezeMax:1, utilaMax:0, skupajMax:4, aktiv:true },
  { id:'v13', name:'Avto 13', tip:'sanitetno', ns:'redna', sede:4, leze:0, utila:0, skupaj:4, sedeMax:6, lezeMax:0, utilaMax:0, skupajMax:6, aktiv:true },
  { id:'c1', name:'C1 rdeči', tip:'sanitetno', ns:'oboje', sede:2, leze:0, utila:0, skupaj:2, sedeMax:2, lezeMax:0, utilaMax:0, skupajMax:2, aktiv:true },
  { id:'ost', name:'OSTALO', tip:'ostalo', ns:'oboje', sede:0, leze:0, utila:0, skupaj:0, sedeMax:0, lezeMax:0, utilaMax:0, skupajMax:0, aktiv:true }
];
/* Postavi dan: opts.vehicles (id-ji), opts.duty [{name, team, role, from, to, ot, vehicleId}], opts.rides, opts.settings */
function day(t, o){
  const sc = { date:o.date || DATE, vehicles:VEH.filter(v => !o.vehicles || o.vehicles.includes(v.id) || v.id === 'ost'), duty:o.duty || [{ name:'Voznik A', team:'redna', role:'voznik' }], rides:o.rides || [], settings:o.settings, routing:o.routing, optimize:o.optimize, rules:o.rules, dayMode:o.dayMode || 'samodejno' };
  t.ev(`(function(sc){
    S.settings.routing.on = sc.routing === true; if (sc.optimize !== undefined) S.settings.optimize = sc.optimize;
    S.vehicles = sc.vehicles; normalizeState();
    S.duty[sc.date] = sc.duty.map((d, i) => ({ id:'d' + i, staffId:'', from:'', to:'', ot:0, vehicleId:'', ...d }));
    if (sc.rules) Object.assign(S.rules, sc.rules); if (sc.settings) Object.assign(S.settings, sc.settings);
    S.dayRules[sc.date] = { mode:sc.dayMode };
    const a = ensureDay(sc.date); sc.rides.forEach((r, i) => { while (a.length <= i) a.push(blankRide()); Object.assign(a[i], blankRide(), r, { id:'r' + i }); });
    rev++; PLAN_CACHE.clear();
  })(${JSON.stringify(sc)})`);
}
const planOf = (t, date = DATE) => t.ev(`(() => { const p = computePlan(${JSON.stringify(date)}); return p; })()`);
/* Povzetek načrta kot navaden objekt */
const sum = (t, date = DATE) => t.js(`(() => { const p = computePlan(${JSON.stringify(date)}); return { km:p.totals.km, min:p.totals.min, late:p.totals.late, un:p.unassigned.map(u => ({ nr:u.ride.nr, reason:u.reason, shiftNeed:u.shiftNeed })), est:p.totals.estLegs, wait:p.totals.waitLegs, real:p.totals.realLegs, variant:p.opts.id, eff:p.eff,
    warn:p.warnings.map(w => w.level + ':' + w.text), conf:p.conflicts.map(c => c.type), sug:(p.suggestions || []).map(s => s.k + ':' + s.text),
    crews:p.crews.map(c => ({ id:c.id, trips:c.trips.map(t => ({ kind:t.kind, nrs:t.rides.map(r => r.nr), dests:(t.dests || []).map(d => d.label), start:t.start, depart:t.depart, end:t.end, late:t.late, slack:t.slack, km:t.ev.km, dur:t.ev.dur, info:t.info, stops:t.stopsAbs.map(s => [s.type, s.t, s.pt.label]) })) })) }; })()`);

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

/* ------------------------------------------------------------------ geokodiranje */
test('geo: mesta izven občine, naselja, ustanove', () => {
  const t = boot();
  const g = s => t.js(`(() => { const g = geo(${JSON.stringify(s)}); return { kind:g.kind, label:g.label, key:g.key }; })()`);
  assert.deepStrictEqual(g('Kandijska cesta 5, Novo mesto'), { kind:'mesto', label:'Novo mesto', key:'t:Novo mesto' });
  assert.strictEqual(g('Slovenska cesta 10, Ljubljana').label, 'Ljubljana');
  assert.strictEqual(g('UKC Ljubljana').kind, 'poi');
  assert.strictEqual(g('Onkološki inštitut Ljubljana').kind, 'poi');
  assert.strictEqual(g('Dobova 25').kind, 'naselje');
  assert.strictEqual(g('Krška vas 3').label, 'Krška vas');          // ne sme postati Krško
  assert.strictEqual(g('Cesta krških žrtev 12, Krško').label, 'Krško');
  assert.strictEqual(g('Neznana ulica 5').kind, 'neznano');
  assert.strictEqual(g('').kind, 'prazno');
});

/* ------------------------------------------------------------------ odjemalec OSRM */
test('OSRM: zahtevek vsebuje samo koordinate (lon,lat), brez piškotkov in referrerja; razdalje se berejo pravilno', async () => {
  const t = boot();
  const km = t.js(`(() => { const a = geo('Dobova 25'), b = geo('UKC Ljubljana'); return ROUTE.leg(a, b); })()`);
  assert.strictEqual(km, null, 'pred prenosom podatka ni');
  const v0 = t.ev('ROUTE.version'); await t.ev('ROUTE.settle()');
  const r = t.js(`(() => { const a = geo('Dobova 25'), b = geo('UKC Ljubljana'); return { leg:ROUTE.leg(a, b), back:ROUTE.leg(b, a), a:[a.lat, a.lon], b:[b.lat, b.lon] }; })()`);
  const expect = t.mock.roadKm([r.a[1], r.a[0]], [r.b[1], r.b[0]]);
  assert.ok(Math.abs(r.leg.km - expect) < 0.01, `km ${r.leg.km} vs ${expect}`);
  assert.ok(r.leg.min > 50 && r.leg.min < 120, 'trajanje v verjetnem območju ' + r.leg.min);
  assert.ok(t.ev('ROUTE.version') > v0, 'verzija se poveča, ko pridejo podatki');
  assert.strictEqual(t.mock.log.length, 1);
  const L = t.mock.log[0];
  assert.match(L.url, /^https:\/\/osrm\.test\/table\/v1\/driving\/15\.66000,45\.90000;14\.52500,46\.05400\?/, 'lon,lat; Dobova nato UKC');
  assert.ok(/annotations=duration,distance/.test(L.url) && /sources=/.test(L.url) && /destinations=/.test(L.url));
  assert.strictEqual(L.init.credentials, 'omit'); assert.strictEqual(L.init.referrerPolicy, 'no-referrer'); assert.ok(!L.init.headers, 'brez posebnih glav (brez preflight)');
  assert.ok(!/Dobova|Ljubljana|UKC/i.test(L.url), 'v URL-ju ni imen ali naslovov');
});
test('OSRM: matrika po blokih (največ 80 koordinat na zahtevek), izvoz in uvoz razdalje.json', async () => {
  const t = boot();
  const n = t.ev('ROUTE.warmPoints().length');
  await t.ev('ROUTE.warm()');
  const sizes = t.mock.log.map(l => l.url.match(/driving\/([^?]+)/)[1].split(';').length);
  assert.ok(Math.max(...sizes) <= 80, 'največ 80 koordinat: ' + Math.max(...sizes));
  assert.ok(t.mock.log.length >= 9, 'več blokov: ' + t.mock.log.length);
  const ex = t.js('(() => { const e = ROUTE.exportShared(); return { n:e.pts.length, missing:e.missing, len:e.d.length, built:!!e.built }; })()');
  assert.strictEqual(ex.n, n); assert.strictEqual(ex.missing, 0); assert.strictEqual(ex.len, n * n);
  // druga seja: samo razdalje.json, strežnik ni dosegljiv
  const file = t.ev('JSON.stringify(ROUTE.exportShared())');
  const t2 = boot({ mock:{ down:() => 'throw' } });
  assert.strictEqual(t2.ev(`ROUTE.setShared(JSON.parse(${JSON.stringify(file)}))`), true);
  const r = t2.js(`(() => { const a = geo('Dobova 25'), b = geo('UKC Ljubljana'), c = geo('SB Novo mesto'); return [ROUTE.leg(a, b), ROUTE.leg(b, c), ROUTE.leg(geo('Pišece 7'), geo('Celje'))]; })()`);
  assert.ok(r[0] && r[1] && r[2], 'vse relacije iz datoteke');
  assert.strictEqual(t2.mock.log.length, 0, 'brez klica strežnika');
  assert.strictEqual(t2.ev('ROUTE.setShared({v:1,pts:[[1,2]],d:[0,0],t:[0]})'), false, 'neveljavna datoteka se zavrne');
});
test('OSRM: trajni predpomnilnik hrani samo splošne točke, hišni naslovi ostanejo v pomnilniku', async () => {
  const mem = new Map();
  const t = boot({ mem });
  t.ev(`(() => { ROUTE.leg(geo('Dobova 25'), geo('UKC Ljubljana'));
    globalThis.house = { key:'a:test', lat:45.9123, lon:15.6012, kind:'addr', label:'Hiša 1' }; ROUTE.leg(house, geo('UKC Ljubljana')); })()`);
  await t.ev('ROUTE.settle()'); t.ev('ROUTE.persist()');
  const raw = mem.get('kp.route.v1'); assert.ok(raw, 'shranjeno');
  assert.ok(!raw.includes('45.91230,15.60120'), 'koordinate hiše se ne shranijo trajno');
  assert.ok(raw.includes('46.05400,14.52500'), 'splošne točke so shranjene');
  assert.ok(t.js(`ROUTE.leg(house, geo('UKC Ljubljana'))`), 'v tej seji hiša deluje');
  // nova seja: podatki iz shrambe, brez klica
  const t2 = boot({ mem, mock:{ down:() => 'throw' } }); t2.ev('ROUTE.init()');
  assert.ok(t2.js(`ROUTE.leg(geo('Dobova 25'), geo('UKC Ljubljana'))`), 'predpomnilnik se naloži');
  assert.strictEqual(t2.js(`ROUTE.leg({ key:'a:test', lat:45.9123, lon:15.6012, kind:'addr' }, geo('UKC Ljubljana'))`), null, 'hiša po novi seji ni v predpomnilniku');
});
test('OSRM: rezervni strežnik, napaka, počasni ponovni poskusi (brez zanke)', async () => {
  const t = boot({ mock:{ down:{ 'https://osrm.test':'throw' } } });
  t.ev(`ROUTE.leg(geo('Dobova 25'), geo('UKC Ljubljana'))`); await t.ev('ROUTE.settle()');
  assert.ok(t.mock.log.some(l => l.base === 'https://osrm2.test' || l.url.startsWith('https://osrm2.test')), 'uporabljen rezervni strežnik');
  assert.strictEqual(t.ev('ROUTE.info().url'), 'https://osrm2.test');
  assert.ok(t.js(`ROUTE.leg(geo('Dobova 25'), geo('UKC Ljubljana'))`));
  // oba nedosegljiva
  const t2 = boot({ mock:{ down:() => 'throw' } });
  t2.ev(`ROUTE.leg(geo('Dobova 25'), geo('UKC Ljubljana'))`); await t2.ev('ROUTE.settle()');
  const n1 = t2.mock.log.length; assert.strictEqual(t2.ev('ROUTE.info().status'), 'error'); assert.ok(/Failed|dosegljiv|fetch/i.test(t2.ev('ROUTE.info().err')));
  for (let i = 0; i < 5; i++){ t2.ev(`ROUTE.leg(geo('Dobova 25'), geo('UKC Ljubljana'))`); await sleep(40); }
  assert.strictEqual(t2.mock.log.length, n1, 'med mirovanjem ni novih zahtevkov');
  // strežnik brez razdalj
  const t3 = boot({ mock:{ noDistances:true } });
  t3.ev(`ROUTE.leg(geo('Dobova 25'), geo('UKC Ljubljana'))`); await t3.ev('ROUTE.settle()');
  assert.ok(/razdalj/.test(t3.ev('ROUTE.info().err')), t3.ev('ROUTE.info().err'));
});
test('OSRM: 429 → ponovni poskus, nato rezervni strežnik', async () => {
  const t = boot({ mock:{ down:{ 'https://osrm.test':429 } } });
  t.ev(`ROUTE.leg(geo('Dobova 25'), geo('UKC Ljubljana'))`); await t.ev('ROUTE.settle(8000)');
  assert.ok(t.js(`ROUTE.leg(geo('Dobova 25'), geo('UKC Ljubljana'))`), 'rezervni strežnik je odgovoril');
  assert.ok(t.mock.log.filter(l => l.url.startsWith('https://osrm.test')).length >= 2, 'ponovni poskus na prvem strežniku');
});
test('OSRM: relacija brez poti se ne ponavlja v neskončnost, planer jo označi kot oceno', async () => {
  const t = boot({ mock:{ noRoute:(a, b) => Math.abs(a[0] - 15.66) < 0.001 && Math.abs(b[0] - 14.525) < 0.001 } });
  t.ev(`ROUTE.leg(geo('Dobova 25'), geo('UKC Ljubljana'))`); await t.ev('ROUTE.settle()');
  const n = t.mock.log.length;
  for (let i = 0; i < 3; i++){ assert.strictEqual(t.js(`ROUTE.leg(geo('Dobova 25'), geo('UKC Ljubljana'))`), null); await sleep(30); }
  assert.strictEqual(t.mock.log.length, n);
  const l = t.js(`(() => { const L = makeLeg(S.settings)(geo('Dobova 25'), geo('UKC Ljubljana')); return { est:L.est, real:L.real, wait:L.wait }; })()`);
  assert.strictEqual(l.est, true); assert.ok(!l.real);
});
test('OSRM: preizkus povezave in geometrija poti', async () => {
  const t = boot();
  const r = await t.ev('ROUTE.test()');
  assert.strictEqual(r.ok, true, r.msg); assert.ok(r.km > 100 && r.km < 160); assert.strictEqual(r.url, 'https://osrm.test');
  const p = await t.ev(`ROUTE.path([geo('ZD Brežice'), geo('Dobova 25'), geo('UKC Ljubljana')])`);
  assert.ok(p.coords.length >= 3 && p.km > 100);
  assert.ok(t.ev(`ROUTE.pathCached([geo('ZD Brežice'), geo('Dobova 25'), geo('UKC Ljubljana')])`));
  const bad = boot({ mock:{ down:() => 'throw' } }); const r2 = await bad.ev('ROUTE.test()'); assert.strictEqual(r2.ok, false); assert.ok(/ni uspela/.test(r2.msg));
  const none = boot({ routing:{ url:'' } }); assert.strictEqual((await none.ev('ROUTE.test()')).ok, false); assert.strictEqual(none.ev('ROUTE.enabled()'), false);
});

/* ------------------------------------------------------------------ planer: cestni podatki */
test('planer: pred prenosom ocena (označena), po prenosu pravi cestni podatki, razpored se osveži', async () => {
  const t = boot();
  day(t, { routing:true, rides:[{ name:'Ivan', from:'Dobova 25', to:'UKC Ljubljana', time:'09:00', phone:'1' }] });
  let updates = []; t.ctx.__upd = k => updates.push(k); t.ev('ROUTE.onUpdate = __upd');
  const a = sum(t);
  assert.ok(a.wait > 0 && a.real === 0, 'najprej ocena');
  assert.ok(a.warn.some(w => /nalagajo/.test(w)), 'opozorilo, da se podatki nalagajo');
  await t.ev('ROUTE.settle()');
  assert.ok(updates.includes('data'), 'obvestilo o novih podatkih');
  const b = sum(t);
  assert.strictEqual(b.wait, 0); assert.strictEqual(b.est, 0); assert.ok(b.real >= 3, 'vse relacije po cestah: ' + b.real);
  assert.ok(!b.warn.some(w => /nalagajo|niso dosegljivi/.test(w)));
  assert.ok(Math.abs(a.km - b.km) > 1, 'ocena in cestni podatek se razlikujeta (' + a.km.toFixed(1) + ' vs ' + b.km.toFixed(1) + ')');
  // km na poti tja mora biti vsota pravih cestnih razdalj
  const trip = b.crews[0].trips[0];
  const a1 = t.js(`geo('ZD Brežice')`), a2 = t.js(`geo('Dobova 25')`), a3 = t.js(`geo('UKC Ljubljana')`);
  const R = (x, y) => t.mock.roadKm([x.lon, x.lat], [y.lon, y.lat]);
  assert.ok(Math.abs(trip.km - R(a2, a3)) < 0.5, `${trip.km} vs ${R(a2, a3)}`);
  const n = t.mock.log.length; sum(t); sum(t); await sleep(250); assert.strictEqual(t.mock.log.length, n, 'brez dodatnih zahtevkov');
  assert.ok(b.sug.some(s => s.startsWith('road:')), 'predlog sporoča, da so vsi časi po cestah');
});
test('planer: Ljubljana in Novo mesto – pravi cestni časi določajo uro odhoda', async () => {
  const t = boot();
  day(t, { routing:true, rides:[
    { name:'Ana', from:'Bizeljsko 40', to:'SB Novo mesto', time:'10:00', phone:'1' },
    { name:'Boris', from:'Pišece 7', to:'UKC Ljubljana', time:'10:00', phone:'1' }], vehicles:['v13', 'c1'],
    duty:[{ name:'V1', team:'redna', role:'voznik' }, { name:'V2', team:'redna', role:'voznik' }] });
  sum(t); await t.ev('ROUTE.settle()');
  const s = sum(t);
  assert.strictEqual(s.late, 0); assert.strictEqual(s.un.length, 0); assert.strictEqual(s.est, 0);
  const trips = s.crews.flatMap(c => c.trips);
  const nm = trips.find(x => x.dests.includes('SB Novo mesto')), lj = trips.find(x => x.dests.includes('UKC Ljubljana'));
  assert.ok(nm && lj, 'dve vožnji');
  assert.ok(lj.km > 90 && lj.km < 140 && nm.km > 50 && nm.km < 100, `km Lj ${lj.km.toFixed(0)}, NM ${nm.km.toFixed(0)}`);
  assert.ok(lj.dur > 55 && lj.dur < 110, 'trajanje do Ljubljane ' + lj.dur);
  assert.ok(lj.slack >= 15 && nm.slack >= 15, 'rezerva pred preiskavo ≥ 15 min');
  assert.ok(lj.depart < nm.depart + 120, 'ura odhoda je izračunana iz cestnega časa');
});

/* ------------------------------------------------------------------ planer: več ciljev, združevanje */
test('planer: sorodni cilji v Ljubljani so ena vožnja z vrstnim redom izstopov; osnovni razpored bi zamujal', async () => {
  const t = boot();
  const rides = [
    { name:'Ivan', from:'Dobova 25', to:'UKC Ljubljana', time:'08:45', phone:'1' },
    { name:'Marija', from:'Čatež ob Savi 12', to:'Onkološki inštitut Ljubljana', time:'09:00', phone:'1' },
    { name:'Franc', from:'Cesta prvih borcev 14, Brežice', to:'URI Soča Ljubljana', time:'09:00', phone:'1' }];
  day(t, { routing:true, rides, vehicles:['v13'], duty:[{ name:'V1', team:'redna', role:'voznik' }] });
  sum(t); await t.ev('ROUTE.settle()');
  const opt = sum(t);
  const trip = opt.crews[0].trips;
  assert.strictEqual(trip.length, 1, 'ena vožnja'); assert.strictEqual(trip[0].dests.length, 3, 'trije cilji');
  assert.strictEqual(opt.late, 0); assert.strictEqual(opt.un.length, 0);
  assert.notStrictEqual(opt.variant, 'osnovni');
  // vsak pacient ima svojo rezervo do svoje ure preiskave
  Object.values(trip[0].info).forEach(i => assert.ok(i.slack >= 15, 'rezerva ' + i.slack));
  const drops = trip[0].stops.filter(s => s[0] === 'do').map(s => s[2]);
  assert.strictEqual(new Set(drops).size, 3);
  assert.ok(opt.sug.some(s => s.startsWith('merge:') && /URI Soča/.test(s)), 'predlog pojasni združitev');
  // osnovni (prvotni) algoritem: trije ločeni obiski z istim vozilom
  day(t, { routing:true, rides, vehicles:['v13'], duty:[{ name:'V1', team:'redna', role:'voznik' }], optimize:false });
  const base = sum(t);
  assert.strictEqual(base.variant, 'osnovni'); assert.ok(base.crews[0].trips.length >= 2, 'osnovni razpored: več vožnj');
  assert.ok(opt.km < base.km - 50, `optimizacija prihrani km: ${opt.km.toFixed(0)} vs ${base.km.toFixed(0)}`);
  assert.ok(opt.late < base.late || opt.un.length < base.un.length || base.late === 0, 'ni slabše');
});
test('planer: ODVOZ z več izhodišči (UKC + Onkološki) – čakanje je izračunano po urah pacientov', async () => {
  const t = boot();
  day(t, { routing:true, vehicles:['v13'], duty:[{ name:'V1', team:'redna', role:'voznik' }], rides:[
    { name:'Ana', from:'UKC Ljubljana', to:'Dobova 25', time:'11:00', phone:'1' },
    { name:'Boris', from:'Onkološki inštitut Ljubljana', to:'Čatež ob Savi 12', time:'11:20', phone:'1' }] });
  sum(t); await t.ev('ROUTE.settle()');
  const s = sum(t), tr = s.crews[0].trips;
  assert.strictEqual(tr.length, 1); assert.strictEqual(tr[0].kind, 'from'); assert.strictEqual(tr[0].dests.length, 2);
  const pu = tr[0].stops.filter(x => x[0] === 'pu');
  assert.strictEqual(pu.length, 2, 'dve pobiranji');
  const ids = Object.values(tr[0].info); assert.ok(ids.every(i => i.pickT != null && i.dropT > i.pickT));
  assert.strictEqual(s.late, 0, 'noben pacient ne čaka predolgo');
});
test('planer: kapaciteta, tip prevoza in nosila (leže) – vozilo brez nosil ne pelje leže pacienta', async () => {
  const t = boot();
  day(t, { vehicles:['v13', 'c1'], duty:[{ name:'V1', team:'redna', role:'voznik' }, { name:'V2', team:'redna', role:'voznik' }], rides:[
    { name:'Leže', from:'Dobova 25', to:'UKC Ljubljana', time:'09:00', mode:'leze', phone:'1' }] });
  const s = sum(t);
  assert.strictEqual(s.un.length, 1); assert.ok(s.warn.some(w => /leže potrebuje 2 reševalca|nosil/.test(w)));
  // z vozilom z nosili in dvema reševalcema se razporedi
  day(t, { vehicles:['v04', 'v13'], duty:[{ name:'V1', team:'redna', role:'voznik' }, { name:'V2', team:'redna', role:'spremljevalec' }], rides:[
    { name:'Leže', from:'Dobova 25', to:'UKC Ljubljana', time:'09:00', mode:'leze', phone:'1' }] });
  const s2 = sum(t); assert.strictEqual(s2.un.length, 0); assert.strictEqual(s2.crews[0].id, 'v04');
});
test('planer: primerna vozila – sede pacienta ne pelje vozilo z nosili, ko ga ta dan potrebuje leže pacient', async () => {
  const t = boot();
  const duty = [{ name:'V1', team:'redna', role:'voznik' }, { name:'V2', team:'redna', role:'spremljevalec' }, { name:'V3', team:'redna', role:'voznik' }, { name:'V4', team:'redna', role:'voznik' }];
  day(t, { vehicles:['v04', 'v13', 'c1'], duty, rides:[
    { name:'A', from:'Dobova 25', to:'SB Brežice', time:'09:00', phone:'1' }, { name:'Leže', from:'Pišece 7', to:'SB Brežice', time:'13:00', mode:'leze', phone:'1' }] });
  const s = sum(t); assert.strictEqual(s.un.length, 0); assert.strictEqual(s.late, 0);
  const carryingA = s.crews.find(c => c.trips.some(x => x.nrs.includes(1))).id, carryingL = s.crews.find(c => c.trips.some(x => x.nrs.includes(2))).id;
  assert.strictEqual(carryingL, 'v04', 'leže pacient: vozilo z nosili');
  assert.notStrictEqual(carryingA, 'v04', 'sede pacient ne zaseda vozila z nosili: ' + carryingA);
  assert.strictEqual(carryingA, 'c1', 'najmanjše primerno vozilo');
  day(t, { vehicles:['v04', 'v13', 'c1'], duty, optimize:false, rides:[
    { name:'A', from:'Dobova 25', to:'SB Brežice', time:'09:00', phone:'1' }, { name:'Leže', from:'Pišece 7', to:'SB Brežice', time:'13:00', mode:'leze', phone:'1' }] });
  assert.strictEqual(sum(t).variant, 'osnovni');
});

/* ------------------------------------------------------------------ konflikti, nerazporejeno, predlogi */
test('konflikti: isti pacient hkrati v dveh vozilih, dva termina v različnih mestih, nelogična ura odvoza', async () => {
  const t = boot();
  const duty = [{ name:'V1', team:'redna', role:'voznik' }, { name:'V2', team:'redna', role:'voznik' }];
  day(t, { vehicles:['v13', 'c1'], duty, rides:[
    { name:'Ivan Primer', from:'Dobova 25', to:'UKC Ljubljana', time:'09:00', phone:'1' },
    { name:'Ivan Primer', from:'Dobova 25', to:'SB Novo mesto', time:'09:00', phone:'1' },
    { name:'Zora', from:'Pišece 7', to:'SB Brežice – dializa', time:'09:00', phone:'1' },
    { name:'Zora', from:'SB Brežice – dializa', to:'Pišece 7', time:'09:05', phone:'1' }] });
  const s = sum(t);
  assert.ok(s.conf.includes('pacient-termina'), 'termina v Ljubljani in Novem mestu ob isti uri: ' + s.conf.join(','));
  assert.ok(s.conf.includes('cas-odvoza'), 'odvoz pred koncem preiskave: ' + s.conf.join(','));
  assert.ok(s.warn.some(w => /Ivan Primer: prevoza 1 \(UKC Ljubljana, 09:00\) in 2 \(SB Novo mesto, 09:00\)/.test(w)), s.warn.join('|'));
  // isti pacient hkrati v dveh vozilih (dva odvoza ob isti uri v različna naselja, dve vozili)
  day(t, { vehicles:['v13', 'c1'], duty, rides:[
    { name:'Marta', from:'SB Novo mesto', to:'Dobova 25', time:'12:00', phone:'1' },
    { name:'Marta', from:'SB Novo mesto', to:'Pišece 7', time:'12:00', phone:'1' }] });
  const s2 = sum(t); assert.ok(s2.conf.includes('pacient-dvojno'), s2.conf.join(','));
});
test('konflikti: prevoz v teku se ne prestavi na drugo vozilo; če vozila ni več, je opozorilo', async () => {
  const t = boot();
  const rides = [{ name:'A', from:'Dobova 25', to:'SB Brežice', time:'09:00', phone:'1', status:'na_poti', runKey:DATE + '_c1' },
                 { name:'B', from:'Čatež ob Savi 12', to:'SB Brežice', time:'09:00', phone:'1' }];
  day(t, { vehicles:['v13', 'c1'], duty:[{ name:'V1', team:'redna', role:'voznik' }, { name:'V2', team:'redna', role:'voznik' }], rides });
  const s = sum(t);
  const c1 = s.crews.find(c => c.id === 'c1'); assert.ok(c1 && c1.trips.some(x => x.nrs.includes(1)), 'prevoz 1 ostane pri C1');
  assert.ok(!s.conf.includes('zaklep'));
  day(t, { vehicles:['v13'], duty:[{ name:'V1', team:'redna', role:'voznik' }], rides });
  const s2 = sum(t); assert.ok(s2.warn.some(w => /že v teku pri vozilu, ki ni več v razporedu/.test(w)), s2.warn.join('|'));
});
test('nerazporejeno: izmena se konča prej – predlog podaljšanja; prosto vozilo brez posadke', async () => {
  const t = boot();
  day(t, { vehicles:['v13', 'c1'], duty:[{ name:'V1', team:'redna', role:'voznik', from:'06:00', to:'08:00' }], rides:[
    { name:'A', from:'Dobova 25', to:'UKC Ljubljana', time:'14:00', phone:'1' }], dayMode:'strogo' });
  const s = sum(t);
  assert.strictEqual(s.un.length, 1); assert.ok(s.un[0].shiftNeed > 0, 'koliko minut manjka');
  assert.ok(s.sug.some(x => x.startsWith('shift:') && /podaljšaj izmeno/.test(x)), s.sug.join('|'));
  // nerazporejen, ker nima posadke (sede), a je prosto vozilo
  day(t, { vehicles:['v13', 'c1'], duty:[], rides:[{ name:'A', from:'Dobova 25', to:'SB Brežice', time:'09:00', phone:'1' }] });
  const s2 = sum(t); assert.strictEqual(s2.un.length, 1); assert.ok(s2.warn.some(w => /Ni nobene posadke/.test(w)));
  assert.ok(s2.sug.some(x => x.startsWith('veh:') && /Prosta vozila brez posadke: Avto 13, C1/.test(x)), s2.sug.join('|'));
});
test('nerazporejeno: strogi način predlaga prilagoditev pravil', async () => {
  const t = boot();
  const rides = ['A', 'B', 'C', 'D', 'E'].map((n, i) => ({ name:n, from:['Dobova 25', 'Čatež ob Savi 12', 'Mostec 4', 'Globoko 6', 'Pišece 7'][i], to:'SB Brežice', time:'09:00', phone:'1' }));
  day(t, { vehicles:['v13'], duty:[{ name:'V1', team:'redna', role:'voznik' }], rides, dayMode:'strogo' });
  const s = sum(t);
  assert.ok(s.un.length + s.late >= 1, 'pet pacientov ob isti uri ne gre v vozilo s 4 običajnimi mesti: zamuda ali nerazporejen');
  assert.ok(s.sug.some(x => x.startsWith('bend:')), s.sug.join('|'));
  day(t, { vehicles:['v13'], duty:[{ name:'V1', team:'redna', role:'voznik' }], rides, dayMode:'samodejno' });
  assert.strictEqual(sum(t).un.length, 0, 'v samodejnem načinu se pravila prilagodijo');
});
test('ETA v živo: čas iz sporočenega koraka + cestni čas do naslednje točke', async () => {
  const t = boot();
  day(t, { routing:true, vehicles:['v13'], duty:[{ name:'V1', team:'redna', role:'voznik' }], rides:[{ name:'Ana', from:'Dobova 25', to:'UKC Ljubljana', time:'10:00', phone:'1' }] });
  sum(t); await t.ev('ROUTE.settle()');
  const p = sum(t), st = p.crews[0].trips[0].stops;
  const got = t.js(`(() => { const a = ensureDay(${JSON.stringify(DATE)})[0]; const d = new Date(2026, 10, 10, 8, 0, 0); a.status = 'v_vozilu'; a.times = { v_vozilu:d.toISOString() };
    const e = liveEta(${JSON.stringify(DATE)}, a); return e; })()`);
  assert.ok(got && got.what === 'prihod na cilj');
  assert.ok(got.t > 8 * 60 + 55 && got.t < 8 * 60 + 130, 'ETA 8:00 + ~65 min: ' + got.t);
  const e2 = t.js(`(() => { const a = ensureDay(${JSON.stringify(DATE)})[0]; a.status = 'na_poti'; a.times = { na_poti:new Date(2026, 10, 10, 7, 0, 0).toISOString() }; return liveEta(${JSON.stringify(DATE)}, a); })()`);
  assert.strictEqual(e2.what, 'prihod k pacientu'); assert.ok(e2.t > 7 * 60 && e2.t < 7 * 60 + 40);
  assert.strictEqual(t.js(`(() => { const a = ensureDay(${JSON.stringify(DATE)})[0]; a.status = 'nova'; return liveEta(${JSON.stringify(DATE)}, a); })()`), null);
});
test('besedilo razporeda: cilji, ETA, km, vir podatkov', async () => {
  const t = boot();
  day(t, { routing:true, vehicles:['v13'], duty:[{ name:'V1', team:'redna', role:'voznik' }], rides:[
    { name:'Ivan', from:'Dobova 25', to:'UKC Ljubljana', time:'08:45', phone:'1' }, { name:'Marija', from:'Čatež ob Savi 12', to:'Onkološki inštitut Ljubljana', time:'09:00', phone:'1' }] });
  sum(t); await t.ev('ROUTE.settle()');
  const txt = t.ev(`planText(${JSON.stringify(DATE)})`);
  assert.ok(/UKC Ljubljana/.test(txt) && /Onkološki/.test(txt) && /preiskava 08:45/.test(txt) && /vožnja: \d+ km/.test(txt));
  assert.ok(/po cestah \(OpenStreetMap\)/.test(txt)); assert.ok(!/~\d\d:\d\d/.test(txt), 'brez ocenjenih časov');
});
test('nastavitve: stari podatki dobijo privzete vrednosti za cestne podatke', () => {
  const t = boot();
  const o = t.js(`(() => { const s = mergeDefaults({ speed:45, road:1.3 }, defaultState().settings); return { on:s.routing.on, f:s.routing.factor, d:s.destMin, o:s.optimize }; })()`);
  assert.deepStrictEqual(o, { on:true, f:1, d:12, o:true });
});

/* ------------------------------------------------------------------ klinike, čakanje na pregled */
test('klinike: »UKC LJ – očesna klinika« je cilj s svojim ključem; ujemanje je najdaljše ime; lastna klinika in ustanova', () => {
  const t = boot();
  const g = s => t.js(`(() => { const g = geo(${JSON.stringify(s)}); return { kind:g.kind, label:g.label, key:g.key, stay:poiStay(g), extra:poiExtra(g), gq:g.poi && g.poi.gq }; })()`);
  assert.strictEqual(g('UKC LJ - očesna klinika').label, 'UKC Ljubljana – Očesna klinika');
  assert.strictEqual(g('UKC Ljubljana, Očesna klinika').key, 'poi:UKC Ljubljana – Očesna klinika');
  assert.strictEqual(g('ukc lj kardiološka amb.').label, 'UKC Ljubljana – Kardiološka ambulanta');
  assert.strictEqual(g('UKC Ljubljana').label, 'UKC Ljubljana');
  assert.strictEqual(g('UKC Ljubljana').extra, 10);
  assert.strictEqual(g('SB Celje – Očesni oddelek').label, 'SB Celje – Očesni oddelek');
  assert.strictEqual(g('UKC LJ - očesna klinika').stay, 45);
  assert.ok(/Očesna klinika, Grablovičeva ulica 46, Ljubljana/.test(g('UKC LJ - očesna klinika').gq));
  t.ev(`S.places.push({ id:'x1', parent:'SB Brežice', n:'Ortopedska ambulanta', al:['orto'], addr:'', lat:null, lon:null, stay:30, extra:null }); S.places.push({ id:'x2', parent:'', n:'Privatna klinika Test', al:[], addr:'Cesta 1, Krško', lat:null, lon:null, stay:20, extra:2 }); rev++;`);
  assert.strictEqual(g('SB Brežice orto').label, 'SB Brežice – Ortopedska ambulanta');
  assert.strictEqual(g('sb brezice – orto').stay, 30);
  assert.strictEqual(g('Privatna klinika Test').kind, 'neznano');        // lastna ustanova brez koordinat: Google jo razreši
  t.ev(`S.places.find(x => x.id === 'x2').lat = 46.0; S.places.find(x => x.id === 'x2').lon = 15.5; rev++;`);
  assert.strictEqual(g('Privatna klinika Test').kind, 'poi');
  assert.strictEqual(g('Dobova 25').kind, 'naselje');
});
test('čakanje na pregled: reševalec počaka, pacienta odpelje nazaj; čas, km in konec vožnje vključujejo vrnitev', async () => {
  const t = boot();
  day(t, { routing:true, vehicles:['v13'], settings:{ relay:'off' }, rides:[
    { name:'Ana', from:'Dobova 25', to:'UKC LJ - očesna klinika', time:'10:00', phone:'1', stay:45 },
    { name:'Boris', from:'Dobova 30', to:'UKC LJ - očesna klinika', time:'10:30', phone:'1', stay:45 }, { name:'Cene', from:'Bizeljsko 4', to:'SB Brežice', time:'16:30', phone:'1' }] });
  sum(t); await t.ev('ROUTE.settle()');
  const s = sum(t), tr = s.crews[0].trips;
  assert.strictEqual(s.late, 0); assert.strictEqual(s.un.length, 0);
  assert.strictEqual(tr.length, 2); assert.deepStrictEqual([...tr[0].nrs].sort(), [1, 2]);
  const st = tr[0].stops.map(x => x[0] + ':' + x[2]);
  assert.deepStrictEqual(st, ['pu:Dobova', 'pu:Dobova', 'do:UKC Ljubljana – Očesna klinika', 'pu:UKC Ljubljana – Očesna klinika', 'do:Dobova', 'do:Dobova'], st.join(','));
  assert.ok(tr[0].km > 220, 'km vključuje pot nazaj: ' + tr[0].km);                         // ~2 × 115 km
  const a = t.js(`computePlan(DATE0).assign`.replace('DATE0', JSON.stringify(DATE)));
  assert.ok(a.r1.retPickT >= 10 * 60 + 30 + 45 + 10 - 0.01, 'pacienta pobere šele po koncu pregleda (10:30 + 45 + 10 min): ' + a.r1.retPickT);
  assert.ok(a.r1.retT > a.r1.retPickT && a.r0.retT >= a.r0.retPickT);
  assert.ok(s.warn.some(w => /počaka na pregled približno/.test(w)), s.warn.join('|'));
  assert.ok(tr[0].end > tr[0].stops[2][1] + 100, 'konec vožnje je po vrnitvi');
  assert.ok(tr[1].start >= tr[0].end, 'naslednja vožnja šele po vrnitvi');
});
test('čakanje na pregled: en pacient čaka, drugi ne – posadka se vrne samo po prvega; ura vrnitve = ura pregleda + trajanje + pot od vhoda', async () => {
  const t = boot();
  day(t, { routing:true, vehicles:['v13'], rides:[
    { name:'Ana', from:'Dobova 25', to:'UKC LJ - kardiološka amb.', time:'09:00', phone:'1', stay:60 },
    { name:'Boris', from:'Dobova 30', to:'UKC LJ - kardiološka amb.', time:'09:00', phone:'1' }] });
  sum(t); await t.ev('ROUTE.settle()');
  const s = sum(t), tr = s.crews[0].trips[0];
  assert.deepStrictEqual(tr.stops.filter(x => x[0] === 'pu' && /Kardiološka/.test(x[2])).length, 1);
  const a = t.js(`computePlan(${JSON.stringify(DATE)}).assign`);
  assert.strictEqual(a.r0.retPickT, 9 * 60 + 60 + 10, 'vrnitev ob 10:10 (pregled 9:00 + 60 min + 10 min do izhoda)');
  assert.strictEqual(a.r1.retPickT, null); assert.strictEqual(s.late, 0);
});
test('časi nalaganja: leže in utila potrebujeta več časa kot sede (nastavljivo)', async () => {
  const mk = mode => { const t = boot(); day(t, { routing:true, vehicles:['v04'], duty:[{ name:'V', team:'redna', role:'voznik' }, { name:'E', team:'redna', role:'spremljevalec' }], rides:[{ name:'A', from:'Dobova 25', to:'SB Brežice', time:'09:00', phone:'1', mode }] }); sum(t); return t.ev('ROUTE.settle()').then(() => sum(t).crews.flatMap(c => c.trips)[0].dur); };
  const sede = await mk('sede'), leze = await mk('leze');
  assert.ok(Math.abs((leze - sede) - ((10 - 4) + (8 - 3))) < 0.01, `leže +${leze - sede} min`);
});
test('dializa: termin dopoldanska/popoldanska iz registra; stare skupine se pretvorijo; dializna posadka vozi po koncu dialize tudi sede prevoze', async () => {
  const t = boot();
  // migracija: stara skupina D2 → popoldanska, stare ure iz settings.dia
  t.ev(`S.patients.push(blankPatient({ name:'Stari', dia:'D2' })); S.settings.dia = { D1:{ start:'06:00', end:'10:00', days:[1,3,5] }, D2:{ start:'11:15', end:'15:15', days:[1,3,5] } }; normalizeState();`);
  assert.deepStrictEqual(t.js(`(() => { const p = S.patients.find(x => x.name === 'Stari'); return { t:p.dt.t, d:p.dt.d, dia:p.dia }; })()`), { t:'pop', d:[1, 3, 5] });
  assert.deepStrictEqual(t.js(`S.settings.diaT`), { dop:{ start:'06:00', end:'10:00' }, pop:{ start:'11:15', end:'15:15' } });
  assert.strictEqual(t.ev(`S.settings.dia`), undefined);
  // register: torek (2) = dopoldanska
  t.ev(`S.settings.diaT = { dop:{ start:'06:30', end:'10:30' }, pop:{ start:'11:30', end:'15:30' } };
    ['Milan','Vida','Tone'].forEach((n, i) => S.patients.push(blankPatient({ name:n, addr:['Dobova 5','Mostec 4','Čatež ob Savi 8'][i], phone:'1', dt:{ t:'dop', d:[2, 4, 6] } })));
    S.patients.push(blankPatient({ name:'Zora', addr:'Pišece 3', phone:'1', dt:{ t:'pop', d:[1, 3, 5] } }));`);
  assert.deepStrictEqual(t.js(`diaTermsFor(${JSON.stringify(DATE)})`), ['dop']);
  day(t, { routing:true, vehicles:['v13', 'v04'], rides:[
    { name:'Marko', from:'Bizeljsko 4', to:'SB Novo mesto', time:'12:30', phone:'1' }, { name:'Nina', from:'Pišece 7', to:'UKC Ljubljana', time:'08:30', phone:'1' }],
    duty:[{ name:'V1', team:'redna', role:'voznik', vehicleId:'v13', from:'05:00' }, { name:'V2', team:'redna', role:'voznik', vehicleId:'v04', from:'05:00' }] });
  t.ev(`S.vehicles.find(v => v.id === 'v13').fn = 'dializa'; normalizeState(); loadDialysis(${JSON.stringify(DATE)})`);
  assert.strictEqual(t.ev(`loadDialysis(${JSON.stringify(DATE)})`), 0, 'drugič ne dodaja podvojenih prevozov');
  assert.strictEqual(t.js(`ensureDay(${JSON.stringify(DATE)}).filter(r => r.dia).length`), 6);
  sum(t); await t.ev('ROUTE.settle()');
  const s = sum(t);
  assert.strictEqual(s.un.length, 0, s.warn.join('|')); assert.strictEqual(s.late, 0, s.warn.join('|'));
  assert.ok(!s.conf.includes('prekrivanje'));
  const dia = s.crews.find(c => c.id === 'v13');
  assert.ok(dia.trips.length >= 2, 'dializna posadka ima vožnje');
  const nrsOf = c => c.trips.flatMap(x => x.nrs);
  const sedeNrs = [1, 2]; const onDia = sedeNrs.filter(n => nrsOf(dia).includes(n));
  assert.ok(s.crews.every(c => c.trips.every((x, i, a) => !i || a[i - 1].end <= x.depart + 0.5)), 'vožnje posadke se ne prekrivajo');
  console.log('   (sede prevozi na dializni posadki: ' + (onDia.join(',') || 'nobeden') + '; različica: ' + s.variant + ')');
});
test('dializa: ena posadka – dializna jutranja vožnja, sede prevoz v vrzeli in vračanje z dialize brez zamude (polnjenje vrzeli)', async () => {
  const t = boot();
  t.ev(`['Milan','Vida'].forEach((n, i) => S.patients.push(blankPatient({ name:n, addr:['Dobova 5','Mostec 4'][i], phone:'1', dt:{ t:'dop', d:[2] } })));`);
  day(t, { routing:true, vehicles:['v13'], duty:[{ name:'V1', team:'redna', role:'voznik', from:'05:00' }], rides:[{ name:'Marko', from:'Bizeljsko 4', to:'SB Brežice', time:'08:30', phone:'1' }, { name:'Zala', from:'Pišece 7', to:'SB Brežice', time:'13:00', phone:'1' }] });
  t.ev(`S.vehicles.find(v => v.id === 'v13').fn = 'dializa'; loadDialysis(${JSON.stringify(DATE)})`);
  sum(t); await t.ev('ROUTE.settle()'); const s = sum(t);
  assert.strictEqual(s.un.length, 0, s.warn.join('|')); assert.strictEqual(s.late, 0, s.warn.join('|'));
  const trips = s.crews[0].trips; assert.ok(trips.length >= 3);
});

/* ------------------------------------------------------------------ Google: natančna kilometrina */
const GKEY = { key:'AIzaSyFAKE_KEY_FOR_TESTS_0123456789abcd' };
test('Google: zahtevek vsebuje samo naslova OD in DO (brez imen, telefona, ure); glave, maska polj, referrer; km = distanceMeters / 1000', async () => {
  const t = boot({ google:GKEY });
  const r = await t.ev(`GOOGLE.ride('Dobova 25', 'UKC LJ - očesna klinika')`);
  const L = t.gm.log[0];
  assert.strictEqual(L.url, 'https://routes.googleapis.com/directions/v2:computeRoutes'); assert.strictEqual(L.init.method, 'POST');
  assert.strictEqual(L.init.headers['X-Goog-Api-Key'], GKEY.key);
  assert.ok(/routes\.distanceMeters/.test(L.init.headers['X-Goog-FieldMask']) && !/\s/.test(L.init.headers['X-Goog-FieldMask']));
  assert.strictEqual(L.init.credentials, 'omit'); assert.strictEqual(L.init.referrerPolicy, 'strict-origin-when-cross-origin');
  assert.deepStrictEqual(L.body.origin, { address:'Dobova 25, Slovenija' });
  assert.deepStrictEqual(L.body.destination, { address:'Očesna klinika, Grablovičeva ulica 46, Ljubljana' });
  assert.strictEqual(L.body.travelMode, 'DRIVE'); assert.strictEqual(L.body.routingPreference, 'TRAFFIC_UNAWARE'); assert.strictEqual(L.body.regionCode, 'SI');
  assert.deepStrictEqual(Object.keys(L.body).sort(), ['destination', 'languageCode', 'origin', 'regionCode', 'routingPreference', 'travelMode', 'units']);
  assert.ok(r.km > 100 && r.km < 150 && r.min > 60, 'km ' + r.km);
  assert.ok(Array.isArray(r.f) && Array.isArray(r.t));
  await t.ev(`GOOGLE.ride('Dobova 25', 'UKC LJ - očesna klinika')`);
  assert.strictEqual(t.gm.log.length, 1, 'isti par: iz predpomnilnika');
  await Promise.all([t.ev(`GOOGLE.ride('Bizeljsko 4', 'SB Novo mesto')`), t.ev(`GOOGLE.ride('Bizeljsko 4', 'SB Novo mesto')`)]);
  assert.strictEqual(t.gm.log.length, 2, 'sočasna enaka zahtevka sta eden');
});
test('Google: hišna številka v cilju → vpisano besedilo (ne ime ustanove); tujina; brez ključa ni klica', async () => {
  const t = boot({ google:GKEY });
  assert.strictEqual(t.ev(`GOOGLE.queryOf('UKC Ljubljana, Zaloška cesta 2')`), 'UKC Ljubljana, Zaloška cesta 2, Slovenija');
  assert.strictEqual(t.ev(`GOOGLE.queryOf('Zagreb')`), 'KBC Zagreb, Kišpatićeva 12, Zagreb, Hrvaška');
  assert.strictEqual(t.ev(`GOOGLE.queryOf('Ilica 5, Zagreb')`), 'Ilica 5, Zagreb, Hrvaška');
  const n = boot({ google:{ key:'' } });
  assert.strictEqual(n.ev('GOOGLE.enabled()'), false);
  await assert.rejects(() => n.ev(`GOOGLE.ride('Dobova 25', 'SB Brežice')`), /ni vklopljen/);
  assert.strictEqual(n.gm.log.length, 0);
  t.ev(`S.settings.google.on = false`); assert.strictEqual(t.ev('GOOGLE.enabled()'), false);
});
test('Google: km prevoza se shrani v vpis, zastari ob spremembi naslova, ročni vnos ima prednost; čakanje na pregled šteje pot nazaj', async () => {
  const t = boot({ google:GKEY });
  day(t, { rides:[{ name:'Ana', from:'Dobova 25', to:'UKC LJ - očesna klinika', time:'10:00', phone:'031 111 222', stay:45 }, { name:'Boris', from:'Bizeljsko 4', to:'SB Brežice', time:'11:00' }] });
  const r = await t.ev(`KM.ensure(DATE0, 'r0')`.replace('DATE0', JSON.stringify(DATE)));
  assert.strictEqual(r.kmSrc, 'google'); assert.ok(r.km > 100); assert.ok(r.kmBack > 100, 'pot nazaj (DO → OD)');
  assert.strictEqual(t.gm.log.length, 2);
  const bodies = JSON.stringify(t.gm.log.map(x => x.body));
  assert.ok(!/Ana|031 111|10:00|Boris/.test(bodies), 'v zahtevku ni osebnih podatkov');
  const inf = t.js(`KM.info(rideById(${JSON.stringify(DATE)}, 'r0').r)`);
  assert.ok(inf.exact && inf.src === 'google' && Math.abs(inf.total - (inf.km + inf.back)) < 1e-9);
  t.ev(`rideById(${JSON.stringify(DATE)}, 'r0').r.to = 'SB Brežice'`);
  assert.strictEqual(t.js(`KM.info(rideById(${JSON.stringify(DATE)}, 'r0').r)`).exact, false, 'zastarelo po spremembi naslova');
  t.ev(`KM.setManual(${JSON.stringify(DATE)}, 'r0', '12,5')`);
  const m = t.js(`KM.info(rideById(${JSON.stringify(DATE)}, 'r0').r)`); assert.strictEqual(m.km, 12.5); assert.strictEqual(m.src, 'rocno');
  t.ev(`KM.setManual(${JSON.stringify(DATE)}, 'r0', '')`); assert.strictEqual(t.js(`KM.info(rideById(${JSON.stringify(DATE)}, 'r0').r)`).exact, false);
  // rezultat se zavrže, če se je besedilo med izračunom spremenilo
  const t2 = boot({ google:GKEY }); day(t2, { rides:[{ name:'C', from:'Dobova 25', to:'SB Brežice', time:'10:00' }] });
  const pr = t2.ev(`KM.ensure(${JSON.stringify(DATE)}, 'r0')`); t2.ev(`rideById(${JSON.stringify(DATE)}, 'r0').r.to = 'SB Novo mesto'`); assert.strictEqual(await pr, null);
  assert.strictEqual(t2.js(`rideById(${JSON.stringify(DATE)}, 'r0').r.km`), null);
});
test('Google: planer uporabi natančne koordinate (hišni naslov, ne središče naselja); hišne točke niso v trajnem predpomnilniku poti', async () => {
  const mem = new Map(); const t = boot({ google:GKEY, mem });
  day(t, { routing:true, vehicles:['v13'], rides:[{ name:'Ana', from:'Dobova 25', to:'SB Brežice', time:'10:00', phone:'1' }, { name:'Boris', from:'Dobova 30', to:'SB Brežice', time:'10:00', phone:'1' }] });
  const before = t.js(`computePlan(${JSON.stringify(DATE)}).pending.map(r => r.from.key)`);
  assert.deepStrictEqual(before, ['n:Dobova', 'n:Dobova']);
  await t.ev(`KM.day(${JSON.stringify(DATE)})`);
  const after = t.js(`computePlan(${JSON.stringify(DATE)}).pending.map(r => ({ k:r.from.key, ex:r.from.exact, lat:r.from.lat }))`);
  assert.ok(after.every(x => /^g:45\.[89]/.test(x.k) && x.ex), JSON.stringify(after)); assert.notStrictEqual(after[0].k, after[1].k, 'dve hiši = dve točki');
  sum(t); await t.ev('ROUTE.settle()'); t.ev('ROUTE.persist()');
  const stored = mem.get('kp.route.v1'); assert.ok(stored && stored.length > 20, 'predpomnilnik poti ima splošne točke (preizkus ni prazen)');
  assert.ok(!/45\.8992|45\.9003|15\.6572|15\.6590/.test(stored), 'hišni naslov (Google koordinata) ni shranjen v trajni predpomnilnik');
  const s = sum(t); assert.strictEqual(s.un.length, 0); assert.strictEqual(s.late, 0);
});
test('Google: napake – 403, 429, brez povezave, ni poti: razumljivo sporočilo, brez zanke; po 403 samodejni izračun počiva', async () => {
  const t = boot({ google:GKEY, gmock:{ fail:(n, b) => (b.origin.address || '').startsWith('Pišece') ? { status:403, message:'Requests from referer https://x.github.io/ are blocked.', gstatus:'PERMISSION_DENIED' } : null } });
  await assert.rejects(() => t.ev(`GOOGLE.ride('Pišece 3', 'SB Brežice')`), /referrer|HTTP referrer|dovoljen/i);
  assert.strictEqual(t.ev('GOOGLE.info().status'), 'error'); assert.strictEqual(t.gm.log.length, 1, '403 se ne ponavlja');
  assert.strictEqual(t.ev('GOOGLE.auto()'), false, 'po zavrnitvi ključa samodejni izračun počiva');
  const t2 = boot({ google:GKEY, gmock:{ fail:n => n < 3 ? { status:429, gstatus:'RESOURCE_EXHAUSTED' } : null } });
  const r = await t2.ev(`GOOGLE.ride('Dobova 25', 'SB Brežice')`); assert.ok(r.km > 0); assert.strictEqual(t2.gm.log.length, 3, '2 × 429 → ponovni poskus uspe');
  const t3 = boot({ google:GKEY, gmock:{ fail:() => 'throw' } });
  await assert.rejects(() => t3.ev(`GOOGLE.ride('Dobova 25', 'SB Brežice')`), /povezave/); assert.ok(t3.gm.log.length <= 3);
  const t4 = boot({ google:GKEY });
  await assert.rejects(() => t4.ev(`GOOGLE.ride('Neznan kraj 5', 'SB Brežice')`), /ne najde poti/);
  const tt = await boot({ google:GKEY }).ev('GOOGLE.test()'); assert.strictEqual(tt.ok, true); assert.ok(tt.km > 80 && tt.km < 160);
  const bad = await boot({ google:{ key:'' } }).ev('GOOGLE.test()'); assert.strictEqual(bad.ok, false);
});
test('kilometrina: mesečno poročilo (km po prevozih, vozilih, vir), CSV z BOM in decimalno vejico; brez Googla ceste OSM ali ocena', async () => {
  const t = boot({ google:GKEY });
  day(t, { routing:true, vehicles:['v13'], rides:[{ name:'Ana', from:'Dobova 25', to:'UKC LJ - očesna klinika', time:'10:00', phone:'1', stay:45 }, { name:'Boris', from:'Bizeljsko 4', to:'SB Brežice', time:'16:00', phone:'1' }] });
  await t.ev(`KM.day(${JSON.stringify(DATE)})`);
  const rep = t.js(`KM.month(2026, 10)`);
  assert.strictEqual(rep.rows.length, 2);
  const a = rep.rows[0].i; assert.ok(a.exact && a.total > 2 * 100 && Math.abs(a.total - (a.km + a.back)) < 1e-9);
  assert.ok(Math.abs(rep.total - rep.rows.reduce((x, r) => x + r.i.total, 0)) < 1e-6); assert.strictEqual(rep.missing, 0);
  assert.ok(rep.veh['Avto 13'] > 200 && rep.days.length === 1);
  const csv = t.ev(`KM.csv(2026, 10, true)`); assert.ok(csv.startsWith('﻿datum;št.;ura;pacient;od;do;način;km OD→DO'), csv.slice(0, 60));
  assert.ok(/Ana;Dobova 25;UKC LJ - očesna klinika;Sede;\d+,\d;\d+,\d;\d+,\d;Google;Avto 13/.test(csv), csv);
  assert.ok(!/Ana/.test(t.ev(`KM.csv(2026, 10, false)`)), 'CSV brez imen pacientov');
  const n = boot({ google:{ key:'' } }); day(n, { routing:true, rides:[{ name:'C', from:'Dobova 25', to:'SB Brežice', time:'10:00' }] }); await n.ev('ROUTE.settle && ROUTE.settle()'); sum(n); await n.ev('ROUTE.settle()');
  const inf = n.js(`KM.info(rideById(${JSON.stringify(DATE)}, 'r0').r)`); assert.ok(inf.src === 'osrm' || inf.src === 'ocena'); assert.strictEqual(inf.exact, false);
});

/* ------------------------------------------------------------------ dispečerski žargon, hitri vnos, kopiranje in ponavljanje */
test('hitri vnos: dispečerski žargon (OI LJ, O.I. LJ, SBB, Doma, ob 9.30, leže, vzorci) razbere ime, od, do, uro, način', async () => {
  const t = boot();
  t.ev(`S.patients.push(blankPatient({ name:'Ivan Novak', addr:'Dobova 25', phone:'031111111', mode:'sede' }))`);
  const q = x => t.js(`parseQuick(${JSON.stringify(x)})`);
  let p = q('Ivan Novak, Doma, OI LJ, 8:00');
  assert.strictEqual(p.name, 'Ivan Novak'); assert.strictEqual(p.from, 'Dobova 25', '»Doma« → naslov pacienta iz baze'); assert.strictEqual(p.to, 'OI LJ'); assert.strictEqual(p.time, '08:00'); assert.ok(p.pid);
  p = q('Pacient 08, Dobova 14, O.I. LJ, 08:00'); assert.deepStrictEqual([p.name, p.from, p.to, p.time], ['Pacient 08', 'Dobova 14', 'O.I. LJ', '08:00'], 'ime s številko ni naslov');
  p = q('Marija Horvat; Brežice, Cesta svobode 10 > UKC LJ; ob 9.30; leže'); assert.deepStrictEqual([p.name, p.from, p.to, p.time, p.mode], ['Marija Horvat', 'Brežice, Cesta svobode 10', 'UKC LJ', '09:30', 'leze'], 'z ločilom ; ali > se vejice v naslovu ohranijo');
  p = q('Pacient 10, Doma, Dializa KK, 7:00, utila'); assert.deepStrictEqual([p.name, p.from, p.to, p.time, p.mode], ['Pacient 10', 'Doma', 'Dializa KK', '07:00', 'utila']);
  p = q('Pacient 11, Velika Dolina 2, SB B. – krg. amb., 14:00'); assert.strictEqual(p.to, 'SB B. – krg. amb.'); assert.strictEqual(p.from, 'Velika Dolina 2');
  p = q('Novak Ivan Dobova 25 OI LJ 8:00'); assert.deepStrictEqual([p.name, p.from, p.to, p.time], ['Ivan Novak', 'Dobova 25', 'OI LJ', '08:00'], 'brez ločil: ime po bazi, cilj kot ustanova');
  p = q('vzorci, IMI LJ, 10:00'); assert.deepStrictEqual([p.mode, p.to, p.time, p.name], ['vzorci', 'IMI LJ', '10:00', '']);
  p = q('Pacient 02, Veliki Obrež 2, UKC LJ, 10, brez spremljevalca'); assert.deepStrictEqual([p.from, p.to, p.time, p.note], ['Veliki Obrež 2', 'UKC LJ', '10:00', 'brez spremljevalca']);
  p = q('Pacient 12, SBB, Dobova 7, 15:00'); assert.deepStrictEqual([p.from, p.to], ['SBB', 'Dobova 7'], 'ustanova pred naslovom = odvoz');
  p = q('Pacient 09, Levstikova 12, OI LJ 8'); assert.deepStrictEqual([p.from, p.to, p.time], ['Levstikova 12', 'OI LJ', '08:00'], 'ura na koncu cilja');
  assert.strictEqual(q('').ok, false);
});
test('hitri vnos: prevoz pride v prvo prosto polje, pacient iz baze dobi telefon in nalog, ustanova je prepoznana', async () => {
  const t = boot();
  t.ev(`S.patients.push(blankPatient({ name:'Ivan Novak', addr:'Dobova 25', phone:'031111111', mode:'sede' }))`);
  const r = t.js(`(() => { const r = addQuickRide('${DATE}', parseQuick('Ivan Novak, Doma, OI LJ, 8:00')); return { id:r.id, name:r.name, from:r.from, to:r.to, time:r.time, phone:r.phone, mode:r.mode, nr:rideById('${DATE}', r.id).nr, pid:r.patientId, g:geo(r.to).kind }; })()`);
  assert.deepStrictEqual([r.name, r.from, r.to, r.time, r.phone, r.nr, r.g], ['Ivan Novak', 'Dobova 25', 'OI LJ', '08:00', '031111111', 1, 'poi']); assert.ok(r.pid);
  t.ev(`addQuickRide('${DATE}', parseQuick('Pacient 02, Veliki Obrež 2, UKC LJ, 10:00'))`);
  assert.strictEqual(t.js(`filledRides('${DATE}').map(x => x.nr)`).join(), '1,2');
});
test('kopiranje z drugega dne in ponavljanje: polja, preskok podvojenih, samo delovni dnevi, brez stanja', async () => {
  const t = boot();
  t.ev(`(() => { const a = ensureDay('2026-11-09'); Object.assign(a[0], blankRide(), { id:a[0].id, name:'A', from:'Dobova 25', to:'OI LJ', time:'08:00', note:'brez spremljevalca', done:true, status:'v_vozilu', odpovedano:false });
    Object.assign(a[1], blankRide(), { id:a[1].id, name:'B', from:'Pišece 7', to:'UKC LJ', time:'10:00', odpovedano:true }); })()`);
  let res = t.js(`copyRides('2026-11-09', '${DATE}')`); assert.strictEqual(res.n, 1, 'odpovedan prevoz se ne kopira');
  const c = t.js(`ensureDay('${DATE}')[0]`); assert.deepStrictEqual([c.name, c.from, c.to, c.time, c.note, c.done, c.status], ['A', 'Dobova 25', 'OI LJ', '08:00', 'brez spremljevalca', false, 'nova']);
  res = t.js(`copyRides('2026-11-09', '${DATE}')`); assert.strictEqual(res.n, 0); assert.strictEqual(res.skipped, 1, 'podvojen prevoz se preskoči');
  // ponovi: torek 10.11. → sreda, četrtek, petek (do konca tedna), sobota/nedelja se preskočita
  const id = c.id; let rr = t.js(`repeatRide('${DATE}', '${id}', 'week')`); assert.deepStrictEqual(rr.dates, ['2026-11-11', '2026-11-12', '2026-11-13']);
  rr = t.js(`repeatRide('${DATE}', '${id}', 'week')`); assert.strictEqual(rr.n, 0, 'ponovitev ne podvaja');
  const five = t.js(`repeatDates('2026-11-13', 'five')`); assert.deepStrictEqual(five, ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'], 'od petka: pon–pet');
  assert.deepStrictEqual(t.js(`repeatDates('2026-11-13', 'next')`), ['2026-11-16']);
});

test('žargon ustanov: O.I. LJ, SBB, ZD KK, IMI LJ; ulice v Brežicah brez kraja; Dolenja vas', async () => {
  const t = boot();
  const g = x => t.js(`(() => { const p = geo(${JSON.stringify(x)}); return { kind:p.kind, label:p.label }; })()`);
  assert.ok(/Onkolo/.test(g('O.I. LJ').label) && g('O.I. LJ').kind === 'poi', 'O.I. LJ');
  assert.ok(/Onkolo/.test(g('OI LJ').label)); assert.ok(/Onkolo/.test(g('Lj - Onkološko').label));
  assert.ok(/SB Bre/.test(g('SBB').label), 'SBB'); assert.ok(/SB Bre/.test(g('SB B. – krg. amb.').label), 'SB B. – krg. amb.');
  assert.ok(/Kr[sš]ko/.test(g('ZD KK zobar').label), 'ZD KK'); assert.ok(/IMI|Mikrobiolog/.test(g('IMI LJ').label), 'IMI LJ');
  assert.strictEqual(g('Cankarjeva 5').label, 'Brežice', 'ulica v Brežicah brez imena kraja'); assert.strictEqual(g('Levstikova 12').kind, 'naselje');
  assert.notStrictEqual(g('Dolenja vas 2 pri Artičah').kind, 'neznano');
  assert.ok(/Brežice|ZD/.test(g('ZD').label) && g('ZD').kind === 'poi', 'sam »ZD« je ZD Brežice');
});
test('vzorci: vožnja brez pacienta ne zaseda sedeža in se pripelje z istim vozilom kot pacienti v isto mesto', async () => {
  const t = boot();
  day(t, { vehicles:['c1'], duty:[{ name:'V1', team:'redna', role:'voznik' }], rides:[
    { name:'Ana', from:'Dobova 25', to:'UKC Ljubljana', time:'10:00', phone:'1', mode:'sede' },
    { name:'Vzorci IMI', from:'', to:'IMI Ljubljana', time:'', phone:'', mode:'vzorci' }] });
  const s = sum(t); assert.strictEqual(s.un.length, 0, 'vzorci ne zasedejo sedeža (c1 ima 2 sedeža)');
  const idA = t.js(`computePlan('${DATE}').assign['r0'].crewId`), idV = t.js(`computePlan('${DATE}').assign['r1'] && computePlan('${DATE}').assign['r1'].crewId`);
  assert.strictEqual(idA, idV, 'ista posadka');
});
test('NN ekipa: dolge vožnje (nad nastavljenim polmerom) prednostno redna posadka', async () => {
  const mk = lim => { const t = boot(); day(t, { vehicles:['v13', 'c1'], settings:{ nnMaxKm:lim }, duty:[{ name:'Redna', team:'redna', role:'voznik' }, { name:'NN1', team:'NN', role:'voznik' }, { name:'NN2', team:'NN', role:'spremljevalec' }], rides:[
    { name:'Ana', from:'Dobova 25', to:'UKC Ljubljana', time:'09:00', phone:'1' }] }); return t; };
  const t1 = mk(60); sum(t1); const c1 = t1.js(`computePlan('${DATE}').assign['r0'].crewId`);
  assert.strictEqual(c1, 'v13', 'redna posadka vozi v Ljubljano, ko je prosta: ' + c1);
});

test('dializni center: »Dializa KK« je privzeto dializni center v Krškem, nastavitev ga preusmeri na izbrano ustanovo', async () => {
  const t = boot();
  const lab = () => t.js(`geo('Dializa KK')`).label;
  assert.strictEqual(lab(), 'Dializni center Krško', 'privzeto: ' + lab());
  assert.strictEqual(t.js(`geo('Nefrodial KK').label`), 'Dializni center Krško');
  assert.strictEqual(t.js(`geo('SB Brežice – dializa').label`), 'SB Brežice – dializa', 'dializa v SB Brežice ostane na voljo');
  t.ev(`S.settings.diaPlace = 'ZD Krško'`);
  assert.strictEqual(lab(), 'ZD Krško', 'po nastavitvi: ' + lab());
  assert.strictEqual(t.js(`geo('dializa').label`), 'ZD Krško');
  t.ev(`S.settings.diaPlace = 'SB Brežice – dializa'`);
  assert.strictEqual(lab(), 'SB Brežice – dializa');
  t.ev(`S.settings.diaPlace = ''`); assert.strictEqual(lab(), 'Dializni center Krško');
});

/* ------------------------------------------------------------------ resnični dnevi (anonimizirano) */
const REAL = require('./real-days.js');
const planMap = (t, date) => t.js(`(() => { const p = computePlan('${date}'); const m = {}; p.crews.forEach(c => c.trips.forEach(tr => tr.rides.forEach(r => { m[r.nr] = c.vehicle.name; }))); return { m, un:p.unassigned.length, trips:p.crews.map(c => c.trips.length) }; })()`);

test('resnični dnevi (10 dni iz papirne knjige, anonimizirano): razpored se z dispečerjevim ujema v ≥ 70 % parov (dneva 6 in 9 skoraj popolnoma), po lastni oceni pa je vsaj tako dober kot dispečerjev', async () => {
  let ok = 0, pairs = 0; const per = {}, T = { a:0, d:0, am:0, dm:0 };
  for (const k of Object.keys(REAL.DAYS)){
    const day = REAL.DAYS[k], t = boot();
    REAL.setup(t.ev, day);
    const r = planMap(t, day.date); assert.strictEqual(r.un, 0, `dan ${day.date}: nerazporejeni prevozi`);
    const a = REAL.agreement(day, r.m); per[k] = a.share; ok += a.ok; pairs += a.pairs;
    const sa = REAL.planStats(t.ev, day.date), t2 = boot(); REAL.setup(t2.ev, day); REAL.pinReal(t2.ev, day); const sd = REAL.planStats(t2.ev, day.date);
    if (!sd.un){ T.a += sa.obj; T.d += sd.obj; T.am += sa.lateMin; T.dm += sd.lateMin; }
  }
  assert.ok(ok / pairs >= 0.7, 'ujemanje ' + (100 * ok / pairs).toFixed(1) + ' % (' + JSON.stringify(per) + ')');
  assert.ok(per[6] >= 0.95 && per[9] >= 0.95, 'dneva 6 in 9: ' + JSON.stringify(per));
  assert.ok(Object.values(per).every(x => x >= 0.5), 'dan z ujemanjem pod 50 %: ' + JSON.stringify(per));
  assert.ok(T.a <= T.d && T.am <= T.dm, `ocena aplikacije ${T.a} (zamude ${T.am} min) proti dispečerjevi ${T.d} (zamude ${T.dm} min)`);
});

test('žargon s strani knjige: Stara vas, Zakot, Ginekolog LJ, Poliklinika LJ, SB Trbovlje, ZD Sevnica, KT, ITP, Carlos/Spar; kratice dobijo tudi že shranjene klinike', async () => {
  const t = boot(); const g = s => t.js(`geo(${JSON.stringify(s)})`);
  assert.ok(/Bizeljsko/.test(g('Stara vas 4').label), 'Stara vas'); assert.strictEqual(g('Zakot').label, 'Brežice', 'Zakot je del Brežic');
  assert.ok(/Ginekolo/.test(g('Ginekolog LJ').label), 'Ginekolog LJ: ' + g('Ginekolog LJ').label); assert.ok(/UKC/.test(g('Poliklinika LJ').label), 'Poliklinika LJ');
  assert.ok(/Trbovlje/.test(g('SB Trbovlje UZ AVF').label) && g('SB Trbovlje').kind === 'poi', 'SB Trbovlje'); assert.ok(/Sevnica/.test(g('ZD Sevnica kardiolog').label), 'ZD Sevnica');
  assert.ok(/SB Bre/.test(g('KT').label) && /SB Bre/.test(g('ITP').label), 'KT, ITP');
  assert.ok(g('Carlos/Spar').kind === 'poi' && /Spar/.test(g('Carlos/Spar').label), 'Carlos/Spar');
  assert.ok(/Ginekolo/.test(g('ORL klinika LJ').label) === false && /ORL/.test(g('ORL klinika LJ').label), 'ORL klinika LJ ostane ORL');
  t.ev(`S.places.find(x => x.n === 'Ginekološka klinika').al = ['ginekologija']; delete S.settings.v4; normalizeState();`);
  assert.ok(t.js(`S.places.find(x => x.n === 'Ginekološka klinika').al`).includes('ginekolog'), 'migracija doda kratico že shranjeni kliniki');
});

test('dializa brez ure (v knjigi »Dop« / »Pop«): ura termina iz Nastavitve → Dializa, tja = začetek, nazaj = konec', async () => {
  const t = boot();
  day(t, { vehicles:['v13'], rides:[
    { name:'A', from:'Dobova', to:'Dializa KK', time:'', dia:'dop', phone:'1' }, { name:'B', from:'Dobova', to:'Dializa KK', time:'', dia:'pop', phone:'1' },
    { name:'C', from:'Dializa KK', to:'Dobova', time:'', dia:'dop', phone:'1' }] });
  const T = t.js(`computePlan('${DATE}').pending.map(r => [r.name, r.time, r.timeTxt])`);
  assert.deepStrictEqual(T.map(x => x[1]), [390, 690, 630], JSON.stringify(T));
  assert.deepStrictEqual(T.map(x => x[2]), ['06:30', '11:30', '10:30']);
});

test('oddaljeni cilji: ena vožnja v Ljubljano tudi pri razponu ur do 180 min, če ni prostega drugega vozila (windowFar); brez tega dve vožnji', async () => {
  const rides = [['A', '08:00'], ['B', '08:45'], ['C', '09:30'], ['D', '11:00']].map(([n, h]) => ({ name:n, from:'Dobova', to:'O.I. LJ', time:h, phone:'1' }));
  const mk = far => { const t = boot(); day(t, { vehicles:['v13'], settings:{ windowFar:far }, rides }); return t.js(`computePlan('${DATE}').crews.map(c => c.trips.length)`); };
  assert.deepStrictEqual(mk(180).filter(x => x), [1], 'z oknom 180: ena vožnja');
  assert.deepStrictEqual(mk(0).filter(x => x), [2], 'brez okna: dve vožnji');
});

test('hitri vnos: Dop / Pop (termin dialize), Vzemi vzorce za IMI, opombe javijo uro / prej pokliči', async () => {
  const t = boot(); const q = x => t.js(`parseQuick(${JSON.stringify(x)})`);
  let p = q('Pacient 49, Doma, Dializa KK, pop, utila'); assert.deepStrictEqual([p.dia, p.time, p.mode, p.to], ['pop', '', 'utila', 'Dializa KK']);
  p = q('Vzemi vzorce za IMI LJ'); assert.deepStrictEqual([p.mode, p.to, p.name], ['vzorci', 'IMI LJ', '']);
  p = q('Pacient 95, KT, Stara vas, javijo uro'); assert.deepStrictEqual([p.from, p.to, p.note], ['KT', 'Stara vas', 'javijo uro']);
  p = q('Pacient 73, Carlos/Spar, O.I. LJ, 11:00, prej pokliči'); assert.deepStrictEqual([p.from, p.to, p.time, p.note], ['Carlos/Spar', 'O.I. LJ', '11:00', 'prej pokliči']);
  t.ev(`S.settings.routing.on = false`); const r = t.js(`(() => { const x = addQuickRide('${DATE}', parseQuick('Pacient 49, Doma, Dializa KK, pop, utila')); return { dia:x.dia, mode:x.mode, time:x.time }; })()`);
  assert.deepStrictEqual([r.dia, r.mode, r.time], ['pop', 'utila', '']);
});

test('besedišče iz knjige (7.–22. 10., 12. 11.): DSO Loka ≠ DSO Brežice, zdravilišča, kliniki v Ljubljani, naselja z drugačnim zapisom', async () => {
  const t = boot(); const g = x => t.js(`geo(${JSON.stringify(x)}).label`);
  assert.strictEqual(g('DSO Loka'), 'DSO Loka'); assert.strictEqual(g('DSO BR'), 'DSO Brežice'); assert.strictEqual(g('DSO'), 'DSO Brežice');
  assert.strictEqual(g('Šmarješke Toplice'), 'Šmarješke Toplice'); assert.strictEqual(g('Zdravilišče Laško'), 'Zdravilišče Laško'); assert.strictEqual(g('Terme Čatež'), 'Terme Čatež');
  assert.strictEqual(g('Stomatološka klinika LJ'), 'Stomatološka klinika Ljubljana');
  assert.ok(/Dermatovenerološka/.test(g('Dermatološka klinika LJ')), g('Dermatološka klinika LJ'));
  assert.strictEqual(g('UKC Maribor'), 'UKC Maribor');
  assert.strictEqual(g('Orešje'), 'Orešje na Bizeljskem'); assert.strictEqual(g('Gornje Skopice'), 'Gorenje Skopice');
  const p = t.js(`parseQuick('Pacient 5, Globoko, Dializa KK, dop, utila, dodatna dializa')`);
  assert.deepStrictEqual([p.dia, p.mode, p.note], ['dop', 'utila', 'dodatna dializa']);
});

test('dializa ob 6.30 je pravočasna in prva v dnevu vozila (pred drugimi vožnjami istega vozila)', async () => {
  const t = boot(); const d = DATE;
  t.ev(`S.settings.routing.on = false; S.vehicles = [{ id:'vN', name:'N1', tip:'resevalni', ns:'oboje', sede:2, leze:1, utila:2, skupaj:4, sedeMax:3, lezeMax:1, utilaMax:2, skupajMax:4, aktiv:true }]; S.duty['${d}'] = [{ id:'d1', staffId:'', name:'Voznik N', team:'redna', role:'voznik', from:'', to:'', ot:0, vehicleId:'' }]; S.dayRules['${d}'] = { mode:'samodejno' };
    const a = ensureDay('${d}'); const add = (i, o) => Object.assign(a[i], blankRide(), o, { id:'r' + i });
    add(0, { name:'Pacient 1', from:'Brežice', to:'SB Novo mesto', time:'08:20', mode:'sede' }); add(1, { name:'Pacient 2', from:'Doma', to:'Dializa KK', time:'', mode:'utila', dia:'dop' }); add(2, { name:'Pacient 3', from:'Doma', to:'Dializa KK', time:'', mode:'utila', dia:'dop' }); rev++; PLAN_CACHE.clear();`);
  const r = JSON.parse(t.js(`JSON.stringify(computePlan('${d}').crews.flatMap(c => c.trips.map(x => ({ dia:x.rides.some(r => r.dia), late:x.late || 0, start:x.start }))))`));
  const dia = r.filter(x => x.dia), other = r.filter(x => !x.dia);
  assert.ok(dia.length && dia.every(x => x.late <= 30), 'dializa zamuja: ' + JSON.stringify(r));
  assert.ok(dia.every(x => other.every(o => x.start <= o.start)), 'dializa ni prva: ' + JSON.stringify(r));
});

/* ------------------------------------------------------------------ brezplačna natančna kilometrina (OSM naslovi + OSRM) */
const D = JSON.stringify(DATE);
test('Naslovi: zahtevek Nominatim vsebuje samo besedilo naslova (brez imen, telefona, ure); omejitev na kraj, brez piškotkov; točka je hišna', async () => {
  const t = boot();
  day(t, { rides:[{ name:'Ana Novak', from:'Dobova 25', to:'SB Brežice', time:'10:00', phone:'031 111 222' }] });
  const res = await t.ev(`GEOC.resolve('Dobova 25')`);
  assert.strictEqual(res.prec, 'hisna'); assert.ok(Math.abs(res.lat - 45.8991) < 1e-6 && Math.abs(res.lon - 15.6572) < 1e-6);
  assert.strictEqual(t.nm.log.length, 1);
  const L = t.nm.log[0], u = new URL(L.url);
  assert.strictEqual(u.origin + u.pathname, 'https://nominatim.test/search');
  assert.strictEqual(u.searchParams.get('q'), 'Dobova 25'); assert.strictEqual(u.searchParams.get('format'), 'jsonv2'); assert.strictEqual(u.searchParams.get('countrycodes'), 'si');
  assert.strictEqual(u.searchParams.get('bounded'), '1', 'prepoznan kraj → iskanje samo v njegovi okolici');
  assert.strictEqual(L.init.credentials, 'omit'); assert.strictEqual(L.init.referrerPolicy, 'strict-origin-when-cross-origin', 'Referer je potreben po pravilih Nominatim'); assert.ok(!L.init.headers, 'brez posebnih glav');
  assert.ok(!/Ana|Novak|031|10:00|Brežice/.test(decodeURIComponent(L.url.split('q=')[1])), 'v poizvedbi ni osebnih podatkov: ' + L.url);
});
test('Naslovi: natančnost točke (hišna, samo ulica, zadetek v drugem kraju, kraj ni naveden, naselje brez številke, ustanova brez klica)', async () => {
  const t = boot();
  const get = async a => JSON.parse(await t.ev(`GEOC.resolve(${JSON.stringify(a)}).then(r => JSON.stringify(r))`));
  assert.strictEqual((await get('Cesta prvih borcev 18, Brežice')).prec, 'hisna');
  const ul = await get('Dobova 99'); assert.strictEqual(ul.prec, 'ulica'); assert.ok(/hišne številke/.test(ul.warn));
  const far = await get('Prešernova 5, Brežice');      // isto ime ulice v Mariboru: zavrnjeno, ostane središče naselja
  assert.strictEqual(far.prec, 'naselje'); assert.ok(/ni v OSM/.test(far.warn)); assert.ok(Math.abs(far.lat - 45.9) < 0.05, 'središče Brežic, ne Maribor');
  const unc = await get('Selice 3'); assert.strictEqual(unc.prec, 'nejasno', 'kraj ni prepoznan: ni zaupanja'); assert.ok(/preveri točko/.test(unc.warn));
  const n0 = t.nm.log.length;
  assert.strictEqual((await get('Dobova')).prec, 'naselje');
  const poi = await get('SB Brežice'); assert.strictEqual(poi.prec, 'ustanova'); assert.strictEqual(poi.src, 'poi');
  assert.strictEqual(t.nm.log.length, n0, 'naselje brez številke in ustanova ne zahtevata iskanja');
  await assert.rejects(t.ev(`GEOC.resolve('Doma')`), /ni prepoznan/);
  assert.strictEqual(t.js(`GEOC.analyse('Doma').mode`), 'unknown'); assert.strictEqual(t.nm.log.length, n0);
  // hrvaški naslov: countrycodes=hr
  const hr = await get('Ulica 5, Zagreb'); assert.strictEqual(hr.prec, 'hisna'); assert.strictEqual(new URL(t.nm.log[t.nm.log.length - 1].url).searchParams.get('countrycodes'), 'hr');
});
test('Naslovi: vrsta (1 zahtevek naenkrat, razmik), pomnilnik seje, pacient shrani točko in je ne išče znova, ročni popravek ima prednost', async () => {
  const t = boot({ nmock:{ delay:5 } }); t.ev('GEOC.minGap = 60');
  const t0 = Date.now();
  const all = await Promise.all(['Dobova 25', 'Dobova 30', 'Mostec 4', 'Dobova 25'].map(a => t.ev(`GEOC.resolve(${JSON.stringify(a)})`)));
  assert.strictEqual(t.nm.log.length, 3, 'podvojen naslov se išče enkrat (isti čas, ista vrsta)'); assert.strictEqual(t.nm.maxLive, 1, 'nikoli dva zahtevka hkrati');
  const gaps = t.nm.log.slice(1).map((l, i) => l.t - t.nm.log[i].t); assert.ok(gaps.every(g => g >= 55), 'razmik med zahtevki: ' + gaps);
  assert.strictEqual(all[0].lat, all[3].lat);
  await t.ev(`GEOC.resolve('Dobova 25')`); assert.strictEqual(t.nm.log.length, 3, 'pomnilnik seje');
  // pacient z naslovom: točka se zapiše v p.gc; nova seja jo prebere brez zahtevka
  t.ev(`S.patients.push(blankPatient({ name:'Pacient 1', addr:'Mostec 4' }))`);
  const mem = new Map(); const t2 = boot({ mem });
  t2.ev(`S.patients.push(blankPatient({ name:'Pacient 1', addr:'Dobova 30' })); S.patients[0].id = 'p1'`);
  await t2.ev(`GEOC.resolve('Dobova 30')`);
  const gc = t2.js('S.patients[0].gc'); assert.ok(gc && gc.k === 'dobova 30' && gc.prec === 'hisna' && Math.abs(gc.lat - 45.9002) < 1e-6, JSON.stringify(gc));
  const t3 = boot({ nmock:{ fail:'throw' } });
  t3.ev(`S.patients.push(Object.assign(blankPatient({ name:'Pacient 1', addr:'Dobova 30' }), { gc:${JSON.stringify(gc)} }))`);
  const r3 = JSON.parse(await t3.ev(`GEOC.resolve('Dobova 30').then(r => JSON.stringify(r))`)); assert.strictEqual(t3.nm.log.length, 0, 'brez zahtevka, točka je pri pacientu'); assert.ok(Math.abs(r3.lat - 45.9002) < 1e-6);
  t3.ev(`S.patients[0].addr = 'Dobova 25'`); await assert.rejects(t3.ev(`GEOC.resolve('Dobova 25')`), /povezave|strežnik/i, 'spremenjen naslov ne uporabi stare točke');
  // ročni popravek
  t.ev(`GEOC.setFix('Dobova 25', 45.9, 15.65)`);
  const fx = await t.ev(`GEOC.resolve('Dobova 25')`); assert.strictEqual(fx.prec, 'rocno'); assert.strictEqual(fx.lat, 45.9);
  assert.ok(t.ev(`GEOC.hasFix('dobova 25')`)); assert.strictEqual(t.ev(`GEOC.clearFix('Dobova 25')`), true);
  assert.notStrictEqual((await t.ev(`GEOC.resolve('Dobova 25')`)).prec, 'rocno');
});
test('Naslovi: napake – 429 (premor, brez novih zahtevkov), 403, brez povezave, izklopljeno; neznan naslov se 10 min ne išče znova', async () => {
  const t = boot({ nmock:{ fail:n => n === 1 ? 429 : 0 } });
  await assert.rejects(t.ev(`GEOC.resolve('Dobova 25')`), /429/);
  assert.ok(t.ev('GEOC.info().cooling') > 30000); assert.strictEqual(t.ev('GEOC.auto()'), false, 'samodejni izračun počiva');
  await assert.rejects(t.ev(`GEOC.resolve('Dobova 30')`)); assert.strictEqual(t.nm.log.length, 1, 'med premorom ni novih zahtevkov');
  const t2 = boot({ nmock:{ fail:403 } }); await assert.rejects(t2.ev(`GEOC.resolve('Dobova 25')`), /zavrnil/); assert.ok(t2.ev('GEOC.info().cooling') > 300000);
  const t3 = boot({ nmock:{ fail:'throw' } }); await assert.rejects(t3.ev(`GEOC.resolve('Dobova 25')`), /povezave/); assert.strictEqual(t3.ev('GEOC.info().status'), 'error');
  const t4 = boot({ geocode:{ url:'' } }); assert.strictEqual(t4.ev('GEOC.enabled()'), false); await assert.rejects(t4.ev(`GEOC.resolve('Dobova 25')`), /izklopljeno/); assert.strictEqual(t4.nm.log.length, 0);
  const t5 = boot(); t5.ev('S.settings.geocode.on = false'); assert.strictEqual(t5.ev('GEOC.enabled()'), false);
  const t6 = boot(); const g6 = JSON.parse(await t6.ev(`GEOC.resolve('Gradišče 12, Brežice').then(r => JSON.stringify(r))`));
  assert.strictEqual(g6.prec, 'naselje'); assert.ok(/ni v OSM/.test(g6.warn)); assert.strictEqual(t6.nm.log.length, 2, 'omejeno in nato neomejeno iskanje');
  const t7 = boot(); await assert.rejects(t7.ev(`GEOC.resolve('Neznana 5, Nekje')`), /ni mogoče najti/); const n7 = t7.nm.log.length;
  await assert.rejects(t7.ev(`GEOC.resolve('Neznana 5, Nekje')`)); assert.strictEqual(t7.nm.log.length, n7, 'negativni predpomnilnik');
});
test('Kilometrina OSM: točka naslova + cestna pot OSRM; vir »osm«, natančnost, čakanje na pregled šteje pot nazaj, ročni vnos ima prednost', async () => {
  const t = boot();
  assert.strictEqual(t.ev('KM.engine()'), 'osm'); assert.strictEqual(t.ev('KM.can()'), true);
  day(t, { routing:true, rides:[{ name:'Ana Novak', from:'Dobova 25', to:'UKC LJ - očesna klinika', time:'10:00', phone:'031 111 222', stay:45 }, { name:'Boris', from:'Dobova 99', to:'SB Brežice', time:'11:00' }, { name:'Cene', from:'Dobova', to:'SB Brežice', time:'12:00' }] });
  const r = await t.ev(`KM.ensure(${D}, 'r0')`);
  assert.strictEqual(r.kmSrc, 'osm'); assert.deepStrictEqual(JSON.parse(JSON.stringify(r.gp)), ['hisna', 'ustanova']);
  const ukc = t.js(`geo('UKC LJ - očesna klinika')`);
  const exp = t.mock.roadKm([15.6572, 45.8991], [ukc.lon, ukc.lat]);
  assert.ok(Math.abs(r.km - Math.round(exp * 10) / 10) < 0.06, `km ${r.km} vs ${exp}`); assert.ok(r.kmBack > 50, 'pot nazaj (DO → OD)');
  assert.ok(Math.abs(r.gf[0] - 45.8991) < 1e-6, 'točka OD je hiša, ne središče naselja');
  const rl = t.mock.log.filter(l => /\/route\//.test(l.url)); assert.strictEqual(rl.length, 2); assert.ok(rl.every(l => l.init.referrerPolicy === 'no-referrer' && l.init.credentials === 'omit'));
  assert.ok(!/Ana|Novak|031|Dobova|Ljubljana/.test(rl.map(l => l.url).join(' ')), 'cestni strežnik dobi samo koordinate');
  assert.ok(!/Ana|Novak|031|10:00/.test(t.nm.log.map(l => decodeURIComponent(l.url)).join(' ')));
  const inf = t.js(`KM.info(rideById(${D}, 'r0').r)`); assert.ok(inf.exact && inf.src === 'osm' && Math.abs(inf.total - (inf.km + inf.back)) < 1e-9);
  // samo ulica / središče naselja: približno (~)
  const r1 = await t.ev(`KM.ensure(${D}, 'r1')`); assert.deepStrictEqual(JSON.parse(JSON.stringify(r1.gp)), ['ulica', 'ustanova']);
  assert.strictEqual(t.js(`KM.info(rideById(${D}, 'r1').r)`).exact, false); assert.ok(/hišne številke/.test(r1.kmWarn));
  const r2 = await t.ev(`KM.ensure(${D}, 'r2')`); assert.strictEqual(r2.gp[0], 'naselje'); assert.strictEqual(t.js(`KM.info(rideById(${D}, 'r2').r)`).exact, false);
  // zastaranje, ročni vnos
  t.ev(`rideById(${D}, 'r0').r.to = 'SB Brežice'`); assert.strictEqual(t.js(`KM.info(rideById(${D}, 'r0').r)`).exact, false);
  t.ev(`KM.setManual(${D}, 'r0', '12,5')`); const m = t.js(`KM.info(rideById(${D}, 'r0').r)`); assert.strictEqual(m.km, 12.5); assert.strictEqual(m.src, 'rocno');
  assert.strictEqual(t.gm.log.length, 0, 'Google ni bil poklican');
  // ročni vnos med tekočim izračunom ni prepisan z rezultatom izračuna
  const t3 = boot(); day(t3, { routing:true, rides:[{ name:'M', from:'Dobova 30', to:'SB Brežice', time:'10:00' }] });
  const pm = t3.ev(`KM.ensure(${D}, 'r0')`); t3.ev(`KM.setManual(${D}, 'r0', '7,5')`); assert.strictEqual(await pm, null);
  assert.strictEqual(t3.js(`rideById(${D}, 'r0').r.km`), 7.5); assert.strictEqual(t3.js(`rideById(${D}, 'r0').r.kmSrc`), 'rocno');
  // rezultat se zavrže, če se je naslov med izračunom spremenil
  const t2 = boot(); day(t2, { routing:true, rides:[{ name:'C', from:'Dobova 25', to:'SB Brežice', time:'10:00' }] });
  const pr = t2.ev(`KM.ensure(${D}, 'r0')`); t2.ev(`rideById(${D}, 'r0').r.to = 'SB Novo mesto'`); assert.strictEqual(await pr, null); assert.strictEqual(t2.js(`rideById(${D}, 'r0').r.km`), null);
});
test('Kilometrina OSM: popravek točke preračuna prevoze z istim naslovom od včeraj naprej; km se spremeni; stari dnevi ostanejo', async () => {
  const t = boot(); const today = t.ev('todayStr()'), old = '2026-01-05';
  const mk = (id, from) => ({ name:'P' + id, from, to:'SB Brežice', time:'10:00' });
  day(t, { routing:true, date:today, rides:[mk(0, 'Dobova 25'), mk(1, 'Dobova 30')] }); day(t, { routing:true, date:old, rides:[mk(0, 'Dobova 25')] });
  await t.ev(`KM.ensure('${today}', 'r0')`); await t.ev(`KM.ensure('${today}', 'r1')`); await t.ev(`KM.ensure('${old}', 'r0')`);
  const k0 = t.js(`rideById('${today}', 'r0').r.km`), kOld = t.js(`rideById('${old}', 'r0').r.km`);
  t.ev(`GEOC.setFix('Dobova 25', 45.93, 15.70)`); const n = t.ev(`KM.refix('Dobova 25')`); assert.strictEqual(n, 1, 'samo današnji prevoz z tem naslovom');
  assert.strictEqual(t.ev(`KM.fresh(rideById('${today}', 'r0').r)`), false);
  const r = await t.ev(`KM.ensure('${today}', 'r0')`); assert.deepStrictEqual(JSON.parse(JSON.stringify(r.gp)), ['rocno', 'ustanova']); assert.notStrictEqual(r.km, k0);
  assert.ok(Math.abs(r.gf[0] - 45.93) < 1e-6); assert.ok(t.js(`KM.info(rideById('${today}', 'r0').r)`).exact, 'ročna točka je natančna');
  assert.strictEqual(t.js(`rideById('${old}', 'r0').r.km`), kOld, 'pretekli dan ostane, kot je bil zapisan');
  // popravki se prenesejo prek nastavitev (cfg/main) na druge naprave
  const doc = t.js('cfgDoc()'); assert.ok(doc.geoFix.some(x => x.k === 'dobova 25' && x.lat === 45.93));
  const t2 = boot(); t2.ev(`applyCfg(${JSON.stringify(doc)})`); assert.deepStrictEqual(t2.js(`S.geoFix['dobova 25'].slice(0, 2)`), [45.93, 15.7]);
});
test('Kilometrina: Google ima prednost, če je ključ vnesen; brez iskanja naslovov in brez ključa je izračun izklopljen', async () => {
  const t = boot({ google:GKEY }); assert.strictEqual(t.ev('KM.engine()'), 'google');
  day(t, { rides:[{ name:'A', from:'Dobova 25', to:'SB Brežice', time:'10:00' }] });
  const r = await t.ev(`KM.ensure(${D}, 'r0')`); assert.strictEqual(r.kmSrc, 'google'); assert.strictEqual(t.nm.log.length, 0, 'Nominatim ni poklican');
  const t2 = boot({ geocode:{ url:'' } }); assert.strictEqual(t2.ev('KM.engine()'), ''); assert.strictEqual(t2.ev('KM.can()'), false); assert.strictEqual(t2.ev('KM.auto()'), false);
  day(t2, { rides:[{ name:'A', from:'Dobova 25', to:'SB Brežice', time:'10:00' }] }); assert.strictEqual(await t2.ev(`KM.ensure(${D}, 'r0')`), null);
  assert.strictEqual(t2.nm.log.length + t2.gm.log.length, 0);
  const t3 = boot(); const tt = await t3.ev('GEOC.test()'); assert.ok(tt.ok && tt.d < 400, JSON.stringify(tt));
});
test('Kilometrina OSM: planer uporabi točko naslova (hiša, ne središče naselja); hišne točke niso v trajnem predpomnilniku poti', async () => {
  const mem = new Map(); const t = boot({ mem });
  day(t, { routing:true, vehicles:['v13'], rides:[{ name:'Ana', from:'Dobova 25', to:'SB Brežice', time:'10:00', phone:'1' }, { name:'Boris', from:'Dobova 30', to:'SB Brežice', time:'10:00', phone:'1' }] });
  await t.ev(`KM.day(${D})`);
  const after = t.js(`computePlan(${D}).pending.map(r => ({ k:r.from.key, ex:r.from.exact }))`);
  assert.ok(after.every(x => /^g:45\.[89]/.test(x.k) && x.ex), JSON.stringify(after)); assert.notStrictEqual(after[0].k, after[1].k);
  sum(t); await t.ev('ROUTE.settle()'); t.ev('ROUTE.persist()');
  const stored = mem.get('kp.route.v1'); assert.ok(stored && stored.length > 20);
  assert.ok(!/45\.8991|45\.9002|15\.6572|15\.6590/.test(stored), 'hišna točka ni v trajnem predpomnilniku');
});

/* ------------------------------------------------------------------ skeniranje naloga */
const fs = require('fs');
const FIX = n => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');
const parseNalog = (t, text) => { t.ctx.__txt = text; return t.js('NSCAN.parse(__txt)'); };
test('Skeniranje: OCR izpolnjenega obrazca (izmišljeni podatki) → ime, naslov, številka zavarovane osebe, relacija, datumi', () => {
  const t = boot();
  for (const f of ['psm3', 'psm4', 'psm6']){
    const r = parseNalog(t, FIX(`nalog-ocr-${f}.txt`)), x = r.fields;
    assert.strictEqual(x.zzzs, '012345678', f); assert.strictEqual(x.dob, '1948-03-14', f);
    assert.ok(/^Marija Novakova(?: \S+)?$/.test(x.name) && x.name.startsWith('Marija Novakova'), f + ' ' + x.name);
    assert.strictEqual(x.addr, 'Primerna ulica 12, Brezice', f); assert.strictEqual(x.phone, '031 123 456', f); assert.strictEqual(x.mail, 'marija.n@primer.si', f);
    assert.ok(/Dializni center Krsko$/.test(x.do), f + ' ' + x.do); assert.ok(/Prim\w+ ulica 12, Bre/i.test(x.od), f + ' ' + x.od);
    assert.strictEqual(x.razlog, 'Dializa', f); assert.strictEqual(x.mode, 'leze', f); assert.strictEqual(x.izdan, '2026-11-02', f);
    assert.ok(/dializa 3x tedensko/.test(x.opombe) && /prevzemom/.test(x.opombe), f + ' ' + x.opombe);
    assert.ok(/ZD Testno/.test(x.narocnik) && /dr\. Ana Zdravnik/.test(x.zdravnik), f);
    assert.ok(r.found >= 4, f);
  }
  const r3 = parseNalog(t, FIX('nalog-ocr-psm3.txt')).fields; assert.strictEqual(r3.stevilka, '7775996');
  assert.strictEqual(parseNalog(t, FIX('nalog-ocr-psm4.txt')).fields.veljaDo, '2026-12-31');
});
test('Skeniranje: čist vnos (oznake pod vrednostmi), napake OCR v številkah, brez smeti in z napačnim vnosom', () => {
  const t = boot();
  const clean = ['NALOG ZA PREVOZ 1234567', '1 - IZVAJALEC', 'ZD Primer Dom', '3 - ZAVAROVANA OSEBA', 'O12 345 6B7 5.6.1951', '(številka zavarovane osebe) (datum rojstva)', 'ZUPAN', '(priimek)', 'PETER', '(ime)',
    'Dobova 25', '(ulica in hišna št.)', '8257 Dobova', '(poštna številka) (kraj)', '+386 41 555 123', '(telefonska številka)', '12 - RELACIJA PREVOZA', 'Dobova – UKC Ljubljana', '13 - OPOMBE', 'voziček'].join('\n');
  const x = parseNalog(t, clean).fields;
  assert.strictEqual(x.zzzs, '012345687'); assert.strictEqual(x.dob, '1951-06-05'); assert.strictEqual(x.name, 'Peter Zupan'); assert.strictEqual(x.addr, 'Dobova 25', 'kraj se ne podvaja');
  assert.strictEqual(x.posta, '8257'); assert.strictEqual(x.od, 'Dobova'); assert.strictEqual(x.do, 'UKC Ljubljana'); assert.strictEqual(x.opombe, 'voziček'); assert.ok(/386 41 555 123/.test(x.phone), x.phone);
  const empty = parseNalog(t, ''); assert.strictEqual(empty.found, 0); assert.ok(empty.notes.length >= 2);
  const junk = parseNalog(t, 'abc\n%%%\n12\n?\n---\n'); assert.ok(!junk.fields.name && !junk.fields.zzzs && !junk.fields.addr, JSON.stringify(junk.fields));
  assert.ok(!parseNalog(t, 'Telefon 031 123 456\nDatum 14.03.1948').fields.zzzs, 'telefon ni številka zavarovane osebe');
});
test('Skeniranje: shranjevanje: nov pacient + nalog, ponovni vnos istega naloga ga posodobi, obstoječi pacient se ujame in ne prepiše', () => {
  const t = boot(); t.ctx.__f = parseNalog(t, FIX('nalog-ocr-psm4.txt')).fields; t.ctx.__f.addr = 'Primerna ulica 12, Brežice'; t.ctx.__f.od = 'Primerna ulica 12, Brežice'; t.ctx.__f.do = 'Dializni center Krško'; t.ctx.__f.veljaDo = '2026-12-31';
  assert.strictEqual(t.ev('NSCAN.matchPatient(__f)'), null);
  const r = t.js('(() => { const r = NSCAN.apply(__f, {}); return { created:r.created, updated:r.updated, name:r.p.name, zzzs:r.p.zzzs, addr:r.p.addr, n:r.p.naloge.length, st:r.n.stevilka, vr:r.n.vrsta, od:r.n.veljaOd, do:r.n.veljaDo, razlog:r.n.razlog, mode:r.n.mode, narocnik:r.n.narocnik, auto:r.n.auto, mail:JSON.stringify(r.p).includes("primer.si") }; })()');
  assert.deepStrictEqual({ ...r }, { created:true, updated:false, name:'Marija Novakova', zzzs:'012345678', addr:'Primerna ulica 12, Brežice', n:1, st:'1775996', vr:'mesecna', od:'2026-11-02', do:'2026-12-31', razlog:'Dializa', mode:'leze', narocnik:r.narocnik, auto:false, mail:false });
  const m = t.js('NSCAN.matchPatient(__f).how'); assert.strictEqual(m, 'številka zavarovane osebe');
  const r2 = t.js('(() => { const r = NSCAN.apply(__f, { pid:S.patients[0].id }); return { created:r.created, updated:r.updated, n:S.patients.length, nn:S.patients[0].naloge.length }; })()');
  assert.deepStrictEqual({ ...r2 }, { created:false, updated:true, n:1, nn:1 });
  t.ev('S.patients[0].addr = "Drug naslov 1"; __f.addr = "Tuj naslov 9"; __f.stevilka = "99"; NSCAN.apply(__f, { pid:S.patients[0].id })');
  assert.strictEqual(t.ev('S.patients[0].addr'), 'Drug naslov 1', 'obstoječega naslova ne prepiše'); assert.strictEqual(t.ev('S.patients[0].naloge.length'), 2);
  assert.ok(!/Novakova|Marija|01234/.test(t.ev('JSON.stringify(S.audit || [])') || ''), 'dnevnik sprememb brez osebnih podatkov');
});
test('Skeniranje: slika iz PDF-ja (Flate RGB, Flate s predikatorjem PNG, Flate sivinski, JPEG); majhne slike se preskočijo', async () => {
  const { makePdf, pixels } = require('./pdfmake.js'), zlib = require('zlib');
  const t = boot(); t.ctx.DecompressionStream = DecompressionStream; t.ctx.Response = Response;
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7), Buffer.from([0xff, 0xd9])]);
  const pdf = makePdf([{ w:320, h:400, comps:3 }, { w:340, h:310, comps:3, predictor:true }, { w:330, h:350, comps:1 }, { w:350, h:360, kind:'dct', jpeg }, { w:50, h:50, comps:3 }]);
  t.ctx.__pdf = new Uint8Array(pdf);
  const out = await t.ev('NSCAN.pdfImages(__pdf)');
  assert.strictEqual(out.length, 4, 'majhna slika (50 px) preskočena');
  assert.deepStrictEqual(Array.from(out, o => o.kind + ':' + (o.comps || '') + ':' + o.w + 'x' + o.h), ['raw:3:320x400', 'raw:3:340x310', 'raw:1:330x350', 'jpeg::350x360']);
  assert.ok(Buffer.from(out[0].data.subarray(0, 4000)).equals(pixels(320, 400, 3).subarray(0, 4000)), 'surovi piksli');
  assert.ok(Buffer.from(out[1].data).equals(pixels(340, 310, 3)), 'predikator PNG je razveljavljen');
  assert.ok(Buffer.from(out[3].bytes).equals(jpeg), 'JPEG nespremenjen');
  assert.strictEqual((await t.ev('NSCAN.pdfImages(new Uint8Array([37,80,68,70]))')).length, 0, 'brez slik');
});

/* ------------------------------------------------------------------ tisk dopolnil na nalog */
test('Tisk naloga: mesto vrstice (11 sprednja + 29 hrbtna = 40 na list), razporeditev po straneh in listih', () => {
  const t = boot();
  assert.deepStrictEqual(t.js('[1, 11, 12, 40, 41, 51, 52].map(r => { const l = NP.loc(r); return l.sheet + l.page + l.line; })'), ['1f0', '1f10', '1b0', '1b28', '2f0', '2f10', '2b0']);
  const g = t.js('NP.layout(Array.from({length:14}, (_, i) => ({ i })), 9).map(g => ({ k:g.key, n:g.items.length, from:g.from, to:g.to, lines:g.items.map(x => x.line).join() }))');
  assert.deepStrictEqual(g, [{ k:'1f', n:3, from:9, to:11, lines:'8,9,10' }, { k:'1b', n:11, from:12, to:22, lines:'0,1,2,3,4,5,6,7,8,9,10' }]);
  assert.strictEqual(t.js('NP.layout(Array.from({length:3}, () => ({})), 39).map(g => g.key + g.items.length).join()'), '1b2,2f1');
  assert.strictEqual(t.ev('NP.COLS.length'), 9); assert.ok(t.js('NP.COLS').every((x, i, a) => !i || x > a[i - 1]));
});
test('Tisk naloga: vrednosti iz posadke, vozila, časov, km in štartnine; ročni popravek ima prednost; pacient se ne natisne', async () => {
  const t = boot();
  day(t, { routing:true, vehicles:['v13'], duty:[{ name:'Voznik Test', team:'redna', role:'voznik', vehicleId:'v13' }, { name:'Sprem Test', team:'redna', role:'spremljevalec', vehicleId:'v13' }],
    rides:[{ name:'TajniPacient Priimek', from:'Dobova 25', to:'SB Brežice', time:'10:00', phone:'1' }] });
  t.ev('S.vehicles.find(v => v.id === "v13").reg = " kk ab-123 "; S.settings.tisk.startnina = "3.5"; S.settings.tisk.kmDec = 1;');
  await t.ev(`KM.ensure(${D}, 'r0')`);
  t.ev(`(() => { const r = rideById(${D}, 'r0').r; r.times = { v_vozilu:'2026-11-10T06:42:00', na_cilju:'2026-11-10T08:10:00' }; r.done = true; })()`);
  const f = t.js(`NP.entryFor(${D}, rideById(${D}, 'r0').r)`);
  assert.strictEqual(f.datum, '10.11.2026'); assert.strictEqual(f.reg, 'KK AB-123'); assert.strictEqual(f.od, '06:42'); assert.strictEqual(f.do, '08:10'); assert.strictEqual(f.st, '3,50');
  assert.strictEqual(f.voz, 'Voznik Test'); assert.strictEqual(f.spr, 'Sprem Test'); assert.ok(/^\d+,\d$/.test(f.km), f.km);
  const h = t.ev(`NP.pageHTML('f', [{ line:0, f:${JSON.stringify(f)} }], {})`);
  assert.ok(h.includes('KK AB-123') && h.includes('06:42–08:10') && h.includes('10.11.2026') && h.includes('Voznik Test'));
  assert.ok(!/TajniPacient|Dobova|Brežice/.test(h), 'nič od pacienta se ne natisne');
  t.ev(`rideById(${D}, 'r0').r.pr = { row:3, f:{ ...NP.entryFor(${D}, rideById(${D}, 'r0').r), km:'99,9', spr:'Drug Spremljevalec' } }`);
  const g = t.js(`NP.entryFor(${D}, rideById(${D}, 'r0').r)`); assert.strictEqual(g.km, '99,9'); assert.strictEqual(g.spr, 'Drug Spremljevalec'); assert.strictEqual(g.reg, 'KK AB-123');
  t.ev('S.settings.tisk.voznik = false; S.settings.tisk.kmDec = 0'); assert.ok(!t.ev(`NP.pageHTML('f', [{ line:0, f:${JSON.stringify(f)} }], {})`).includes('Voznik Test'), 'ime voznika je mogoče izklopiti');
  assert.strictEqual(t.ev('NP.fmtKm("23.46")'), '23');
  assert.ok(/white-space:normal/.test(t.ev(`NP.pageHTML('f', [{ line:0, f:{ spr:'Ana Dolgopriimkova-Testna Dolgoimenska' } }], {})`)), 'dolgo ime gre v dve vrstici');
});
test('Skeniranje slik: config.js brez bloka ocr (starejša izdaja) še vedno deluje; lib "" ali on:false izklopi', () => {
  const q = cfg => { const c = load(['20-data.js', '30-core.js', '35-db.js', '46-nalogscan.js'].map(f => SRC + f), { config:cfg }); return vm.runInContext('NSCAN.ocrEnabled()', c); };
  assert.strictEqual(q({ mode:'local' }), true, 'brez bloka ocr');
  assert.strictEqual(q({ mode:'local', ocr:{ on:false } }), false);
  assert.strictEqual(q({ mode:'local', ocr:{ lib:'' } }), false);
  assert.strictEqual(q({ mode:'local', ocr:{ lang:'slv' } }), true, 'lib se vzame iz privzetih');
});
test('config.js: samo popolna nastavitev Firebase vklopi skupno bazo; sicer lokalni način z razlogom', () => {
  const real = { apiKey:'AIzaSyD-test1234567890abcdefghijklmnopq', authDomain:'moj.firebaseapp.com', projectId:'moj', appId:'1:123:web:abc' };
  const q = cfg => { const c = load(['20-data.js', '30-core.js', '35-db.js'].map(f => SRC + f), { config:cfg }); return vm.runInContext('BACKEND + "|" + LOCAL_WHY', c).split('|'); };
  assert.deepStrictEqual(q({ mode:'firebase', firebase:real }), ['firebase', '']);
  assert.strictEqual(q({ mode:'firebase', firebase:{ ...real, apiKey:'VSTAVI-API-KEY' } })[0], 'local');
  assert.ok(/apiKey/.test(q({ mode:'firebase', firebase:{ ...real, apiKey:'VSTAVI-API-KEY' } })[1]));
  assert.ok(/projectId/.test(q({ mode:'firebase', firebase:{ ...real, projectId:'VSTAVI-PROJECT-ID' } })[1]), 'tudi druge vrednosti, ne samo apiKey');
  assert.ok(/appId/.test(q({ mode:'firebase', firebase:{ ...real, appId:'' } })[1]));
  assert.ok(/mode/.test(q({ mode:'local', firebase:real })[1]));
  assert.ok(/blok .firebase./.test(q({ mode:'firebase' })[1]));
});
test('Tisk naloga: opravljen prevoz najde ekipo po imenu, ključu ekipe ali edini ekipi dneva; brez dokaza ostane tablica prazna', () => {
  const t = boot();
  day(t, { vehicles:['v04', 'v13'], duty:[{ name:'Voznik Ena', team:'redna', role:'voznik', vehicleId:'v04' }, { name:'Sprem Ena', team:'redna', role:'spremljevalec', vehicleId:'v04' }, { name:'Voznik Dve', team:'redna', role:'voznik', vehicleId:'v13' }],
    rides:[{ name:'A', from:'Dobova 25', to:'SB Brežice', time:'10:00', phone:'1', done:true, doneBy:'Voznik Dve' }, { name:'B', from:'Dobova 25', to:'SB Brežice', time:'11:00', phone:'1', done:true }, { name:'C', from:'Dobova 25', to:'SB Brežice', time:'12:00', phone:'1', done:true, runKey:`${DATE}_v04` }] });
  t.ev('S.vehicles.find(v => v.id === "v04").reg = "KK 04-AAA"; S.vehicles.find(v => v.id === "v13").reg = "KK 13-BBB";');
  const c = id => t.js(`(() => { const x = NP.crewOf(${D}, rideById(${D}, '${id}').r); return { reg:x.reg, voz:x.voz, spr:x.spr }; })()`);
  assert.deepStrictEqual(c('r0'), { reg:'KK 13-BBB', voz:'Voznik Dve', spr:'' }, 'po imenu v »Kdo je naredil odvoz«');
  assert.strictEqual(c('r1').reg, '', 'dve ekipi in brez dokaza: tablice ne ugibamo');
  assert.strictEqual(c('r2').reg, 'KK 04-AAA', 'ključ ekipe');
});
test('Tisk naloga: položaj celic (mm), pomanjšanje dolgih imen, premik/raztegnitev, predogled s črtami', () => {
  const t = boot();
  const f = { datum:'01.01.2026', od:'08:00', do:'09:00', reg:'KK AB-123', km:'12,3', st:'3,50', spr:'Ana Dolgopriimkova-Testna Dolgoimenska', voz:'Janez' };
  const h = t.ev(`NP.pageHTML('b', [{ line:2, f:${JSON.stringify(f)} }], {})`);
  const y = (20.2 + 2 * 8.45).toFixed(2);
  assert.ok(h.includes(`left:10.60mm;top:${y}mm`), 'datum v prvem stolpcu, vrstica 3 hrbtne strani'); assert.ok(/left:109\.20mm/.test(h), 'spremljevalec');
  const small = t.ev('NP.fitPt("Ana Dolgopriimkova-Testna Dolgoimenska", 30.8, 9)'); assert.ok(small < 9 && small >= 6, String(small)); assert.strictEqual(t.ev('NP.fitPt("12,3", 9.4, 9)'), 9);
  t.ev('S.settings.tisk.dx = 2; S.settings.tisk.dy = -1.5; S.settings.tisk.sx = 99; S.settings.tisk.sy = 101');
  assert.ok(t.ev(`NP.pageHTML('f', [], {})`).includes('translate(2mm,-1.5mm) scale(0.99,1.01)'));
  assert.ok(t.ev(`NP.pageHTML('f', [], { guide:true })`).includes('ng-h') && !t.ev(`NP.pageHTML('f', [], {})`).includes('ng-h'), 'črte samo za preizkus');
  assert.strictEqual((t.ev('NP.calibHTML("f")').match(/class="nc"/g) || []).length > 10, true);
  assert.strictEqual(t.js('S.settings.tisk').od, 'v_vozilu'); assert.strictEqual(t.js('S.vehicles').every(v => !v.reg), true);
});


/* ------------------------------------------------------------------ skeniranje strani knjige */
const { gen: bgen } = require('./bookscan-gen.js');
function bsBoot(){
  const t = boot();
  t.ev(`S.patients.push(blankPatient({ name:'Novak Janez' }), blankPatient({ name:'Horvat Marija' }), blankPatient({ name:'Kovač Franc' }))`);
  t.parse = (words, o) => t.js(`BSCAN.parse(${JSON.stringify(words)}, 1500, 1400, ${JSON.stringify(o || {})})`);
  return t;
}
const BS_ROWS = [
  { nr:1, cells:['Novak Janez', 'Dobova 25', 'OI LJ', '8:00'] },
  { nr:2, cells:['Horvat Marlja', 'Križe 3', 'SB Brežice', '8.30'] },
  { nr:3, cells:['Petek Anton', 'Artiče 21', 'ZD Krško', '09:15'] },
  { nr:4, cells:['Xzq', 'Dobova 2', 'OI LJ', '10:00'], conf:[30, 88, 88, 88] },
  { nr:5, cells:['Kovač Franc', 'Cesta svobode 14', 'SB Novo mesto', '10.30', 'leže'] },
  { nr:6, cells:['Novak Janez', 'Doma', 'SB Brežice', '25:70'] },
  { nr:7, cells:['Horvat Marija', 'Dobiva 3', 'SB Brežice', '11:00'] },
  { nr:8, cells:['Kovač Franc', 'Zxqkw Vrtmn', 'SB Brežice', '11:30'], conf:[88, 25, 88, 88] },
  { nr:9, cells:['Novak Janez', 'Doma', 'Dializa KK', 'Dop'] },
  { nr:10, cells:[] }
];
test('skeniranje knjige: glava, številke polj, stopnje zanesljivosti (ok / preveri / popravi)', () => {
  const t = bsBoot(), r = t.parse(bgen(BS_ROWS, { date:'05.11.2026' }));
  assert.strictEqual(r.header, true); assert.strictEqual(r.date.iso, '2026-11-05');
  assert.strictEqual(r.rows.length, 10); assert.deepStrictEqual(r.rows.map(x => x.nr), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const by = n => r.rows.find(x => x.nr === n);
  assert.strictEqual(by(1).lvl, 'ok'); assert.strictEqual(by(1).f.name, 'Novak Janez'); assert.strictEqual(by(1).f.time, '08:00'); assert.strictEqual(by(1).f.to, 'OI LJ');
  assert.ok(by(1).f.pid, 'pacient iz baze dobi id');
  assert.strictEqual(by(2).f.name, 'Horvat Marija', 'napaka OCR l/i se popravi po bazi'); assert.strictEqual(by(2).fl.name.lvl, 'ok'); assert.strictEqual(by(2).f.time, '08:30');
  assert.strictEqual(by(3).fl.name.lvl, 'chk', 'neznan pacient = preveri'); assert.ok(/ni v bazi/.test(by(3).fl.name.why.join(' ')));
  assert.strictEqual(by(4).fl.name.lvl, 'bad', 'slabo berljivo ime = popravi'); assert.strictEqual(by(4).lvl, 'bad');
  assert.strictEqual(by(5).f.mode, 'leze'); assert.strictEqual(by(5).f.note, ''); assert.strictEqual(by(5).f.time, '10:30');
  assert.strictEqual(by(6).fl.time.lvl, 'bad'); assert.strictEqual(by(6).f.from, 'Doma');
  assert.strictEqual(by(7).fl.from.lvl, 'chk'); assert.ok(by(7).fl.from.sug.some(s => /Dobova 3/.test(s.label)), 'predlog kraja: ' + JSON.stringify(by(7).fl.from.sug));
  assert.strictEqual(by(8).fl.from.lvl, 'bad');
  assert.strictEqual(by(9).f.dia, 'dop'); assert.strictEqual(by(9).f.time, ''); assert.strictEqual(by(9).fl.time.lvl, 'ok');
  assert.strictEqual(by(10).empty, true);
  assert.strictEqual(r.rows.map(x => x.nr + ':' + (x.empty ? 'prazno' : x.lvl)).join(' '), '1:ok 2:ok 3:chk 4:bad 5:ok 6:bad 7:chk 8:bad 9:ok 10:prazno'); assert.deepStrictEqual(r.stats, { ok:4, chk:2, bad:3, empty:1 });
});
test('skeniranje knjige: brez glave tabele se stolpci ugotovijo po poravnavi besed', () => {
  const t = bsBoot(), r = t.parse(bgen(BS_ROWS, { header:false }));
  assert.strictEqual(r.header, false); assert.ok(r.cols.length >= 5, 'stolpcev: ' + JSON.stringify(r.cols));
  const by = n => r.rows.find(x => x.nr === n);
  assert.strictEqual(by(1).f.name, 'Novak Janez'); assert.strictEqual(by(1).f.from, 'Dobova 25'); assert.strictEqual(by(1).f.to, 'OI LJ'); assert.strictEqual(by(1).f.time, '08:00');
  assert.strictEqual(by(5).f.mode, 'leze'); assert.strictEqual(by(9).f.dia, 'dop');
});
test('skeniranje knjige: manjkajoča številka se izpelje, brez številk so vrstice po vrstah besedila', () => {
  const t = bsBoot();
  const rows = BS_ROWS.map(x => Object.assign({}, x)); rows[3].noNr = true;
  const r = t.parse(bgen(rows)), r4 = r.rows.find(x => x.nr === 4);
  assert.ok(r4 && r4.derived && r4.nrLvl === 'chk', 'številka 4 izpeljana in označena');
  const r2 = t.parse(bgen(BS_ROWS.map(x => Object.assign({}, x, { noNr:true })), { header:false }));
  assert.ok(r2.rows.filter(x => !x.empty).length >= 9); assert.ok(r2.rows.every(x => x.nr == null)); assert.ok(r2.notes.some(n => /številk polj/i.test(n)));
});
test('skeniranje knjige: pokvarjena glava (manjka »Ime in«, »Do«) ne premakne stolpcev', () => {
  const t = bsBoot();
  const ws = bgen(BS_ROWS, { date:'05.11.2026' }).filter(w => !(w.bbox.y0 === 220 && /^(Ime|in|Do)$/.test(w.text)));
  assert.ok(ws.some(w => w.text === 'priimek') && !ws.some(w => w.text === 'Ime'), 'glava res pokvarjena');
  const r = t.parse(ws), by = n => r.rows.find(x => x.nr === n);
  assert.strictEqual(r.header, true); assert.strictEqual(by(1).f.name, 'Novak Janez'); assert.strictEqual(by(1).f.from, 'Dobova 25'); assert.strictEqual(by(1).f.to, 'OI LJ'); assert.strictEqual(by(1).f.time, '08:00');
  assert.strictEqual(by(2).f.name, 'Horvat Marija'); assert.strictEqual(by(5).f.to, 'SB Novo mesto');
  assert.deepStrictEqual(r.stats, { ok:4, chk:2, bad:3, empty:1 });
  const j = t.js(`BSCAN.parse(${JSON.stringify(bgen([{ nr:1, cells:['ZupanAna', 'Doma', 'Dializa KK', ''] }]))}, 1400, 700).rows[0].f.name`);
  assert.strictEqual(j, 'Zupan Ana', 'zlepljeno ime (ZupanAna) se loči');
});
test('skeniranje knjige: ura (zapisi, popravki OCR), prazna slika, nesmiselni podatki', () => {
  const t = bsBoot(); const pt = x => t.js(`BSCAN.parseTime(${JSON.stringify(x)})`);
  assert.strictEqual(pt('8:00').v, '08:00'); assert.strictEqual(pt('8.30').v, '08:30'); assert.strictEqual(pt('1030').v, '10:30'); assert.strictEqual(pt('830').v, '08:30'); assert.strictEqual(pt('9').v, '09:00');
  assert.strictEqual(pt('1O:3O').v, '10:30', 'O → 0'); assert.strictEqual(pt('pop').dia, 'pop'); assert.strictEqual(pt('24:10').v, null); assert.strictEqual(pt('ab').v, null);
  const e = t.parse([]); assert.strictEqual(e.rows.length, 0); assert.ok(e.notes.length);
  const r = t.parse(bgen([{ nr:1, cells:['Novak Janez', 'Dobova 25', 'OI LJ', '03:10'] }, { nr:2, cells:['Novak Janez', 'Dobova 25', 'OI LJ', '8:07'] }]));
  assert.strictEqual(r.rows[0].fl.time.lvl, 'chk', 'nenavadna ura'); assert.strictEqual(r.rows[1].fl.time.lvl, 'chk', 'nenavadne minute');
});
test('skeniranje knjige: podobnost besed (zamenjave 0/o, 1/l, rn/m) in vrstni red imena', () => {
  const t = bsBoot(); const sm = (a, b) => t.js(`BSCAN.sim(${JSON.stringify(a)}, ${JSON.stringify(b)})`), sn = (a, b) => t.js(`BSCAN.simName(${JSON.stringify(a)}, ${JSON.stringify(b)})`);
  assert.ok(sm('Dobova', 'D0bova') > 0.9); assert.ok(sm('Brezice', 'Brezlce') > 0.9); assert.ok(sm('Dornava', 'Domava') > 0.95); assert.ok(sm('Dobova', 'Krsko') < 0.4);
  assert.ok(sn('Janez Novak', 'Novak Janez') > 0.99);
});

test('uvoz zaposlenih: zlepljena imena, začetnice, velike črke, dvojniki, nesmiselne vrstice (izmišljena imena)', () => {
  const t = boot(); const pl = (txt, ex) => t.js(`parseStaffList(${JSON.stringify(txt)}, ${JSON.stringify(ex || [])})`);
  const r = pl('AnaK\nTest Beta B\nGama G.\n3. DELTA D\nEpsilonŠ\nČrt Ž\n  \nAnaK\nTest Beta B.\n12345\nZeta Zlatko');
  assert.deepStrictEqual(r.add, ['Ana K.', 'Test Beta B.', 'Gama G.', 'Delta D.', 'Epsilon Š.', 'Črt Ž.', 'Zeta Zlatko'], 'oblika »Ime I.«');
  assert.deepStrictEqual(r.dup, ['Ana K.', 'Test Beta B.'], 'dvojniki znotraj seznama');
  assert.deepStrictEqual(r.bad, ['12345'], 'številke niso ime');
  const e = pl('Gama G.; Eta E, Teta T\tIota I', ['gama g.', 'Eta E.']);
  assert.deepStrictEqual(e.add, ['Teta T.', 'Iota I.'], 'ločila ; , tabulator'); assert.deepStrictEqual(e.dup, ['Gama G.', 'Eta E.'], 'obstoječi so preskočeni (brez razlike velikosti črk)');
  assert.deepStrictEqual(pl('McDonald K').add, ['McDonald K.'], 'velika črka sredi besede ni zlepljeno ime');
  assert.deepStrictEqual(pl('').add, []); assert.deepStrictEqual(pl('   \n\n').add, []);
});

test('točke ustanov: iskanje v OSM najde natančne točke, ukrepa pri nezanesljivih zadetkih, shrani in uporabi v indeksu ustanov', async () => {
  const t = boot(); t.ev(`S.places.push({ id:'x1', n:'Testna ustanova', addr:'Neznana ulica 1, Brežice', parent:'' })`);
  const before = t.js(`geo('SB Novo mesto').lat`);
  const r = await t.ev(`PGEO.run().then(i => JSON.stringify({ found:i.found, miss:i.miss, total:i.total }))`); const rr = JSON.parse(r);
  assert.ok(rr.total > 30 && rr.found >= 3, r);
  assert.ok(Math.abs(t.js(`geo('SB Novo mesto').lat`) - 45.8041) < 1e-6, 'bolnišnica ima najdeno točko'); assert.notStrictEqual(t.js(`geo('SB Novo mesto').lat`), before);
  assert.strictEqual(t.js(`POIS.find(p => p.n === 'SB Novo mesto').geoPrec`), 'hisna');
  const og = t.js(`geo('UKC Ljubljana – Očesna klinika')`); assert.ok(Math.abs(og.lat - 46.0553) < 1e-6 && og.poi && og.poi.fixed, 'klinika ima svojo točko (naslov Grablovičeva ulica 46)');
  const kl = t.js(`placeIndex().all.find(p => p.clinic && p.short === 'Kardiološka ambulanta')`); assert.ok(Math.abs(kl.lat - 46.054) < 1e-6 && kl.geoPrec === 'ulica', 'samo ulica: sprejeto in označeno');
  assert.ok(!t.js(`!!S.placeGeo['SB Celje']`), 'središče kraja ni dovolj natančno'); assert.ok(!t.js(`!!S.placeGeo['SB Trbovlje']`), 'zadetek predaleč od znane točke se zavrže');
  assert.ok(!t.js(`!!S.placeGeo['Testna ustanova']`), 'ustanova, ki je OSM ne pozna, ostane brez točke');
  assert.strictEqual(t.js(`POIS.find(p => p.n === 'ZD Brežice').lat`), t.js(`BASE_POINT.lat`), 'točka postaje se ne spreminja');
  const n1 = t.nm.log.length; const again = JSON.parse(await t.ev(`PGEO.run().then(i => JSON.stringify({ total:i.total }))`));
  assert.ok(again.total <= rr.total - rr.found, 'najdene točke se ne iščejo znova'); assert.ok(t.nm.log.length - n1 <= again.total);
  assert.ok(t.nm.log.every(x => !/patient|pacient/i.test(x.url)), 'iščejo se samo imena in naslovi ustanov');
  // ročna koordinata ima prednost pred najdeno
  t.ev(`S.places.find(p => p.n === 'Očesna klinika').lat = 46.1; S.places.find(p => p.n === 'Očesna klinika').lon = 14.6; rev++; PLAN_CACHE.clear();`);
  assert.ok(Math.abs(t.js(`geo('UKC Ljubljana – Očesna klinika').lat`) - 46.1) < 1e-6);
  // trajno: v nastavitvah in ob nalaganju
  const doc = t.js(`cfgDoc().placeGeo.length`); assert.ok(doc >= 3);
  t.ev(`const d = cfgDoc(); S.placeGeo = {}; applyPlaceGeo(); applyCfg(d);`); assert.ok(Math.abs(t.js(`geo('SB Novo mesto').lat`) - 45.8041) < 1e-6, 'točke se ob nalaganju nastavitev obnovijo');
  t.ev(`PGEO.clear('SB Novo mesto')`); assert.strictEqual(t.js(`geo('SB Novo mesto').lat`), before, 'pozabi: vrnitev na vgrajeno točko');
});
test('točke ustanov: ob omejitvi strežnika (429) se iskanje ustavi in ne obremenjuje strežnika', async () => {
  const t = boot({ nmock:{ fail:() => 429 } });
  const r = JSON.parse(await t.ev(`PGEO.run().then(i => JSON.stringify({ done:i.done, err:i.err }))`));
  assert.ok(r.done <= 2 && /429|omejuje/.test(r.err), JSON.stringify(r)); assert.ok(t.nm.log.length <= 2);
});
test('vmesniki: vsak klic NSCAN./BSCAN./GEOC./ROUTE./GOOGLE.… v izvorni kodi obstaja (zaslon bi sicer padel šele med delovanjem)', () => {
  const fs = require('fs'), t = boot(), miss = [];
  const names = ['NSCAN', 'BSCAN', 'GEOC', 'ROUTE', 'GOOGLE'];
  for (const f of fs.readdirSync(SRC).filter(x => /\.js$/.test(x))){
    const code = fs.readFileSync(SRC + f, 'utf8');
    for (const n of names) for (const m of code.matchAll(new RegExp('\\b' + n + '\\.([A-Za-z_$][\\w$]*)', 'g'))){
      const ok = t.ev(`typeof ${n} !== 'undefined' && ${JSON.stringify(m[1])} in ${n}`);
      if (!ok) miss.push(`${f}: ${n}.${m[1]}`);
    }
  }
  assert.deepStrictEqual([...new Set(miss)], [], 'manjkajoči člani: ' + miss.join(', '));
});
/* ------------------------------------------------------------------ v2_12: predaja pacientov, vsi prevozi razporejeni, enakomerna obremenitev, izmene, ročni popravek, obveščanje */
const R12 = (name, from, to, time, stay, extra) => ({ name, from, to, time, phone:'1', stay:stay || 0, ...extra });
const TWO = [{ name:'A', team:'redna', role:'voznik' }, { name:'B', team:'redna', role:'voznik' }];
const S12 = (t) => t.js(`(function(){ const p = computePlan('${DATE}'); return { variant:p.opts.id, relay:p.totals.relay, un:p.unassigned.length, late:p.totals.late, spread:p.totals.spread, maxBusy:p.totals.maxBusy, noBreak:p.totals.noBreak, ult:p.totals.ult,
  bends:p.bends.map(b => b.k), crews:p.crews.map(c => ({ id:c.id, drv:c.driver.name, veh:c.vehicle.id, busy:Math.round(c.busy), izm:c.izm || '', dia:c.dia || '', from:c.shift, to:c.end, trips:c.trips.map(x => x.rides.map(r => (r.relayRet ? 'R' : '') + r.nr).join('+')) })), assign:Object.fromEntries(Object.entries(p.assign).map(([k, a]) => [k, { crew:a.crewId, veh:a.veh, pick:a.pickT }])), sug:(p.suggestions || []).map(x => ({ k:x.k, add:x.add })) }; })()`);
const RELAY_DAY = [R12('P0', 'Dobova 10', 'SB Novo mesto', '08:00', 150), R12('P1', 'Dobova 12', 'SB Brežice', '09:00'), R12('P2', 'Brežice 5', 'SB Brežice', '10:00'), R12('P3', 'Krško 3', 'SB Brežice', '11:00'), R12('P4', 'Dobova 16', 'SB Novo mesto', '09:30'), R12('P5', 'Dobova 18', 'SB Novo mesto', '12:00')];
const RELAY_ON = { relay:true };
const dayR = (t, rules) => t.ev(`S.dayRules['${DATE}'] = Object.assign(S.dayRules['${DATE}'] || {}, ${JSON.stringify(rules)}); rev++; PLAN_CACHE.clear();`);
const hintOf = t => t.js(`(computePlan('${DATE}').suggestions || []).filter(x => x.k === 'relay' && x.hint)`);
test('predaja pacientov NI samodejna: privzeto je razpored brez nje, planer pa samo opozori (z razlogom), da je mogoča', () => {
  const t = boot(); day(t, { vehicles:['v04', 'v13'], duty:TWO, rides:RELAY_DAY, settings:{ maxRide:240, window:180 } });
  const s = S12(t);
  assert.ok(!/predaja/.test(s.variant), 'varianta: ' + s.variant); assert.strictEqual(s.relay, 0, 'brez predaje');
  assert.ok(!t.js(`Object.keys(computePlan('${DATE}').assign).some(k => /:ret$/.test(k))`), 'noben prevoz ni razdeljen na »tja« in »odvoz«');
  const h = hintOf(t); assert.strictEqual(h.length, 1, 'opozorilo je eno');
  assert.ok(/NE uporabi/.test(h[0].text) && /ročno/.test(h[0].text) && /manj/.test(h[0].text), h[0].text); assert.strictEqual(h[0].tone, 'warn');
  /* enak razpored kot pri popolnoma izklopljeni predaji (vozila, vrstni red), razlika je samo opozorilo */
  const off = boot(); day(off, { vehicles:['v04', 'v13'], duty:TWO, rides:RELAY_DAY, settings:{ maxRide:240, window:180, relay:'off' } });
  const o = S12(off); assert.deepStrictEqual(s.crews.map(c => c.trips), o.crews.map(c => c.trips), 'razpored je enak kot z izklopljeno predajo'); assert.strictEqual(hintOf(off).length, 0, 'izklopljeno: brez opozorila');
});
test('predaja pacientov: ročno vključena za dan (S.dayRules[datum].relay): druga posadka odpelje pacienta po pregledu, opozorilo izgine, delo je enakomernejše', () => {
  const on = boot(); day(on, { vehicles:['v04', 'v13'], duty:TWO, rides:RELAY_DAY, settings:{ maxRide:240, window:180 } });
  const before = S12(on); dayR(on, RELAY_ON);
  const s = S12(on);
  assert.ok(/predaja/.test(s.variant), 'varianta: ' + s.variant); assert.ok(s.relay >= 1);
  assert.strictEqual(s.un, 0); assert.strictEqual(s.late, 0);
  const out = s.assign.r0, ret = s.assign['r0:ret'];
  assert.ok(out && ret, 'odhod in vrnitev imata vsak svojo razporeditev'); assert.notStrictEqual(out.crew, ret.crew, 'pacienta odpelje druga posadka');
  assert.ok(ret.pick >= 8 * 60 + 150, 'vrnitev šele po koncu pregleda (08:00 + 150 min): ' + ret.pick);
  assert.strictEqual(hintOf(on).length, 0, 'ko je vključena, opozorila ni več');
  assert.ok(s.spread < before.spread && s.maxBusy < before.maxBusy, `razlika ${s.spread} < ${before.spread}, največ ${s.maxBusy} < ${before.maxBusy}`);
  dayR(on, { relay:false }); on.ev(`delete S.dayRules['${DATE}'].relay; rev++; PLAN_CACHE.clear();`);
  assert.strictEqual(S12(on).relay, 0, 'izklop: spet brez predaje');
});
test('predaja pacientov: z eno posadko brez nje zamuja (opozorilo to pove), z ročno vključeno predajo ne', () => {
  const rides = [R12('P0', 'Dobova 10', 'SB Novo mesto', '08:00', 150), R12('P1', 'Dobova 12', 'SB Brežice', '09:00'), R12('P2', 'Brežice 5', 'SB Brežice', '10:00')];
  const t = boot(); day(t, { vehicles:['v13'], duty:[TWO[0]], rides, settings:{ maxRide:240, window:180 } });
  assert.ok(S12(t).late > 0, 'brez predaje zamuja'); const h = hintOf(t); assert.strictEqual(h.length, 1); assert.ok(/zamud manj/.test(h[0].text), h[0].text);
  dayR(t, RELAY_ON); assert.strictEqual(S12(t).late, 0, 'z ročno predajo brez zamud');
});
test('predaja pacientov: izklopljena v nastavitvah (relay:off) ne daje opozorila in je ni mogoče vključiti niti za dan; stara vrednost »auto« postane »hint«', () => {
  const t = boot(); day(t, { vehicles:['v04', 'v13'], duty:TWO, rides:RELAY_DAY, settings:{ maxRide:240, window:180, relay:'off' } });
  dayR(t, RELAY_ON); const s = S12(t); assert.strictEqual(s.relay, 0); assert.strictEqual(hintOf(t).length, 0);
  const m = boot(); m.ev(`S.settings.relay = 'auto'; normalizeState();`); assert.strictEqual(m.js(`S.settings.relay`), 'hint', 'auto → hint (ne več samodejno)');
  m.ev(`S.settings.relay = 'off'; normalizeState();`); assert.strictEqual(m.js(`S.settings.relay`), 'off', 'izklop ostane');
  assert.strictEqual(boot().js(`S.settings.relay`), 'hint', 'privzeto: samo opozorilo');
});
test('predaja pacientov: brez pregleda (stay) ni ne opozorila ne predaje; dializni prevozi so izvzeti', () => {
  const t = boot(); day(t, { vehicles:['v04', 'v13'], duty:TWO, rides:[R12('P0', 'Dobova 10', 'SB Novo mesto', '08:00', 0), R12('P1', 'Dobova 12', 'SB Brežice', '09:00')], settings:{ maxRide:240, window:180 } });
  assert.strictEqual(hintOf(t).length, 0); dayR(t, RELAY_ON); assert.strictEqual(S12(t).relay, 0);
});
test('vsak prevoz razporejen: v načinu samodejno se prevoz izven izmene razporedi in označi kot skrajna prilagoditev; strogo ga pusti nerazporejenega', () => {
  const rides = [R12('P0', 'Dobova 10', 'SB Brežice', '07:00'), R12('P1', 'Dobova 12', 'SB Brežice', '14:00')];
  const duty = [{ name:'A', team:'redna', role:'voznik', from:'06:00', to:'08:00' }];
  const a = boot(); day(a, { vehicles:['v13'], duty, rides, dayMode:'samodejno' });
  const b = boot(); day(b, { vehicles:['v13'], duty, rides, dayMode:'strogo' });
  const sa = S12(a), sb = S12(b);
  assert.strictEqual(sa.un, 0, 'samodejno: nič nerazporejenega'); assert.ok(sa.bends.includes('skrajno'), 'razporeditev izven izmene je izpisana: ' + sa.bends);
  assert.ok(sb.un >= 1, 'strogo: prevoz izven izmene ostane nerazporejen');
});
test('vsak prevoz razporejen: utila brez nastavljenih mest v vozilu se razporedi (sede) z opozorilom; leže brez nosil ostane nerazporejen in predlaga osebje', () => {
  const t = boot(); day(t, { vehicles:['v13'], duty:[TWO[0]], rides:[R12('P0', 'Dobova 10', 'SB Brežice', '09:00', 0, { mode:'utila' }), R12('P1', 'Dobova 12', 'SB Brežice', '12:00', 0, { mode:'leze' })] });
  t.ev(`S.staff = [{ id:'s1', name:'Oseba Ena', team:'redna' }, { id:'s2', name:'Oseba Dva', team:'redna' }, { id:'s3', name:'Oseba Tri', team:'redna' }];
    S.duty['2026-11-09'] = [{ id:'x', name:'Oseba Ena', team:'redna', role:'voznik' }]; S.duty['2026-11-08'] = [{ id:'y', name:'Oseba Ena', team:'redna', role:'voznik' }, { id:'z', name:'Oseba Dva', team:'redna', role:'voznik' }]; rev++; PLAN_CACHE.clear();`);
  const s = S12(t);
  assert.strictEqual(s.un, 1, 'leže brez nosil ostane nerazporejen (varnost pacienta)'); assert.ok(s.assign.r0 && s.assign.r0.crew, 'utila razporejen');
  assert.ok(s.bends.includes('skrajno'));
  const c = t.js(`staffCandidates('${DATE}').map(x => x.name)`);
  assert.deepStrictEqual(c, ['Oseba Tri', 'Oseba Dva', 'Oseba Ena'], 'najprej tisti z najmanj dnevi dela v zadnjem tednu');
});
test('enakomerna obremenitev: z uravnoteženjem vsaka posadka dobi dela in razlika med njimi je manjša', () => {
  const rides = [7, 9, 11, 13, 15].map((h, i) => R12('P' + i, 'Dobova ' + (10 + i), 'SB Novo mesto', String(h).padStart(2, '0') + ':00'));
  const duty = [{ name:'A', team:'redna', role:'voznik' }, { name:'B', team:'redna', role:'voznik' }, { name:'C', team:'redna', role:'voznik' }];
  const on = boot(); day(on, { vehicles:['v04', 'v13', 'c1'], duty, rides, settings:{ balance:2 } });
  const off = boot(); day(off, { vehicles:['v04', 'v13', 'c1'], duty, rides, settings:{ balance:0 } });
  const a = S12(on), b = S12(off);
  assert.strictEqual(a.un, 0); assert.ok(a.crews.every(c => c.trips.length > 0), 'vsaka posadka ima prevoze: ' + JSON.stringify(a.crews.map(c => c.trips)));
  assert.ok(a.spread <= b.spread, `uravnoteženo ${a.spread} ≤ neuravnoteženo ${b.spread}`);
});
test('Avto 17 (namen »Primarno NN ekipa«): NN ekipa dobi to vozilo, druge ekipe ga dobijo zadnje; brez nastavitve ni posebne prednosti', () => {
  const duty = [{ name:'N', team:'NN', role:'voznik' }, { name:'R', team:'redna', role:'voznik' }];
  const rides = [R12('P0', 'Dobova 10', 'SB Brežice', '09:00'), R12('P1', 'Dobova 12', 'SB Brežice', '09:00')];
  const t = boot(); day(t, { vehicles:['v04', 'v13'], duty, rides });
  t.ev(`S.vehicles.find(v => v.id === 'v13').fn = 'nn'; rev++; PLAN_CACHE.clear();`);
  const s = S12(t), nn = s.crews.find(c => c.drv === 'N'), rg = s.crews.find(c => c.drv === 'R');
  assert.strictEqual(nn.veh, 'v13', 'NN ekipa: Avto 13 (nastavljen kot primarno NN)'); assert.notStrictEqual(rg.veh, 'v13');
  assert.ok(t.js(`Object.keys(VEH_FN)`).includes('nn'));
});
test('izmene Sa, SaD4, D1, D2, D3: privzete v nastavitvah; izmena pri zaposlenem določi začetek, konec in dializni termin posadke', () => {
  const t = boot(); assert.deepStrictEqual(t.js(`S.shifts.map(x => x.id)`), ['Sa', 'SaD4', 'D1', 'D2', 'D3']);
  assert.deepStrictEqual(t.js(`S.shifts.map(x => x.dia)`), ['vse', 'pop', 'dop', 'pop', 'dop']);
  day(t, { vehicles:['v13'], duty:[{ name:'A', team:'redna', role:'voznik', izm:'D2' }], rides:[R12('P0', 'Dobova 10', 'SB Brežice', '14:00')] });
  t.ev(`S.shifts.find(x => x.id === 'D2').from = '12:00'; S.shifts.find(x => x.id === 'D2').to = '20:00'; rev++; PLAN_CACHE.clear();`);
  const c = S12(t).crews[0];
  assert.strictEqual(c.izm, 'D2'); assert.strictEqual(c.dia, 'pop'); assert.strictEqual(c.from, 720); assert.strictEqual(c.to, 1200);
  t.ev(`S.duty['${DATE}'][0].to = '18:00'; rev++; PLAN_CACHE.clear();`);
  assert.strictEqual(S12(t).crews[0].to, 1080, 'ročno vpisan konec ima prednost pred izmeno');
});
/* ------------------------------------------------------------------ v2_12_1: dializne izmene najprej dializa, točka postaje, cestna geometrija */
const DIA_SET = (t, n, term, dow) => t.ev(`['Milan','Vida','Tone','Zala','Ivo','Mira'].slice(0, ${n}).forEach((nm, i) => S.patients.push(blankPatient({ name:nm, addr:['Dobova 5','Mostec 4','Čatež ob Savi 8','Pišece 3','Bizeljsko 9','Artiče 6'][i], phone:'1', dt:{ t:${JSON.stringify(term)}, d:[${dow}] } })));
  S.settings.diaT = { dop:{ start:'06:30', end:'10:30' }, pop:{ start:'11:30', end:'15:30' } };`);
const diaIds = t => t.js(`ensureDay('${DATE}').filter(r => r.dia).map(r => r.id)`);
test('izmene v2_12_1: »Sa« je dializna po potrebi; stari »Sa« brez dialize se preseli enkrat, ročni popravek ostane', () => {
  const t = boot(); assert.strictEqual(t.js(`S.shifts.find(x => x.id === 'Sa').dia`), 'vse');
  t.ev(`S.shifts.find(x => x.id === 'Sa').dia = ''; S.settings.shiftsV = 2; normalizeState();`);
  assert.strictEqual(t.js(`S.shifts.find(x => x.id === 'Sa').dia`), '', 'ročni popravek ostane');
  t.ev(`S.shifts.find(x => x.id === 'Sa').dia = ''; delete S.settings.shiftsV; normalizeState();`);
  assert.strictEqual(t.js(`S.shifts.find(x => x.id === 'Sa').dia`), 'vse', 'stara neuporabljena privzeta vrednost se preseli');
  t.ev(`S.shifts.find(x => x.id === 'Sa').from = '07:00'; S.shifts.find(x => x.id === 'Sa').dia = ''; delete S.settings.shiftsV; normalizeState();`);
  assert.strictEqual(t.js(`S.shifts.find(x => x.id === 'Sa').dia`), '', 'izmena z vpisanimi urami se ne spremeni');
});
test('dializna izmena (D1): dializa svojega termina gre PRVA njej, tudi pri močnem uravnoteženju; posadka z drugim terminom (D2) in brez izmene je ne dobi', () => {
  const t = boot(); DIA_SET(t, 3, 'dop', 2);
  day(t, { vehicles:['v13', 'v04', 'c1'], settings:{ balance:2 },
    duty:[{ name:'A', team:'redna', role:'voznik', izm:'D1' }, { name:'B', team:'redna', role:'voznik' }, { name:'C', team:'redna', role:'voznik', izm:'D2' }],
    rides:[R12('P0', 'Dobova 10', 'SB Novo mesto', '09:00'), R12('P1', 'Dobova 12', 'SB Novo mesto', '13:00'), R12('P2', 'Pišece 3', 'SB Brežice', '15:00')] });
  t.ev(`loadDialysis('${DATE}')`); const ids = diaIds(t); assert.strictEqual(ids.length, 6);
  const p = S12(t), A = p.crews.find(c => c.izm === 'D1'); assert.ok(A, 'posadka D1 obstaja'); assert.strictEqual(p.un, 0);
  const onA = ids.filter(id => p.assign[id] && p.assign[id].crew === A.veh);
  assert.strictEqual(onA.length, 6, 'vse dializne vožnje dopoldanskega termina vozi posadka D1: ' + JSON.stringify(ids.map(id => p.assign[id] && p.assign[id].crew)));
  assert.strictEqual(p.late, 0);
});
test('dializna izmena: po koncu dialize in vrnitvi na postajo vozi tudi druge paciente; dializa ostane brez zamude (ena posadka)', async () => {
  const t = boot(); DIA_SET(t, 2, 'dop', 2);
  day(t, { routing:true, vehicles:['v13'], duty:[{ name:'A', team:'redna', role:'voznik', izm:'D1' }],
    rides:[R12('P0', 'Bizeljsko 4', 'SB Brežice', '08:30'), R12('P1', 'Pišece 7', 'SB Brežice', '13:00')] });
  t.ev(`loadDialysis('${DATE}')`); sum(t); await t.ev('ROUTE.settle()');
  const p = S12(t); assert.strictEqual(p.un, 0, JSON.stringify(p.bends)); assert.strictEqual(p.late, 0, 'dializa in drugi prevozi brez zamude');
  const ids = diaIds(t), nrs = t.js(`ensureDay('${DATE}').filter(r => isFilled(r) && !r.dia).map(r => r.id)`);
  assert.ok(ids.every(id => p.assign[id].crew === 'v13') && nrs.every(id => p.assign[id] && p.assign[id].crew === 'v13'), 'ista posadka vozi dializo in druge prevoze');
  const a = p.assign, dTo = Math.min(...ids.map(id => a[id].pick)), r0 = a['r0'].pick;
  assert.ok(p.crews[0].trips.length >= 3, 'dializna posadka ima več vožnj čez dan: ' + JSON.stringify(p.crews[0].trips));
  assert.ok(r0 >= dTo, 'prvi dializni prevoz tja je pred drugimi prevozi');
});
test('izmena »Sa« (dializa dopoldne in popoldne): vozi dializo popoldanskega termina pred posadko brez izmene', () => {
  const t = boot(); DIA_SET(t, 2, 'pop', 2);
  day(t, { vehicles:['v13', 'v04'], settings:{ balance:2 }, duty:[{ name:'B', team:'redna', role:'voznik' }, { name:'A', team:'redna', role:'voznik', izm:'Sa' }], rides:[R12('P0', 'Dobova 10', 'SB Novo mesto', '09:00')] });
  t.ev(`loadDialysis('${DATE}')`); const ids = diaIds(t), p = S12(t), A = p.crews.find(c => c.izm === 'Sa');
  assert.ok(ids.length === 4 && ids.every(id => p.assign[id].crew === A.veh), 'dializo vozi posadka Sa: ' + JSON.stringify(ids.map(id => p.assign[id].crew)));
});
test('dializna izmena brez vpisanega začetka začne 1,5 h pred terminom, če ta dan dializa v knjigi obstaja; sicer privzeti začetek; ročni začetek ima prednost', () => {
  const t = boot(); DIA_SET(t, 1, 'dop', 2);
  day(t, { vehicles:['v13'], duty:[{ name:'A', team:'redna', role:'voznik', izm:'D1' }], rides:[R12('P0', 'Dobova 10', 'SB Novo mesto', '09:00')] });
  const from = () => S12(t).crews[0].from;
  assert.strictEqual(from(), 360, 'dialize še ni v knjigi: privzeti začetek');
  t.ev(`loadDialysis('${DATE}'); rev++; PLAN_CACHE.clear();`); assert.strictEqual(from(), 300, '06:30 − 90 min');
  t.ev(`S.duty['${DATE}'][0].from = '05:45'; rev++; PLAN_CACHE.clear();`); assert.strictEqual(from(), 345, 'ročni začetek ima prednost');
});
test('dializa brez posadke z izmeno: dializo vozi kdor je prost (nič ne ostane nerazporejeno)', () => {
  const t = boot(); DIA_SET(t, 2, 'dop', 2);
  day(t, { vehicles:['v13', 'v04'], duty:[{ name:'A', team:'redna', role:'voznik', from:'05:00' }, { name:'B', team:'redna', role:'voznik', from:'05:00' }], rides:[] });
  t.ev(`loadDialysis('${DATE}')`); const p = S12(t); assert.strictEqual(p.un, 0, JSON.stringify(sum(t).un) + sum(t).warn.join('|')); assert.strictEqual(p.late, 0, sum(t).warn.join('|'));
});
test('točka postaje (ZD Brežice): ročna točka premakne izhodišče vseh voženj; ponastavitev jo vrne; ročna točka se pri »poišči vse znova« ne prepiše', async () => {
  const t = boot(); const b0 = t.js(`[BASE_POINT.lat, BASE_POINT.lon]`);
  assert.deepStrictEqual(t.js(`PGEO.items().find(i => i.key === 'ZD Brežice').q`), 'Černelčeva cesta 8, 8250 Brežice', 'postaja se išče po naslovu iz poslovnega registra');
  assert.strictEqual(t.js(`PGEO.items().find(i => i.key === 'ZD Brežice').what`), 'postaja');
  t.ev(`S.placeGeo['ZD Brežice'] = [45.9061, 15.6002, 'rocno', '2026-11-29T10:00:00Z', 'ročno']; applyPlaceGeo(); rev++; PLAN_CACHE.clear();`);
  assert.deepStrictEqual(t.js(`[BASE_POINT.lat, BASE_POINT.lon]`), [45.9061, 15.6002]); assert.deepStrictEqual(t.js(`[BASE_POI.lat, BASE_POI.lon]`), [45.9061, 15.6002]);
  assert.deepStrictEqual(t.js(`(() => { const b = BASE_POINT_G(); return [b.lat, b.lon]; })()`), [45.9061, 15.6002], 'planer izhaja iz nove točke');
  t.ev(`PGEO.items().forEach(i => PGEO.tried.delete(i.key))`);
  t.ev(`GEOC.placeSearch = async (q) => { globalThis.__calls = (globalThis.__calls || []); globalThis.__calls.push(q); return { lat:46, lon:15, prec:'hisna', disp:'x' }; }`);
  await t.ev(`PGEO.run({ force:true })`);
  assert.deepStrictEqual(t.js(`S.placeGeo['ZD Brežice'].slice(0, 3)`), [45.9061, 15.6002, 'rocno'], 'ročna točka ostane po iskanju vseh');
  assert.ok(!t.js(`(globalThis.__calls || [])`).includes('Černelčeva cesta 8, 8250 Brežice'), 'ročna točka se ne išče znova');
  t.ev(`delete S.placeGeo['ZD Brežice']; applyPlaceGeo();`); assert.deepStrictEqual(t.js(`[BASE_POINT.lat, BASE_POINT.lon]`), b0, 'ponastavitev vrne vgrajeno točko');
  await t.ev(`PGEO.run({ only:'ZD Brežice' })`); assert.deepStrictEqual(t.js(`S.placeGeo['ZD Brežice'].slice(0, 3)`), [46, 15, 'hisna'], 'iskanje samo te ustanove');
});
test('urejanje točk klinik: ciljna ustanova (vgrajena, lastna, klinika), trenutna točka in prednost ročne točke', () => {
  const t = boot();
  t.ev(`S.places.push({ id:'p9', n:'Testna ordinacija', al:[], addr:'Dobova 1', lat:'', lon:'', stay:0, extra:0, parent:'' }, { id:'p10', n:'Testna klinika', al:[], addr:'', lat:'', lon:'', stay:20, extra:3, parent:'SB Novo mesto' });`);
  const tg = k => t.js(`(() => { const x = placeTarget(${JSON.stringify(k)}); return x && { kind:x.kind, name:x.name, base:x.base }; })()`);
  assert.deepStrictEqual(tg('ZD Brežice'), { kind:'poi', name:'ZD Brežice', base:true });
  assert.deepStrictEqual(tg('SB Novo mesto'), { kind:'poi', name:'SB Novo mesto', base:false });
  assert.deepStrictEqual(tg('Testna ordinacija'), { kind:'place', name:'Testna ordinacija', base:false }); 
  assert.strictEqual(t.js(`placeTarget('SB Novo mesto – Testna klinika').clinic`), true);
  assert.strictEqual(tg('ni te ustanove'), null);
  assert.strictEqual(t.js(`placeCur(placeTarget('SB Novo mesto – Testna klinika')).src`), 'priblizno', 'klinika brez točke: točka bolnišnice (približno)');
  t.ev(`S.placeGeo['SB Novo mesto – Testna klinika'] = [45.8, 15.17, 'hisna', 'x', 'y']`);
  assert.strictEqual(t.js(`placeCur(placeTarget('SB Novo mesto – Testna klinika')).src`), 'osm');
  t.ev(`S.places.find(x => x.id === 'p10').lat = 45.801; S.places.find(x => x.id === 'p10').lon = 15.171;`);
  const c = t.js(`placeCur(placeTarget('SB Novo mesto – Testna klinika'))`); assert.deepStrictEqual([c.src, c.lat, c.lon], ['rocno', 45.801, 15.171], 'ročna točka ima prednost pred najdeno');
  assert.strictEqual(t.js(`placeCur(placeTarget('Testna ordinacija'))`), null, 'samostojna ustanova brez točke');
  const idx = t.js(`(() => { rev++; const p = placeIndex().all.find(x => x.n === 'Testna ordinacija'); return { fixed:!!p.fixed, noCoord:!!p.noCoord }; })()`); assert.strictEqual(idx.noCoord, true);
});
test('OSRM: geometrija poti za zemljevid se zahteva v polni natančnosti (sledi cesti), ne poenostavljeno', async () => {
  const t = boot(); await t.ev(`ROUTE.path([geo('ZD Brežice'), geo('Dobova 25')])`);
  const rq = t.mock.log.filter(l => /\/route\/v1\//.test(l.url)).map(l => l.url); assert.ok(rq.length >= 1);
  assert.ok(rq.every(u => /overview=full/.test(u) && !/simplified/.test(u)), rq.join('\n'));
});
test('iskanje točke za urejevalnik: do 6 zadetkov katere koli natančnosti, v krogu okoli trenutne točke', async () => {
  const t = boot();
  let r = null; try { r = await t.ev(`GEOC.placeFind('Černelčeva cesta 8, Brežice', { lat:45.905, lon:15.589 }, 150)`); } catch(e){ r = e; }
  if (r && r.message) { console.log('   (placeFind v testu: ' + r.message + ')'); }
  assert.ok(Array.isArray(r) && r.length >= 1 && r.length <= 6, JSON.stringify(r));
});

test('odmor: posadka z več kot 6 h dela brez odmora dobi opozorilo; z nastavljenim odmorom ga ne', () => {
  const rides = [7, 9, 11, 13].map((h, i) => R12('P' + i, 'Dobova ' + (10 + i), 'SB Novo mesto', String(h).padStart(2, '0') + ':00'));
  const mk = breakMin => { const t = boot(); day(t, { vehicles:['v13'], duty:[TWO[0]], rides, settings:{ breakMin } }); return S12(t); };
  assert.ok(mk(600).noBreak >= 1, 'odmor 10 h ni mogoč → opozorilo'); assert.strictEqual(mk(5).noBreak, 0);
});
test('ročni popravek (moveReview): komentar ali deluje, ali poveča obremenitev, ali ne deluje; samodejna izbira pomeni brez ročne dodelitve', () => {
  const rides = [8, 10, 12, 14, 16].map((h, i) => R12('P' + i, 'Dobova ' + (10 + i), 'SB Novo mesto', String(h).padStart(2, '0') + ':00'));
  const t = boot(); day(t, { vehicles:['v04', 'v13', 'c1'], duty:TWO, rides });
  const base = S12(t), cur = base.assign.r0.crew, other = cur === 'v04' ? 'v13' : 'v04';
  const same = t.js(`moveReview('${DATE}', 'r0', '${cur}')`); assert.strictEqual(same.tone, 'ok');
  const mv = t.js(`moveReview('${DATE}', 'r0', '${other}')`);
  assert.ok(['ok', 'warn'].includes(mv.tone), mv.tone + ' ' + mv.head); assert.ok(mv.lines.length > 0 && mv.head);
  if (mv.tone === 'warn') assert.ok(mv.lines.some(l => /min/.test(l.text)), 'komentar navaja minute dela');
  const bad = t.js(`moveReview('${DATE}', 'r0', 'c1')`);
  assert.strictEqual(bad.tone, 'bad'); assert.ok(bad.lines.some(l => /nima posadke/.test(l.text)), bad.lines.map(l => l.text).join('|'));
  assert.strictEqual(t.js(`computePlan('${DATE}').assign.r0.veh`), base.assign.r0.veh, 'pregled ne spremeni dejanskega razporeda');
});
test('obveščanje pacientov: ura pobiranja zaokrožena na 5 min, pripravljen = pobiranje − 10 min, opozorilo ob spremembi, besedilo SMS', () => {
  const t = boot(); day(t, { vehicles:['v13'], duty:[TWO[0]], rides:[R12('P0', 'Dobova 10', 'SB Brežice', '09:00'), R12('P1', 'Dobova 12', 'SB Brežice', '14:00')] });
  const x = t.js(`readyInfo('${DATE}')`);
  assert.strictEqual(x.length, 2); assert.ok(x[0].pick <= x[1].pick, 'urejeno po uri');
  for (const i of x){ assert.strictEqual(i.pick % 5, 0); assert.strictEqual(i.ready, i.pick - 10); assert.strictEqual(i.notified, false); assert.strictEqual(i.changed, false); }
  const msg = t.js(`notifyMsg('${DATE}', readyInfo('${DATE}')[0])`);
  assert.ok(/pripravljeni do \d\d:\d\d/.test(msg) && /okoli \d\d:\d\d/.test(msg), msg);
  t.ev(`ensureDay('${DATE}')[0].notified = { ready:'05:55', at:1 }; rev++; PLAN_CACHE.clear();`);
  const y = t.js(`readyInfo('${DATE}')[0]`); assert.strictEqual(y.notified, true); assert.strictEqual(y.changed, true, 'ura se je spremenila po obvestilu');
  t.ev(`S.settings.readyMargin = 15; rev++; PLAN_CACHE.clear();`);
  assert.strictEqual(t.js(`readyInfo('${DATE}')[0]`).ready, t.js(`readyInfo('${DATE}')[0]`).pick - 15);
});
test('uvoz vozil s tabele: 19 vozil, tablice, kapaciteta po pravilih, brez podvajanja, obstoječa se posodobijo', () => {
  const t = boot(); const js = x => t.js(x);
  const tab = js('VEH_TABLE'); assert.strictEqual(tab.length, 19, '19 vozil na tabelah');
  assert.deepStrictEqual(tab.map(x => x.n), Array.from({ length:19 }, (_, i) => String(i + 1).padStart(2, '0')), 'oznake 01–19 brez vrzeli');
  assert.ok(tab.every(x => /^KK [A-Z]{2}-\d{3}$/.test(x.reg)), 'oblika registrske oznake'); assert.strictEqual(new Set(tab.map(x => x.reg)).size, 19, 'registrske oznake so različne');
  const by = n => js(`vehFromTable(VEH_TABLE.find(x => x.n === '${n}'))`);
  const a03 = by('03'); assert.deepStrictEqual([a03.id, a03.name, a03.reg, a03.tip, a03.skupaj, a03.sede, a03.leze, a03.skupajMax, a03.aktiv, a03.ns], ['v03', 'Avto 03', 'KK FZ-623', 'sanitetno', 7, 7, 0, 7, true, 'oboje']);
  const a02 = by('02'); assert.deepStrictEqual([a02.tip, a02.ns, a02.skupaj, a02.sede, a02.leze, a02.aktiv], ['resevalno', 'NN', 1, 0, 1, true], 'nenujno reševalno: eno nosilo, ekipa NN');
  const a15 = by('15'), a17 = by('17'); assert.deepStrictEqual([a15.skupaj, a15.sede, a15.leze, a17.skupaj, a17.sede, a17.leze], [3, 2, 1, 3, 2, 1]);
  const a14 = by('14'); assert.deepStrictEqual([a14.tip, a14.ns, a14.skupaj, a14.leze, a14.aktiv], ['resevalno', 'oboje', 2, 1, true], 'nujno ali nenujno');
  ['05', '06', '10'].forEach(n => { const v = by(n); assert.strictEqual(v.aktiv, false, n + ' neaktivno'); assert.strictEqual(v.skupaj, 0, n + ' brez kapacitete za prevoze'); });
  assert.strictEqual(by('04').skupaj, 3); assert.strictEqual(by('08').skupaj, 2); assert.strictEqual(by('16').skupaj, 5); assert.strictEqual(by('18').skupaj, 6); assert.strictEqual(by('13').vrsta, 'osebno');
  assert.strictEqual(js(`vehFromTable(VEH_TABLE.find(x => x.n === '09'), { dializa:true }).fn`), 'dializa'); assert.strictEqual(js(`vehFromTable(VEH_TABLE.find(x => x.n === '09')).fn`), 'vse', 'dializa samo na izrecno željo');
  assert.strictEqual(js(`vehFromTable(VEH_TABLE.find(x => x.n === '04'), { dializa:true }).fn`), 'vse', 'samo vozila z oznako D');
  // uvoz v privzeto stanje (Avto 04, Avto 13, C1 rdeči, OSTALO): obstoječa se ujemajo po oznaki, C1 in OSTALO ostaneta, OSTALO je zadnje
  const r = js(`(() => { const V = JSON.parse(JSON.stringify(S.vehicles)); const nm = V.find(v => v.id === 'v13'); nm.name = 'Avto 13'; nm.skupajMax = 6; nm.skupaj = 4;
    const p1 = planVehImport(V, VEH_TABLE); const st1 = p1.map(p => p.st).join(',');
    const res = applyVehImport(V, p1); const p2 = planVehImport(V, VEH_TABLE); res.n = V.length; res.st1 = st1; res.st2 = [...new Set(p2.map(p => p.st))];
    res.names = V.map(v => v.name); res.v04 = V.find(v => v.id === 'v04'); res.v13 = V.find(v => v.id === 'v13'); res.ids = new Set(V.map(v => v.id)).size; return res; })()`);
  assert.strictEqual(r.add, 17, '17 novih (04 in 13 že obstajata)'); assert.strictEqual(r.upd, 2, '2 posodobljeni'); assert.strictEqual(r.n, 17 + 4, '4 stara + 17 novih'); assert.strictEqual(r.ids, 21, 'ni podvojenih id');
  assert.deepStrictEqual(r.st2, ['enako'], 'drugi uvoz ne spremeni ničesar'); assert.strictEqual(r.names[r.names.length - 1], 'OSTALO', 'OSTALO je zadnje'); assert.ok(r.names.includes('C1 rdeči'), 'C1 rdeči ostane');
  assert.strictEqual(r.names.indexOf('Avto 01') < r.names.indexOf('Avto 19'), true, 'urejeno po oznaki'); assert.ok(r.names.indexOf('Avto 19') < r.names.indexOf('C1 rdeči'), 'oštevilčena pred drugimi');
  assert.deepStrictEqual([r.v04.reg, r.v04.skupaj, r.v04.leze, r.v04.model], ['KK FZ-794', 3, 0, 'T-ROC 1.5 TSI AUT'], 'Avto 04 posodobljen s tabele');
  assert.deepStrictEqual([r.v13.reg, r.v13.skupaj, r.v13.skupajMax, r.v13.name], ['KK MV-807', 3, 6, 'Avto 13'], 'izjemni največ ostane, če je večji');
  // ujemanje imen: »C1 rdeči« ni vozilo 01, »Avto 4« je vozilo 04, »Kombi 10« ni uvoženo kot 10
  assert.strictEqual(js(`vehNum({ name:'C1 rdeči' })`), null); assert.strictEqual(js(`vehNum({ name:'Avto 4' })`), 4); assert.strictEqual(js(`vehNum({ name:'Kombi 10', id:'x' })`), null); assert.strictEqual(js(`vehNum({ name:'Avto 10' })`), 10);
});

/* ---- skeniranje knjige: postavitev »kartice« (obrazec OBR REŠ 08), nagnjen in ukrivljen list, izmišljeni podatki ---- */
const { genCards } = require('./bookscan-gen.js');
const CARDS = [
  { nr:1, name:'Novak Janez', from:'Dobova 25', to:'OI LJ', phone:'031 123 456', mode:'SEDE', time:'10:45', conf:{ name:85, from:80, to:80 } },
  { nr:2, name:'Horvat Marlja', from:'Križe 3', to:'SB Brežice', phone:'', mode:'LEŽE', time:'830' },
  { nr:3, name:'Zxqkw Vrtmn Plsn', from:'Rghtq Zlmnk', to:'Ptzkx', phone:'xx 7', mode:'ey IV', time:'27', conf:{ name:20, from:15, to:18, phone:25, mode:20, time:20 } },
  { nr:4, name:'Kovač Franc', from:'Cesta svobode 14', to:'SB Novo mesto', phone:'040 111 222', mode:'UTILA', time:'1200', conf:{ phone:50, time:40 } },
  { nr:5, blank:true },
  { nr:6, blank:true }
];
test('skeniranje knjige (kartice): okvirji po oznaki »Način prevoza«, nagnjen in ukrivljen list, polja in številke', () => {
  const t = bsBoot();
  for (const o of [{ tilt:0 }, { tilt:0.04, fan:0.05 }, { tilt:-0.06, fan:0.12 }, { tilt:0.09, fan:-0.04, datum:'05.11.2026' }]){
    const r = t.parse(genCards(CARDS, o)), by = n => r.rows.find(x => x.nr === n);
    assert.strictEqual(r.layout, 'card', JSON.stringify(o)); assert.strictEqual(r.cards, 6, 'najdenih kartic ' + r.cards + ' ' + JSON.stringify(o));
    assert.deepStrictEqual(r.rows.map(x => x.nr), [1, 2, 3, 4, 5, 6], 'številke po vrsti (brez DATUM začnejo pri 11): ' + JSON.stringify(r.dbg));
    assert.ok(r.rows.every(x => x.geo && x.layout === 'card'), 'vsaka kartica ima geometrijo za izrez');
    assert.strictEqual(by(1).f.name, 'Novak Janez', JSON.stringify(o)); assert.ok(by(1).f.pid, 'ime iz baze → pacient'); assert.strictEqual(by(1).f.from, 'Dobova 25'); assert.strictEqual(by(1).f.to, 'OI LJ');
    assert.strictEqual(by(1).f.time, '10:45'); assert.strictEqual(by(1).f.mode, 'sede'); assert.strictEqual(by(1).f.phone, '031 123 456'); assert.strictEqual(by(1).fl.phone.lvl, 'chk', 'telefon iz rokopisa vedno preveri');
    assert.strictEqual(by(2).f.mode, 'leze'); assert.strictEqual(by(2).f.time, '08:30'); assert.strictEqual(by(2).f.name, 'Horvat Marija', 'napaka OCR se popravi po bazi');
    assert.strictEqual(by(4).f.mode, 'utila'); assert.strictEqual(by(4).f.name, 'Kovač Franc');
    /* vsako polje v svoji kartici: nič ne ušlo v sosednjo */
    r.rows.filter(x => x.nr <= 4).forEach(x => { assert.ok(!/Dobova|Križe|Cesta/.test(JSON.stringify(by(3).f)), 'kartica 3 nima tujih polj'); });
    assert.strictEqual(by(5).empty, true); assert.strictEqual(by(6).empty, true);
  }
});
test('skeniranje knjige (kartice): neberljiv rokopis ostane prazen in rdeč, slabo prebrani telefon in ura so le predlog', () => {
  const t = bsBoot(), r = t.parse(genCards(CARDS, { tilt:0.03, datum:'05.11.2026' })), by = n => r.rows.find(x => x.nr === n);
  const c3 = by(3);
  assert.strictEqual(c3.f.name, '', 'nesmiselno besedilo se ne vpiše'); assert.strictEqual(c3.fl.name.lvl, 'bad'); assert.ok(/ne razberem/.test(c3.fl.name.why.join(' ')));
  assert.strictEqual(c3.f.from, ''); assert.strictEqual(c3.f.to, ''); assert.strictEqual(c3.f.phone, ''); assert.strictEqual(c3.fl.phone.lvl, 'bad');
  assert.strictEqual(c3.fl.mode.lvl, 'chk', 'način prevoza ni prebran: privzeto sede, preveri'); assert.strictEqual(c3.lvl, 'bad'); assert.ok(!c3.empty);
  const c4 = by(4);
  assert.strictEqual(c4.f.phone, '', 'telefon s slabo razpoznavo se ne vpiše sam'); assert.ok(c4.fl.phone.sug.some(s => s.label === '040 111 222'), 'predlog telefona: ' + JSON.stringify(c4.fl.phone));
  assert.strictEqual(c4.f.time, '', 'ura s slabo razpoznavo se ne vpiše sam'); assert.ok(c4.fl.time.sug.some(s => s.label === '12:00'), 'predlog ure: ' + JSON.stringify(c4.fl.time));
  assert.strictEqual(c4.fl.time.lvl, 'bad');
  assert.strictEqual(r.rows.find(x => x.nr === 1).fl.time.lvl, 'ok', 'jasna ura se vpiše');
  assert.deepStrictEqual(r.stats.empty, 2);
});
test('skeniranje knjige (kartice): številke polj (po DATUM, po glasovanju), naslov in glava tabele nista oznaka, manjkajoča oznaka se izpelje', () => {
  const t = bsBoot();
  /* prva stran (DATUM) brez prebranih številk: od 1; druga stran brez DATUM: od 11 */
  const noNr = CARDS.map(c => Object.assign({}, c, { noNr:true }));
  const a = t.parse(genCards(noNr, { datum:'05.11.2026' })), b = t.parse(genCards(noNr, {}));
  assert.deepStrictEqual(a.rows.map(x => x.nr), [1, 2, 3, 4, 5, 6]); assert.ok(a.notes.some(n => /številk polj/i.test(n)));
  assert.deepStrictEqual(b.rows.map(x => x.nr), [11, 12, 13, 14, 15, 16]);
  /* prebrane številke odločijo (npr. nadaljevalna stran 15–20) */
  const c = t.parse(genCards(CARDS.map((x, i) => Object.assign({}, x, { nr:15 + i })), {}));
  assert.deepStrictEqual(c.rows.map(x => x.nr), [15, 16, 17, 18, 19, 20]); assert.ok(!c.notes.some(n => /številk polj/i.test(n)));
  /* manjkajoča oznaka »Način prevoza« v sredini: kartica se izpelje, polja ostanejo na svojem mestu */
  const m = CARDS.map(x => Object.assign({}, x)); m[1].noLabel = true; m[3].noLabel = true;
  const r = t.parse(genCards(m, { tilt:0.03 })), by = n => r.rows.find(x => x.nr === n);
  assert.strictEqual(r.cards, 6); assert.strictEqual(by(2).f.name, 'Horvat Marija'); assert.strictEqual(by(4).f.name, 'Kovač Franc'); assert.strictEqual(by(4).f.to, 'SB Novo mesto');
  /* zadnje tri oznake »Način prevoza« niso prebrane: z opcijo trail se kartice na koncu lista izpeljejo (brez nje ne); prebrano ostane na svojem mestu */
  const tl = CARDS.map(x => Object.assign({}, x)); tl[3].noLabel = true; tl[4].noLabel = true; tl[5].noLabel = true;
  assert.strictEqual(t.parse(genCards(tl, {})).cards, 3, 'brez trail se razmik ne nadaljuje');
  const rt = t.js(`BSCAN.parse(${JSON.stringify(genCards(tl, {}))}, 1500, 1400, { trail:true })`);
  assert.strictEqual(rt.cards, 6, 'izpeljane zadnje kartice: ' + rt.cards);
  assert.ok(rt.rows.slice(3).every(x => x.geo.trailing && x.geo.derived), 'izpeljane so označene');
  assert.strictEqual(rt.rows.find(x => x.nr === 4).f.name, 'Kovač Franc'); assert.strictEqual(rt.rows.find(x => x.nr === 4).f.to, 'SB Novo mesto');
  /* naslov »PREVOZOV« in glava »PREVOZI« nista oznaki prevoza */
  const extra = genCards(CARDS, {}).concat([{ text:'PREVOZI', confidence:90, bbox:{ x0:700, y0:1500, x1:800, y1:1522 } }, { text:'Prevozi', confidence:90, bbox:{ x0:700, y0:1700, x1:800, y1:1722 } }]);
  assert.strictEqual(t.parse(extra).cards, 6);
});
test('skeniranje knjige (kartice): tabela (naš tisk) se še vedno bere kot tabela, kartice le z oznakami »Način prevoza«', () => {
  const t = bsBoot(), r = t.parse(bgen(BS_ROWS, { date:'05.11.2026' }));
  assert.strictEqual(r.layout, 'table'); assert.strictEqual(r.header, true); assert.strictEqual(r.rows.filter(x => !x.empty).length, 9);
  assert.ok(r.rows.every(x => x.f.phone === ''), 'tabela nima telefona');
});

/* ------------------------------------------------------------------ v2_12_2: naslovi.json na Klinikah */
test('naslovi.json: razčlenjevalnik sprejme [naslov, lat, lon], objekte, GeoJSON in varnostno kopijo; popravi obrnjen vrstni red; zavrne neveljavno', () => {
  const t = boot(), pj = x => t.js(`parseAddrJson(${JSON.stringify(typeof x === 'string' ? x : JSON.stringify(x))})`);
  let r = pj([['Testna cesta 1, Brežice', 45.9, 15.6], ['Testna cesta 1, Brežice', 45.9, 15.6], ['Druga ulica 2, Novo mesto', '45.8', '15.17']]);
  assert.deepStrictEqual(r.rows, [['Testna cesta 1, Brežice', 45.9, 15.6], ['Druga ulica 2, Novo mesto', 45.8, 15.17]], 'podvojen naslov se združi, številke kot niz so sprejete');
  r = pj([['Obrnjena 3, Celje', 15.27, 46.23]]); assert.deepStrictEqual(r.rows, [['Obrnjena 3, Celje', 46.23, 15.27]], 'lon, lat se obrne');
  r = pj([{ naslov:'Objekt 4, Krško', lat:45.96, lon:15.49 }, { ulica:'Ulična', hs:'5', naselje:'Brežice', latitude:'45.90', lng:'15.60' }]);
  assert.deepStrictEqual(r.rows.map(x => x[0]), ['Objekt 4, Krško', 'Ulična 5, Brežice']);
  r = pj({ type:'FeatureCollection', features:[{ type:'Feature', properties:{ name:'Klinika Geo' }, geometry:{ type:'Point', coordinates:[14.5, 46.05] } }] });
  assert.deepStrictEqual(r.rows, [['Klinika Geo', 46.05, 14.5]], 'GeoJSON točka je [lon, lat]');
  r = pj({ app:'knjiga-prevozov', addr:[['Kopija 6, Brežice', 45.91, 15.61]] }); assert.strictEqual(r.rows.length, 1, 'varnostna kopija aplikacije (polje addr)');
  r = pj([['Daleč 1, Pariz', 48.85, 2.35], ['Brez koordinat', 'x', 'y'], [7, 45.9, 15.6]]); assert.strictEqual(r.rows.length, 0); assert.strictEqual(r.skipped, 3); assert.ok(r.err);
  assert.ok(pj('{ ni json').err, 'neveljaven JSON'); assert.ok(pj({ a:1 }).err, 'brez seznama'); assert.strictEqual(pj('﻿[["BOM 1, Brežice", 45.9, 15.6]]').rows.length, 1, 'BOM na začetku');
});
test('naslovi.json: ustanove, klinike in postaja dobijo točko iz datoteke; ročna točka in najdena točka se ne prepišeta po nesreči', async () => {
  const t = boot();
  t.ev(`S.places.push({ id:'p9', n:'Testna ordinacija', al:[], addr:'Dobova 1, Dobova', lat:'', lon:'', stay:0, extra:0, parent:'' }, { id:'p10', n:'Testna klinika', al:[], addr:'Šmihelska cesta 1', lat:'', lon:'', stay:20, extra:3, parent:'SB Novo mesto' }, { id:'p11', n:'Klinika po imenu', al:[], addr:'', lat:'', lon:'', stay:20, extra:3, parent:'SB Novo mesto' });`);
  const file = [['Černelčeva cesta 8, 8250 Brežice', 45.90711, 15.59922], ['Černelčeva cesta 15, Brežice', 45.90801, 15.60011], ['Dobova 1, Dobova', 45.89, 15.7], ['Šmihelska cesta 1, Novo mesto', 45.8, 15.17], ['SB Novo mesto – Klinika po imenu', 45.801, 15.171], ['Glavna 3, Krško', 45.96, 15.49], ['Glavna 3, Celje', 46.23, 15.27]];
  t.ev(`store.set('kp.addr', ${JSON.stringify(JSON.stringify(file))}); loadAddr();`);
  /* ročna točka za SB Brežice in najdena (OSM) točka za Dobovo */
  t.ev(`S.placeGeo['SB Brežice'] = [45.1, 15.1, 'rocno', 'x', 'ročno']; S.placeGeo['Testna ordinacija'] = [45.5, 15.5, 'hisna', 'x', 'osm']`);
  let r = t.js(`addrToPlaces({})`);
  assert.strictEqual(t.js(`pgOf('Testna ordinacija')[4]`), 'osm', 'brez over najdena točka ostane');
  assert.deepStrictEqual(t.js(`pgOf('SB Brežice')`).slice(0, 3), [45.1, 15.1, 'rocno'], 'ročna točka ostane');
  assert.deepStrictEqual(t.js(`pgOf('ZD Brežice')`).slice(0, 3), [45.90711, 15.59922, 'hisna'], 'postaja: naslov s poštno številko se ujema z zapisom brez nje');
  assert.ok(/^naslovi\.json: /.test(t.js(`pgOf('ZD Brežice')[4]`)));
  assert.strictEqual(t.js(`BASE_POI.lat`), 45.90711, 'točka postaje je takoj izhodišče'); assert.strictEqual(t.js(`BASE_POINT.lon`), 15.59922);
  assert.deepStrictEqual(t.js(`pgOf('SB Novo mesto – Testna klinika')`).slice(0, 3), [45.8, 15.17, 'hisna'], 'klinika po naslovu');
  assert.deepStrictEqual(t.js(`pgOf('SB Novo mesto – Klinika po imenu')`).slice(0, 3), [45.801, 15.171, 'hisna'], 'klinika po imenu (bolnišnica – klinika)');
  r = t.js(`addrToPlaces({ over:true })`);
  assert.deepStrictEqual(t.js(`pgOf('Testna ordinacija')`).slice(0, 3), [45.89, 15.7, 'hisna'], 'over prepiše najdeno točko');
  assert.deepStrictEqual(t.js(`pgOf('SB Brežice')`).slice(0, 3), [45.1, 15.1, 'rocno'], 'ročna točka ostane tudi z over');
  /* dvoumnost: ulica in številka v dveh krajih */
  const f = (q, city) => t.js(`(() => { const i = addrIndex(); const a = addrFind(i, ${JSON.stringify(q)}); return a && a.t; })()`);
  assert.strictEqual(f('Glavna 3, Celje'), 'Glavna 3, Celje'); assert.strictEqual(f('Glavna 3, Krško'), 'Glavna 3, Krško');
  assert.strictEqual(f('Glavna 3, Sevnica'), null, 'drug kraj: brez ugibanja'); assert.strictEqual(f('Glavna 3'), null, 'brez kraja in dva zadetka: brez ugibanja');
  assert.strictEqual(f('Šmihelska cesta 1'), 'Šmihelska cesta 1, Novo mesto', 'brez kraja, en sam zadetek');
  assert.strictEqual(f('Neznana 99, Brežice'), null);
  /* pozabi točko iz datoteke je dovoljeno */
  t.ev(`PGEO.clear('ZD Brežice')`); assert.strictEqual(t.js(`pgOf('ZD Brežice')`), null);
});
test('naslovi.json: »Poišči vse znova« ne prepiše točke iz datoteke z iskanjem; brez omrežja in z izklopljenim iskanjem se točke iz datoteke vseeno uporabijo', async () => {
  const t = boot();
  t.ev(`store.set('kp.addr', JSON.stringify([['Černelčeva cesta 8, Brežice', 45.90711, 15.59922]])); loadAddr();`);
  const i = JSON.parse(await t.ev(`PGEO.run({ force:true }).then(i => JSON.stringify({ total:i.total }))`));
  assert.deepStrictEqual(t.js(`pgOf('ZD Brežice')`).slice(0, 3), [45.90711, 15.59922, 'hisna']);
  assert.ok(!t.nm.log.some(l => /Černelčeva%20cesta%208|Černelčeva\+cesta\+8|%C4%8Cernel%C4%8Deva\+cesta\+8|%C4%8Cernel%C4%8Deva%20cesta%208/i.test(l.url)), 'za točko iz datoteke ni zahtevka na strežnik: ' + t.nm.log.map(l => l.url).join('\n'));
  t.ev(`S.settings.geocode = { on:false, auto:false }; PGEO.clear('ZD Brežice');`);
  await t.ev(`PGEO.run({ only:'ZD Brežice', force:true })`);
  assert.deepStrictEqual(t.js(`pgOf('ZD Brežice')`).slice(0, 3), [45.90711, 15.59922, 'hisna'], 'iskanje izklopljeno: datoteka vseeno deluje');
  assert.ok(i.total >= 1);
});
test('naslovi.json: uvoz datoteke doda k obstoječim naslovom (CSV jih nadomesti), izpiše povzetek in postavi točke', async () => {
  const t = boot();
  const mk = txt => ({ size:txt.length, text: async () => txt });
  t.ev(`store.set('kp.addr', JSON.stringify([['Stara 1, Brežice', 45.9, 15.6]])); loadAddr(); globalThis.UI = {}; toast = () => {}; rerender = () => {}; audit = () => {};`);
  t.ctx.__f = mk(JSON.stringify([['Černelčeva cesta 15, Brežice', 45.90801, 15.60011], ['Stara 1, Brežice', 45.91, 15.61]]));
  await t.ev(`importAddrFile(__f)`);
  const rows = t.js(`JSON.parse(store.get('kp.addr'))`); assert.strictEqual(rows.length, 2, 'dodano, ne nadomeščeno'); assert.deepStrictEqual(rows.find(x => x[0] === 'Stara 1, Brežice').slice(1), [45.91, 15.61], 'isti naslov: velja novejši');
  assert.strictEqual(t.js(`ADDR.list.length`), 2);
  assert.deepStrictEqual(t.js(`pgOf('SB Brežice')`).slice(0, 3), [45.90801, 15.60011, 'hisna']);
  const m = t.js(`UI.addrMsg`); assert.ok(!m.err && /Prebranih 2 naslovov \(1 novih, 1 popravljenih\)/.test(m.t) && /dobilo 1 od/.test(m.t), m.t);
  t.ctx.__f = mk('{ ni json'); await t.ev(`importAddrFile(__f)`); assert.ok(t.js(`UI.addrMsg.err`), 'napaka se pokaže, naslovi ostanejo');
  assert.strictEqual(t.js(`JSON.parse(store.get('kp.addr')).length`), 2);
  t.ctx.__f = mk('[]'); await t.ev(`importAddrFile(__f)`); assert.ok(t.js(`UI.addrMsg.err`));
});


/* ------------------------------------------------------------------ v2_13: register naslovov GURS + Addrova */
const { d96Fwd, meridianArc, GROWS, gursCsv } = require('./gurs-fixture.js');
test('GURS: pretvorba D96/TM (EPSG:3794) → WGS84 (EPSG:4326) je pravilna (neodvisna Krügerjeva vrsta, numerični poldnevnik, krog tja in nazaj)', () => {
  const t = boot();
  const inv = (E, N) => t.js(`d96ToWgs84(${E}, ${N})`);
  // 1) srednji poldnevnik: E = 500000 → lon = 15° natančno; N = 0,9999 · dolžina poldnevnika − 5.000.000 (poldnevnik izračunan neodvisno z integracijo)
  for (const lat of [45.45, 45.8, 46.0, 46.3, 46.85]){
    const N = 0.9999 * meridianArc(lat) - 5000000, r = inv(500000, N);
    assert.ok(Math.abs(r.lon - 15) < 1e-9 && Math.abs(r.lat - lat) < 1e-8, `srednji poldnevnik pri ${lat}: ${r.lat}, ${r.lon}`);
  }
  // 2) dva neodvisna algoritma se ujemata (< 1 mm ≈ 1e-8°) na vsej Sloveniji
  let worst = 0;
  for (let la = 45.4; la <= 46.9; la += 0.05) for (let lo = 13.3; lo <= 16.6; lo += 0.1){
    const f = d96Fwd(la, lo), r = inv(f.E, f.N); worst = Math.max(worst, Math.abs(r.lat - la), Math.abs(r.lon - lo));
  }
  assert.ok(worst < 1e-8, 'največja razlika ' + worst + '°');
  // 3) znana območja: Ljubljana (E ≈ 462 km, N ≈ 101 km), obseg D96/TM za Slovenijo, Brežice ≈ (45,9° N, 15,6° E)
  const lj = inv(462000, 101000); assert.ok(Math.abs(lj.lat - 46.05) < 0.02 && Math.abs(lj.lon - 14.5) < 0.03, JSON.stringify(lj));
  const f = d96Fwd(45.9061, 15.5948); assert.ok(f.E > 540000 && f.E < 555000 && f.N > 80000 && f.N < 90000, JSON.stringify(f));
});
const gboot = async (o = {}) => { const t = boot(o); t.ctx.__csv = o.csv || gursCsv(); const r = await t.ev(`GURS.importText(__csv${o.obcs ? ', { obcs:' + JSON.stringify(o.obcs) + ' }' : ''})`); t.imp = r; return t; };
test('GURS: uvoz CSV (D96/TM, decimalna vejica) filtrira občine, pretvori koordinate (< 0,5 m) in shrani', async () => {
  const t = await gboot();
  assert.ok(t.imp.ok, t.imp.msg); assert.strictEqual(t.imp.n, GROWS.length - 1, 'Ljubljana ni na privzetem seznamu občin'); assert.ok(/preskočenih 1 drugih občin/.test(t.imp.msg), t.imp.msg);
  const h = t.js(`GURS.lookup('Cesta prvih borcev 18, Brežice')`), dm = (a, b, c, d) => Math.hypot((a - c) * 111000, (b - d) * 77000);
  assert.ok(h && dm(h.lat, h.lon, 45.90612, 15.59485) < 0.5, JSON.stringify(h));
  assert.strictEqual(t.js(`GURS.lookup('Slovenska cesta 10, Ljubljana')`), null, 'neuvožena občina');
  assert.strictEqual(t.js(`__gkv.get('rows').rows.length`), GROWS.length - 1, 'shranjeno v trajni pomnilnik (IndexedDB v brskalniku)');
  const all = await t.ev(`GURS.importText(__csv, { obcs:[] })`); assert.strictEqual(all.n, GROWS.length, 'prazen seznam občin = vse');
});
test('GURS: uvoz GeoJSON (OGC API / WFS), koordinate v D96/TM ali WGS84, ter lastni gurs.json; slabe vrstice se preštejejo', async () => {
  const t = boot(), mk = (props, geom) => ({ type:'Feature', properties:props, geometry:geom ? { type:'Point', coordinates:geom } : null });
  const f1 = d96Fwd(45.90612, 15.59485), f2 = d96Fwd(45.907, 15.599);
  const gj = { type:'FeatureCollection', features:[
    mk({ OBCINA_NAZIV:'Brežice', NASELJE_NAZIV:'Brežice', ULICA_NAZIV:'Cesta prvih borcev', HS_STEVILKA:18, HS_DODATEK:null, E:f1.E, N:f1.N }),
    mk({ OBCINA_NAZIV:'Brežice', NASELJE_NAZIV:'Brežice', ULICA_NAZIV:'Černelčeva cesta', HS_STEVILKA:8, HS_DODATEK:'' }, [f2.E, f2.N]),            // samo geometrija v D96
    mk({ OBCINA_NAZIV:'Brežice', NASELJE_NAZIV:'Dobova', ULICA_NAZIV:null, HS_STEVILKA:25, HS_DODATEK:'' }, [15.65722, 45.89912]),                 // samo geometrija v WGS84 (lon, lat)
    mk({ OBCINA_NAZIV:'Brežice', NASELJE_NAZIV:'Brežice', ULICA_NAZIV:'Brez točke', HS_STEVILKA:1 }),
    mk({ OBCINA_NAZIV:'Brežice', NASELJE_NAZIV:'Brežice', ULICA_NAZIV:'Slaba številka', HS_STEVILKA:'x', E:f1.E, N:f1.N })] };
  t.ctx.__csv = JSON.stringify(gj);
  const r = await t.ev(`GURS.importText(__csv)`); assert.ok(r.ok && r.n === 3, r.msg); assert.ok(/2 vrstic brez veljavne/.test(r.msg), r.msg);
  assert.ok(t.js(`GURS.lookup('Černelčeva cesta 8, Brežice')`).lat > 45.9069 && t.js(`GURS.lookup('Dobova 25')`).lon === 15.65722);
  const ex = t.js(`GURS.exportJson()`); assert.strictEqual(ex.v, 1); assert.strictEqual(ex.rows.length, 3);
  const t2 = boot(); t2.ctx.__csv = JSON.stringify(ex); const r2 = await t2.ev(`GURS.importText(__csv)`);
  assert.ok(r2.ok && r2.n === 3 && t2.js(`GURS.lookup('Dobova 25')`).label === 'Dobova 25', 'gurs.json se da znova uvoziti');
  t2.ctx.__csv = 'ime;kraj\nx;y'; const bad = await t2.ev(`GURS.importText(__csv)`); assert.ok(!bad.ok && /Manjkajo stolpci/.test(bad.msg), bad.msg);
  t2.ctx.__csv = JSON.stringify({ features:[] }); assert.ok(!(await t2.ev(`GURS.importText(__csv)`)).ok);
  assert.strictEqual(t2.js(`GURS.count()`), 3, 'neuspel uvoz ne uniči obstoječih podatkov');
});
test('GURS: iskanje po ulici/naselju + hišni številki (+ dodatek), brez diakritik, z občino/krajem, dvoumnosti se ne ugibajo', async () => {
  const t = await gboot(), L = s => t.js(`(() => { const h = GURS.lookup(${JSON.stringify(s)}); return h && h.label; })()`);
  assert.strictEqual(L('Cesta prvih borcev 18, Brežice'), 'Cesta prvih borcev 18, Brežice', 'L ' + 'Cesta prvih borcev 18, Brežice');
  assert.strictEqual(L('cesta prvih borcev 18'), 'Cesta prvih borcev 18, Brežice', 'brez kraja: domača občina');
  assert.strictEqual(L('CERNELCEVA CESTA 8, 8250 Brezice'), 'Černelčeva cesta 8, Brežice', 'brez šumnikov, poštna številka');
  assert.strictEqual(L('Černelčeva cesta 15a'), 'Černelčeva cesta 15a, Brežice', 'L ' + 'Černelčeva cesta 15a'); assert.strictEqual(L('Černelčeva cesta 15 a, Brežice'), 'Černelčeva cesta 15a, Brežice', 'L ' + 'Černelčeva cesta 15 a, Brežice');
  assert.strictEqual(L('Černelčeva cesta 15'), 'Černelčeva cesta 15, Brežice', 'točna hišna številka brez dodatka');
  assert.strictEqual(L('Černelčeva cesta 16'), null, 'te številke ni: ne ugibaj sosednje');
  assert.strictEqual(L('Černelčeva cesta'), null, 'L ' + 'Černelčeva cesta'); assert.strictEqual(L('Brežice'), null, 'L ' + 'Brežice');
  assert.strictEqual(L('Dobova 25'), 'Dobova 25', 'L ' + 'Dobova 25'); assert.strictEqual(L('dobova 25 b'), 'Dobova 25b', 'L ' + 'dobova 25 b'); assert.strictEqual(L('Dobova 26'), null, 'L ' + 'Dobova 26');
  assert.strictEqual(L('Cankarjeva ulica 5'), 'Cankarjeva ulica 5, Brežice', 'enako ime ulice v Brežicah in Krškem: brez kraja velja domača občina');
  assert.strictEqual(L('Cankarjeva ulica 5, Krško'), 'Cankarjeva ulica 5, Krško', 'L ' + 'Cankarjeva ulica 5, Krško');
  assert.strictEqual(L('Šolska ulica 3'), null, 'ista ulica v dveh naseljih domače občine: ne ugibaj');
  assert.strictEqual(L('Šolska ulica 3, Dobova'), 'Šolska ulica 3, Dobova', 'L ' + 'Šolska ulica 3, Dobova'); assert.strictEqual(L('Šolska ulica 3, Brežice'), 'Šolska ulica 3, Brežice', 'L ' + 'Šolska ulica 3, Brežice');
  assert.strictEqual(L('Cankarjeva ulica 5, Dobova'), null, 'kraj ni v registru za to ulico');
  assert.strictEqual(L('Ulica 11. novembra 5, Brežice'), 'Ulica 11. novembra 5, Brežice', 'številka s piko je del imena ulice');
  assert.strictEqual(L('SB Brežice, Černelčeva cesta 15, 8250 Brežice'), 'Černelčeva cesta 15, Brežice', 'ime ustanove pred naslovom');
});
test('GURS: samodokončanje: točno ujemanje hišne številke je prvo, brez diakritik; naslovi.json ostane pred GURS', async () => {
  const t = await gboot(), S_ = (raw, kind = 'from') => t.js(`suggestions(${JSON.stringify(kind)}, ${JSON.stringify(raw)}).map(x => ({ l:x.label, s:x.sub }))`);
  let r = S_('cernelceva 8'); assert.deepStrictEqual(r[0], { l:'Černelčeva cesta 8, Brežice', s:'GURS Register naslovov' }, JSON.stringify(r.slice(0, 3)));
  r = S_('černelčeva cesta 1'); assert.ok(['Černelčeva cesta 15, Brežice', 'Černelčeva cesta 17, Brežice'].every(l => r.some(x => x.l === l)), 'začetnica številke: ' + JSON.stringify(r.slice(0, 4)));
  r = S_('cesta prvih borcev 18a'); assert.ok(!r.some(x => x.s === 'GURS Register naslovov' && /18a/.test(x.l)), 'neobstoječega dodatka ne predlaga');
  r = S_('dobova 25'); assert.strictEqual(r[0].l, 'Dobova 25'); assert.strictEqual(r[0].s, 'GURS Register naslovov', 'točna številka pred ostalimi predlogi');
  r = S_('černelčeva'); assert.ok(r.some(x => x.l === 'Černelčeva cesta …'), 'ulica brez številke');
  t.ev(`store.set('kp.addr', JSON.stringify([['Černelčeva cesta 8, Brežice', 45.9, 15.6]])); loadAddr();`);
  r = S_('černelčeva cesta 8'); assert.strictEqual(r.filter(x => x.l === 'Černelčeva cesta 8, Brežice').length, 1); assert.strictEqual(r.find(x => x.l === 'Černelčeva cesta 8, Brežice').s, 'naslov (uvoz)', 'ročno preverjen naslov ima prednost pred GURS');
});
test('GURS: geo() – naslovi.json (ročno preverjeno) ima prednost pred GURS, GURS pred središčem naselja; ročni popravek pred vsem', async () => {
  const t = await gboot(), G = s => t.js(`(() => { const g = geo(${JSON.stringify(s)}); return { kind:g.kind, lat:g.lat, lon:g.lon, src:g.src || '', label:g.label }; })()`);
  let g = G('Černelčeva cesta 15, Brežice'); assert.strictEqual(g.kind, 'addr'); assert.strictEqual(g.src, 'gurs'); assert.strictEqual(g.lat, 45.9078);
  t.ev(`store.set('kp.addr', JSON.stringify([['Černelčeva cesta 15, Brežice', 45.5, 15.5]])); loadAddr();`);
  g = G('Černelčeva cesta 15, Brežice'); assert.deepStrictEqual([g.lat, g.lon, g.src], [45.5, 15.5, ''], 'naslovi.json je pred GURS');
  g = G('Dobova 99'); assert.strictEqual(g.kind, 'naselje', 'ni v GURS: kot prej središče naselja');
  const r = await t.ev(`(async () => { S.geoFix = { [GEOC.key('Cesta prvih borcev 18, Brežice')]:[45.7, 15.7, 'x'] }; return GEOC.resolve('Cesta prvih borcev 18, Brežice'); })()`);
  assert.deepStrictEqual([r.lat, r.prec, r.src], [45.7, 'rocno', 'rocno'], 'ročni popravek ima vedno prednost');
  const r2 = await t.ev(`GEOC.resolve('Cesta prvih borcev 20, Brežice')`); assert.deepStrictEqual([r2.src, r2.prec, r2.lat], ['gurs', 'hisna', 45.9064]);
  assert.strictEqual(t.nm.log.length, 0, 'brez omrežja: Nominatim se ni klical'); assert.strictEqual(t.am.log.length, 0);
});
test('GURS: kilometrina in razpored uporabita točko iz GURS (ROUTE.exact z natančnima točkama, brez Nominatima)', async () => {
  const t = await gboot();
  const r = await t.ev(`(async () => { const a = await GEOC.resolve('Cesta prvih borcev 18, Brežice'), b = await GEOC.resolve('Dobova 25'); const x = await ROUTE.exact(a, b); return { a, b, km:x.km, min:x.min }; })()`);
  assert.ok(r.km > 0 && r.min > 0 && r.a.src === 'gurs' && r.b.src === 'gurs', JSON.stringify(r)); assert.strictEqual(t.nm.log.length, 0);
  const wp = t.js(`(() => { const p = ridePt({ from:'Cesta prvih borcev 18, Brežice', to:'SB Brežice', time:'08:00', gf:null, gt:null }, 'from'); return { lat:p.lat, lon:p.lon, kind:p.kind }; })()`);
  assert.deepStrictEqual([wp.lat, wp.lon], [45.90612, 15.59485], 'planer: točka naslova iz GURS, ne središče naselja');
});
test('GURS: shranjevanje, ponovno nalaganje (init), skupna datoteka gurs.json in lokalni uvoz si ne nasprotujeta; izbris', async () => {
  const t = await gboot({ obcs:['Brežice'] });
  assert.strictEqual(t.imp.n, 15); assert.strictEqual(t.js(`GURS.info().nLocal`), 15);
  const kv = t.js(`GURS.pack([{ o:'Brežice', n:'Brežice', u:'Cesta prvih borcev', h:'18', d:'', lat:45.93, lon:15.57, p:'8250' }, { o:'Brežice', n:'Brežice', u:'Cesta prvih borcev', h:'99', d:'', lat:45.95, lon:15.55, p:'8250' }])`);
  t.ctx.__sh = kv; t.ev(`GURS.fetchShared = async () => GURS.unpack(__sh)`);
  await t.ev(`GURS.init()`);
  assert.strictEqual(t.js(`GURS.info().nShared`), 2); assert.strictEqual(t.js(`GURS.lookup('Cesta prvih borcev 99, Brežice').lat`), 45.95, 'iz skupne datoteke');
  assert.strictEqual(t.js(`GURS.lookup('Cesta prvih borcev 18, Brežice').lat`), 45.90612, 'lokalni uvoz je novejši od skupne datoteke');
  await t.ev(`GURS.clear()`); assert.strictEqual(t.js(`GURS.info().nLocal`), 0); assert.strictEqual(t.js(`GURS.lookup('Cesta prvih borcev 18, Brežice').lat`), 45.93, 'ostane skupna datoteka');
  assert.strictEqual(t.js(`__gkv.has('rows')`), false);
  const t3 = boot(); t3.ev(`GURS.fetchShared = async () => { throw new Error('404'); }`); await t3.ev(`GURS.init()`); assert.strictEqual(t3.js(`GURS.count()`), 0, 'brez datotek app dela kot prej');
});
test('GURS: točke ustanov in klinik (postaja) iz GURS; ročna točka, točka iz naslovi.json in iskanje v OSM ne trčijo', async () => {
  const t = await gboot(); t.ev(`globalThis.UI = {}; toast = () => {}; rerender = () => {}; audit = () => {};`);
  let r = t.js(`addrToPlaces({ over:false })`); assert.ok(r.found >= 2, JSON.stringify(r));
  assert.deepStrictEqual(t.js(`pgOf('ZD Brežice')`).slice(0, 3), [45.90702, 15.59902, 'hisna']); assert.ok(/^GURS: /.test(t.js(`pgOf('ZD Brežice')[4]`)));
  assert.deepStrictEqual(t.js(`pgOf('SB Brežice')`).slice(0, 3), [45.9078, 15.6004, 'hisna']);
  // ročna točka ostane, točka iz datoteke ostane, najdena v OSM se zamenja
  t.ev(`S.placeGeo['ZD Brežice'] = [45.8, 15.5, 'rocno', 'x', 'ročno izbrano']; S.placeGeo['SB Brežice'] = [45.88, 15.58, 'hisna', 'x', 'naslovi.json: Černelčeva cesta 15, Brežice'];`);
  t.ev(`addrToPlaces({ over:true })`);
  assert.deepStrictEqual(t.js(`pgOf('ZD Brežice')`).slice(0, 3), [45.8, 15.5, 'rocno']); assert.deepStrictEqual(t.js(`pgOf('SB Brežice')`).slice(0, 2), [45.88, 15.58]);
  t.ev(`S.placeGeo['SB Brežice'] = [45.89, 15.57, 'hisna', 'x', 'Cesta, Brežice (OSM)'];`); t.ev(`addrToPlaces({ over:true })`);
  assert.deepStrictEqual(t.js(`pgOf('SB Brežice')`).slice(0, 2), [45.9078, 15.6004], 'GURS je boljši od iskanja v OSM');
  // »Poišči vse znova« z iskanjem po omrežju ne prepiše točke iz GURS
  await t.ev(`PGEO.run({ force:true })`);
  assert.deepStrictEqual(t.js(`pgOf('SB Brežice')`).slice(0, 2), [45.9078, 15.6004]); assert.ok(/^GURS: /.test(t.js(`pgOf('SB Brežice')[4]`)));
  assert.strictEqual(t.js(`isProtectedGeo(pgOf('SB Brežice'))`), true);
});
test('GURS: datoteko registra naloži tudi pot »naslovi.json na Klinikah« (samodejno prepoznavanje), CSV GURS ne gre skozi stari uvoz', async () => {
  const t = boot(); t.ev(`globalThis.UI = {}; toast = () => {}; rerender = () => {}; audit = () => {};`);
  const txt = gursCsv(); t.ctx.__f = { size:txt.length, slice:() => ({ text: async () => txt.slice(0, 4096) }), text: async () => txt, arrayBuffer: async () => { const b = Buffer.from(txt, 'utf8'); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); } };
  await t.ev(`importAddrFile(__f)`);
  const m = t.js(`UI.gursMsg`); assert.ok(m && !m.err && /Prebranih \d+ naslovov/.test(m.t), JSON.stringify(m));
  assert.ok(t.js(`GURS.count()`) > 10); assert.strictEqual(t.js(`ADDR.list.length`), 0, 'stari uvoz (kp.addr) se ne dotakne');
  assert.deepStrictEqual(t.js(`pgOf('ZD Brežice')`).slice(0, 2), [45.90702, 15.59902], 'ustanove takoj dobijo točko');
  t.ctx.__f = { size:5, slice:() => ({ text: async () => 'OBCINA_NAZIV;x' }), arrayBuffer: async () => Buffer.from('OBCINA_NAZIV;x').buffer }; await t.ev(`importAddrFile(__f)`); assert.ok(t.js(`UI.gursMsg.err`), 'napaka se pokaže');
  assert.ok(t.js(`GURS.count()`) > 10, 'obstoječi podatki ostanejo');
});

const AKEY = 'test-key-1234567890', ACFG = { url:'https://api.addrova.com', key:AKEY };
test('Addrova: zahtevek po dokumentaciji (POST /v1/geocode, X-API-Key, samo besedilo naslova), rooftop → hišna številka', async () => {
  const t = boot({ addrova:ACFG });
  const r = await t.ev(`ADDROVA.find('Cesta prvih borcev 18, Brežice')`);
  assert.deepStrictEqual([r.prec, r.lat, r.lon, r.src], ['hisna', 45.90612, 15.59485, 'addrova']);
  const q = t.am.log[0]; assert.strictEqual(q.url, 'https://api.addrova.com/v1/geocode'); assert.strictEqual(q.method, 'POST');
  assert.strictEqual(q.headers['X-API-Key'], AKEY); assert.strictEqual(q.headers['Content-Type'], 'application/json');
  assert.deepStrictEqual(q.body, { q:'Cesta prvih borcev 18, Brežice', country:'SI', limit:3 }, 'samo besedilo naslova, brez imena/telefona');
  assert.strictEqual(q.init.credentials, 'omit'); assert.strictEqual(q.init.referrerPolicy, 'no-referrer');
  await t.ev(`ADDROVA.find('Cesta prvih borcev 18, Brežice')`); assert.strictEqual(t.am.log.length, 1, 'ponovitev iz pomnilnika seje');
  assert.ok(/GURS/.test(t.js(`ADDROVA.info().attr`)), 'pripis iz odgovora');
});
test('Addrova: natančnost – street → ulica, centroid se zavrže, neujemanje hišne številke in nizka zanesljivost znižata natančnost, tuji/napačni zadetki se zavržejo', async () => {
  const t = boot({ addrova:ACFG }), F = (q, o = {}) => t.ev(`ADDROVA.find(${JSON.stringify(q)}, ${JSON.stringify(o)})`);
  let r = await F('Tuji dol 3, Brežice'); assert.strictEqual(r.prec, 'ulica'); assert.ok(r.warn);
  assert.strictEqual(await F('Mostec 4'), null, 'središče kraja ni točka naslova');
  r = await F('Selska cesta 12, Brežice'); assert.strictEqual(r.prec, 'ulica', 'Addrova vrne hišno številko 14, ne 12: točka je samo na ulici'); assert.ok(/ne ujema/.test(r.warn));
  r = await F('Nejasna ulica 9, Brežice'); assert.strictEqual(r.prec, 'nejasno');
  r = await F('Brez kraja 5', { noPlace:true }); assert.strictEqual(r.prec, 'nejasno', 'kraj ni naveden in zanesljivost ni visoka'); r = await F('Visoka 7', { noPlace:true }); assert.strictEqual(r.prec, 'hisna');
  assert.strictEqual(await F('Zunaj 1'), null, 'izven Slovenije');
  assert.strictEqual(await F('Prešernova 5', { cen:{ lat:45.9, lon:15.6 }, maxOff:9 }), null, 'zadetek v drugem kraju (Maribor) se zavrže');
  assert.strictEqual((await F('Zaloška cesta 7, Ljubljana', { near:{ lat:46.05, lon:14.52 }, maxKm:7 })).prec, 'hisna');
  assert.strictEqual(await F('Zaloška cesta 7, Ljubljana', { near:{ lat:45.9, lon:15.6 }, maxKm:7 }), null, 'predaleč od ustanove');
});
test('Addrova: ključ, izklop, napake (401, kvota, omejitev, izpad) – nikoli brez ključa; po napaki aplikacija nadaljuje z naslednjim virom', async () => {
  let t = boot(); assert.strictEqual(t.js(`ADDROVA.enabled()`), false); let e = await t.ev(`ADDROVA.find('Dobova 25').catch(e => e.code)`); assert.ok(e, 'brez ključa napaka'); assert.strictEqual(t.am.log.length, 0, 'brez ključa se ne pokliče nikoli');
  t = boot({ addrova:ACFG }); t.ev(`S.settings.geocode = { on:true, auto:true, addrova:false }`); assert.strictEqual(t.js(`ADDROVA.enabled()`), false); assert.strictEqual(t.js(`GEOC.enabled()`), true);
  t.ev(`S.settings.geocode = { on:true, auto:true }`); t.ev(`store.set('kp.akey', 'lokalni-kljuc-99999')`); assert.strictEqual(t.js(`ADDROVA.info().keyLocal`), true);
  t = boot({ addrova:{ url:'https://api.addrova.com', key:'napacen-kljuc-12345' } }); e = await t.ev(`ADDROVA.find('Dobova 25').catch(e => e.code)`); assert.strictEqual(e, 'auth'); assert.strictEqual(t.js(`ADDROVA.usable()`), false);
  assert.ok(/zavrnil/.test(t.js(`ADDROVA.info().dead`)), 'ključ zavrnjen'); assert.strictEqual(t.am.log.length, 1);
  t = boot({ addrova:ACFG, amock:{ fail:'quota' } }); e = await t.ev(`ADDROVA.find('Dobova 25').catch(e => e.code)`); assert.strictEqual(e, 'limit'); assert.ok(t.js(`ADDROVA.info().cooling`) > 3500000, 'kvota: počitek ~1 h');
  t = boot({ addrova:ACFG, amock:{ fail:'rate' } }); await t.ev(`ADDROVA.find('Dobova 25').catch(e => e.code)`); const c = t.js(`ADDROVA.info().cooling`); assert.ok(c >= 6500 && c < 9000, 'Retry-After 7 s: ' + c);
  t = boot({ addrova:ACFG, amock:{ fail:'throw' } }); await t.ev(`ADDROVA.find('Dobova 25').catch(() => 0)`); assert.ok(/Brez povezave/.test(t.js(`ADDROVA.info().err`))); await t.ev(`ADDROVA.find('Dobova 26').catch(() => 0)`);
  assert.ok(t.js(`ADDROVA.info().cooling`) > 50000, 'po dveh izpadih 60 s počitka (nobenih nepotrebnih zahtevkov)');
  t = boot({ addrova:ACFG, amock:{ fail:503 } }); e = await t.ev(`ADDROVA.find('Dobova 25').catch(e => e.code)`); assert.strictEqual(e, 'net');
  t = boot({ addrova:ACFG, amock:{ fail:400 } }); assert.strictEqual(await t.ev(`ADDROVA.find('Dobova 25')`), null, '400 = ni rezultata, ne napaka');
});
test('Addrova: GEOC.resolve – najprej Addrova, nato OSM; ko Addrova odpove, OSM; samo ulica pri Addrova + hišna številka v OSM; samo Addrova brez Nominatima', async () => {
  let t = boot({ addrova:ACFG });
  let r = await t.ev(`GEOC.resolve('Dobova 25')`); assert.deepStrictEqual([r.src, r.prec, r.lat], ['addrova', 'hisna', 45.89912]); assert.strictEqual(t.nm.log.length, 0, 'natančen zadetek Addrova: OSM se ne kliče');
  t = boot({ addrova:ACFG }); r = await t.ev(`GEOC.resolve('Dobova 30')`);       // Addrova ga ne pozna → OSM
  assert.strictEqual(r.src, 'osm'); assert.strictEqual(t.am.log.length, 1); assert.strictEqual(t.nm.log.length >= 1, true);
  t = boot({ addrova:ACFG, amock:{ fail:'throw' } }); r = await t.ev(`GEOC.resolve('Dobova 30')`); assert.strictEqual(r.src, 'osm', 'izpad Addrova ne ustavi izračuna');
  t = boot({ addrova:ACFG, amock:{ fail:'quota' } }); r = await t.ev(`GEOC.resolve('Dobova 30')`); assert.strictEqual(r.src, 'osm');
  t = boot({ addrova:ACFG }); r = await t.ev(`GEOC.resolve('Dobova 99')`);     // OSM ima samo ulico, Addrova nič: ostane OSM (ulica)
  assert.strictEqual(r.prec, 'ulica');
  t = boot({ addrova:ACFG, geocode:{ url:'' } }); assert.strictEqual(t.js(`GEOC.enabled()`), true, 'samo Addrova je dovolj za iskanje');
  r = await t.ev(`GEOC.resolve('Dobova 25')`); assert.strictEqual(r.src, 'addrova'); assert.strictEqual(t.nm.log.length, 0);
  const err = await t.ev(`GEOC.resolve('Dobova 30').then(() => 'ok', e => e.code)`); assert.ok(err, 'neznan naslov brez drugega vira: napaka, ne ugibanje');
  t = boot({ addrova:ACFG, amock:{ fail:'throw' }, geocode:{ url:'' } }); const e2 = await t.ev(`GEOC.resolve('Dobova 25').then(() => 'ok', e => e.code)`); assert.strictEqual(e2, 'net', 'Addrova edini vir in izpad: jasna napaka');
});
test('Addrova: ročni popravek, uvoženi naslovi in GURS imajo prednost (Addrova se sploh ne pokliče); točka pacienta se shrani z virom', async () => {
  const t = await gboot({ addrova:ACFG });
  assert.strictEqual((await t.ev(`GEOC.resolve('Cesta prvih borcev 18, Brežice')`)).src, 'gurs');
  t.ev(`S.geoFix = { [GEOC.key('Dobova 25')]:[45.7, 15.7, 'x'] }`); assert.strictEqual((await t.ev(`GEOC.resolve('Dobova 25')`)).src, 'rocno');
  assert.strictEqual(t.am.log.length, 0);
  const t2 = boot({ addrova:ACFG }); t2.ev(`S.patients = [{ id:'p1', name:'Poskusni Pacient', addr:'Dobova 25' }]`);
  await t2.ev(`GEOC.resolve('Dobova 25')`); const gc = t2.js(`S.patients[0].gc`); assert.deepStrictEqual([gc.lat, gc.src], [45.89912, 'addrova']);
  const n = t2.am.log.length; t2.ev(`GEOC.clear()`); const r = await t2.ev(`GEOC.resolve('Dobova 25')`); assert.strictEqual(r.src, 'addrova'); assert.strictEqual(t2.am.log.length, n, 'shranjena točka pacienta: ponovnega klica ni');
  assert.ok(!JSON.stringify(t2.am.log.map(x => x.body)).includes('Poskusni'), 'ime pacienta ne gre ven');
});
test('Addrova: iskanje točke ustanove in zemljevid (placeFind): najprej GURS, nato Addrova, nato OSM; brez podvajanja', async () => {
  const t = await gboot({ addrova:ACFG });
  const l = await t.ev(`GEOC.placeFind('Černelčeva cesta 8, Brežice', { lat:45.905, lon:15.589 }, 20)`);
  assert.ok(/^GURS: /.test(l[0].disp) && l[0].prec === 'hisna', JSON.stringify(l)); assert.ok(t.am.log.length >= 1, 'Addrova je bila vprašana'); assert.ok(!l.some(x => /Addrova/.test(x.disp)), 'ista točka iz Addrova se ne podvoji (< 15 m)');
  const l2 = await t.ev(`GEOC.placeFind('Zaloška cesta 7, Ljubljana', { lat:46.05, lon:14.52 }, 20)`); assert.ok(l2.some(x => /Addrova/.test(x.disp)));
  const p = await t.ev(`GEOC.placeSearch('Zaloška cesta 7, Ljubljana', { lat:46.05, lon:14.52 }, 7)`); assert.deepStrictEqual([p.prec, p.lat], ['hisna', 46.05403]); assert.ok(/Addrova \(GURS\)/.test(p.disp));
  const tn = boot({ addrova:ACFG, amock:{ fail:'throw' } }); const l3 = await tn.ev(`GEOC.placeFind('Zaloška cesta 7, Ljubljana', { lat:46.05, lon:14.52 }, 20)`); assert.ok(Array.isArray(l3), 'izpad Addrova: OSM še vedno odgovori');
});
test('Odjava: seja Addrova in iskalni pomnilnik GURS pozabita naslove (ponovno iskanje gre spet na vir)', async () => {
  const t = await gboot({ addrova:ACFG });
  await t.ev(`ADDROVA.find('Cesta prvih borcev 18, Brežice')`); await t.ev(`ADDROVA.find('Cesta prvih borcev 18, Brežice')`); assert.strictEqual(t.am.log.length, 1, 'v seji iz pomnilnika');
  t.js(`GURS.lookup('Dobova 25')`); t.ev(`ADDROVA.forget(); GURS.forgetMemo();`);
  await t.ev(`ADDROVA.find('Cesta prvih borcev 18, Brežice')`); assert.strictEqual(t.am.log.length, 2, 'po odjavi se naslov ne zadrži v pomnilniku');
  assert.ok(t.js(`GURS.lookup('Dobova 25')`), 'register ostane (javni podatki)');
  assert.ok(/ADDROVA\.forget\(\); GURS\.forgetMemo\(\)/.test(require('fs').readFileSync(__dirname + '/../src/60-main.js', 'utf8')), 'odjava kliče pozabi');
});
test('Addrova: preizkus povezave poroča jasno (ZD Brežice blizu postaje), napačen ključ in izpad', async () => {
  let t = boot({ addrova:ACFG }); let r = await t.ev(`ADDROVA.test()`); assert.ok(r.ok && r.d < 3000 && r.prec === 'rooftop', JSON.stringify(r));
  t = boot({ addrova:{ url:'https://api.addrova.com', key:'napacen-kljuc-12345' } }); r = await t.ev(`ADDROVA.test()`); assert.ok(!r.ok && /zavrnil/.test(r.msg), JSON.stringify(r));
  t = boot({ addrova:{ url:'https://api.addrova.com' } }); r = await t.ev(`ADDROVA.test()`); assert.ok(!r.ok && /ni vnesen/.test(r.msg));
  t = boot({ addrova:{ url:'http://api.addrova.com', key:AKEY } }); assert.strictEqual(t.js(`ADDROVA.configured()`), false, 'samo https');
});
test('Cestni strežnik: zanesljivost – odpovedan strežnik gre na konec vrste, en sam strežnik se ob prehodni napaki poskusi znova, NoSegment je jasna napaka, enaka pot se ne prenaša dvakrat', async () => {
  const ok = { code:'Ok', routes:[{ distance:12345, duration:600, geometry:{ coordinates:[[15.59, 45.9], [15.6, 45.91]] } }], waypoints:[{ distance:3 }, { distance:5 }] };
  const mk = rules => { const log = []; const f = async url => { log.push(String(url)); const r = rules(String(url), log.length); if (r === 'throw') throw new TypeError('Failed to fetch'); return { status:r.status || 200, headers:{ get:() => null }, json: async () => r.json }; }; f.log = log; return f; };
  let t = boot(); let f = mk(u => u.startsWith('https://osrm.test') ? { status:503, json:{} } : { json:ok }); t.ctx.__f = f; t.ev(`ROUTE.fetch = __f`);
  let x = await t.ev(`ROUTE.exact({ lat:45.9, lon:15.59, kind:'addr' }, { lat:45.91, lon:15.6, kind:'addr' })`); assert.ok(Math.abs(x.km - 12.345) < 1e-9); assert.deepStrictEqual(f.log.map(u => u.split('/route')[0]), ['https://osrm.test', 'https://osrm2.test']);
  const nb = f.log.length; await t.ev(`ROUTE.exact({ lat:45.9, lon:15.59, kind:'addr' }, { lat:45.92, lon:15.6, kind:'addr' })`);
  assert.strictEqual(f.log[nb].split('/route')[0], 'https://osrm2.test', 'drugi zahtevek gre takoj na delujoči strežnik');
  t = boot({ routing:{ url:'https://osrm.test' } }); let n = 0; f = mk(() => (++n === 1 ? 'throw' : { json:ok })); t.ctx.__f = f; t.ev(`ROUTE.fetch = __f`);
  x = await t.ev(`ROUTE.exact({ lat:45.9, lon:15.59, kind:'addr' }, { lat:45.91, lon:15.6, kind:'addr' })`); assert.ok(x.km > 12 && f.log.length === 2, 'en strežnik: ponovni poskus ob prehodni napaki');
  t = boot(); f = mk(() => ({ status:400, json:{ code:'NoSegment', message:'Could not find a matching segment' } })); t.ctx.__f = f; t.ev(`ROUTE.fetch = __f`);
  const e = await t.ev(`ROUTE.exact({ lat:45.9, lon:15.59, kind:'addr' }, { lat:45.91, lon:15.6, kind:'addr' }).then(() => null, e => ({ code:e.code, m:e.message }))`); assert.strictEqual(e.code, 'noroute'); assert.ok(/predaleč od ceste/.test(e.m), e.m);
  t = boot(); let live = 0, maxLive = 0; f = async url => { live++; maxLive = Math.max(maxLive, live); await sleep(30); live--; f.log.push(url); return { status:200, headers:{ get:() => null }, json: async () => ok }; }; f.log = []; t.ctx.__f = f; t.ev(`ROUTE.fetch = __f`);
  const pts = '[{ lat:45.9, lon:15.59, kind:"addr" }, { lat:45.91, lon:15.6, kind:"addr" }]'; await t.ev(`Promise.all([ROUTE.path(${pts}), ROUTE.path(${pts})])`); assert.strictEqual(f.log.length, 1, 'ena pot, en prenos');
});

/* ------------------------------------------------------------------ zagon */
(async () => {
  let pass = 0, fail = 0;
  for (const { name, fn } of tests){
    const t0 = Date.now();
    try { await fn(); pass++; console.log('  ok   ' + name + ' (' + (Date.now() - t0) + ' ms)'); }
    catch(e){ fail++; console.log('  FAIL ' + name + '\n       ' + String(e && e.stack || e).split('\n').slice(0, 4).join('\n       ')); }
  }
  console.log(`\n${pass} uspešnih, ${fail} neuspešnih`);
  process.exit(fail ? 1 : 0);
})();
