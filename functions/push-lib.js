'use strict';
/* Čista logika za potisna obvestila (brez Firebase paketov, da jo je mogoče preizkusiti lokalno:
   node functions/test-push.js). Uporablja jo functions/index.js. */

/* Polja, ki se spremenijo ob vsakem zapisu in sama po sebi ne pomenijo spremembe razporeda. */
const VOLATILE = new Set(['at', 'by', 'pubAt', 'fcmUpdatedAt', 'webUpdatedAt', 'updatedAt', 'ts']);

function stable(o){
  if (o === null || typeof o !== 'object') return o;
  if (Array.isArray(o)) return o.map(stable);
  const out = {};
  Object.keys(o).sort().forEach(k => { if (!VOLATILE.has(k)) out[k] = stable(o[k]); });
  return out;
}
const sig = o => JSON.stringify(stable(o || {}));

/* Podpis postankov: samo vrstni red, ure in prevozi na postanku (ne oznake »ocena« ipd.). */
const tripSig = trips => JSON.stringify((Array.isArray(trips) ? trips : []).map(t => [t && t.kind, t && t.depart, ((t && t.stops) || []).map(s => [s && s.t, ((s && s.rideIds) || []).join(',')])]));

const plural = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : (n === 3 || n === 4) ? few : many;

/* repub = razpored je bil znova objavljen (tudi če je enak prejšnjemu) */
function buildMessage(before, after, repub){
  if (!after) return { title: 'Razpored umaknjen', body: 'Tvoj razpored za ta dan je bil umaknjen.' };
  const n = after.rides ? Object.keys(after.rides).filter(id => !(after.rides[id] || {}).canc).length : 0;
  const full = {
    title: 'Razpored je objavljen',
    body: `${after.vehName || 'Vozilo'} · ${n} ${plural(n, 'prevoz', 'prevoza', 'prevozi', 'prevozov')}${after.depart ? ', štart ' + after.depart : ''}`
  };
  if (!before) return full;
  const o = before.rides || {}, w = after.rides || {};
  let added = 0, changed = 0, removed = 0, canc = 0, uncanc = 0;
  Object.keys(w).forEach(id => {
    const a = o[id], b = w[id];
    if (!a) added++;
    else if (!!a.canc !== !!b.canc){ if (b.canc) canc++; else uncanc++; }
    else if (a.pickT !== b.pickT || a.dropT !== b.dropT || a.time !== b.time || a.from !== b.from || a.to !== b.to || a.mode !== b.mode || a.note !== b.note || a.name !== b.name) changed++;
  });
  Object.keys(o).forEach(id => { if (!w[id]) removed++; });
  const parts = [];
  if (canc) parts.push(`${canc} ${plural(canc, 'prevoz odpovedan', 'prevoza odpovedana', 'prevozi odpovedani', 'prevozov odpovedanih')}`);
  if (uncanc) parts.push(`${uncanc} ${plural(uncanc, 'prevoz spet velja', 'prevoza spet veljata', 'prevozi spet veljajo', 'prevozov spet velja')}`);
  if (added) parts.push(`${added} ${plural(added, 'nov prevoz', 'nova prevoza', 'novi prevozi', 'novih prevozov')}`);
  if (changed) parts.push(`${changed} ${plural(changed, 'sprememba', 'spremembi', 'spremembe', 'sprememb')}`);
  if (removed) parts.push(`${removed} ${plural(removed, 'prevoz umaknjen', 'prevoza umaknjena', 'prevozi umaknjeni', 'prevozov umaknjenih')}`);
  if (before.vehName !== after.vehName || (before.names || []).join('|') !== (after.names || []).join('|')) parts.push('druga posadka/vozilo');
  if (before.depart !== after.depart) parts.push('štart ob ' + (after.depart || '–'));
  /* Spremenjen vrstni red ali ura postankov (trips) brez drugih sprememb: tudi to je sprememba razporeda. */
  if (!parts.length && tripSig(before.trips) !== tripSig(after.trips)) parts.push('spremenjen vrstni red ali ure postankov');
  if (!parts.length) return repub ? full : null;
  return { title: repub ? 'Razpored je objavljen' : 'Razpored je posodobljen', body: repub ? full.body + ' · ' + parts.join(' · ') : parts.join(' · ') };
}

const KEY_RE = /^[A-Za-z0-9_-]{3,48}$/;

/* Vsi žetoni računa: žeton → seznam mest, kjer je shranjen (da ga ob napaki izbrišemo povsod).
   Viri: fcmToken (Android), webToken (zadnja naprava, starejše različice), tokens (polje),
   webTokens (en vnos na napravo: iPhone, drug telefon, računalnik; vsaka naprava ima svoj žeton). */
function tokenMap(user){
  const m = new Map();
  const add = (t, src) => { if (typeof t !== 'string' || !t) return; if (!m.has(t)) m.set(t, []); m.get(t).push(src); };
  user = user || {};
  add(user.fcmToken, { f: 'fcmToken' });
  add(user.webToken, { f: 'webToken' });
  if (Array.isArray(user.tokens)) user.tokens.forEach(x => add(x, { f: 'tokens' }));
  const w = user.webTokens;
  if (w && typeof w === 'object' && !Array.isArray(w)) Object.keys(w).forEach(k => { const e = w[k]; add(e && typeof e === 'object' ? e.t : null, { f: 'webTokens', k }); });
  return m;
}

const DEAD = new Set(['messaging/invalid-registration-token', 'messaging/registration-token-not-registered']);
const isDead = code => DEAD.has(code);

/* Popravek dokumenta users/{uid}, ki odstrani mrtev žeton z vseh mest. fv = FieldValue iz firebase-admin. */
function deadPatch(token, sources, fv){
  const patch = {};
  (sources || []).forEach(s => {
    if (s.f === 'fcmToken') patch.fcmToken = null;
    else if (s.f === 'webToken') patch.webToken = null;
    else if (s.f === 'tokens') patch.tokens = fv.arrayRemove(token);
    else if (s.f === 'webTokens' && KEY_RE.test(String(s.k))) patch['webTokens.' + s.k] = fv.delete();
  });
  return patch;
}

module.exports = { VOLATILE, stable, sig, plural, buildMessage, tokenMap, isDead, deadPatch, KEY_RE };
