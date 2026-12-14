'use strict';
// Experimental trusted-side orchestration only. The caller must verify the
// member identity from an authenticated token and resolve the stable student
// identity on the server. No endpoint, token handling, or production adapter.
const { verifyCompatiblePin } = require('./pin-verification-prototype.cjs');
const { reserveStoredAttempt } = require('./pin-attempt-store-prototype.cjs');

function validIdentity(identity) {
  if (!identity) return false;
  const { studioId, clientId, memberUid } = identity;
  return studioId !== memberUid && [studioId, clientId, memberUid].every(
    id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id)
  );
}

// A trusted revocation must also win if provisioning is still in progress.
// Keep a disabled grant instead of deleting the record or allowing reassignment.
async function revokeStudentBinding(db, identity) {
  if (!validIdentity(identity)) return false;
  const { studioId, clientId, memberUid } = identity;
  const ref = db.doc('users/' + studioId + '/student_access/' + memberUid);
  return db.runTransaction(async tx => {
    const grant = await tx.get(ref);
    if (!grant.exists) {
      tx.set(ref, { clientId, active: false });
    } else {
      if (grant.data().clientId !== clientId) return false;
      if (grant.data().active !== false) tx.update(ref, { active: false });
    }
    return true;
  });
}

async function establishStudentBinding(db, identity, pin, trustedNow = Date.now) {
  if (!validIdentity(identity)) return false;
  const { studioId, clientId, memberUid } = identity;
  if (!await reserveStoredAttempt(db, studioId, clientId, trustedNow)) return false;
  const clientRef = db.doc('users/' + studioId + '/clients/' + clientId);
  const grantRef = db.doc('users/' + studioId + '/student_access/' + memberUid);
  const candidate = await clientRef.get();
  const client = candidate.data();
  if (!candidate.exists || client.active !== true ||
      !await verifyCompatiblePin(pin, client.loginPinHash)) return false;
  return db.runTransaction(async tx => {
    const current = await tx.get(clientRef);
    const grant = await tx.get(grantRef);
    const data = current.data();
    if (!current.exists || data.active !== true || data.loginPinHash !== client.loginPinHash) return false;
    // Never reassign or reactivate a previously revoked binding through login.
    if (grant.exists) {
      return grant.data().active === true && grant.data().clientId === clientId;
    }
    tx.set(grantRef, { clientId, active: true });
    return true;
  });
}
module.exports = { establishStudentBinding, revokeStudentBinding };
