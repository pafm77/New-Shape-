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
const NEW_SHAPE = ['--project', tool.NEW_SHAPE.project, '--database', tool.NEW_SHAPE.database];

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

// Where this code sits (a Git clone, a ZIP download, a synced Desktop) must not
// change what is tested, so the guards get folders built for each case.
/** The tool in a folder of its own. `git` adds the metadata a clone or a worktree has. */
function copyOfTheTool(git) {
  const root = tmp();
  const folder = path.join(root, 'scripts', 'backup');
  fs.mkdirSync(folder, { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'firestore-backup.cjs'), path.join(folder, 'firestore-backup.cjs'));
  if (git === 'directory') fs.mkdirSync(path.join(root, '.git'));
  if (git === 'file') fs.writeFileSync(path.join(root, '.git'), 'gitdir: noutro-sitio\n');
  const other = path.join(root, 'copias');
  fs.mkdirSync(other);
  return { root, folder, other, tool: require(path.join(folder, 'firestore-backup.cjs')) };
}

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
  // Windows ignores these bits: there the file takes the permissions of the user's folder.
  if (process.platform !== 'win32') assert.equal((fs.statSync(file).mode & 0o077), 0, 'readable by the owner only');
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

/** Replaces the network for one test and records what was asked. */
async function withFetch(fake, run) {
  const real = global.fetch;
  const requests = [];
  global.fetch = (input, options) => { requests.push({ url: String(input), method: options?.method ?? 'GET', body: options?.body && JSON.parse(options.body) }); return fake(real, input, options); };
  try { await run(requests); } finally { global.fetch = real; }
}
const answer = (body, status = 200) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

// Without indexes (Firestore Enterprise) each query reads the whole database, so
// the copy must be a single query: pages or a count would each pay for it again.
test('the copy is one single query, however many documents there are', async () => {
  await clear(DATABASE);
  const many = Array.from({ length: 750 }, (_, n) => ({ path: `users/pt/bookings/b${String(n).padStart(4, '0')}`, fields: { n: i(n) } }));
  await tool.writeDocuments(target(), many);
  await withFetch((real, ...args) => real(...args), async (requests) => {
    const paths = (await tool.exportDocuments(target())).documents.map((x) => x.path);
    assert.equal(paths.length, 750);
    assert.equal(new Set(paths).size, 750);
    assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].body, { structuredQuery: { from: [{ allDescendants: true }] } });
  });
});

test('a used-up quota stops the copy at once, without trying again', async () => {
  await withFetch(answer({ error: { code: 429, status: 'RESOURCE_EXHAUSTED' } }, 429), async (requests) => {
    await assert.rejects(tool.exportDocuments(target()), /quota/);
    assert.equal(requests.length, 1);
  });
});

test('an answer that ends in an error is never taken for a complete copy', async () => {
  const half = [{ document: { name: `${target().prefix}/users/pt`, fields: {} } }, { error: { code: 429 } }];
  await withFetch(answer(half), async () => { await assert.rejects(tool.exportDocuments(target()), /quota/); });
  await withFetch(answer([{ error: { code: 503 } }]), async () => { await assert.rejects(tool.exportDocuments(target()), /request-failed 503/); });
  await withFetch(answer('[{"document":'), async () => { await assert.rejects(tool.exportDocuments(target()), /incomplete/); });
});

test('a database much larger than declared is cut off', async () => {
  await seed();
  await assert.rejects(tool.exportDocuments(target(), { maxBytes: 200 }), /larger than declared/);
});

test('the estimate comes from the stored size and reads nothing', async () => {
  assert.equal(tool.estimateUnits(1), 256);
  assert.equal(tool.estimateUnits(0.5), 128);
  await withFetch((real, ...args) => real(...args), async (requests) => {
    assert.equal(await tool.main(['estimate', '--real', '--project', 'x', '--database', 'y', '--stored-mb', '20'], {}), 5120);
    assert.equal(requests.length, 0);
  });
});

test('a real copy that does not fit in the day is refused before reading', async () => {
  const copyArgs = ['copy', '--real', ...NEW_SHAPE, '--out', tmp()];
  const env = { NS_ACCESS_TOKEN: 'chave-ficticia', NS_BACKUP_PASSPHRASE: 'frase-ficticia-longa' };
  await withFetch((real, ...args) => real(...args), async (requests) => {
    await assert.rejects(tool.main(copyArgs, env), /--stored-mb/);
    await assert.rejects(tool.main([...copyArgs, '--stored-mb', '20'], env), /--used-today/);
    await assert.rejects(tool.main([...copyArgs, '--stored-mb', '20', '--used-today', '30000'], env), /35 000/);
    assert.equal(requests.length, 0);
  });
  assert.deepEqual(tool.checkBudget({ storedMb: 20, usedToday: 29880 }), { units: 5120, total: 35000 });
  assert.throws(() => tool.checkBudget({ storedMb: 'abc', usedToday: 0 }), /--stored-mb/);
  assert.throws(() => tool.checkBudget({ storedMb: 1, usedToday: -1 }), /--used-today/);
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

test('the copy command writes an encrypted file that reads back whole', async () => {
  await seed();
  const dir = tmp();
  const env = { FIRESTORE_EMULATOR_HOST: `${host}:${port}`, NS_BACKUP_PASSPHRASE: 'frase-ficticia-longa' };
  await tool.main(['copy', '--project', projectId, '--database', DATABASE, '--out', dir], env);
  const [name] = fs.readdirSync(dir);
  assert.equal(tool.loadBackup(path.join(dir, name), { passphrase: env.NS_BACKUP_PASSPHRASE }).documents.length, Object.keys(DOCS).length + 1);
});

test('real projects cannot be restored, nor read without a key', async () => {
  const real = { base: 'https://firestore.googleapis.com/v1', prefix: 'projects/x/databases/y', emulator: false, token: 'x' };
  await assert.rejects(tool.restoreDocuments(real, { documents: [] }), /emulator-only/);
  await assert.rejects(tool.main(['copy', '--real', ...NEW_SHAPE, '--out', tmp()], {}), /NS_ACCESS_TOKEN/);
  assert.throws(() => tool.emulatorTarget('firestore.googleapis.com:443', projectId, DATABASE), /local emulator/);
});

test('a folder inside a Git repository is refused, whether .git is a folder or a file', () => {
  for (const kind of ['directory', 'file']) {
    const { other } = copyOfTheTool(kind);
    assert.throws(() => tool.saveBackup({ documents: [] }, other), /inside-repository/, kind);
    assert.deepEqual(fs.readdirSync(other), []);
  }
});

test('the code folder is refused with and without Git metadata', () => {
  // A ZIP download has no .git: the place of the code is then the only clue.
  const zip = copyOfTheTool();
  for (const dir of [zip.root, zip.folder, zip.other]) {
    assert.throws(() => zip.tool.saveBackup({ documents: [] }, dir), /inside the code folder/, dir);
  }
  assert.deepEqual(fs.readdirSync(zip.other), []);
  const clone = copyOfTheTool('directory');
  assert.throws(() => clone.tool.saveBackup({ documents: [] }, clone.folder), /inside-repository/);
  // The folder these tests really run from is refused too, whatever the reason.
  assert.throws(() => tool.saveBackup({ documents: [] }, __dirname), /inside-repository|inside the code folder|sincronizada/);
});

// --- NS-BACKUP-001: only the New Shape database, never the accounts ---
const REAL_QUERY = `https://firestore.googleapis.com/v1/projects/${tool.NEW_SHAPE.project}/databases/${tool.NEW_SHAPE.database}/documents:runQuery`;
const ENV = { NS_ACCESS_TOKEN: 'chave-ficticia', NS_BACKUP_PASSPHRASE: 'frase-ficticia-longa' };
const realCopy = (out, extra = []) => ['copy', '--real', ...NEW_SHAPE, '--out', out, '--stored-mb', '5', '--used-today', '0', ...extra];
const oneDocument = () => answer([{ document: { name: `${tool.NEW_SHAPE.prefix}/users/pt`, fields: {} } }]);
const yes = async () => 'COPIAR';
/** Runs with the console captured, so nothing personal can slip into it unnoticed. */
async function printed(run) {
  const lines = [];
  const real = console.log;
  console.log = (line) => lines.push(String(line));
  try { await run(); } finally { console.log = real; }
  return lines.join('\n');
}

test('the tool has no way to read or write accounts', () => {
  assert.deepEqual(Object.keys(tool).filter((name) => /account|auth/i.test(name)), []);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, 'firestore-backup.cjs'), 'utf8'), /identitytoolkit|accounts:/);
});

test('a real copy sends one read, to the New Shape database and nowhere else', async () => {
  assert.equal(tool.NEW_SHAPE.database, 'ai-studio-android-newshape-d075cea5-72ee-42bf-9cf2-fa777e0d0a4c');
  await withFetch(oneDocument(), async (requests) => {
    await printed(() => tool.main(realCopy(tmp()), ENV, yes));
    assert.deepEqual(requests.map((r) => [r.method, r.url]), [['POST', REAL_QUERY]]);
  });
});

test('a real copy of any other database or project is refused before any request', async () => {
  const others = [
    ['--project', tool.NEW_SHAPE.project, '--database', 'outra-base'],
    ['--project', tool.NEW_SHAPE.project, '--database', '(default)'],
    ['--project', 'outro-projeto', '--database', tool.NEW_SHAPE.database],
  ];
  await withFetch(oneDocument(), async (requests) => {
    for (const other of others) {
      await assert.rejects(tool.main(['copy', '--real', ...other, '--out', tmp(), '--stored-mb', '5', '--used-today', '0'], ENV, yes), /New Shape/);
    }
    assert.equal(requests.length, 0);
  });
});

test('nothing is ever written to a real project', async () => {
  const real = { base: 'https://firestore.googleapis.com/v1', prefix: tool.NEW_SHAPE.prefix, emulator: false, token: 'x' };
  await withFetch(answer({}), async (requests) => {
    await assert.rejects(tool.writeDocuments(real, [{ path: 'users/pt', fields: {} }]), /emulator-only/);
    await assert.rejects(tool.main(['restore', '--real', ...NEW_SHAPE, '--file', 'x'], ENV), /emulator-only/);
    assert.equal(requests.length, 0);
  });
});

test('the destination is checked before a single read is spent', async () => {
  const base = tmp();
  const synced = ['OneDrive', 'OneDrive - Empresa', 'Dropbox', 'Google Drive', 'iCloudDrive'].map((name) => path.join(base, name, 'copias'));
  synced.forEach((dir) => fs.mkdirSync(dir, { recursive: true }));
  await withFetch(oneDocument(), async (requests) => {
    for (const dir of synced) await assert.rejects(tool.main(realCopy(dir), ENV, yes), /sincronizada/, dir);
    await assert.rejects(tool.main(realCopy(path.join(base, 'nao-existe')), ENV, yes), /não existe/);
    await assert.rejects(tool.main(realCopy(copyOfTheTool('directory').other), ENV, yes), /inside-repository/);
    const zip = copyOfTheTool();
    await assert.rejects(zip.tool.main(realCopy(zip.other), ENV, yes), /inside the code folder/);
    await assert.rejects(tool.main(realCopy('\\\\servidor\\partilha'), ENV, yes), /de rede/);
    assert.equal(requests.length, 0);
  });
  assert.throws(() => tool.saveBackup({ documents: [] }, synced[0]), /sincronizada/);
});

test('a real copy needs a long passphrase and the word COPIAR', async () => {
  await withFetch(oneDocument(), async (requests) => {
    await assert.rejects(tool.main(realCopy(tmp()), { NS_ACCESS_TOKEN: 'x' }, async () => 'curta'), /12 caracteres/);
    await assert.rejects(tool.main(realCopy(tmp()), ENV, async () => 'copiar'), /Cancelado/);
    assert.equal(requests.length, 0);
  });
});

test('an empty answer is not saved as a copy', async () => {
  const dir = tmp();
  await withFetch(answer([{ readTime: '2026-01-01T00:00:00Z' }]), async () => {
    await assert.rejects(tool.main(realCopy(dir), ENV, yes), /sem documentos/);
  });
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('the summary counts documents by collection and prints no content', async () => {
  await seed();
  const dir = tmp();
  const env = { FIRESTORE_EMULATOR_HOST: `${host}:${port}`, NS_BACKUP_PASSPHRASE: 'frase-ficticia-longa' };
  const copyLines = await printed(() => tool.main(['copy', '--project', projectId, '--database', DATABASE, '--out', dir], env));
  const file = path.join(dir, fs.readdirSync(dir)[0]);
  const checkLines = await printed(() => tool.main(['check', '--file', file], env));
  for (const lines of [copyLines, checkLines]) {
    assert.match(lines, /users\/clients 1/);
    assert.match(lines, /users\/clients\/history 2/);
    assert.match(lines, /users\/workout_plans 1/);
    assert.doesNotMatch(lines, /Ficticia|0910000001|Treino A/);
  }
});

test('an older copy that holds accounts is reported when checked', async () => {
  await seed();
  const backup = await tool.exportDocuments(target());
  backup.accounts = [{ localId: 'um', email: 'ana@example.invalid' }];
  const file = tool.saveBackup(backup, tmp(), { passphrase: 'frase-ficticia-longa' });
  const lines = await printed(() => tool.main(['check', '--file', file], { NS_BACKUP_PASSPHRASE: 'frase-ficticia-longa' }));
  assert.match(lines, /1 contas de autenticação/);
  assert.doesNotMatch(lines, /example\.invalid/);
});
