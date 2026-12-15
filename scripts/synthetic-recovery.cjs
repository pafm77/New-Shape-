'use strict';
// Disposable emulator only. Never connect to a real Firebase project.
const { requireSyntheticTestTarget } = require('./firestore-test-target.cjs');
const assert = require('node:assert/strict');
const { projectId, host, port } = requireSyntheticTestTarget();
assert.equal(process.env.GCP_PROJECT, projectId);
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, host + ':' + port);
const mode = process.argv[2];
assert.ok(['inventory', 'seed', 'verify'].includes(mode), 'Explicit inventory, seed or verify required');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const firebase = require('firebase/compat/app');
require('firebase/compat/firestore');

const root = 'users/synthetic-backup-pt/';
const hash = 'pbkdf2_sha256$50000$00112233445566778899aabbccddeeff$b6465f75bbdaf958c4d968e628f782c17d2dca877fefe3004c40b67aeb0e4fb3';
const studioRecords = [
  ['clients/synthetic-a', { name: 'Aluno Fictício A', phone: '000000001', loginPinHash: hash, active: true, accessVersion: 1, birthDate: '', notes: '' }],
  ['clients/synthetic-b', { name: 'Aluno Fictício B', phone: '+000000002', loginPinHash: '', active: false, birthDate: '2000-01-01', notes: '' }],
  ['workout_plans/synthetic-plan', { clientId: 'synthetic-a', title: 'Plano fictício', createdAtMillis: 1000 }],
  ['workout_plans/synthetic-other-plan', { clientId: 'synthetic-b', title: 'Plano fictício B', createdAtMillis: 1001 }],
  ['sessions/synthetic-session', { weekKey: '2026-W50', bookedCount: 1, startMillis: 2000, capacity: 6 }],
  ['workout_plan_items/synthetic-item', { exerciseId: 'synthetic-exercise', planId: 'synthetic-plan', sets: 3, reps: '10', loadKg: '12.5' }],
  ['bookings/synthetic-booking', { clientId: 'synthetic-a', sessionId: 'synthetic-session', status: 'CONFIRMED' }],
  ['bookings/ns2_' + '0'.repeat(64), { userId: 'synthetic-backup-pt', clientId: 'synthetic-b',
    sessionId: 'synthetic-session', weekKey: '2026-W50', status: 'CANCELLED', makeup: true,
    attendanceStatus: '', requestedAtMillis: 1002, createdAt: firebase.firestore.Timestamp.fromMillis(1002),
    updatedAt: firebase.firestore.Timestamp.fromMillis(1003) }],
  ['payments/synthetic-payment', { clientId: 'synthetic-a', amountEur: 0, paid: true }],
  ['physical_assessments/synthetic-assessment', { clientId: 'synthetic-a', weightKg: 70.5, notes: '' }],
  ['clients/synthetic-a/history/synthetic-entry', { synthetic: true, values: [0, '0123', false, null], recordedAt: firebase.firestore.Timestamp.fromMillis(123456789) }],
  ['weeks/synthetic-week', { weekKey: '2026-W50', startDateMillis: 1000, published: true }],
  ['week_responses/synthetic-response', { weekKey: '2026-W50', clientId: 'synthetic-b', status: 'UNAVAILABLE' }],
  ['fidelizacoes/synthetic-term', { clientId: 'synthetic-a', durationMonths: 3, startMillis: 1000 }],
  ['exercises/synthetic-exercise', { name: 'Remo', custom: true }],
  ['templates/synthetic-message', { title: 'Modelo fictício', text: 'Sessão de teste' }],
  ['settings/studio', { seeded: true, reminderLeadMinutes: 60, studentPortalCode: 'synthetic-only' }],
  ['portal_members/synthetic-member', { memberUid: 'synthetic-member', inviteCode: 'synthetic-only', clientId: 'synthetic-a' }],
  ['pt_notifications/synthetic-alert', { clientId: 'synthetic-a', type: 'ALTERED', read: false }],
  ['workout_load_logs/synthetic-load', { clientId: 'synthetic-a', planId: 'synthetic-plan', planItemId: 'synthetic-item', numericKg: 12.5 }],
  ['waitlist_entries/synthetic-entry', { clientId: 'synthetic-b', sessionId: 'synthetic-session' }],
  ['studio_announcements/synthetic-notice', { title: 'Aviso fictício', active: true }],
  ['announcement_reads/synthetic-read', { clientId: 'synthetic-a', announcementId: 'synthetic-notice', readAtMillis: 2000 }],
  ['workout_feedback/synthetic-feedback', { clientId: 'synthetic-a', planId: 'synthetic-plan', feeling: 'IDEAL', rpe: 7 }],
  ['admin_integrations/synthetic-disabled', { autoSyncOnOpen: false, importedFingerprints: [] }],
];
const fixtures = [
  ...studioRecords.map(([path, data]) => [root + path, data]),
  ['pt_accounts/synthetic-backup-pt', { uid: 'synthetic-backup-pt', status: 'APPROVED', email: 'trainer@example.invalid' }],
  // Same local identifiers in another studio must survive as distinct records.
  ['users/synthetic-other-pt/clients/synthetic-a', { name: 'Outro aluno fictício', active: true, phone: '000000003' }],
  ['users/synthetic-other-pt/workout_plans/synthetic-plan', { clientId: 'synthetic-a', title: 'Outro plano fictício' }],
];

// Track the explicitly named subcollections of the current rule file. This is
// a coverage check for fixtures, not a discovery operation on a live database.
const rules = require('node:fs').readFileSync(require.resolve('../firestore.rules'), 'utf8');
const named = [...rules.matchAll(/^ +match \/([a-z_]+)\/\{/gm)]
  .map(match => match[1]).filter(kind => !['databases','users','pt_accounts'].includes(kind));
assert.ok(named.length > 0);
assert.deepEqual(new Set(studioRecords.map(([path]) => path.split('/')[0])), new Set(named));
assert.equal(new Set(fixtures.map(([path]) => path)).size, fixtures.length);
async function main() {
  if (mode === 'inventory') {
    console.log('Synthetic inventory:', new Set(named).size, 'named subcollections,', fixtures.length, 'documents');
    return;
  }
  const env = await initializeTestEnvironment({ projectId, firestore: { host, port } });
  try {
    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      if (mode === 'seed') {
        // Fresh instance: abort rather than replace any pre-existing fixture.
        for (const [path] of fixtures) assert.equal((await db.doc(path).get()).exists, false);
        const batch = db.batch();
        for (const [path, data] of fixtures) batch.set(db.doc(path), data);
        await batch.commit();
      }
      for (const [path, expected] of fixtures) {
        const snap = await db.doc(path).get({ source: 'server' });
        assert.ok(snap.exists, 'Missing synthetic fixture: ' + path);
        assert.deepEqual(snap.data(), expected, 'Fixture differs: ' + path);
      }
      const collections = new Set(fixtures.map(([path]) => path.slice(0, path.lastIndexOf('/'))));
      for (const path of collections) {
        const expectedCount = fixtures.filter(([p]) => p.slice(0,p.lastIndexOf('/')) === path).length;
        assert.equal((await db.collection(path).get({ source: 'server' })).size, expectedCount);
      }
    });
    console.log('PASS synthetic Firestore ' + mode + ': ' + fixtures.length + ' records; IDs, PIN hash, phone strings, links, nested record, types and collection counts match');
  } finally { await env.cleanup(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
