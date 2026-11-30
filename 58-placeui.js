/* v2_12_1: točka reševalne postaje, ustanove ali klinike: izbira na zemljevidu in iskanje po naslovu (Nastavitve → Klinike).
   Ročna točka ima vedno prednost pred točko iz OpenStreetMap in pred vgrajeno približno točko in se nikoli ne prepiše.
   Vgrajena ustanova (npr. SB Novo mesto) in postaja: točka se shrani v S.placeGeo (natančnost »rocno«). Lastna ustanova ali klinika: v njen vpis (lat, lon). */
const PLACE_SRC = { rocno:'ročno nastavljena', osm:'najdena v OpenStreetMap', priblizno:'vgrajena približna točka (ni preverjena)', nic:'ni točke' };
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
  if (t.kind === 'poi'){ const p = POIS.find(x => x.n === t.key); return { lat:p.lat, lon:p.lon, src:g ? (g[2] === 'rocno' ? 'rocno' : 'osm') : 'priblizno', prec:g ? g[2] : '' }; }
  const x = S.places[t.i];
  if (hasXYv(x.lat) && hasXYv(x.lon)) return { lat:+x.lat, lon:+x.lon, src:'rocno', prec:'rocno' };
  if (g) return { lat:g[0], lon:g[1], src:'osm', prec:g[2] };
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
  if (rv) rv.disabled = !(cur && (cur.src === 'rocno' || cur.src === 'osm'));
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
    if (!GEOC.enabled()) throw new Error('Iskanje naslovov je izklopljeno (Nastavitve → Izračun). Točko izberi na zemljevidu.');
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
  const chip = g ? (g[2] === 'rocno' ? '<span class="chip ok">točka ročno nastavljena</span>' : `<span class="chip ${g[2] === 'hisna' ? 'ok' : 'warn'}">točka iz OpenStreetMap${g[2] === 'hisna' ? '' : ' (samo ulica)'}</span>`) : '<span class="chip warn">točka ni preverjena</span>';
  const busy = PGEO.info().running;
  return `<div class="card card-pad stack" id="pl-station"><div class="card-head" style="margin:0"><h3>Reševalna postaja (ZD Brežice): izhodišče voženj</h3>${chip}</div>
    <p class="hint" style="margin:0">Od te točke se začne in na njej konča vsaka vožnja v razporedu, na zemljevidu in pri razdaljah. ${g ? '' : 'Vgrajena točka je približna in lahko stoji na napačnem mestu. '}Točko <b>izberi na zemljevidu</b> ali jo poišči po naslovu (po poslovnem registru je sedež ZD Brežice na Černelčevi cesti 8; Urgentni center z NMP je na Černelčevi cesti 17, SB Brežice na 15): če postaja stoji drugje, se dotakni prave točke.</p>
    <div class="row"><button type="button" class="btn primary" data-act="placePick" data-k="${esc(BASE_POI.n)}">Določi točko na zemljevidu</button><button type="button" class="btn" data-act="pgeoOne" data-k="${esc(BASE_POI.n)}" ${busy || !GEOC.enabled() ? 'disabled' : ''}>Poišči po naslovu</button><a class="btn sm ghost" href="${osm}" target="_blank" rel="noopener">Odpri na zemljevidu</a></div></div>`;
}
