// What the rules cost: for each request the student area makes, which documents
// do the rules have to read? Firestore bills each one once per request.
// Observed in the emulator (rule coverage report), with fictional data.
// Run: firebase emulators:exec --only firestore "node --test security/student-accounts/rule-reads.test.cjs"
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const fsdk = require('firebase/firestore');

const PT = 'pt_ficticio';
const PROJECT = 'demo-new-shape';
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085').split(':');
const RULES = {
  today: fs.readFileSync(path.join(__dirname, '../../firestore.rules'), 'utf8'),
  next: fs.readFileSync(path.join(__dirname, 'student-accounts.rules'), 'utf8'),
};
const plans = Array.from({ length: 8 }, (_, n) => `plano_${n}`);

// [name, request]. The queries are the ones the web app sends for a student.
const REQUESTS = [
  ['settings', (db) => fsdk.getDoc(at(db, 'settings', 'studio'))],
  ['own record', (db) => fsdk.getDoc(at(db, 'clients', 'ana'))],
  ['weeks', (db) => fsdk.getDocs(fsdk.query(col(db, 'weeks'), fsdk.where('startDateMillis', '>=', 1)))],
  ['sessions', (db) => fsdk.getDocs(fsdk.query(col(db, 'sessions'), fsdk.where('startMillis', '>=', 1)))],
  ['own bookings', (db) => mine(db, 'bookings')],
  ['own week answers', (db) => mine(db, 'week_responses')],
  ['waiting list', (db) => fsdk.getDocs(fsdk.query(col(db, 'waitlist_entries'), fsdk.where('createdAtMillis', '>=', 1)))],
  ['notices', (db) => fsdk.getDocs(fsdk.query(col(db, 'studio_announcements'), fsdk.where('expiresAtMillis', '>=', 1)))],
  ['own notice confirmations', (db) => mine(db, 'announcement_reads')],
  ['own payments', (db) => mine(db, 'payments')],
  ['own plans', (db) => mine(db, 'workout_plans')],
  ['own loyalty points', (db) => mine(db, 'fidelizacoes')],
  ['own assessments', (db) => mine(db, 'physical_assessments')],
  ['own feedback', (db) => mine(db, 'workout_feedback')],
  ['own load logs', (db) => mine(db, 'workout_load_logs')],
  ['items of 8 plans', (db) => fsdk.getDocs(fsdk.query(col(db, 'workout_plan_items'), fsdk.where('planId', 'in', plans)))],
];

const at = (db, ...p) => fsdk.doc(db, 'users', PT, ...p);
const col = (db, name) => fsdk.collection(db, 'users', PT, name);
const mine = (db, name) => fsdk.getDocs(fsdk.query(col(db, name), fsdk.where('clientId', '==', 'ana')));

/** How many times each rule lookup has been made so far, by call site and document. */
async function lookups() {
  const report = await (await fetch(`http://${host}:${port}/emulator/v1/projects/${PROJECT}:ruleCoverage`)).json();
  const source = report.rules.files[0].content;
  const counts = new Map();
  const walk = (node) => {
    const { currentOffset, endOffset } = node.sourcePosition ?? {};
    const text = source.slice(currentOffset, endOffset);
    const answered = (node.values ?? []).filter((v) => !v.value.undefined).reduce((sum, v) => sum + v.count, 0);
    if (/^(get|exists|getAfter)\(/.test(text) && answered) {
      for (const child of node.children ?? []) {
        for (const { value, count } of child.values ?? []) {
          if (!value.pathValue) continue;
          const doc = value.pathValue.segments.slice(5).map((s) => s.simple ?? s.capture ?? '?').join('/');
          counts.set(`${currentOffset} ${doc}`, Math.min(count, answered));
        }
      }
    }
    (node.children ?? []).forEach(walk);
  };
  report.report.forEach(walk);
  return counts;
}

async function cost(env, db, request) {
  const before = await lookups();
  await request(db);
  const after = await lookups();
  const documents = new Set();
  for (const [key, count] of after) {
    if (count > (before.get(key) ?? 0)) documents.add(key.slice(key.indexOf(' ') + 1));
  }
  return [...documents].sort();
}

async function measure(rules, who) {
  const env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { host, port: Number(port), rules: RULES[rules] } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const put = (p, data) => fsdk.setDoc(at(db, ...p), data);
    await put(['clients', 'ana'], { userId: PT, active: true });
    await put(['student_access', 'uid_ana'], { clientId: 'ana', active: true, accessVersion: 0 });
    await put(['portal_members', 'uid_antigo'], { userId: PT, memberUid: 'uid_antigo' });
    await put(['portal_members', 'uid_google'], { userId: PT, memberUid: 'uid_google' });
    await put(['settings', 'studio'], { userId: PT });
    for (const id of plans) await put(['workout_plans', id], { userId: PT, clientId: 'ana' });
  });
  const [uid, email] = {
    account: ['uid_ana', 'ana@exemplo.invalid'],
    oldLink: ['uid_antigo', 'aluno_x@portal.newshape.local'],
    oldLinkOtherSignIn: ['uid_google', 'alguem@exemplo.invalid'],
    trainer: [PT, 'pt@exemplo.invalid'],
  }[who];
  const db = env.authenticatedContext(uid, { email }).firestore();
  const result = {};
  for (const [name, request] of REQUESTS) {
    // Only the super administrator reads payments, today as after the change.
    if (who === 'trainer' && name === 'own payments') {
      await assert.rejects(request(db), { code: 'permission-denied' });
      continue;
    }
    result[name] = await cost(env, db, request);
  }
  await env.cleanup();
  return result;
}

const results = {};
before(async () => {
  results.today = await measure('today', 'oldLink');
  results.account = await measure('next', 'account');
  results.oldLink = await measure('next', 'oldLink');
  results.other = await measure('next', 'oldLinkOtherSignIn');
  results.trainer = await measure('next', 'trainer');
});
after(() => {
  console.log('documents read by the rules per request (today / old link / account):');
  for (const [name] of REQUESTS) {
    console.log(`  ${name}: ${results.today?.[name].length} / ${results.oldLink?.[name].length} / ${results.account?.[name].length}`);
  }
});

const short = (docs) => docs.map((d) => d.split('/')[0]).sort(); // collection

test('an account pays for its grant and its record, nothing else', () => {
  for (const [name] of REQUESTS) {
    const expected = name === 'items of 8 plans'
      ? ['clients', 'student_access', ...plans.map(() => 'workout_plans')]
      : ['clients', 'student_access'];
    assert.deepEqual(short(results.account[name]), expected, name);
  }
});

test('the old link costs one lookup more than today, the closing flag', () => {
  for (const [name] of REQUESTS) {
    assert.deepEqual(short(results.today[name]), ['portal_members'], `today: ${name}`);
    assert.deepEqual(short(results.oldLink[name]), ['portal_members', 'studio_flags'], name);
  }
});

test('an old link used with another sign-in still works', () => {
  for (const [name] of REQUESTS) assert.ok(results.other[name].length >= 2, name);
});

test('the trainer pays nothing extra: the owner check comes before any lookup', () => {
  for (const [name, docs] of Object.entries(results.trainer)) assert.deepEqual(docs, [], name);
});
