'use strict';
// Emulator only, fictional data only. See docs/RECUPERACAO.md.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { requireSyntheticTestTarget } = require('../firestore-test-target.cjs');
const { projectId, host, port } = requireSyntheticTestTarget();
const tool = require('./firestore-backup.cjs');

const AUTH_HOST = '127.0.0.1:9099';
const DATABASE = 'ai-studio-ensaio'; // the app uses a named database, not "(default)"
const target = (database = DATABASE, project = projectId) => tool.emulatorTarget(`${host}:${port}`, project, database);
const s = (v) => ({ stringValue: v });
const i = (v) => ({ integerValue: String(v) });
const d = (v) => ({ doubleValue: v });
const ts = { timestampValue: '2026-03-04T05:06:07.123456Z' };

const DOCS = {
  'pt_accounts/pt': { status: s('APPROVED') },
  'users/pt/clients/c1': { name: s('Ana Ficticia'), phone: s('0910000001'), fee: d(40), weekly: i(2), createdAt: ts,
    campoAntigo: { mapValue: { fields: { lista: { arrayValue: { values: [i(0), { nullValue: null }, { booleanValue: false }] } } } } },
    bytes: { bytesValue: 'AAEC' }, place: { geoPointValue: { latitude: 38.7, longitude: -9.1 } } },
  'users/pt/clients/c1/history/h1': { note: s('subcolecao') },
  'users/pt/clients/apagado/history/h2': { note: s('o documento pai nao existe') },
  'users/pt/workout_plans/p1': { clientId: s('c1'), title: s('Treino A') },
  'users/pt/workout_plan_items/i1': { planId: s('p1'), loadKg: s('12.5') },
  'users/pt/workout_load_logs/l1': { clientId: s('c1'), planId: s('p1'), planItemId: s('i1'), numericKg: d(12.5) },
  'users/pt/bookings/b1': { clientId: s('c1'), sessionId: s('s1') },
  'users/pt/sessions/s1': { startMillis: i(1000) },
  'users/pt/payments/orfao': { clientId: s('cliente_removido'), amountEur: d(0) },
};

async function clear(database) {
  await fetch(`http://${host}:${port}/emulator/v1/projects/${projectId}/databases/${database}/documents`, { method: 'DELETE' });
}
async function seed() {
  await clear(DATABASE);
  const t = target();
  const docs = Object.entries(DOCS).map(([p, fields]) => ({ path: p, fields }));
  docs.push({ path: 'users/pt/settings/studio', fields: { ref: { referenceValue: `${t.prefix}/users/pt/clients/c1` } } });
  await tool.writeDocuments(t, docs);
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ns-backup-'));

test('export keeps every document, subcollections and exact value types', async () => {
  await seed();
  const backup = await tool.exportDocuments(target());
  assert.equal(backup.documents.length, Object.keys(DOCS).length + 1);
  const byPath = Object.fromEntries(backup.documents.map((x) => [x.path, x.fields]));
  assert.deepEqual(byPath['users/pt/clients/c1'].fee, d(40));      // still a decimal
  assert.deepEqual(byPath['users/pt/clients/c1'].weekly, i(2));    // still an integer
  assert.deepEqual(byPath['users/pt/clients/c1'].createdAt, ts);
  assert.ok(byPath['users/pt/clients/apagado/history/h2'], 'subcollection under a missing parent');
});

test('restore into an empty database reproduces the backup and its links', async () => {
  await seed();
  const file = tool.saveBackup(await tool.exportDocuments(target()), tmp());
  assert.equal((fs.statSync(file).mode & 0o077), 0, 'readable by the owner only');
  const backup = tool.loadBackup(file);
  await clear('restauro');
  const restored = target('restauro');
  await tool.restoreDocuments(restored, backup);
  const again = await tool.exportDocuments(restored);
  assert.deepEqual(tool.compare(backup, again), { missing: [], extra: [], different: [] });
  assert.deepEqual(tool.brokenLinks(again), tool.brokenLinks(backup));
  assert.deepEqual(tool.brokenLinks(backup), ['users/pt/payments/orfao -> clients/cliente_removido']);
  const settings = again.documents.find((x) => x.path === 'users/pt/settings/studio');
  assert.equal(settings.fields.ref.referenceValue, `${restored.prefix}/users/pt/clients/c1`);
});

test('restore never overwrites an existing document', async () => {
  await seed();
  const backup = await tool.exportDocuments(target());
  await assert.rejects(tool.restoreDocuments(target(), backup), /restore-failed/);
});

test('a changed or damaged backup file is refused', async () => {
  await seed();
  const file = tool.saveBackup(await tool.exportDocuments(target()), tmp());
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('Ana Ficticia', 'Outra Pessoa'));
  assert.throws(() => tool.loadBackup(file), /checksum/);
});

test('more documents than one page are all exported once', async () => {
  await clear(DATABASE);
  const many = Array.from({ length: 750 }, (_, n) => ({ path: `users/pt/bookings/b${String(n).padStart(4, '0')}`, fields: { n: i(n) } }));
  await tool.writeDocuments(target(), many);
  const paths = (await tool.exportDocuments(target())).documents.map((x) => x.path);
  assert.equal(paths.length, 750);
  assert.equal(new Set(paths).size, 750);
});

test('the estimate counts documents without downloading them', async () => {
  await seed();
  assert.equal(await tool.countDocuments(target()), Object.keys(DOCS).length + 1);
});

test('an encrypted backup hides its content and needs the right passphrase', async () => {
  await seed();
  const dir = tmp();
  const file = tool.saveBackup(await tool.exportDocuments(target()), dir, { passphrase: 'frase-ficticia-longa' });
  assert.match(file, /\.enc$/);
  assert.ok(!fs.readFileSync(file).includes('Ficticia'));
  assert.throws(() => tool.loadBackup(file), /passphrase/);
  assert.throws(() => tool.loadBackup(file, { passphrase: 'frase-errada-qualquer' }), /passphrase/);
  assert.equal(tool.loadBackup(file, { passphrase: 'frase-ficticia-longa' }).documents.length, Object.keys(DOCS).length + 1);
  const bytes = fs.readFileSync(file);
  bytes[bytes.length - 1] ^= 1;
  fs.writeFileSync(file, bytes);
  assert.throws(() => tool.loadBackup(file, { passphrase: 'frase-ficticia-longa' }), /passphrase|damaged/);
});

test('accounts come back with the same identifier and password', async () => {
  const auth = tool.emulatorAuth(AUTH_HOST, projectId);
  const rest = (action, body) => fetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:${action}?key=x`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const clearAccounts = () => fetch(`http://${AUTH_HOST}/emulator/v1/projects/${projectId}/accounts`, { method: 'DELETE' });
  await clearAccounts();
  const credentials = { email: 'ana@example.invalid', password: 'palavra-ficticia', returnSecureToken: true };
  const original = await (await rest('signUp', credentials)).json();
  const accounts = await tool.exportAccounts(auth);
  assert.equal(accounts.length, 1);
  assert.ok(accounts[0].passwordHash, 'the password travels only as a hash');
  await clearAccounts();
  assert.equal((await rest('signInWithPassword', credentials)).status, 400);
  await tool.restoreAccounts(auth, accounts);
  const restored = await (await rest('signInWithPassword', credentials)).json();
  assert.equal(restored.localId, original.localId);
  await assert.rejects(tool.restoreAccounts({ ...auth, emulator: false }, accounts), /emulator-only/);
});

test('real projects cannot be restored and backups cannot be saved inside a repository', async () => {
  const real = { base: 'https://firestore.googleapis.com/v1', prefix: 'projects/x/databases/y', emulator: false, token: 'x' };
  await assert.rejects(tool.restoreDocuments(real, { documents: [] }), /emulator-only/);
  assert.throws(() => tool.saveBackup({ documents: [] }, __dirname), /inside-repository/);
  await assert.rejects(tool.main(['copy', '--real', '--project', 'x', '--database', 'y', '--out', tmp()], {}), /NS_ACCESS_TOKEN/);
  assert.throws(() => tool.emulatorTarget('firestore.googleapis.com:443', projectId, DATABASE), /local emulator/);
});
