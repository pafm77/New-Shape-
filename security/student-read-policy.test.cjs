'use strict';
const { requireSyntheticTestTarget } = require('../scripts/firestore-test-target.cjs');
const { projectId, host, port } = requireSyntheticTestTarget();
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const studio = 'synthetic-pt-a';
const otherStudio = 'synthetic-pt-b';
const memberA = 'synthetic-member-a';
const memberB = 'synthetic-member-b';
const collections = ['payments', 'physical_assessments', 'workout_plans', 'workout_load_logs', 'workout_feedback'];
let env;
const dbFor = (uid, claims = {}) => env.authenticatedContext(uid, claims).firestore();
const records = (db, kind, studioId = studio) => db.collection(`users/${studioId}/${kind}`);
const grant = (db, uid) => records(db, 'student_access').doc(uid);

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { host, port, rules: fs.readFileSync(path.join(__dirname, 'student-read-policy.rules'), 'utf8') }
  });
});
after(async () => { if (env) await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await Promise.all([
      grant(db, memberA).set({ clientId: 'client-a', active: true }),
      grant(db, memberB).set({ clientId: 'client-b', active: true }),
      ...collections.flatMap(kind => [
        records(db, kind).doc('a').set({ clientId: 'client-a', synthetic: true }),
        records(db, kind).doc('b').set({ clientId: 'client-b', synthetic: true }),
        records(db, kind, otherStudio).doc('a').set({ clientId: 'client-a', synthetic: true })
      ])
    ]);
  });
});
test('both students can read their own records and scoped lists', async () => {
  for (const [member, client, id] of [[memberA,'client-a','a'], [memberB,'client-b','b']]) {
    const db = dbFor(member);
    for (const kind of collections) {
      const col = records(db, kind);
      await assertSucceeds(col.doc(id).get());
      const snapshot = await assertSucceeds(col.where('clientId','==',client).get());
      assert.equal(snapshot.size, 1);
      assert.equal(snapshot.docs[0].id, id);
    }
  }
});
test('private records require the exact verified assignment', async () => {
  for (const [member, other] of [[memberA,'b'], [memberB,'a']]) {
    for (const kind of collections) {
      const db = dbFor(member);
      await assertFails(records(db, kind).doc(other).get());
      await assertFails(records(db, kind).get());
      await assertFails(records(db, kind, otherStudio).doc('a').get());
    }
  }
});
test('unauthenticated and unassigned accounts are denied', async () => {
  for (const db of [env.unauthenticatedContext().firestore(), dbFor('synthetic-unassigned')]) {
    for (const kind of collections) await assertFails(records(db, kind).doc('a').get());
  }
});
test('trusted revocation removes access', async () => {
  await env.withSecurityRulesDisabled(async context => {
    await grant(context.firestore(), memberA).update({ active: false });
  });
  for (const kind of collections) await assertFails(records(dbFor(memberA),kind).doc('a').get());
});
test('client SDK cannot provision or reassign a grant', async () => {
  for (const uid of [memberA, studio]) {
    await assertFails(grant(dbFor(uid),memberA).update({clientId:'client-b'}));
    await assertFails(grant(dbFor(uid),'synthetic-unassigned').set({clientId:'client-a',active:true}));
    await assertFails(grant(dbFor(uid),memberA).delete());
  }
});
test('owner can list own records but prototype grants no writes', async () => {
  const db = dbFor(studio, { billingAdmin: true });
  for (const kind of collections) {
    const col = records(db,kind);
    const snapshot = await assertSucceeds(col.get());
    assert.equal(snapshot.size, 2);
    await assertFails(col.doc('c').set({clientId:'client-a'}));
    await assertFails(col.doc('a').update({synthetic:false}));
    await assertFails(col.doc('a').delete());
    await assertFails(records(db,kind,otherStudio).doc('a').get());
  }
});

test('trainer without billing privilege cannot read payments', async () => {
  const ordinary = dbFor(studio);
  await assertFails(records(ordinary, 'payments').doc('a').get());
  await assertFails(records(ordinary, 'payments').get());
  await assertSucceeds(records(ordinary, 'physical_assessments').doc('a').get());
  await assertSucceeds(records(ordinary, 'workout_plans').get());
  // A billing privilege never grants access to another studio.
  await assertFails(records(dbFor(otherStudio, { billingAdmin: true }), 'payments').get());
});

test('student reads do not confer write or delete permission', async () => {
  for (const [member, client, id] of [[memberA,'client-a','a'], [memberB,'client-b','b']]) {
    const db = dbFor(member);
    for (const kind of collections) {
      const col = records(db, kind);
      await assertSucceeds(col.doc(id).get());
      await assertFails(col.doc(id).update({synthetic:false}));
      await assertFails(col.doc(id).delete());
      await assertFails(col.doc('new').set({clientId:client, synthetic:true}));
    }
  }
});
test('records without an individual assignment remain private', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await Promise.all(collections.flatMap(kind => [
      records(db,kind).doc('unassigned').set({clientId:'', synthetic:true}),
      records(db,kind).doc('legacy').set({synthetic:true})
    ]));
  });
  for (const member of [memberA,memberB]) {
    for (const kind of collections) {
      await assertFails(records(dbFor(member),kind).doc('unassigned').get());
      await assertFails(records(dbFor(member),kind).doc('legacy').get());
    }
  }
});
