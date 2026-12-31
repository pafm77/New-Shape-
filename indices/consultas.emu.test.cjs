'use strict';
// Every filtered query of the inventory, run on the Firestore emulator (Enterprise
// edition) with fictional data. Checks what each query returns, not what it costs:
// the emulator does not create indexes and does not count read units.
const test = require('node:test');
const assert = require('node:assert/strict');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { found, cutoff } = require('./analisar-copia.cjs');
const consultas = require('./consultas.json');
const { fictionalStudio, NOW, STUDIO } = require('./dados-ficticios.cjs');

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8085').split(':');
const DAY = 24 * 60 * 60 * 1000;

const plain = (v) => ('integerValue' in v ? Number(v.integerValue) : v.stringValue ?? v.booleanValue);

// The collections the analysis tests leave empty on purpose.
function extraDocuments() {
  const docs = [];
  const add = (collection, id, fields) => docs.push({ path: `users/${STUDIO}/${collection}/${id}`, fields });
  const s = (stringValue) => ({ stringValue });
  const n = (number) => ({ integerValue: String(number) });
  for (let i = 0; i < 30; i += 1) {
    const clientId = s(`aluno-ficticio-${i % 10}`);
    const at = n(NOW - i * 3 * DAY);
    add('weeks', `wk-${i}`, { startDateMillis: at });
    add('waitlist_entries', `q-${i}`, { clientId, createdAtMillis: at });
    add('studio_announcements', `a-${i}`, { createdAtMillis: at, expiresAtMillis: n(NOW + (7 - i) * DAY) });
    add('announcement_reads', `r-${i}`, { clientId, announcementId: s(`a-${i}`), readAtMillis: at });
    add('workout_feedback', `f-${i}`, { clientId, timestampMillis: at });
    add('physical_assessments', `pa-${i}`, { clientId });
    add('fidelizacoes', `fd-${i}`, { clientId });
    add('pt_notifications', `nt-${i}`, { timestampMillis: at });
  }
  return docs;
}

test('each query returns what the analysis assumes it returns', async (t) => {
  const env = await initializeTestEnvironment({ projectId: 'demo-new-shape', firestore: { host, port: Number(port) } });
  t.after(() => env.cleanup());
  await env.clearFirestore();
  const documents = [...fictionalStudio().documents, ...extraDocuments()];
  const studio = new Map();
  for (const doc of documents) {
    const [, , collection, id] = doc.path.split('/');
    studio.set(collection, [...(studio.get(collection) ?? []), { ...doc, id }]);
  }

  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (let i = 0; i < documents.length; i += 400) {
      const batch = db.batch();
      for (const d of documents.slice(i, i + 400)) {
        batch.set(db.doc(d.path), Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, plain(v)])));
      }
      await batch.commit();
    }

    for (const query of consultas) {
      const { colecao, tipo, campo, valor, quem } = query;
      if (!['igual', 'em', 'desde', 'ultimos'].includes(tipo) || query.ramo !== 'main') continue;
      const expected = found(query, studio.get(colecao) ?? [], studio, NOW);
      assert.ok(expected.length > 0, `${colecao}.${campo}: fictional data missing`);
      let ref = db.collection(`users/${STUDIO}/${colecao}`);
      if (tipo === 'igual') ref = ref.where(campo, '==', plain(expected[0].fields[campo]));
      if (tipo === 'em') ref = ref.where(campo, 'in', [...new Set(expected.map((d) => plain(d.fields[campo])))]);
      if (tipo === 'desde') ref = ref.where(campo, '>=', cutoff(query, NOW));
      if (tipo === 'ultimos') ref = ref.orderBy(campo, 'desc').limit(valor);
      const snapshot = await ref.get();
      const values = (list) => list.map((x) => String(x)).sort();
      assert.deepEqual(
        values(snapshot.docs.map((d) => d.get(campo))),
        values(expected.map((d) => plain(d.fields[campo]))),
        `${colecao}.${campo} (${quem})`
      );
    }
  });
});
