const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
const { sig, buildMessage, tokenMap, isDead, deadPatch } = require('./push-lib');

initializeApp();

/* Regija mora biti združljiva z lokacijo baze Firestore (eur3 → europe-west1). */
const REGION = 'europe-west1';

/* Pošlje sporočilo na VSE žetone računa (iPhone, drug telefon, računalnik, Android) in
   vrne, kaj se je zgodilo. Mrtve žetone (Apple/Google jih je zavrnil) odstrani iz profila,
   živih ne dotakne. */
async function deliver(db, uid, user, msg, extra){
  const map = tokenMap(user);
  const list = [...map.keys()];
  const out = { tokens: list.length, success: 0, failure: 0, codes: [], cleaned: 0 };
  if (!list.length) return out;

  const data = {};
  Object.entries(Object.assign({ tag: 'kp-crew' }, extra || {})).forEach(([k, v]) => { data[k] = String(v == null ? '' : v); });
  const tag = data.tag;

  const resp = await getMessaging().sendEachForMulticast({
    tokens: list,
    notification: { title: msg.title, body: msg.body },
    data,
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
      notification: { title: msg.title, body: msg.body, tag, icon: '/icons/icon-192.png', badge: '/icons/icon-32.png' },
      /* Naslov in besedilo tudi kot podatka: service worker (sw.js) obvestilo vedno prikaže iz njiju,
         tudi če bi polje notification izostalo. iPhone preklice naročnino, če dogodek push ne prikaže obvestila. */
      data: Object.assign({}, data, { title: msg.title, body: msg.body })
    }
  });

  const dead = [];
  resp.responses.forEach((r, i) => {
    if (r.success){ out.success++; return; }
    out.failure++;
    const code = r.error && r.error.code ? r.error.code : '';
    const text = r.error && r.error.message ? r.error.message : String(r.error || '');
    out.codes.push((code || 'napaka') + (text ? ' :: ' + text : ''));
    if (isDead(code)) dead.push(list[i]);
  });
  out.codes = [...new Set(out.codes)].slice(0, 5);

  const ref = db.collection('users').doc(uid);
  for (const t of dead){
    const patch = deadPatch(t, map.get(t), FieldValue);
    if (Object.keys(patch).length){ try { await ref.update(patch); out.cleaned++; } catch (e) { console.warn('pociscen zeton ni uspel', { uid, napaka: String(e && e.message || e) }); } }
  }
  return out;
}

exports.notifyCrewChange = onDocumentWritten({ document: 'crew/{docId}', region: REGION }, async (event) => {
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

  const date = (after && after.date) || (before && before.date) || '';
  const tag = 'kp-crew-' + (date || docId);

  /* Dnevnik: brez teh vrstic v Firebase → Functions → Logs ni mogoče ugotoviti, ali je strežnik
     sporočilo res oddal in kaj je odgovoril Apple (primer: registration-token-not-registered). */
  const res = await deliver(db, uid, user, msg, { docId, date, tag });
  console.log('notifyCrewChange', { docId, uid, repub, naslov: msg.title, besedilo: msg.body, zetonov: res.tokens, uspeh: res.success, neuspeh: res.failure, kode: res.codes, pociscenih: res.cleaned });
});

/* Preizkus od konca do konca: aplikacija zapiše pushTests/{uid} = { at }, strežnik pošlje pravo
   potisno sporočilo na vse žetone tega računa in v isti dokument zapiše rezultat. Tako se vidi,
   kateri korak odpove: funkcija ni nameščena, žetona ni v bazi, Apple/Google je žeton zavrnil
   ali pa je sporočilo oddano (potem je težava le še v nastavitvah telefona). */
exports.pushSelfTest = onDocumentWritten({ document: 'pushTests/{uid}', region: REGION }, async (event) => {
  const after = event.data && event.data.after && event.data.after.exists ? event.data.after.data() : null;
  if (!after || !after.at || after.result) return;          // rezultat zapiše ta funkcija; ne sproži se znova
  const uid = String(event.params.uid || '');
  if (!uid) return;
  const db = getFirestore();
  let result;
  try {
    const snap = await db.collection('users').doc(uid).get();
    const user = snap.exists ? (snap.data() || {}) : null;
    if (!user) result = { tokens: 0, success: 0, failure: 0, codes: ['ni-profila'], cleaned: 0 };
    else if (user.active === false) result = { tokens: 0, success: 0, failure: 0, codes: ['racun-onemogocen'], cleaned: 0 };
    else {
      const ura = new Date().toLocaleTimeString('sl-SI', { timeZone: 'Europe/Ljubljana', hour: '2-digit', minute: '2-digit' });
      result = await deliver(db, uid, user, { title: 'Preizkus obvestil', body: 'Strežnik je to sporočilo poslal ob ' + ura + '.' }, { tag: 'kp-test', kind: 'test' });
    }
  } catch (e) {
    result = { tokens: 0, success: 0, failure: 0, codes: ['izjema :: ' + String(e && e.message || e).slice(0, 200)], cleaned: 0 };
  }
  console.log('pushSelfTest', Object.assign({ uid }, result));
  await db.collection('pushTests').doc(uid).update({ result: Object.assign({}, result, { for: after.at, at: new Date().toISOString() }) });
});
