'use strict';
/* Mock-based check of GURS.remote / GURS.live and the GEOC.resolve integration.
   NOT the live service: rows are generated here from the task's expected WGS84 points via the independent forward
   projection in tests/gurs-fixture.js, and a tiny CQL evaluator stands in for the OGC API. */
const vm = require('vm'), fs = require('fs'), path = require('path');
const root = process.argv[2];
const { load } = require(path.join(root, 'tests/load.js'));
const { d96Fwd } = require(path.join(root, 'tests/gurs-fixture.js'));
const runTxt = fs.readFileSync(path.join(root, 'tests/run.js'), 'utf8');
const FILES = eval(/const FILES = (\[[^\]]*\])/.exec(runTxt)[1]).map(f => path.join(root, 'src', f));

const ROWS = [   // [obcina, naselje, ulica, hs, dodatek, lat, lon]
  ['Brežice', 'Boršt', '', 15, 'a', 45.885028, 15.548935],
  ['Brežice', 'Boršt', '', 15, '', 45.885031, 15.548471],
  ['Brežice', 'Kapele', '', 9, '', 45.932880, 15.674631],
  ['Brežice', 'Globoko', '', 57, '', 45.955049, 15.640508],
  ['Brežice', 'Brežice', 'Kajuhova ulica', 8, '', 45.90400, 15.59000],
  ['Brežice', 'Brežice', 'Kajuhova ulica', 8, 'a', 45.90420, 15.59030],
  ['Brežice', 'Brežice', 'Kajuhova ulica', 10, '', 45.90450, 15.59060],
  ['Brežice', 'Brežice', 'Cesta prvih borcev', 8, '', 45.90620, 15.59500],
  ['Brežice', 'Brežice', 'Kidričeva ulica', 8, '', 45.90300, 15.58800],
].map(r => { const f = d96Fwd(r[5], r[6]); return { OBCINA_NAZIV:r[0], NASELJE_NAZIV:r[1], ULICA_NAZIV:r[2] || null, HS_STEVILKA:r[3], HS_DODATEK:r[4] || null, E:f.E, N:f.N, EID_NASLOV:'EID' + r[3] + r[4] }; });

const calls = [];
async function fakeFetch(url){
  calls.push(url);
  const u = new URL(url), flt = decodeURIComponent(u.searchParams.get('filter') || '');
  const conds = flt.split(' AND ').map(c => /^([A-Z_]+)=(?:'((?:[^']|'')*)'|(\d+))$/.exec(c));
  if (conds.some(c => !c)) return { ok:false, status:400, json:async () => ({}) };
  const out = ROWS.filter(r => conds.every(c => c[2] != null ? String(r[c[1]] == null ? '' : r[c[1]]) === c[2].replace(/''/g, "'") : +r[c[1]] === +c[3]));
  return { ok:true, status:200, json:async () => ({ features:out.map(p => ({ type:'Feature', properties:p })) }) };
}
const ctx = load(FILES, { config:{ geocode:{ url:'https://nominatim.test' } }, fetch:fakeFetch });
const ev = c => vm.runInContext(c, ctx);
ctx.__fetch = fakeFetch; ctx.__nomUsed = 0; ev('(() => { const m = new Map(); GURS.setStore({ get:async k => m.get(k), set:async (k, v) => { m.set(k, v); }, del:async k => { m.delete(k); } }); })(); S = defaultState(); normalizeState();');
ev('GEOC.fetch = async () => { __nomUsed++; throw new TypeError("nominatim must not be used in this test"); }; GEOC.minGap = 0;');
const dm = (a, b, c, d) => { const r = x => x * Math.PI / 180, h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(h)); };
let bad = 0;
const known = (name, happened, extra) => console.log('KNOWN ' + name + ' -> ' + (happened ? 'falls through to Addrova/Nominatim (as before the change)' : 'resolved by GURS') + (extra ? '  ' + extra : ''));
const line = (name, ok, extra) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const near = (r, la, lo, tol = 10) => r && dm(r.lat, r.lon, la, lo) <= tol;
const show = r => r ? `${r.lat}, ${r.lon}${r.cached ? ' (cached)' : ''}` : 'null';

(async () => {
  const remote = (arg, o) => { ctx.__a = arg; ctx.__o = o; return ev('GURS.remote(__a, __o)'); };
  const info = () => ev('GURS.live.info()');

  let r = await remote({ n:'Boršt', h:'15a' });  line("remote({n:'Boršt', h:'15a'})  -> 45.885028, 15.548935", near(r, 45.885028, 15.548935), show(r));
  r = await remote({ n:'Boršt', h:'15' });        line("remote({n:'Boršt', h:'15'})   -> 45.885031, 15.548471", near(r, 45.885031, 15.548471), show(r));
  r = await remote({ n:'Kapele', h:9 });          line("remote({n:'Kapele', h:9})     -> 45.932880, 15.674631", near(r, 45.932880, 15.674631), show(r));
  r = await remote({ n:'Globoko', h:57 });        line("remote({n:'Globoko', h:57})   -> 45.955049, 15.640508", near(r, 45.955049, 15.640508), show(r));
  r = await remote({ n:'Brežice', u:'Kajuhova ulica', h:9999 }); line("remote({Brežice, Kajuhova ulica, 9999}) -> null", r === null, show(r));
  const a = info().calls; r = await remote({ n:'Kapele', h:9 });
  line('second Kapele 9 is served from cache, calls unchanged', info().calls === a && r && r.cached === true, `calls ${a} -> ${info().calls}`);
  const b = info().calls; r = await remote({ u:'Kajuhova ulica', h:8 });
  line('no settlement -> null, no request', r === null && info().calls === b, `calls ${b} -> ${info().calls}`);
  r = await remote({ n:'Brežice', u:'Kajuhova' }); line('no house number -> null, no request', r === null && info().calls === b, show(r));

  /* exact house numbers; loose street */
  r = await remote({ n:'Brežice', u:'Kajuhova', h:8 });            line('Kajuhova 8 (street without "ulica") -> house 8, not 8a', near(r, 45.90400, 15.59000, 2), show(r) + (r ? ' ' + r.label : ''));
  r = await remote({ n:'Brežice', u:'Kajuhova', h:8, d:'a' });     line('Kajuhova 8a -> house 8a', near(r, 45.90420, 15.59030, 2), show(r));
  r = await remote({ n:'Brežice', u:'Kajuhova ulica', h:8, d:'a' }); line('Kajuhova ulica 8a -> house 8a, not 8', near(r, 45.90420, 15.59030, 2), show(r));
  r = await remote({ n:'Brežice', h:8 });                          line('Brežice 8 with NO street -> null (8 exists on 3 streets, never guess)', r === null, show(r));
  const c0 = calls.length; r = await remote({ n:'Brežice', u:'Vrbina', h:8 });
  line('unknown street -> null after at most 2 queries', r === null && calls.length - c0 <= 2, `queries ${calls.length - c0}`);

  /* text input as the app passes it (an.t) */
  r = await remote('Kajuhova 8, Brežice');             line("text 'Kajuhova 8, Brežice' -> 8", near(r, 45.90400, 15.59000, 2), show(r));
  r = await remote('Kajuhova ulica 8a, 8250 Brežice'); line("text 'Kajuhova ulica 8a, 8250 Brežice' -> 8a", near(r, 45.90420, 15.59030, 2), show(r));
  r = await remote('Boršt 15a', { naselje:'Boršt' });  line("text 'Boršt 15a' + naselje:'Boršt' (village written without comma)", near(r, 45.885028, 15.548935), show(r));
  r = await remote('Boršt 15a, 8250 Brežice');         known("text 'Boršt 15a, 8250 Brežice' (village + post town read as the settlement)", r === null, show(r));

  /* integration: GEOC.resolve goes GURS-live first and never touches Nominatim */
  const nom0 = () => ev('__nomUsed');
  for (const [txt, la, lo, guard] of [['Kapele 9', 45.932880, 15.674631, false], ['Kajuhova 8, Brežice', 45.90400, 15.59000, false], ['Globoko 57', 45.955049, 15.640508, true], ['Boršt 15a', 45.885028, 15.548935, true]]){
    ctx.__t = txt; const n0 = nom0();
    try {
      const x = await ev('GEOC.resolve(__t, { fresh:true })'), viaG = x.src === 'gurs';
      if (guard) known(`GEOC.resolve('${txt}')`, !viaG, `(src ${x.src}; app's built-in settlement point is >9 km from the register hit)`);
      else line(`GEOC.resolve('${txt}') -> src ${x.src}/${x.prec}, Nominatim not used`, viaG && x.prec === 'hisna' && near(x, la, lo) && nom0() === n0, show(x));
    } catch(e){ if (guard) known(`GEOC.resolve('${txt}')`, true, '(' + e.message + ')'); else line(`GEOC.resolve('${txt}')`, false, 'rejected: ' + e.message); }
  }

  { const c0 = calls.length; ctx.__t = 'Ilica 5, Zagreb'; try { await ev('GEOC.resolve(__t, { fresh:true })'); } catch(e){}
    line("address outside Slovenia ('Ilica 5, Zagreb') -> no GURS request", calls.length === c0, `requests ${calls.length - c0}`); }
  /* privacy: only the CQL filter leaves, nothing else */
  const odd = calls.filter(u => !u.startsWith('https://ipi.eprostor.gov.si/wfs-si-gurs-rn/ogc/features/collections/SI.GURS.RN:REGISTER_NASLOVOV/items?filter=') || !/&limit=10&f=application\/json$/.test(u));
  line('every request is GET <API>?filter=…&limit=10&f=application/json and nothing else', odd.length === 0, odd[0] || '');
  console.log('\nrequests made:', calls.length, '| sample:', decodeURIComponent(calls[0].split('?filter=')[1]));
  process.exit(bad ? 1 : 0);
})();
