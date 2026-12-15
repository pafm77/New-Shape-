'use strict';
// Experimental trusted-side orchestration only. The caller must verify the
// member identity from an authenticated token and resolve the stable student
// identity on the server. No endpoint, token handling, or production adapter.
const { verifyCompatiblePin } = require('./pin-verification-prototype.cjs');
const { reserveStoredAttempt } = require('./pin-attempt-store-prototype.cjs');

const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
function validIdentity(identity) {
  if (!identity) return false;
  const { studioId, clientId, memberUid } = identity;
  return studioId !== memberUid && [studioId, clientId, memberUid].every(validId);
}

// Missing versions represent legacy documents. Never coerce malformed values.
function versionOf(data) {
  const value = Object.hasOwn(data, 'accessVersion') ? data.accessVersion : 0;
  return Number.isInteger(value) && value >= 0 && value <= 2147483647 ? value : null;
}

// Trusted operation only. One transaction invalidates all sessions of a
// student without enumerating devices or changing any credential.
async function expireStudentSessions(db, studioId, clientId, expectedVersion) {
  if (![studioId, clientId].every(validId)) return false;
  const ref = db.doc('users/' + studioId + '/clients/' + clientId);
  return db.runTransaction(async tx => {
    const current = await tx.get(ref);
    if (!current.exists) return false;
    const version = versionOf(current.data());
    if (version === null || version !== expectedVersion || version === 2147483647) return false;
    tx.update(ref, {accessVersion:version + 1});
    return true;
  });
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
      tx.set(ref, { clientId, active: false, accessVersion: 0 });
    } else {
      if (grant.data().clientId !== clientId) return false;
      if (grant.data().active !== false) tx.update(ref, { active: false });
    }
    return true;
  });
}

async function establishStudentBinding(db, identity, pin, trustedNow = Date.now, expected = null) {
  if (!validIdentity(identity)) return false;
  const { studioId, clientId, memberUid } = identity;
  if (!await reserveStoredAttempt(db, studioId, clientId, trustedNow)) return false;
  const clientRef = db.doc('users/' + studioId + '/clients/' + clientId);
  const grantRef = db.doc('users/' + studioId + '/student_access/' + memberUid);
  const candidate = await clientRef.get();
  const client = candidate.data();
  if (!candidate.exists || client.active !== true || versionOf(client) === null ||
      (expected && (expected.phone !== client.phone || expected.version !== versionOf(client))) ||
      !await verifyCompatiblePin(pin, client.loginPinHash)) return false;
  return db.runTransaction(async tx => {
    const current = await tx.get(clientRef);
    const grant = await tx.get(grantRef);
    const data = current.data();
    if (!current.exists || data.active !== true || data.loginPinHash !== client.loginPinHash) return false;
    const version = versionOf(data);
    if (version === null || version !== versionOf(client) || data.phone !== client.phone) return false;
    // Only the trusted emulator service supplies a server timestamp here.
    const stamp = expected?.confirmedAt == null ? {} : {confirmedAt:expected.confirmedAt};
    // Never reassign or reactivate a previously revoked binding through login.
    if (grant.exists) {
      const previous = grant.data();
      const last = versionOf(previous);
      if (previous.active !== true || previous.clientId !== clientId || last === null || last > version) return false;
      await expected?.link?.(tx);
      if (last < version || previous.locked === true || expected?.confirmedAt != null) {
        tx.update(grantRef, {accessVersion:version, locked:false, ...stamp});
      }
      return true;
    }
    await expected?.link?.(tx);
    tx.set(grantRef, { clientId, active: true, accessVersion:version, ...stamp });
    return true;
  });
}
module.exports = { establishStudentBinding, revokeStudentBinding, expireStudentSessions, versionOf };
