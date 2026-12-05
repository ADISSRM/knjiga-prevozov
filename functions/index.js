const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');

initializeApp();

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
    else if (a.pickT !== b.pickT || a.dropT !== b.dropT || a.time !== b.time || a.from !== b.from || a.to !== b.to || a.mode !== b.mode || a.note !== b.note) changed++;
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
  if (!parts.length) return repub ? full : null;
  return { title: repub ? 'Razpored je objavljen' : 'Razpored je posodobljen', body: repub ? full.body + ' · ' + parts.join(' · ') : parts.join(' · ') };
}

function tokensOf(user){
  const t = [];
  if (typeof user.fcmToken === 'string' && user.fcmToken) t.push(user.fcmToken);
  if (typeof user.webToken === 'string' && user.webToken) t.push(user.webToken);
  if (Array.isArray(user.tokens)) user.tokens.forEach(x => { if (typeof x === 'string' && x) t.push(x); });
  return [...new Set(t)];
}

exports.notifyCrewChange = onDocumentWritten({ document: 'crew/{docId}', region: 'europe-west1' }, async (event) => {
  const before = event.data && event.data.before && event.data.before.exists ? event.data.before.data() : null;
  const after = event.data && event.data.after && event.data.after.exists ? event.data.after.data() : null;
  if (!before && !after) return;
  // vsaka objava (nov pubAt) je obvestilo, tudi če je razpored enak
  const repub = !!before && !!after && before.pubAt !== after.pubAt;
  // samo zapis `at`/`by` ni sprememba razporeda → ne obveščaj
  if (!repub && before && after && sig(before) === sig(after)) return;

  const docId = String(event.params.docId || '');
  const uid = (after && after.uid) || (before && before.uid) || docId.split('_').slice(1).join('_');
  if (!uid) return;

  const msg = buildMessage(before, after, repub);
  if (!msg) return;

  const db = getFirestore();
  const userSnap = await db.collection('users').doc(uid).get();
  if (!userSnap.exists) return;
  const user = userSnap.data() || {};
  if (user.active === false) return;

  const list = tokensOf(user);
  if (!list.length) return;

  const date = (after && after.date) || (before && before.date) || '';
  const tag = 'kp-crew-' + (date || docId);

  /* Dnevnik: brez te vrstice v Firebase → Functions → Logs ni mogoče ugotoviti, ali je
     strežnik sporočilo res oddal in kaj je odgovoril Apple (primer: registration-token-not-registered). */
  console.log('notifyCrewChange', { docId, uid, zetonov: list.length, naslov: msg.title, besedilo: msg.body });

  const resp = await getMessaging().sendEachForMulticast({
    tokens: list,
    notification: { title: msg.title, body: msg.body },
    data: { docId, date: String(date || ''), tag },
    android: {
      priority: 'high',
      collapseKey: tag,
      notification: { channelId: 'kp-notif', tag, sound: 'default', icon: 'ic_launcher' }
    },
    apns: {
      headers: { 'apns-priority': '10', 'apns-collapse-id': tag },
      payload: { aps: { alert: { title: msg.title, body: msg.body }, sound: 'default', badge: 1, 'content-available': 1 } }
    },
    webpush: {
      headers: { Urgency: 'high', TTL: '3600' },
      notification: { title: msg.title, body: msg.body, tag, icon: '/icons/icon-192.png', badge: '/icons/icon-32.png' }
    }
  });

  // počisti neveljavne žetone (samo tiste, ki res ne delujejo več)
  const ref = db.collection('users').doc(uid);
  const patch = {};
  const napake = [];
  resp.responses.forEach((r, i) => {
    if (r.success) return;
    const code = r.error && r.error.code ? r.error.code : '';
    const msg = r.error && r.error.message ? r.error.message : String(r.error || '');
    napake.push((code || 'napaka') + (msg ? ' :: ' + msg : ''));
    if (code !== 'messaging/invalid-registration-token' && code !== 'messaging/registration-token-not-registered') return;
    if (list[i] === user.fcmToken) patch.fcmToken = null;
    else if (list[i] === user.webToken) patch.webToken = null;
  });
  /* Dnevnik: uspeh = Apple/FCM je sporočilo sprejel; neuspeh = žeton je mrtev in ga je treba obnoviti. */
  console.log('notifyCrewChange poslano', { docId, uid, uspeh: resp.successCount, neuspeh: resp.failureCount, kode: napake, zetonov: list.length });
  if (Object.keys(patch).length){ console.log('notifyCrewChange pociscen zeton', { uid, polja: Object.keys(patch) }); await ref.update(patch); }
});
