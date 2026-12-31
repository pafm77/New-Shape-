'use strict';
// Offline analysis of a backup copy. Fictional data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { saveBackup } = require('../scripts/backup/firestore-backup.cjs');
const { analyse, report, documentSize, main } = require('./analisar-copia.cjs');
const consultas = require('./consultas.json');
const proposed = require('./firestore.indexes.proposed.json');
const { fictionalStudio, NOW } = require('./dados-ficticios.cjs');

const studio = fictionalStudio();
const result = analyse(studio, consultas, { now: NOW });
const index = (colecao, campo) => result.indexes.find((i) => i.colecao === colecao && i.campo === campo);

test('a document is sized with the published Firestore rules', () => {
  // name: "users" 6 + "u" 2 + "tasks" 6 + "t" 2 + 16; field "a" 2 + "bc" 3; plus 32.
  assert.equal(documentSize({ path: 'users/u/tasks/t', fields: { a: { stringValue: 'bc' } } }), 32 + 5 + 32);
});

test('a query that returns one student out of forty is worth an index', () => {
  const bookings = index('bookings', 'clientId');
  assert.equal(bookings.verdict, 'CRIAR');
  assert.ok(bookings.indexed * 2 <= bookings.scan);
  assert.equal(bookings.writesToBuild, 1600);
});

test('a time window that covers most of the collection is not worth an index', () => {
  assert.equal(index('sessions', 'startMillis').verdict, 'NÃO CRIAR (ficava mais caro)');
});

test('a tiny collection is not worth an index', () => {
  assert.equal(index('payments', 'clientId').verdict, 'não vale a pena');
});

test('a collection with no documents says so', () => {
  assert.equal(index('physical_assessments', 'clientId').verdict, 'sem dados');
});

test('one opening of the student area gets cheaper only by the indexes worth creating', () => {
  const { before, after } = result.openings.aluno;
  const saved = ['bookings', 'week_responses', 'announcement_reads']
    .map((c) => index(c, 'clientId'))
    .filter((i) => i.verdict === 'CRIAR')
    .reduce((sum, i) => sum + i.scan - i.indexed, 0);
  assert.ok(saved > 0);
  assert.equal(before - after, saved);
});

test('the report holds numbers and collection names, never data', () => {
  const text = report(result);
  for (const secret of ['aluno-ficticio', 'Nome Fictício', 'estudio-ficticio', '910000000']) {
    assert.ok(!text.includes(secret), secret);
  }
  assert.match(text, /bookings\.clientId/);
});

test('the proposed file holds exactly the student indexes of the inventory', () => {
  const wanted = consultas.filter((c) => c.grupo === 'A').map((c) => `${c.colecao}.${c.campo}`);
  const listed = proposed.indexes.map((i) => `${i.collectionGroup}.${i.fields[0].fieldPath}`);
  assert.deepEqual(listed, wanted);
});

test('the deploy configuration does not reference the proposed file', () => {
  const config = fs.readFileSync(path.join(__dirname, '..', 'firebase.json'), 'utf8');
  assert.ok(!config.includes('index'));
});

test('every filtered or ordered field in the app code is in the inventory', () => {
  const root = path.join(__dirname, '..');
  const files = (dir, ext) => fs.readdirSync(path.join(root, dir), { recursive: true })
    .filter((f) => ext.some((e) => f.endsWith(e))).map((f) => path.join(root, dir, f));
  const used = new Set();
  for (const file of [...files('web/src', ['.ts', '.tsx']), ...files('app/src/main', ['.kt'])]) {
    const code = fs.readFileSync(file, 'utf8');
    for (const m of code.matchAll(/\b(?:where|orderBy|whereEqualTo|whereIn|whereGreaterThanOrEqualTo)\(\s*['"](\w+)['"]/g)) used.add(m[1]);
  }
  const known = new Set(consultas.map((c) => c.campo));
  assert.ok(used.size > 10);
  assert.deepEqual([...used].filter((f) => !known.has(f)), []);
});

test('an encrypted copy is analysed from the command line without printing data', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-analise-'));
  const file = saveBackup(studio, dir, { passphrase: 'frase ficticia longa', now: new Date(NOW) });
  const lines = [];
  await main([file], { NS_BACKUP_PASSPHRASE: 'frase ficticia longa' }, { print: (l) => lines.push(l) });
  assert.match(lines.join('\n'), /CRIAR/);
  assert.ok(!lines.join('\n').includes('aluno-ficticio'));
  fs.rmSync(dir, { recursive: true });
});
