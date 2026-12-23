// Emulator-only acceptance tests for the Cloudflare Worker prototype.
// Fictitious data only. Run through `firebase emulators:exec` on a disposable
// emulator (see HANDOVER_2.0.1.md). Refuses anything that is not loopback.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import * as W from './worker.mjs';
const { MAX_ATTEMPTS, WINDOW_MS } = W.getLimits();

const require = createRequire(import.meta.url);
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const legacy = require('../pin-verification-prototype.cjs');

const projectId = 'demo-new-shape';
const FS = process.env.FIRESTORE_EMULATOR_HOST;
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
for (const k of ['GOOGLE_APPLICATION_CREDENTIALS', 'FIREBASE_TOKEN', 'GOOGLE_OAUTH_ACCESS_TOKEN']) {
  if (process.env[k]) throw new Error('Remove external credentials before running synthetic tests');
}
if (!/^127\.0\.0\.1:\d+$/.test(FS || '') || !/^127\.0\.0\.1:\d+$/.test(AUTH || '')) throw new Error('Loopback emulators required');

const ORIGIN = 'https://newshape.vercel.app';
const studio = 'synthetic-pt-a';
const code = 'SYNTH-INVITE-0001';
const hashPin = (pin, iterations = 50000) => {
  const salt = randomBytes(16).toString('hex');
  return `pbkdf2_sha256$${iterations}$${salt}$` + pbkdf2Sync(pin, 'newshape-pin:' + salt, iterations, 32, 'sha256').toString('hex');
};
const HASH_A = hashPin('1111');
const HASH_B = hashPin('2222');
let env; let clock = Date.UTC(2026, 11, 23, 12); const now = () => clock;
const backend = W.createBackend({ EMULATOR: '1', FIRESTORE_EMULATOR_HOST: FS, AUTH_EMULATOR_HOST: AUTH, FIREBASE_PROJECT_ID: projectId }, now);
const handle = W.createHandler({ backend, allowedOrigins: [ORIGIN], now });

async function authUser(label) {
  const res = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=emulator`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${label}-${randomBytes(4).toString('hex')}@portal.newshape.local`, password: 'Synthetic-only-123', returnSecureToken: true }) });
  const json = await res.json();
  await admin(db => db.doc(`users/${studio}/portal_members/${json.localId}`).set({ memberUid: json.localId, userId: studio, inviteCode: code }));
  return { uid: json.localId, token: json.idToken };
}
const admin = fn => env.withSecurityRulesDisabled(ctx => fn(ctx.firestore()));
const readAdmin = async path => { let snap; await admin(async db => { snap = await db.doc(path).get(); }); return snap.data(); };
const call = (user, body, { route = '/v1/student/bind', origin = ORIGIN, raw } = {}) => handle(new Request('https://worker.invalid' + route, {
  method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...(user ? { Authorization: 'Bearer ' + user.token } : {}) },
  body: raw ?? JSON.stringify(body) }));
const bind = (user, phone, pin) => call(user, { studioId: studio, phone, pin });
const reader = user => env.authenticatedContext(user.uid).firestore();
const plan = (user, id) => reader(user).doc(`users/${studio}/workout_plans/${id}`).get();

before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: { host: FS.split(':')[0], port: Number(FS.split(':')[1]),
    rules: readFileSync(new URL('../student-read-policy.rules', import.meta.url), 'utf8') } });
});
after(async () => { if (env) await env.cleanup(); });
beforeEach(async () => {
  clock += 60 * 60 * 1000;
  await env.clearFirestore();
  await fetch(`http://${AUTH}/emulator/v1/projects/${projectId}/accounts`, { method: 'DELETE' });
  await admin(async db => {
    await db.doc(`pt_accounts/${studio}`).set({ uid: studio, status: 'APPROVED' });
    await db.doc(`users/${studio}/settings/studio`).set({ studentPortalCode: code });
    // A: legacy record (no accessVersion, unknown field, spaced phone). B: current record.
    await db.doc(`users/${studio}/clients/client-a`).set({ name: 'Aluno Fictício A', phone: '+351 912 345 678', loginPinHash: HASH_A, active: true, legacyUnknown: { keep: [1, 'x'] } });
    await db.doc(`users/${studio}/clients/client-b`).set({ name: 'Aluno Fictício B', phone: '923456789', loginPinHash: HASH_B, active: true, accessVersion: 3 });
    await db.doc(`users/${studio}/clients/client-off`).set({ name: 'Inativo', phone: '934567890', loginPinHash: hashPin('3333'), active: false });
    for (const [id, owner] of [['plan-a', 'client-a'], ['plan-b', 'client-b']]) {
      await db.doc(`users/${studio}/workout_plans/${id}`).set({ clientId: owner, title: 'Plano ' + id });
      await db.doc(`users/${studio}/payments/pay-${owner}`).set({ clientId: owner, amount: 30 });
      await db.doc(`users/${studio}/physical_assessments/as-${owner}`).set({ clientId: owner, weight: 70 });
    }
  });
});

test('Web Crypto PIN check is byte-compatible with existing Node hashes', async () => {
  assert.equal(await W.verifyCompatiblePin('1111', HASH_A), true);
  assert.equal(await W.verifyCompatiblePin('1112', HASH_A), false);
  assert.equal(await legacy.verifyCompatiblePin('1111', HASH_A), true);
  assert.equal(await W.verifyCompatiblePin('1111', 'pbkdf2_sha256$200000$' + HASH_A.split('$').slice(2).join('$')), false, 'over Workers cap');
  assert.equal(await W.verifyCompatiblePin('1111', ''), false);
  assert.equal(await W.verifyCompatiblePin('11111', HASH_A), false);
});

test('student A is bound to A only and cannot read B', async () => {
  const a = await authUser('a');
  await assertFails(plan(a, 'plan-a'));
  const res = await bind(a, '912345678', '1111');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, clientId: 'client-a' });
  await assertSucceeds(plan(a, 'plan-a'));
  await assertFails(plan(a, 'plan-b'));
  await assertSucceeds(reader(a).doc(`users/${studio}/payments/pay-client-a`).get());
  await assertFails(reader(a).doc(`users/${studio}/payments/pay-client-b`).get());
  await assertFails(reader(a).doc(`users/${studio}/physical_assessments/as-client-b`).get());
  await assertSucceeds(reader(a).collection(`users/${studio}/workout_plans`).where('clientId', '==', 'client-a').get());
  await assertFails(reader(a).collection(`users/${studio}/workout_plans`).get());
});

test('legacy documents, PINs, numbers and unknown fields are preserved', async () => {
  const before = await readAdmin(`users/${studio}/clients/client-a`);
  const a = await authUser('a');
  assert.equal((await bind(a, '912345678', '1111')).status, 200);
  const afterDoc = await readAdmin(`users/${studio}/clients/client-a`);
  assert.deepEqual(afterDoc, before);
  const grant = await readAdmin(`users/${studio}/student_access/${a.uid}`);
  assert.equal(grant.accessVersion, 0); assert.equal(grant.clientId, 'client-a'); assert.ok(grant.confirmedAt);
});

test('another student PIN, unknown or inactive numbers are refused generically', async () => {
  const x = await authUser('x');
  for (const [phone, pin] of [['912345678', '2222'], ['999999999', '1111'], ['934567890', '3333']]) {
    const res = await bind(x, phone, pin);
    assert.equal(res.status, 403); assert.deepEqual(await res.json(), { ok: false });
  }
  await assertFails(plan(x, 'plan-a'));
});

test('per-student attempt limit blocks brute force even with the right PIN, then expires', async () => {
  const x = await authUser('x'); const y = await authUser('y'); const z = await authUser('z');
  for (const [u, pin] of [[x, '0000'], [x, '0001'], [y, '0002'], [y, '0003'], [z, '0004']]) assert.equal((await bind(u, '912345678', pin)).status, 403);
  const a = await authUser('a');
  assert.equal((await bind(a, '912345678', '1111')).status, 429);
  clock += WINDOW_MS;
  assert.equal((await bind(a, '912345678', '1111')).status, 200);
});

test('per-device budget applies before revealing whether a number exists', async () => {
  const x = await authUser('x');
  for (let i = 0; i < 5; i++) assert.equal((await bind(x, `91000000${i}`, '1111')).status, 403);
  assert.equal((await bind(x, '912345678', '1111')).status, 429);
});

test('concurrent wrong attempts never exceed the budget', async () => {
  const users = await Promise.all(Array.from({ length: 10 }, (_, i) => authUser('c' + i)));
  const statuses = (await Promise.all(users.map(u => bind(u, '923456789', '0000')))).map(r => r.status);
  const admitted = statuses.filter(s => s === 403).length;
  const state = await readAdmin(`users/${studio}/student_attempts/client-b`);
  assert.ok(admitted >= 1 && admitted <= MAX_ATTEMPTS, String(statuses));
  assert.equal(state.count, admitted, String(statuses));
  assert.ok(statuses.every(s => s === 403 || s === 429 || s === 503), String(statuses));
  if (state.count === MAX_ATTEMPTS) {
    const b = await authUser('b');
    assert.equal((await bind(b, '923456789', '2222')).status, 429);
  }
});

test('revocation by accessVersion ends access immediately; deactivation blocks re-login', async () => {
  const b = await authUser('b');
  assert.equal((await bind(b, '923456789', '2222')).status, 200);
  await assertSucceeds(plan(b, 'plan-b'));
  await admin(db => db.doc(`users/${studio}/clients/client-b`).update({ accessVersion: 4 }));
  await assertFails(plan(b, 'plan-b'));
  assert.equal((await bind(b, '923456789', '2222')).status, 200, 'student may log in again after a session reset');
  await assertSucceeds(plan(b, 'plan-b'));
  await admin(db => db.doc(`users/${studio}/clients/client-b`).update({ active: false }));
  await assertFails(plan(b, 'plan-b'));
  assert.equal((await bind(b, '923456789', '2222')).status, 403);
});

test('a revoked grant cannot be reactivated and a device cannot switch student', async () => {
  const a = await authUser('a');
  assert.equal((await bind(a, '912345678', '1111')).status, 200);
  assert.equal((await bind(a, '923456789', '2222')).status, 403, 'no reassignment');
  await admin(db => db.doc(`users/${studio}/student_access/${a.uid}`).update({ active: false }));
  assert.equal((await bind(a, '912345678', '1111')).status, 403);
  await assertFails(plan(a, 'plan-a'));
});

test('logout locks the grant; login unlocks it', async () => {
  const a = await authUser('a');
  await bind(a, '912345678', '1111');
  assert.equal((await call(a, { studioId: studio }, { route: '/v1/student/lock' })).status, 200);
  await assertFails(plan(a, 'plan-a'));
  assert.equal((await bind(a, '912345678', '1111')).status, 200);
  await assertSucceeds(plan(a, 'plan-a'));
});

test('uninvited members, bad tokens, origins and payloads are refused', async () => {
  const a = await authUser('a');
  await admin(db => db.doc(`users/${studio}/portal_members/${a.uid}`).update({ inviteCode: 'OLD-INVITE-0000' }));
  assert.equal((await bind(a, '912345678', '1111')).status, 403);
  assert.equal((await bind({ token: 'x'.repeat(40) }, '912345678', '1111')).status, 401);
  assert.equal((await bind(null, '912345678', '1111')).status, 401);
  assert.equal((await call(a, { studioId: studio, phone: '912345678', pin: '1111' }, { origin: 'https://evil.invalid' })).status, 403);
  assert.equal((await call(a, null, { raw: 'x'.repeat(5000) })).status, 413);
  assert.equal((await call(a, null, { raw: '{bad' })).status, 400);
  assert.equal((await call(a, { studioId: studio, phone: '912345678', pin: '1111', extra: 'ignored' }, { route: '/v1/other' })).status, 404);
  assert.equal((await call(a, { studioId: a.uid, phone: '912345678', pin: '1111' })).status, 400);
  assert.equal((await call(a, { studioId: '../x', phone: '912345678', pin: '1111' })).status, 400);
});

test('emulator mode cannot be combined with remote hosts, real projects or secrets', () => {
  const base = { EMULATOR: '1', FIRESTORE_EMULATOR_HOST: FS, AUTH_EMULATOR_HOST: AUTH, FIREBASE_PROJECT_ID: projectId };
  assert.throws(() => W.createBackend({ ...base, FIRESTORE_EMULATOR_HOST: 'firestore.googleapis.com:443' }));
  assert.throws(() => W.createBackend({ ...base, FIREBASE_PROJECT_ID: 'real-project' }));
  assert.throws(() => W.createBackend({ ...base, FIREBASE_SA_KEY: 'x' }));
  assert.throws(() => W.createBackend({ FIREBASE_PROJECT_ID: projectId }), /Missing configuration/);
});

test('reports PBKDF2 CPU cost (informative, compare with the 10 ms Workers Free limit)', async () => {
  const samples = [];
  for (let i = 0; i < 9; i++) { const s = process.cpuUsage(); await W.verifyCompatiblePin('1111', HASH_A); const u = process.cpuUsage(s); samples.push((u.user + u.system) / 1000); }
  samples.sort((x, y) => x - y);
  console.log('# PBKDF2_50000_CPU_MS median=' + samples[4].toFixed(1));
});
