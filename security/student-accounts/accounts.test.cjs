'use strict';
// Emulator only, fictional data only. Run with security/student-accounts/README.md.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { requireSyntheticTestTarget } = require('../../scripts/firestore-test-target.cjs');
const target = requireSyntheticTestTarget();
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { initializeApp, deleteApp } = require('firebase/app');
const auth = require('firebase/auth');
const fsdk = require('firebase/firestore');
const lib = require('./accounts.cjs');

const STUDIO = 'pt_ficticio';
const AUTH = 'http://127.0.0.1:9099';
const PASSWORD = 'palavra-passe-ficticia';
const compat = () => require('firebase/compat/app').default.firestore.FieldValue;
const rules = (file) => fs.readFileSync(path.resolve(__dirname, file), 'utf8');
let env, apps = [], baseline;

async function device(name) {
  const app = initializeApp({ projectId: target.projectId, apiKey: 'demo-key' }, `${name}-${apps.length}`);
  apps.push(app);
  const a = auth.getAuth(app);
  auth.connectAuthEmulator(a, AUTH, { disableWarnings: true });
  const db = fsdk.getFirestore(app);
  fsdk.connectFirestoreEmulator(db, target.host, target.port);
  return { app, a, db };
}
async function student(email, { create = true } = {}) {
  const d = await device(email);
  const fn = create ? auth.createUserWithEmailAndPassword : auth.signInWithEmailAndPassword;
  const { user } = await fn(d.a, email, PASSWORD);
  return { ...d, uid: user.uid };
}
const ref = (db, ...p) => fsdk.doc(db, 'users', STUDIO, ...p);
const list = (db, name, field, value) => fsdk.getDocs(field
  ? fsdk.query(fsdk.collection(db, 'users', STUDIO, name), fsdk.where(field, '==', value))
  : fsdk.collection(db, 'users', STUDIO, name));

const PRIVATE = ['payments', 'physical_assessments', 'workout_plans', 'workout_load_logs',
  'workout_feedback', 'bookings', 'week_responses', 'fidelizacoes'];
const LEGACY = ['clients', ...PRIVATE, 'workout_plan_items', 'exercises', 'settings'];

async function snapshot() {
  const out = {};
  await env.withSecurityRulesDisabled(async (ctx) => {
    for (const name of LEGACY) {
      const snap = await ctx.firestore().collection('users').doc(STUDIO).collection(name).get();
      for (const d of snap.docs) out[`${name}/${d.id}`] = JSON.stringify(d.data(), Object.keys(d.data()).sort());
    }
  });
  return out;
}

async function seed() {
  await env.clearFirestore();
  await fetch(`${AUTH}/emulator/v1/projects/${target.projectId}/accounts`, { method: 'DELETE' });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const studio = ctx.firestore().collection('users').doc(STUDIO);
    const put = (name, id, data) => studio.collection(name).doc(id).set({ userId: STUDIO, ...data });
    // Old records keep their old shapes: phone with prefix, PIN hash, unknown fields.
    for (const [id, name, phone] of [['ana', 'Ana Ficticia', '910000001'], ['bruno', 'Bruno Ficticio', '+351 910000002'],
      ['carla', 'Carla Ficticia', '910000003'], ['duarte', 'Duarte Ficticio', '910000004']]) {
      await put('clients', id, { name, phone, notes: '', active: true, newClient: false,
        loginPinHash: 'pbkdf2_sha256$50000$ficticio$ficticio', campoAntigo: 'preservar' });
      for (const col of PRIVATE) await put(col, `${col}_${id}`, { clientId: id, planId: `workout_plans_${id}` });
      await put('workout_plans', `workout_plans_${id}`, { clientId: id, title: 'Treino A', splitLabel: 'Peito' });
      await put('workout_plan_items', `item_${id}`, { planId: `workout_plans_${id}`, exerciseName: 'Supino' });
    }
    await put('exercises', 'ex1', { name: 'Supino ficticio' });
    await put('settings', 'studio', { studentPortalCode: 'codigoficticio123', cutoffHours: 0 });
  });
  baseline = await snapshot();
}

before(async () => {
  env = await initializeTestEnvironment({
    projectId: target.projectId,
    firestore: { host: target.host, port: target.port, rules: rules('student-accounts.rules') },
  });
  await seed();
});
after(async () => {
  await Promise.all(apps.map((a) => deleteApp(a)));
  await env?.cleanup();
});

// The trainer signs in like any other account; its uid is the studio id.
let ownerDb;
async function asOwner() {
  if (!ownerDb) {
    const d = await device('pt');
    await auth.signInWithCustomToken(d.a, JSON.stringify({ uid: STUDIO }));
    ownerDb = d.db;
  }
  return ownerDb;
}

let ana, bruno;
test('an existing student activates an account with a personal invite', async () => {
  const secret = await lib.issueActivationInvite(await asOwner(), STUDIO, 'ana');
  ana = await student('ana@example.invalid');
  assert.equal(await lib.activateAccount(ana.db, STUDIO, ana.uid, secret, '910 000 001'), 'ana');
  assert.equal((await fsdk.getDoc(ref(ana.db, 'clients', 'ana'))).data().campoAntigo, 'preservar');
  for (const col of PRIVATE) assert.ok((await list(ana.db, col, 'clientId', 'ana')).size >= 1, col);
  assert.equal((await list(ana.db, 'workout_plan_items', 'planId', 'workout_plans_ana')).size, 1);
  assert.equal((await list(ana.db, 'exercises')).size, 1);
});

test('a student cannot reach another student', async () => {
  bruno = await student('bruno@example.invalid');
  await lib.activateAccount(bruno.db, STUDIO, bruno.uid,
    await lib.issueActivationInvite(await asOwner(), STUDIO, 'bruno'), '910000002');
  await assertFails(fsdk.getDoc(ref(ana.db, 'clients', 'bruno')));
  for (const col of PRIVATE) {
    await assertFails(list(ana.db, col, 'clientId', 'bruno'));
    await assertFails(list(ana.db, col));
    await assertFails(fsdk.getDoc(ref(ana.db, col, `${col}_bruno`)));
  }
  await assertFails(list(ana.db, 'workout_plan_items', 'planId', 'workout_plans_bruno'));
  for (const col of ['clients', 'invites', 'invite_checks', 'phone_index', 'client_accounts', 'student_access']) {
    await assertFails(list(ana.db, col));
  }
  await assertFails(fsdk.setDoc(ref(ana.db, 'clients', 'ana'), { userId: STUDIO, name: 'x' }));
  await assertFails(fsdk.deleteDoc(ref(ana.db, 'workout_plans', 'workout_plans_ana')));
});

test('a signed-in account without a binding sees nothing, even knowing the studio', async () => {
  const stranger = await student('estranho@example.invalid');
  await assertFails(fsdk.getDoc(ref(stranger.db, 'clients', 'carla')));
  await assertFails(fsdk.getDoc(ref(stranger.db, 'settings', 'studio')));
  await assertFails(fsdk.setDoc(ref(stranger.db, 'student_access', stranger.uid),
    { clientId: 'carla', active: true, accessVersion: 0, inviteId: 'nenhum' }));
});

test('an invite works once, expires, and cannot be split or redirected', async () => {
  const db = await asOwner();
  const secret = await lib.issueActivationInvite(db, STUDIO, 'carla');
  const intruder = await student('intruso@example.invalid');
  const write = (fn) => { const b = fsdk.writeBatch(intruder.db); fn(b); return b.commit(); };
  const stamp = fsdk.serverTimestamp;
  await assertFails(write((b) => b.update(ref(intruder.db, 'invites', secret), { usedBy: intruder.uid, usedAt: stamp() })));
  for (const clientId of ['carla', 'duarte']) {
    await assertFails(write((b) => b.set(ref(intruder.db, 'student_access', intruder.uid),
      { clientId, active: true, accessVersion: 0, inviteId: secret, createdAt: stamp() })));
  }
  await assertFails(write((b) => { // full batch, but pointing at another student
    b.update(ref(intruder.db, 'invites', secret), { usedBy: intruder.uid, usedAt: stamp() });
    b.set(ref(intruder.db, 'student_access', intruder.uid),
      { clientId: 'duarte', active: true, accessVersion: 0, inviteId: secret, createdAt: stamp() });
    b.set(ref(intruder.db, 'client_accounts', 'duarte'), { uid: intruder.uid, inviteId: secret, createdAt: stamp() });
  }));
  const expired = await lib.issueActivationInvite(db, STUDIO, 'duarte', -1);
  await assertFails(lib.activateAccount(intruder.db, STUDIO, intruder.uid, expired, '910000004'));

  const carla = await student('carla@example.invalid');
  // Holding the link is not enough: the phone on the record is also needed.
  await assertFails(lib.activateAccount(carla.db, STUDIO, carla.uid, secret, '910000009'));
  await assertFails(fsdk.getDoc(ref(carla.db, 'invite_checks', secret)));
  await lib.activateAccount(carla.db, STUDIO, carla.uid, secret, '910000003');
  await assertFails(lib.activateAccount(intruder.db, STUDIO, intruder.uid, secret, '910000003'));
});

test('no duplicates: one account per student, one student per account, one account per e-mail', async () => {
  const db = await asOwner();
  const second = await student('ana2@example.invalid');
  await assertFails(lib.activateAccount(second.db, STUDIO, second.uid,
    await lib.issueActivationInvite(db, STUDIO, 'ana'), '910000001'));
  await assertFails(lib.activateAccount(ana.db, STUDIO, ana.uid,
    await lib.issueActivationInvite(db, STUDIO, 'duarte'), '910000004'));
  await assert.rejects(student('ana@example.invalid'), /auth\/email-already-in-use/);
});

test('registration creates one record and one account, and refuses a known phone', async () => {
  const db = await asOwner();
  const eva = await student('eva@example.invalid');
  const closed = await lib.issueRegistrationInvite(db, STUDIO);
  await assertFails(lib.registerStudent(eva.db, STUDIO, eva.uid, closed, { name: 'Eva Ficticia', phone: '910000009' }));

  const report = await lib.backfillPhoneIndex(db, STUDIO);
  assert.deepEqual(report, { indexed: 4, shared: [], unreadable: [] });

  const secret = await lib.issueRegistrationInvite(db, STUDIO);
  await assertFails(lib.registerStudent(eva.db, STUDIO, eva.uid, secret, { name: 'Eva Ficticia', phone: '910000002' }));
  const id = await lib.registerStudent(eva.db, STUDIO, eva.uid, secret, { name: 'Eva Ficticia', phone: '+351 910 000 009' });
  assert.equal((await fsdk.getDoc(ref(eva.db, 'clients', id))).data().phone, '910000009');
  const other = await student('outra@example.invalid');
  await assertFails(lib.registerStudent(other.db, STUDIO, other.uid, secret, { name: 'Outra Pessoa', phone: '910000008' }));
});

test('a registration invite cannot set fees or take over an existing record', async () => {
  const db = await asOwner();
  const secret = await lib.issueRegistrationInvite(db, STUDIO);
  const x = await student('x@example.invalid');
  const stamp = fsdk.serverTimestamp;
  const attempt = (clientId, extra) => {
    const b = fsdk.writeBatch(x.db);
    b.set(ref(x.db, 'clients', clientId), { userId: STUDIO, name: 'Xis Ficticio', phone: '910000007', notes: '',
      active: true, newClient: true, createdAt: stamp(), updatedAt: stamp(), ...extra });
    b.set(ref(x.db, 'phone_index', '910000007'), { clientId, createdAt: stamp() });
    b.update(ref(x.db, 'invites', secret), { usedBy: x.uid, usedAt: stamp() });
    b.set(ref(x.db, 'student_access', x.uid), { clientId, active: true, accessVersion: 0, inviteId: secret, createdAt: stamp() });
    b.set(ref(x.db, 'client_accounts', clientId), { uid: x.uid, inviteId: secret, createdAt: stamp() });
    return b.commit();
  };
  await assertFails(attempt('novo_x', { monthlyFeeEur: 0 }));
  await assertFails(attempt('duarte', {}));
});

test('recovery: password reset e-mail, then a new device without the trainer', async () => {
  const d = await device('recuperar');
  await auth.sendPasswordResetEmail(d.a, 'ana@example.invalid');
  const { oobCodes } = await (await fetch(`${AUTH}/emulator/v1/projects/${target.projectId}/oobCodes`)).json();
  const code = oobCodes.find((c) => c.requestType === 'PASSWORD_RESET' && c.email === 'ana@example.invalid');
  await auth.confirmPasswordReset(d.a, code.oobCode, 'outra-palavra-passe');
  await auth.signInWithEmailAndPassword(d.a, 'ana@example.invalid', 'outra-palavra-passe');
  assert.equal((await fsdk.getDoc(ref(d.db, 'clients', 'ana'))).data().name, 'Ana Ficticia');
});

test('revoking and reissuing moves access to the new account', async () => {
  const db = await asOwner();
  assert.equal(await lib.revokeAccess(db, STUDIO, 'bruno'), true);
  await assertFails(fsdk.getDocFromServer(ref(bruno.db, 'clients', 'bruno')));
  const again = await student('bruno-novo@example.invalid');
  await lib.activateAccount(again.db, STUDIO, again.uid, await lib.issueActivationInvite(db, STUDIO, 'bruno'), '910000002');
  await assertSucceeds(fsdk.getDocFromServer(ref(again.db, 'clients', 'bruno')));
  await assertFails(fsdk.getDocFromServer(ref(bruno.db, 'clients', 'bruno')));
});

test('a replaced or revoked invite stops working', async () => {
  const db = await asOwner();
  const wrongPerson = await lib.issueActivationInvite(db, STUDIO, 'duarte');
  const rightPerson = await lib.issueActivationInvite(db, STUDIO, 'duarte');
  const other = await student('engano@example.invalid');
  await assert.rejects(lib.activateAccount(other.db, STUDIO, other.uid, wrongPerson, '910000004'));
  const duarte = await student('duarte@example.invalid');
  await lib.activateAccount(duarte.db, STUDIO, duarte.uid, rightPerson, '910000004');
  const pending = await lib.issueActivationInvite(db, STUDIO, 'duarte');
  await lib.revokeAccess(db, STUDIO, 'duarte');
  await assert.rejects(lib.activateAccount(other.db, STUDIO, other.uid, pending, '910000004'));
});

test('a deactivated or re-versioned record closes access', async () => {
  await env.withSecurityRulesDisabled((ctx) =>
    ctx.firestore().doc(`users/${STUDIO}/clients/ana`).update({ accessVersion: 1 }));
  await assertFails(fsdk.getDocFromServer(ref(ana.db, 'clients', 'ana')));
  await env.withSecurityRulesDisabled((ctx) =>
    ctx.firestore().doc(`users/${STUDIO}/clients/ana`).update({ accessVersion: compat().delete() }));
  await assertSucceeds(fsdk.getDocFromServer(ref(ana.db, 'clients', 'ana')));
});

test('assisted recovery needs a verified identity and keeps the record', async () => {
  await assert.rejects(lib.resetAccess(await asOwner(), STUDIO, 'ana'), /identity-not-verified/);
  await assert.rejects(lib.resetAccess(await asOwner(), STUDIO, 'ana', 'mensagem'), /identity-not-verified/);
  const before = await snapshot();
  const secret = await lib.resetAccess(await asOwner(), STUDIO, 'ana', 'presencial');
  const invite = (await fsdk.getDoc(ref(await asOwner(), 'invites', secret))).data();
  assert.deepEqual([invite.type, invite.clientId, invite.recovery], ['claim', 'ana', 'presencial']);
  const again = await student('ana-reposta@example.invalid');
  await lib.activateAccount(again.db, STUDIO, again.uid, secret, '910000001');
  await assertSucceeds(list(again.db, 'payments', 'clientId', 'ana'));
  assert.deepEqual(await snapshot(), before);
});

test('the trainer sees who is still missing and closes the old link', async () => {
  const owner = await asOwner();
  const open = await lib.transitionStatus(owner, STUDIO);
  assert.equal(open.sharedAccessOpen, true);
  assert.equal(open.activated + open.pending.length, open.active);
  assert.ok(open.activated >= 2 && open.pending.includes('Duarte Ficticio'), JSON.stringify(open));
  await lib.closeSharedAccess(owner, STUDIO);
  assert.equal((await lib.transitionStatus(owner, STUDIO)).sharedAccessOpen, false);
});

test('every record that existed before is byte-identical afterwards', async () => {
  const now = await snapshot();
  for (const [key, value] of Object.entries(baseline)) assert.equal(now[key], value, key);
});

test('rollback: the current production rules and student link still work', async () => {
  const previous = await initializeTestEnvironment({
    projectId: target.projectId,
    firestore: { host: target.host, port: target.port, rules: rules('../../firestore.rules') },
  });
  const portal = previous.authenticatedContext('dispositivo_antigo').firestore();
  const stamp = compat().serverTimestamp();
  await assertSucceeds(portal.doc(`users/${STUDIO}/portal_members/dispositivo_antigo`).set({
    userId: STUDIO, memberUid: 'dispositivo_antigo', inviteCode: 'codigoficticio123', createdAt: stamp, updatedAt: stamp,
  }));
  await assertSucceeds(portal.doc(`users/${STUDIO}/clients/ana`).get());
  await previous.cleanup();
});

test('links: the access link holds no secret; the invite secret stays in the fragment', async () => {
  assert.equal(await lib.accessLink('https://exemplo.invalid/', STUDIO), 'https://exemplo.invalid/aluno/entrar?pt=pt_ficticio');
  const url = new URL(await lib.inviteLink('https://exemplo.invalid', STUDIO, 'segredo'));
  assert.equal(url.hash, '#c=segredo');
  assert.ok(!url.search.includes('segredo'));
});

// Last: these reseed and switch rules.
const stored = async (name) => {
  const out = {};
  await env.withSecurityRulesDisabled(async (ctx) => {
    for (const d of (await ctx.firestore().collection('users').doc(STUDIO).collection(name).get()).docs) out[d.id] = d.data();
  });
  return out;
};

test('deleting a student leaves nothing of the individual login, and a shared phone stays indexed', async () => {
  env = await initializeTestEnvironment({
    projectId: target.projectId,
    firestore: { host: target.host, port: target.port, rules: rules('student-accounts.rules') },
  });
  await seed();
  const owner = await asOwner();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().doc(`users/${STUDIO}/clients/irmao`).set({ userId: STUDIO, name: 'Irmao Ficticio', phone: '+351 910 000 001', active: true, notes: '', newClient: false });
  });
  await lib.backfillPhoneIndex(owner, STUDIO);
  const gone = await student('apagada@example.invalid');
  await lib.activateAccount(gone.db, STUDIO, gone.uid, await lib.issueActivationInvite(owner, STUDIO, 'ana'), '910000001');
  await lib.issueActivationInvite(owner, STUDIO, 'ana'); // one more, still open
  const kept = await student('fica@example.invalid');
  await lib.activateAccount(kept.db, STUDIO, kept.uid, await lib.issueActivationInvite(owner, STUDIO, 'bruno'), '910000002');
  const records = await snapshot();

  await lib.eraseAccess(owner, STUDIO, 'ana');

  const of = async (name) => Object.values(await stored(name)).filter((d) => d.clientId === 'ana');
  for (const name of ['student_access', 'invites']) assert.deepEqual(await of(name), [], name);
  assert.equal((await stored('client_accounts')).ana, undefined);
  const invites = await stored('invites');
  assert.deepEqual(Object.keys(await stored('invite_checks')).filter((id) => !(id in invites)), [], 'no phone left behind');
  assert.equal((await stored('phone_index'))['910000001'].clientId, 'irmao', 'the relative keeps the number');
  await assertFails(list(gone.db, 'payments', 'clientId', 'ana'));
  await assertSucceeds(list(kept.db, 'payments', 'clientId', 'bruno'));
  assert.deepEqual(await snapshot(), records, 'records are deleted by the app, not here');

  // Nobody else has the number: the entry goes, so the person can register again.
  await env.withSecurityRulesDisabled(async (ctx) => { await ctx.firestore().doc(`users/${STUDIO}/clients/ana`).delete(); });
  await lib.eraseAccess(owner, STUDIO, 'irmao');
  assert.equal((await stored('phone_index'))['910000001'], undefined);
});

test('with the production rules, deleting a student is not disturbed', async () => {
  const previous = await initializeTestEnvironment({
    projectId: target.projectId,
    firestore: { host: target.host, port: target.port, rules: rules('../../firestore.rules') },
  });
  await lib.eraseAccess(await asOwner(), STUDIO, 'bruno');
  await previous.cleanup();
});
