'use strict';
// Disposable emulator only. Never connect to a real Firebase project.
const { requireSyntheticTestTarget } = require('./firestore-test-target.cjs');
const { agendaFixtures, verifyAgenda, checkSnapshot, atRevision, checkRevision, copyWhileWriting } =
  require('./synthetic-recovery-checks.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { projectId, host, port } = requireSyntheticTestTarget();
assert.equal(process.env.GCP_PROJECT, projectId);
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, host + ':' + port);
const mode = process.argv[2];
assert.ok(['inventory', 'seed', 'verify', 'export-active', 'verify-active', 'verify-final'].includes(mode),
  'Explicit recovery mode required');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const firebase = require('firebase/compat/app');
require('firebase/compat/firestore');

const studio = 'synthetic-backup-pt';
const root = 'users/' + studio + '/';
const hash = 'pbkdf2_sha256$50000$00112233445566778899aabbccddeeff$b6465f75bbdaf958c4d968e628f782c17d2dca877fefe3004c40b67aeb0e4fb3';
const studioRecords = [
  ...agendaFixtures(studio),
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
const expected = new Map(fixtures);
assert.equal(expected.size, fixtures.length);
verifyAgenda(new Map(studioRecords), studio);

// Only the rehearsal writer changes this pair. Neither verification mode
// writes anything to Firestore or takes its final revision from the backup.
const epoch = Date.UTC(2026, 11, 20);
const version = n => atRevision(expected, root, n, firebase.firestore.Timestamp.fromMillis(epoch + n));
async function recoveryPoint(db) {
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
  const identity = process.env.NS_RECOVERY_IDENTITY;
  assert.ok(identity && path.isAbsolute(identity) && fs.statSync(identity).isFile());
  const work = path.dirname(identity);
  const receipt = path.join(work, 'final-revision.json');
  if (mode === 'export-active') {
    await checkSnapshot(db, expected);
    const active = path.join(work, 'active');
    fs.mkdirSync(active, { mode: 0o700 });
    const final = await copyWhileWriting(async n => {
      const batch = db.batch();
      const next = version(n);
      for (const id of ['bookings/pending', 'sessions/next-group']) {
        batch.update(db.doc(root + id), next.get(root + id));
      }
      await batch.commit();
    }, async () => {
      await promisify(execFile)(process.execPath, [
        require.resolve('firebase-tools/lib/bin/firebase.js'), 'emulators:export', active,
        '--config', 'firebase.test.json', '--project', projectId, '--non-interactive',
      ], { timeout: 60000 });
    });
    assert.ok(fs.statSync(path.join(active, 'firebase-export-metadata.json')).isFile());
    return {revision: final, receipt};
  }
  const final = JSON.parse(fs.readFileSync(receipt, 'utf8'));
  const booking = await db.doc(root + 'bookings/pending').get({ source: 'server' });
  const revision = booking.get('updatedAt')?.toMillis() - epoch;
  checkRevision(revision, final, mode);
  return {revision};
}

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
        await checkSnapshot(db, expected, { requireEmpty: true });
        const batch = db.batch();
        for (const [path, data] of fixtures) batch.set(db.doc(path), data);
        await batch.commit();
      }
      let point;
      if (['export-active', 'verify-active', 'verify-final'].includes(mode)) {
        point = await recoveryPoint(db);
      }
      const restored = await checkSnapshot(db, point ? version(point.revision) : expected);
      const rows = new Map();
      for (const [path, data] of restored) {
        if (path.startsWith(root)) rows.set(path.slice(root.length), data);
      }
      verifyAgenda(rows, studio);
      if (point?.receipt) {
        fs.writeFileSync(point.receipt, JSON.stringify(point.revision), { flag: 'wx', mode: 0o600 });
      }
      if (point) console.log('Checked synthetic revision', point.revision);
    });
    console.log('PASS synthetic Firestore ' + mode + ': ' + fixtures.length + ' records, exact paths, values, agenda links and occupancy match');
  } finally { await env.cleanup(); }
}
main().catch(error => {
  // Avoid printing Firebase payloads or the export process's stdout and stderr.
  const reason = error.code === 'ERR_ASSERTION' && !error.generatedMessage ? error.message : 'operation failed';
  console.error('Synthetic recovery ' + mode + ': ' + reason);
  process.exitCode = 1;
});
