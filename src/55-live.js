/* =====================================================================
   OBJAVA RAZPOREDA, STATUSI PREVOZOV (dispečer) IN APLIKACIJA ZA POSADKE (voznik, spremljevalec)
   Tok: dispečer "Objavi razpored" → crew/{datum}_{uid} (vsak član posadke vidi samo svoj razpored) in runs/{datum}_{vozilo}.
   Posadka pritiska korake → runs/{ključ}/events/{id} (samo dodajanje). Dispečer te dogodke prenese v knjigo (čas, status, "kdo je naredil odvoz").
   ===================================================================== */
const EVENTS = {};      // runKey -> { eventId: event }
const RUNS = {};        // runKey -> run doc (pogled dispečerja)
let renderTimer = null;
const typingNow = () => { const a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest && a.closest('#view') && !['checkbox', 'button', 'radio'].includes(a.type)); };
function scheduleRender(){
  if (!ME) return;
  if (typingNow()){ UI.stale = true; return; }
  clearTimeout(renderTimer); renderTimer = setTimeout(() => { UI.stale = false; rerender(); }, 60);
}
document.addEventListener('focusout', () => { setTimeout(() => { if (UI.stale && !typingNow()){ UI.stale = false; scheduleRender(); } }, 250); });

const staffOfDuty = d => S.staff.find(s => s.id === d.staffId) || S.staff.find(s => norm(s.name) === norm(d.name)) || null;
const hashStr = str => { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const timeOf = iso => { if (!iso) return '–'; const d = new Date(iso); return isNaN(d) ? '–' : `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/* ---------- Obvestila na napravi (voznik in spremljevalec) ----------
   Obvestilo se pokaže ob objavi razporeda, ob novih odvozih med dnevom in ob vsaki spremembi
   (ura, vozilo, posadka). Obvestilo pripravi aplikacija sama, ko prejme spremembo iz baze;
   zato deluje, dokler je aplikacija nameščena in teče (tudi v ozadju). Za obvestila, ko je
   aplikacija popolnoma zaprta, bi potrebovali strežnik za potisna sporočila (FCM). */
const NOTIF = {
  androidBridge(){ return (typeof window !== 'undefined' && window.Android && typeof window.Android.notify === 'function') ? window.Android : null; },
  supported(){ const b = this.androidBridge(); return !!b || (typeof window !== 'undefined' && 'Notification' in window); },
  pref(){ try { const p = JSON.parse(store.get('kp.notif') || '{}'); return p && typeof p === 'object' ? p : {}; } catch(e){ return {}; } },
  savePref(p){ store.set('kp.notif', JSON.stringify({ ...this.pref(), ...p })); },
  permission(){ const b = this.androidBridge(); if (b){ try { return b.notificationsEnabled() ? 'granted' : 'denied'; } catch(e){ return 'denied'; } } try { return this.supported() ? Notification.permission : 'unsupported'; } catch(e){ return 'unsupported'; } },
  enabled(){ return this.supported() && this.pref().on !== false && this.permission() === 'granted'; },
  /* Stanje potisnih obvestil (iPhone/brskalnik): 'idle' | 'ok' | 'nokey' | 'perm' | 'unsupported' | 'error' */
  pushState: 'idle',
  /* Preizkus strežnika: 'idle' | 'wait' | 'ok' | 'bad' | 'noreply' | 'error' */
  testState: 'idle', testMsg: '',
  /* Preizkus od konca do konca: aplikacija zapiše pushTests/{uid}, funkcija pushSelfTest na strežniku
     pošlje PRAVO potisno sporočilo na vse žetone računa in zapiše, kaj je odgovoril Apple/Google.
     Tako se vidi, kateri korak odpove (funkcija ni nameščena, žetona ni v bazi, žeton je mrtev, ali je sporočilo oddano). */
  async serverTest(){
    if (BACKEND !== 'firebase' || !DB || !DB.auth || !DB.auth.currentUser){ toast('Preizkus strežnika deluje samo v skupni bazi (Firebase).'); return; }
    if (this.testState === 'wait') return;
    const set = (st, msg) => { this.testState = st; this.testMsg = msg; scheduleRender(); };
    set('wait', 'Preizkus teče: najprej preverim žeton te naprave, nato strežnik pošlje sporočilo …');
    try { if (!this.androidBridge() && typeof initWebPush === 'function') await initWebPush(true); } catch(e){}
    const at = new Date().toISOString(), path = 'pushTests/' + DB.auth.currentUser.uid;
    let done = false, unsub = null, timer = null;
    const finish = (st, msg) => { if (done) return; done = true; clearTimeout(timer); try { if (unsub) unsub(); } catch(e){} set(st, msg); };
    try {
      unsub = DB.watchDoc(path, d => { if (d && d.result && d.result.for === at) finish(...this.describeTest(d.result)); });
      timer = setTimeout(() => finish('noreply', 'Strežnik se v 25 sekundah ni odzval. Funkcija pushSelfTest verjetno ni nameščena (Firebase → Functions: pričakovani sta notifyCrewChange in pushSelfTest, regija europe-west1; načrt mora biti Blaze) ali pa strežnik ne more brati baze. Namesti funkcije in poskusi znova.'), 25000);
      await DB.set(path, { at });
    } catch(e){
      finish('error', /permission|denied/i.test(String(e && (e.code || e.message))) ? 'Pravila Firestore preizkusa še ne dovoljujejo: v Firebase konzoli objavi novo različico datoteke firestore.rules.' : 'Preizkusa ni bilo mogoče zagnati (' + String(e && (e.code || e.message) || e).slice(0, 120) + ').');
    }
  },
  describeTest(res){
    const n = Number(res.success) || 0, f = Number(res.failure) || 0, t = Number(res.tokens) || 0;
    const codes = (res.codes || []).join('; ');
    if (!t) return ['bad', 'Strežnik je preizkus prejel, a v tvojem profilu ni nobenega potisnega žetona' + (codes ? ' (' + codes + ')' : '') + '. Pritisni »Vklopi obvestila« ali se odjavi in znova prijavi, nato ponovi preizkus.'];
    if (n && !f) return ['ok', 'Strežnik je sporočilo oddal na ' + n + ' ' + slN(n, 'napravo', 'napravi', 'naprave', 'naprav') + '. V nekaj sekundah se mora na telefonu pokazati »Preizkus obvestil«. Če se ne: iPhone → Nastavitve → Obvestila → Prevozi (dovoli obvestila in pasice), izklopi Osredotočenost ali Ne moti in preveri, da aplikacijo odpiraš z domačega zaslona.'];
    if (n) return ['ok', 'Oddano na ' + n + ', zavrnjeno na ' + f + ' (' + codes + '). Zavrnjene žetone je strežnik odstranil; ta naprava naj bi obvestilo dobila.'];
    return ['bad', 'Apple/Google je žeton zavrnil: ' + codes + '.' + (res.cleaned ? ' Strežnik je mrtev žeton odstranil.' : '') + ' Pritisni »Vklopi obvestila« ali se odjavi in znova prijavi, nato ponovi preizkus.'];
  },
  seenKey(date){ return 'kp.notif.seen.' + date; },
  seen(date){ return store.get(this.seenKey(date)); },
  markSeen(date, sig){ store.set(this.seenKey(date), sig); },
  async ask(){
    const b = this.androidBridge();
    if (b){
      try { b.requestNotificationPermission(); } catch(e){}
      await new Promise(r => setTimeout(r, 400));
      if (!b.notificationsEnabled()){ toast('Obvestila so v Androidu zavrnjena. Dovoli jih v nastavitvah aplikacije (Aplikacije → Knjiga prevozov → Obvestila).'); scheduleRender(); return; }
      this.savePref({ on:true });
      toast('Obvestila so vklopljena');
      this.send('Obvestila so vklopljena', 'Ko dispečer objavi razpored ali ga spremeni, dobiš obvestilo.', 'preizkus');
      saveAndroidToken();
      scheduleRender();
      return;
    }
    if (!this.supported()){ toast('Ta brskalnik ne podpira obvestil. Na iPhonu aplikacijo dodaj na domači zaslon (iOS 16.4 ali novejši).'); return; }
    let p = this.permission();
    if (p === 'default'){ try { p = await Notification.requestPermission(); } catch(e){} }
    if (p !== 'granted'){ toast('Obvestila so v brskalniku zavrnjena. Dovoli jih v nastavitvah strani.'); scheduleRender(); return; }
    this.savePref({ on:true });
    toast('Obvestila so vklopljena');
    this.send('Obvestila so vklopljena', 'Ko dispečer objavi razpored ali ga spremeni, dobiš obvestilo.', 'preizkus');
    /* Dovoljenje je bilo dano s pritiskom (na iPhonu je to pogoj): takoj vpiši potisni žeton. */
    try { if (typeof initWebPush === 'function') initWebPush(true); } catch(e){}   // izrecen pritisk: brez omejitve na 2 minuti
    scheduleRender();
  },
  async send(title, body, tag){
    const b = this.androidBridge();
    if (b){ try { b.notify(String(title || ''), String(body || ''), String(tag || '')); return true; } catch(e){} }
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.ready){
        const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 1500))]);
        if (reg && reg.showNotification){
          await reg.showNotification(title, { body, tag, lang:'sl', icon:'icons/icon-192.png', badge:'icons/icon-32.png', data:{ url:location.pathname + location.search + '#moji' } });
          return true;
        }
      }
    } catch(e){}
    try { new Notification(title, { body, tag }); return true; } catch(e){ return false; }
  }
};
const datePrefix = date => { const t = todayStr(); return date === t ? '' : date === addDays(t, 1) ? 'Jutri: ' : date === addDays(t, -1) ? 'Včeraj: ' : fmtShort(date) + ': '; };
const slN = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : (n === 3 || n === 4) ? few : many;
const crewSig = doc => JSON.stringify([doc.vehId, doc.vehName, doc.depart, doc.names,
  Object.entries(doc.rides || {}).map(([id, r]) => [id, r.nr, r.pickT, r.dropT, r.time, r.name, r.from, r.to, r.mode, r.note, !!r.canc]).sort(),
  (doc.trips || []).map(t => [t.kind, t.depart, (t.stops || []).map(s => s.t).join('|')])]);
/* Identiteta dokumenta posadke = vsebina razporeda + oznaka objave (pubAt).
   pubAt se spremeni ob vsaki objavi, tudi ko je razpored enak; takrat posadka dobi novo obvestilo. */
const crewKey = doc => doc ? crewSig(doc) + '|' + String(doc.pubAt || '') : '';
function crewNotifMsgs(date, oldDoc, doc){
  const pre = datePrefix(date);
  if (!doc) return oldDoc ? [{ title:pre + 'Razpored preklican', body:'Razpored za ta dan je umaknjen.', tag:'kp-crew-' + date }] : [];
  const n = Object.keys(doc.rides || {}).filter(id => !(doc.rides[id] || {}).canc).length;
  const full = { title:pre + 'Razpored je objavljen', body:`${doc.vehName || 'Vozilo'} · ${n} ${slN(n, 'prevoz', 'prevoza', 'prevozi', 'prevozov')}${doc.depart ? ', štart ' + doc.depart : ''}`, tag:'kp-crew-' + date };
  if (!oldDoc) return [full];
  /* Znova objavljen razpored (tudi nespremenjen) → obvestilo o objavi. */
  const repub = String(doc.pubAt || '') !== String(oldDoc.pubAt || '');
  const o = oldDoc.rides || {}, nw = doc.rides || {}, added = [], changed = [], removed = [], canc = [], uncanc = [];
  Object.keys(nw).forEach(id => {
    const a = o[id], b = nw[id];
    if (!a) added.push(b);
    else if (!!a.canc !== !!b.canc){ if (b.canc) canc.push(b); else uncanc.push(b); }
    else if (a.pickT !== b.pickT || a.dropT !== b.dropT || a.time !== b.time || a.from !== b.from || a.to !== b.to || a.mode !== b.mode || a.note !== b.note) changed.push(b);
  });
  Object.keys(o).forEach(id => { if (!nw[id]) removed.push(o[id]); });
  const parts = [];
  if (canc.length) parts.push(`${canc.length} ${slN(canc.length, 'prevoz odpovedan', 'prevoza odpovedana', 'prevozi odpovedani', 'prevozov odpovedanih')}${canc[0] ? ': ' + [canc[0].pickT, canc[0].name].filter(Boolean).join(' ') : ''}`);
  if (uncanc.length) parts.push(`${uncanc.length} ${slN(uncanc.length, 'prevoz spet velja', 'prevoza spet veljata', 'prevozi spet veljajo', 'prevozov spet velja')}`);
  if (added.length) parts.push(`${added.length} ${slN(added.length, 'nov prevoz', 'nova prevoza', 'novi prevozi', 'novih prevozov')}${added[0] ? ': ' + [added[0].pickT, added[0].name].filter(Boolean).join(' ') : ''}`);
  if (changed.length) parts.push(`${changed.length} ${slN(changed.length, 'sprememba', 'spremembi', 'spremembe', 'sprememb')}: ` + changed.slice(0, 2).map(r => [r.pickT, r.name].filter(Boolean).join(' ')).join(', '));
  if (removed.length) parts.push(`${removed.length} ${slN(removed.length, 'prevoz umaknjen', 'prevoza umaknjena', 'prevozi umaknjeni', 'prevozov umaknjenih')}`);
  if (oldDoc.vehName !== doc.vehName || (oldDoc.names || []).join('|') !== (doc.names || []).join('|')) parts.push(`posadka/vozilo: ${doc.vehName || ''} ${(doc.names || []).join(', ')}`.trim());
  if (oldDoc.depart !== doc.depart) parts.push(`štart ob ${doc.depart || '–'}`);
  if (!parts.length) return repub ? [full] : [];
  return [{ title:pre + (repub ? 'Razpored je objavljen' : 'Razpored je posodobljen'), body:repub ? full.body + ' · ' + parts.join(' · ') : parts.join(' · '), tag:'kp-crew-' + date }];
}
function crewNotify(date, oldDoc, doc){
  if (!ME || !isCrew() || !NOTIF.supported()) return;
  const sig = crewKey(doc), seen = NOTIF.seen(date);
  /* V APK-ju vsa obvestila dostavi nativna FCM plast (ospredje, ozadje, zaklenjen zaslon, zaprta aplikacija).
     Tu samo zabeležimo stanje, da ne pride do podvojenih obvestil. */
  if (NOTIF.androidBridge()){ NOTIF.markSeen(date, sig); return; }
  // Prvi stik s tem dnem na tej napravi: brez obvestila (tudi ob prijavi), samo zabeleži.
  if (seen === null){ NOTIF.markSeen(date, sig); return; }
  if (seen === sig) return;
  NOTIF.markSeen(date, sig);
  if (!NOTIF.enabled()) return;
  crewNotifMsgs(date, oldDoc, doc).forEach(m => NOTIF.send(m.title, m.body, m.tag));
}
function updateUserRoleLabel(){
  if (!ME) return;
  const el = $('#uRole'); if (!el) return;
  if (!isCrew()){ el.textContent = ROLES[ME.role] || ME.role; return; }
  const date = Object.keys(CREW.docs).sort().find(d => CREW.docs[d] && CREW.docs[d].roles && CREW.docs[d].roles[ME.id]);
  const r = date ? CREW.docs[date].roles[ME.id] : '';
  if (!r){ el.textContent = ROLES[ME.role] || ME.role; return; }
  el.textContent = (date === todayStr() ? 'Danes: ' : fmtShort(date) + ': ') + (CREW_DAY_ROLES[r] || r);
}
/* Kaj točno velja za obvestila na tej napravi – brez ugibanja. */
function pushStatusLine(){
  if (NOTIF.androidBridge()) return 'Obvestila pošilja Android s potisnimi sporočili Firebase: prispejo ob zaklenjenem zaslonu in ko je aplikacija zaprta.';
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  if (ios && !standalone) return 'Na iPhonu obvestila ob zaprti aplikaciji delujejo le, če je aplikacija dodana na domači zaslon: v Safariju pritisni Deli → Dodaj na domači zaslon in jo odpiraj od tam (iOS 16.4 ali novejši).';
  const st = NOTIF.pushState;
  if (st === 'nokey') return 'Potisna obvestila na iPhonu še niso vklopljena: v config.js manjka ključ Web Push (VAPID) – Firebase → Project settings → Cloud Messaging → Web Push certificates → Generate key pair → vrednost vpiši v webPush.vapidKey. Brez ključa obvestila pridejo le, ko je aplikacija odprta.';
  if (st === 'ok') return 'Ta naprava je prijavljena za potisna obvestila (žeton je shranjen v bazi). Da strežnik res pošilja, pritisni »Preizkusi strežnik«.';
  if (st === 'savefail') return 'Žeton za obvestila je nastal, a ga ni bilo mogoče shraniti v bazo (internet ali pravila Firestore). Brez shranjenega žetona strežnik ne more poslati obvestil ob zaprti aplikaciji. Preveri povezavo, objavi novo firestore.rules in pritisni »Vklopi obvestila«.';
  if (st === 'perm') return 'Dovoli obvestila s spodnjim gumbom – brez dovoljenja obvestila ob zaprti aplikaciji niso mogoča.';
  if (st === 'unsupported') return 'Ta brskalnik ne podpira potisnih obvestil ob zaprti aplikaciji. Na iPhonu uporabi dodatek na domačem zaslonu (iOS 16.4+).';
  if (st === 'error') return 'Potisnih obvestil ni bilo mogoče vklopiti. Poskusi znova; če ne uspe, preveri povezavo in osveži stran.';
  return 'Obvestila se prikažejo, ko je aplikacija odprta. Za obvestila ob zaprti aplikaciji ju vklopi spodaj.';
}
function notificationCardHTML(){
  const p = NOTIF.permission(), on = NOTIF.enabled();
  const st = on ? '<span class="chip ok">vklopljena</span>' : p === 'denied' ? '<span class="chip bad">zavrnjena</span>' : p === 'unsupported' ? '<span class="chip">niso na voljo</span>' : '<span class="chip">izklopljena</span>';
  /* Težava ali rezultat preizkusa mora biti viden brez iskanja: kartica se odpre sama in v naslovu pokaže opozorilo. */
  const warn = on && (['savefail', 'error'].includes(NOTIF.pushState) || ['bad', 'noreply', 'error'].includes(NOTIF.testState));
  const open = warn || NOTIF.testState !== 'idle';
  return `<details class="card card-pad" style="margin-top:10px"${open ? ' open' : ''}><summary><b>Obvestila</b> ${st}${warn ? ' <span class="chip bad">težava</span>' : ''}</summary>
    <div class="stack" style="gap:10px;margin-top:10px">
    <p class="hint" style="margin:0">Obvestilo dobiš, ko dispečer objavi razpored, ko so med dnevom razdeljeni novi odvozi in ob vsaki spremembi (ura, vozilo, posadka).</p>
    <p class="hint" style="margin:0">${esc(pushStatusLine())}</p>
    <div class="row" style="gap:6px">${on ? '<button type="button" class="btn sm" data-act="notifTest">Preizkusi obvestilo</button>' + (BACKEND === 'firebase' ? '<button type="button" class="btn sm" data-act="pushTest">Preizkusi strežnik</button>' : '') + (warn ? '<button type="button" class="btn sm primary" data-act="notifOn">Vklopi obvestila</button>' : '') + '<button type="button" class="btn sm ghost" data-act="notifOff">Izklopi</button>' : (p === 'denied' ? '<span class="hint">Dovoli obvestila v nastavitvah brskalnika za to stran, nato osveži.</span>' : '<button type="button" class="btn sm primary" data-act="notifOn">Vklopi obvestila</button>')}</div>
    ${NOTIF.testMsg ? `<p class="hint" style="margin:0"><b>${NOTIF.testState === 'ok' ? 'Strežnik deluje.' : NOTIF.testState === 'wait' ? 'Preizkus …' : 'Težava:'}</b> ${esc(NOTIF.testMsg)}</p>` : ''}
    </div></details>`;
}

/* ---------- Objava ---------- */
function planSig(date){
  const plan = computePlan(date);
  const rides = ensureDay(date).filter(r => plan.assign[r.id]).map(r => [r.id, r.name, r.time, r.from, r.to, r.phone, r.mode, r.note]);
  return hashStr(JSON.stringify([plan.crews.map(c => [c.id, c.driver.name, c.escorts.map(e => e.name), (c.helpers || []).map(h => h.name), c.trips.map(t => [fmtT(t.depart), t.rides.map(r => r.id)])]), rides]));
}
function publishState(date){
  const p = S.published[date]; if (!p || !p.at) return 'ni';
  return p.sig === planSig(date) ? 'ok' : 'spremenjeno';
}
/* opts.quiet = tiho osveževanje dnevnih dokumentov posadke (brez nove objave).
   Uporabi se, ko dispečer prevoz odpove/prekliče ali izbriše: voznikovo stanje se mora
   spremeniti takoj, brez ročnega klikanja »Objavi znova«. */
async function publishDay(date, opts){
  if (!can('publish')) return { ok:false, msg:'Nimaš pravice za objavo.' };
  const quiet = !!(opts && opts.quiet), prevPub = S.published[date] || null;
  // Počisti predpomnilnik razporeda, da se spremembe (npr. izbrisani prevozi) upoštevajo
  if (typeof PLAN_CACHE !== 'undefined') PLAN_CACHE.clear();
  // pred objavo počakaj na cestne podatke (prvi izračun jih samo zahteva), da so objavljeni časi izračunani po dejanskih cestah
  computePlan(date); if (!quiet){ try { await ROUTE.settle(); } catch(e){} }
  const plan = computePlan(date);
  const at = quiet && prevPub && prevPub.at ? prevPub.at : new Date().toISOString();
  const pubAt = quiet && prevPub && (prevPub.pubAt || prevPub.at) ? (prevPub.pubAt || prevPub.at) : at;
  const runs = [], noAccount = new Set(), ridesAssigned = new Set();
  for (const c of plan.crews){
    if (!c.trips.length) continue;
    const members = [c.driver, ...c.escorts, ...(c.helpers || [])], staffs = members.map(staffOfDuty);
    const uids = [...new Set(staffs.map(s => s && s.userId).filter(Boolean))];
    /* Vloga v posadki za ta dan: voznik vozi, spremljevalec spremlja. Račun ni vezan na vlogo,
       zato se v aplikaciji posadke pokaže tisto, kar je dispečer izbral za ta dan. */
    const roles = {}, crewRoles = [];
    members.forEach((m, i) => {
      const r = i === 0 ? 'voznik' : (i <= c.escorts.length ? 'spremljevalec' : ((m.role === 'student' || m.role === 'dijak') ? m.role : 'spremljevalec'));
      crewRoles.push({ name:m.name, role:r });
      const uid = staffs[i] && staffs[i].userId; if (uid) roles[uid] = r;
      if (!uid) noAccount.add(m.name);
    });
    const key = date + '_' + c.id, rides = {}, trips = [];
    c.trips.forEach(t => {
      t.rides.forEach(r => {
        const hit = rideById(date, r.id); if (!hit) return;
        const rr = hit.r, p = patientById(rr.patientId), n = p ? (p.naloge || []).find(x => x.id === rr.nalogId) : null;
        rides[r.id] = { nr:hit.nr, name:rr.name, time:rr.time, from:rr.from, to:rr.to, phone:rr.phone, mode:rr.mode, note:rr.note || '', dia:rr.dia || '', color:p && p.color >= 0 ? p.color : -1,
          nalog:n ? { v:NALOG_VRSTE[n.vrsta].l, st:n.stevilka } : null, pickT:fmtT(plan.assign[r.id].t), dropT:(t.ev && (t.ev.nEst || t.ev.nWait) ? '~' : '') + fmtT(plan.assign[r.id].dropT), kind:t.kind };
        ridesAssigned.add(r.id);
      });
      trips.push({ id:t.id, kind:t.kind, anchor:tripTitle(t) || t.anchor.label || '', depart:fmtT(t.depart), est:!!(t.ev && t.ev.nEst), stops:t.stopsAbs.map(s => ({ t:fmtT(s.t), type:s.type, label:s.pt.label || (s.type === 'do' && t.kind === 'to' ? (t.anchor.label || '') : ''), rideIds:(s.people || []).filter(Boolean).map(r => r.id) })) });
    });
    runs.push({ key, vehId:c.id, vehName:c.vehicle.name, uids, names:members.map(m => m.name), roles, crewRoles, rides, trips, depart:fmtT(c.firstDepart), rideIds:Object.keys(rides) });
  }
  /* Odpovedani prevozi ostanejo v dnevnem dokumentu z oznako canc, da voznik vidi, da je prevoz
     odpovedan (in ne izgine brez razlage). Izbrisani prevozi v dokumentu ne obstajajo več. */
  ensureDay(date).forEach(r => {
    if (!isFilled(r) || !(r.odpovedano || r.status === 'preklicana') || plan.assign[r.id]) return;
    const hit = rideById(date, r.id); if (!hit) return;
    const run = runs.find(x => x.key === r.runKey) || null; if (!run || run.rides[r.id]) return;
    const p = patientById(r.patientId), n = p ? (p.naloge || []).find(x => x.id === r.nalogId) : null;
    run.rides[r.id] = { nr:hit.nr, name:r.name, time:r.time, from:r.from, to:r.to, phone:r.phone, mode:r.mode, note:r.note || '', dia:r.dia || '', color:p && p.color >= 0 ? p.color : -1,
      nalog:n ? { v:NALOG_VRSTE[n.vrsta].l, st:n.stevilka } : null, pickT:r.time || '', dropT:'', kind:rideDir(r), canc:true };
  });
  if (!runs.length && !quiet) return { ok:false, msg:'Ni posadke s prevozi. Najprej sestavi razpored.' };
  const prev = (S.published[date] && S.published[date].runs) || [];
  const runJobs = [], crewJobs = [];
  for (const r of runs){
    runJobs.push(DB.set('runs/' + r.key, { date, vehId:r.vehId, vehName:r.vehName, uids:r.uids, names:r.names, rideIds:r.rideIds, at, by:ME.name }));
    /* pubAt: oznaka vsake objave (tudi če je razpored enak) → strežnik pošlje obvestilo ob vsaki objavi */
    r.uids.forEach(u => crewJobs.push(DB.set('crew/' + date + '_' + u, { date, vehId:r.vehId, vehName:r.vehName, runKey:r.key, uid:u, uids:r.uids, names:r.names, roles:r.roles, crewRoles:r.crewRoles, depart:r.depart, trips:r.trips, rides:r.rides, pubAt, at, by:ME.name })));
  }
  // posadke, ki jih novi razpored ne vsebuje več
  prev.forEach(o => {
    const still = runs.find(r => r.key === o.key);
    if (!still) runJobs.push(DB.set('runs/' + o.key, { date, vehId:o.vehId || '', vehName:o.vehName, uids:[], names:[], rideIds:[], at, by:ME.name, withdrawn:true }));
    (o.uids || []).forEach(u => { if (!still || !still.uids.includes(u)) crewJobs.push(DB.del('crew/' + date + '_' + u)); });
  });
  // najprej "runs" (pravila za dogodke jih potrebujejo), nato razpored posameznih članov posadke
  await Promise.all(runJobs);
  await Promise.all(crewJobs);
  ensureDay(date).forEach(r => {
    const a = plan.assign[r.id];
    if (a){ r.runKey = date + '_' + a.crewId; if (!r.status || r.status === 'nova' || r.status === 'odklonjena') r.status = 'dodeljena'; }
  });
  S.published[date] = { at, pubAt, by:ME.name, sig:planSig(date), runs:runs.map(r => ({ key:r.key, vehId:r.vehId, vehName:r.vehName, uids:r.uids, names:r.names, n:r.rideIds.length })) };
  if (!quiet) audit('razpored.objavljen', { datum:date, vozila:runs.length, prevozov:ridesAssigned.size, prilagoditve:plan.bends.map(b => b.k) });
  save();
  return { ok:true, runs:runs.length, rides:ridesAssigned.size, noAccount:[...noAccount] };
}
/* Takojšnje osveževanje dnevnega razporeda pri posadki po odpovedi ali brisanju prevoza.
   Dokument se prepiše brez nove objave (pubAt ostane), zato voznik ne dobi lažnega
   obvestila »Razpored je objavljen«, ampak »prevoz odpovedan« oz. »prevoz umaknjen«. */
async function syncCrewDay(date){
  try {
    if (!can('publish')) return;
    const pub = S.published[date]; if (!pub || !pub.at) return;
    await publishDay(date, { quiet:true });
    scheduleRender();
  } catch(e){ console.error(e); }
}

/* ---------- Dispečer: sprejem dogodkov posadke ---------- */
function onRuns(changes){
  changes.forEach(c => {
    if (!c.data){ delete RUNS[c.id]; if (SY.runUnsubs[c.id]){ SY.runUnsubs[c.id](); delete SY.runUnsubs[c.id]; } return; }
    RUNS[c.id] = c.data;
    if (!SY.runUnsubs[c.id] && DB) SY.runUnsubs[c.id] = DB.watchCol('runs/' + c.id + '/events', ch => onEvents(c.id, ch));
  });
  remoteChanged();
}
function onEvents(key, changes){
  const m = EVENTS[key] = EVENTS[key] || {};
  changes.forEach(c => { if (c.data) m[c.id] = c.data; else delete m[c.id]; });
  remoteChanged();
}
const sortedEvents = key => Object.values(EVENTS[key] || {}).sort((a, b) => String(a.c || a.t).localeCompare(String(b.c || b.t)));
function applyAllEvents(){
  if (!ME || !isStaffRole()) return false;
  let changed = false;
  for (const key of Object.keys(EVENTS)){
    const run = RUNS[key]; if (!run || !run.date) continue;
    const day = S.rides[run.date]; if (!day) continue;
    const byRide = {};
    sortedEvents(key).forEach(e => { (byRide[e.rideId] = byRide[e.rideId] || []).push(e); });
    for (const [rid, evs] of Object.entries(byRide)){
      const r = day.find(x => x.id === rid); if (!r) continue;
      const times = { ...(r.times || {}) };
      evs.forEach(e => { if (CASI_KLJUC[e.status]) times[e.status] = e.t; });
      const last = evs[evs.length - 1];
      const sameT = JSON.stringify(times) === JSON.stringify(r.times || {});
      if (!sameT){ r.times = times; changed = true; }
      if (r.status !== last.status){ r.status = last.status; r.statusBy = last.by || ''; changed = true; }
      if (last.status === 'zakljucena' && !r.done){ r.done = true; r.doneAt = times.zakljucena || last.t; if (!r.doneBy) r.doneBy = (run.names || []).join(', '); changed = true; }
      if (last.status === 'odklonjena' && r.pin){ r.pin = ''; changed = true; }
      if (last.note && r.statusNote !== last.note){ r.statusNote = last.note; changed = true; }
    }
  }
  if (changed){ save(); PLAN_CACHE.clear(); }   // avto-osveževanje razporeda ob spremembi statusa posadke (sprejeta/na_poti ...)
  return changed;
}
SY.onRemote = () => { if (isStaffRole()) applyAllEvents(); scheduleRender(); };

/* ---------- Dispečer: pogled "Živo" ---------- */
const ST_ORDER = ['odklonjena', 'ni_doma', 'na_kraju', 'na_poti', 'v_vozilu', 'sprejeta', 'dodeljena', 'nova', 'na_cilju', 'zakljucena', 'preklicana'];
const stChip = st => { const d = STATUSI[st] || STATUSI.nova; return `<span class="chip st-${st} ${d.tone}">${esc(d.s)}</span>`; };
function timesChips(r){
  const t = r.times || {};
  return STATUS_FLOW.filter(k => CASI_KLJUC[k] && t[k]).map(k => `<span class="chip mono" title="${esc(STATUSI[k].l)}">${esc(STATUSI[k].s)} ${timeOf(t[k])}</span>`).join('');
}
function liveSummary(date){
  const rows = filledRides(date).filter(x => x.r.status && x.r.status !== 'nova');
  const c = {}; rows.forEach(x => { c[x.r.status] = (c[x.r.status] || 0) + 1; });
  return c;
}
function liveRows(date){
  const published = S.published[date], out = [];
  filledRides(date).forEach(({ r, nr }) => { out.push({ r, nr, run:(published && published.runs || []).find(o => o.key === r.runKey) || null }); });
  return out;
}

/* ---------- Posadka: stanje in dejanja ---------- */
const CREW = { docs:{}, evs:{}, unsubs:[], evUnsub:{}, ready:false, date:null, err:'', startedAt:0 };
/* (Ponovno) naroči se na tri dnevne dokumente, ne da bi pobrisal že prikazane podatke.
   Uporablja se ob vrnitvi v ospredje: WebView po spanju včasih izgubi povezavo in poslušalci
   ne prejemajo več sprememb (zato so se kazali tudi izbrisani prevozi). */
function crewWatch(){
  CREW.unsubs.forEach(u => { try { u(); } catch(e){} }); CREW.unsubs = [];
  Object.values(CREW.evUnsub).forEach(u => { try { u(); } catch(e){} }); CREW.evUnsub = {};
  const today = todayStr(), ds = [addDays(today, -1), today, addDays(today, 1)];
  ds.forEach(d => CREW.unsubs.push(DB.watchDoc('crew/' + d + '_' + ME.id, doc => onCrewDoc(d, doc))));
}
function startCrew(){
  stopCrew();
  CREW.startedAt = Date.now();
  crewWatch();
  CREW.date = todayStr();
}
function stopCrew(){
  CREW.unsubs.forEach(u => { try { u(); } catch(e){} }); CREW.unsubs = [];
  Object.values(CREW.evUnsub).forEach(u => { try { u(); } catch(e){} }); CREW.evUnsub = {};
  CREW.docs = {}; CREW.evs = {};
}
/* Varnostna mreža: tri dnevne dokumente preberi neposredno s strežnika in jih primerjaj s
   tem, kar je v pomnilniku. Tako se nova objava in izbrisani prevozi pokažejo tudi, če je
   poslušalec v WebView zamrl. */
async function refreshCrewDocs(){
  if (!ME || !isCrew() || BACKEND !== 'firebase' || !DB) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  const today = todayStr();
  for (const d of [today, addDays(today, 1), addDays(today, -1)]){
    try {
      const doc = await DB.get('crew/' + d + '_' + ME.id, { server:true });
      const cur = CREW.docs[d] || null;
      if (crewKey(doc) !== crewKey(cur)) onCrewDoc(d, doc);
    } catch(e){}
  }
}
setInterval(() => { try { if (ME && isCrew()) refreshCrewDocs(); } catch(e){} }, 45000);
function onCrewDoc(d, doc){
  const prev = CREW.docs[d];
  crewNotify(d, prev, doc || null);
  // če se runKey spremeni (nova objava), odstrani naročnino na stare dogodke
  if (prev && prev.runKey && (!doc || doc.runKey !== prev.runKey)){
    const u = CREW.evUnsub[prev.runKey]; if (u){ try { u(); } catch(e){} } delete CREW.evUnsub[prev.runKey]; delete CREW.evs[prev.runKey];
  }
  if (doc && doc.runKey){
    CREW.docs[d] = doc;
    if (!CREW.evUnsub[doc.runKey]) CREW.evUnsub[doc.runKey] = DB.watchCol('runs/' + doc.runKey + '/events', ch => onCrewEvents(doc.runKey, ch));
  } else delete CREW.docs[d];
  CREW.ready = true; updateUserRoleLabel(); scheduleRender();
}
function onCrewEvents(key, ch){
  const m = CREW.evs[key] = CREW.evs[key] || {};
  ch.forEach(c => { if (c.data) m[c.id] = c.data; else delete m[c.id]; });
  scheduleRender();
}
function crewRideState(runKey, rideId){
  const evs = Object.values(CREW.evs[runKey] || {}).filter(e => e.rideId === rideId).sort((a, b) => String(a.c || a.t).localeCompare(String(b.c || b.t)));
  const times = {}; evs.forEach(e => { if (CASI_KLJUC[e.status]) times[e.status] = e.t; });
  const last = evs[evs.length - 1];
  return { status:last ? last.status : 'dodeljena', times, last, note:last && last.note || '' };
}
async function sendStatus(date, rideId, status, opts = {}){
  const doc = CREW.docs[date]; if (!doc || !(CASI_KLJUC[status] || ['ni_doma', 'odklonjena'].includes(status))) return false;
  const now = new Date().toISOString();
  const e = { rideId, status, t:opts.t || now, c:now, uid:String(ME.id), by:ME.name };
  if (opts.note) e.note = String(opts.note).slice(0, 200);
  if (opts.corr) e.corr = true;
  try { await DB.add('runs/' + doc.runKey + '/events', e); return true; }
  catch(err){ console.error(err); toast('Pošiljanje ni uspelo. Poskusi znova.'); return false; }
}
const navUrl = addr => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent((addr || '') + ', Slovenija');

/* ---------- Vrnitev v ospredje: osveži stanje in poslušalce ---------- */
function resumeSync(){
  setTimeout(() => {
    try { if (typeof scheduleRender === 'function') scheduleRender(); } catch(e){}
    try { if (BACKEND === 'firebase' && ME && typeof SY !== 'undefined' && !SY.started && typeof startSync === 'function') startSync(); } catch(e){}
    // crew: vedno obnovi poslušalce (WebView lahko po spanju izgubi povezavo) in primerjaj s strežnikom
    try { if (ME && isCrew()){ crewWatch(); refreshCrewDocs(); } } catch(e){}
    // potisni žeton na iPhonu: ob vsaki vrnitvi preveri, ali je še veljaven (iOS ga lahko tiho zamenja)
    try { if (ME && isCrew() && typeof initWebPush === 'function') initWebPush(); } catch(e){}
    // APK: preveri, ali je nativna plast medtem dobila nov FCM žeton (onNewToken), in ga vpiši v bazo
    try { if (ME && isCrew() && typeof saveAndroidToken === 'function') saveAndroidToken(); } catch(e){}
  }, 250);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') resumeSync(); });
window.addEventListener('focus', resumeSync);
window.addEventListener('kp-resume', resumeSync);
window.addEventListener('online', resumeSync);
