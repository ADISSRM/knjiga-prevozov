/* v2_12_1: točka reševalne postaje, ustanove ali klinike: izbira na zemljevidu in iskanje po naslovu (Nastavitve → Klinike).
   Ročna točka ima vedno prednost pred točko iz OpenStreetMap in pred vgrajeno približno točko in se nikoli ne prepiše.
   Vgrajena ustanova (npr. SB Novo mesto) in postaja: točka se shrani v S.placeGeo (natančnost »rocno«). Lastna ustanova ali klinika: v njen vpis (lat, lon). */
const PLACE_SRC = { rocno:'ročno nastavljena', datoteka:'iz datoteke naslovi.json', gurs:'iz registra naslovov (GURS)', addrova:'najdena prek Addrova (GURS)', osm:'najdena v OpenStreetMap', priblizno:'vgrajena približna točka (ni preverjena)', nic:'ni točke' };
const hasXYv = v => v != null && v !== '' && isFinite(+v);
function placeTarget(key){
  const poi = POIS.find(p => p.n === key);
  if (poi) return { kind:'poi', key, name:poi.n, base:poi === BASE_POI, q:poi.pq || poi.gq || poi.n };
  const pl = (S && S.places) || [];
  let i = pl.findIndex(x => !x.parent && x.n === key), clinic = false;
  if (i < 0){ i = pl.findIndex(x => x.parent && x.n && (x.parent + ' – ' + x.n) === key); clinic = i >= 0; }
  if (i < 0) return null;
  const x = pl[i];
  return { kind:'place', i, key, name:clinic ? x.parent + ' – ' + x.n : x.n, base:false, clinic, q:x.addr || x.n };
}
/* Trenutna točka: { lat, lon, src: rocno | osm | priblizno | nic, prec } */
function placeCur(t){
  const g = pgOf(t.key);
  if (t.kind === 'poi'){ const p = POIS.find(x => x.n === t.key); return { lat:p.lat, lon:p.lon, src:g ? geoSrcOf(g) : 'priblizno', prec:g ? g[2] : '' }; }
  const x = S.places[t.i];
  if (hasXYv(x.lat) && hasXYv(x.lon)) return { lat:+x.lat, lon:+x.lon, src:'rocno', prec:'rocno' };
  if (g) return { lat:g[0], lon:g[1], src:geoSrcOf(g), prec:g[2] };
  if (x.parent){ const par = POIS.find(p => p.n === x.parent) || null, pg = pgOf(x.parent); if (par || pg) return { lat:pg ? pg[0] : par.lat, lon:pg ? pg[1] : par.lon, src:'priblizno', prec:'bolnisnica' }; }
  return null;
}
const placeCenter = t => { const c = placeCur(t); return c ? { lat:c.lat, lon:c.lon } : { lat:BASE_POI.lat, lon:BASE_POI.lon }; };
function placeSpec(m){
  const t = placeTarget(m.key), pins = [], cur = t && placeCur(t);
  if (cur) pins.push({ id:'cur', lon:cur.lon, lat:cur.lat, kind:'pu', label:'•', name:'Trenutna točka', html:`<b>Trenutna točka</b><br>${esc(PLACE_SRC[cur.src] || '')}` });
  (m.res || []).forEach((r, i) => pins.push({ id:'r' + i, lon:r.lon, lat:r.lat, kind:'pu', label:String(i + 1), name:'Zadetek ' + (i + 1), color:'#7e22ce', html:`<b>Zadetek ${i + 1}</b><br>${esc(r.disp || '')}<br><span class="mp-t">Izberi ga v seznamu nad zemljevidom.</span>` }));
  if (m.pick) pins.push({ id:'new', lon:m.pick[0], lat:m.pick[1], kind:'do', label:'✓', name:'Nova točka', html:'<b>Nova točka</b><br>Shrani jo spodaj.' });
  return { routes:[], pins, pick:{ cb:placePickAt } };
}
function openPlacePick(key){
  const t = placeTarget(key); if (!t) return;
  delete MAP.views['pp|' + key];
  UI.modal = { type:'placepick', key, pick:null, res:[], q:t.q, status:'', err:false, busy:false };
  renderModal();
}
function placePickAt(lon, lat){
  const m = UI.modal; if (!m || m.type !== 'placepick') return;
  m.pick = [+lon.toFixed(6), +lat.toFixed(6)]; m.status = ''; const v = MAP.views[m.mk]; if (v) v.user = true;
  placeRefresh(m);
}
function placeRefresh(m){
  const host = $('#modal'); if (!host || UI.modal !== m) return;
  const t = placeTarget(m.key); if (!t) return;
  const cur = placeCur(t), st = host.querySelector('[data-role=ppst]'), rs = host.querySelector('[data-role=ppres]');
  if (st){
    let s = m.status || '';
    if (!s){
      if (m.pick) s = `Nova točka je izbrana (${m.pick[1].toFixed(5)}, ${m.pick[0].toFixed(5)}). Shrani jo spodaj.`;
      else s = cur ? `Trenutna točka: ${PLACE_SRC[cur.src]}. Dotakni se zemljevida tam, kjer je prava točka (povečaj s + ali koleščkom), ali poišči naslov zgoraj.` : 'Ustanova še nima točke. Poišči naslov zgoraj ali se dotakni zemljevida.';
      if (!MAP.tilesOn()) s += ' Podlaga zemljevida je izklopljena ali ni dosegljiva: točke ne moreš natančno izbrati; poišči naslov ali vpiši koordinate v tabeli klinik.';
    }
    st.textContent = s; st.classList.toggle('warn', !!m.err);
  }
  if (rs) rs.innerHTML = (m.res || []).map((r, i) => `<button type="button" class="btn sm" data-act="placeUse" data-i="${i}" title="${esc(r.disp || '')}"><span class="chip mono">${i + 1}</span> ${esc((r.disp || '').slice(0, 70))} <span class="dim">· ${esc(GEOC.PREC[r.prec] || '')}</span></button>`).join('');
  const sv = host.querySelector('[data-act="placeSave"]'), rv = host.querySelector('[data-act="placeReset"]');
  if (sv) sv.disabled = !m.pick;
  if (rv) rv.disabled = !(cur && ['rocno', 'osm', 'datoteka', 'gurs', 'addrova'].includes(cur.src));
  MAP.update(m.mk, placeSpec(m));
}
function renderPlacePick(host, m){
  const t = placeTarget(m.key); if (!t){ UI.modal = null; renderModal(); return; }
  const k = m.mk = 'pp|' + m.key;
  if (host.dataset.pk === k && host.querySelector('.imap[data-map="' + k + '"]')){ placeRefresh(m); return; }
  host.dataset.pk = k; host.hidden = false;
  host.innerHTML = `<div class="modal-back" data-act="closeModal"></div><div class="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="mTitle">
    <div class="modal-head"><h3 id="mTitle">Točka: ${esc(t.name)}</h3><button type="button" class="icon-btn" data-act="closeModal" aria-label="Zapri">${IC.x}</button></div>
    <form class="row" data-form="placeSearch" style="flex-wrap:nowrap"><input type="text" name="q" value="${esc(m.q)}" placeholder="Naslov ali ime, npr. Černelčeva cesta 8, Brežice" aria-label="Naslov ali ime za iskanje" autocomplete="off"><button class="btn primary" type="submit">Poišči</button></form>
    <div class="row" data-role="ppres" style="gap:6px"></div>
    ${MAP.html(k, placeSpec(m), { label:'Zemljevid za izbiro točke: ' + t.name })}
    <div class="pickst" data-role="ppst" aria-live="polite"></div>
    <div class="pickbar"><button type="button" class="btn primary" data-act="placeSave" disabled>Shrani točko</button><button type="button" class="btn" data-act="placeReset" disabled>${t.kind === 'poi' ? 'Ponastavi na samodejno' : 'Odstrani ročno točko'}</button><button type="button" class="btn" data-act="closeModal">Zapri</button></div>
    <p class="hint" style="margin:0">Ročno izbrana točka ima prednost pred samodejno najdeno in se ne prepiše. Velja za vse naprave. Iskanje pošlje samo besedilo, ki ga vpišeš zgoraj (OpenStreetMap). Podatki zemljevida: © prispevajoči OpenStreetMap.</p></div>`;
  MAP.mountAll(host);
  placeRefresh(m);
  const inp = host.querySelector('input[name=q]'); if (inp) inp.blur();
}
async function placeSearchGo(q){
  const m = UI.modal; if (!m || m.type !== 'placepick') return;
  q = String(q || '').trim(); if (!q){ m.status = 'Vpiši naslov ali ime.'; m.err = true; placeRefresh(m); return; }
  const t = placeTarget(m.key); if (!t) return;
  m.q = q; m.err = false; m.status = 'Iščem …'; m.res = []; placeRefresh(m);
  try {
    if (!GEOC.enabled() && !GURS.count()) throw new Error('Iskanje naslovov je izklopljeno (Nastavitve → Izračun). Točko izberi na zemljevidu.');
    const list = await GEOC.placeFind(q, placeCenter(t), 150);
    if (UI.modal !== m) return;
    m.res = list; m.status = list.length ? `${list.length} ${list.length === 1 ? 'zadetek' : list.length < 5 ? 'zadetki' : 'zadetkov'}: izberi pravega ali se dotakni zemljevida.` : 'Ni zadetkov. Poskusi z drugim zapisom (npr. »Černelčeva cesta 8, Brežice«) ali se dotakni zemljevida.';
    m.err = !list.length;
    const v = MAP.views[m.mk]; if (v){ v.user = false; v.fitted = false; }
  } catch(e){ if (UI.modal !== m) return; m.status = (e && e.message) || 'Iskanje ni uspelo.'; m.err = true; }
  placeRefresh(m);
}
function placeUse(i){
  const m = UI.modal; if (!m || m.type !== 'placepick') return; const r = (m.res || [])[+i]; if (!r) return;
  m.pick = [r.lon, r.lat]; m.status = ''; m.err = false;
  const v = MAP.views[m.mk]; if (v){ v.lon = r.lon; v.lat = r.lat; v.zoom = Math.max(v.zoom || 0, 17); v.user = true; }
  placeRefresh(m);
}
function placeSave(){
  const m = UI.modal; if (!m || m.type !== 'placepick' || !m.pick) return; const t = placeTarget(m.key); if (!t) return;
  const [lon, lat] = m.pick;
  if (t.kind === 'poi'){ S.placeGeo = S.placeGeo || {}; S.placeGeo[t.key] = [lat, lon, 'rocno', new Date().toISOString(), 'ročno izbrano na zemljevidu']; PGEO.tried.add(t.key); applyPlaceGeo(); }
  else { const x = S.places[t.i]; x.lat = lat; x.lon = lon; }
  audit('ustanova.tocka.nastavljena', {}); save(); UI.modal = null; renderModal(); rerender(); toast('Točka shranjena: razpored in razdalje jo upoštevajo');
}
function placeReset(){
  const m = UI.modal; if (!m || m.type !== 'placepick') return; const t = placeTarget(m.key); if (!t) return;
  if (t.kind === 'poi'){ if (S.placeGeo) delete S.placeGeo[t.key]; PGEO.tried.delete(t.key); applyPlaceGeo(); }
  else { const x = S.places[t.i]; x.lat = ''; x.lon = ''; if (S.placeGeo) delete S.placeGeo[t.key]; PGEO.tried.delete(t.key); }
  audit('ustanova.tocka.ponastavljena', {}); save(); m.pick = null; m.status = 'Točka je ponastavljena (samodejno iskanje jo poišče znova).'; m.err = false; rerender(); placeRefresh(m);
}
/* Kartica postaje (izhodišče vseh voženj): vedno vidna na vrhu zavihka Klinike */
function stationCard(){
  const g = pgOf(BASE_POI.n), osm = `https://www.openstreetmap.org/?mlat=${BASE_POI.lat}&mlon=${BASE_POI.lon}#map=18/${BASE_POI.lat}/${BASE_POI.lon}`;
  const chip = g ? (g[2] === 'rocno' ? '<span class="chip ok">točka ročno nastavljena</span>' : isFileGeo(g) ? `<span class="chip ${g[2] === 'hisna' ? 'ok' : 'warn'}" title="${esc(g[4] || '')}">točka iz naslovi.json${g[2] === 'hisna' ? '' : ' (samo ulica)'}</span>` : isGursGeo(g) || isAddrovaGeo(g) ? `<span class="chip ok" title="${esc(g[4] || '')}">točka iz registra naslovov (GURS)${isAddrovaGeo(g) ? ' prek Addrova' : ''}</span>` : `<span class="chip ${g[2] === 'hisna' ? 'ok' : 'warn'}">točka iz OpenStreetMap${g[2] === 'hisna' ? '' : ' (samo ulica)'}</span>`) : '<span class="chip warn">točka ni preverjena</span>';
  const busy = PGEO.info().running;
  return `<div class="card card-pad stack" id="pl-station"><div class="card-head" style="margin:0"><h3>Reševalna postaja (ZD Brežice): izhodišče voženj</h3>${chip}</div>
    <p class="hint" style="margin:0">Od te točke se začne in na njej konča vsaka vožnja v razporedu, na zemljevidu in pri razdaljah. ${g ? '' : 'Vgrajena točka je približna in lahko stoji na napačnem mestu. '}Točko <b>izberi na zemljevidu</b> ali jo poišči po naslovu (po poslovnem registru je sedež ZD Brežice na Černelčevi cesti 8; Urgentni center z NMP je na Černelčevi cesti 17, SB Brežice na 15): če postaja stoji drugje, se dotakni prave točke.</p>
    <div class="row"><button type="button" class="btn primary" data-act="placePick" data-k="${esc(BASE_POI.n)}">Določi točko na zemljevidu</button><button type="button" class="btn" data-act="pgeoOne" data-k="${esc(BASE_POI.n)}" ${busy || !GEOC.enabled() ? 'disabled' : ''}>Poišči po naslovu</button><a class="btn sm ghost" href="${osm}" target="_blank" rel="noopener">Odpri na zemljevidu</a></div></div>`;
}

/* ---------- naslovi.json na Klinikah (v2_12_2) ----------
   Datoteka naslovi.json = seznam [naslov, lat, lon] (to je tudi oblika, ki jo prenese »Prenesi naslovi.json«). Naložena datoteka se DODA že uvoženim
   naslovom (CSV pod »Naslovi in naselja« jih nadomesti, kot doslej). Naslov ali ime ustanove/klinike, ki se v datoteki ujema, dobi točko iz datoteke
   (natančnost »hisna«, vir v g[4] z oznako PG_FILE); ročna točka ima vedno prednost in se nikoli ne prepiše. Brez omrežja in brez zunanjega iskanja. */
const PG_FILE = 'naslovi.json';
const ADDR_MAX = 40000;
const isFileGeo = g => !!(g && String(g[4] || '').startsWith(PG_FILE));
/* v2_13: točke iz registra naslovov GURS (lokalno: »GURS: …«, prek Addrova: »Addrova (GURS)…«). Lokalna točka GURS je tako kot točka iz datoteke zaščitena pred prepisom z iskanjem po omrežju. */
const PG_GURS = 'GURS: ', PG_ADDROVA = 'Addrova (GURS)';
const isGursGeo = g => !!(g && String(g[4] || '').startsWith(PG_GURS));
const isAddrovaGeo = g => !!(g && String(g[4] || '').startsWith(PG_ADDROVA));
const isProtectedGeo = g => isFileGeo(g) || isGursGeo(g);
const geoSrcOf = g => !g ? '' : g[2] === 'rocno' ? 'rocno' : isFileGeo(g) ? 'datoteka' : isGursGeo(g) ? 'gurs' : isAddrovaGeo(g) ? 'addrova' : 'osm';
/* [lat, lon] ali null; obrnjen vrstni red (lon, lat) se popravi; sprejeto je območje Slovenije z okolico (npr. Zagreb, Gradec, Trst) */
function addrCoord(a, b){
  a = +a; b = +b; if (!isFinite(a) || !isFinite(b)) return null;
  if (a >= 12 && a <= 18 && b >= 44 && b <= 48){ const t = a; a = b; b = t; }
  return a >= 44 && a <= 48 && b >= 12 && b <= 18 ? [+a.toFixed(5), +b.toFixed(5)] : null;
}
function addrObjText(o){
  const g = (...ks) => { for (const k of ks){ const v = o[k]; if (typeof v === 'string' && v.trim()) return v.trim(); if (typeof v === 'number' && /^(hs|housenumber|addr:housenumber|hisna)$/.test(k)) return String(v); } return ''; };
  let t = g('t', 'naslov', 'address', 'addr', 'label', 'title', 'name', 'ime', 'text', 'n');
  if (!t){ const st = g('ulica', 'street', 'addr:street'), hs = g('hs', 'hisna', 'housenumber', 'addr:housenumber'), na = g('naselje', 'city', 'addr:city', 'kraj'); t = (st ? st + (hs ? ' ' + hs : '') : '') + (st && na ? ', ' : '') + na; }
  return t.replace(/\s+/g, ' ').trim().slice(0, 160);
}
/* naslovi.json: [[naslov, lat, lon], …]; sprejme tudi objekte (naslov/lat/lon ali ulica/hs/naselje), GeoJSON točke in varnostno kopijo aplikacije (polje addr) */
function parseAddrJson(text){
  let j; try { j = JSON.parse(String(text).replace(/^﻿/, '')); } catch(e){ return { rows:[], skipped:0, err:'Datoteka ni veljaven JSON. naslovi.json je seznam [naslov, lat, lon].' }; }
  let arr = j;
  if (j && !Array.isArray(j) && typeof j === 'object') arr = [j.features, j.addr, j.naslovi, j.addresses, j.rows, j.data].find(Array.isArray);
  if (!Array.isArray(arr)) return { rows:[], skipped:0, err:'V datoteki ni seznama naslovov (pričakujem [[naslov, lat, lon], …]).' };
  const rows = [], seen = new Set(); let skipped = 0;
  for (const x of arr){
    let t = '', c = null;
    if (Array.isArray(x)){ t = typeof x[0] === 'string' ? x[0].replace(/\s+/g, ' ').trim().slice(0, 160) : ''; c = addrCoord(x[1], x[2]); }
    else if (x && typeof x === 'object'){
      const src = x.properties && typeof x.properties === 'object' ? x.properties : x;
      t = addrObjText(src);
      const gc = x.geometry && x.geometry.type === 'Point' && Array.isArray(x.geometry.coordinates) ? x.geometry.coordinates : null;
      const pick = (...ks) => { for (const k of ks){ for (const o of [x, src]) if (o[k] != null && o[k] !== '') return o[k]; } return null; };
      c = gc ? addrCoord(gc[0], gc[1]) : addrCoord(pick('lat', 'latitude', 'sirina', 'y'), pick('lon', 'lng', 'long', 'longitude', 'dolzina', 'x'));
    }
    if (!t || !c){ skipped++; continue; }
    const k = norm(t); if (seen.has(k)){ continue; } seen.add(k);
    rows.push([t, c[0], c[1]]);
    if (rows.length > ADDR_MAX) return { rows:[], skipped, err:'Preveč naslovov (največ ' + ADDR_MAX + ').' };
  }
  return { rows, skipped, err:rows.length ? '' : 'V datoteki ni naslovov z veljavnimi koordinatami (Slovenija z okolico). Za koordinate D96/TM uporabi CSV.' };
}
/* Doda naslove k že uvoženim (isti naslov: velja novejši). Vrne { all, nu, up, err } */
function mergeAddr(rows){
  let cur = []; try { cur = JSON.parse(store.get('kp.addr') || '[]'); } catch(e){ cur = []; }
  if (!Array.isArray(cur)) cur = [];
  const m = new Map(cur.filter(r => Array.isArray(r) && typeof r[0] === 'string').map(r => [norm(r[0]), r]));
  let nu = 0, up = 0;
  for (const r of rows){ const k = norm(r[0]), o = m.get(k); if (!o) nu++; else if (o[1] !== r[1] || o[2] !== r[2]) up++; m.set(k, r); }
  if (m.size > ADDR_MAX) return { all:[], nu, up, err:'Skupaj bi bilo več kot ' + ADDR_MAX + ' naslovov. Najprej izbriši uvožene naslove (Naslovi in naselja).' };
  return { all:[...m.values()], nu, up, err:'' };
}
const addrKey = s => norm(String(s || '').replace(/\b\d{4}\s+(?=[A-ZČŠŽĆĐ])/g, '').replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' '));
function addrIndex(){
  const full = new Map(), street = new Map();
  for (const a of ADDR.list){
    const k = addrKey(a.t); full.set(k, a);
    const i = k.indexOf(', '), st = i < 0 ? k : k.slice(0, i), city = i < 0 ? '' : k.slice(i + 2);
    if (!street.has(st)) street.set(st, []); street.get(st).push({ a, city });
  }
  return { full, street };
}
/* Točno ujemanje celotnega besedila, sicer enaka ulica in številka (kraj se mora ujemati; brez kraja v iskanju ali datoteki samo, če je zadetek en sam) */
function addrFind(idx, q){
  const k = addrKey(q); if (!k) return null;
  const f = idx.full.get(k); if (f) return f;
  const i = k.indexOf(', '), st = i < 0 ? k : k.slice(0, i), city = i < 0 ? '' : k.slice(i + 2);
  const c = idx.street.get(st); if (!c || !c.length) return null;
  const same = (x, y) => x && y && (x === y || x.includes(y) || y.includes(x));
  const byCity = city ? c.filter(e => same(e.city, city)) : [];
  if (byCity.length === 1) return byCity[0].a;
  if (byCity.length > 1) return null;
  const noCity = c.filter(e => !e.city);
  return c.length === 1 && (noCity.length === 1 || !city) ? c[0].a : null;
}
/* Ustanovam, klinikam in postaji (PGEO.items) dodeli točko iz uvoženih naslovov. o.over: prepiše tudi najdeno točko (ne ročne); o.only: samo en ključ */
function addrToPlaces(o = {}){
  const out = { found:0, items:0 };
  if ((!ADDR.list.length && !(GURS_HOOK.count && GURS_HOOK.count())) || typeof S === 'undefined' || !S) return out;
  const idx = addrIndex(), now = new Date().toISOString();
  let items = PGEO.items();
  /* klinike in lastne ustanove brez vpisanega naslova se ujamejo samo po imenu (zunanje iskanje brez naslova ni mogoče) */
  const have = new Set(items.map(i => i.key)), pl = S.places || [];
  pl.forEach(x => {
    if (!x.n || hasXYv(x.lat)) return;
    const key = x.parent ? x.parent + ' – ' + x.n : x.n;
    if (have.has(key) || (x.parent && !POIS.some(p => p.n === x.parent) && !pl.some(y => !y.parent && y.n === x.parent))) return;
    items.push({ key, q:'' }); have.add(key);
  });
  if (o.only) items = items.filter(i => i.key === o.only);
  out.items = items.length;
  for (const it of items){
    const g = pgOf(it.key);
    if (g && (g[2] === 'rocno' || !o.over)) continue;
    const tail = it.key.indexOf(' – ') >= 0 ? it.key.split(' – ').pop() : '';
    let a = addrFind(idx, it.q), viaName = false;
    if (!a){ a = addrFind(idx, it.key) || (tail ? addrFind(idx, tail) : null); viaName = !!a; }
    if (!a){
      /* v2_13: ni v naslovi.json → register naslovov GURS (lokalno). Točka iz naslovi.json in ročna točka se ne prepišeta; najdena v OSM se. */
      const gh = it.q && !(g && isFileGeo(g)) && GURS_HOOK.lookup ? GURS_HOOK.lookup(it.q) : null;
      if (gh){ S.placeGeo = S.placeGeo || {}; S.placeGeo[it.key] = [gh.lat, gh.lon, 'hisna', now, PG_GURS + gh.label]; PGEO.tried.delete(it.key); out.found++; }
      continue;
    }
    S.placeGeo = S.placeGeo || {};
    S.placeGeo[it.key] = [a.lat, a.lon, (/\d/.test(a.t) || viaName) ? 'hisna' : 'ulica', now, PG_FILE + ': ' + a.t];
    PGEO.tried.delete(it.key); out.found++;
  }
  if (out.found){ applyPlaceGeo(); save(); }
  return out;
}
function importAddrCsv(txt){
  const { rows, err, skipped } = parseCSV(txt); if (err){ UI.addrMsg = { err:true, t:err }; toast(err); rerender(); return; }
  store.set('kp.addr', JSON.stringify(rows)); loadAddr();
  const r = addrToPlaces({ over:true });
  audit('naslovi.uvoz', { vrstic:rows.length, ustanov:r.found, vir:'csv' });
  const m = `Uvoženih ${rows.length} naslovov` + (skipped ? ` (preskočenih ${skipped} izven občine)` : '') + (r.found ? `; točko iz datoteke je dobilo ${r.found} ustanov in klinik` : '');
  UI.addrMsg = { t:m }; toast(m); rerender();
}
async function importAddrFile(f){
  if (!f) return;
  try { if (looksGurs(await f.slice(0, 4096).text())) return importGursFile(f); } catch(e){}   // v2_13: datoteka Registra naslovov (GURS) gre v lokalni indeks (59-gurs.js)
  if (f.size > 12 * 1024 * 1024){ toast('Datoteka je prevelika (največ 12 MB)'); return; }
  let txt = ''; try { txt = (await f.text()).replace(/^﻿/, ''); } catch(e){ toast('Datoteke ni mogoče prebrati'); return; }
  if (!/^\s*[\[{]/.test(txt)) return importAddrCsv(txt);
  const pr = parseAddrJson(txt); if (pr.err){ UI.addrMsg = { err:true, t:pr.err }; toast(pr.err); rerender(); return; }
  const mg = mergeAddr(pr.rows); if (mg.err){ UI.addrMsg = { err:true, t:mg.err }; toast(mg.err); rerender(); return; }
  const json = JSON.stringify(mg.all); store.set('kp.addr', json);
  let kept = true; try { kept = localStorage.getItem('kp.addr') === json; } catch(e){ kept = false; }
  loadAddr();
  const r = addrToPlaces({ over:true });
  audit('naslovi.uvoz', { vrstic:pr.rows.length, ustanov:r.found, vir:'json' });
  const m = `Prebranih ${pr.rows.length} naslovov (${mg.nu} novih, ${mg.up} popravljenih)` + (pr.skipped ? `, preskočenih ${pr.skipped}` : '') + `; točko iz datoteke je dobilo ${r.found} od ${r.items} ustanov in klinik.` + (kept ? '' : ' Pozor: pomnilnik naprave je poln, naslovi veljajo samo do zaprtja strani.');
  UI.addrMsg = { t:m, warn:!kept }; toast(m); rerender();
}
function addrFileCard(){
  const msg = UI.addrMsg, nPg = Object.values((S && S.placeGeo) || {}).filter(isFileGeo).length;
  return `<div class="card card-pad stack" id="pl-addrfile"><div class="card-head" style="margin:0"><h3>Naslovi iz datoteke (naslovi.json)</h3><span class="chip mono">naslovov: ${ADDR.list.length}${SHARED_ADDR.length ? ' (skupnih: ' + SHARED_ADDR.length + ')' : ''}</span>${nPg ? `<span class="chip ok">točk iz datoteke: ${nPg}</span>` : ''}</div>
    <p class="hint" style="margin:0">Naloži <b>naslovi.json</b> (seznam [naslov, lat, lon]; enako obliko ustvari »Prenesi naslovi.json«). Naslovi se <b>dodajo</b> že uvoženim. Ustanova ali klinika, katere naslov ali ime se v datoteki ujema, takoj dobi <b>točko iz datoteke</b> (brez iskanja po spletu); ročno izbrana točka ostane. Točke ustanov se shranijo v skupno bazo in veljajo na vseh napravah; seznam naslovov je samo na tej napravi, če ga ne naložiš na GitHub (glej navodila 11.3).</p>
    <div class="row"><input type="file" id="addrJsonFile" accept=".json,application/json,.csv,text/csv,text/plain" style="max-width:320px" aria-label="Naloži naslovi.json"><button type="button" class="btn sm" data-act="exportAddr">Prenesi naslovi.json</button></div>
    ${msg ? `<p class="hint" style="margin:0" role="status"><span class="chip ${msg.err ? 'bad' : msg.warn ? 'warn' : 'ok'}">${msg.err ? 'napaka' : 'uvoz'}</span> ${esc(msg.t)}</p>` : ''}</div>`;
}
