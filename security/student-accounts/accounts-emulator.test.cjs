'use strict';
// Emulator only, fictional data only.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { requireSyntheticTestTarget } = require('../../scripts/firestore-test-target.cjs');
const { projectId } = requireSyntheticTestTarget();
const { emulatorAuth, exportAccounts, restoreAccounts } = require('./accounts-emulator.cjs');

const AUTH_HOST = '127.0.0.1:9099';

test('accounts come back with the same identifier and password', async () => {
  const auth = emulatorAuth(AUTH_HOST, projectId);
  const rest = (action, body) => fetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:${action}?key=x`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const clearAccounts = () => fetch(`http://${AUTH_HOST}/emulator/v1/projects/${projectId}/accounts`, { method: 'DELETE' });
  await clearAccounts();
  const credentials = { email: 'ana@example.invalid', password: 'palavra-ficticia', returnSecureToken: true };
  const original = await (await rest('signUp', credentials)).json();
  const accounts = await exportAccounts(auth);
  assert.equal(accounts.length, 1);
  assert.ok(accounts[0].passwordHash, 'the password travels only as a hash');
  await clearAccounts();
  assert.equal((await rest('signInWithPassword', credentials)).status, 400);
  await restoreAccounts(auth, accounts);
  const restored = await (await rest('signInWithPassword', credentials)).json();
  assert.equal(restored.localId, original.localId);
  await assert.rejects(restoreAccounts({ ...auth, emulator: false }, accounts), /emulator-only/);
});
