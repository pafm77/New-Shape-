// The app's own client code, against the emulators and the real worker.
// Fictional data only; node:sqlite stands in for D1.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import worker from './worker/worker.mjs';
import { createStudentAccounts } from '../../web/src/services/studentAccounts.ts';
import { createStudentAuthClient } from '../../web/src/services/studentAuthClient.ts';

const require = createRequire(import.meta.url);
const { requireSyntheticTestTarget } = require('../../scripts/firestore-test-target.cjs');
const target = requireSyntheticTestTarget();
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { initializeApp, deleteApp } = require('firebase/app');
const authFns = require('firebase/auth');
const fsFns = require('firebase/firestore');

const STUDIO = 'pt_ficticio';
const AUTH = 'http://127.0.0.1:9099';
const ORIGIN = 'https://app.exemplo.invalid';
const PASSWORD = 'palavra-ficticia-1';
const accounts = createStudentAccounts(fsFns);
let env, owner, sql, background = [], apps = [], workerDown = false;

const d1 = () => ({
  prepare(text) {
    let args = [];
    const statement = {
      bind(...values) { args = values; return statement; },
      async first() { return sql.prepare(text).get(...args) ?? null; },
      async all() { return { results: sql.prepare(text).all(...args) }; },
      async run() { sql.prepare(text).run(...args); },
    };
    return statement;
  },
});
async function workerFetch(url, init) {
  if (workerDown) throw new TypeError('network');
  const headers = { ...init.headers, Origin: ORIGIN, 'CF-Connecting-IP': '203.0.113.1' };
  const response = await worker.fetch(new Request(url, { ...init, headers }), {
    DB: d1(), PHONE_PEPPER: 'segredo-ficticio', FIREBASE_API_KEY: 'demo-key', PROJECT_ID: target.projectId,
    DATABASE_ID: '(default)', STUDIOS: STUDIO, ALLOWED_ORIGINS: ORIGIN,
    IDENTITY_URL: `${AUTH}/identitytoolkit.googleapis.com/v1`, FIRESTORE_URL: `http://${target.host}:${target.port}/v1`,
  }, { waitUntil: (p) => background.push(p) });
  await Promise.all(background.splice(0));
  return response;
}

function memory() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
}
function device(storage = memory()) {
  const app = initializeApp({ projectId: target.projectId, apiKey: 'demo-key' }, `d${Math.random()}`);
  apps.push(app);
  const auth = authFns.getAuth(app);
  authFns.connectAuthEmulator(auth, AUTH, { disableWarnings: true });
  const db = fsFns.getFirestore(app);
  fsFns.connectFirestoreEmulator(db, target.host, target.port);
  const client = createStudentAuthClient({
    workerUrl: 'https://auth.exemplo.invalid', studio: STUDIO, auth, db, authFns, fsFns, storage, fetch: workerFetch,
  });
  return { auth, db, client, storage };
}
const emulator = async (what) => (await (await fetch(`${AUTH}/emulator/v1/projects/${target.projectId}/${what}`)).json());
const userCount = async () => (await (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${target.projectId}/accounts:batchGet?maxResults=50`,
  { headers: { Authorization: 'Bearer owner' } })).json()).users?.length ?? 0;
const invite = (clientId) => accounts.issueActivationInvite(owner.db, STUDIO, clientId);

before(async () => {
  env = await initializeTestEnvironment({
    projectId: target.projectId,
    firestore: { host: target.host, port: target.port, rules: fs.readFileSync(new URL('./student-accounts.rules', import.meta.url), 'utf8') },
  });
  owner = device();
  await authFns.signInWithCustomToken(owner.auth, JSON.stringify({ uid: STUDIO }));
});
after(async () => {
  await Promise.all(apps.map(deleteApp));
  await env?.cleanup();
});
beforeEach(async () => {
  workerDown = false;
  sql = new DatabaseSync(':memory:');
  sql.exec(fs.readFileSync(new URL('./worker/schema.sql', import.meta.url), 'utf8'));
  await env.clearFirestore();
  for (const what of ['accounts', 'oobCodes']) {
    await fetch(`${AUTH}/emulator/v1/projects/${target.projectId}/${what}`, { method: 'DELETE' });
  }
  await env.withSecurityRulesDisabled(async (ctx) => {
    const at = new Date(Date.now() - 1000);
    await ctx.firestore().collection('users').doc(STUDIO).collection('clients').doc('ana')
      .set({ userId: STUDIO, name: 'Ana Ficticia', phone: '910000001', active: true, notes: '', newClient: false, createdAt: at, updatedAt: at });
  });
});

test('activation, then phone login on a second device', async () => {
  const first = device();
  assert.deepEqual(await first.client.activate({ secret: await invite('ana'), phone: '910 000 001', password: PASSWORD, email: 'ana@example.invalid' }),
    { clientId: 'ana' });
  const second = device();
  assert.deepEqual(await second.client.login('+351 910 000 001', PASSWORD), { clientId: 'ana' });
  await second.client.signOut();
  assert.equal(second.auth.currentUser, null);
  await assert.rejects(second.client.login('910000001', 'errada-123456'), { code: 'invalid' });
});

test('a student without email activates and signs in; the address can come later', async () => {
  const phone = device();
  await phone.client.activate({ secret: await invite('ana'), phone: '910000001', password: PASSWORD });
  assert.equal(phone.client.recoveryEmail(), null);
  await phone.client.changeRecoveryEmail('ana@example.invalid', PASSWORD);
  const code = (await emulator('oobCodes')).oobCodes.find((c) => c.requestType === 'VERIFY_AND_CHANGE_EMAIL');
  await authFns.applyActionCode(device().auth, code.oobCode);
  assert.deepEqual(await device().client.login('910000001', PASSWORD), { clientId: 'ana' });
});

test('a mistyped phone leaves no account behind, and the invite still works', async () => {
  const secret = await invite('ana');
  const d = device();
  await assert.rejects(d.client.activate({ secret, phone: '919999999', password: PASSWORD }), { code: 'invite' });
  assert.equal(await userCount(), 0);
  assert.equal(d.auth.currentUser, null);
  await d.client.activate({ secret, phone: '910000001', password: PASSWORD });
  assert.equal(await userCount(), 1);
});

test('using an activated invite again creates nothing', async () => {
  const secret = await invite('ana');
  await device().client.activate({ secret, phone: '910000001', password: PASSWORD, email: 'ana@example.invalid' });
  await assert.rejects(device().client.activate({ secret, phone: '910000001', password: PASSWORD }), { code: 'invite' });
  // Whoever knows that account's password just gets back into it.
  assert.deepEqual(await device().client.activate({ secret, phone: '910000001', password: PASSWORD, email: 'ana@example.invalid' }), { clientId: 'ana' });
  assert.equal(await userCount(), 1);
});

test('an email that already has another password is reported, not taken over', async () => {
  const other = device();
  await authFns.createUserWithEmailAndPassword(other.auth, 'ana@example.invalid', 'de-outra-pessoa-1');
  await assert.rejects(device().client.activate({ secret: await invite('ana'), phone: '910000001', password: PASSWORD, email: 'ana@example.invalid' }),
    { code: 'email-in-use' });
});

test('if the service is down during activation, the next start finishes the job', async () => {
  const d = device();
  workerDown = true;
  assert.deepEqual(await d.client.activate({ secret: await invite('ana'), phone: '910000001', password: PASSWORD }), { clientId: 'ana' });
  await assert.rejects(device().client.login('910000001', PASSWORD), { code: 'unavailable' });
  workerDown = false;
  assert.deepEqual(await d.client.resume(), { clientId: 'ana' });
  assert.deepEqual(await device().client.login('910000001', PASSWORD), { clientId: 'ana' });
});

test('forgotten password: phone, mail, new password, phone login', async () => {
  await device().client.activate({ secret: await invite('ana'), phone: '910000001', password: PASSWORD, email: 'ana@example.invalid' });
  const d = device();
  await d.client.recover('910000001');
  await d.client.recover('919999999');
  const codes = (await emulator('oobCodes')).oobCodes;
  assert.deepEqual(codes.map((c) => c.email), ['ana@example.invalid']);
  await authFns.confirmPasswordReset(d.auth, codes[0].oobCode, 'palavra-nova-22');
  assert.deepEqual(await d.client.login('910000001', 'palavra-nova-22'), { clientId: 'ana' });
});

test('changing the password needs the current one', async () => {
  const d = device();
  await d.client.activate({ secret: await invite('ana'), phone: '910000001', password: PASSWORD });
  await assert.rejects(d.client.changePassword('errada-123456', 'palavra-nova-22'), { code: 'invalid' });
  await d.client.changePassword(PASSWORD, 'palavra-nova-22');
  assert.deepEqual(await device().client.login('910000001', 'palavra-nova-22'), { clientId: 'ana' });
});

test('a new student registers with a phone and signs in with it', async () => {
  await accounts.backfillPhoneIndex(owner.db, STUDIO);
  const secret = await accounts.issueRegistrationInvite(owner.db, STUDIO);
  await assert.rejects(device().client.register({ secret, name: 'Copia', phone: '910000001', password: PASSWORD }), { code: 'register' });
  assert.equal(await userCount(), 0);
  const { clientId } = await device().client.register({ secret, name: 'Rui Ficticio', phone: '+44 7700 900123', password: PASSWORD });
  assert.deepEqual(await device().client.login('+447700900123', PASSWORD), { clientId });
});

test('revoked access ends the session on the next check', async () => {
  const d = device();
  await d.client.activate({ secret: await invite('ana'), phone: '910000001', password: PASSWORD });
  await accounts.revokeAccess(owner.db, STUDIO, 'ana');
  assert.equal(await d.client.resume(), null);
  assert.equal(d.auth.currentUser, null);
});
