/* v2_12: zaslon za predajo pacientov, obremenitev posadk, izmene, ročni popravek z oceno in obveščanje pacientov o uri pripravljenosti. */

/* ---------- Nastavitve: izmene (Sa, SaD4, D1, D2, D3) ---------- */
const SHIFT_DIA = { '':'brez dialize', dop:'dializa dopoldne', pop:'dializa popoldne', vse:'dializa dopoldne in popoldne' };
const SHIFT_DIA_SHORT = { dop:'dializa dop.', pop:'dializa pop.', vse:'dializa' };
const shiftLabel = x => x.id + (x.from || x.to ? ' (' + (x.from || '') + '–' + (x.to || '') + ')' : '') + (x.dia ? ' · ' + SHIFT_DIA_SHORT[x.dia] : '');
function shiftsCard(){
  const seed = new Set(SHIFT_SEED.map(x => x.id));
  const rows = (S.shifts || []).map((x, i) => `<tr><td><b>${esc(x.id)}</b></td>
    <td><input type="time" data-path="shifts.${i}.from" value="${esc(x.from || '')}" aria-label="Začetek izmene ${esc(x.id)}"></td>
    <td><input type="time" data-path="shifts.${i}.to" value="${esc(x.to || '')}" aria-label="Konec izmene ${esc(x.id)}"></td>
    <td><select data-path="shifts.${i}.dia" aria-label="Dializa pri izmeni ${esc(x.id)}">${Object.entries(SHIFT_DIA).map(([k, l]) => `<option value="${k}" ${(x.dia || '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
    <td>${seed.has(x.id) ? '' : `<button type="button" class="icon-btn" data-act="delShift" data-i="${i}" aria-label="Izbriši izmeno ${esc(x.id)}">${IC.x}</button>`}</td></tr>`).join('');
  return `<div class="card card-pad stack"><div class="card-head" style="margin:0"><h3>Izmene</h3></div>
    <p class="hint" style="margin:0">Izmeno izbereš pri zaposlenem na dnevu (Dispečer → »Zaposleni na delu« → <b>Izmena</b>) ali jo nastaviš kot običajno izmeno zaposlenega (spodaj). <b>Posadka z dializno izmeno najprej opravi dializo svojega termina</b> (prevoz tja ob začetku, nazaj ob koncu), nato po vrnitvi na postajo in med dializo vozi tudi druge paciente. Ure so prazne, dokler jih ne vpišeš: prazno pomeni, da izmena ni omejena. Dializna izmena brez vpisanega začetka začne <b>1,5 h pred začetkom termina dialize</b> (samo če ta dan dializa v knjigi obstaja), da dializa ni v zamudi. Ročno vpisan začetek ali konec pri zaposlenem ima prednost pred izmeno. »Dializa dopoldne in popoldne« velja za izmeno, ki vozi dializo v obeh terminih (po potrebi).</p>
    <div class="tablewrap"><table class="edtable"><thead><tr><th>Izmena</th><th>Začetek</th><th>Konec</th><th>Dializa</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
    <form class="row" data-form="addShift" style="flex-wrap:nowrap"><input type="text" name="id" placeholder="Nova izmena (npr. D4)" aria-label="Oznaka nove izmene" maxlength="12" autocomplete="off" required><button class="btn primary" type="submit">Dodaj izmeno</button></form></div>`;
}
/* ---------- Nastavitve → Izračun: predaja, obremenitev, odmor, obvestilo ---------- */
function balanceCard(){
  const s = S.settings;
  const k = (label, key, step, unit) => `<label for="k-${key}">${label}${unit ? ' <span class="dim">(' + unit + ')</span>' : ''}</label>${field('settings.' + key, s[key], { num:1, step, label }).replace('data-path', `id="k-${key}" data-path`)}`;
  return `<details class="card card-pad sect" data-sect="bal" ${UI.sect.bal ? 'open' : ''}><summary><h3>Razpored: predaja pacientov, enakomerna obremenitev, odmor, obvestilo pacientom</h3></summary><div class="kv" style="margin-top:12px">
      <label for="k-relay">Predaja pacientov med posadkama</label><select id="k-relay" data-path="settings.relay"><option value="hint" ${s.relay !== 'off' ? 'selected' : ''}>Samo opozorilo (vključim jo ročno za posamezen dan)</option><option value="off" ${s.relay === 'off' ? 'selected' : ''}>Izklopljeno (brez opozorila, posadka vedno počaka sama)</option></select>
      <p class="hint" style="grid-column:1/-1;margin:0">Predaja se <b>nikoli ne vključi sama</b>: razpored je vedno tak, kot bi bil brez nje. Kadar bi olajšala delo, aplikacija na Dispečerju samo opozori, vključiš jo ročno za ta dan.</p>
      ${k('Najdlje čakanje pacienta po pregledu pri predaji', 'relayWait', 5, 'min')}
      ${k('Uravnoteženje obremenitve (0 = izklopljeno, 1 = običajno, 2 = močno)', 'balance', 1)}
      ${k('Odmor posadke pri več kot 6 h dela vsaj', 'breakMin', 5, 'min')}
      ${k('Pacient naj bo pripravljen toliko pred prihodom reševalcev', 'readyMargin', 5, 'min')}</div>
      <p class="hint" style="margin:0">Predaja: posadka pacienta pusti pri ustanovi in gre naprej (npr. v Ljubljano), po pregledu ga odpelje domov katera koli posadka, ki je takrat v bližini (npr. z drugim pacientom na pregled). Razpored jo uporabi samo, kadar prihrani čas ali zmanjša obremenitev, in jo izpiše pri vožnji.</p></details>`;
}

/* ---------- Dispečer: obremenitev posadk ---------- */
function workloadHTML(plan){
  const cs = plan.crews; if (cs.length < 1) return '';
  const tot = plan.totals, top = Math.max(480, tot.maxBusy || 0);
  const rows = cs.map(c => {
    const pct = Math.max(c.busy ? 3 : 0, Math.round(100 * c.busy / top)), cls = c.busy > 480 ? 'over' : c.busy > 390 ? 'hi' : '';
    return `<li><span class="wl-n"><b>${esc(c.vehicle.name)}</b> <span class="dim">${esc(c.driver.name)}</span></span><span class="bar" role="img" aria-label="${esc(c.vehicle.name)}: ${fmtDur(c.busy)} dela"><i class="${cls}" style="width:${pct}%"></i></span>
      <span class="wl-v">${c.trips.length ? fmtDur(c.busy) + ' · ' + c.rideNrs.length + ' prev.' : '<span class="dim">brez prevozov</span>'}${c.overtime > 0 ? ' <span class="chip accent">nadure ~' + c.overtime + ' min</span>' : ''}${c.noBreak ? ' <span class="chip warn">brez odmora</span>' : ''}</span></li>`;
  }).join('');
  const sp = Math.round(tot.spread || 0), many = cs.filter(c => c.trips.length).length > 1 || cs.length > 1;
  const note = !many ? '' : sp <= 60 ? `Obremenitev je enakomerna (razlika med posadkami ${fmtDur(sp)}).` : `Razlika med najbolj in najmanj obremenjeno posadko je ${fmtDur(sp)}. Prevoz lahko prestaviš na drugo vozilo (izbira ob prevozu): aplikacija pove, ali je obremenitev potem boljša ali slabša.`;
  return `<section class="card card-pad stack" style="gap:8px"><div class="card-head" style="margin:0"><h3>Obremenitev posadk</h3>${tot.noBreak ? `<span class="chip warn">${tot.noBreak} brez odmora</span>` : ''}${tot.relay ? `<span class="chip info">${tot.relay} predaj pacientov</span>` : ''}</div>
    <ul class="wl">${rows}</ul>${note ? `<p class="hint" style="margin:0">${esc(note)}</p>` : ''}</section>`;
}
/* predaja pacienta: oznake pri vožnji */
function relayChips(plan, c, t){
  const out = [];
  for (const r of t.rides){
    if (r.relayRet){ const a = plan.assign[r.rid]; out.push(`<span class="chip info" title="Pacienta je pripeljala ${a && a.crewId !== c.id ? 'druga posadka (' + esc(a.veh) + ')' : 'ta posadka'}, po pregledu ga odpelje domov">odvoz po pregledu${a && a.crewId !== c.id ? ' od ' + esc(a.veh) : ''} · št. ${r.nr}</span>`); }
    else if (r.relay){ const b = plan.assign[r.id + ':ret']; if (b && b.pickT != null && b.crewId !== (plan.assign[r.id] || {}).crewId) out.push(`<span class="chip info" title="Pacient ostane pri ustanovi, po pregledu ga odpelje druga posadka">pusti na pregledu · odvoz ${esc(b.veh)} ob ${fmtT(b.pickT)} · št. ${r.nr}</span>`); }
  }
  return out.join('');
}

/* ---------- Ročni popravek z oceno ---------- */
function openReview(date, rideId, vehId){
  const rid = String(rideId).replace(/:ret$/, ''), res = moveReview(date, rid, vehId);
  if (!res){ toast('Prevoza ni mogoče najti'); return; }
  UI.modal = { type:'review', date, rid, vehId, res }; renderModal();
}
function renderReview(host, m){
  const r = m.res, tone = r.tone, vn = (vehById(m.vehId) || {}).name || m.vehId;
  host.hidden = false; delete host.dataset.pk;
  host.innerHTML = `<div class="modal-back" data-act="closeModal"></div><div class="modal" role="dialog" aria-modal="true" aria-labelledby="mTitle">
    <div class="modal-head"><h3 id="mTitle">Prevoz ${r.nr} (${esc(r.ride)}) na ${esc(vn)}</h3><button type="button" class="icon-btn" data-act="closeModal" aria-label="Zapri">${IC.x}</button></div>
    <div class="banner ${tone}"><div><b>${esc(r.head)}</b><div class="hint" style="margin:2px 0 0">Zdaj: ${esc(r.from || 'samodejno')} → predlagano: ${esc(vn)}${r.toT != null ? ' · pobere ob ' + fmtT(r.toT) : ''}</div></div></div>
    <ul class="sugg">${r.lines.map(l => `<li><span class="chip ${l.tone === 'bad' ? 'bad' : l.tone === 'warn' ? 'warn' : l.tone === 'ok' ? 'ok' : ''}">${l.tone === 'bad' ? 'težava' : l.tone === 'warn' ? 'več dela' : l.tone === 'ok' ? 'prednost' : 'obremenitev'}</span><span>${esc(l.text)}</span></li>`).join('')}</ul>
    ${r.info && r.info.length ? `<p class="hint" style="margin:0">${esc(r.info.join(' · '))}</p>` : ''}
    <p class="hint" style="margin:0">Ročna izbira vozila prevoz »pripne« nanj; ostali prevozi se prilagodijo. Pripenjanje odstraniš z izbiro »Samodejno« ob prevozu.</p>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="closeModal">Prekliči</button>
      <button type="button" class="btn ${tone === 'ok' ? 'primary' : ''}" data-act="applyReview" ${r.noCrew ? 'disabled title="Vozilo danes nima posadke"' : ''}>${tone === 'ok' ? 'Uporabi' : 'Uporabi vseeno'}</button></div></div>`;
  const b = host.querySelector('.btn.primary') || host.querySelector('[data-act=applyReview]'); if (b && !b.disabled) b.focus();
}
function applyReview(){
  const m = UI.modal; if (!m || m.type !== 'review') return;
  const hit = rideById(m.date, m.rid); UI.modal = null; renderModal();
  if (!hit){ toast('Prevoza ni mogoče najti'); return; }
  hit.r.pin = m.vehId; audit('prevoz.pripet', { datum:m.date, vozilo:m.vehId, ocena:m.res.tone }); save(); rerender(); toast('Prevoz prestavljen');
}

/* ---------- Obvestilo pacientom: do katere ure naj bodo pripravljeni ---------- */
const telOf = p => String(p || '').replace(/[^\d+]/g, '');
const notifyLine = (date, x) => `${fmtT(x.ready)} · ${x.r.name || '(brez imena)'}${x.r.phone ? ' · ' + x.r.phone : ''}: ${notifyMsg(date, x)}`;
function notifyText(date, only){ return readyInfo(date).filter(x => !only || only(x)).map(x => notifyLine(date, x)).join('\n'); }
function notifyHTML(date, plan){
  const list = readyInfo(date, plan); if (!list.length) return '';
  const todo = list.filter(x => !x.notified || x.changed), nCh = list.filter(x => x.changed).length, margin = +S.settings.readyMargin || 10;
  const rows = list.map(x => {
    const tel = telOf(x.r.phone), msg = notifyMsg(date, x);
    return `<div class="nrow${x.changed ? ' chg' : ''}" data-ride="${x.r.id}">
      <label class="nchk"><input type="checkbox" data-act="notifyDone" data-ride="${x.r.id}" data-ready="${fmtT(x.ready)}" ${x.notified && !x.changed ? 'checked' : ''} aria-label="Pacient ${esc(x.r.name || '')} je obveščen"></label>
      <div class="nbody"><div><b class="mono">${fmtT(x.ready)}</b> <span class="dim">pripravljen · reševalci okoli ${fmtT(x.pick)}</span> ${x.kind === 'from' ? '<span class="chip">odvoz</span>' : ''}${x.changed ? `<span class="chip warn" title="Obvestil si ga za ${esc(x.last)}">čas se je spremenil: obvesti znova</span>` : ''}</div>
        <div>${esc(x.r.name || '(brez imena)')} <span class="chip mono">št. ${x.nr}</span> <span class="dim">${esc(x.r.from || '')}${x.r.to ? ' → ' + esc(x.r.to) : ''}</span></div></div>
      <div class="row nact">${tel ? `<a class="btn sm" href="tel:${tel}">Pokliči</a><a class="btn sm" href="sms:${tel}?&amp;body=${encodeURIComponent(msg)}">SMS</a>` : '<span class="hint">ni telefona</span>'}<button type="button" class="btn sm" data-act="copyNotify" data-ride="${x.r.id}">${IC.copy}</button></div></div>`;
  }).join('');
  return `<details class="card card-pad sect" data-sect="notify" ${UI.sect.notify || nCh ? 'open' : ''}><summary><h3>Obvestilo pacientom</h3><span class="chip mono">${list.length - todo.length}/${list.length} obveščenih</span>${nCh ? `<span class="chip warn">${nCh} spremenjen čas</span>` : ''}</summary>
    <div class="stack" style="gap:8px;margin-top:10px"><p class="hint" style="margin:0">Pacient naj bo pripravljen ${margin} min pred predvidenim prihodom reševalcev (ura je zaokrožena na 5 min). Ko ga obvestiš, obkljukaj; če se razpored spremeni in se ura premakne, vrstica to pokaže.</p>
    <div class="row"><button type="button" class="btn sm" data-act="copyNotifyAll">${IC.copy} Kopiraj vsa obvestila</button>${todo.length && todo.length < list.length ? '<button type="button" class="btn sm" data-act="copyNotifyTodo">Kopiraj še neobveščene</button>' : ''}</div>
    <div class="nlist">${rows}</div></div></details>`;
}
let READY_MEMO = { k:'', m:{} };
function readyOf(rideId){
  const k = UI.dDate + '#' + rev; if (READY_MEMO.k !== k){ READY_MEMO = { k, m:{} }; try { readyInfo(UI.dDate).forEach(x => { READY_MEMO.m[x.r.id] = x; }); } catch(e){} }
  return READY_MEMO.m[rideId] || null;
}
function setNotified(rideId, ready, on){
  const hit = rideById(UI.dDate, rideId); if (!hit) return;
  hit.r.notified = on ? { ready, at:Date.now() } : null; save(); rerender();
}

/* ---------- Nastavitve → Klinike: točke ustanov in klinik iz OpenStreetMap ---------- */
PGEO.onUpdate = () => { try { const a = document.activeElement; if (isStaffRole() && UI.view === 'nastavitve' && UI.setTab === 'ustanove' && !(a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName))) rerender(); } catch(e){} };
function pgeoCard(){
  const inf = PGEO.info(), items = PGEO.items(), found = items.filter(i => pgOf(i.key)).length, ready = GEOC.enabled() || GURS.count() > 0;
  const rows = items.map(it => {
    const g = pgOf(it.key), osm = g ? `https://www.openstreetmap.org/?mlat=${g[0]}&mlon=${g[1]}#map=18/${g[0]}/${g[1]}` : '';
    const st = g ? (g[2] === 'rocno' ? '<span class="chip ok">ročno nastavljeno</span>' : isFileGeo(g) ? `<span class="chip ${g[2] === 'hisna' ? 'ok' : 'warn'}" title="${esc(g[4] || '')}">iz naslovi.json${g[2] === 'hisna' ? '' : ' · samo ulica'}</span>` : isGursGeo(g) || isAddrovaGeo(g) ? `<span class="chip ok" title="${esc(g[4] || '')}">iz registra GURS${isAddrovaGeo(g) ? ' (Addrova)' : ''}</span>` : `<span class="chip ${g[2] === 'hisna' ? 'ok' : 'warn'}" title="${esc(g[4] || '')}">${g[2] === 'hisna' ? 'najdeno · natančno' : 'najdeno · samo ulica'}</span>`) : PGEO.tried.has(it.key) ? '<span class="chip warn">ni najdeno · približna točka</span>' : '<span class="chip">čaka na iskanje</span>';
    return `<tr><td>${esc(it.key)}</td><td class="dim">${esc(it.q)}</td><td>${st}</td><td><button type="button" class="btn sm" data-act="placePick" data-k="${esc(it.key)}">Na zemljevidu</button> ${g ? `<a href="${osm}" target="_blank" rel="noopener">OSM</a> <button type="button" class="btn sm ghost" data-act="pgeoClear" data-k="${esc(it.key)}" title="${g[2] === 'rocno' ? 'Odstrani ročno točko' : 'Pozabi najdeno točko'}">${g[2] === 'rocno' ? 'Ponastavi' : 'Pozabi'}</button>` : ''}</td></tr>`;
  }).join('');
  return `<div class="card card-pad stack"><div class="card-head" style="margin:0"><h3>Točne točke ustanov in klinik</h3><span class="chip ${found === items.length ? 'ok' : ''}">${found} od ${items.length} najdenih</span></div>
    <p class="hint" style="margin:0">Aplikacija sama poišče pravo točko za vsako ustanovo in kliniko (po imenu oziroma naslovu v OpenStreetMap), jo shrani in jo uporabi na zemljevidu, pri razdaljah in pri razporedu. Pošlje se samo ime ali naslov ustanove, nič o pacientih. Vsako točko lahko preveriš (OSM) ali jo izbereš sam na zemljevidu (»Na zemljevidu«): ročna točka ima prednost in se nikoli ne prepiše.</p>
    <div class="row"><button type="button" class="btn sm primary" data-act="pgeoRun" ${inf.running || !ready ? 'disabled' : ''}>${inf.running ? 'Iščem … ' + inf.done + '/' + inf.total : 'Poišči manjkajoče točke'}</button><button type="button" class="btn sm" data-act="pgeoRun" data-force="1" ${inf.running || !ready ? 'disabled' : ''}>Poišči vse znova</button>${ready ? '' : '<span class="hint">Iskanje naslovov je izklopljeno (Nastavitve → Izračun).</span>'}${inf.err ? `<span class="hint">${esc(inf.err)}</span>` : ''}</div>
    <details class="sect"><summary><h3>Seznam točk</h3></summary><div class="tablewrap"><table class="edtable"><thead><tr><th>Ustanova</th><th>Iskano</th><th>Stanje</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></details></div>`;
}
