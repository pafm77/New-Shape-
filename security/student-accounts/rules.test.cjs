'use strict';
// Emulator only, fictional data only. Two students of one studio, one document
// each per collection: what each account can and cannot reach.
const fs = require('node:fs');
const path = require('node:path');
const { test, before, after, beforeEach } = require('node:test');
const { requireSyntheticTestTarget } = require('../../scripts/firestore-test-target.cjs');
const target = requireSyntheticTestTarget();
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const fsdk = require('firebase/firestore');

const PT = 'pt_ficticio';
const OTHER_PT = 'outro_pt_ficticio';
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: target.projectId,
    firestore: { host: target.host, port: target.port, rules: fs.readFileSync(path.join(__dirname, 'student-accounts.rules'), 'utf8') },
  });
});
after(() => env?.cleanup());

const as = (uid, email) => env.authenticatedContext(uid, email ? { email } : {}).firestore();
const ref = (db, ...p) => fsdk.doc(db, 'users', PT, ...p);
const col = (db, name) => fsdk.collection(db, 'users', PT, name);
const stamp = () => ({ createdAt: fsdk.serverTimestamp(), updatedAt: fsdk.serverTimestamp() });
const HOUR = 3600_000;

// Valid documents for each collection that belongs to one student.
const OWN = {
  bookings: (c) => ({ userId: PT, sessionId: 'aula', weekKey: '2026-W01', clientId: c, status: 'PENDING', requestedAtMillis: 1 }),
  week_responses: (c) => ({ userId: PT, weekKey: '2026-W01', clientId: c, status: 'UNAVAILABLE' }),
  physical_assessments: (c) => ({ userId: PT, clientId: c, dateMillis: 1, weightKg: 70, ageYears: 30, heightCm: 170, sex: 'F', bodyFatPct: 20, muscleMassKg: 30, visceralFat: 5, bmi: 24, bmrKcal: 1500, notes: '' }),
  workout_load_logs: (c) => ({ userId: PT, clientId: c, planId: `plano_${c}`, planItemId: `item_${c}`, exerciseId: 'e1', exerciseName: 'Agachamento', loadKg: '40', numericKg: 40, loggedAtMillis: 1 }),
  workout_feedback: (c) => ({ userId: PT, clientId: c, clientName: `${c} ficticio`, planId: `plano_${c}`, planTitle: 'Plano', rpe: 7, feeling: 'IDEAL', note: '', timestampMillis: 1 }),
  announcement_reads: (c) => ({ userId: PT, announcementId: 'aviso', clientId: c, clientName: `${c} ficticio`, readAtMillis: 1 }),
};
// Written by the trainer only; the student reads their own.
const READ_ONLY = {
  payments: (c) => ({ userId: PT, clientId: c, monthYear: '2026-01', monthLabel: 'Janeiro', amountEur: 1, paid: false, paidAtMillis: 0, note: '' }),
  fidelizacoes: (c) => ({ userId: PT, clientId: c, durationMonths: 6, startDateMillis: 1, endDateMillis: 2, notes: '' }),
  workout_plans: (c) => ({ userId: PT, clientId: c, title: 'Plano', splitLabel: 'A', createdAtMillis: 1 }),
};
const item = (planId) => ({ userId: PT, planId, exerciseId: 'e1', exerciseName: 'Agachamento', muscleGroup: 'PERNAS', sets: 3, reps: '10', loadKg: '40', restSeconds: 60, notes: '', orderIndex: 0 });
const session = (over = {}) => ({ userId: PT, weekKey: '2026-W01', dayOfWeek: 1, dateLabel: '1 Jan', timeLabel: '10:00', durationMinutes: 60, capacity: 8, note: '', startMillis: Date.now(), bookedCount: 0, ...over });
const clientDoc = (id, over = {}) => ({ userId: PT, name: `${id} ficticio`, phone: id === 'ana' ? '910000001' : '910000002', notes: '', active: true, newClient: false, ...over });
const now = () => fsdk.Timestamp.fromMillis(Date.now() - 1000);

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const put = (p, data) => fsdk.setDoc(ref(db, ...p), { createdAt: now(), updatedAt: now(), ...data });
    for (const c of ['ana', 'bruno']) {
      await put(['clients', c], clientDoc(c));
      await put(['student_access', `uid_${c}`], { clientId: c, active: true, accessVersion: 0 });
      for (const [name, make] of Object.entries({ ...OWN, ...READ_ONLY })) {
        await put([name, name === 'workout_plans' ? `plano_${c}` : `${name}_${c}`], make(c));
      }
      await put(['workout_plan_items', `item_${c}`], item(`plano_${c}`));
      await put(['waitlist_entries', `fila_${c}`], { userId: PT, sessionId: 'aula', weekKey: '2026-W01', clientId: c, createdAtMillis: 1 });
    }
    await put(['sessions', 'aula'], session());
    await put(['sessions', 'privada'], session({ capacity: 1, ptPrivatePersonal: true }));
    await put(['weeks', '2026-W01'], { userId: PT, weekKey: '2026-W01', label: 'Semana', startDateMillis: 1, published: true });
    await put(['exercises', 'e1'], { userId: PT, name: 'Agachamento', muscleGroup: 'PERNAS', equipment: '', instructions: '', custom: true });
    await put(['studio_announcements', 'aviso'], { userId: PT, title: 'Aviso', message: 'Texto', durationDays: 7, createdAtMillis: 1, expiresAtMillis: 2, active: true });
    await put(['settings', 'studio'], { userId: PT, clientsCanEdit: true, cutoffHours: 2, whatsappWebMode: false, siteBaseUrl: 'https://exemplo.invalid', studentPortalCode: 'codigo-ficticio', seeded: true });
    await put(['templates', 'lembrete'], { userId: PT, templateKey: 'lembrete', title: 't', description: '', body: 'b', defaultBody: 'b' });
    await put(['pt_notifications', 'n1'], { userId: PT, clientId: 'bruno', clientName: 'b', type: 'CANCELLED', summary: 's', weekKey: '2026-W01', read: false, timestampMillis: 1 });
    await put(['admin_integrations', 'google_sheets'], { userId: PT, provider: 'GOOGLE_SHEETS' });
    await put(['portal_members', 'uid_antigo'], { userId: PT, memberUid: 'uid_antigo', inviteCode: 'codigo-ficticio' });
  });
});

const id = (name, c) => (name === 'workout_plans' ? `plano_${c}` : `${name}_${c}`);
const mine = (db, name, c) => fsdk.getDocs(fsdk.query(col(db, name), fsdk.where('clientId', '==', c)));

test('a student reads their own records and nobody else\'s', async () => {
  const ana = as('uid_ana');
  await assertSucceeds(fsdk.getDoc(ref(ana, 'clients', 'ana')));
  await assertFails(fsdk.getDoc(ref(ana, 'clients', 'bruno')));
  await assertFails(fsdk.getDocs(col(ana, 'clients')));
  for (const name of Object.keys({ ...OWN, ...READ_ONLY })) {
    await assertSucceeds(mine(ana, name, 'ana'));
    await assertSucceeds(fsdk.getDoc(ref(ana, name, id(name, 'ana'))));
    await assertFails(fsdk.getDoc(ref(ana, name, id(name, 'bruno'))));
    await assertFails(mine(ana, name, 'bruno'));
    await assertFails(fsdk.getDocs(col(ana, name)));
  }
  await assertSucceeds(fsdk.getDoc(ref(ana, 'workout_plan_items', 'item_ana')));
  await assertSucceeds(fsdk.getDocs(fsdk.query(col(ana, 'workout_plan_items'), fsdk.where('planId', 'in', ['plano_ana']))));
  await assertFails(fsdk.getDoc(ref(ana, 'workout_plan_items', 'item_bruno')));
  await assertFails(fsdk.getDocs(fsdk.query(col(ana, 'workout_plan_items'), fsdk.where('planId', 'in', ['plano_bruno']))));
});

test('a student reads what the studio shares, and nothing that is the trainer\'s', async () => {
  const ana = as('uid_ana');
  for (const name of ['weeks', 'sessions', 'exercises', 'studio_announcements', 'waitlist_entries']) {
    await assertSucceeds(fsdk.getDocs(col(ana, name)));
  }
  await assertSucceeds(fsdk.getDoc(ref(ana, 'settings', 'studio')));
  await assertFails(fsdk.getDoc(ref(ana, 'sessions', 'privada')));
  for (const name of ['templates', 'pt_notifications', 'admin_integrations', 'portal_members', 'client_accounts', 'student_access', 'invites', 'phone_index']) {
    await assertFails(fsdk.getDocs(col(ana, name)));
  }
});

test('a student writes their own records only', async () => {
  const ana = as('uid_ana');
  for (const [name, make] of Object.entries(OWN)) {
    await assertSucceeds(fsdk.setDoc(ref(ana, name, `novo_${name}`), { ...make('ana'), ...stamp() }));
    await assertFails(fsdk.setDoc(ref(ana, name, `intruso_${name}`), { ...make('bruno'), ...stamp() }));
  }
  await assertSucceeds(fsdk.updateDoc(ref(ana, 'bookings', 'bookings_ana'), { status: 'CANCELLED', updatedAt: fsdk.serverTimestamp() }));
  await assertFails(fsdk.updateDoc(ref(ana, 'bookings', 'bookings_bruno'), { status: 'CANCELLED', updatedAt: fsdk.serverTimestamp() }));
  await assertFails(fsdk.updateDoc(ref(ana, 'bookings', 'bookings_ana'), { status: 'CONFIRMED', updatedAt: fsdk.serverTimestamp() }));
  await assertFails(fsdk.deleteDoc(ref(ana, 'bookings', 'bookings_bruno')));
  await assertFails(fsdk.deleteDoc(ref(ana, 'physical_assessments', 'physical_assessments_bruno')));
  for (const [name, make] of Object.entries(READ_ONLY)) {
    await assertFails(fsdk.setDoc(ref(ana, name, `novo_${name}`), { ...make('ana'), ...stamp() }));
    await assertFails(fsdk.deleteDoc(ref(ana, name, id(name, 'ana'))));
  }
});

test('loads, agenda places, waiting list and notices work for the own student', async () => {
  const ana = as('uid_ana');
  const touch = { updatedAt: fsdk.serverTimestamp() };
  await assertSucceeds(fsdk.updateDoc(ref(ana, 'workout_plan_items', 'item_ana'), { loadKg: '45', lastLoadKg: '40', ...touch }));
  await assertFails(fsdk.updateDoc(ref(ana, 'workout_plan_items', 'item_bruno'), { loadKg: '45', ...touch }));
  await assertFails(fsdk.updateDoc(ref(ana, 'workout_plan_items', 'item_ana'), { sets: 9, ...touch }));
  await assertSucceeds(fsdk.updateDoc(ref(ana, 'sessions', 'aula'), { bookedCount: 1, ...touch }));
  await assertFails(fsdk.updateDoc(ref(ana, 'sessions', 'aula'), { capacity: 50, ...touch }));
  await assertFails(fsdk.updateDoc(ref(ana, 'sessions', 'privada'), { bookedCount: 1, ...touch }));
  await assertSucceeds(fsdk.setDoc(ref(ana, 'waitlist_entries', 'fila_nova'), { userId: PT, sessionId: 'aula', weekKey: '2026-W01', clientId: 'ana', createdAtMillis: 2, ...stamp() }));
  await assertFails(fsdk.deleteDoc(ref(ana, 'waitlist_entries', 'fila_bruno')));
  await assertSucceeds(fsdk.deleteDoc(ref(ana, 'waitlist_entries', 'fila_ana')));
  await assertSucceeds(fsdk.setDoc(ref(ana, 'pt_notifications', 'n2'), { userId: PT, clientId: 'ana', clientName: 'ana', type: 'CANCELLED', summary: 's', weekKey: '2026-W01', read: false, timestampMillis: 2, ...stamp() }));
  await assertFails(fsdk.setDoc(ref(ana, 'pt_notifications', 'n3'), { userId: PT, clientId: 'bruno', clientName: 'b', type: 'CANCELLED', summary: 's', weekKey: '2026-W01', read: false, timestampMillis: 2, ...stamp() }));
  await assertSucceeds(fsdk.updateDoc(ref(ana, 'clients', 'ana'), { birthDate: '1990-01-01', ...touch }));
  await assertFails(fsdk.updateDoc(ref(ana, 'clients', 'bruno'), { birthDate: '1990-01-01', ...touch }));
  await assertFails(fsdk.updateDoc(ref(ana, 'clients', 'ana'), { phone: '930000001', ...touch }));
  await assertFails(fsdk.updateDoc(ref(ana, 'clients', 'ana'), { monthlyFeeEur: 0, ...touch }));
});

test('without a grant, or with another studio\'s trainer, there is no access', async () => {
  for (const db of [as('uid_estranho'), as(OTHER_PT), env.unauthenticatedContext().firestore()]) {
    await assertFails(fsdk.getDoc(ref(db, 'clients', 'ana')));
    await assertFails(mine(db, 'payments', 'ana'));
    await assertFails(fsdk.getDocs(col(db, 'sessions')));
  }
});

test('revoked, deactivated or reset students lose access at once', async () => {
  const ana = as('uid_ana');
  const change = (p, data) => env.withSecurityRulesDisabled((ctx) => fsdk.updateDoc(ref(ctx.firestore(), ...p), data));
  for (const [p, off, on] of [
    [['student_access', 'uid_ana'], { active: false }, { active: true }],
    [['clients', 'ana'], { active: false }, { active: true }],
    [['clients', 'ana'], { accessVersion: 1 }, { accessVersion: 0 }],
  ]) {
    await change(p, off);
    await assertFails(mine(ana, 'payments', 'ana'));
    await assertFails(fsdk.getDocs(col(ana, 'sessions')));
    await change(p, on);
    await assertSucceeds(mine(ana, 'payments', 'ana'));
  }
});

test('a record from before the active field still counts as active', async () => {
  await env.withSecurityRulesDisabled((ctx) => fsdk.updateDoc(ref(ctx.firestore(), 'clients', 'ana'), { active: fsdk.deleteField() }));
  await assertSucceeds(mine(as('uid_ana'), 'payments', 'ana'));
});

const reopen = () => env.withSecurityRulesDisabled((ctx) => fsdk.setDoc(ref(ctx.firestore(), 'studio_flags', 'auth'), { legacyAccess: true }));

test('the old shared access keeps working until the trainer closes it', async () => {
  const old = as('uid_antigo');
  await assertSucceeds(fsdk.getDoc(ref(old, 'clients', 'bruno')));
  await assertSucceeds(mine(old, 'payments', 'bruno'));
  await assertSucceeds(fsdk.getDocs(col(old, 'sessions')));
  await assertFails(fsdk.setDoc(ref(old, 'studio_flags', 'auth'), { legacyAccess: false }));
  await assertSucceeds(fsdk.setDoc(ref(as(PT), 'studio_flags', 'auth'), { legacyAccess: false }));
  await assertFails(fsdk.getDoc(ref(old, 'clients', 'bruno')));
  await assertFails(mine(old, 'payments', 'bruno'));
  await assertFails(fsdk.getDocs(col(old, 'sessions')));
  await assertSucceeds(mine(as('uid_ana'), 'payments', 'ana'));
  // One way from the app: a rollback or a stolen session cannot expose the data again.
  await assertFails(fsdk.setDoc(ref(as(PT), 'studio_flags', 'auth'), { legacyAccess: true }));
  await assertFails(fsdk.setDoc(ref(as(PT), 'studio_flags', 'auth'), {}));
  await assertFails(fsdk.updateDoc(ref(as(PT), 'studio_flags', 'auth'), { legacyAccess: fsdk.deleteField() }));
  await assertFails(fsdk.deleteDoc(ref(as(PT), 'studio_flags', 'auth')));
  // The owner of the project can still reopen it in the console, which skips the rules.
  await reopen();
  await assertSucceeds(mine(old, 'payments', 'bruno'));
});

test('an old device can learn that the shared access closed, and nothing else', async () => {
  await fsdk.setDoc(ref(as(PT), 'studio_flags', 'auth'), { legacyAccess: false });
  const old = as('uid_antigo');
  await assertSucceeds(fsdk.getDoc(ref(old, 'studio_flags', 'auth')));
  await assertFails(fsdk.getDoc(ref(old, 'studio_flags', 'registration')));
  await assertFails(fsdk.getDocs(col(old, 'studio_flags')));
  await assertFails(fsdk.getDoc(ref(as('uid_stranger'), 'studio_flags', 'auth')));
});

test('the app can look up its own notice confirmation before creating it', async () => {
  // markAnnouncementRead reads `<notice>_<client>` first, to keep createdAt.
  await fsdk.setDoc(ref(as(PT), 'studio_flags', 'auth'), { legacyAccess: false });
  const ana = as('uid_ana');
  await assertSucceeds(fsdk.getDoc(ref(ana, 'announcement_reads', 'novo_aviso_ana')));
  await assertFails(fsdk.getDoc(ref(ana, 'announcement_reads', 'novo_aviso_bruno')));
  await assertFails(fsdk.getDoc(ref(as('uid_stranger'), 'announcement_reads', 'novo_aviso_ana')));
  await assertFails(fsdk.getDoc(ref(as('uid_antigo'), 'announcement_reads', 'novo_aviso_ana')));
});

test('booking a week removes a "not this week" answer that usually does not exist', async () => {
  // submitStudentBookings always deletes `<week>_<client>` in the same batch as the new booking.
  await fsdk.setDoc(ref(as(PT), 'studio_flags', 'auth'), { legacyAccess: false });
  const book = (db, client) => {
    const batch = fsdk.writeBatch(db);
    batch.delete(ref(db, 'week_responses', `2026-W02_${client}`));
    batch.set(ref(db, 'bookings', `nova_${client}`), { userId: PT, sessionId: 'aula', weekKey: '2026-W02', clientId: client, status: 'PENDING', requestedAtMillis: 1, createdAt: fsdk.serverTimestamp(), updatedAt: fsdk.serverTimestamp() });
    return batch.commit();
  };
  await assertSucceeds(book(as('uid_ana'), 'ana'));
  await assertFails(book(as('uid_ana'), 'bruno'));
  await assertFails(fsdk.deleteDoc(ref(as('uid_ana'), 'week_responses', '2026-W03_bruno')));
  await assertFails(fsdk.deleteDoc(ref(as('uid_stranger'), 'week_responses', '2026-W03_ana')));
});

test('plans are asked for in groups small enough for the rules', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    for (let n = 0; n < 40; n += 1) await fsdk.setDoc(ref(ctx.firestore(), 'workout_plans', `p${n}`), READ_ONLY.workout_plans('ana'));
  });
  const ana = as('uid_ana');
  const items = (count) => fsdk.getDocs(fsdk.query(col(ana, 'workout_plan_items'),
    fsdk.where('planId', 'in', Array.from({ length: count }, (_, n) => `p${n}`))));
  await assertSucceeds(items(8)); // the size the web app uses for students
  await assertFails(items(30));
});
