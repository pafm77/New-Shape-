'use strict';
// Disposable local Auth emulator only; no real identities or tokens are persisted.
const { requireSyntheticTestTarget } = require('./firestore-test-target.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { projectId } = requireSyntheticTestTarget();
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
async function main() {
  if (mode === 'seed') {
    const {status,body} = await request('signUp', password);
    assert.equal(status,200,'Synthetic Auth account creation failed');
    assert.ok(typeof body.localId === 'string' && body.localId.length > 0);
    assert.equal(body.email,email);
    fs.writeFileSync(identityFile,JSON.stringify({uid:body.localId,email}),{mode:0o600,flag:'wx'});
  } else {
    const original = JSON.parse(fs.readFileSync(identityFile,'utf8'));
    const {status,body} = await request('signInWithPassword', password);
    assert.equal(status,200,'Restored account could not authenticate');
    assert.equal(body.localId,original.uid,'Restored UID differs');
    assert.equal(body.email,original.email);
    assert.ok(typeof body.idToken === 'string' && body.idToken.length > 0);
    const wrong = await request('signInWithPassword','IncorrectSynthetic-123456!');
    assert.equal(wrong.status,400,'Incorrect credential must fail');
    assert.ok(!wrong.body.idToken);
  }
  console.log('PASS synthetic Auth ' + mode + ': stable UID and credential check');
}
main().catch(e=>{ console.error('Synthetic Auth rehearsal failed:', e.message); process.exitCode=1; });
