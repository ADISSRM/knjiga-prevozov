/* =====================================================================
   v2_13: UKAZ ZA NASLOVE = GURS REGISTER NASLOVOV (lokalni indeks) + ADDROVA (spletno iskanje, isti vir)
   Zakaj: točka hišnega naslova iz uradnega registra (GURS, Register naslovov, CC BY 4.0) je natančnejša od središča naselja ali
   zadetka v OpenStreetMap, ki pogosto nima hišne številke. Zemljevid (OpenStreetMap/Leaflet-slog v 56-map.js), »Zemljevid dneva«, kilometrina
   in razpored se NE spreminjajo: samo dobijo boljše koordinate prek obstoječih poti (geo() v 30-core.js, GEOC.resolve v 37-geocode.js).

   Vrstni red virov točke (prvi, ki ima odgovor, zmaga; ročne točke se nikoli ne prepišejo):
     1. ročni popravek točke naslova (S.geoFix), ročno izbrana točka ustanove/klinike (S.placeGeo »rocno«, vpisana lat/lon)
     2. naslovi.json in uvoženi CSV (ADDR): ročno preverjeni naslovi
     3. GURS Register naslovov, lokalno (ta datoteka): brez omrežja, brez diakritik, točno ujemanje hišne številke
     4. Addrova (GURS prek spletnega API-ja, samo če je vnesen ključ): besedilo naslova, brez imena pacienta
     5. Nominatim (OpenStreetMap), kot doslej
   Podatki GURS niso osebni podatki. Shranjeni so v IndexedDB te naprave (ne v localStorage, ne v bazi pacientov); za vse naprave jih lahko
   prenesete kot gurs.json in položite poleg index.html (enako kot naslovi.json).
   Koordinate GURS so v D96/TM (EPSG:3794); pretvorba v WGS84 (EPSG:4326): d96ToWgs84() spodaj (obratna projekcija GRS80, preizkušena).
   ===================================================================== */
/* D96/TM (EPSG:3794) → WGS84 (EPSG:4326). Prečna Mercatorjeva projekcija, elipsoid GRS80, srednji poldnevnik 15° E, merilo 0,9999, FE 500000, FN −5000000.
   Obratna formula (Snyder): napaka pod milimetrom na območju Slovenije (preizkus: tests/run.js proti neodvisni Krügerjevi projekciji).
   D96 (ETRS89) in WGS84 se razlikujeta za manj kot približno 1 m: za naslove zanemarljivo. */
function d96ToWgs84(E, N){
  const a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), ep2 = e2 / (1 - e2), k0 = 0.9999, lon0 = 15 * Math.PI / 180;
  const x = E - 500000, y = N + 5000000, M = y / k0;
  const mu = M / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const phi1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu) + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const s = Math.sin(phi1), c = Math.cos(phi1), t = Math.tan(phi1);
  const C1 = ep2 * c * c, T1 = t * t, N1 = a / Math.sqrt(1 - e2 * s * s), R1 = a * (1 - e2) / Math.pow(1 - e2 * s * s, 1.5), D = x / (N1 * k0);
  const lat = phi1 - (N1 * t / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720);
  const lon = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / c;
  return { lat:lat * 180 / Math.PI, lon:lon * 180 / Math.PI };
}

const GURS = (() => {
  const SRC = 'GURS Register naslovov';
  const DEF_OBC = 'Brežice, Krško, Sevnica, Kostanjevica na Krki, Bistrica ob Sotli';
  const HOME = 'brezice';
  const MAXROWS = 400000, MAXBYTES = 300 * 1024 * 1024;
  const BOX = { la0:45.3, la1:46.95, lo0:13.3, lo1:16.7 };       // Slovenija z robom: točke izven so napaka v podatkih
  const nk = s => norm(String(s == null ? '' : s)).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const hk = (h, d) => String(h == null ? '' : h).replace(/\D/g, '') + '|' + String(d == null ? '' : d).toLowerCase().replace(/[^a-z0-9]/g, '');
  const cap = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, 120);
  const R = { loaded:false, err:'', onUpdate:null, builtShared:'', builtLocal:'', fetchShared:null };

  let shared = [], local = [], idx = { combos:[], byName:new Map(), n:0 };
  const memo = new Map();

  /* ---------- trajno shranjevanje (IndexedDB; v preizkusih zamenljivo) ---------- */
  function idbStore(){
    const open = () => new Promise((res, rej) => {
      if (typeof indexedDB === 'undefined') return rej(new Error('IndexedDB ni na voljo'));
      let q; try { q = indexedDB.open('kp-gurs', 1); } catch(e){ return rej(e); }
      q.onupgradeneeded = () => { q.result.createObjectStore('kv'); };
      q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error || new Error('IndexedDB ni dosegljiv'));
    });
    const tx = (mode, fn) => open().then(db => new Promise((res, rej) => {
      let out; const t = db.transaction('kv', mode), rq = fn(t.objectStore('kv'));
      rq.onsuccess = () => { out = rq.result; };
      t.oncomplete = () => { db.close(); res(out); };
      t.onerror = t.onabort = () => { db.close(); rej(t.error || new Error('IndexedDB napaka')); };
    }));
    return { get:k => tx('readonly', st => st.get(k)), set:(k, v) => tx('readwrite', st => st.put(v, k)), del:k => tx('readwrite', st => st.delete(k)) };
  }
  let kv = idbStore();

  /* ---------- zapis: { o: občina, n: naselje, u: ulica (lahko ''), h: hišna številka, d: dodatek, lat, lon, p: pošta } ---------- */
  const okPt = (la, lo) => isFinite(la) && isFinite(lo) && la >= BOX.la0 && la <= BOX.la1 && lo >= BOX.lo0 && lo <= BOX.lo1;
  const recKey = r => [nk(r.o), nk(r.n), nk(r.u), hk(r.h, r.d)].join('|');
  const label = r => (r.u ? r.u + ' ' + r.h + (r.d || '') + ', ' + r.n : r.n + ' ' + r.h + (r.d || ''));
  function pack(list){
    const T = { o:[], n:[], u:[] }, ix = { o:new Map(), n:new Map(), u:new Map() };
    const id = (t, v) => { const m = ix[t]; if (!m.has(v)){ m.set(v, T[t].length); T[t].push(v); } return m.get(v); };
    return { v:1, src:SRC, crs:'EPSG:4326', built:new Date().toISOString(), obc:T.o, nas:T.n, ul:T.u, rows:list.map(r => [id('o', r.o), id('n', r.n), id('u', r.u || ''), +r.h, r.d || '', +(+r.lat).toFixed(6), +(+r.lon).toFixed(6), r.p || '']) };
  }
  function unpack(j){
    if (!j || j.v !== 1 || !Array.isArray(j.rows) || !Array.isArray(j.obc) || !Array.isArray(j.nas) || !Array.isArray(j.ul)) return null;
    const out = [];
    for (const a of j.rows){
      if (!Array.isArray(a)) continue;
      const lat = +a[5], lon = +a[6], n = j.nas[a[1]]; if (!okPt(lat, lon) || !n || !isFinite(+a[3])) continue;
      out.push({ o:String(j.obc[a[0]] || ''), n:String(n), u:String(j.ul[a[2]] || ''), h:String(+a[3]), d:String(a[4] || ''), lat, lon, p:String(a[7] || '') });
    }
    return out;
  }

  /* ---------- indeks ---------- */
  function build(){
    const m = new Map();
    for (const r of shared) m.set(recKey(r), r);
    for (const r of local) m.set(recKey(r), r);        // lokalni uvoz je novejši od skupne datoteke
    const combos = new Map(), byName = new Map();
    for (const r of m.values()){
      const name = nk(r.u || r.n), ck = name + '|' + nk(r.n) + '|' + nk(r.o);
      let c = combos.get(ck);
      if (!c){ c = { key:name, u:r.u, n:r.n, o:r.o, home:nk(r.o) === HOME, nn:nk(r.n), on:nk(r.o), by:new Map(), search:name + ' ' + nk(r.n) }; combos.set(ck, c); if (!byName.has(name)) byName.set(name, []); byName.get(name).push(c); }
      c.by.set(hk(r.h, r.d), r);
    }
    idx = { combos:[...combos.values()], byName, n:m.size };
    memo.clear();
    if (typeof PLAN_CACHE !== 'undefined') PLAN_CACHE.clear();
  }

  /* ---------- besedilo naslova → ulica/naselje + hišna številka (+ dodatek) + kraj ---------- */
  function parse(text){
    let s = norm(text).replace(/\b(slovenija|slovenia|slo)\b/g, ' ').replace(/\s+/g, ' ').trim();
    const m = /(?:^|[\s,])(\d{1,4})(?![\d.])\s?([a-z])?(?![a-z0-9])/.exec(s);        // številka z ».« je del imena (Ulica 11. novembra)
    if (!m) return null;
    const name = nk(s.slice(0, m.index)); if (!name) return null;
    const hint = nk(s.slice(m.index + m[0].length).replace(/\b\d{4}\b/g, ' '));
    return { name, h:m[1], d:(m[2] || '').toLowerCase(), hint };
  }
  function lookup(text){
    if (!idx.n) return null;
    const raw = String(text || ''); if (!raw.trim() || !/\d/.test(raw)) return null;
    if (memo.has(raw)) return memo.get(raw);
    let out = null;
    const p = parse(raw);
    if (p){
      const toks = p.name.split(' ');
      let cands = null;
      for (let i = 0; i < toks.length && i < 6 && !cands; i++){ const c = idx.byName.get(toks.slice(i).join(' ')); if (c) cands = c; }   // »SB Brežice, Černelčeva cesta 15«: odreži ime ustanove
      if (cands){
        if (p.hint){
          const hs = p.hint;
          const byN = cands.filter(c => hs === c.nn || hs.includes(c.nn) || (c.nn.length > 3 && c.nn.includes(hs) && hs.length > 3));
          cands = byN.length ? byN : cands.filter(c => hs === c.on || hs.includes(c.on));   // ime naselja ima prednost pred imenom občine (»Brežice« = mesto, ne vsa občina)
        } else if (cands.length > 1){
          const home = cands.filter(c => c.home);
          cands = home.length ? home : cands;
        }
        if (cands.length === 1){
          const r = cands[0].by.get(hk(p.h, p.d));
          if (r) out = { lat:r.lat, lon:r.lon, rec:r, label:label(r), key:nk(label(r)) + '|' + nk(r.o) };
        }
      }
    }
    if (memo.size > 4000) memo.clear();
    memo.set(raw, out);
    return out;
  }
  /* Predlogi za samodokončanje: točno ujemanje hišne številke je prvo, nato začetek ulice, nato vsebovano besedilo. Brez diakritik (norm). */
  function suggest(base, num){
    const out = [];
    if (!idx.n || !base) return out;
    const b = nk(base), toks = b.split(' ').filter(Boolean); if (!toks.length) return out;
    const mm = /^(\d+)([a-z]?)$/i.exec(String(num || '').replace(/\s+/g, ''));
    const numH = mm ? mm[1] : '', numD = mm ? mm[2].toLowerCase() : '', exact = numH ? numH + '|' + numD : '';
    for (const c of idx.combos){
      if (!toks.every(w => c.search.includes(w))) continue;
      const sc = (c.key.startsWith(b) ? 0 : c.key.split(' ').some(w => w.startsWith(b)) ? 1 : 2) - (c.home ? 0.3 : 0);
      const sub = SRC + (c.home ? '' : ' · ' + c.o);
      if (numH){
        const ex = c.by.get(exact);
        if (ex){ const l = label(ex); out.push({ label:l, sub, ins:l, score:sc - 4 }); }
        let k = 0;
        for (const r of c.by.values()){
          if (r === ex || !r.h.startsWith(numH) || (numD && !(r.d || '').toLowerCase().startsWith(numD))) continue;
          const l = label(r); out.push({ label:l, sub, ins:l, score:sc + 0.6 }); if (++k >= 3) break;
        }
      } else if (c.u){
        const l = c.u + ' …' + (c.home ? '' : ' (' + c.n + ')');
        out.push({ label:l, sub:'ulica · ' + c.n + (c.home ? '' : ' · ' + c.o) + ' · dodaj hišno št.', ins:c.u + ' ', score:sc + 0.2 });
      }
      if (out.length > 60) break;
    }
    return out;
  }

  /* ---------- branje datotek: CSV (GURS), GeoJSON (OGC API / WFS), lasten gurs.json ---------- */
  const hn = s => norm(s).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const ALIAS = {
    o:['obcina_naziv', 'obcina', 'ob_naziv', 'ob_ime', 'obcina_ime', 'naziv_obcine'],
    n:['naselje_naziv', 'naselje', 'na_naziv', 'na_ime', 'naselje_ime', 'naziv_naselja'],
    u:['ulica_naziv', 'ulica', 'ul_naziv', 'ul_ime', 'ulica_ime', 'naziv_ulice'],
    h:['hs_stevilka', 'hs', 'hisna_stevilka', 'hs_st', 'hstevilka'],
    d:['hs_dodatek', 'hd', 'dodatek', 'hs_dod', 'hisna_dodatek'],
    p:['postni_okolis_sifra', 'posta', 'ptt', 'postna_stevilka', 'po_sifra'],
    E:['e', 'e_d96', 'd96_e', 'koord_e', 'easting'], N:['n', 'n_d96', 'd96_n', 'koord_n', 'northing'],
    la:['lat', 'latitude', 'sirina', 'y_wgs', 'wgs_lat'], lo:['lon', 'lng', 'long', 'longitude', 'dolzina', 'x_wgs', 'wgs_lon']
  };
  const num = v => { const x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) ? x : NaN; };
  /* Izbere WGS84 točko: D96/TM (E, N) ima prednost, nato lat/lon, nato geometrija (CRS se prepozna po velikosti števil). */
  function pointOf(E, N, la, lo, geom){
    if (isFinite(E) && isFinite(N) && E > 300000 && E < 700000 && N > -100000 && N < 300000){ const c = d96ToWgs84(E, N); if (okPt(c.lat, c.lon)) return [c.lat, c.lon]; }
    if (isFinite(la) && isFinite(lo)){ if (okPt(la, lo)) return [la, lo]; if (okPt(lo, la)) return [lo, la]; }
    if (Array.isArray(geom) && geom.length >= 2){
      const x = +geom[0], y = +geom[1];
      if (x > 300000 && x < 700000 && y > -100000 && y < 300000){ const c = d96ToWgs84(x, y); if (okPt(c.lat, c.lon)) return [c.lat, c.lon]; }
      if (okPt(y, x)) return [y, x];
      if (okPt(x, y)) return [x, y];
    }
    return null;
  }
  function splitLine(line, delim){
    if (line.indexOf('"') < 0) return line.split(delim);
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++){ const ch = line[i]; if (ch === '"'){ if (q && line[i + 1] === '"'){ cur += '"'; i++; } else q = !q; } else if (ch === delim && !q){ out.push(cur); cur = ''; } else cur += ch; }
    out.push(cur); return out;
  }
  /* Skupna obdelava: get(polje) vrne surovo vrednost; sprejme ali zavrne vrstico. */
  function makeSink(obcs){
    const want = obcs && obcs.length ? new Set(obcs.map(nk)) : null;
    const rows = new Map(), by = {}; const st = { total:0, bad:0, other:0, noObc:0 };
    return {
      st, rows, by,
      push(g, pt){
        st.total++;
        const o = cap(String(g.o || '').split('/')[0]), n = cap(String(g.n || '').split('/')[0]);
        if (want && o && !want.has(nk(o))){ st.other++; return; }
        const mh = /^\s*(\d+)\s*([A-Za-z]?)\s*$/.exec(String(g.h == null ? '' : g.h));
        if (!n || !mh || !pt){ st.bad++; return; }
        const r = { o:o || n, n, u:cap(String(g.u || '').split('/')[0]), h:String(+mh[1]), d:(String(g.d || '').trim() || mh[2] || '').toLowerCase().slice(0, 4), lat:+pt[0].toFixed(6), lon:+pt[1].toFixed(6), p:String(g.p || '').replace(/\D/g, '').slice(0, 5) };
        rows.set(recKey(r), r); by[r.o] = (by[r.o] || 0) + 1;
      }
    };
  }
  function parseCsv(text, sink){
    let pos = 0; const len = text.length;
    const next = () => { if (pos >= len) return null; let e = text.indexOf('\n', pos); if (e < 0) e = len; const l = text.slice(pos, e).replace(/\r$/, ''); pos = e + 1; return l; };
    let head = next(); while (head !== null && !head.trim()) head = next();
    if (head === null) return 'Datoteka je prazna.';
    head = head.replace(/^﻿/, '');
    const cnt = ch => head.split(ch).length - 1, delim = [';', ',', '\t', '|'].sort((a, b) => cnt(b) - cnt(a))[0];
    const names = splitLine(head, delim).map(x => hn(x.replace(/"/g, '')));
    const col = k => { for (const a of ALIAS[k]){ const i = names.indexOf(a); if (i >= 0) return i; } return -1; };
    const c = {}; Object.keys(ALIAS).forEach(k => { c[k] = col(k); });
    if (c.n < 0 || c.h < 0 || !((c.E >= 0 && c.N >= 0) || (c.la >= 0 && c.lo >= 0))) return 'Manjkajo stolpci: potrebujem naselje (NASELJE_NAZIV), hišno številko (HS_STEVILKA) in koordinate (E, N v D96/TM ali lat, lon).';
    const g = x => (x >= 0 ? v : null);
    let v, l;
    while ((l = next()) !== null){
      if (!l) continue;
      v = splitLine(l, delim);
      const f = i => (i >= 0 && v[i] != null ? v[i].replace(/^"|"$/g, '').trim() : '');
      sink.push({ o:f(c.o), n:f(c.n), u:f(c.u), h:f(c.h), d:f(c.d), p:f(c.p) }, pointOf(num(f(c.E)), num(f(c.N)), num(f(c.la)), num(f(c.lo)), null));
      if (sink.rows.size > MAXROWS) return 'Preveč naslovov (več kot ' + MAXROWS + '). Določi občine, ki jih potrebuješ.';
    }
    return '';
  }
  function parseJsonSrc(j, sink){
    const arr = Array.isArray(j) ? j : (j && Array.isArray(j.features) ? j.features : null);
    if (!arr) return 'V datoteki ni seznama naslovov (pričakujem GeoJSON »features« ali seznam objektov z lastnostmi GURS).';
    let map = null;
    for (const f of arr){
      const pr = f && typeof f === 'object' ? (f.properties && typeof f.properties === 'object' ? f.properties : f) : null; if (!pr) continue;
      if (!map){ map = {}; const keys = {}; Object.keys(pr).forEach(k => { keys[hn(k)] = k; }); Object.keys(ALIAS).forEach(k => { for (const a of ALIAS[k]) if (keys[a]){ map[k] = keys[a]; break; } }); }
      const gv = k => (map[k] ? pr[map[k]] : '');
      const geom = f.geometry && f.geometry.type === 'Point' ? f.geometry.coordinates : null;
      sink.push({ o:gv('o'), n:gv('n'), u:gv('u'), h:gv('h'), d:gv('d'), p:gv('p') }, pointOf(num(gv('E')), num(gv('N')), num(gv('la')), num(gv('lo')), geom));
      if (sink.rows.size > MAXROWS) return 'Preveč naslovov (več kot ' + MAXROWS + '). Določi občine, ki jih potrebuješ.';
    }
    if (!map) return 'V datoteki ni naslovov.';
    if (!map.n || !map.h) return 'Lastnosti naslovov nimajo naselja ali hišne številke (NASELJE_NAZIV, HS_STEVILKA).';
    return '';
  }
  /* Vrne { rows, total, other, bad, by, err }. text: celotna vsebina datoteke; obcs: seznam občin (prazno = vse). */
  function parse_(text, obcs){
    const res = { rows:[], total:0, other:0, bad:0, by:{}, err:'' };
    const t = String(text || '').replace(/^﻿/, '');
    let err = '';
    const sink = makeSink(obcs);
    if (/^\s*[\[{]/.test(t)){
      let j; try { j = JSON.parse(t); } catch(e){ res.err = 'Datoteka ni veljaven JSON.'; return res; }
      if (j && j.v === 1 && Array.isArray(j.rows)){      // lasten gurs.json
        const list = unpack(j); if (!list) { res.err = 'gurs.json ni veljaven.'; return res; }
        const want = obcs && obcs.length ? new Set(obcs.map(nk)) : null;
        for (const r of list){ sink.st.total++; if (want && !want.has(nk(r.o))){ sink.st.other++; continue; } sink.rows.set(recKey(r), r); sink.by[r.o] = (sink.by[r.o] || 0) + 1; }
      } else err = parseJsonSrc(j, sink);
    } else err = parseCsv(t, sink);
    res.rows = [...sink.rows.values()]; res.total = sink.st.total; res.other = sink.st.other; res.bad = sink.st.bad; res.by = sink.by; res.err = err;
    if (!err && !res.rows.length) res.err = res.other ? 'V datoteki ni naslovov izbranih občin (v datoteki jih je ' + res.other + ' drugih). Preveri imena občin.' : 'V datoteki ni uporabnih naslovov (hišna številka, naselje in koordinate).';
    return res;
  }
  const obcList = s => String(s == null ? DEF_OBC : s).split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);

  /* ---------- naložitev, shranjevanje, brisanje ---------- */
  async function init(){
    try {
      if (R.fetchShared) shared = (await R.fetchShared()) || [];
      else if (typeof location !== 'undefined' && /^https?:$/.test(location.protocol)){
        const r = await fetch('gurs.json', { cache:'no-cache' });
        if (r.ok){ const j = await r.json(); const l = unpack(j); if (l){ shared = l; R.builtShared = j.built || ''; } }
      }
    } catch(e){ shared = []; }
    try { const j = await kv.get('rows'); const l = j ? unpack(j) : null; local = l || []; R.builtLocal = (j && j.built) || ''; } catch(e){ local = []; R.err = 'Pomnilnik te naprave (IndexedDB) ni dosegljiv: uvoz velja samo do zaprtja strani.'; }
    build(); R.loaded = true; if (R.onUpdate) { try { R.onUpdate(); } catch(e){} }
    return info();
  }
  /* Uvoz iz besedila datoteke. Vrne { ok, n, total, by, msg }. Zamenja prejšnji lokalni uvoz (skupna datoteka gurs.json ostane). */
  async function importText(text, o = {}){
    const r = parse_(text, o.obcs != null ? o.obcs : obcList(DEF_OBC));
    if (r.err) return { ok:false, msg:r.err };
    local = r.rows; R.builtLocal = new Date().toISOString();
    let kept = true;
    try { await kv.set('rows', pack(local)); } catch(e){ kept = false; }
    build();
    const names = Object.keys(r.by).sort((a, b) => r.by[b] - r.by[a]);
    const msg = `Prebranih ${r.rows.length} naslovov (${names.slice(0, 6).map(k => k + ' ' + r.by[k]).join(', ')}${names.length > 6 ? ', …' : ''})` + (r.other ? `; preskočenih ${r.other} drugih občin` : '') + (r.bad ? `; ${r.bad} vrstic brez veljavne številke ali koordinat` : '') + '.' + (kept ? '' : ' Pozor: pomnilnik naprave ni dosegljiv, naslovi veljajo samo do zaprtja strani.');
    return { ok:true, n:r.rows.length, total:r.total, by:r.by, msg, kept };
  }
  async function clear(){ local = []; R.builtLocal = ''; try { await kv.del('rows'); } catch(e){} build(); }
  const exportJson = () => pack([...new Map([...shared, ...local].map(r => [recKey(r), r])).values()]);
  function info(){
    const by = {}; for (const c of idx.combos){ by[c.o] = (by[c.o] || 0) + c.by.size; }
    return { loaded:R.loaded, n:idx.n, nLocal:local.length, nShared:shared.length, by, builtLocal:R.builtLocal, builtShared:R.builtShared, err:R.err, src:SRC };
  }
  const count = () => idx.n;
  /* za preizkuse */
  const setStore = s => { kv = s; };
  const setData = (sh, lo) => { shared = sh || []; local = lo || []; build(); R.loaded = true; };

  if (typeof GURS_HOOK !== 'undefined'){ GURS_HOOK.lookup = lookup; GURS_HOOK.suggest = suggest; GURS_HOOK.count = count; }
  /* ---------- Register naslovov prek spleta (GURS OGC API) ----------
     Zakaj: celotne Slovenije (1.103.845 naslovov) ni mogoče imeti v napravi.
     Poizvedba vrne točno hišno številko (E, N v D96/TM) in EID_NASLOV.
     Vsak zadetek se shrani v IndexedDB -> isti naslov drugič dela brez povezave.
     Brez ključa, brez računa, brez piškotkov. */
  const LIVE = (() => {
    const API = 'https://ipi.eprostor.gov.si/wfs-si-gurs-rn/ogc/features/collections/SI.GURS.RN:REGISTER_NASLOVOV/items';
    const DBN = 'kp.gurslive', ST = 'addr', KEEP = 25000, TMO = 5000;
    const TTL = 365 * 864e5;            // zadetek velja leto dni, nato se tiho osveži (ulice se preštevilčijo)
    const mem = new Map();
    let db = null, openPr = null, writes = 0;
    const R = { on:true, calls:0, hits:0, errors:0, lastOk:0 };

    /* ---- shramba (IndexedDB; če ni na voljo, samo pomnilnik te seje) ---- */
    function open(){
      if (db) return Promise.resolve(db);
      if (openPr) return openPr;
      openPr = new Promise(res => {
        let done = false; const fin = v => { if (!done){ done = true; db = v; res(v); } };
        try {
          if (typeof indexedDB === 'undefined') return fin(null);
          const rq = indexedDB.open(DBN, 1);
          rq.onupgradeneeded = () => { try { rq.result.createObjectStore(ST); } catch(e){} };
          rq.onsuccess = () => fin(rq.result);
          rq.onerror = () => fin(null);
          rq.onblocked = () => fin(null);
          setTimeout(() => fin(db || null), 1500);
        } catch(e){ fin(null); }
      });
      return openPr;
    }
    async function dbGet(k){
      if (mem.has(k)) return mem.get(k);
      const d = await open(); if (!d) return null;
      return new Promise(res => {
        try {
          const r = d.transaction(ST, 'readonly').objectStore(ST).get(k);
          r.onsuccess = () => res(r.result || null);
          r.onerror = () => res(null);
        } catch(e){ res(null); }
      });
    }
    async function dbPut(k, v){
      mem.set(k, v);
      const d = await open(); if (!d) return;
      try {
        const s = d.transaction(ST, 'readwrite').objectStore(ST);
        s.put(v, k);
        if (++writes % 200 === 0){                       // mehka meja: najstarejši se brišejo
          let i = 0;
          try {
            const c = s.openCursor();
            c.onsuccess = () => { const x = c.result; if (!x) return; if (++i > KEEP) x.delete(); x.continue(); };
          } catch(e){}
        }
      } catch(e){}
    }

    /* ---- naslov -> polja ---- */
    const esc = v => String(v == null ? '' : v).replace(/'/g, "''");
    const key = f => [nk(f.o || ''), nk(f.n || ''), nk(f.u || ''), String(+f.h), String(f.d || '').toLowerCase()].join('|');

    function split(t){
      const parts = String(t || '').split(',').map(x => x.trim()).filter(Boolean);
      let n = '', rest = parts[0] || String(t || '');
      if (parts.length > 1){
        n = String(parts[parts.length - 1]).replace(/^\d{4}\s+/, '');
        rest = parts.slice(0, -1).join(' ');
      }
      const m = /^(.*?)[\s,]+(\d+)\s*[\/\-–]?\s*([A-Za-z]?)$/.exec(rest.trim());   // 12a, 12 a, 12/a, 12-a
      if (!m) return { o:'', n:n || rest.trim(), u:'', h:'', d:'' };
      return { o:'', n, u:m[1].trim(), h:m[2], d:m[3] || '' };
    }
    function fields(input, o){
      o = o || {};
      let f;
      if (input && typeof input === 'object'){          // { n, u, h, d } — nikoli ne razstavljamo objekta kot besedila
        f = { o:input.o || input.obcina || '', n:input.n || input.naselje || '', u:input.u || input.ulica || '',
              h:(input.h != null ? input.h : (input.hs != null ? input.hs : '')), d:input.d || input.dodatek || '' };
      } else {
        let a = null;
        try { if (typeof parse === 'function') a = parse(String(input || '')); } catch(e){ a = null; }
        if (a && typeof a === 'object' && (a.n || a.naselje || a.u || a.ulica)){
          f = { o:a.o || a.obcina || '', n:a.n || a.naselje || '', u:a.u || a.ulica || '',
                h:(a.h != null ? a.h : (a.hs != null ? a.hs : '')), d:a.d || a.dodatek || '' };
          if (!f.n || !(+f.h)){ const s = split(String(input || '')); if (!f.n) f.n = s.n; if (!f.u) f.u = s.u; if (!(+f.h)) f.h = s.h; if (!f.d) f.d = s.d; }
        } else f = split(String(input || ''));
      }
      if (!f.n && o.naselje) f.n = String(o.naselje);
      if (!f.o && o.obcina) f.o = String(o.obcina);
      if (f.u && f.n && nk(f.u) === nk(f.n)) f.u = '';    // vas brez ulic: »Kapele 9« = naselje Kapele, hišna 9 (v registru je ulica prazna)
      let h = f.h, d = String(f.d || '');
      const mh = /^\s*(\d+)\s*[\/\-–]?\s*([A-Za-z]?)\s*$/.exec(String(h == null ? '' : h));   // h:'15a' / '15 a' / '15/a' -> 15 + 'a' (izrecni d ima prednost)
      if (mh){ h = mh[1]; if (!d) d = mh[2]; }
      return { o:String(f.o || '').trim(), n:String(f.n || '').trim(), u:String(f.u || '').trim(), h,
               d:d.replace(/[^A-Za-z]/g, '').trim() };   // "8/a" -> "a"
    }

    /* ---- CQL (enako, kot ga uporablja uradni iskalnik) ---- */
    function cql(f){
      const p = [];
      if (f.o) p.push("OBCINA_NAZIV='" + esc(f.o) + "'");
      if (f.n) p.push("NASELJE_NAZIV='" + esc(f.n) + "'");
      if (f.u) p.push("ULICA_NAZIV='" + esc(f.u) + "'");
      p.push('HS_STEVILKA=' + (+f.h));
      if (f.d) p.push("HS_DODATEK='" + esc(f.d) + "'");
      return p.join(' AND ');
    }

    /* ---- izbira prave vrstice: ulica + točno ta dodatek (8 ni 8a) ---- */
    const SUF = /\b(ulica|cesta|trg|pot|nabrezje|drevored|prehod|obala|naselje)\b/g;
    function streetEq(a, b){                            // "Kajuhova 8" = "Kajuhova ulica 8"
      const x = nk(a || ''), y = nk(b || '');
      if (!x || !y) return x === y;
      if (x === y) return true;
      const sx = x.replace(SUF, '').replace(/\s+/g, ' ').trim(), sy = y.replace(SUF, '').replace(/\s+/g, ' ').trim();
      return !!sx && !!sy && sx === sy;
    }
    const dkm = (a, b, c, d) => { const r = x => x * Math.PI / 180, h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
    /* Izbere vrstico iz odgovora. Če je znano naselje (o.cen), vzame NAJBLIŽJO to naselju in zavrne zadetke dlje od o.maxOff:
       tako ista ulica ali hišna številka v drugem kraju ne more več postati točka, ki je kilometre stran. */
    function pick(list, f, loose, o){
      o = o || {};
      const ud = String(f.d || '').toLowerCase();
      const un = nk(f.u || '');
      const found = [];
      for (const x of list){
        const pr = (x && x.properties) || x || {};
        if (loose){ if (f.u && !streetEq(pr.ULICA_NAZIV, f.u)) continue; }
        else if (nk(pr.ULICA_NAZIV || '') !== un) continue;
        if (String(pr.HS_DODATEK || '').toLowerCase() !== ud) continue;
        if (+pr.HS_STEVILKA !== +f.h) continue;
        const e = +pr.E, nn = +pr.N;
        if (!isFinite(e) || !isFinite(nn)) continue;
        let ll = null;
        try { ll = d96ToWgs84(e, nn); } catch(err){ ll = null; }
        if (!ll || !okPt(ll.lat, ll.lon)) continue;
        const d = o.cen && isFinite(+o.cen.lat) && isFinite(+o.cen.lon) ? dkm(ll.lat, ll.lon, +o.cen.lat, +o.cen.lon) : 0;
        const tol = Math.max(o.maxOff || 0, 60);                              // središča naselij so lahko nenatančna, zato velikodušno
        const settleExact = !!f.n && nk(pr.NASELJE_NAZIV || '') === nk(f.n);   // register vrne vrstico istega naselja: zaupaj ji (tudi če je središče nenatančno)
        if (o.cen && tol && d > tol && !settleExact) continue;                 // zadetek v drugem kraju: ne zaupaj
        const pr2 = pr, lab = (pr2.ULICA_NAZIV ? pr2.ULICA_NAZIV + ' ' : '') + pr2.HS_STEVILKA + (pr2.HS_DODATEK || '') + ', ' + (pr2.NASELJE_NAZIV || f.n);
        found.push({ d, lat:+ll.lat.toFixed(6), lon:+ll.lon.toFixed(6), label:lab, eid:String(pr2.EID_NASLOV || ''),
          obcina:String(pr2.OBCINA_NAZIV || f.o || ''), posta:String(pr2.POSTNI_OKOLIS_NAZIV || ''), naselje:String(pr2.NASELJE_NAZIV || f.n || ''),
          ulica:String(pr2.ULICA_NAZIV || ''), prec:'hisna', src:'gurs', at:new Date().toISOString() });
      }
      if (!found.length) return null;
      found.sort((a, b) => a.d - b.d);
      const best = found[0]; delete best.d;
      const streets = new Set(found.map(x => nk(x.ulica)));
      if (streets.size > 1) best.warn = f.u ? 'v registru je več enakih naslovov: preveri točko' : 'hišna številka je v več ulicah tega naselja: preveri točko';
      return best;
    }
    /* Ohlapen zapis: '_' v CQL LIKE pomeni kateri koli znak. Tako najdemo tudi naslov, vpisan brez šumnikov
       (»Cernelceva cesta 8« → Černelčeva) ali z malo začetnico (»dobova 25« → Dobova). */
    const wildName = s => String(s == null ? '' : s).trim().split(/\s+/).map(w => !w ? w : (/^[a-z]/.test(w) ? '_' : w[0]) + w.slice(1).replace(/[csz]/gi, '_')).join(' ');
    function cqlLoose(f){
      const p = [];
      if (f.o) p.push("OBCINA_NAZIV LIKE '" + esc(wildName(f.o)) + "'");
      if (f.n) p.push("NASELJE_NAZIV LIKE '" + esc(wildName(f.n)) + "'");
      if (f.u) p.push("ULICA_NAZIV LIKE '" + esc(wildName(f.u)) + "'");
      p.push('HS_STEVILKA=' + (+f.h));
      if (f.d) p.push("HS_DODATEK LIKE '" + esc(wildName(f.d)) + "'");
      return p.join(' AND ');
    }

    /* ---- glavni vstop: GURS.remote('Kajuhova 8, Brežice') ali GURS.remote({n,u,h}) ---- */
    async function lookup(input, o){
      o = o || {};
      if (R.on === false) return null;
      const f = fields(input, o);
      if (!f.n || !(+f.h)) return null;                    // brez naselja ali hišne številke ne ugibamo
      const k = key(f);
      const hit = await dbGet(k);
      const ok = !!hit && isFinite(hit.lat) && isFinite(hit.lon);
      const age = ok ? (Date.now() - Date.parse(hit.at || 0)) : Infinity;
      if (ok && o.recheck !== true && age < TTL){ R.hits++; return Object.assign({}, hit, { cached:true }); }
      const got = await query(f, o);
      if (got){ dbPut(k, got); return got; }
      if (ok){ R.hits++; return Object.assign({}, hit, { cached:true, stale:true }); }   // staro je boljše kot nič
      return null;
    }

    /* ---- več poizvedb, od najožje do najširše; vsaka izbere najbližjo vrstico znanemu naselju ---- */
    async function query(f, o){
      o = o || {};
      const tryQ = async (fields, loose, filter) => {
        const list = await feats(fields, filter);
        return list && list.length ? pick(list, fields, !!loose, o) : null;
      };
      let got = await tryQ(f, false);
      if (got) return got;
      if (f.n){                                                     // »Dobova 25«: hišna številka v naselju, tudi če ulice ni vpisanega
        got = await tryQ(f, true, cql(Object.assign({}, f, { u:'' })));
        if (got && (!got.warn || f.u)) return got;                  // če je številka v več ulicah in ulica ni bila vpisana, ne ugibamo
      }
      if (f.u && f.n){                                              // ulica + številka brez naselja (naselje ni prepoznano)
        got = await tryQ(Object.assign({}, f, { n:'', o:'' }), false);
        if (got) return got;
      }
      got = await tryQ(f, false, cqlLoose(f));                      // brez šumnikov / mala začetnica
      if (got) return got;
      if (f.n){ got = await tryQ(f, true, cqlLoose(Object.assign({}, f, { u:'' })));
        if (got && got.warn && !f.u) got = null; }
      return got || null;
    }
    async function feats(f, filter){
      if (typeof fetch !== 'function') return null;
      const lim = filter ? 40 : 10;
      const url = API + '?filter=' + encodeURIComponent(filter || cql(f)) + '&limit=' + lim + '&f=application/json';
      R.calls++;
      let ac = null, to = 0;
      try {
        ac = (typeof AbortController === 'function') ? new AbortController() : null;
        if (ac) to = setTimeout(() => { try { ac.abort(); } catch(e){} }, TMO);
        const res = await fetch(url, { method:'GET', mode:'cors', credentials:'omit', cache:'no-store',
          referrerPolicy:'no-referrer', signal: ac ? ac.signal : undefined });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const j = await res.json();
        R.lastOk = Date.now();
        return (j && j.features) || [];
      } catch(e){ R.errors++; return null; }
      finally { if (to) clearTimeout(to); }
    }

    function forget(){ try { mem.clear(); } catch(e){} }
    function info(){
      return { on:R.on, calls:R.calls, hits:R.hits, errors:R.errors, lastOk:R.lastOk,
               cached:mem.size, api:API };
    }
    return { lookup, info, forget, key, cql, pick, fields, R };
  })();

  Object.assign(R, { init, remote:LIVE.lookup, live:LIVE, importText, parse:parse_, parseAddr:parse, lookup, suggest, clear, forgetMemo:() => memo.clear(), exportJson, info, count, pack, unpack, label, setStore, setData, obcList, nk, DEF_OBC, SRC, MAXBYTES, okPt });
  return R;
})();

/* Kartica »Register naslovov (GURS)« v Nastavitve → Naslovi in naselja */
const gursObcVal = () => { let v = null; try { v = store.get('kp.gursObc'); } catch(e){} return v == null ? GURS.DEF_OBC : v; };
function gursCard(){
  const i = GURS.info(), m = UI.gursMsg, t = UI.gursTest;
  const obc = Object.keys(i.by).sort((a, b) => i.by[b] - i.by[a]);
  const test = t ? (t.none ? `<p class="hint" style="margin:0" role="status"><span class="chip warn">ni v registru</span> ${esc(t.q)}: GURS tega naslova ne vsebuje (preveri zapis ali uvožene občine).</p>` : `<p class="hint" style="margin:0" role="status"><span class="chip ok">najden</span> <b>${esc(t.label)}</b> · ${esc(t.rec.o)} · ${t.lat.toFixed(6)}, ${t.lon.toFixed(6)} <a href="https://www.openstreetmap.org/?mlat=${t.lat}&amp;mlon=${t.lon}#map=19/${t.lat}/${t.lon}" target="_blank" rel="noopener">odpri na zemljevidu</a></p>`) : '';
  return `<div class="card card-pad stack" id="gurs-card"><div class="card-head" style="margin:0"><h3>Register naslovov (GURS)</h3><span class="chip ${i.n ? 'ok' : 'warn'}">${i.n ? 'naslovov: ' + i.n : 'ni uvožen'}</span>${i.nShared ? `<span class="chip">skupnih: ${i.nShared}</span>` : ''}</div>
    <p class="hint" style="margin:0">Uradni register naslovov (GURS, CC BY 4.0) je <b>glavni vir točk hišnih naslovov</b>. Aplikacija ga išče <b>lokalno</b> (brez omrežja), tudi brez šumnikov, točno ujemanje hišne številke je v predlogih prvo. Koordinate D96/TM (E, N) se pretvorijo v WGS84. Naslovi iz naslovi.json in ročno izbrane točke imajo prednost in se nikoli ne prepišejo. Zemljevid (OpenStreetMap) se ne spremeni.</p>
    <div class="field full"><label for="gursObc">Občine, ki jih uvoziš (ločene z vejico; prazno = vse občine v datoteki)</label><input id="gursObc" type="text" value="${esc(gursObcVal())}" autocomplete="off" spellcheck="false"></div>
    <div class="row"><input type="file" id="gursFile" accept=".csv,.json,.geojson,text/csv,application/json,application/geo+json,text/plain" style="max-width:320px" aria-label="Naloži datoteko Registra naslovov"><button type="button" class="btn sm" data-act="gursExport" ${i.n ? '' : 'disabled'}>Prenesi gurs.json</button><button type="button" class="btn sm danger" data-act="gursClear" ${i.nLocal ? '' : 'disabled'}>Izbriši iz te naprave</button></div>
    ${m ? `<p class="hint" style="margin:0" role="status"><span class="chip ${m.err ? 'bad' : m.warn ? 'warn' : 'ok'}">${m.err ? 'napaka' : 'uvoz'}</span> ${esc(m.t)}</p>` : ''}
    ${obc.length ? `<p class="hint" style="margin:0">V uporabi: ${obc.slice(0, 8).map(k => esc(k) + ' ' + i.by[k]).join(', ')}${obc.length > 8 ? ', …' : ''}${i.builtLocal ? ' · uvoz ' + esc(String(i.builtLocal).slice(0, 10)) : ''}${i.nShared ? ' · skupna datoteka' + (i.builtShared ? ' ' + esc(String(i.builtShared).slice(0, 10)) : '') : ''}.</p>` : ''}
    <form class="row" data-form="gursTest" style="flex-wrap:nowrap"><input type="text" name="q" placeholder="Preveri naslov, npr. Černelčeva cesta 8, Brežice" aria-label="Preveri naslov v registru" autocomplete="off"><button class="btn sm" type="submit">Poišči</button></form>
    ${test}
    <details class="hintdet"><summary>Kako dobim datoteko in kam jo naložim</summary><p class="hint" style="margin:6px 0 0">Register naslovov je odprt podatek GURS (<a href="https://podatki.gov.si/dataset/register-naslovov" target="_blank" rel="noopener">podatki.gov.si</a>; prenos na portalu <a href="https://ipi.eprostor.gov.si/jgp/data" target="_blank" rel="noopener">JGP</a> ali prek storitev WFS/OGC API na isti strani). Naloži datoteko v obliki <b>CSV ali GeoJSON</b> z lastnostmi OBCINA_NAZIV, NASELJE_NAZIV, ULICA_NAZIV, HS_STEVILKA, HS_DODATEK in koordinatama E, N. Uvozijo se samo občine s seznama zgoraj (privzeto Posavje), da je podatkov malo in iskanje hitro. Podatki ostanejo v tej napravi; za vse naprave klikni »Prenesi gurs.json« in datoteko naloži na GitHub poleg index.html (navodila 11.12). Vir: Register naslovov, GURS, CC BY 4.0.</p></details></div>`;
}
async function importGursFile(f){
  if (!f) return;
  if (f.size > GURS.MAXBYTES){ UI.gursMsg = { err:true, t:'Datoteka je prevelika (največ 300 MB). Prenesi samo potrebne občine.' }; rerender(); return; }
  const el = $('#gursObc'); const v = el ? el.value : gursObcVal(); try { store.set('kp.gursObc', v); } catch(e){}
  UI.gursMsg = { t:'Berem datoteko … (večje datoteke trajajo nekaj sekund)' }; rerender();
  await new Promise(r => setTimeout(r, 30));
  let txt = '';
  try {
    const buf = await f.arrayBuffer();
    txt = new TextDecoder('utf-8').decode(buf);
    if (txt.indexOf('�') >= 0){ try { txt = new TextDecoder('windows-1250').decode(buf); } catch(e){} }   // CSV v Windows-1250
  } catch(e){ UI.gursMsg = { err:true, t:'Datoteke ni mogoče prebrati.' }; rerender(); return; }
  const r = await GURS.importText(txt, { obcs:GURS.obcList(v) });
  if (!r.ok){ UI.gursMsg = { err:true, t:r.msg }; toast(r.msg); rerender(); return; }
  let pl = { found:0, items:0 }; try { pl = addrToPlaces({ over:true }); } catch(e){}
  audit('gurs.uvoz', { vrstic:r.n, ustanov:pl.found });
  const m = r.msg + (pl.found ? ` Točko iz registra je dobilo ${pl.found} ustanov in klinik (ročne točke so ostale).` : '');
  UI.gursMsg = { t:m, warn:!r.kept }; toast('Register naslovov uvožen'); rerender();
}
const looksGurs = head => /HS_STEVILKA|NASELJE_NAZIV|OBCINA_NAZIV|ULICA_NAZIV|GURS Register naslovov/i.test(String(head || ''));

/* =====================================================================
   ADDROVA (neobvezno): spletni iskalnik naslovov nad registrom GURS (api.addrova.com, EU)
   POST /v1/geocode { q, country:'SI', limit }, glava X-API-Key. Odgovor: results[] { label, components, location{lat,lon}, precision
   (rooftop | street | centroid), confidence, confidence_level }. Pošlje se SAMO besedilo naslova (brez imena, telefona, naloga, ure).
   Ključ: config.js → addrova.key (velja za vse naprave) ali Nastavitve → Izračun (samo ta naprava). Ključ OBVEZNO omeji na izvor te strani
   (»allowed origins« v konzoli Addrova). Naslovi pacientov so osebni podatki: pred uporabo preveri s pooblaščencem (NAVODILA.md).
   Brez ključa ali izklopljeno: Addrova se nikoli ne pokliče. Pri napaki, kvoti ali izpadu aplikacija nadaljuje z naslednjim virom.
   ===================================================================== */
const ADDROVA = (() => {
  const AC = (window.KP_CONFIG && window.KP_CONFIG.addrova) || {};
  const DEF_URL = 'https://api.addrova.com';
  const base = () => { const u = String(AC.url === undefined ? DEF_URL : AC.url || ''); return /^https:\/\//.test(u) ? u.replace(/\/+$/, '') : ''; };
  const keyVal = () => { let k = ''; try { k = store.get('kp.akey') || ''; } catch(e){} return String(k || AC.key || '').trim(); };
  const configured = () => !!base() && /^[A-Za-z0-9_\-.~]{12,160}$/.test(keyVal());
  const gs = () => (typeof S !== 'undefined' && S && S.settings && S.settings.geocode) || {};
  const enabled = () => configured() && gs().addrova !== false;
  const usable = () => enabled() && Date.now() >= R.coolUntil && !R.dead;
  const mem = new Map();
  const R = { status:'idle', err:'', calls:0, errors:0, hits:0, lastOk:0, coolUntil:0, dead:'', fails:0, timeoutMs:10000, attr:'', onUpdate:null, fetch:(u, o) => fetch(u, o) };
  const dkm = (a, b, c, d) => { const r = x => x * Math.PI / 180, h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
  function setStatus(st, err){ R.status = st; R.err = err || ''; if (R.onUpdate){ try { R.onUpdate(); } catch(e){} } }
  const err = (m, code) => Object.assign(new Error(m), { code });

  async function post(path, body){
    const b = base(); if (!b) throw err('Addrova ni nastavljen (config.js → addrova.url).', 'off');
    if (body && typeof body.q === 'string') body.q = body.q.slice(0, 300);
    if (!configured()) throw err('Ključ Addrova ni vnesen.', 'off');
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw err('Ni povezave z internetom.', 'net');
    R.calls++;
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null, to = setTimeout(() => { if (ac) ac.abort(); }, R.timeoutMs);
    let res;
    try { res = await R.fetch(b + path, { method:'POST', mode:'cors', credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer', headers:{ 'Content-Type':'application/json', 'Accept':'application/json', 'X-API-Key':keyVal() }, body:JSON.stringify(body), signal:ac ? ac.signal : undefined }); }
    catch(e){
      clearTimeout(to); R.errors++; if (++R.fails >= 2) R.coolUntil = Date.now() + 60000;
      const m = e && e.name === 'AbortError' ? 'Addrova ne odgovarja (časovna omejitev).' : 'Brez povezave z Addrova (ali brskalnik zavrača zahtevek: v konzoli Addrova preveri dovoljene izvore ključa).';
      setStatus('error', m); throw err(m, 'net');
    }
    clearTimeout(to);
    let j = null; try { j = await res.json(); } catch(e){ j = null; }
    if (res.status === 401 || res.status === 403){ R.dead = 'Addrova je zavrnil ključ (' + res.status + '): preveri ključ in dovoljene izvore.'; R.errors++; setStatus('error', R.dead); throw err(R.dead, 'auth'); }
    if (res.status === 429){
      const quota = j && j.code === 'quota_exceeded', ra = +(res.headers && res.headers.get && res.headers.get('Retry-After')) || 0;
      R.coolUntil = Date.now() + (quota ? 3600000 : Math.max(5000, ra * 1000)); R.errors++;
      const m = quota ? 'Mesečna kvota Addrova je porabljena: iskanje naslovov počiva, uporablja se naslednji vir.' : 'Addrova omejuje število zahtev: počakam trenutek.';
      setStatus('error', m); throw err(m, 'limit');
    }
    if (res.status === 400) return { results:[], bad:true };
    if (res.status >= 500){ R.errors++; if (++R.fails >= 2) R.coolUntil = Date.now() + 60000; setStatus('error', 'Addrova ima težavo (' + res.status + ').'); throw err('Addrova ima težavo (' + res.status + ').', 'net'); }
    if (!j || !Array.isArray(j.results)){ R.errors++; setStatus('error', 'Neveljaven odgovor Addrova.'); throw err('Neveljaven odgovor Addrova.', 'net'); }
    R.fails = 0; R.lastOk = Date.now(); setStatus('ok');
    try { const at = (Array.isArray(j.attribution) ? j.attribution : []).map(a => a && a.text).filter(Boolean).slice(0, 3).join(' · '); if (at) R.attr = at.slice(0, 300); } catch(e){}   // Addrova zahteva prikaz pripisa ob rezultatu
    return j;
  }
  /* Natančnost iz odgovora: rooftop → hisna (če se hišna številka ujema), street → ulica, centroid → naselje. */
  function precOf(x, q){
    const p = String(x.precision || '');
    const hsq = ((/(?:^|[\s,])(\d{1,4})\s?([A-Za-z])?(?![A-Za-z0-9])/.exec(String(q || '').replace(/(\d)\./g, '$1 ')) || [])[1]) || '';
    if (p === 'rooftop'){
      const hs = String((x.components && x.components.housenumber) || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (hsq && hs){ const qq = norm(q).replace(/[^a-z0-9]/g, ''); if (!qq.includes(hs.replace(/^0+/, ''))) return { prec:'ulica', warn:'Addrova: hišna številka se ne ujema (točka je na ulici)' }; }
      if (String(x.confidence_level || '') === 'low') return { prec:'nejasno', warn:'Addrova: nizka zanesljivost ujemanja, preveri točko' };
      return { prec:'hisna' };
    }
    if (p === 'street') return { prec:'ulica', warn:'Addrova nima te hišne številke (točka je na ulici)' };
    return { prec:'naselje', warn:'Addrova: samo središče kraja' };
  }
  /* Najde točko naslova. o: { cen, maxOff } (središče naselja, ki ga je app prepoznala: zadetek dlje je napačen kraj), { near, maxKm } (ustanova), allowCentroid.
     Vrne { lat, lon, prec, label, warn?, src:'addrova' } ali null. Zavrne z napako (code: off | net | limit | auth). */
  async function find(q, o = {}){
    q = String(q || '').replace(/\s+/g, ' ').trim(); if (!q) return null;
    if (!usable()) throw err(R.dead || 'Addrova trenutno ni na voljo.', R.dead ? 'auth' : 'limit');
    const k = q.toLowerCase();
    let j = mem.get(k);
    if (!j){ j = await post('/v1/geocode', { q, country:'SI', limit:3 }); mem.set(k, j); if (mem.size > 500) mem.delete(mem.keys().next().value); }
    for (const x of j.results){
      const loc = x && x.location, lat = loc ? +loc.lat : NaN, lon = loc ? +loc.lon : NaN;
      if (!isFinite(lat) || !isFinite(lon) || !GURS.okPt(lat, lon)) continue;
      if (o.cen && dkm(lat, lon, o.cen.lat, o.cen.lon) > (o.maxOff || 30)) continue;
      if (o.near && dkm(lat, lon, o.near.lat, o.near.lon) > (o.maxKm || 12)) continue;
      let pr = precOf(x, q); if (pr.prec === 'naselje' && !o.allowCentroid) continue;
      if (o.noPlace && pr.prec === 'hisna' && String(x.confidence_level || '') !== 'high') pr = { prec:'nejasno', warn:'kraj ni naveden ali prepoznan: preveri točko na zemljevidu' };   // enako pravilo kot za OSM
      R.hits++;
      return { lat:+lat.toFixed(6), lon:+lon.toFixed(6), prec:pr.prec, warn:pr.warn || '', label:String(x.label || '').slice(0, 160), src:'addrova' };
    }
    return null;
  }
  async function findAll(q, o = {}){
    q = String(q || '').replace(/\s+/g, ' ').trim(); if (!q || !usable()) return [];
    const j = await post('/v1/geocode', { q, country:'SI', limit:5 }), out = [];
    for (const x of j.results){
      const loc = x && x.location, lat = loc ? +loc.lat : NaN, lon = loc ? +loc.lon : NaN;
      if (!isFinite(lat) || !isFinite(lon) || !GURS.okPt(lat, lon)) continue;
      out.push({ lat:+lat.toFixed(6), lon:+lon.toFixed(6), prec:precOf(x, q).prec, disp:'Addrova (GURS): ' + String(x.label || '').slice(0, 140) });
    }
    return out;
  }
  /* Preizkus: Černelčeva cesta 8, Brežice (naslov ZD Brežice po poslovnem registru) mora biti blizu znane točke postaje. */
  async function test(){
    const t0 = Date.now();
    if (!base()) return { ok:false, msg:'Addrova ni nastavljen (config.js → addrova.url).' };
    if (!configured()) return { ok:false, msg:'Ključ Addrova ni vnesen.' };
    try {
      R.dead = ''; R.coolUntil = 0; R.fails = 0;
      const j = await post('/v1/geocode', { q:'Černelčeva cesta 8, Brežice', country:'SI', limit:1 });
      const x = j.results[0], loc = x && x.location;
      if (!loc || !isFinite(+loc.lat) || !isFinite(+loc.lon)) return { ok:false, ms:Date.now() - t0, msg:'Addrova je odgovoril, a naslova ni našel.' };
      const d = Math.round(dkm(+loc.lat, +loc.lon, BASE_POI.lat, BASE_POI.lon) * 1000);
      return { ok:d < 3000, ms:Date.now() - t0, d, prec:String(x.precision || ''), label:String(x.label || ''), msg:d < 3000 ? 'Povezava deluje.' : 'Addrova je odgovoril, a točka je daleč od postaje (' + d + ' m).' };
    } catch(e){ return { ok:false, ms:Date.now() - t0, msg:e.message, code:e.code }; }
  }
  function clear(){ mem.clear(); R.dead = ''; R.coolUntil = 0; R.fails = 0; setStatus('idle'); }
  const info = () => ({ configured:configured(), on:enabled(), usable:usable(), status:R.status, err:R.err, calls:R.calls, errors:R.errors, hits:R.hits, attr:R.attr, lastOk:R.lastOk, cooling:Math.max(0, R.coolUntil - Date.now()), dead:R.dead, cached:mem.size, host:(() => { try { return new URL(base()).host; } catch(e){ return ''; } })(), keyFromConfig:!!String(AC.key || '').trim(), keyLocal:(() => { try { return !!store.get('kp.akey'); } catch(e){ return false; } })() });
  Object.assign(R, { enabled, configured, usable, find, findAll, test, clear, forget:clear, info, precOf });
  return R;
})();

function addrovaCard(){
  const i = ADDROVA.info(), t = UI.addrovaTest, G = (S.settings.geocode || {});
  const tone = !i.configured ? 'warn' : !i.on ? 'warn' : i.dead || i.status === 'error' ? 'bad' : i.status === 'ok' ? 'ok' : 'info';
  const txt = !i.configured ? 'ključ ni vnesen' : !i.on ? 'izklopljeno' : i.dead ? 'ključ zavrnjen' : i.status === 'error' ? 'napaka' : i.status === 'ok' ? 'deluje' : 'pripravljeno';
  const test = t ? (t.running ? '<span class="chip info">Preverjam …</span>' : `<div class="banner ${t.ok ? '' : 'warn'}"><span>${IC.info}</span><div><b>${t.ok ? 'Addrova deluje' : 'Preizkus ni uspel'}</b>${t.d != null ? ` · ZD Brežice najden ${t.d} m od znane točke (${esc(t.prec || '')}, ${t.ms} ms)` : ''}<br>${esc(t.msg || '')}</div></div>`) : '';
  return `<div class="card card-pad stack" style="gap:12px"><div class="card-head" style="margin:0"><h3>Addrova: naslovi iz registra GURS (neobvezno)</h3><span class="chip ${tone}">${txt}</span></div>
    <div class="banner"><span>${IC.info}</span><div>Če vpišeš ključ, aplikacija za naslov, ki ga ni v lokalnem registru (GURS, zgoraj) ali v naslovi.json, vpraša spletni iskalnik <b>Addrova</b>, ki uporablja isti uradni register (CC BY 4.0). Addrova dobi <b>samo besedilo naslova</b> (brez imena pacienta, telefona, naloga ali ure), ne med tipkanjem, ampak ob izračunu točke. Naslovi pacientov so osebni podatki: pred uporabo to preveri s pooblaščencem za varstvo podatkov. Brez ključa se Addrova nikoli ne pokliče.</div></div>
    <div class="stack" style="gap:8px"><label class="row" style="gap:8px;flex-wrap:nowrap"><input type="checkbox" data-path="settings.geocode.addrova" data-bool="1" ${G.addrova !== false ? 'checked' : ''}> Uporabi Addrova za točke naslovov</label></div>
    <div class="field full"><label for="akey">Ključ API ${i.keyLocal ? '<span class="chip ok">shranjen na tej napravi</span>' : i.keyFromConfig ? '<span class="chip ok">v config.js</span>' : ''}</label>
      <div class="row" style="flex-wrap:nowrap"><input id="akey" type="password" autocomplete="off" spellcheck="false" placeholder="${i.keyLocal ? 'vpiši novega, da zamenjaš' : 'ključ iz konzole Addrova'}"><button type="button" class="btn sm" data-act="akeySave">Shrani</button>${i.keyLocal ? '<button type="button" class="btn sm danger" data-act="akeyClear">Odstrani</button>' : ''}</div>
      <span class="hint">Ključ vpisan tu velja samo za to napravo. Za vse naprave ga vpiši v config.js (addrova.key). V obeh primerih ga v konzoli Addrova omeji na izvor te strani (»allowed origins«); ključ v brskalniku je vedno viden tistemu, ki ima dostop do naprave.</span></div>
    <div class="row"><button type="button" class="btn sm" data-act="addrovaTest" ${i.configured ? '' : 'disabled'}>Preveri Addrova</button><span class="hint">Poskusno iskanje: Černelčeva cesta 8, Brežice (en zahtevek).</span></div>
    ${test}
    <p class="hint" style="margin:0">V tej seji: ${i.calls} zahtevkov${i.errors ? ', ' + i.errors + ' napak' : ''}, ${i.hits} zadetkov${i.host ? ' · strežnik: ' + esc(i.host) : ''}. Vir podatkov: ${esc(i.attr || 'Register naslovov, GURS (CC BY 4.0), prek Addrova')}.</p></div>`;
}
