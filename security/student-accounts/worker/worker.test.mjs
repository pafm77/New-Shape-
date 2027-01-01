// Emulator only, fictional data only. Node stands in for the Workers runtime and
// node:sqlite for D1.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import worker from './worker.mjs';
import { rebuild, main as rebuildCli } from './rebuild.mjs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { requireSyntheticTestTarget } = require('../../../scripts/firestore-test-target.cjs');
const target = requireSyntheticTestTarget();
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { initializeApp, deleteApp } = require('firebase/app');
const auth = require('firebase/auth');
const fsdk = require('firebase/firestore');
const lib = require('../accounts.cjs');
const backupTool = require('../../../scripts/backup/firestore-backup.cjs');
const accountsEmulator = require('../accounts-emulator.cjs');

const STUDIO = 'pt_ficticio';
const AUTH = 'http://127.0.0.1:9099';
const ORIGIN = 'https://app.exemplo.invalid';
const PASSWORD = 'palavra-ficticia-1';
let env, ownerDb, apps = [], sql, background = [], pepper;
const assertRefused = (p) => assert.rejects(p, { code: 'permission-denied' });

function d1(database) {
  return {
    prepare(text) {
      let args = [];
      const statement = {
        bind(...values) { args = values; return statement; },
        async first() { return database.prepare(text).get(...args) ?? null; },
        async all() { return { results: database.prepare(text).all(...args) }; },
        async run() { database.prepare(text).run(...args); return { success: true }; },
      };
      return statement;
    },
  };
}
const workerEnv = () => ({
  DB: d1(sql), FIREBASE_API_KEY: 'demo-key', PROJECT_ID: target.projectId, DATABASE_ID: '(default)',
  STUDIOS: STUDIO, ALLOWED_ORIGINS: ORIGIN, PHONE_PEPPER: pepper,
  IDENTITY_URL: `${AUTH}/identitytoolkit.googleapis.com/v1`,
  FIRESTORE_URL: `http://${target.host}:${target.port}/v1`,
});
async function call(path, body, { token, ip = '203.0.113.1', origin = ORIGIN, method = 'POST' } = {}) {
  const request = new Request(`https://auth.exemplo.invalid${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': ip,
      ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(method === 'POST' ? { body: JSON.stringify({ studio: STUDIO, ...body }) } : {}),
  });
  const response = await worker.fetch(request, workerEnv(), { waitUntil: (p) => background.push(p) });
  await Promise.all(background.splice(0));
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
}

async function device() {
  const app = initializeApp({ projectId: target.projectId, apiKey: 'demo-key' }, `d${apps.length}-${Math.random()}`);
  apps.push(app);
  const a = auth.getAuth(app);
  auth.connectAuthEmulator(a, AUTH, { disableWarnings: true });
  const db = fsdk.getFirestore(app);
  fsdk.connectFirestoreEmulator(db, target.host, target.port);
  return { a, db };
}
const oobCodes = async () => (await (await fetch(`${AUTH}/emulator/v1/projects/${target.projectId}/oobCodes`)).json()).oobCodes;
const record = (db, ...p) => fsdk.doc(db, 'users', STUDIO, ...p);

// Trainer invites, student activates, app registers the login with the worker.
async function activate(clientId, phone, email, password = PASSWORD) {
  const d = await device();
  const secret = await lib.issueActivationInvite(ownerDb, STUDIO, clientId);
  const { user } = await auth.createUserWithEmailAndPassword(d.a, email, password);
  await lib.activateAccount(d.db, STUDIO, user.uid, secret, phone);
  const linked = await call('/v1/link', {}, { token: await user.getIdToken() });
  assert.equal(linked.status, 204, JSON.stringify(linked.body));
  return { ...d, user, email };
}

before(async () => {
  env = await initializeTestEnvironment({
    projectId: target.projectId,
    firestore: { host: target.host, port: target.port, rules: fs.readFileSync(new URL('../student-accounts.rules', import.meta.url), 'utf8') },
  });
  const owner = await device();
  await auth.signInWithCustomToken(owner.a, JSON.stringify({ uid: STUDIO }));
  ownerDb = owner.db;
});
after(async () => {
  await Promise.all(apps.map(deleteApp));
  await env?.cleanup();
});
beforeEach(async () => {
  pepper = 'segredo-ficticio';
  sql = new DatabaseSync(':memory:');
  sql.exec(fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  await env.clearFirestore();
  await fetch(`${AUTH}/emulator/v1/projects/${target.projectId}/accounts`, { method: 'DELETE' });
  await fetch(`${AUTH}/emulator/v1/projects/${target.projectId}/oobCodes`, { method: 'DELETE' });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const studio = ctx.firestore().collection('users').doc(STUDIO);
    for (const [id, phone] of [['ana', '910000001'], ['bruno', '+351 910 000 002'], ['irmao', '910000001']]) {
      const at = new Date(Date.now() - 1000);
      await studio.collection('clients').doc(id).set({ userId: STUDIO, name: `${id} ficticio`, phone, active: true, notes: '', newClient: false, createdAt: at, updatedAt: at });
    }
  });
});

test('phone and password lead to the student own account on a new device', async () => {
  const ana = await activate('ana', '910000001', 'ana@example.invalid');
  for (const phone of ['910000001', '+351 910 000 001', '00351910000001']) {
    const login = await call('/v1/login', { phone, password: PASSWORD });
    assert.equal(login.status, 200, phone);
    assert.deepEqual(login.body, { email: 'ana@example.invalid' });
  }
  const phone2 = await device();
  const { user } = await auth.signInWithEmailAndPassword(phone2.a, ana.email, PASSWORD);
  assert.equal(user.uid, ana.user.uid);
  assert.equal((await fsdk.getDoc(record(phone2.db, 'clients', 'ana'))).data().name, 'ana ficticio');
});

test('unknown phone, wrong password and invalid input give the same answer', async () => {
  await activate('ana', '910000001', 'ana@example.invalid');
  const answers = [
    await call('/v1/login', { phone: '910000001', password: 'errada-123456' }),
    await call('/v1/login', { phone: '919999999', password: PASSWORD }),
    await call('/v1/login', { phone: 'nao e um numero', password: PASSWORD }),
    await call('/v1/login', { phone: '910000001' }),
  ];
  for (const a of answers) assert.deepEqual([a.status, a.body], [401, { error: 'invalid' }]);
});

test('repeated failures are limited per phone, even with the right password later', async () => {
  await activate('ana', '910000001', 'ana@example.invalid');
  for (let n = 0; n < 5; n += 1) {
    assert.equal((await call('/v1/login', { phone: '910000001', password: `errada-${n}00000` })).status, 401);
  }
  assert.equal((await call('/v1/login', { phone: '910000001', password: PASSWORD })).status, 429);
  // Someone else's attempts must not lock the student out from another address.
  assert.equal((await call('/v1/login', { phone: '910000001', password: PASSWORD }, { ip: '203.0.113.9' })).status, 200);
});

test('one address cannot try many phones', async () => {
  let limited = 0;
  for (let n = 0; n < 40; n += 1) {
    const phone = `9100${String(n).padStart(5, '0')}`;
    if ((await call('/v1/login', { phone, password: PASSWORD })).status === 429) limited += 1;
  }
  assert.ok(limited >= 9, `limited ${limited}`);
});

test('only a signed-in, activated student can register a login', async () => {
  await activate('ana', '910000001', 'ana@example.invalid');
  const d = await device();
  const { user } = await auth.createUserWithEmailAndPassword(d.a, 'estranho@example.invalid', PASSWORD);
  assert.equal((await call('/v1/link', {}, { token: await user.getIdToken() })).status, 403);
  assert.equal((await call('/v1/link', {}, { token: 'falso' })).status, 401);
  assert.equal((await call('/v1/link', {})).status, 401);
});

test('a revoked account cannot register again, and the new account replaces it', async () => {
  const old = await activate('ana', '910000001', 'ana@example.invalid');
  await lib.revokeAccess(ownerDb, STUDIO, 'ana');
  assert.equal((await call('/v1/link', {}, { token: await old.user.getIdToken() })).status, 403);
  await activate('ana', '910000001', 'ana-nova@example.invalid', 'outra-palavra-2');
  assert.equal((await call('/v1/login', { phone: '910000001', password: PASSWORD })).status, 401);
  assert.deepEqual((await call('/v1/login', { phone: '910000001', password: 'outra-palavra-2' })).body, { email: 'ana-nova@example.invalid' });
});

test('relatives sharing a phone keep separate accounts, told apart by password', async () => {
  await activate('ana', '910000001', 'ana@example.invalid', 'palavra-da-ana-1');
  await activate('irmao', '910000001', 'irmao@example.invalid', 'palavra-do-irmao-2');
  assert.deepEqual((await call('/v1/login', { phone: '910000001', password: 'palavra-da-ana-1' })).body, { email: 'ana@example.invalid' });
  assert.deepEqual((await call('/v1/login', { phone: '910000001', password: 'palavra-do-irmao-2' })).body, { email: 'irmao@example.invalid' });
});

test('relatives with the same password are refused instead of guessed', async () => {
  await activate('ana', '910000001', 'ana@example.invalid');
  await activate('irmao', '910000001', 'irmao@example.invalid');
  const login = await call('/v1/login', { phone: '910000001', password: PASSWORD });
  assert.deepEqual([login.status, login.body], [409, { error: 'ambiguous' }]);
});

test('recovery answers the same for any phone and mails only the right address', async () => {
  await activate('ana', '910000001', 'ana@example.invalid');
  await activate('bruno', '910000002', `${'x'.repeat(20)}@sem-email.invalid`);
  await fetch(`${AUTH}/emulator/v1/projects/${target.projectId}/oobCodes`, { method: 'DELETE' });
  const known = await call('/v1/recover', { phone: '910000001' });
  const unknown = await call('/v1/recover', { phone: '919999999' });
  const noEmail = await call('/v1/recover', { phone: '910000002' });
  for (const a of [known, unknown, noEmail]) assert.deepEqual([a.status, a.body], [202, { ok: true }]);
  const codes = await oobCodes();
  assert.deepEqual(codes.map((c) => [c.requestType, c.email]), [['PASSWORD_RESET', 'ana@example.invalid']]);

  const d = await device();
  await auth.confirmPasswordReset(d.a, codes[0].oobCode, 'palavra-nova-3');
  assert.equal((await call('/v1/login', { phone: '910000001', password: 'palavra-nova-3' })).status, 200);
  assert.equal((await call('/v1/login', { phone: '910000001', password: PASSWORD }, { ip: '203.0.113.5' })).status, 401);
});

test('adding or changing the recovery address never locks the student out', async () => {
  const ana = await activate('ana', '910000001', `${'y'.repeat(20)}@sem-email.invalid`);
  const token = await ana.user.getIdToken();
  assert.equal((await call('/v1/email-change', { email: 'ana@example.invalid' }, { token })).status, 204);
  // Before the new address is confirmed, the old identifier still works.
  assert.equal((await call('/v1/login', { phone: '910000001', password: PASSWORD })).status, 200);
  await auth.verifyBeforeUpdateEmail(ana.user, 'ana@example.invalid');
  const code = (await oobCodes()).find((c) => c.requestType === 'VERIFY_AND_CHANGE_EMAIL');
  await auth.applyActionCode((await device()).a, code.oobCode);
  // The app has not reported back yet: phone login must still work.
  assert.deepEqual((await call('/v1/login', { phone: '910000001', password: PASSWORD })).body, { email: 'ana@example.invalid' });
  assert.equal(sql.prepare('SELECT email, pending_email FROM logins').get().pending_email, null);
});

async function trainerToken() {
  const d = await device();
  const { user } = await auth.signInWithCustomToken(d.a, JSON.stringify({ uid: STUDIO }));
  return user.getIdToken();
}

test('a phone change takes effect only when the trainer makes it, and stays', async () => {
  const ana = await activate('ana', '910000001', 'ana@example.invalid');
  const token = await ana.user.getIdToken();
  await assertRefused(fsdk.updateDoc(record(ana.db, 'clients', 'ana'), { phone: '930000001', updatedAt: fsdk.serverTimestamp() }));
  assert.equal((await call('/v1/sync-client', { clientId: 'ana' }, { token })).status, 403);
  await fsdk.updateDoc(record(ownerDb, 'clients', 'ana'), { phone: '930000001', updatedAt: fsdk.serverTimestamp() });
  assert.equal((await call('/v1/sync-client', { clientId: 'ana' }, { token: await trainerToken() })).status, 204);
  assert.equal((await call('/v1/login', { phone: '930000001', password: PASSWORD })).status, 200);
  assert.equal((await call('/v1/login', { phone: '910000001', password: PASSWORD })).status, 401);
  // The app links again after later logins: the old number must not come back.
  assert.equal((await call('/v1/link', {}, { token })).status, 204);
  assert.equal((await call('/v1/login', { phone: '930000001', password: PASSWORD })).status, 200);
});

test('a deactivated or revoked student no longer resolves by phone', async () => {
  const ana = await activate('ana', '910000001', 'ana@example.invalid');
  await fsdk.updateDoc(record(ownerDb, 'clients', 'ana'), { active: false, updatedAt: fsdk.serverTimestamp() });
  assert.equal((await call('/v1/sync-client', { clientId: 'ana' }, { token: await trainerToken() })).status, 204);
  assert.equal((await call('/v1/login', { phone: '910000001', password: PASSWORD })).status, 401);
  assert.equal((await call('/v1/link', {}, { token: await ana.user.getIdToken() })).status, 403);
});

test('other sites, other studios and other methods are refused', async () => {
  const foreign = await call('/v1/login', { phone: '910000001', password: PASSWORD }, { origin: 'https://outro.invalid' });
  assert.equal(foreign.status, 403);
  assert.equal(foreign.headers.get('access-control-allow-origin'), null);
  assert.equal((await call('/v1/login', { studio: 'outro_pt', phone: '910000001', password: PASSWORD })).status, 401);
  assert.equal((await call('/v1/login', {}, { method: 'GET' })).status, 404);
  assert.equal((await call('/v1/login', {}, { method: 'OPTIONS' })).headers.get('access-control-allow-origin'), ORIGIN);
});

test('the store holds no password and no phone number', async () => {
  await activate('ana', '910000001', 'ana@example.invalid');
  await call('/v1/login', { phone: '910000001', password: 'errada-123456' });
  const dump = JSON.stringify([sql.prepare('SELECT * FROM logins').all(), sql.prepare('SELECT * FROM attempts').all()]);
  assert.ok(!dump.includes(PASSWORD) && !dump.includes('errada-123456'));
  assert.ok(!dump.includes('910000001'));
});

test('attempt counters are deleted after a day', async () => {
  await call('/v1/login', { phone: '910000001', password: 'errada-123456' });
  sql.prepare('UPDATE attempts SET window_start = window_start - ?').run(25 * 60 * 60 * 1000);
  await call('/v1/login', { phone: '910000002', password: 'errada-123456' }, { ip: '203.0.113.7' });
  await worker.scheduled({}, workerEnv());
  // Only the three counters of the recent attempt remain.
  assert.equal(sql.prepare('SELECT count(*) AS n FROM attempts').get().n, 3);
});

test('one phone cannot use up the daily recovery mails', async () => {
  await activate('ana', '910000001', 'ana@example.invalid');
  await fetch(`${AUTH}/emulator/v1/projects/${target.projectId}/oobCodes`, { method: 'DELETE' });
  for (let n = 0; n < 5; n += 1) {
    assert.equal((await call('/v1/recover', { phone: '910000001' }, { ip: `203.0.113.${20 + n}` })).status, 202);
    // An hour later each time.
    sql.prepare('UPDATE attempts SET window_start = window_start - ?').run(61 * 60 * 1000);
  }
  assert.equal((await oobCodes()).length, 3);
});

// ---- Rebuilding a lost database ----
const emptyDatabase = () => {
  const database = new DatabaseSync(':memory:');
  database.exec(fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  return database;
};
async function backupNow() {
  const store = backupTool.emulatorTarget(`${target.host}:${target.port}`, target.projectId, '(default)');
  const backup = await backupTool.exportDocuments(store);
  backup.accounts = await accountsEmulator.exportAccounts(accountsEmulator.emulatorAuth('127.0.0.1:9099', target.projectId));
  return backup;
}
const rowsOf = (database) => database.prepare('SELECT studio, uid, client_id, email, pending_email FROM logins ORDER BY uid').all()
  .map((row) => ({ ...row }));
const signsIn = async (phone, password) => (await call('/v1/login', { phone, password })).body;

test('a lost database is rebuilt from a backup, even with a new secret, without touching any account', async () => {
  await activate('ana', '910000001', 'ana@example.invalid');
  await activate('irmao', '910000001', 'irmao@example.invalid', 'outra-palavra-2');
  await activate('bruno', '910000002', 'f3a9c1@sem-email.invalid');
  const before = rowsOf(sql);
  const backup = await backupNow();

  pepper = 'segredo-novo-depois-da-perda';
  sql = emptyDatabase();
  assert.equal((await call('/v1/login', { phone: '910000001', password: PASSWORD })).status, 401, 'the loss is real');
  const rebuilt = await rebuild(backup, { studios: [STUDIO], pepper });
  sql.exec(rebuilt.sql);
  assert.deepEqual(await backupNow(), backup, 'nothing was written to Firestore or to the accounts');

  assert.deepEqual(rowsOf(sql), before);
  assert.deepEqual(rebuilt.skipped, []);
  assert.deepEqual(await signsIn('910000001', PASSWORD), { email: 'ana@example.invalid' });
  assert.deepEqual(await signsIn('910000001', 'outra-palavra-2'), { email: 'irmao@example.invalid' });
  assert.deepEqual(await signsIn('910000002', PASSWORD), { email: 'f3a9c1@sem-email.invalid' });
  assert.ok(!/910000001|910000002|351/.test(rebuilt.sql.replace(/[0-9a-f]{64}/g, '')), 'no phone number in the file');
});

test('rebuilding leaves out whoever must not sign in', async () => {
  await activate('ana', '910000001', 'ana@example.invalid');
  const bruno = await activate('bruno', '910000002', 'bruno@example.invalid');
  await activate('irmao', '910000001', 'irmao@example.invalid', 'outra-palavra-2');
  await lib.revokeAccess(ownerDb, STUDIO, 'ana');
  await fsdk.updateDoc(record(ownerDb, 'clients', 'irmao'), { active: false, updatedAt: fsdk.serverTimestamp() });
  await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${target.projectId}/accounts:update`, {
    method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ localId: bruno.user.uid, disableUser: true }),
  });
  const rebuilt = await rebuild(await backupNow(), { studios: [STUDIO], pepper });
  sql = emptyDatabase();
  sql.exec(rebuilt.sql);
  assert.deepEqual(rowsOf(sql), []);
  assert.deepEqual(rebuilt.skipped.map((s) => `${s.clientId}:${s.reason}`).sort(),
    ['bruno:account-disabled', 'irmao:record-inactive']);
});

test('the command line reads the encrypted backup and never writes inside the code folder', async () => {
  await activate('ana', '910000001', 'ana@example.invalid');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-rebuild-'));
  const file = backupTool.saveBackup(await backupNow(), dir, { passphrase: 'frase-ficticia-longa' });
  const vars = { NS_BACKUP_PASSPHRASE: 'frase-ficticia-longa', PHONE_PEPPER: pepper };
  const args = (out) => ['--file', file, '--studios', STUDIO, '--out', out];
  await assert.rejects(rebuildCli(args(path.dirname(new URL(import.meta.url).pathname)), vars), /inside-repository/);
  await assert.rejects(rebuildCli(args(dir), { ...vars, PHONE_PEPPER: 'curto' }), /PHONE_PEPPER/);
  const written = await rebuildCli(args(dir), vars);
  sql = emptyDatabase();
  sql.exec(fs.readFileSync(written, 'utf8'));
  assert.equal((await call('/v1/login', { phone: '910000001', password: PASSWORD })).status, 200);
  fs.rmSync(dir, { recursive: true, force: true });
});
