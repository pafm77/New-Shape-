'use strict';
// The whole guided copy against the emulator, with three fictitious databases:
// New Shape and two other apps of the same project. The network is redirected,
// so the code that would talk to Google is the code under test. Afterwards every
// document and field is compared by walking the databases independently of the
// tool, and the other two databases must not have been touched or even read.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { requireSyntheticTestTarget } = require('../firestore-test-target.cjs');
const { projectId, host, port } = requireSyntheticTestTarget();
const tool = require('./firestore-backup.cjs');
const { copy } = require('./copia.cjs');

const EMULATOR = `http://${host}:${port}`;
const SOURCE = 'newshape-ensaio';
const OTHERS = ['leonidas-ensaio', 'vicecity-ensaio'];
const RESTORED = 'restauro-ensaio';
const prefixOf = (database) => `projects/${projectId}/databases/${database}/documents`;
const PASSPHRASE = 'frase-ficticia-bem-longa';

const s = (v) => ({ stringValue: v });
const i = (v) => ({ integerValue: String(v) });
const d = (v) => ({ doubleValue: v });
const b = (v) => ({ booleanValue: v });
const nothing = { nullValue: null };
const ts = { timestampValue: '2026-03-04T05:06:07.123456Z' };
const map = (fields) => ({ mapValue: { fields } });
const list = (...values) => ({ arrayValue: { values } });

// One document in every collection the app or its rules name.
const STUDIO = 'users/pt';
const newShape = () => {
  const ref = (p) => ({ referenceValue: `${prefixOf(SOURCE)}/${p}` });
  const plain = {
    'pt_accounts/pt': { status: s('APPROVED'), email: s('pt@example.invalid') },
    [STUDIO]: { createdAt: ts },
    [`${STUDIO}/clients/c1`]: { name: s('Ana Ficticia – Ação 💪'), phone: s('0910000001'), loginPinHash: s('resumo-ficticio'), active: b(true),
      fee: d(40), weekly: i(2), big: i('9223372036854775807'), notANumber: d('NaN'), endless: d('Infinity'), nada: nothing,
      vazio: map({}), lista_vazia: list(), campoAntigo: map({ lista: list(i(0), nothing, b(false), map({ fundo: ref(`${STUDIO}/clients/c1`) })) }),
      foto: { bytesValue: 'AAEC' }, local: { geoPointValue: { latitude: 38.7, longitude: -9.1 } } },
    [`${STUDIO}/clients/aluno com espaço é#?`]: { name: s('Identificador invulgar') },
    [`${STUDIO}/clients/c1/notas/n1`]: { texto: s('subcoleção') },
    [`${STUDIO}/clients/c1/notas/n1/versoes/v1`]: { texto: s('terceiro nível') },
    [`${STUDIO}/clients/apagado/notas/n2`]: { texto: s('o documento pai não existe') },
    [`${STUDIO}/colecao_desconhecida/x`]: { qualquer: s('coisa') },
    [`${STUDIO}/workout_plans/p1`]: { clientId: s('c1'), title: s('Treino A') },
    [`${STUDIO}/workout_plan_items/i1`]: { planId: s('p1'), loadKg: s('12.5') },
    [`${STUDIO}/workout_load_logs/l1`]: { clientId: s('c1'), planId: s('p1'), planItemId: s('i1'), numericKg: d(12.5) },
    [`${STUDIO}/sessions/s1`]: { startMillis: i(1000), owner: ref(`${STUDIO}/clients/c1`) },
    [`${STUDIO}/bookings/b1`]: { clientId: s('c1'), sessionId: s('s1') },
    [`${STUDIO}/payments/orfao`]: { clientId: s('cliente_removido'), amountEur: d(0) },
    [`${STUDIO}/physical_assessments/a1`]: { clientId: s('c1'), weightKg: d(61.3) },
  };
  for (const name of ['admin_integrations', 'announcement_reads', 'exercises', 'fidelizacoes', 'portal_members', 'pt_notifications',
    'settings', 'studio_announcements', 'templates', 'waitlist_entries', 'week_responses', 'weeks', 'workout_feedback']) {
    plain[`${STUDIO}/${name}/um`] = { userId: s('pt'), clientId: s('c1') };
  }
  return plain;
};

const rest = async (url, body) => {
  const response = await realFetch(url, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  if (!response.ok) throw new Error(`emulator ${response.status}`);
  return response.json();
};
const realFetch = global.fetch;
const clear = (database) => realFetch(`${EMULATOR}/emulator/v1/projects/${projectId}/databases/${database}/documents`, { method: 'DELETE' });
const put = (database, documents) => tool.writeDocuments(tool.emulatorTarget(`${host}:${port}`, projectId, database),
  Object.entries(documents).map(([p, fields]) => ({ path: p, fields })));

/** Every document of a database, walked collection by collection (not with the tool's query). */
async function walk(database, parent = prefixOf(database), found = new Map()) {
  const url = (name) => `${EMULATOR}/v1/${name.split('/').map(encodeURIComponent).join('/').replaceAll('%28', '(').replaceAll('%29', ')')}`;
  const { collectionIds = [] } = await rest(`${url(parent)}:listCollectionIds`, { pageSize: 200 });
  for (const collection of collectionIds) {
    let token = '';
    do {
      const page = await rest(`${url(`${parent}/${collection}`)}?pageSize=300&showMissing=true${token ? `&pageToken=${token}` : ''}`);
      for (const document of page.documents ?? []) {
        const name = document.name.slice(prefixOf(database).length + 1);
        if (document.createTime) found.set(name, { fields: document.fields ?? {}, written: document.updateTime });
        await walk(database, document.name, found);
      }
      token = page.nextPageToken ?? '';
    } while (token);
  }
  return found;
}
const sorted = (value) => (Array.isArray(value) ? value.map(sorted)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((k) => [k, sorted(value[k])])) : value);
const content = (documents, database) => Object.fromEntries([...documents].sort(([a], [z]) => (a < z ? -1 : 1))
  .map(([name, { fields }]) => [name, sorted(JSON.parse(JSON.stringify(fields).replaceAll(prefixOf(database), 'DB')))]));

/** Stands where Google would: only the New Shape database exists behind this address. */
function google(requests) {
  const real = `https://firestore.googleapis.com/v1/${tool.NEW_SHAPE.prefix}`;
  return async (input, options) => {
    const url = String(input);
    requests.push(`${options?.method ?? 'GET'} ${url}`);
    if (!url.startsWith(`${real}:`)) throw new Error(`unexpected request: ${url}`);
    const response = await realFetch(`${EMULATOR}/v1/${prefixOf(SOURCE)}${url.slice(real.length)}`, { ...options, headers: { ...options.headers, Authorization: 'Bearer owner' } });
    return new Response((await response.text()).replaceAll(prefixOf(SOURCE), tool.NEW_SHAPE.prefix), { status: response.status });
  };
}

test('the guided copy takes New Shape whole, restores it identical and leaves the other apps untouched', async (t) => {
  for (const database of [SOURCE, RESTORED, ...OTHERS]) await clear(database);
  await put(SOURCE, newShape());
  await put(OTHERS[0], { 'users/pt/clients/c1': { name: s('Outra aplicação') }, 'socios/um': { name: s('Socio Ficticio') } });
  await put(OTHERS[1], { 'jogadores/um': { nome: s('Jogador Ficticio') }, 'jogadores/um/partidas/p': { pontos: i(3) } });
  const before = { source: await walk(SOURCE), others: await Promise.all(OTHERS.map((name) => walk(name))) };
  assert.equal(before.source.size, Object.keys(newShape()).length, 'the walk sees every seeded document');

  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-home-'));
  t.after(() => { global.fetch = realFetch; fs.rmSync(home, { recursive: true, force: true }); });
  const requests = [];
  const said = [];
  const log = console.log;
  global.fetch = google(requests);
  console.log = (line) => said.push(String(line));
  try {
    await copy({
      argv: ['--apenas-newshape'], home, say: (line) => said.push(line), now: () => new Date('2026-01-15T05:00:00Z'),
      ask: async (question) => (/MB/.test(question) ? '1' : /Leituras/.test(question) ? '0' : /sim/.test(question) ? 'sim' : 'COPIAR'),
      askHidden: async () => PASSPHRASE,
      exec: () => 'chave-ficticia\n',
    });
  } finally {
    global.fetch = realFetch;
    console.log = log;
  }
  assert.deepEqual(requests, [`POST https://firestore.googleapis.com/v1/${tool.NEW_SHAPE.prefix}:runQuery`]);
  assert.doesNotMatch(said.join('\n'), /Ana Ficticia|0910000001|chave-ficticia|frase-ficticia/);

  const folder = path.join(home, 'newshape-backup');
  const [name, ...more] = fs.readdirSync(folder);
  assert.deepEqual(more, [], 'one file, and no probe left behind');
  assert.match(name, /^newshape-.*\.json\.enc$/);
  const bytes = fs.readFileSync(path.join(folder, name));
  for (const secret of ['Ficticia', '0910000001', 'resumo-ficticio', 'stringValue']) assert.ok(!bytes.includes(secret), `${secret} readable in the file`);
  const backup = tool.loadBackup(path.join(folder, name), { passphrase: PASSPHRASE });
  assert.equal(backup.accounts, undefined);
  assert.equal(backup.documents.length, before.source.size);

  const env = { FIRESTORE_EMULATOR_HOST: `${host}:${port}`, NS_BACKUP_PASSPHRASE: PASSPHRASE };
  const report = [];
  console.log = (line) => report.push(String(line));
  try {
    await tool.main(['restore', '--project', projectId, '--database', RESTORED, '--file', path.join(folder, name)], env);
  } finally { console.log = log; }
  assert.match(report.join('\n'), /missing 0, extra 0, different 0, new broken links 0/);

  const restored = await walk(RESTORED);
  assert.deepEqual(content(restored, RESTORED), content(before.source, SOURCE), 'every path and every field');
  const linked = (documents) => tool.brokenLinks({ documents: [...documents].map(([p, { fields }]) => ({ path: p, fields })) });
  assert.deepEqual(linked(restored), linked(before.source), 'the same relations hold, and the same old gap');

  assert.deepEqual(await walk(SOURCE), before.source, 'the copy changed nothing at the source');
  assert.deepEqual(await Promise.all(OTHERS.map((other) => walk(other))), before.others, 'the other apps keep every document and write time');
});
