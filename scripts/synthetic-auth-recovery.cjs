'use strict';
// Disposable local Auth emulator only; no real identities or tokens are persisted.
const { requireSyntheticTestTarget } = require('./firestore-test-target.cjs');
const { checkSnapshot } = require('./synthetic-recovery-checks.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { projectId, host, port } = requireSyntheticTestTarget();
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, host + ':' + port);
assert.equal(process.env.GCP_PROJECT, projectId);
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
const mode = process.argv[2];
const identityFile = process.argv[3];
assert.ok((mode === 'seed' || mode === 'verify') && identityFile);
const email = 'recovery-fixture@example.invalid';
const password = 'SyntheticOnly-123456!';
const endpoint = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:';
async function request(action, pwd) {
  const response = await fetch(endpoint + action + '?key=fake-synthetic-key', {
    method: 'POST',
    redirect: 'error',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ email, password: pwd, returnSecureToken:true }),
    signal: AbortSignal.timeout(15000)
  });
  return {status: response.status, body: await response.json()};
}
// Tie the restored Auth UID to the restored records. No client credentials
// or tokens leave loopback, and the verify phase never recreates missing data.
async function checkStudentAccess(uid, token) {
  assert.match(uid, /^[a-zA-Z0-9_-]{1,128}$/);
  assert.ok(typeof token === 'string' && token.length > 0);
  const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
  const { establishStudentBinding } = require('../security/student-binding-prototype.cjs');
  const { verifyCompatiblePin } = require('../security/pin-verification-prototype.cjs');
  const rules = fs.readFileSync(require.resolve('../security/student-read-policy.rules'), 'utf8');
  const env = await initializeTestEnvironment({ projectId, firestore: { host, port, rules } });
  const studioId = 'synthetic-backup-pt';
  const clientId = 'synthetic-a';
  const root = 'users/' + studioId + '/';
  try {
    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      if (mode === 'seed') {
        await db.doc(root + 'student_access/locked-device').set({clientId, active:true, locked:true, accessVersion:1});
        await db.doc(root + 'student_registrations/synthetic-reservation').set({clientId});
        await db.doc(root + 'student_access/old-device').set({clientId, active:true, accessVersion:0});
        assert.equal(await establishStudentBinding(db, {studioId, clientId, memberUid:uid}, '0123', () => 1000), true);
      }
      // Check the full synthetic collections. Point reads alone miss an extra grant.
      await checkSnapshot(db, new Map([
        [root + 'student_access/' + uid, {clientId, active:true, accessVersion:1}],
        [root + 'student_access/old-device', {clientId, active:true, accessVersion:0}],
        [root + 'student_access/locked-device', {clientId, active:true, locked:true, accessVersion:1}],
        [root + 'student_registrations/synthetic-reservation', {clientId}],
        [root + 'student_attempts/' + clientId, {startMs:1000, count:1}],
      ]));
      const client = (await db.doc(root + 'clients/' + clientId).get({source:'server'})).data();
      assert.equal(await verifyCompatiblePin('0123', client.loginPinHash), true);
      assert.equal(await verifyCompatiblePin('9876', client.loginPinHash), false);
    });
    for (const device of ['old-device','locked-device']) {
      const stale = env.authenticatedContext(device).firestore();
      await assert.rejects(stale.doc(root + 'workout_plans/synthetic-plan').get({source:'server'}),
        error => error.code === 'permission-denied');
    }
    const base = 'http://' + host + ':' + port + '/v1/projects/' + projectId +
      '/databases/(default)/documents/';
    const checks = [
      ['workout_plans/synthetic-plan', 200],
      ['workout_plan_items/synthetic-item', 200],
      ['workout_plans/synthetic-other-plan', 403],
      ['workout_feedback/synthetic-feedback', 200],
      ['workout_load_logs/synthetic-load', 200],
      ['physical_assessments/synthetic-assessment', 200],
      ['payments/synthetic-payment', 200],
      ['admin_integrations/synthetic-disabled', 403],
    ];
    for (const [path, status] of checks) {
      const response = await fetch(base + root + path, {
        headers: { Authorization: 'Bearer ' + token }, redirect:'error', signal:AbortSignal.timeout(10000),
      });
      assert.equal(response.status, status, 'Unexpected synthetic record access');
      await response.body?.cancel();
    }
    const otherStudio = await fetch(base + 'users/synthetic-other-pt/workout_plans/synthetic-plan', {
      headers: { Authorization: 'Bearer ' + token }, redirect:'error', signal:AbortSignal.timeout(10000),
    });
    assert.equal(otherStudio.status, 403, 'Cross-studio access must be denied');
    await otherStudio.body?.cancel();
  } finally { await env.cleanup(); }
}
async function main() {
  if (mode === 'seed') {
    const {status,body} = await request('signUp', password);
    assert.equal(status,200,'Synthetic Auth account creation failed');
    assert.ok(typeof body.localId === 'string' && body.localId.length > 0);
    assert.equal(body.email,email);
    await checkStudentAccess(body.localId,body.idToken);
    fs.writeFileSync(identityFile,JSON.stringify({uid:body.localId,email}),{mode:0o600,flag:'wx'});
  } else {
    const original = JSON.parse(fs.readFileSync(identityFile,'utf8'));
    const {status,body} = await request('signInWithPassword', password);
    assert.equal(status,200,'Restored account could not authenticate');
    assert.equal(body.localId,original.uid,'Restored UID differs');
    assert.equal(body.email,original.email);
    assert.ok(typeof body.idToken === 'string' && body.idToken.length > 0);
    await checkStudentAccess(body.localId,body.idToken);
    const wrong = await request('signInWithPassword','IncorrectSynthetic-123456!');
    assert.equal(wrong.status,400,'Incorrect credential must fail');
    assert.ok(!wrong.body.idToken);
  }
  console.log('PASS synthetic Auth ' + mode + ': UID, credentials, PIN, grant, attempt state and scoped access');
}
main().catch(e => {
  const reason = e.code === 'ERR_ASSERTION' && !e.generatedMessage ? e.message : 'operation failed';
  console.error('Synthetic Auth rehearsal failed:', reason);
  process.exitCode = 1;
});
