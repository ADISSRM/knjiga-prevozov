/* =====================================================================
   DOGODKI, PRIJAVA, ZAČETNI PODATKI, ZAGON
   ===================================================================== */
let CREWS_PIN = [];
const isStaffRole = () => !!(ME && (ME.role === 'skrbnik' || ME.role === 'dispecer'));
const STAFF_VIEWS = ['knjiga', 'dan', 'dispecer', 'zivo', 'pacienti', 'posebnosti', 'nastavitve'];
const logoInner = () => `${logoItem('zd')}<i></i>${logoItem('nmp')}`;
/* Pas na prijavi in na vrhu vsake strani na telefonu ima oba logotipa; v stranski vrstici je ZD
   čez širino pasu, znak NMP pa stoji ob imenu aplikacije. */
function fillLogos(){
  ['authLogos', 'pageLogos'].forEach(id => { const el = $('#' + id); if (el) el.innerHTML = logoInner(); });
  const rail = $('#railLogos'); if (rail) rail.innerHTML = logoItem('zd');
  ['railNmp', 'authNmp'].forEach(id => { const el = $('#' + id); if (el) el.innerHTML = logoItem('nmp'); });
}

function render(){
  if (!ME) return;
  setHeader(); renderNav();
  if (isCrew()){ renderCrewApp(); }
  else if (UI.view === 'knjiga') renderMonth();
  else if (UI.view === 'dan') renderDay();
  else if (UI.view === 'dispecer') renderDispatch();
  else if (UI.view === 'zivo') renderLive();
  else if (UI.view === 'pacienti') renderPatients();
  else if (UI.view === 'posebnosti') renderNotices();
  else renderSettings();
  if (UI.modal) renderModal();
  MAP.mountAll(document);
  if (isStaffRole()) PGEO.kick();
}
function rerender(){
  const y = window.scrollY, a = document.activeElement;
  const keep = a && a.id === 'quickIn' ? { v:a.value, s:a.selectionStart } : null;   // hitri vnos: besedilo in kazalec ostaneta, ko se stran osveži
  render(); window.scrollTo(0, y);
  if (keep){ const q = $('#quickIn'); if (q){ if (q !== a){ q.value = keep.v; q.focus(); try { q.setSelectionRange(keep.s, keep.s); } catch(e){} } } }
}
function go(view, push = true){
  if (isCrew()) view = 'moji';
  else if (!STAFF_VIEWS.includes(view)) view = 'knjiga';
  if (UI.view === 'pacienti' && view !== 'pacienti') cleanupEmptyPatient();
  UI.view = view; sgClose();
  if (isStaffRole()){
    if (view === 'dan') ensureRange(addDays(UI.date, -1), addDays(UI.date, 1));
    if (view === 'knjiga') ensureRange(`${UI.month.y}-${pad(UI.month.m + 1)}-01`, `${UI.month.y}-${pad(UI.month.m + 1)}-31`);
    if (view === 'nastavitve') loadRemoteUsers();
  }
  if (push && !isCrew()){ try { if (location.hash !== '#' + view) history.pushState({ v:view }, '', '#' + view); } catch(e){} }
  render(); window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => { const v = (location.hash || '').slice(1); if (ME && isStaffRole() && STAFF_VIEWS.includes(v) && v !== UI.view) go(v, false); });
/* Sistemski gumb »nazaj« (Android, brskalnik): najprej zapre odprto okno, nato se vrne na prejšnji
   zaslon. Prej je aplikacijo takoj zaprl, ker se je zgodovina samo prepisovala (replaceState). */
window.addEventListener('popstate', () => {
  if (UI.modal){ UI.modal = null; renderModal(); if (ME && !isCrew()){ try { history.pushState({ v:UI.view }, '', '#' + UI.view); } catch(e){} } return; }
  const v = (location.hash || '').slice(1);
  if (ME && isStaffRole() && STAFF_VIEWS.includes(v) && v !== UI.view) go(v, false);
});

/* ---------- Izvedba akcij ---------- */
const dutyList = date => (S.duty[date] = S.duty[date] || []);
function addDuty(date, name, team, izm){
  const list = dutyList(date); if (list.some(d => norm(d.name) === norm(name))) return false;
  const standby = isStandby(date);
  const tm = standby ? 'pripravljenost' : (team || 'redna');
  const nV = list.filter(d => d.team === tm && d.role !== 'spremljevalec' && !isHelperRole(d.role)).length, nE = list.filter(d => d.team === tm && d.role === 'spremljevalec').length;
  const st = S.staff.find(s => norm(s.name) === norm(name));
  list.push({ id:uid(), name:name.trim(), staffId:st ? st.id : '', team: standby ? 'pripravljenost' : (team || 'redna'), role: (tm === 'NN' || tm === 'pripravljenost') && nV > nE ? 'spremljevalec' : 'voznik', izm:(S.shifts || []).some(x => x.id === (izm || (st && st.izm))) ? (izm || st.izm) : '', from:'', to:'', ot:0, vehicleId:'' });
  return true;
}
function setPath(path, el){
  const parts = path.split('.'); let obj = S;
  for (let i = 0; i < parts.length - 1; i++){ obj = obj[parts[i]]; if (obj == null) return; }
  const key = parts[parts.length - 1];
  let val;
  if (el.dataset.bool) val = el.checked;
  else if (el.dataset.num){ val = parseFloat(el.value); if (!isFinite(val)) return; if (val < 0) val = 0; }
  else val = el.value;
  obj[key] = val;
  if (/^vehicles\.\d+\.(sede|leze|utila|skupaj)$/.test(path)){ // največ ne sme biti manj kot običajno
    const v = obj; ['sede', 'leze', 'utila', 'skupaj'].forEach(k => { if ((+v[k + 'Max'] || 0) < (+v[k] || 0)) v[k + 'Max'] = +v[k] || 0; });
  }
  save();
}
function onRideField(el){
  const art = el.closest('[data-ride]'); if (!art) return;
  const date = art.dataset.date, hit = rideById(date, art.dataset.ride); if (!hit) return;
  const r = hit.r, f = el.dataset.f;
  if (f === 'done'){ r.done = el.checked; r.doneAt = r.done ? new Date().toISOString() : ''; if (!r.done) r.doneBy = ''; else { const p = r.nalogId && patientById(r.patientId); const n = p && (p.naloge || []).find(x => x.id === r.nalogId); if (n && n.vrsta === 'enkratna' && !n.porabljen){ n.porabljen = date; } } }
  else if (f === 'odpovedano'){ r.odpovedano = el.checked; if (el.checked){ r.prevStatus = r.status; r.status = 'preklicana'; } else { r.status = r.prevStatus || 'nova'; r.prevStatus = ''; } }
  else if (f === 'stayOn'){ r.stayTouched = true; r.stayAuto = false; r.stay = el.checked ? (+r.stay > 0 ? +r.stay : (poiStay(geo(r.to)) || +S.settings.stayDef || 45)) : 0; }
  else if (f === 'stay'){ r.stayTouched = true; r.stayAuto = false; r.stay = Math.max(0, Math.min(480, parseInt(el.value, 10) || 0)); }
  else if (el.type === 'checkbox') r[f] = el.checked;
  else r[f] = el.value;
  save();
  if (art.classList.contains('box')) refreshBox(art);
  /* Odpoved/preklic prevoza mora voznik videti takoj (brez ročne ponovne objave). */
  if (f === 'odpovedano') syncCrewDay(date);
  return { r, f };
}

/* ---------- Naslovi: CSV (WGS84 ali D96/TM), pretvorba koordinat ---------- */
/* d96ToWgs84() je v 59-gurs.js (skupna pretvorba za CSV in register naslovov GURS) */
function parseCSV(text){
  const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim());
  if (lines.length < 2) return { rows:[], err:'Datoteka je prazna.' };
  const delim = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ';' : ',';
  const split = l => { const out = []; let cur = '', q = false; for (const ch of l){ if (ch === '"') q = !q; else if (ch === delim && !q){ out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(s => s.trim()); };
  const head = split(lines[0]).map(norm);
  const find = re => head.findIndex(h => re.test(h));
  const iU = find(/ulic|street|^ul_|ulica/), iH = find(/^hs$|hisn|^hs_|stevilk|number|^hn$/), iD = find(/^hd$|dodatek|suffix/), iN = find(/naselj|^na_|city|place|kraj/), iO = find(/obcin|^ob_/);
  const iLa = find(/^lat|^y_wgs|sirina/), iLo = find(/^lon|^lng|^x_wgs|dolzina/), iE = find(/^e$|^e_d96|^x$|^e_/), iNn = find(/^n$|^n_d96|^y$|^n_/);
  const geo84 = iLa >= 0 && iLo >= 0, d96 = !geo84 && iE >= 0 && iNn >= 0;
  if (!geo84 && !d96 || iN < 0) return { rows:[], err:'Manjkajo stolpci: naselje in koordinate (lat, lon ali E, N v D96/TM).' };
  const rows = []; let skipped = 0;
  for (let i = 1; i < lines.length && rows.length < 25000; i++){
    const c = split(lines[i]);
    if (iO >= 0 && c[iO] && !/brezic/.test(norm(c[iO]))){ skipped++; continue; }
    let lat, lon;
    if (geo84){ lat = parseFloat((c[iLa] || '').replace(',', '.')); lon = parseFloat((c[iLo] || '').replace(',', '.')); }
    else { const E = parseFloat((c[iE] || '').replace(',', '.')), N = parseFloat((c[iNn] || '').replace(',', '.')); if (!isFinite(E) || !isFinite(N)) continue; ({ lat, lon } = d96ToWgs84(E, N)); }
    if (!isFinite(lat) || !isFinite(lon)) continue;
    if (lat < 45.78 || lat > 46.08 || lon < 15.3 || lon > 15.95){ skipped++; continue; }   // izven okolice Občine Brežice
    const street = iU >= 0 ? c[iU] : '', num = ((iH >= 0 ? c[iH] : '') + (iD >= 0 ? (c[iD] || '') : '')).trim(), nas = c[iN] || '';
    const t = (street ? street + ' ' + num : nas + ' ' + num).trim() + (street && nas ? ', ' + nas : '');
    rows.push([t, +lat.toFixed(5), +lon.toFixed(5)]);
  }
  return { rows, skipped, err:rows.length ? '' : 'Ni naslovov znotraj okolice Občine Brežice. Preveri stolpce in koordinate.' };
}
function removeDemo(){
  const dutyDates = Object.keys(S.duty).filter(d => S.duty[d].some(x => x.demo));
  Object.keys(S.rides).forEach(d => { S.rides[d] = S.rides[d].map(r => r.demo ? blankRide() : r); });
  S.staff = S.staff.filter(s => !s.demo); S.patients = S.patients.filter(p => !p.demo);
  dutyDates.forEach(d => { S.duty[d] = S.duty[d].filter(x => !x.demo); if (!S.duty[d].length) delete S.duty[d]; if (S.crewBook[d]) delete S.crewBook[d]; });
  if (BACKEND !== 'firebase'){ USERS = USERS.filter(u => !u.demo); saveUsers(); }
  save();
}

/* ---------- Klik ---------- */
const armBtn = (el, label, ms = 3500) => { el.dataset.arm = '1'; el.dataset.old = el.innerHTML; el.textContent = label; setTimeout(() => { if (el.isConnected && el.dataset.arm){ el.removeAttribute('data-arm'); el.innerHTML = el.dataset.old; } }, ms); };
document.addEventListener('click', async e => {
  const t = e.target;
  if (!t.closest('#suggest') && !t.closest('[data-suggest]')) sgClose();
  $$('details.menu[open]').forEach(d => { if (!d.contains(t) || (t.closest('[data-act]') && !t.closest('summary'))) d.open = false; });
  const sgb = t.closest('#suggest button'); if (sgb){ sgPick(+sgb.dataset.i); return; }
  const nav = t.closest('[data-nav]'); if (nav){ if (nav.dataset.live) UI.lDate = nav.dataset.live; UI.modal = null; go(nav.dataset.nav); return; }
  const el = t.closest('[data-act]'); if (!el) return;
  const a = el.dataset.act, date = el.dataset.date;
  switch (a){
    case 'openDay': UI.date = date; go('dan'); break;
    case 'monthPrev': UI.month.m--; if (UI.month.m < 0){ UI.month.m = 11; UI.month.y--; } ensureRange(`${UI.month.y}-${pad(UI.month.m + 1)}-01`, `${UI.month.y}-${pad(UI.month.m + 1)}-31`); render(); break;
    case 'monthNext': UI.month.m++; if (UI.month.m > 11){ UI.month.m = 0; UI.month.y++; } ensureRange(`${UI.month.y}-${pad(UI.month.m + 1)}-01`, `${UI.month.y}-${pad(UI.month.m + 1)}-31`); render(); break;
    case 'printMonth': printMonth(); break;
    case 'bkOpen': bkOpen(); break;
    case 'bsOpen': bsOpen(); break;
    case 'bsApply': bsApply(); break;
    case 'bsJump': bsJump(); break;
    case 'bsBack': bsBack(); break;
    case 'bsCancel': bsCancel(); break;
    case 'bsRetry': bsRetry(); break;
    case 'bsCloudTest': bsCloudTest(); break;
    case 'bsManual': bsManual(); break;
    case 'bsAddRow': bsAddRow(); break;
    case 'bsZoom': bsZoom(); break;
    case 'bsConfirm': bsConfirm(el.dataset.key); break;
    case 'bsUnblank': bsUnblank(el.dataset.key); break;
    case 'bsSug': bsSug(el); break;
    case 'chkOk': { const art = el.closest('[data-ride]'); const hit = art && rideById(art.dataset.date, art.dataset.ride); if (hit){ hit.r.chk = ''; save(); audit('knjiga.preverjeno', { dan:art.dataset.date, nr:hit.nr }); rerender(); toast(`Prevoz ${hit.nr} potrjen`); } break; }
    case 'bkPrint': bkPrint(); break;
    case 'bkTab': bkTab(); break;
    case 'bkPg': bkGoto(UI.modal, (UI.modal && UI.modal.pg || 1) + (parseInt(el.dataset.d, 10) || 0)); break;
    case 'bkList': printMonth(); break;
    case 'monthToday': { const d = new Date(); UI.month = { y:d.getFullYear(), m:d.getMonth() }; render(); break; }
    case 'dayPrev': UI.date = addDays(UI.date, -1); ensureRange(addDays(UI.date, -1), addDays(UI.date, 1)); render(); break;
    case 'dayNext': UI.date = addDays(UI.date, 1); ensureRange(addDays(UI.date, -1), addDays(UI.date, 1)); render(); break;
    case 'dayToday': UI.date = todayStr(); render(); break;
    case 'dayTomorrow': UI.date = addDays(todayStr(), 1); render(); break;
    case 'filter': UI.filter = el.dataset.k; $$('[data-act=filter]').forEach(b => b.setAttribute('aria-pressed', String(b === el))); applyFilter(); break;
    case 'openRide': {
      const art = el.closest('[data-ride]'); if (!art) break; const id = art.dataset.ride, was = UI.openRide === id;
      UI.openRide = was ? '' : id; rerender();
      if (!was){ const nb = $(`[data-ride="${id}"]`); if (nb){ nb.scrollIntoView({ block:'nearest' }); const nm = $('[data-f=name]', nb); if (nm && !(rideById(UI.date, id).r.name || '').trim()) nm.focus(); } }
      break; }
    case 'closeRide': UI.openRide = ''; rerender(); break;
    case 'newRide': {
      const a2 = ensureDay(UI.date); let r = a2.find(x => !isFilled(x));
      if (!r){ addSlots(UI.date, 5); r = ensureDay(UI.date).find(x => !isFilled(x)); }
      UI.openRide = r.id; UI.filter = 'vsi'; UI.q = ''; rerender();
      const nb = $(`[data-ride="${r.id}"]`); if (nb){ nb.scrollIntoView({ block:'center' }); const nm = $('[data-f=name]', nb); if (nm) nm.focus(); }
      break; }
    case 'kmRecalc': {
      const art = el.closest('[data-ride]'); if (!art) break; el.disabled = true; el.textContent = 'Računam …';
      const r = await KM.ensure(art.dataset.date, art.dataset.ride, { force:true });
      if (r) toast(`Kilometrina: ${KM.fmtKm(r.km)} km (${KM.SRC[r.kmSrc] || ''})`); else { const nb = $(`[data-ride="${art.dataset.ride}"]`); if (nb) refreshKm(nb); }
      break; }
    case 'kmDay': {
      if (!KM.can()){ toast('Izračun kilometrine je izklopljen: vklopi iskanje naslovov in dejanske ceste (Nastavitve → Izračun)'); break; }
      el.disabled = true; toast('Računam kilometrino …'); const n = await KM.day(UI.date, { force:true }); toast(n ? `Kilometrina preračunana za ${n} prevozov` : 'Ni prevozov za izračun'); rerender(); break; }
    case 'pickPt': { const art = el.closest('[data-ride]'); if (art) openPick(art.dataset.date, art.dataset.ride); break; }
    case 'pickSide': { const m = UI.modal; if (!m || m.type !== 'pick' || m.side === el.dataset.s) break; UI.modal = { type:'pick', date:m.date, id:m.id, side:el.dataset.s }; renderModal(); pickLoad(UI.modal); break; }
    case 'pickSave': {
      const m = UI.modal; if (!m || m.type !== 'pick' || !m.pick) break;
      const txt = pickText(m); if (!txt) break; el.disabled = true;
      GEOC.setFix(txt, m.pick[1], m.pick[0]); audit('naslov.tocka.popravljena', {}); KM.refix(txt);
      const r = await KM.ensure(m.date, m.id, { force:true }); UI.modal = null; renderModal(); rerender();
      toast(r ? `Točka shranjena. Kilometrina: ${KM.fmtKm(r.km)} km` : 'Točka shranjena'); break; }
    case 'pickClear': {
      const m = UI.modal; if (!m || m.type !== 'pick') break; const txt = pickText(m); if (!txt || !GEOC.clearFix(txt)) break;
      audit('naslov.tocka.odstranjena', {}); KM.refix(txt); await KM.ensure(m.date, m.id, { force:true }); const m2 = { type:'pick', date:m.date, id:m.id, side:m.side }; UI.modal = m2; renderModal(); pickLoad(m2); rerender(); break; }
    case 'kmReport': UI.kmRep = !UI.kmRep; render(); break;
    case 'kmMonth': {
      if (!KM.can()){ toast('Izračun kilometrine je izklopljen: vklopi iskanje naslovov in dejanske ceste (Nastavitve → Izračun)'); break; }
      el.disabled = true; const { y, m } = UI.month, n = daysInMonth(y, m); let cnt = 0;
      for (let d = 1; d <= n; d++){ const dt = `${y}-${pad(m + 1)}-${pad(d)}`; el.textContent = `Računam … ${d}/${n}`; cnt += await KM.day(dt).catch(() => 0); }
      toast(cnt ? `Izračunano: ${cnt} prevozov` : 'Vsi prevozi imajo že kilometrino'); rerender(); break; }
    case 'kmCsv': {
      const { y, m } = UI.month, withNames = el.dataset.names === '1'; if (withNames) audit('km.csv.z.imeni', { mesec:`${y}-${pad(m + 1)}` });
      const u = URL.createObjectURL(new Blob(['\ufeff' + KM.csv(y, m, withNames)], { type:'text/csv;charset=utf-8' })); const l = document.createElement('a'); l.href = u; l.download = `kilometrina-${y}-${pad(m + 1)}.csv`; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); break; }
    case 'diaTerm': { const p = patientById(el.dataset.id); if (p && p.dt){ p.dt.t = el.dataset.t; save(); rerender(); } break; }
    case 'diaDay': { const p = patientById(el.dataset.id); if (p && p.dt){ const d = +el.dataset.d, set = new Set(p.dt.d || []); if (set.has(d)) set.delete(d); else set.add(d); p.dt.d = [...set].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)); save(); rerender(); } break; }
    case 'diaDel': { const p = patientById(el.dataset.id); if (p){ p.dt = null; save(); rerender(); toast('Pacient ni več na seznamu dialize. Obstoječi vpisi v knjigi ostanejo.'); } break; }
    case 'addPlace': { const clinic = el.dataset.k === 'clinic'; S.places.push({ id:uid(), parent:clinic ? 'UKC Ljubljana' : '', n:'', al:[], addr:'', lat:null, lon:null, stay:clinic ? 45 : null, extra:null }); save(); rerender(); const ins = $$('[data-pl$="|n"]'); const last = ins.find(i => i.dataset.pl.startsWith((S.places.length - 1) + '|')); if (last){ last.scrollIntoView({ block:'center' }); last.focus(); } break; }
    case 'delPlace': { const pl = S.places[+el.dataset.i]; if (!pl) break; if (el.dataset.arm){ S.places.splice(+el.dataset.i, 1); save(); rerender(); } else armBtn(el, 'Potrdi'); break; }
    case 'gkeySave': { const v = ($('#gkey').value || '').trim(); if (!/^[A-Za-z0-9_\-]{20,}$/.test(v)){ toast('Ključ ni videti veljaven (vsaj 20 znakov: črke, številke, - in _)'); break; } store.set('kp.gkey', v); GOOGLE.clear(); UI.gTest = null; audit('google.kljuc.shranjen', {}); toast('Ključ shranjen na tej napravi'); rerender(); break; }
    case 'gursExport': {
      if (!GURS.count()){ toast('Register naslovov ni uvožen'); break; }
      const u = URL.createObjectURL(new Blob([JSON.stringify(GURS.exportJson())], { type:'application/json' })); const l = document.createElement('a'); l.href = u; l.download = 'gurs.json'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); break;
    }
    case 'gursClear': { await GURS.clear(); UI.gursMsg = { t:'Uvoženi register naslovov je izbrisan iz te naprave.' }; PLAN_CACHE.clear(); audit('gurs.izbris', {}); rerender(); toast('Register naslovov izbrisan iz te naprave'); break; }
    case 'gkeyClear': store.del('kp.gkey'); GOOGLE.forget(); UI.gTest = null; audit('google.kljuc.odstranjen', {}); toast('Ključ odstranjen s te naprave'); rerender(); break;
    case 'nsOpen': nsOpen(); break;
    case 'nsParse': { const m = UI.modal; if (m && m.type === 'nscan'){ nsSetText(m, m.text); renderModal(); } break; }
    case 'nsBack': { const m = UI.modal; if (m && m.type === 'nscan'){ m.step = 'in'; m.err = ''; m.manual = false; renderModal(); } break; }
    case 'nsManual': { const m = UI.modal; if (m && m.type === 'nscan'){ m.manual = true; m.f = Object.assign({ mode:m.f.mode, vrsta:m.f.vrsta }, m.f); m.raw = m.raw || ''; m.match = null; m.usePid = ''; m.step = 'review'; m.err = ''; renderModal(); } break; }
    case 'nsRetry': nsRetry(); break;
    case 'nsTest': nsTest(); break;
    case 'nsZoom': { const m = UI.modal; if (m && m.type === 'nscan'){ m.zoom = !m.zoom; renderModal(); } break; }
    case 'nsReport': { const m = UI.modal; if (m && m.type === 'nscan' && m.rep) copyText(m.rep, 'Poročilo kopirano'); break; }
    case 'nsSave': nsSave(); break;
    case 'npOpen': npOpen(el.dataset.pid, el.dataset.id); break;
    case 'npPrint': npPrintGroup(el.dataset.k); break;
    case 'npDone': npDone(); break;
    case 'npCalib': NP.printCalib(el.dataset.p === 'b' ? 'b' : 'f'); break;
    case 'geoTest': { UI.geoTest = { running:true }; rerender(); UI.geoTest = await GEOC.test(); audit('naslovi.preizkus', { uspeh:!!UI.geoTest.ok }); rerender(); break; }
    case 'gTest': { UI.gTest = { running:true }; rerender(); UI.gTest = await GOOGLE.test(); audit('google.preizkus', { uspeh:!!UI.gTest.ok }); rerender(); break; }
    case 'loadDia': { const n = loadDialysis(UI.date); if (n && KM.auto()) KM.day(UI.date).catch(() => {}); toast(n ? `Dodanih ${n} dializnih prevozov` : 'Dializni pacienti so že v knjigi ali jih ni v bazi'); rerender(); break; }
    case 'addSlots': addSlots(UI.date, 5); rerender(); toast('Dodanih 5 polj'); break;
    case 'gotoDisp': UI.dDate = date; go('dispecer'); break;
    case 'mode': { const art = el.closest('[data-ride]'); const hit = rideById(art.dataset.date, art.dataset.ride); if (hit){ hit.r.mode = el.dataset.mode; save(); refreshBox(art); } break; }
    case 'clearRide': {
      if (el.dataset.arm){ const art = el.closest('[data-ride]'); const a2 = ensureDay(art.dataset.date); const i = a2.findIndex(r => r.id === art.dataset.ride); if (i >= 0){ a2[i] = blankRide(); if (UI.openRide === art.dataset.ride) UI.openRide = ''; save(); syncCrewDay(art.dataset.date); rerender(); toast(`Prevoz ${i + 1} počiščen`); } }
      else armBtn(el, 'Potrdi: počisti');
      break; }
    case 'savePat': { const art = el.closest('[data-ride]'); const p = savePatientFromRide(art.dataset.date, art.dataset.ride); if (p){ toast('Pacient shranjen v bazo'); rerender(); } else toast('Najprej vpiši ime pacienta'); break; }
    case 'rideView': { const art = el.closest('[data-ride]'); const hit = rideById(art.dataset.date, art.dataset.ride); if (hit) openPreview(`Prevoz št. ${hit.nr}`, rideVariants(art.dataset.date, hit.r, hit.nr)); break; }
    case 'openPatient': { if (UI.pid !== el.dataset.id) cleanupEmptyPatient(); UI.pid = el.dataset.id; UI.nid = ''; if (UI.view !== 'pacienti') go('pacienti'); else { render(); window.scrollTo(0, 0); } break; }
    case 'newPatient': { cleanupEmptyPatient(); const p = blankPatient({ color:nextColor() }); S.patients.push(p); UI.pid = p.id; UI.nid = ''; save(); render(); const n = $('#pf-name'); if (n) n.focus(); break; }
    case 'pBack': cleanupEmptyPatient(); UI.pid = ''; UI.nid = ''; render(); break;
    case 'pf': UI.pf = el.dataset.k; render(); break;
    case 'pfAlerts': UI.pf = 'opozorila'; UI.pid = ''; go('pacienti'); break;
    case 'pMode': { const p = patientById(UI.pid); if (p){ p.mode = el.dataset.mode; save(); $$('[data-act=pMode]').forEach(b => b.setAttribute('aria-pressed', String(b === el))); refreshPatientList(); } break; }
    case 'pColor': { const p = patientById(UI.pid); if (p){ p.color = +el.dataset.c; save(); rerender(); } break; }
    case 'delPatient': { if (el.dataset.arm){ removePatient(el.dataset.id); UI.pid = ''; render(); toast('Pacient izbrisan'); } else armBtn(el, 'Potrdi brisanje'); break; }
    case 'addNalog': { const p = patientById(UI.pid); if (!p) break; const n = blankNalog(el.dataset.v); n.od = p.addr || ''; n.mode = p.mode; n.zdravnikVrsta = 'osebni'; if (p.dt && el.dataset.v === 'letna'){ n.razlog = 'Dializa'; n.do = 'Dializni center Krško'; } p.naloge = p.naloge || []; p.naloge.push(n); UI.nid = n.id; audit('nalog.dodan', { pid:p.id, vrsta:n.vrsta }); save(); render(); break; }
    case 'editNalog': { UI.nid = UI.nid === el.dataset.id ? '' : el.dataset.id; render(); break; }
    case 'previewNalog': { const p = patientById(UI.pid), n = p && (p.naloge || []).find(x => x.id === el.dataset.id); if (p && n){ audit('nalog.predogled', { pid:p.id }); openPreview(`${NALOG_VRSTE[n.vrsta].l} nalog · ${p.name}`, nalogVariants(p, n)); } break; }
    case 'renewNalog': { const p = patientById(UI.pid), n = p && (p.naloge || []).find(x => x.id === el.dataset.id); if (!p || !n) break; const from = addDays(n.veljaDo, 1); const m = { ...clone(n), id:uid(), veljaOd:from, veljaDo:defaultValidTo(n.vrsta, from), auto:true, stevilka:'', preklican:false, porabljen:'', created:new Date().toISOString() }; p.naloge.push(m); UI.nid = m.id; audit('nalog.podaljsan', { pid:p.id }); save(); render(); toast('Nov nalog je pripravljen. Vpiši številko in preveri datume.'); break; }
    case 'usedNalog': { const p = patientById(UI.pid), n = p && (p.naloge || []).find(x => x.id === el.dataset.id); if (n){ n.porabljen = n.porabljen ? '' : todayStr(); save(); render(); } break; }
    case 'cancelNalog': { const p = patientById(UI.pid), n = p && (p.naloge || []).find(x => x.id === el.dataset.id); if (n){ n.preklican = !n.preklican; audit('nalog.preklic', { pid:p.id, preklican:n.preklican }); save(); render(); } break; }
    case 'delNalog': { if (el.dataset.arm){ const p = patientById(UI.pid); if (p){ p.naloge = p.naloge.filter(x => x.id !== el.dataset.id); Object.values(S.rides).forEach(arr => arr.forEach(r => { if (r.nalogId === el.dataset.id) r.nalogId = ''; })); audit('nalog.izbrisan', { pid:p.id }); save(); render(); } } else armBtn(el, 'Potrdi'); break; }
    case 'closeModal': if (UI.modal && UI.modal.type === 'nscan') nsRelease(UI.modal); UI.modal = null; renderModal(); break;
    case 'pvVariant': UI.modal.idx = +el.dataset.i; renderModal(); break;
    case 'copyVariant': copyText(UI.modal.variants[UI.modal.idx].text, 'Kopirano'); break;
    case 'copyLine': copyText(UI.modal.variants[UI.modal.idx].text.split('\n')[+el.dataset.i], 'Vrstica kopirana'); break;
    case 'dDate': UI.dDate = date; render(); break;
    case 'lDate': UI.lDate = date; render(); break;
    case 'dayMode': { const d = UI.dDate; S.dayRules[d] = { ...(S.dayRules[d] || {}), mode:el.dataset.k }; audit('pravila.dan', { datum:d, nacin:el.dataset.k }); save(); rerender(); break; }
    case 'crewsAll': { const op = el.dataset.open === '1'; document.querySelectorAll('details.crewcard').forEach(d => { d.open = op; }); break; }
    case 'dayRelayOn': { const d = UI.dDate, rr = S.dayRules[d] = S.dayRules[d] || {}; rr.relay = true; audit('pravila.dan', { datum:d, predaja:true }); save(); rerender(); break; }
    case 'dayModeReset': { const rr = S.dayRules[UI.dDate]; if (rr){ delete rr.mode; if (!Object.keys(rr).length) delete S.dayRules[UI.dDate]; } save(); rerender(); break; }
    case 'ruleMode': { S.rules.mode = el.dataset.k; audit('pravila.privzeto', { nacin:el.dataset.k }); save(); render(); break; }
    case 'publish': {
      el.disabled = true; const r = await publishDay(date).catch(err => ({ ok:false, msg:String(err && err.message || err) })); el.disabled = false;
      if (r.ok) toast(`Objavljeno: ${r.runs} posadk, ${r.rides} prevozov` + (r.noAccount.length ? `. Brez računa: ${r.noAccount.join(', ')}` : '')); else toast(r.msg || 'Objava ni uspela');
      rerender(); break; }
    case 'reassign': { const hit = rideById(date, el.dataset.id); if (hit){ hit.r.status = 'nova'; hit.r.pin = ''; hit.r.runKey = ''; save(); toast('Prevoz je vrnjen v razpored. Objavi razpored znova.'); rerender(); } break; }
    case 'toggleStaffDummy': break;
    case 'toggleStaff': { const s = S.staff.find(x => x.id === el.dataset.id); if (!s) break; const list = dutyList(UI.dDate); const i = list.findIndex(d => norm(d.name) === norm(s.name)); if (i >= 0) list.splice(i, 1); else addDuty(UI.dDate, s.name, s.team, s.izm); save(); rerender(); break; }
    case 'setIzm': { const d = dutyList(UI.dDate)[+el.dataset.i]; if (d){ d.izm = el.dataset.v || ''; save(); rerender(); } break; }
    case 'delShift': { const x = S.shifts[+el.dataset.i]; if (x && !SHIFT_SEED.some(y => y.id === x.id)){ S.shifts.splice(+el.dataset.i, 1); Object.values(S.duty).forEach(l => (l || []).forEach(d => { if (d.izm === x.id) d.izm = ''; })); S.staff.forEach(s => { if (s.izm === x.id) s.izm = ''; }); save(); rerender(); } break; }
    case 'placePick': openPlacePick(el.dataset.k); break;
    case 'placeUse': placeUse(el.dataset.i); break;
    case 'placeSave': placeSave(); break;
    case 'placeReset': placeReset(); break;
    case 'pgeoOne': PGEO.run({ only:el.dataset.k }).then(() => { const g = pgOf(el.dataset.k); toast(g ? 'Točka najdena: preveri jo na zemljevidu' : 'Naslova ni bilo mogoče najti: izberi točko na zemljevidu'); rerender(); }); rerender(); break;
    case 'dayMapRetry': { DAYMAP.fail.clear(); DAYMAP.tries = 0; DAYMAP.tag = ''; try { ROUTE.retry(); } catch(e){} loadDayPaths(UI.dDate, true); break; }
    case 'rmDuty': dutyList(UI.dDate).splice(+el.dataset.i, 1); save(); rerender(); break;
    case 'copyDuty': { const prev = S.duty[addDays(UI.dDate, -1)] || []; if (!prev.length){ toast('Prejšnji dan nima vpisanega osebja'); break; } let n = 0; prev.forEach(d => { if (addDuty(UI.dDate, d.name, d.team === 'pripravljenost' ? 'redna' : d.team, d.izm)) n++; }); save(); rerender(); toast(n ? `Kopiranih ${n} zaposlenih` : 'Vsi so že vpisani'); break; }
    case 'copyPlan': copyText(planText(UI.dDate), 'Razpored kopiran'); break;
    case 'applyReview': applyReview(); break;
    case 'pgeoRun': PGEO.run({ force:el.dataset.force === '1' }); rerender(); break;
    case 'pgeoClear': PGEO.clear(el.dataset.k); rerender(); break;
    case 'copyNotifyAll': copyText(notifyText(UI.dDate), 'Obvestila kopirana'); break;
    case 'copyNotifyTodo': copyText(notifyText(UI.dDate, x => !x.notified || x.changed), 'Obvestila kopirana'); break;
    case 'copyNotify': { const x = readyInfo(UI.dDate).find(i => i.r.id === el.dataset.ride); if (x) copyText(notifyMsg(UI.dDate, x), 'Obvestilo kopirano'); break; }
    case 'addStaffDuty': { const s = S.staff.find(x => norm(x.name) === norm(el.dataset.name)); if (addDuty(UI.dDate, el.dataset.name, s && s.team)){ save(); rerender(); toast('Dodan na delo: ' + el.dataset.name); } break; }
    case 'closeNotice': { const n = S.notices.find(x => x.id === el.dataset.id); if (n){ n.closed = true; if (!n.to || n.to > todayStr()) n.to = todayStr(); save(); render(); } break; }
    case 'delNotice': S.notices = S.notices.filter(x => x.id !== el.dataset.id); save(); render(); break;
    case 'setTab': UI.setTab = el.dataset.k; if (UI.setTab === 'varnost') loadAudit(); if (UI.setTab === 'uporabniki') loadRemoteUsers(); render(); break;
    case 'addVeh': S.vehicles.push({ id:uid(), name:'Novo vozilo', reg:'', vrsta:'osebno', fn:'vse', tip:'sanitetno', ns:'redna', sede:3, leze:0, utila:0, skupaj:3, sedeMax:3, lezeMax:0, utilaMax:0, skupajMax:3, aktiv:true }); save(); rerender(); break;
    case 'delVeh': { const v = S.vehicles[+el.dataset.i]; if (!v) break; if (el.dataset.arm){ S.vehicles.splice(+el.dataset.i, 1); save(); rerender(); } else { el.dataset.arm = '1'; el.classList.add('danger'); el.style.width = 'auto'; el.style.padding = '0 8px'; el.textContent = 'Potrdi'; } break; }
    case 'delStaff': S.staff.splice(+el.dataset.i, 1); save(); rerender(); break;
    case 'exportAddr': {
      let rows = []; try { rows = JSON.parse(store.get('kp.addr') || '[]'); } catch(e){}
      if (!rows.length){ toast('Ni uvoženih naslovov za prenos'); break; }
      const u = URL.createObjectURL(new Blob([JSON.stringify(rows)], { type:'application/json' })); const l = document.createElement('a'); l.href = u; l.download = 'naslovi.json'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); audit('naslovi.izvoz', { vrstic:rows.length }); break; }
    case 'routeRetry': ROUTE.retry(); toast('Ponovni poskus prenosa cestnih podatkov'); rerender(); break;
    case 'routeTest': { if (!isAdmin()) break; UI.routeTest = { running:true }; rerender(); UI.routeTest = await ROUTE.test(); audit('cestni.podatki.preizkus', { uspeh:!!UI.routeTest.ok }); rerender(); break; }
    case 'routeWarm': {
      if (!isAdmin() || (UI.routeWarm && UI.routeWarm.running)) break;
      UI.routeWarm = { running:true, done:0, total:0 }; rerender();
      try { const n = await ROUTE.warm((d, t) => { UI.routeWarm.done = d; UI.routeWarm.total = t; const c = $('#routeProg'); if (c) c.textContent = `Prenos … ${d}/${t}`; }); UI.routeWarm = { msg:`Preneseno: ${n} novih relacij.` }; audit('cestni.podatki.prenos', { relacij:n }); }
      catch(err){ UI.routeWarm = { err:true, msg:'Prenos ni uspel: ' + String((err && err.message) || err) }; }
      rerender(); break; }
    case 'routeExport': {
      if (!isAdmin()) break;
      const o = ROUTE.exportShared(), tot = o.pts.length * (o.pts.length - 1);
      if (!tot || o.missing >= tot){ toast('Ni cestnih podatkov za izvoz. Najprej klikni »Predpripravi vse relacije«.'); break; }
      const u = URL.createObjectURL(new Blob([JSON.stringify(o)], { type:'application/json' })); const l = document.createElement('a'); l.href = u; l.download = 'razdalje.json'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000);
      audit('razdalje.izvoz', { tock:o.pts.length, manjka:o.missing }); toast(o.missing ? `Prenesena je datoteka razdalje.json (manjka ${o.missing} relacij). Naloži jo v mapo s config.js.` : 'Prenesena je datoteka razdalje.json. Naloži jo v isto mapo kot config.js.'); break; }
    case 'routeClear': if (!isAdmin()) break; ROUTE.clear(); UI.routeTest = null; UI.routeWarm = null; UI.maps = {}; rerender(); toast('Predpomnilnik cestnih podatkov izbrisan'); break;
    case 'tripMap': {
      const key = el.dataset.trip;
      if (UI.maps[key]){ delete UI.maps[key]; rerender(); break; }
      let hit = null; computePlan(UI.dDate).crews.forEach(c => c.trips.forEach(t => { if (tripKey(c, t) === key) hit = t; }));
      if (!hit) break;
      if (!ROUTE.enabled()){ UI.maps[key] = 'err:cestni podatki so izklopljeni'; rerender(); break; }
      UI.maps[key] = 'load'; rerender();
      try { await ROUTE.path(tripWaypoints(hit)); if (UI.maps[key]) UI.maps[key] = 'ok'; } catch(err){ if (UI.maps[key]) UI.maps[key] = 'err:' + String((err && err.message) || err).slice(0, 80); }
      if (UI.maps[key]) rerender();
      break; }
    case 'noteChip': {
      const art = el.closest('[data-ride]'); const hit = art && rideById(art.dataset.date, art.dataset.ride); if (!hit) break;
      const parts = String(hit.r.note || '').split(/\s*;\s*/).filter(Boolean), t = el.dataset.t, i = parts.findIndex(x => norm(x) === norm(t));
      if (i >= 0) parts.splice(i, 1); else parts.push(t);
      hit.r.note = parts.join('; '); save();
      el.setAttribute('aria-pressed', String(i < 0)); const ni = $('[data-f=note]', art); if (ni) ni.value = hit.r.note;
      refreshBox(art); break; }
    case 'repeatRide': {
      const art = el.closest('[data-ride]'); if (!art) break;
      const res = repeatRide(art.dataset.date, art.dataset.ride, el.dataset.how);
      toast(res.n ? `Prevoz dodan za ${res.n} ${res.n === 1 ? 'dan' : 'dni'}: ${res.dates.map(fmtShort).join(', ')}` : res.tried ? 'Prevoz je na teh dneh že vpisan' : 'Ni delovnih dni za ponovitev'); rerender(); break; }
    case 'copyOpen': { const src = prevDayWithRides(UI.date); ensureRange(src, UI.date); UI.copy = { src, sel:new Set(filledRides(src).filter(x => !x.r.odpovedano).map(x => x.r.id)) }; rerender(); break; }
    case 'copyClose': UI.copy = null; rerender(); break;
    case 'copyStep': { const src = addDays(UI.copy.src, +el.dataset.d); ensureRange(src, UI.date); UI.copy = { src, sel:new Set(filledRides(src).filter(x => !x.r.odpovedano).map(x => x.r.id)) }; rerender(); break; }
    case 'copyAll': UI.copy.sel = new Set(filledRides(UI.copy.src).filter(x => !x.r.odpovedano).map(x => x.r.id)); rerender(); break;
    case 'copyNone': UI.copy.sel = new Set(); rerender(); break;
    case 'copyDo': {
      if (!UI.copy || !UI.copy.sel.size) break;
      const res = copyRides(UI.copy.src, UI.date, [...UI.copy.sel]);
      filledRides(UI.date).forEach(({ r }) => { if (r.from && r.to && !r.km && KM.auto()) KM.schedule(UI.date, r.id); });
      UI.copy = null; rerender(); toast(res.n ? `Kopiranih prevozov: ${res.n}${res.skipped ? ' (' + res.skipped + ' že vpisanih preskočenih)' : ''}` : 'Vsi izbrani prevozi so že vpisani'); break; }
    case 'printDay': printDay(UI.date); break;
    case 'stopFocus': MAP.focus(el.dataset.mapkey, el.dataset.mapid); break;
    case 'dayMapCrew': { const h = UI.dayHide || (UI.dayHide = {}); h[el.dataset.veh] = !h[el.dataset.veh]; rerender(); break; }
    case 'mapTiles': store.set('kp.map.tiles', MAP.tilesOn() ? 'off' : 'on'); rerender(); break;
    case 'clearAddr': store.del('kp.addr'); loadAddr(); rerender(); toast('Uvoženi naslovi izbrisani'); break;
    case 'clearLearned': S.addrBook = []; save(); rerender(); toast('Naučeni naslovi izbrisani'); break;
    case 'delUser': { const u = USERS.find(x => x.id === el.dataset.id); USERS = USERS.filter(x => x.id !== el.dataset.id); S.staff.forEach(s => { if (s.userId === el.dataset.id) s.userId = ''; }); saveUsers(); audit('uporabnik.izbrisan', { uporabnik:u && u.username }); save(); rerender(); break; }
    case 'reloadUsers': await loadRemoteUsers(); rerender(); break;
    case 'notifOn': await NOTIF.ask(); break;
    case 'notifOff': NOTIF.savePref({ on:false }); toast('Obvestila izklopljena'); scheduleRender(); break;
    case 'pushTest': await NOTIF.serverTest(); break;
    case 'notifTest': { const ok = await NOTIF.send('Preizkusno obvestilo', 'Obvestila delujejo. Tako boš obveščen ob objavi ali spremembi razporeda.', 'preizkus'); if (!ok) toast('Obvestila niso vklopljena (dovoli jih v brskalniku).'); break; }
    case 'crewToPosadka': {
      if (!isAdmin()) break;
      const todo = BACKEND === 'firebase' ? USERS_REMOTE.filter(u => isCrewRole(u.role) && u.role !== 'posadka') : USERS.filter(u => isCrewRole(u.role) && u.role !== 'posadka');
      if (!todo.length){ toast('Vsi računi posadke so že »posadka«'); break; }
      for (const u of todo){
        if (BACKEND === 'firebase') await DB.patch('users/' + u.id, { set:{ role:'posadka' }, del:[], n:1 });
        else u.role = 'posadka';
      }
      if (BACKEND !== 'firebase') saveUsers();
      audit('uporabnik.vloga', { vloga:'posadka', stevilo:todo.length });
      if (BACKEND === 'firebase') await loadRemoteUsers();
      rerender(); toast(`Spremenjenih računov: ${todo.length}`);
      break;
    }
    case 'selfTest': { UI.selfTest = { running:true }; rerender(); const results = await runSelfTest(); UI.selfTest = { running:false, results, at:Date.now() }; audit('varnostni.preizkus', { neuspesnih:results.filter(r => r.pass === false).length }); rerender(); break; }
    case 'loadAudit': await loadAudit(); break;
    case 'rmLogo': store.del('kp.logo.' + el.dataset.k); fillLogos(); rerender(); break;
    case 'exportData': {
      if (!isAdmin()) break;
      let days = null;   // v načinu Firebase izvozimo VSE dneve iz baze (ne samo naloženega obdobja)
      if (BACKEND === 'firebase'){ try { days = {}; (await DB.list('days')).forEach(x => { days[x.id] = x.data; }); } catch(err){ days = null; toast('Opozorilo: vsi dnevi niso bili preneseni, izvoz vsebuje le naloženo obdobje.'); } }
      const json = JSON.stringify({ app:'knjiga-prevozov', version:2, state:S, addr:ADDR.list.map(x => [x.t, x.lat, x.lon]), ...(days ? { days } : {}) });
      $('#dataBox').value = json.length < 1500000 ? json : ''; audit('podatki.izvoz', { dni:days ? Object.keys(days).length : 0 });
      try { const b = new Blob([json], { type:'application/json' }); const u = URL.createObjectURL(b); const l = document.createElement('a'); l.href = u; l.download = `knjiga-prevozov-${todayStr()}.json`; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); } catch(err){}
      if (json.length < 1500000) copyText(json, 'Izvoz kopiran v odložišče'); else toast('Izvoz shranjen kot datoteka (prevelik za odložišče)'); break; }
    case 'importData': {
      if (!isAdmin()) break;
      try {
        const o = JSON.parse($('#dataBox').value); if (!o.state || !Array.isArray(o.state.vehicles)) throw new Error('bad');
        const def = defaultState(); S = mergeDefaults(o.state, def); normalizeState();
        if (Array.isArray(o.addr)) store.set('kp.addr', JSON.stringify(o.addr));
        if (BACKEND === 'firebase' && o.days && typeof o.days === 'object'){ for (const [d, doc] of Object.entries(o.days)){ if (/^\d{4}-\d{2}-\d{2}$/.test(d)) await DB.set('days/' + d, doc); } }
        SY.snap = {}; loadAddr(); PLAN_CACHE.clear(); rev++; audit('podatki.uvoz', { verzija:o.version || 1 }); await flush().catch(() => {}); toast('Podatki uvoženi'); rerender();
      } catch(err){ toast('Uvoz ni uspel: datoteka ni veljavna kopija'); } break; }
    case 'rmDemo': removeDemo(); rerender(); toast('Primeri odstranjeni'); break;
    case 'loadDemo': {
      if (!isAdmin()) break;
      if (hasDemo()){ toast('Primeri so že naloženi. Najprej jih odstrani, če jih želiš znova.'); break; }
      el.disabled = true;
      await seedDemo(null, { users: BACKEND !== 'firebase' });   // v skupni bazi računov ne ustvarjamo (prijava gre prek Firebase)
      save(); rerender();
      toast(BACKEND === 'firebase' ? 'Primeri naloženi. Račune za posadko ustvari v Firebase konzoli.' : 'Primeri naloženi: pacienti, posadke in prevozi za danes in jutri');
      break; }
    case 'wipe': {
      if (BACKEND === 'firebase' || !isAdmin()) break;
      if (el.dataset.arm){ DB.wipe(); const keep = S.settings; S = defaultState(); S.settings = keep; SY.snap = {}; PLAN_CACHE.clear(); rev++; save(); rerender(); toast('Podatki izbrisani'); }
      else { el.dataset.arm = '1'; el.textContent = 'Klikni še enkrat za potrditev'; setTimeout(() => { if (el.isConnected){ el.removeAttribute('data-arm'); el.textContent = 'Izbriši vse podatke'; } }, 6000); }
      break; }
    // ----- posadka -----
    case 'cDate': UI.cDate = date; render(); break;
    case 'crewStep': { el.disabled = true; const ok = await sendStatus(UI.cDate, el.dataset.ride, el.dataset.st); if (ok) toast(`${STATUSI[el.dataset.st].s} ob ${timeOf(new Date().toISOString())}`); el.disabled = false; break; }
    case 'crewNoHome': { if (el.dataset.arm){ el.disabled = true; await sendStatus(UI.cDate, el.dataset.ride, 'ni_doma', { note:'Pacienta ni na naslovu' }); toast('Dispečer je obveščen'); } else armBtn(el, 'Potrdi: ni na naslovu'); break; }
    case 'crewDecline': { const inp = $(`[data-cnote="${el.dataset.ride}"]`); el.disabled = true; await sendStatus(UI.cDate, el.dataset.ride, 'odklonjena', { note:inp ? inp.value.trim() || 'Brez razloga' : '' }); toast('Dispečer je obveščen'); break; }
    case 'crewFix': {
      const inp = $(`[data-cfix="${el.dataset.ride}"]`); if (!inp || !inp.value) break;
      const doc = CREW.docs[UI.cDate]; const st = crewRideState(doc.runKey, el.dataset.ride); if (!st.last) break;
      const iso = new Date(`${UI.cDate}T${inp.value}:00`).toISOString();
      await sendStatus(UI.cDate, el.dataset.ride, st.last.status, { t:iso, corr:true }); toast('Ura popravljena'); break; }
  }
});

/* ---------- Vnos ---------- */
function setPf(el){
  const p = patientById(UI.pid); if (!p) return;
  const k = el.dataset.pf; p[k] = el.value;
  if (k === 'name' || k === 'phone' || k === 'addr') refreshPatientList();
  save();
}
function refreshPatientList(){
  const p = patientById(UI.pid); const rows = $('.prows'); if (!rows) return;
  const all = S.patients.slice().sort((a, b) => a.name.localeCompare(b.name, 'sl')).filter(patientMatches);
  rows.innerHTML = all.map(q => { const sm = patientNalogSummary(q); return `<button type="button" class="prow ${q.color >= 0 ? 'pc' + q.color : ''}" data-act="openPatient" data-id="${q.id}" aria-current="${UI.pid === q.id}">${avatarP(q)}<span class="pr-main"><b>${esc(q.name || '(brez imena)')}</b><span class="hint">${esc(q.addr || 'brez naslova')}${q.phone ? ' · ' + esc(q.phone) : ''}</span></span><span class="pr-side">${q.dt ? `<span class="chip">${DIA_TERMS[q.dt.t] ? 'dializa' : ''}</span>` : ''}${sm.n ? nalogChip(sm.n) : '<span class="chip">brez naloga</span>'}</span></button>`; }).join('') || '<div class="empty-state">Ni pacientov za ta filter.</div>';
  const h = $('.pdetail h3'); if (h && p) h.textContent = p.name || 'Nov pacient';
}
const lastNalogAudit = {};
function setNf(el){
  const p = patientById(UI.pid); const card = el.closest('[data-nalog]'); if (!p || !card) return;
  const n = (p.naloge || []).find(x => x.id === card.dataset.nalog); if (!n) return;
  const k = el.dataset.nf; n[k] = el.value;
  if (k === 'vrsta' || k === 'veljaOd'){ if (n.auto){ n.veljaDo = defaultValidTo(n.vrsta, n.veljaOd); const d = $('#nf-veljaDo', card); if (d) d.value = n.veljaDo; } }
  if (k === 'veljaDo'){ n.auto = false; }
  const head = $('.ncard-head', card), sum = $('.ncard-sum', card), hint = $('.nform-hint', card), pv = $('[data-act=previewNalog]', card);
  const tmp = document.createElement('div'); tmp.innerHTML = nalogCardHTML(p, n);
  if (head) head.innerHTML = $('.ncard-head', tmp).innerHTML; if (sum) sum.innerHTML = $('.ncard-sum', tmp).innerHTML; if (hint) hint.innerHTML = $('.nform-hint', tmp).innerHTML;
  if (pv) pv.disabled = missingNalog(n).length > 0;
  card.className = 'ncard ' + nalogState(n).tone;
  if (k === 'od' || k === 'do') learnAddress(el.value);
  const t = Date.now(); if (!lastNalogAudit[n.id] || t - lastNalogAudit[n.id] > 60000){ lastNalogAudit[n.id] = t; audit('nalog.spremenjen', { pid:p.id }); }
  save();
}
document.addEventListener('input', e => {
  const el = e.target;
  if (el.matches('[data-suggest]') && document.activeElement === el) sgOpen(el);
  if (el.dataset.f && el.type !== 'checkbox' && el.tagName !== 'SELECT') onRideField(el);
  if (el.dataset.pf && el.tagName !== 'SELECT') setPf(el);
  if (el.dataset.nf && el.tagName !== 'SELECT' && el.type !== 'date') setNf(el);
  if (el.id === 'dayNote'){ S.dayNote[UI.dDate] = el.value; if (!el.value) delete S.dayNote[UI.dDate]; save(); }
  if (el.id === 'quickIn'){ const pv = $('#quickPrev'); if (pv) pv.innerHTML = el.value.trim() ? (quickPreview(parseQuick(el.value)) || 'Vpiši ime, naslov ali cilj') : QUICK_HELP; }
  if (el.id === 'rideSearch'){ UI.q = el.value; applyFilter(); }
  if (el.id === 'patSearch'){ UI.pq = el.value; refreshPatientList(); }
});
/* Ustanova/klinika: samodejno čakanje na pregled; po spremembi naslovov novi izračun kilometrine */
function afterAddressChange(date, r, f){
  if (f === 'to'){
    const g = geo(r.to || ''), clinic = g.kind === 'poi' && g.poi && g.poi.clinic && rideDir(r) === 'to';
    if (clinic && !(+r.stay > 0) && !r.stayTouched){ r.stay = poiStay(g); r.stayAuto = true; save(); }
    else if (!clinic && r.stayAuto){ r.stay = 0; r.stayAuto = false; save(); }
  }
  KM.schedule(date, r.id);
}
document.addEventListener('change', async e => {
  const el = e.target;
  if (el.dataset && el.dataset.copy && UI.copy){ if (el.checked) UI.copy.sel.add(el.dataset.copy); else UI.copy.sel.delete(el.dataset.copy); rerender(); return; }
  if (el.id === 'copySrc' && UI.copy && el.value){ const src = el.value; ensureRange(src, UI.date); UI.copy = { src, sel:new Set(filledRides(src).filter(x => !x.r.odpovedano).map(x => x.r.id)) }; rerender(); return; }
  if (el.dataset.km === 'manual'){
    const art = el.closest('[data-ride]'); if (!art) return;
    KM.setManual(art.dataset.date, art.dataset.ride, el.value);
    if (!el.value.trim()) KM.ensure(art.dataset.date, art.dataset.ride, { force:true }).catch(() => {});
    refreshKm(art); const kb = $('[data-role=km]', art); if (kb) kb.innerHTML = kmBoxHTML(rideById(art.dataset.date, art.dataset.ride).r); return;
  }
  if (el.dataset.pl){
    const [i, k] = el.dataset.pl.split('|'), p = S.places[+i]; if (!p) return;
    const v = el.value.trim(), num = x => { const n = parseFloat(String(x).replace(',', '.')); return (x === '' || !isFinite(n)) ? null : n; };
    if (k === 'al') p.al = v ? v.split(',').map(x => x.trim()).filter(Boolean) : [];
    else if (k === 'stay' || k === 'extra') p[k] = num(v) == null ? null : Math.max(0, num(v));
    else if (k === 'lat' || k === 'lon') p[k] = num(v);
    else p[k] = v;
    save(); if (k === 'parent') rerender(); return;
  }
  if (el.dataset.f){
    const res = onRideField(el);
    if (res && (res.f === 'from' || res.f === 'to') && el.value.trim()) learnAddress(el.value);
    if (res && (res.f === 'from' || res.f === 'to')){ const art = el.closest('[data-ride]'), dt = art && art.dataset.date; if (dt) afterAddressChange(dt, res.r, res.f); if (art && art.classList.contains('box')) refreshBox(art); }
    if (res && ['from', 'to', 'time', 'mode', 'stay', 'stayOn'].includes(res.f)){ const art = el.closest('.box'); if (art){ if (res.f === 'stay' || res.f === 'stayOn') KM.schedule(art.dataset.date, res.r.id); refreshAssign(art); } }
    if (res && (res.f === 'odpovedano' || ((res.f === 'done' || res.f === 'nalogId' || res.f === 'exc') && (el.closest('.dispatch') || res.f === 'nalogId')))) rerender();
    return;
  }
  if (el.dataset.pf){ setPf(el); return; }
  if (el.dataset.nf){ setNf(el); return; }
  if (el.dataset.crew){ const [date, vid] = el.dataset.crew.split('|'); const book = S.crewBook[date] = S.crewBook[date] || {}; const cell = book[vid] = book[vid] || { text:'', manual:false }; cell.text = el.value; cell.manual = el.value.trim() !== ''; el.classList.toggle('auto', false); save(); return; }
  if (el.dataset.duty){ const i = +el.closest('[data-di]').dataset.di; const d = dutyList(UI.dDate)[i]; if (d){ d[el.dataset.duty] = el.dataset.duty === 'ot' ? (+el.value || 0) : el.value; save(); rerender(); } return; }
  if (el.dataset.act === 'dayRelay'){ const d = UI.dDate, rr = S.dayRules[d] = S.dayRules[d] || {}; if (el.checked) rr.relay = true; else delete rr.relay; if (!Object.keys(rr).length) delete S.dayRules[d]; audit('pravila.dan', { datum:d, predaja:el.checked }); save(); rerender(); return; }
  if (el.dataset.act === 'daySplit'){ const d = UI.dDate, rr = S.dayRules[d] = S.dayRules[d] || {}; if (el.checked) rr.split = true; else delete rr.split; if (!Object.keys(rr).length) delete S.dayRules[d]; audit('pravila.dan', { datum:d, razdelitev:el.checked }); save(); rerender(); return; }
  if (el.dataset.act === 'vehToggle'){ const list = S.vehOff[UI.dDate] = S.vehOff[UI.dDate] || []; const i = list.indexOf(el.dataset.id); if (el.checked && i >= 0) list.splice(i, 1); if (!el.checked && i < 0) list.push(el.dataset.id); save(); rerender(); return; }
  if (el.dataset.act === 'pin'){ const rid = String(el.dataset.ride).replace(/:ret$/, ''), hit = rideById(UI.dDate, rid); if (hit){ if (!el.value){ hit.r.pin = ''; save(); rerender(); } else { openReview(UI.dDate, rid, el.value); rerender(); } } return; }
  if (el.dataset.act === 'notifyDone'){ setNotified(el.dataset.ride, el.dataset.ready, el.checked); return; }
  if (el.dataset.coord){ const [i, k] = el.dataset.coord.split('|').map(Number); const s = SETTLEMENTS[i]; const row = el.closest('tr'); const ins = $$('input', row); const lat = parseFloat(ins[0].value), lon = parseFloat(ins[1].value); if (!isFinite(lat) || !isFinite(lon)) return; if (lat === s.lat && lon === s.lon) delete S.coordOv[s.n]; else S.coordOv[s.n] = [lat, lon]; row.lastElementChild.innerHTML = S.coordOv[s.n] ? '<span class="chip accent">spremenjeno</span>' : ''; save(); return; }
  if (el.dataset.urole){ try { await DB.patch('users/' + el.dataset.urole, { set:{ role:el.value }, del:[], n:1 }); audit('uporabnik.vloga', { uid:el.dataset.urole, vloga:el.value }); toast('Vloga spremenjena'); } catch(err){ toast('Ni uspelo: ' + (err.code || err.message)); } loadRemoteUsers(); return; }
  if (el.dataset.uactive){ try { await DB.patch('users/' + el.dataset.uactive, { set:{ active:el.checked }, del:[], n:1 }); audit('uporabnik.aktiven', { uid:el.dataset.uactive, aktiven:el.checked }); toast(el.checked ? 'Račun aktiviran' : 'Račun onemogočen'); } catch(err){ toast('Ni uspelo: ' + (err.code || err.message)); } loadRemoteUsers(); return; }
  if (el.dataset.path){ setPath(el.dataset.path, el); if (/^staff\.\d+\.userId$/.test(el.dataset.path)) audit('zaposleni.racun', {}); return; }
  if (el.dataset.logoFile){
    const f = el.files[0]; if (!f) return;
    if (f.size > 400 * 1024){ toast('Datoteka je prevelika (največ 400 KB)'); el.value = ''; return; }
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(f.type)){ toast('Dovoljeni so PNG, JPEG, WebP in SVG'); el.value = ''; return; }
    const rd = new FileReader(); rd.onload = () => { store.set('kp.logo.' + el.dataset.logoFile, String(rd.result)); fillLogos(); rerender(); toast('Logotip naložen'); }; rd.readAsDataURL(f); return;
  }
  if (el.id === 'dayPick' && el.value){ UI.date = el.value; ensureRange(addDays(UI.date, -1), addDays(UI.date, 1)); render(); return; }
  if (el.id === 'dispPick' && el.value){ UI.dDate = el.value; render(); return; }
  if (el.id === 'gursFile' && el.files[0]){ const f = el.files[0]; el.value = ''; await importGursFile(f); return; }
  if (el.id === 'gursObc'){ try { store.set('kp.gursObc', el.value); } catch(e){} return; }
  if ((el.id === 'csvFile' || el.id === 'addrJsonFile') && el.files[0]){ const f = el.files[0]; el.value = ''; await importAddrFile(f); return; }
  if (el.id === 'jsonFile' && el.files[0]){ $('#dataBox').value = await el.files[0].text(); toast('Datoteka prebrana. Klikni »Uvozi podatke«.'); }
});
document.addEventListener('focusin', e => { if (e.target.matches && e.target.matches('[data-suggest]')) sgOpen(e.target); });
/* Ko se z imena pacienta premakneš naprej in ime natančno ustreza pacientu v bazi, se pacient poveže samodejno */
document.addEventListener('focusout', e => {
  const el = e.target; if (!(el.dataset && el.dataset.f === 'name')) return;
  const art = el.closest('[data-ride]'); if (!art) return;
  const hit = rideById(art.dataset.date, art.dataset.ride); if (!hit || hit.r.patientId || !hit.r.name.trim()) return;
  const p = S.patients.find(x => norm(x.name) === norm(hit.r.name)); if (!p) return;
  const next = e.relatedTarget; applyPatientToRide(art.dataset.date, art.dataset.ride, p.id); rerender();
  if (next && next.id){ const n2 = document.getElementById(next.id); if (n2) n2.focus(); }
});
document.addEventListener('mousedown', e => { if (e.target.closest('#suggest')) e.preventDefault(); });
/* Seznam predlogov se zapre, ko fokus zapusti polje (Tab, klik drugam), da ne zakriva polj pod njim */
document.addEventListener('focusout', e => { if (e.target.matches && e.target.matches('[data-suggest]')) setTimeout(() => { const a = document.activeElement; if (!(a && a.matches && a.matches('[data-suggest]'))) sgClose(); }, 120); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && UI.modal){ UI.modal = null; renderModal(); return; }
  if (e.key === 'Tab' && UI.modal){ const f = $$('#modal button'); if (f.length){ const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); } } }
  if (!sg.input) return;
  const n = sg.items.length;
  if (e.key === 'ArrowDown'){ e.preventDefault(); sg.idx = (sg.idx + 1) % n; sgRender(); }
  else if (e.key === 'ArrowUp'){ e.preventDefault(); sg.idx = (sg.idx - 1 + n) % n; sgRender(); }
  else if (e.key === 'Enter' && sg.idx >= 0){ e.preventDefault(); sgPick(sg.idx); }
  else if (e.key === 'Escape' || e.key === 'Tab') sgClose();
});
window.addEventListener('scroll', () => { if (sg.input) sgRender(); }, { passive:true });
window.addEventListener('resize', () => { if (sg.input) sgRender(); });

/* ---------- Obrazci ---------- */
const AUTH_ERR = { 'auth/invalid-credential':'Napačno uporabniško ime ali geslo.', 'auth/wrong-password':'Napačno uporabniško ime ali geslo.', 'auth/user-not-found':'Napačno uporabniško ime ali geslo.', 'auth/invalid-email':'Neveljavno uporabniško ime.', 'auth/too-many-requests':'Preveč poskusov. Počakaj nekaj minut in poskusi znova.', 'auth/network-request-failed':'Ni povezave z internetom.', 'auth/user-disabled':'Račun je onemogočen.',
  'auth/operation-not-allowed':'V Firebase je prijava z e-pošto in geslom izklopljena: Authentication → Sign-in method → Email/Password → Enable (razdelek 2.4).',
  'auth/configuration-not-found':'Authentication v tem Firebase projektu še ni vključen: Authentication → Get started (razdelek 2.4).',
  'auth/unauthorized-domain':'Ta naslov strani ni dovoljen v Firebase: Authentication → Settings → Authorized domains → dodaj naslov (razdelek 5.2).',
  'auth/invalid-api-key':'API ključ v config.js ni veljaven (apiKey).',
  'auth/internal-error':'Notranja napaka Firebase: preveri apiKey in omejitve ključa (5.3) in da je Authentication vključen.' };
/* »Preveri povezavo«: korak za korakom pove, kje se prijava ustavi (config → program → Authentication → baza) */
async function fbCheck(){
  const box = $('#fbCheckOut'); if (!box) return;
  const rows = []; const show = () => { box.innerHTML = rows.map(r => `<div class="fbc ${r.ok === true ? 'ok' : r.ok === false ? 'bad' : 'wait'}"><b>${r.ok === true ? '✓' : r.ok === false ? '✗' : '…'} ${esc(r.t)}</b>${r.d ? `<br><span>${esc(r.d)}</span>` : ''}</div>`).join(''); };
  const add = (ok, t, d) => { const r = { ok, t, d:d || '' }; rows.push(r); show(); return r; };
  const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code:'timeout' })), ms))]);
  const f = KPC.firebase || {};
  add(!CFG_BROKEN && !fbMissing().length, 'config.js', LOCAL_WHY || `projekt »${f.projectId}«, domena prijave »${f.authDomain}«, računi: ${FB_USER_DOMAINS.map(d => '…@' + d).join(' ali ')}`);
  add(!!(DB && DB.auth), 'Program Firebase je naložen', DB && DB.auth ? '' : 'Program ni naložen: preveri internet ali blokado www.gstatic.com.');
  if (!(DB && DB.auth)) return;
  const a = add(null, 'Authentication (račun, prijava z e-pošto in geslom)');
  try { await timeout(DB.AU.signInWithEmailAndPassword(DB.auth, `preverjanje-povezave@${FB_USER_DOMAIN}`, 'neveljavno-geslo-0000'), 15000); a.ok = true; a.d = 'Odgovor je prišel.'; }
  catch(e){
    const c = String((e && e.code) || '');
    if (/^auth\/(invalid-credential|wrong-password|user-not-found|invalid-email)$/.test(c)){ a.ok = true; a.d = 'Deluje: Email/Password je vključen, API ključ je veljaven (poskusna prijava je bila pričakovano zavrnjena).'; }
    else { a.ok = false; a.d = authErrText(e, FB_USER_DOMAIN) + (c ? ' [' + c + ']' : ''); }
  }
  show();
  const d = add(null, 'Baza Firestore');
  try { await timeout(DB.get('users/preverjanje'), 15000); d.ok = false; d.d = 'Baza odgovarja, vendar pravila dovoljujejo branje brez prijave: objavi firestore.rules (razdelek 3).'; }
  catch(e){
    const c = String((e && e.code) || '');
    if (c === 'permission-denied'){ d.ok = true; d.d = 'Baza odgovarja in zavrača nepooblaščen dostop, kot mora.'; }
    else { d.ok = false; d.d = c === 'timeout' || c === 'unavailable' ? 'Baza ne odgovarja (internet, blokada googleapis.com ali baza ni ustvarjena: razdelek 2.3).' : `Napaka baze [${c || 'neznana'}]: ` + (c === 'not-found' || c === 'failed-precondition' ? 'baza Firestore še ni ustvarjena (razdelek 2.3).' : 'preveri razdelka 2.3 in 3.'); }
  }
  show();
  add(rows.every(r => r.ok === true), rows.every(r => r.ok === true) ? 'Povezava je v redu' : 'Odpravi prvo rdečo točko in preveri znova', rows.every(r => r.ok === true) ? 'Če se vseeno ne moreš prijaviti, je težava v računu ali profilu: poskusi prijavo, sporočilo pove razlog (razdelek 6).' : '');
}
/* besedilo napake pri prijavi: razlog + ukrep (brez splošnega »Prijava ni uspela«) */
function authErrText(err, emails){
  const email = [].concat(emails).join(' ali ');
  const c = String((err && err.code) || ''), base = AUTH_ERR[c];
  if (/^auth\/(invalid-credential|wrong-password|user-not-found)$/.test(c)) return base + ` Aplikacija je poskusila: ${email}. Če ima račun v Firebase (Authentication → Users) drug e-naslov, vpiši pri prijavi celoten e-naslov ali v config.js nastavi userDomain na njegovo domeno (več domen: seznam).`;
  if (base) return base;
  if (/referer|blocked/i.test(c)) return 'Google je zavrnil zahtevo, ker je API ključ omejen na drug naslov strani: Google Cloud → APIs & Services → Credentials → ključ → HTTP referrers: dodaj naslov te strani (razdelek 5.3).';
  if (/api-key/i.test(c)) return 'API ključ v config.js ni veljaven ali nima dovoljenja (apiKey, razdelek 5.3).';
  return 'Prijava ni uspela' + (c ? ' (' + c + ')' : '') + '. Preveri internet, config.js in Firebase Authentication.';
}
/* po uspešni prijavi: zakaj profil (users/UID) ne pusti naprej */
function profileProblem(uid, prof, err){
  if (err) return `Prijava je uspela, vendar profila ni mogoče prebrati iz baze (${err.code || 'napaka'}). ` + (err.code === 'permission-denied' ? 'Pravila baze zavračajo dostop: prilepi firestore.rules (razdelek 3) in preveri, da je baza Firestore ustvarjena.' : 'Preveri, da je baza Firestore ustvarjena (razdelek 2.3) in da je naprava povezana v internet.');
  if (!prof) return `Prijava je uspela, vendar v Firestore manjka dokument users/${uid}. Skrbnik ga ustvari (razdelek 6 in 7.2): Document ID mora biti natanko ta UID.`;
  if (!ROLES[prof.role]) return `Dokument users/${uid} nima veljavne vloge (role: ${prof.role == null ? 'manjka' : '»' + prof.role + '«'}); dovoljene so skrbnik, dispecer, voznik, spremljevalec (natančno tako, male črke).`;
  if (prof.active !== true) return `Račun je onemogočen ali polje active ni boolean true (zdaj: ${prof.active === undefined ? 'manjka' : typeof prof.active === 'string' ? 'besedilo »' + prof.active + '«' : String(prof.active)}). Popravi dokument users/${uid} (razdelek 6, korak 10).`;
  return '';
}
document.addEventListener('submit', async e => {
  const f = e.target; e.preventDefault();
  const fd = new FormData(f), kind = f.dataset.form || f.id;
  try {
    if (kind === 'quick'){
      const inp = $('#quickIn'), p = parseQuick(inp ? inp.value : ''); if (!p.ok){ toast('Vpiši vsaj ime, naslov ali cilj'); return; }
      const r = addQuickRide(UI.date, p); UI.filter = 'vsi'; UI.q = ''; if (inp) inp.value = ''; rerender();
      const i2 = $('#quickIn'); if (i2) i2.focus();
      toast(`Vpisano (št. ${rideById(UI.date, r.id).nr}): ${r.name || r.to || r.from}${r.time ? ' ob ' + r.time : ''}`);
    }
    else if (kind === 'addDuty'){ const name = (fd.get('name') || '').trim(); if (!name) return; if (!S.staff.some(s => norm(s.name) === norm(name))) S.staff.push({ id:uid(), name, team:'redna', userId:'' }); addDuty(UI.dDate, name, (S.staff.find(s => norm(s.name) === norm(name)) || {}).team, fd.get('izm') || ''); save(); rerender(); }
    else if (kind === 'placeSearch'){ placeSearchGo(fd.get('q')); }
    else if (kind === 'gursTest'){ const q = String(fd.get('q') || '').trim(); if (!q) return; const h = GURS.lookup(q); UI.gursTest = h ? { q, label:h.label, lat:h.lat, lon:h.lon, rec:h.rec } : { q, none:true }; rerender(); }
    else if (kind === 'addShift'){ const id = String(fd.get('id') || '').trim().replace(/\s+/g, '').slice(0, 12); if (!id) return; if ((S.shifts || []).some(x => x.id.toLowerCase() === id.toLowerCase())){ toast('Izmena »' + id + '« že obstaja'); return; } S.shifts.push({ id, from:'', to:'', dia:'' }); save(); rerender(); toast('Izmena »' + id + '« dodana: nastavi ure in dializo v tabeli'); }
    else if (kind === 'addNotice'){ S.notices.push({ id:uid(), vehicleId:fd.get('vehicleId'), tip:fd.get('tip'), from:fd.get('from'), to:fd.get('to') || '', note:(fd.get('note') || '').trim(), closed:false }); save(); render(); toast('Posebnost dodana'); }
    else if (kind === 'diaAdd'){ const p = patientById(fd.get('pid')); if (!p){ toast('Izberi pacienta'); return; } p.dt = { t:fd.get('t') === 'pop' ? 'pop' : 'dop', d:[1, 3, 5] }; save(); rerender(); toast(`${p.name}: dodan na dializo (pon, sre, pet). Popravi dneve po potrebi.`); }
    else if (kind === 'addStaff'){ const name = (fd.get('name') || '').trim(); if (name){ S.staff.push({ id:uid(), name, team:fd.get('team'), userId:'' }); save(); rerender(); } }
    else if (kind === 'importVeh'){
      const opt = { dializa:fd.get('dializa') === '1' }, plan = planVehImport(S.vehicles, VEH_TABLE, opt);
      if (!plan.some(p => p.st !== 'enako')){ toast('Vsa vozila so že vnesena.'); return; }
      const r = applyVehImport(S.vehicles, plan, opt);
      audit('vozila.uvoz', { novih:r.add, posodobljenih:r.upd, dializa:opt.dializa });
      save(); rerender(); toast(`Vozila: ${r.add} novih, ${r.upd} posodobljenih`);
    }
    else if (kind === 'importStaff'){
      const r = parseStaffList(fd.get('list') || '', S.staff.map(s => s.name)), team = fd.get('team') === 'NN' ? 'NN' : 'redna';
      if (!r.add.length){ toast('Ni novih imen za dodajanje.'); return; }
      r.add.forEach(name => S.staff.push({ id:uid(), name, team, userId:'' }));
      audit('osebje.uvoz', { dodanih:r.add.length, preskocenih:r.dup.length });
      save(); rerender(); toast(`Dodanih ${r.add.length} zaposlenih${r.dup.length ? ` · ${r.dup.length} že na seznamu` : ''}`);
    }
    else if (kind === 'addUser'){
      if (!isAdmin()) return;
      const un = (fd.get('username') || '').trim(), pw = fd.get('pw') || '';
      if (USERS.some(u => u.username.toLowerCase() === un.toLowerCase())){ $('#userErr').textContent = 'To uporabniško ime že obstaja.'; return; }
      if (pw.length < 10){ $('#userErr').textContent = 'Geslo mora imeti vsaj 10 znakov.'; return; }
      const nu = await makeUser(un, fd.get('name') || '', fd.get('role'), pw, { staffId:fd.get('staffId') || '' }); USERS.push(nu); saveUsers();
      if (nu.staffId){ const st = S.staff.find(s => s.id === nu.staffId); if (st) st.userId = nu.id; }
      audit('uporabnik.dodan', { uporabnik:un, vloga:nu.role }); save(); rerender(); toast('Račun ustvarjen');
    }
    else if (kind === 'remoteRole'){
      if (!isAdmin()) return;
      const id = (fd.get('uid') || '').trim(); if (!/^[A-Za-z0-9]{20,40}$/.test(id)){ $('#userErr').textContent = 'UID ni veljaven (kopiraj ga iz Firebase konzole).'; return; }
      await DB.set('users/' + id, { name:(fd.get('name') || '').trim(), role:fd.get('role'), active:true });
      audit('uporabnik.vloga', { uid:id, vloga:fd.get('role') }); f.reset(); await loadRemoteUsers(); toast('Vloga shranjena');
    }
    else if (kind === 'chPw'){
      const nuPw = fd.get('pw') || ''; if (nuPw.length < 10){ $('#pwErr').textContent = 'Geslo mora imeti vsaj 10 znakov.'; return; }
      if (BACKEND === 'firebase'){
        const u = DB.auth.currentUser; const cred = DB.AU.EmailAuthProvider.credential(u.email, fd.get('old'));
        try { await DB.AU.reauthenticateWithCredential(u, cred); await DB.AU.updatePassword(u, nuPw); } catch(err){ $('#pwErr').textContent = AUTH_ERR[err.code] || 'Gesla ni mogoče spremeniti.'; return; }
      } else {
        const cur = USERS.find(x => x.id === ME.id);
        const old = await hashPw(fd.get('old'), cur.salt, cur.iter); if (old !== cur.hash){ $('#pwErr').textContent = 'Staro geslo ni pravilno.'; return; }
        const nu = await makeUser(cur.username, cur.name, cur.role, nuPw, { staffId:cur.staffId || '', demo:cur.demo }); nu.id = cur.id; USERS[USERS.findIndex(u => u.id === cur.id)] = nu; saveUsers();
      }
      audit('geslo.spremenjeno', {}); f.reset(); $('#pwErr').textContent = ''; toast('Geslo spremenjeno');
    }
    else if (kind === 'setupForm'){
      const pw = fd.get('pw') || ''; if (pw.length < 10){ $('#authErr').textContent = 'Geslo mora imeti vsaj 10 znakov.'; return; }
      const u = await makeUser(fd.get('username') || '', fd.get('name') || '', 'skrbnik', pw); USERS.push(u); saveUsers();
      if (fd.get('demo')) await seedDemo(pw);
      await login(u);
    }
    else if (kind === 'loginForm'){
      if (Date.now() < lockUntil){ $('#authErr').textContent = `Preveč poskusov. Počakaj ${Math.ceil((lockUntil - Date.now()) / 1000)} s.`; return; }
      const un = (fd.get('username') || '').trim().toLowerCase();
      if (BACKEND === 'firebase'){
        const emails = un.includes('@') ? [un] : FB_USER_DOMAINS.map(d => `${un}@${d}`);   // brez @: poskusi vse domene iz config.js po vrsti
        let lastErr = null;
        try { await DB.AU.setPersistence(DB.auth, fd.get('remember') ? DB.AU.browserLocalPersistence : DB.AU.browserSessionPersistence); }
        catch(err){ lastErr = err; }
        if (!lastErr){
          for (const email of emails){
            try { await DB.AU.signInWithEmailAndPassword(DB.auth, email, fd.get('pw') || ''); fails = 0; return; }
            catch(err){ lastErr = err; if (!/^auth\/(invalid-credential|wrong-password|user-not-found|invalid-email)$/.test(String(err && err.code))) break; }   // druge napake (omrežje, izklopljena prijava …) ne preizkušajo naslednje domene
          }
        }
        fails++; if (fails >= 5){ lockUntil = Date.now() + 30000; fails = 0; }
        $('#authErr').textContent = authErrText(lastErr, emails);
        return;
      }
      const u = USERS.find(x => x.username.toLowerCase() === un);
      const h = u ? await hashPw(fd.get('pw') || '', u.salt, u.iter) : null;
      if (u && h === u.hash){ fails = 0; await login(u); }
      else { fails++; if (fails >= 5){ lockUntil = Date.now() + 30000; fails = 0; } $('#authErr').textContent = 'Napačno uporabniško ime ali geslo.'; }
    }
  } catch(err){
    if (String(err.message) === 'nosubtle') { const m = $('#authErr'); if (m) m.textContent = 'Brskalnik ne podpira varne prijave. Odpri stran prek https.'; }
    else { console.error(err); toast('Napaka: ' + (err.code || err.message)); }
  }
});
let fails = 0, lockUntil = 0;

/* ---------- Prijava / odjava ---------- */
async function login(u){
  ME = { id:u.id, name:u.name, role:u.role, staffId:u.staffId || '', username:u.username || '' };
  if (BACKEND !== 'firebase') sess.set('kp.sess', JSON.stringify({ id:u.id, t:Date.now() }));
  lastActivity = Date.now();
  $('#auth').hidden = true; $('#app').hidden = false;
  document.body.dataset.role = ME.role; $('#app').classList.toggle('crewmode', isCrew());
  $('#uName').textContent = ME.name; updateUserRoleLabel(); $('#avatar').textContent = (ME.name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  fillLogos();
  const d = new Date(); UI.month = { y:d.getFullYear(), m:d.getMonth() };
  UI.date = todayStr(); UI.dDate = d.getHours() >= 12 ? addDays(todayStr(), 1) : todayStr(); UI.lDate = todayStr();
  const h = (location.hash || '').slice(1); UI.view = isCrew() ? 'moji' : (STAFF_VIEWS.includes(h) ? h : 'knjiga');
  applyTheme();
  audit('prijava', {});
    if (isCrew()){ startCrew(); render(); initWebPush(true); saveAndroidToken(); }
    else { render(); await startSync(); loadRemoteUsers(); render(); }
}
async function logout(msg = ''){
  if (ME) audit('odjava', {});
  const wasFb = BACKEND === 'firebase';
  stopSync(); stopCrew(); ME = null; sess.del('kp.sess');
  $('#app').hidden = true; $('#auth').hidden = false; sgClose(); UI.modal = null; renderModal();
  try { ROUTE.forget(); GEOC.forget(); GURS.forgetMemo(); } catch(e){} UI.maps = {}; UI.routeTest = null; UI.routeWarm = null;
  S = defaultState(); normalizeState(); USERS_REMOTE = []; AUDIT.length = 0; Object.keys(EVENTS).forEach(k => delete EVENTS[k]); Object.keys(RUNS).forEach(k => delete RUNS[k]);
  if (wasFb){ try { await DB.shutdown(); } catch(e){} try { sessionStorage.setItem('kp.msg', msg); } catch(e){} location.reload(); return; }
  renderAuth('login', msg);
}
document.addEventListener('click', e => {
  if (e.target.closest('#logoutBtn')) logout();
  if (e.target.closest('#themeBtn')){ const cur = store.get('kp.theme') || 'auto'; const nx = { auto:'dark', dark:'light', light:'auto' }[cur]; store.set('kp.theme', nx); applyTheme(true); }
});
function applyTheme(force){
  const t = store.get('kp.theme');
  if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t; else if (force) delete document.documentElement.dataset.theme;
  const b = $('#themeBtn'); if (b) b.textContent = 'Tema: ' + ({ dark:'temna', light:'svetla' }[t] || 'samodejno');
}

/* ---------- Web Push (iPhone in namizni brskalnik) ----------
   Na Androidu (APK) obvestila dostavi nativna FCM plast, zato tu ne naredimo nič.
   Na iPhonu Web Push deluje le, ko je aplikacija dodana na domači zaslon (iOS 16.4+) in ko je
   v config.js vpisan Web Push ključ (VAPID) iz Firebase konzole. */
let webPushBusy = false;
let webPushAt = 0;
/* Za delo brez povezave IN za potisna obvestila je en sam service worker: sw.js z obsegom /.
   Na iPhonu je to bistveno: obvestilo prikaže le service worker, ki ima naročnino, in vsak
   dogodek push mora takoj prikazati vidno obvestilo (glej sw.js). Zato ne registriramo več
   ločenega /push/firebase-messaging-sw.js. */
const pushSWURL = () => new URL('sw.js', document.baseURI).pathname;
const pushScopeURL = () => new URL('./', document.baseURI).pathname;
/* Naročnino na potisna obvestila, ki je ne uporabljamo več, prekličemo.
   Mrtva (preklicana) naročnina je na iPhonu najpogostejši vzrok, da sporočila tiho izginejo. */
async function dropPushSub(reg){
  try {
    const s = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
    if (s && s.unsubscribe) await s.unsubscribe();
  } catch(e){}
}
/* Stare ločene registracije za obvestila (firebase-messaging-sw.js, tudi v /push/) odstranimo:
   dve registraciji pomenita dve naročnini in na iPhonu izgubljena obvestila. */
async function cleanupPushSW(){
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    for (const r of regs){
      const u = (r.active && r.active.scriptURL) || (r.waiting && r.waiting.scriptURL) || (r.installing && r.installing.scriptURL) || '';
      if (/firebase-messaging-sw\.js$/.test(u)){ await dropPushSub(r); try { await r.unregister(); } catch(e){} }
    }
  } catch(e){}
}
async function initWebPush(force){
  const setState = st => { if (NOTIF.pushState !== st){ NOTIF.pushState = st; try { scheduleRender(); } catch(e){} } };
  try {
    if (BACKEND !== 'firebase' || !ME || !DB) return;
    if (typeof window !== 'undefined' && window.Android) return;                      // APK: nativni FCM
    if (typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)){ setState('unsupported'); return; }
    const key = (typeof KPC !== 'undefined' && KPC.webPush && KPC.webPush.vapidKey) || '';
    if (!key || /VSTAVI|YOUR_/i.test(key)){ setState('nokey'); return; }               // brez ključa Web Push ni mogoč
    if (webPushBusy) return;
    if (!force && Date.now() - webPushAt < 120000) return;                            // ob vrnitvi v aplikacijo ne obremenjuj FCM vsakič
    webPushAt = Date.now();
    webPushBusy = true;
    try {
      await cleanupPushSW();
      /* Dovoljenje se na iPhonu zahteva SAMO s pritiskom na gumb (NOTIF.ask → initWebPush),
         sicer ga Safari zavrne in ga kasneje ni več mogoče dobiti. */
      if (Notification.permission !== 'granted'){ setState('perm'); return; }
      const base = `https://www.gstatic.com/firebasejs/${KPC.sdkVersion || '10.14.1'}/`;
      const M = await import(base + 'firebase-messaging.js');
      const reg = await navigator.serviceWorker.register(pushSWURL(), { scope:pushScopeURL() });
      /* Naročnino ustvarimo šele, ko je ta service worker aktiven – sicer je nima kdo prikazati. */
      const w = reg.installing || reg.waiting;
      if (w) await new Promise(res => { const done = () => { if (w.state === 'activated') res(); }; w.addEventListener('statechange', done); setTimeout(res, 8000); });
      if (!reg.active) await Promise.race([navigator.serviceWorker.ready, new Promise(res => setTimeout(res, 8000))]);
      const msg = M.getMessaging();
      const subOf = async () => { try { return await reg.pushManager.getSubscription(); } catch(e){ return null; } };
      /* Naročnina mora obstajati v TEM service workerju (sw.js). iOS jo lahko tiho prekliče;
         Firebase pa v tem primeru vrne STAR shranjeni žeton, strežnik pošilja vanj in sporočila
         izginejo – vidijo se le še v aplikaciji. Zato: če naročnine ni (ali je stara več kot
         7 dni), star žeton izbrišemo in ustvarimo novo naročnino. */
      const lastRot = Number(store.get('kp.pushRotated') || 0) || 0;
      let sub = await subOf();
      if (!sub || Date.now() - lastRot > 7 * 86400000){
        try { await M.deleteToken(msg); } catch(e){}
        await dropPushSub(reg);
        store.set('kp.pushRotated', String(Date.now()));
        sub = await subOf();
      }
      /* getToken ob vsakem klicu vrne veljavni žeton; če ga je iOS zamenjal, se novi vpiše v bazo. */
      let token = null;
      try { token = await M.getToken(msg, { vapidKey:key, serviceWorkerRegistration:reg }); }
      catch(err){
        /* drugi poskus z novo naročnino (okvarjen žeton se ne popravi sam) */
        try { await M.deleteToken(msg); } catch(e){}
        await dropPushSub(reg);
        token = await M.getToken(msg, { vapidKey:key, serviceWorkerRegistration:reg });
      }
      sub = await subOf();
      /* »ok« samo, če je žeton res shranjen v bazi; sicer strežnik nima komu pošiljati. */
      if (token && sub){ const saved = await window.onFcmToken(token, 'web'); setState(saved ? 'ok' : 'savefail'); }
      else setState('error');
    } finally { webPushBusy = false; }
  } catch(e){ webPushBusy = false; setState('error'); console.warn('Web Push', e); }
}
window.addEventListener('kp-resume', () => { if (ME && isCrew()){ initWebPush(); } });
/* Ob vrnitvi v aplikacijo (iOS lahko naročnino tiho prekine): preveri žeton in ga po potrebi obnovi. */
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible'){ try { if (ME && isCrew()) initWebPush(); } catch(e){} } });

/* ---------- FCM: posreduj konfiguracijo nativni plasti in shrani token ---------- */
function pushFcmConfig(){
  try {
    if (window.Android && typeof window.Android.setFirebaseConfig === 'function' && typeof KPC !== 'undefined' && KPC.firebase) {
      window.Android.setFirebaseConfig(JSON.stringify(KPC.firebase));
    }
  } catch(e){}
}
/* APK (Android): nativni FCM žeton v bazo. window.onFcmToken potrebuje prijavljenega
   uporabnika, nativna plast pa žeton pošlje ob zagonu (pred prijavo), zato ga tu preberemo,
   ko je prijava že opravljena – ob prijavi, ob vrnitvi v ospredje in ob vklopu obvestil. */
function saveAndroidToken(){
  try {
    if (!window.Android || typeof window.Android.getFcmToken !== 'function') return;
    const t = window.Android.getFcmToken();
    if (t) window.onFcmToken(t, 'android');
  } catch(e){}
}
pushFcmConfig();
window.addEventListener('kp-request-fcm-config', pushFcmConfig);
/* Oznaka naprave: vsaka naprava (iPhone, drug telefon, računalnik) ima svoj žeton v users/{uid}.webTokens,
   zato se naprave med seboj ne prepisujejo (prej je en sam webToken držal samo zadnjo napravo). */
function deviceId(){
  let v = ''; try { v = String(store.get('kp.devId') || ''); } catch(e){}
  if (!/^[a-z0-9]{6,24}$/.test(v)){ v = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-5); try { store.set('kp.devId', v); } catch(e){} }
  return v;
}
/* Vrne true, če je žeton v bazi (že prej ali zdaj shranjen); false, če shranjevanje ni uspelo. */
window.onFcmToken = async (token, kind) => {
  try {
    if (BACKEND !== 'firebase' || !ME || !DB) return false;
    const uid = (DB.auth && DB.auth.currentUser) ? DB.auth.currentUser.uid : null;
    if (!uid || !token) return false;
    let prev = null;
    try { prev = await DB.get('users/' + uid, { server:true }); } catch(e){ prev = await DB.get('users/' + uid); }   // najprej strežnik (ne star predpomnilnik)
    const web = kind === 'web';
    const now = new Date().toISOString();
    if (!web){
      if (prev && prev.fcmToken === token) return true;                               // žeton je že pravi
      await DB.set('users/' + uid, Object.assign({}, prev || {}, { fcmToken:token, fcmUpdatedAt:now }));
      return true;
    }
    const id = deviceId(), map = Object.assign({}, (prev && prev.webTokens && typeof prev.webTokens === 'object') ? prev.webTokens : {});
    const cur = map[id];
    // enak žeton, zapisan v zadnjih 7 dneh → nič za narediti (en zapis na teden, ne ob vsakem odprtju)
    if (cur && cur.t === token && Date.now() - (Date.parse(cur.at) || 0) < 7 * 86400000) return true;
    map[id] = { t:token, at:now };
    Object.keys(map).forEach(k => { const e = map[k]; if (k !== id && (!e || typeof e !== 'object' || e.t === token || Date.now() - (Date.parse(e.at) || 0) > 60 * 86400000)) delete map[k]; });
    const keys = Object.keys(map);
    if (keys.length > 8) keys.filter(k => k !== id).sort((a, b) => String(map[a].at).localeCompare(String(map[b].at))).slice(0, keys.length - 8).forEach(k => delete map[k]);
    try {
      await DB.set('users/' + uid, Object.assign({}, prev || {}, { webToken:token, webUpdatedAt:now, webTokens:map }));
    } catch(e){
      /* Starejša pravila Firestore polja webTokens ne poznajo: shrani vsaj zadnji žeton (kot prej). */
      console.warn('onFcmToken webTokens', e);
      await DB.set('users/' + uid, Object.assign({}, prev || {}, { webToken:token, webUpdatedAt:now }));
    }
    return true;
  } catch(e){ console.warn('onFcmToken save', e); return false; }
};

/* ---------- Primeri (izmišljeni podatki) ---------- */
async function seedDemo(pw, opts = {}){
  const today = todayStr(), tom = addDays(today, 1), d = n => addDays(today, n);
  const names = [['Matej V.','redna'],['Tina R.','redna'],['Luka B.','NN'],['Nina S.','redna'],['Boštjan Z.','redna'],['Maja T.','NN']];
  // obstoječi zaposleni ostanejo: imena primerov se dodajo samo, če jih še ni
  names.forEach(([name, team]) => { if (!S.staff.some(s => norm(s.name) === norm(name))) S.staff.push({ id:uid(), name, team, demo:true, userId:'' }); });
  const st = n => S.staff.find(s => s.name === n);
  // demo računi posadke (isto geslo kot skrbnik; odstranijo se z "Odstrani vse primere"); v skupni bazi jih ne ustvarjamo
  if (opts.users !== false){
    for (const [un, nm, role, staff] of [['voznik.demo', 'Matej V. (demo)', 'voznik', 'Matej V.'], ['spremljevalec.demo', 'Nina S. (demo)', 'spremljevalec', 'Nina S.'], ['voznik2.demo', 'Boštjan Z. (demo)', 'voznik', 'Boštjan Z.']]){
      const u = await makeUser(un, nm, role, pw, { staffId:st(staff).id, demo:true }); USERS.push(u); st(staff).userId = u.id;
    }
    saveUsers();
  }
  const mkDuty = (n, role, team) => ({ id:uid(), name:n, staffId:st(n).id, team:team || st(n).team, role:role || 'voznik', from:'', to:'', ot:0, vehicleId:'', demo:true });
  // obstoječa posadka na dan se ne izbriše: primeri se dodajo, imena, ki so že na seznamu, se preskočijo
  const putDuty = (date, list) => { const cur = S.duty[date] || []; S.duty[date] = [...cur, ...list.filter(x => !cur.some(y => norm(y.name) === norm(x.name)))]; };
  putDuty(today, isStandby(today) ? [mkDuty('Matej V.', 'voznik', 'pripravljenost'), mkDuty('Nina S.', 'spremljevalec', 'pripravljenost')] : [mkDuty('Matej V.'), mkDuty('Boštjan Z.'), mkDuty('Maja T.')]);
  putDuty(tom, isStandby(tom) ? [mkDuty('Tina R.', 'voznik', 'pripravljenost'), mkDuty('Nina S.', 'spremljevalec', 'pripravljenost')] : [{ ...mkDuty('Matej V.'), from:'05:30' }, mkDuty('Tina R.'), mkDuty('Luka B.'), mkDuty('Nina S.', 'spremljevalec')]);
  // pacienti in nalogi (različna stanja, da se vidijo opozorila)
  const nl = (vrsta, od, do_, extra = {}) => ({ ...blankNalog(vrsta, od), veljaDo:do_, auto:false, stevilka:'DEMO-' + Math.floor(1000 + Math.random() * 9000), narocnik:'ZD Brežice (osebni zdravnik)', zdravnik:'dr. Primer Vzorec', razlog:'Dializa', od:'', do:'Dializni center Krško', ...extra });
  const pt = (name, addr, phone, mode, dia, naloge) => { const p = blankPatient({ name, addr, phone, mode, dt:dia ? { t:diaTermOf(dia), d:dia === 'D3' ? [2, 4, 6] : [1, 3, 5] } : null, color:nextColor(), demo:true, naloge:naloge.map(n => ({ ...n, od:n.od || addr })) }); S.patients.push(p); return p; };
  pt('Milan Dializni', 'Velike Malence 3', '031 000 201', 'sede', 'D1', [nl('letna', d(-300), d(65))]);
  pt('Vida Dializna', 'Dobova 90', '031 000 202', 'sede', 'D1', [nl('letna', d(-347), d(18))]);
  pt('Tone Dializni', 'Bizeljsko 12', '031 000 203', 'leze', 'D2', [nl('letna', d(-370), d(-5))]);
  pt('Zora Dializna', 'Čatež ob Savi 4', '031 000 204', 'sede', 'SaD4', [nl('letna', d(-30), d(335))]);
  pt('Ludvik Dializni', 'Cerklje ob Krki 30', '031 000 205', 'sede', 'D3', [nl('letna', d(-120), d(245))]);
  pt('Rozalija Dializna', 'Pišece 18', '031 000 206', 'sede', 'D3', []);
  pt('Ivan Primer', 'Dobova 25', '031 000 101', 'sede', '', [nl('mesecna', d(-21), d(9), { razlog:'Rehabilitacija', do:'UKC Ljubljana' })]);
  pt('Marija Vzorec', 'Čatež ob Savi 12', '031 000 102', 'sede', '', [nl('enkratna', tom, tom, { razlog:'Specialistični pregled', do:'UKC Ljubljana' })]);
  pt('Franc Zgled', 'Cesta prvih borcev 14, Brežice', '031 000 103', 'leze', '', [nl('zdravljenje', d(-10), d(20), { razlog:'Obsevanje', do:'Onkološki inštitut Ljubljana' })]);
  pt('Slavka Zgled', 'Artiče 21', '031 000 108', 'sede', '', []);
  // primeri se vpišejo v prosta mesta: obstoječi vpisi ostanejo nedotaknjeni
  const put = (date, list) => {
    let a = ensureDay(date), free = a.filter(r => !isFilled(r));
    while (free.length < list.length){ addSlots(date, 5); a = ensureDay(date); free = a.filter(r => !isFilled(r)); }
    list.forEach((x, i) => { const p = S.patients.find(q => q.name === x.name); Object.assign(free[i], { ...blankRide(), mode:'sede', ...x, demo:true, patientId:p ? p.id : '', nalogId:p && activeNalog(p, date) ? activeNalog(p, date).id : '' }); });
  };
  put(tom, [
    { name:'Ivan Primer', time:'08:30', from:'Dobova 25', to:'UKC Ljubljana', phone:'031 000 101' },
    { name:'Marija Vzorec', time:'08:45', from:'Čatež ob Savi 12', to:'UKC Ljubljana', phone:'031 000 102' },
    { name:'Franc Zgled', time:'09:00', from:'Cesta prvih borcev 14, Brežice', to:'UKC Ljubljana', phone:'031 000 103', mode:'leze' },
    { name:'Ana Demo', time:'10:15', from:'Bizeljsko 40', to:'SB Novo mesto', phone:'031 000 104' },
    { name:'Jože Testni', time:'11:00', from:'Pišece 7', to:'SB Brežice', phone:'031 000 105' },
    { name:'Marta Primer', time:'10:30', from:'SB Brežice', to:'Cerklje ob Krki 15', phone:'031 000 106' },
    { name:'Anton Vzorec', time:'11:00', from:'SB Brežice', to:'Sromlje 9', phone:'031 000 107' },
    { name:'Slavka Zgled', time:'13:30', from:'Artiče 21', to:'Onkološki inštitut Ljubljana', phone:'031 000 108' },
    { name:'Peter Demo', time:'14:00', from:'Obrežje 5', to:'ZD Krško', phone:'031 000 109' }
  ]);
  put(today, [
    { name:'Darja Primer', time:'07:30', from:'Dobova 8', to:'SB Brežice', phone:'031 000 111', done:true, doneBy:'Matej V.' },
    { name:'Janez Vzorec', time:'09:00', from:'Mostec 4', to:'SB Brežice', phone:'031 000 112', done:true, doneBy:'Boštjan Z.' },
    { name:'Olga Zgled', time:'12:30', from:'SB Brežice', to:'Globoko 6', phone:'031 000 113' },
    { name:'Viktor Demo', time:'13:15', from:'Čatež ob Savi 31', to:'SB Celje', phone:'031 000 114', mode:'leze' }
  ]);
  [today, tom].forEach(dd => { loadDialysis(dd); });
}

/* ---------- Zagon ---------- */
async function boot(){
  applyTheme();
  S = defaultState(); normalizeState(); loadAddr(); loadSharedAddr(); fillLogos();
  GURS.onUpdate = () => { if (ME) scheduleRender(); }; GURS.init();     // v2_13: register naslovov GURS (IndexedDB + skupna datoteka gurs.json), samo lokalno
  KM.onUpdate = (date, id) => {      // kilometrina prevoza je izračunana: osveži vrstico; ko je čakalna vrsta prazna, še razpored (natančne koordinate)
    if (!ME) return;
    if (UI.view === 'dan' && UI.date === date){ const nb = $(`[data-ride="${id}"]`); if (nb) refreshKm(nb); if (KM.queued() === 0) scheduleRender(); }
    else if (['knjiga', 'dispecer'].includes(UI.view)) scheduleRender();
  };
  GOOGLE.onUpdate = () => { if (ME && UI.view === 'nastavitve' && UI.setTab === 'planiranje') scheduleRender(); };
  document.addEventListener('toggle', e => { const d = e.target; if (d && d.dataset && d.dataset.sect){ const k = d.dataset.sect, was = !!UI.sect[k]; UI.sect[k] = d.open; if (k === 'daymap' && was !== d.open) rerender(); } }, true);
  ROUTE.onUpdate = () => { if (ME) scheduleRender(); }; ROUTE.init();     // cestni podatki: splošni predpomnilnik + razdalje.json; osveži prikaz, ko prispejo novi podatki
  let msg = ''; try { msg = sessionStorage.getItem('kp.msg') || ''; sessionStorage.removeItem('kp.msg'); } catch(e){}
  if (BACKEND === 'firebase'){
    $('#auth').hidden = false; renderAuth('login', 'Povezujem …');
    try { DB = await firebaseAdapter(); }
    catch(err){ console.error(err); renderAuth('login', 'Povezava s Firebase ni uspela. Preveri internet in config.js.'); return; }
    DB.onError = (what, err) => { if (err && err.code === 'permission-denied') toast('Dostop zavrnjen: ' + what); };
    let authMsg = msg;   // sporočilo, ki preživi odjavo (Firebase po signOut sproži še en klic z user = null)
    DB.AU.onAuthStateChanged(DB.auth, async user => {
      if (ME || !user){ if (!user && !ME){ renderAuth('login', authMsg); authMsg = ''; } return; }
      let prof = null, perr = null; try { prof = await DB.get('users/' + user.uid); } catch(e){ perr = e; }
      const prob = profileProblem(user.uid, prof, perr);
      if (prob){ authMsg = prob; await DB.AU.signOut(DB.auth); return; }
      await login({ id:user.uid, name:prof.name || user.email, role:prof.role });
    });
    return;
  }
  DB = localAdapter();
  try { USERS = JSON.parse(store.get('kp.users') || '[]'); } catch(e){ USERS = []; }
  let sessUser = null;
  try { const s = JSON.parse(sess.get('kp.sess') || 'null'); if (s) sessUser = USERS.find(u => u.id === s.id); } catch(e){}
  if (sessUser){ await login(sessUser); }
  else { $('#auth').hidden = false; renderAuth('login', msg); }
}
boot();
