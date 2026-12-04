const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');

initializeApp();

exports.notifyCrewChange = onDocumentWritten('crew/{docId}', async (event) => {
  const before = event.data.before.exists ? event.data.before.data() : null;
  const after = event.data.after.exists ? event.data.after.data() : null;
  if (!after) return; // izbris – ne pošiljaj
  // prepreči podvajanje: samo če se je vsebina dejansko spremenila
  if (before && JSON.stringify(before) === JSON.stringify(after)) return;

  const db = getFirestore();
  const snap = await db.collection('users').get();
  const tokens = [];
  const tokenToUid = new Map();
  snap.forEach(doc => {
    const d = doc.data() || {};
    if (d.fcmToken) { tokens.push(d.fcmToken); tokenToUid.set(d.fcmToken, doc.id); }
  });
  if (!tokens.length) return;

  const title = 'Knjiga prevozov';
  const body = 'Posodobljen razpored prevozov (' + event.params.docId + ').';

  const resp = await getMessaging().sendEachForMulticast({
    tokens,
    notification: { title, body },
    data: { docId: String(event.params.docId || '') },
    android: { priority: 'high' }
  });

  // odstrani neveljavne žetone
  const batch = db.batch();
  let changed = false;
  resp.responses.forEach((r, i) => {
    if (!r.success) {
      const code = r.error && r.error.code ? r.error.code : '';
      if (code === 'messaging/invalid-registration-token' || code === 'messaging/registration-token-not-registered') {
        const uid = tokenToUid.get(tokens[i]);
        if (uid) { batch.update(db.collection('users').doc(uid), { fcmToken: null }); changed = true; }
      }
    }
  });
  if (changed) await batch.commit();
});