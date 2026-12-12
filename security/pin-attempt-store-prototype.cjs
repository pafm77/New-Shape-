'use strict';
// Independent prototype for a trusted service. The caller must supply a trusted
// database adapter and an already resolved, stable student identity.
// Not imported by the application; do not expose this module to a client.
const { reservePinAttempt } = require('./pin-verification-prototype.cjs');

async function reserveStoredAttempt(db, studioId, clientId, trustedNow = Date.now) {
  for (const id of [studioId, clientId]) {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
      throw new Error('Invalid stable identity');
    }
  }
  const ref = db.doc('users/' + studioId + '/student_attempts/' + clientId);
  return db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const previous = snap.exists ? snap.data() : null;
    const result = reservePinAttempt(previous, trustedNow());
    if (result.allowed) tx.set(ref, result.state);
    return result.allowed;
  });
}
module.exports = { reserveStoredAttempt };
