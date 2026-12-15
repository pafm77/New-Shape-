'use strict';
// Disposable emulator only. Never connect to a real Firebase project.
const { requireSyntheticTestTarget } = require('./firestore-test-target.cjs');
const assert = require('node:assert/strict');
const { projectId, host, port } = requireSyntheticTestTarget();
assert.equal(process.env.GCP_PROJECT, projectId);
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, host + ':' + port);
const mode = process.argv[2];
assert.ok(mode === 'seed' || mode === 'verify', 'Explicit seed or verify required');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const firebase = require('firebase/compat/app');
require('firebase/compat/firestore');

const root = 'users/synthetic-backup-pt/';
const hash = 'pbkdf2_sha256$50000$00112233445566778899aabbccddeeff$b6465f75bbdaf958c4d968e628f782c17d2dca877fefe3004c40b67aeb0e4fb3';
const fixtures = [
  ['clients/synthetic-a', { name: 'Aluno Fictício A', phone: '000000001', loginPinHash: hash, active: true, accessVersion: 1, birthDate: '', notes: '' }],
  ['clients/synthetic-b', { name: 'Aluno Fictício B', phone: '+000000002', loginPinHash: '', active: false, birthDate: '2000-01-01', notes: '' }],
  ['workout_plans/synthetic-plan', { clientId: 'synthetic-a', title: 'Plano fictício', createdAtMillis: 1000 }],
  ['workout_plans/synthetic-other-plan', { clientId: 'synthetic-b', title: 'Plano fictício B', createdAtMillis: 1001 }],
  ['sessions/synthetic-session', { bookedCount: 1, startMillis: 2000, capacity: 6 }],
  ['workout_plan_items/synthetic-item', { planId: 'synthetic-plan', sets: 3, reps: '10', loadKg: '12.5' }],
  ['bookings/synthetic-booking', { clientId: 'synthetic-a', sessionId: 'synthetic-session', status: 'CONFIRMED' }],
  ['payments/synthetic-payment', { clientId: 'synthetic-a', amountEur: 0, paid: true }],
  ['physical_assessments/synthetic-assessment', { clientId: 'synthetic-a', weightKg: 70.5, notes: '' }],
  ['clients/synthetic-a/history/synthetic-entry', { synthetic: true, values: [0, '0123', false, null], recordedAt: firebase.firestore.Timestamp.fromMillis(123456789) }],
];
async function main() {
  const env = await initializeTestEnvironment({ projectId, firestore: { host, port } });
  try {
    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      if (mode === 'seed') {
        // Fresh instance: abort rather than replace any pre-existing fixture.
        for (const [path] of fixtures) assert.equal((await db.doc(root + path).get()).exists, false);
        const batch = db.batch();
        for (const [path, data] of fixtures) batch.set(db.doc(root + path), data);
        await batch.commit();
      }
      for (const [path, expected] of fixtures) {
        const snap = await db.doc(root + path).get({ source: 'server' });
        assert.ok(snap.exists, 'Missing synthetic fixture: ' + path);
        assert.deepEqual(snap.data(), expected, 'Fixture differs: ' + path);
      }
      const collections = new Set(fixtures.map(([path]) => path.slice(0, path.lastIndexOf('/'))));
      for (const path of collections) {
        const expectedCount = fixtures.filter(([p]) => p.slice(0,p.lastIndexOf('/')) === path).length;
        assert.equal((await db.collection(root + path).get({ source: 'server' })).size, expectedCount);
      }
    });
    console.log('PASS synthetic Firestore ' + mode + ': ' + fixtures.length + ' records; IDs, PIN hash, phone strings, links, nested record, types and collection counts match');
  } finally { await env.cleanup(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
