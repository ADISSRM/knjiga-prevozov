/* =====================================================================
   NASLOVI → TOČKE (brezplačno): ulica in hišna številka iz OpenStreetMap (Nominatim)
   Zakaj: kilometrina OD → DO je točna le, če je točka naslova pravi naslov in ne središče naselja. Za ustanove in klinike so koordinate
   v aplikaciji že znane. Za hišne naslove (»Dobova 25«, »Cesta prvih borcev 18, Brežice«) se tukaj poišče točka, razdaljo po cesti pa
   nato izračuna OSRM (38-routing.js, ROUTE.exact). Tako kilometrina ni več odvisna od Google Zemljevidov.

   Kaj gre ven iz brskalnika: SAMO besedilo naslova (npr. »Dobova 25«), brez imena pacienta, telefona, naloga ali ure. Strežnik vidi še IP naslov
   naprave in izvor strani (Referer), kot zahtevajo pravila javnega strežnika (operations.osmfoundation.org/policies/nominatim).
   Pravila tega strežnika, ki jih aplikacija upošteva: največ 1 zahtevek na sekundo (vrsta, razmik 1,1 s), rezultati se ne iščejo znova
   (pomnilnik seje, polje pacienta gc in ročni popravki S.geoFix), brez samodokončanja med tipkanjem (iskanje šele po potrditvi vnosa).
   Natančnost vsake točke je zapisana (hisna | ulica | naselje | ustanova | rocno) in se pokaže ob kilometrini: ~ pomeni, da OSM za ta naslov
   nima hišne številke. Takrat dispečer točko popravi na zemljevidu (shrani se v S.geoFix in velja za vse naprave).
   Podatki: © prispevajoči k OpenStreetMap (ODbL). Lasten strežnik ali drug Nominatim-združljiv: config.js → geocode.url.
   v2_13: pred Nominatimom se uporabita register naslovov GURS (lokalno, geo() v 30-core.js) in, če je vnesen ključ, Addrova (59-gurs.js);
   Nominatim ostane zadnji vir. Ročni popravki (S.geoFix) imajo vedno prednost.
   ===================================================================== */
const GEOC = (() => {
  const GC = (window.KP_CONFIG && window.KP_CONFIG.geocode) || {};
  const DEF_URL = 'https://nominatim.openstreetmap.org';
  const base = () => { const u = GC.url === undefined ? DEF_URL : String(GC.url || ''); return /^https:\/\//.test(u) ? u.replace(/\/+$/, '') : ''; };
  const gs = () => (typeof S !== 'undefined' && S && S.settings && S.settings.geocode) || { on:true, auto:true };
  const nomOn = () => !!base() && gs().on !== false;
  const addrovaOn = () => typeof ADDROVA !== 'undefined' && ADDROVA.enabled();
  const addrovaUp = () => addrovaOn() && ADDROVA.usable();
  const enabled = () => nomOn() || addrovaOn();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const mem = new Map();          // ključ naslova -> rezultat (samo ta seja)
  const inflight = new Map();
  const neg = new Map();           // naslovi, ki jih OSM ne pozna: 10 minut se ne iščejo znova
  const wait = [];
  let running = false, coolUntil = 0, lastCall = 0;
  const R = { status:'idle', err:'', calls:0, errors:0, lastOk:0, minGap:1100, timeoutMs:12000, onUpdate:null, fetch:(u, o) => fetch(u, o) };

  const PREC = { hisna:'hišna številka', ulica:'samo ulica', nejasno:'kraj ni potrjen', naselje:'središče naselja', ustanova:'ustanova', rocno:'točka na zemljevidu' };
  const RANK = { rocno:0, ustanova:0, hisna:0, ulica:1, nejasno:1, naselje:2 };
  /* Območje Posavja (Brežice, Krško, Sevnica, Kostanjevica). Če v naslovu ni prepoznanega kraja, se išče TU in ne po vsej državi:
     ista ulica v drugem kraju je bila doslej najpogostejši vzrok za točko, ki je kilometre stran. */
  const HOME_BOX = [15.10, 46.16, 15.90, 45.72];
  const exactPrec = p => RANK[p] === 0;
  const worst = (a, b) => (RANK[a] ?? 2) >= (RANK[b] ?? 2) ? a : b;
  const key = t => norm(t).replace(/[,.;]+/g, ' ').replace(/\s+/g, ' ').trim();
  const dkm = (a, b, c, d) => { const r = x => x * Math.PI / 180, h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
  function setStatus(st, err){ R.status = st; R.err = err || ''; if (R.onUpdate){ try { R.onUpdate('status'); } catch(e){} } }

  /* ---------- Ročni popravki točk (S.geoFix: ključ -> [lat, lon, čas]) in točke pacientov (p.gc) ---------- */
  const fixOf = k => { const f = (typeof S !== 'undefined' && S && S.geoFix) ? S.geoFix[k] : null; return f && isFinite(f[0]) && isFinite(f[1]) ? f : null; };
  const patientHit = k => { const ps = (typeof S !== 'undefined' && S && S.patients) || []; for (const p of ps) if (p.gc && p.gc.k === k && p.addr && key(p.addr) === k && isFinite(p.gc.lat) && isFinite(p.gc.lon)) return p.gc; return null; };
  function remember(k, res){
    mem.set(k, res);
    if (res.src !== 'osm' && res.src !== 'addrova' && res.src !== 'gurs') return;
    let any = false;
    for (const p of ((typeof S !== 'undefined' && S && S.patients) || [])) if (p.addr && key(p.addr) === k){ p.gc = { k, lat:+res.lat.toFixed(6), lon:+res.lon.toFixed(6), prec:res.prec, src:res.src, at:new Date().toISOString() }; any = true; }
    if (any && typeof save === 'function') save();
  }
  function setFix(text, lat, lon){
    const k = key(text); if (!k || !isFinite(lat) || !isFinite(lon)) return false;
    S.geoFix = S.geoFix || {}; S.geoFix[k] = [+(+lat).toFixed(6), +(+lon).toFixed(6), new Date().toISOString()];
    mem.delete(k); for (const p of S.patients || []) if (p.gc && p.gc.k === k) delete p.gc;
    save(); return true;
  }
  function clearFix(text){ const k = key(text); if (S.geoFix && S.geoFix[k]){ delete S.geoFix[k]; mem.delete(k); save(); return true; } return false; }
  const hasFix = text => !!fixOf(key(text));

  /* ---------- Kaj je treba iskati ---------- */
  const HR_TOWN = /(hrva|croat|zagreb|samobor|jastrebarsko|krapina)/i;
  function analyse(text){
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) return { mode:'empty', t };
    let g = null; try { g = geo(t); } catch(e){ g = null; }
    if (!g || g.kind === 'prazno') return { mode:'empty', t };
    if (g.kind === 'poi') return { mode:'poi', t, g };
    if (g.kind === 'addr') return { mode:'import', t, g };
    const settl = g.kind === 'naselje' || g.kind === 'mesto';
    if (/\d/.test(t)) return { mode:'search', t, g, cen:settl ? g : null };
    return settl ? { mode:'settlement', t, g } : { mode:'unknown', t, g };
  }
  const isPoint = res => res && isFinite(res.lat) && isFinite(res.lon);

  /* ---------- Naslov → ulica, hišna številka, dodatek, kraj (za strukturirano iskanje) ---------- */
  function parseAddr(text){
    const raw = String(text || '').replace(/\s+/g, ' ').trim();
    if (!raw) return { street:'', num:'', add:'', town:'' };
    const parts = raw.split(',').map(x => x.trim()).filter(Boolean);
    let town = '', rest = raw;
    if (parts.length > 1){
      const tail = parts[parts.length - 1], pm = /^(\d{4})\s+(.+)$/.exec(tail);
      if (pm){ town = pm[2].trim(); rest = parts.slice(0, -1).join(', '); }          // »… 15, 8250 Brežice«
      else if (!/\d/.test(tail)){ town = tail.trim(); rest = parts.slice(0, -1).join(', '); }
    }
    const clean = rest.replace(/\b\d{4}\b/g, ' ').replace(/\s+/g, ' ').trim();
    const re = /(?:^|[\s,])(\d{1,4})(?![\d.])\s?([A-Za-z])?(?![A-Za-z0-9])/g;   // zadnja številka: »Ulica 11. novembra 5« → 5
    let m, last = null;
    while ((m = re.exec(clean))) last = m;
    if (!last) return { street:clean, num:'', add:'', town };
    return { street:clean.slice(0, last.index).replace(/[\s,]+$/, '').trim(), num:last[1], add:(last[2] || '').toLowerCase(), town };
  }

  /* ---------- Nominatim ---------- */
  /* want = hišna številka iz vnosa. Če se številka v zadetku ne ujema, točka NI hišna številka (samo ulica). */
  function classify(x, want){
    const a = x.address || {};
    if (a.house_number || (+x.place_rank >= 28)){
      if (want){
        const hn = String(a.house_number || '').toLowerCase().replace(/[^a-z0-9]/g, ''), w = String(want).toLowerCase().replace(/[^a-z0-9]/g, '');
        if (hn && w && hn !== w && !hn.startsWith(w) && !w.startsWith(hn)) return 'ulica';
      }
      return 'hisna';
    }
    if (x.category === 'highway' || x.class === 'highway' || (+x.place_rank >= 26 && +x.place_rank <= 27)) return 'ulica';
    return 'naselje';
  }
  async function http(path){
    const b = base(); if (!b) throw Object.assign(new Error('Iskanje naslovov ni nastavljeno (config.js → geocode.url).'), { code:'off' });
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw Object.assign(new Error('Ni povezave z internetom.'), { code:'net' });
    const gap = lastCall + R.minGap - Date.now(); if (gap > 0) await sleep(gap);
    lastCall = Date.now(); R.calls++;
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null, to = setTimeout(() => { if (ac) ac.abort(); }, R.timeoutMs);
    let res;
    try { res = await R.fetch(b + path, { method:'GET', mode:'cors', credentials:'omit', cache:'no-store', referrerPolicy:'strict-origin-when-cross-origin', signal:ac ? ac.signal : undefined }); }
    catch(e){ clearTimeout(to); throw Object.assign(new Error(e && e.name === 'AbortError' ? 'Strežnik za naslove ne odgovarja (časovna omejitev).' : 'Brez povezave s strežnikom za naslove.'), { code:'net' }); }
    clearTimeout(to);
    if (res.status === 429){ coolUntil = Date.now() + 60000; throw Object.assign(new Error('Strežnik za naslove omejuje število zahtev (429). Počakam minuto.'), { code:'limit' }); }
    if (res.status === 403 || res.status === 401){ coolUntil = Date.now() + 600000; throw Object.assign(new Error('Strežnik za naslove je zavrnil zahtevek (' + res.status + '): preveri, da stran teče na https in da ni blokiran Referer.'), { code:'blocked' }); }
    if (res.status >= 500) throw Object.assign(new Error('Strežnik za naslove ima težavo (' + res.status + ').'), { code:'net' });
    let j = null; try { j = await res.json(); } catch(e){ j = null; }
    if (!Array.isArray(j)) throw Object.assign(new Error('Neveljaven odgovor strežnika za naslove.'), { code:'net' });
    return j;
  }
  /* Strukturirano iskanje Nominatim (street + city + housenumber) je natančnejše od prostega besedila:
     hišna številka se ne more »izgubiti« med imenom ustanove in krajem. Uporabi se, ko prosto iskanje vrne samo ulico. */
  function structuredPath(p, o = {}){
    const q = ['format=jsonv2', 'addressdetails=1', 'limit=5', 'dedupe=1', 'accept-language=sl', 'countrycodes=' + (o.cc || 'si')];
    if (p.street) q.push('street=' + encodeURIComponent(p.street));
    if (p.city) q.push('city=' + encodeURIComponent(p.city));
    if (p.num) q.push('housenumber=' + encodeURIComponent(p.num));
    if (GC.email) q.push('email=' + encodeURIComponent(GC.email));
    return '/search?' + q.join('&');
  }
  function searchPath(q, o = {}){
    const p = ['format=jsonv2', 'addressdetails=1', 'limit=5', 'dedupe=1', 'accept-language=sl', 'countrycodes=' + (o.cc || 'si'), 'q=' + encodeURIComponent(q)];
    if (o.box){ p.push('viewbox=' + o.box.map(x => x.toFixed(5)).join(','), 'bounded=1'); }
    else if (o.bias){ p.push('viewbox=15.10000,46.15000,16.10000,45.70000'); }          // kraj ni naveden: raje zadetek v Posavju (ne omeji)
    if (GC.email) p.push('email=' + encodeURIComponent(GC.email));
    return '/search?' + p.join('&');
  }
  const queue = job => new Promise((res, rej) => { wait.push({ job, res, rej }); pump(); });
  async function pump(){
    if (running) return; running = true;
    try {
      while (wait.length){
        const w = wait.shift();
        try { w.res(await w.job()); } catch(e){ w.rej(e); }
      }
    } finally { running = false; }
  }

  /* Najdi točko za besedilo naslova. Vrne { lat, lon, prec, src, warn? } ali zavrne z napako (code: empty | off | net | limit | blocked | unknown). */
  function resolve(text, o = {}){
    const an = analyse(text), k = key(text);
    if (an.mode === 'empty') return Promise.reject(Object.assign(new Error('Naslov je prazen.'), { code:'empty' }));
    if (an.mode === 'poi'){ const p = an.g; return Promise.resolve({ lat:p.lat, lon:p.lon, prec:'ustanova', src:'poi' }); }
    const fx = fixOf(k); if (fx) return Promise.resolve({ lat:fx[0], lon:fx[1], prec:'rocno', src:'rocno' });
    if (an.mode === 'import') return Promise.resolve({ lat:an.g.lat, lon:an.g.lon, prec:'hisna', src:an.g.src === 'gurs' ? 'gurs' : 'uvoz' });
    if (an.mode === 'unknown') return Promise.reject(Object.assign(new Error('Naslov ni prepoznan: dodaj kraj ali hišno številko.'), { code:'unknown' }));
    if (an.mode === 'settlement') return Promise.resolve({ lat:an.g.lat, lon:an.g.lon, prec:'naselje', src:'naselje', warn:'brez hišne številke' });
    let stale = null;   // prej shranjena točka, ki NI hišna številka (samo ulica/središče): poskusi jo izboljšati, uporabi pa jo, če omrežja ni
    if (!o.fresh){
      if (mem.has(k)) return Promise.resolve(mem.get(k));
      const pg = patientHit(k);
      if (pg){
        const p0 = { lat:pg.lat, lon:pg.lon, prec:pg.prec || 'hisna', src:pg.src || 'osm' };
        if (exactPrec(p0.prec)) return Promise.resolve(p0);
        stale = p0;
      }
    }
    if (!enabled()) return Promise.reject(Object.assign(new Error('Iskanje naslovov je izklopljeno (Nastavitve → Izračun).'), { code:'off' }));
    if (!(nomOn() && Date.now() >= coolUntil) && !addrovaUp()) return Promise.reject(Object.assign(new Error((nomOn() ? R.err : '') || (addrovaOn() ? (ADDROVA.info().err || 'Addrova trenutno ni na voljo.') : '') || 'Iskanje naslovov počiva (omejitev strežnika).'), { code:'limit' }));
    if (inflight.has(k)) return inflight.get(k);
    if ((neg.get(k) || 0) > Date.now() && !o.fresh) return Promise.reject(Object.assign(new Error('Naslova ni mogoče najti v OpenStreetMap: dodaj kraj ali popravi zapis.'), { code:'unknown' }));
    const p = queue(() => lookup(an, k)).then(r => (stale && (RANK[r.prec] ?? 2) > (RANK[stale.prec] ?? 2)) ? stale : r).catch(e => {
      if (e.code === 'unknown') neg.set(k, Date.now() + 600000);
      else { R.errors++; setStatus('error', e.message); }
      if (stale && ['off', 'net', 'limit', 'blocked'].includes(e.code)){ R.lastOk = Date.now(); return stale; }   // brez omrežja ostane stara točka
      throw e;
    }).finally(() => inflight.delete(k));
    inflight.set(k, p); return p;
  }
  const placeQ = an => { const cen = an.cen; let q = an.t; const town = String((cen && cen.label) || '').split(' - ')[0]; if (cen && town && !norm(q).includes(norm(town))) q += ', ' + town; return q; };
  const isHr = an => HR_TOWN.test(an.t) || (an.g && an.g.kind === 'mesto' && HR_TOWN.test(an.g.label || ''));
  const nomUp = () => nomOn() && Date.now() >= coolUntil;
  /* v2_14: register naslovov GURS prek spleta — za naslove, ki jih uvožena
     datoteka ne vsebuje. Točna hišna številka, brez ključa; zadetek se shrani
     za vedno (glej GURS.live). Nikoli ne ugiba: če hišne številke ni, vrne null
     in nadaljuje po starem (Addrova, Nominatim, središče naselja z opozorilom). */
  async function viaGurs(an){
    if (typeof GURS === 'undefined' || typeof GURS.remote !== 'function') return null;
    if (!an || an.mode !== 'search') return null;               // 'import', 'poi', 'settlement' ne potrebujejo poizvedbe
    if (isHr(an)) return null;                                  // naslov zunaj Slovenije: brez poizvedbe (zahteva 7)
    const cen = an.cen && isFinite(+an.cen.lat) && isFinite(+an.cen.lon) ? an.cen : null;
    const pa = parseAddr(an.t);
    let town = pa.town || (an.g && an.g.kind === 'naselje' ? an.g.label : '') || (cen && cen.label) || '';
    /* v2_15: naslov v poštni obliki »Dobova 25, 8250 Brežice« — hiša je v Dobovi, ne v Brežicah;
       če je del pred vejico znano naselje, uporabi to naselje kot filter za GURS (ne poštno mesto). */
    if (pa.town && pa.street && typeof geo === 'function'){
      const g = geo(pa.street);
      if (g && g.kind === 'naselje' && norm(g.label) === norm(pa.street)) town = g.label;
    }
    const maxOff = cen ? (cen.kind === 'mesto' ? 60 : 60) : 0;
    /* Strukturiran vnos (ulica, naselje, številka) je natančnejši od prostega besedila: ime ustanove pred naslovom ne zmede iskanja. */
    const inp = (pa.street && pa.num) ? { u:pa.street, n:town, h:pa.num, d:pa.add } : an.t;
    try {
      const r = await GURS.remote(inp, { naselje:town, cen, maxOff });
      if (!r || !isFinite(r.lat) || !isFinite(r.lon) || r.prec !== 'hisna') return null;   // samo prava hišna številka
      if (cen && dkm(r.lat, r.lon, cen.lat, cen.lon) > 60) return null;   // zadetek v drugem kraju: ne zaupaj (velikodušno, ker so središča naselij lahko nenatančna)
      if (!cen && dkm(r.lat, r.lon, BASE_POI.lat, BASE_POI.lon) > 90) return null;   // kraj ni prepoznan: ne sprejmi točke po vsej državi
      return { lat:r.lat, lon:r.lon, prec:'hisna', src:'gurs', disp:'GURS: ' + (r.label || ''), warn:r.warn || '' };
    } catch(e){ return null; }
  }
  /* v2_13: Addrova (GURS) pred Nominatimom. Napaka Addrova ni usodna, če je na voljo drug vir. */
  async function viaAddrova(an){
    if (!addrovaUp() || isHr(an)) return null;
    const cen = an.cen;
    try { return await ADDROVA.find(placeQ(an), { cen, maxOff:cen ? (cen.kind === 'mesto' ? 30 : 30) : undefined, noPlace:!cen }); }
    catch(e){ if (!nomUp()) throw e; return null; }
  }
  const done = (k, res) => { R.lastOk = Date.now(); setStatus('ok'); remember(k, res); return res; };
  async function lookup(an, k){
    const gh = await viaGurs(an);
    if (gh && exactPrec(gh.prec)) return done(k, gh);
    const ah = await viaAddrova(an);
    if (ah && exactPrec(ah.prec)) return done(k, ah);
    if (!nomUp()){ if (ah) return done(k, ah); throw Object.assign(new Error('Iskanje naslovov počiva (omejitev strežnika).'), { code:'limit' }); }
    let o;
    try { o = await lookupOsm(an, k); } catch(e){ if (ah) return done(k, ah); throw e; }
    if (ah && (RANK[ah.prec] ?? 2) < (RANK[o.prec] ?? 2)) return done(k, ah);   // Addrova ima ulico, OSM samo kraj
    return o;
  }
  /* Iz seznama Nominatim zadetkov izbere prvega, ki ni v drugem kraju in (če je znan) ima pravo hišno številko. */
  function hitFrom(list, cen, maxOff, want, hasCen){
    for (const x of list){
      const lat = +x.lat, lon = +x.lon; if (!isFinite(lat) || !isFinite(lon)) continue;
      if (cen && dkm(lat, lon, cen.lat, cen.lon) > maxOff) continue;
      return { lat, lon, prec:classify(x, want), src:'osm', disp:String(x.display_name || '').slice(0, 160), hasCen:!!hasCen };
    }
    return null;
  }
  async function lookupOsm(an, k){
    const cen = an.cen, g = an.g, hr = HR_TOWN.test(an.t) || (g.kind === 'mesto' && HR_TOWN.test(g.label || ''));
    const pa = parseAddr(an.t), want = pa.num || '';
    let q = an.t;
    const town = String((cen && cen.label) || '').split(' - ')[0];
    if (cen && town && !norm(q).includes(norm(town))) q += ', ' + town;       // »Cankarjeva 5« brez kraja → naselje, ki ga je app prepoznala
    const o = { cc:hr ? 'hr' : (cen ? 'si' : 'si,hr'), bias:!cen && !hr };
    const maxOff = cen ? (cen.kind === 'mesto' ? 30 : 30) : 1e9;
    let list = [];
    if (cen){ const dLon = cen.kind === 'mesto' ? 0.14 : 0.09, dLat = cen.kind === 'mesto' ? 0.1 : 0.065; list = await http(searchPath(q, { ...o, box:[cen.lon - dLon, cen.lat + dLat, cen.lon + dLon, cen.lat - dLat] })); }
    else if (!hr) list = await http(searchPath(q, { ...o, box:HOME_BOX }));   // kraj ni prepoznan: išči v Posavju, ne po vsej državi
    if (!list.length) list = await http(searchPath(q, o));
    let hit = hitFrom(list, cen, maxOff, want, !!cen);
    /* Prosto iskanje je vrnilo samo ulico ali središče: poskusi še strukturirano (ulica + kraj + hišna številka),
       kjer se hišna številka ne izgubi v imenu ustanove. Boljši zadetek zamenja slabšega. */
    if (hit && !exactPrec(hit.prec) && want && pa.street && town && !hr){
      try {
        const l2 = await http(structuredPath({ street:pa.street, city:town, num:want }, { cc:'si' }));
        const h2 = hitFrom(l2, cen, maxOff, want, !!cen);
        if (h2 && (!hit || (RANK[h2.prec] ?? 2) < (RANK[hit.prec] ?? 2))) hit = h2;
      } catch(e){}
    }
    let res;
    if (hit){
      delete hit.hasCen;
      if (!cen && hit.prec !== 'naselje'){ hit.prec = 'nejasno'; hit.warn = 'kraj ni naveden ali prepoznan: preveri točko na zemljevidu'; }
      else if (hit.prec === 'naselje') hit.warn = 'OSM nima ulice ali hišne številke';
      else if (hit.prec === 'ulica') hit.warn = 'OSM nima te hišne številke (točka je na ulici)';
      else if (hit.prec === 'hisna' && !cen) hit.warn = 'kraj ni naveden: preveri, da je točka v pravem naselju';
      res = hit;
    } else if (cen){
      res = { lat:cen.lat, lon:cen.lon, prec:'naselje', src:'naselje', warn:'naslova ni v OSM: uporabljeno središče naselja' };
    } else {
      throw Object.assign(new Error('Naslova ni mogoče najti v OpenStreetMap: dodaj kraj ali popravi zapis.'), { code:'unknown' });
    }
    R.lastOk = Date.now(); setStatus('ok');
    if (res.src === 'osm') remember(k, res); else mem.set(k, res);
    return res;
  }

  /* Preizkus: poišče Zdravstveni dom Brežice in primerja z znano točko postaje (en zahtevek). */
  async function test(){
    const t0 = Date.now();
    if (!base()) return { ok:false, msg:'Iskanje naslovov ni nastavljeno (config.js → geocode.url).' };
    try {
      const list = await queue(() => http(searchPath('Zdravstveni dom Brežice, Brežice', { cc:'si' })));
      const x = list.find(y => isFinite(+y.lat) && isFinite(+y.lon) && dkm(+y.lat, +y.lon, BASE_POI.lat, BASE_POI.lon) < 3);
      if (!x) return { ok:false, ms:Date.now() - t0, msg:'Strežnik je odgovoril, a Zdravstvenega doma Brežice ni našel v bližini postaje.' };
      const d = Math.round(dkm(+x.lat, +x.lon, BASE_POI.lat, BASE_POI.lon) * 1000);
      setStatus('ok'); R.lastOk = Date.now();
      return { ok:true, ms:Date.now() - t0, d, prec:classify(x), msg:'Povezava deluje.' };
    } catch(e){ setStatus('error', e.message); return { ok:false, ms:Date.now() - t0, msg:e.message, code:e.code }; }
  }

  /* Točka ustanove ali klinike: iskanje po imenu ali naslovu SAMO v bližini znane točke (maxKm), da isto ime drugje ne zavede.
     Vrne { lat, lon, prec, disp } (prec: hisna | ulica) ali null, če OSM nima dovolj natančnega zadetka (središče naselja ni dovolj). */
  async function placeSearch(q, near, maxKm){
    /* Ustanove in klinike: uradni register naslovov GURS je prvi vir (točna hišna številka v stavbi),
       ne šele ime ustanove v OSM. Velja le zadetek znotraj maxKm od znane točke ustanove. */
    if (typeof GURS !== 'undefined' && typeof GURS.remote === 'function'){
      try {
        const g = await GURS.remote(q, { cen:near, maxOff:maxKm });
        if (g && g.prec === 'hisna' && isFinite(g.lat) && isFinite(g.lon) && dkm(g.lat, g.lon, near.lat, near.lon) <= maxKm){
          R.lastOk = Date.now(); setStatus('ok');
          return { lat:g.lat, lon:g.lon, prec:'hisna', disp:'GURS: ' + (g.label || q).slice(0, 140) };
        }
      } catch(e){}
    }
    if (addrovaUp()){
      try {
        const a = await queue(() => ADDROVA.find(q, { near, maxKm }));
        if (a && a.prec !== 'nejasno'){ R.lastOk = Date.now(); setStatus('ok'); return { lat:a.lat, lon:a.lon, prec:a.prec, disp:'Addrova (GURS): ' + (a.label || q).slice(0, 140) }; }
      } catch(e){ if (!nomUp()) throw e; }
    }
    if (!nomOn()) return null;
    const dLat = maxKm / 111, dLon = maxKm / (111 * Math.max(0.2, Math.cos(near.lat * Math.PI / 180)));
    const list = await queue(() => http(searchPath(q, { cc:'si,hr', box:[near.lon - dLon, near.lat + dLat, near.lon + dLon, near.lat - dLat] })));
    for (const x of list){
      const lat = +x.lat, lon = +x.lon; if (!isFinite(lat) || !isFinite(lon) || dkm(lat, lon, near.lat, near.lon) > maxKm) continue;
      const prec = classify(x); if (prec === 'naselje') continue;
      R.lastOk = Date.now(); setStatus('ok');
      return { lat:+lat.toFixed(6), lon:+lon.toFixed(6), prec, disp:String(x.display_name || '').slice(0, 160) };
    }
    return null;
  }
  /* Iskanje za urejevalnik točke (zemljevid): do 6 zadetkov katere koli natančnosti v krogu maxKm; uporabnik izbere pravega in ga po potrebi premakne. */
  async function placeFind(q, near, maxKm){
    const out = [], dupe = (lat, lon) => out.some(o => dkm(o.lat, o.lon, lat, lon) < 0.015);
    // 1) register naslovov GURS, lokalno (brez omrežja), nato 2) Addrova, nato 3) OpenStreetMap
    try { const gh = GURS_HOOK.lookup && GURS_HOOK.lookup(q); if (gh) out.push({ lat:+gh.lat.toFixed(6), lon:+gh.lon.toFixed(6), prec:'hisna', disp:'GURS: ' + gh.label }); } catch(e){}
    let firstErr = null;
    if (addrovaUp()){
      try { (await queue(() => ADDROVA.findAll(q))).forEach(a => { if (!dupe(a.lat, a.lon) && dkm(a.lat, a.lon, near.lat, near.lon) <= maxKm) out.push(a); }); }
      catch(e){ firstErr = e; }
    }
    if (!nomUp()){ if (!out.length && firstErr) throw firstErr; return out.slice(0, 6); }
    let list = [];
    try {
      const dLat = maxKm / 111, dLon = maxKm / (111 * Math.max(0.2, Math.cos(near.lat * Math.PI / 180)));
      list = await queue(() => http(searchPath(q, { cc:'si,hr', box:[near.lon - dLon, near.lat + dLat, near.lon + dLon, near.lat - dLat] })));
    } catch(e){ if (out.length) return out.slice(0, 6); throw e; }
    for (const x of list){
      const lat = +x.lat, lon = +x.lon; if (!isFinite(lat) || !isFinite(lon)) continue;
      if (dupe(lat, lon)) continue;
      out.push({ lat:+lat.toFixed(6), lon:+lon.toFixed(6), prec:classify(x), disp:String(x.display_name || '').slice(0, 160) }); if (out.length >= 6) break;
    }
    R.lastOk = Date.now(); setStatus('ok');
    return out;
  }
  const auto = () => enabled() && gs().auto !== false && (Date.now() >= coolUntil || addrovaUp());
  function clear(){ mem.clear(); neg.clear(); inflight.clear(); coolUntil = 0; setStatus('idle'); }
  /* Ob odjavi pozabi vse naslove iz pomnilnika (točke pacientov ostanejo samo v njihovem zapisu v bazi). */
  function forget(){ clear(); wait.length = 0; }
  const info = () => ({ configured:!!base(), on:enabled(), auto:auto(), status:R.status, err:R.err, calls:R.calls, errors:R.errors, cached:mem.size, queued:wait.length + (running ? 1 : 0), lastOk:R.lastOk, cooling:Math.max(0, coolUntil - Date.now()), host:(() => { try { return new URL(base()).host; } catch(e){ return ''; } })() });
  Object.assign(R, { enabled, auto, resolve, analyse, classify, parseAddr, setFix, clearFix, hasFix, test, clear, forget, info, key, PREC, RANK, exactPrec, worst, searchPath, structuredPath, isPoint, dkm, placeSearch, placeFind });
  return R;
})();

/* =====================================================================
   TOČKE USTANOV IN KLINIK (OpenStreetMap, enkrat, shranjeno)
   Vgrajene točke ustanov so približne, klinike pa imajo točko bolnišnice. Aplikacija zato sama poišče pravo točko za vsako ustanovo
   (po imenu) in vsako kliniko (po naslovu), ki nima ročno vpisane koordinate. Iščejo se SAMO imena in naslovi javnih ustanov, brez podatkov o
   pacientih. Najdena točka se shrani v S.placeGeo (velja za vse naprave) in se več ne išče. Nezanesljivi zadetki (središče naselja ali zadetek
   dlje od znane točke) se zavržejo. Dispečer lahko vsako točko preveri (povezava na OSM) ali ročno popravi v Nastavitve → Ustanove in klinike.
   Zahtevki gredo skozi isto vrsto kot naslovi pacientov (največ 1 na sekundo).
   ===================================================================== */
const PGEO = (() => {
  const st = { running:false, done:0, total:0, found:0, miss:0, err:'', last:'' };
  const tried = new Set();
  let kicked = false;
  const hasXY = v => v != null && v !== '' && isFinite(+v);
  const cfgOn = () => !(window.KP_CONFIG && window.KP_CONFIG.geocode && window.KP_CONFIG.geocode.places === false);
  /* Kaj iskati: { key, q, near, km, what } za vse, kar še nima ročne koordinate */
  function items(){
    const out = [];
    POIS.forEach(p => {
      const b = POI_BASE_XY.get(p.n) || [p.lat, p.lon];
      out.push({ key:p.n, q:p.pq || p.gq || p.n, near:{ lat:b[0], lon:b[1] }, km:p.n === 'KBC Zagreb' ? 25 : 12, what:p === BASE_POI ? 'postaja' : 'ustanova' });
    });
    const places = ((typeof S !== 'undefined' && S && S.places) || []);
    const parents = new Map(POIS.map(p => [p.n, p]));
    places.filter(x => !x.parent && x.n).forEach(x => { if (!hasXY(x.lat) && !hasXY(x.lon) && x.addr) out.push({ key:x.n, q:x.addr, near:{ lat:BASE_POI.lat, lon:BASE_POI.lon }, km:90, what:'ustanova' }); parents.set(x.n, { lat:hasXY(x.lat) ? +x.lat : BASE_POI.lat, lon:hasXY(x.lon) ? +x.lon : BASE_POI.lon }); });
    places.filter(x => x.parent && x.n && x.addr).forEach(x => {
      const par = parents.get(x.parent); if (!par || hasXY(x.lat)) return;
      const pg = pgOf(x.parent), c = pg ? { lat:pg[0], lon:pg[1] } : { lat:par.lat, lon:par.lon };
      out.push({ key:x.parent + ' – ' + x.n, q:x.addr, near:c, km:7, what:'klinika' });
    });
    return out;
  }
  /* Manjka točka ALI je obstoječa točka samo ulica/središče naselja (ne hišna številka): taka točka se poskusi izboljšati
     z uradnim registrom GURS (placeSearch ga zdaj vpraša prvega). Ročne in iz datoteke uvožene točke so zaščitene in se ne dotaknejo. */
  const missing = () => items().filter(i => {
    if (tried.has(i.key)) return false;
    const g = pgOf(i.key);
    return !g || (g[2] && g[2] !== 'hisna' && g[2] !== 'rocno' && g[2] !== 'ustanova');
  });
  const info = () => ({ ...st, missing:missing().length, have:Object.keys((S && S.placeGeo) || {}).length });
  /* Poišče manjkajoče točke (ali vse, če force). Ob omejitvi strežnika ali izpadu povezave se ustavi; naslednjič nadaljuje. */
  async function run(o = {}){
    if (st.running) return info();
    if (typeof ME !== 'undefined' && ME && !isStaffRole()) return info();
    try { if (typeof addrToPlaces === 'function') addrToPlaces({ over:!!(o.force || o.only), only:o.only }); } catch(e){}   // najprej uvoženi naslovi (naslovi.json, CSV): brez omrežja
    if (!GEOC.enabled()) return info();
    const todo = (o.only ? items().filter(i => i.key === o.only) : o.force ? items().filter(i => { const g = pgOf(i.key); return !(g && g[2] === 'rocno'); }) : missing()).filter(i => !isProtectedGeo(pgOf(i.key)));   // ročno izbrane točke, točke iz datoteke naslovi.json in iz registra GURS se nikoli ne prepišejo z iskanjem
    if (o.force || o.only) todo.forEach(i => tried.delete(i.key));
    st.running = true; st.done = 0; st.total = todo.length; st.found = 0; st.miss = 0; st.err = '';
    let unsaved = 0;
    try {
      for (const it of todo){
        if (!GEOC.auto() && !o.force && !GEOC.enabled()) break;
        st.last = it.key; tried.add(it.key);
        let r = null;
        try { r = await GEOC.placeSearch(it.q, it.near, it.km); }
        catch(e){ st.err = e.message || String(e); if (['limit', 'blocked', 'off', 'net', 'auth'].includes(e.code)) break; r = null; }
        st.done++; if (api.onUpdate) api.onUpdate();
        if (r){ S.placeGeo = S.placeGeo || {}; S.placeGeo[it.key] = [r.lat, r.lon, r.prec, new Date().toISOString(), r.disp]; applyPlaceGeo(); st.found++; unsaved++; if (unsaved >= 8){ save(); unsaved = 0; if (api.onUpdate) api.onUpdate(); } }
        else st.miss++;
      }
    } finally {
      st.running = false;
      if (unsaved){ save(); }
      if (api.onUpdate) api.onUpdate();
    }
    return info();
  }
  function clear(key){ if (S.placeGeo && S.placeGeo[key]){ delete S.placeGeo[key]; tried.delete(key); applyPlaceGeo(); save(); return true; } return false; }
  /* Samodejni zagon enkrat na sejo, nekaj sekund po prijavi dispečerja (ne ovira dela). */
  function kick(){
    if (kicked || !cfgOn()) return; kicked = true;
    setTimeout(() => { try { if (cfgOn() && GEOC.auto() && missing().length && !document.hidden) run(); else kicked = false; } catch(e){ kicked = false; } }, 6000);
  }
  const api = { items, missing, info, run, clear, kick, tried, onUpdate:null };
  return api;
})();
