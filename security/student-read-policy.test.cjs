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
      records(db,'clients').doc('client-a').set({active:true}),
      records(db,'clients').doc('client-b').set({active:true}),
      grant(db, memberA).set({ clientId: 'client-a', active: true }),
      grant(db, memberB).set({ clientId: 'client-b', active: true }),
      records(db,'workout_plan_items').doc('a-item').set({planId:'a', synthetic:true}),
      records(db,'workout_plan_items').doc('a-second-item').set({planId:'a-second', synthetic:true}),
      records(db,'workout_plan_items').doc('b-item').set({planId:'b', synthetic:true}),
      records(db,'workout_plan_items').doc('orphan-item').set({planId:'missing', synthetic:true}),
      records(db,'workout_plan_items').doc('unlinked-item').set({synthetic:true}),
      records(db,'workout_plan_items',otherStudio).doc('a-item').set({planId:'a', synthetic:true}),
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

test('plan items inherit their parent plan authorization', async () => {
  for (const [member, own, other] of [[memberA,'a','b'],[memberB,'b','a']]) {
    const db = dbFor(member);
    const items = records(db,'workout_plan_items');
    await assertSucceeds(items.doc(own+'-item').get());
    await assertFails(items.doc(other+'-item').get());
    await assertFails(items.get());
    const list = await assertSucceeds(items.where('planId','==',own).get());
    assert.equal(list.size,1);
    assert.equal(list.docs[0].id,own+'-item');
    await assertFails(records(db,'workout_plan_items',otherStudio).doc('a-item').get());
  }
});
test('small batches of owned plan IDs are permitted and mixed assignments denied', async () => {
  await env.withSecurityRulesDisabled(async context => {
    await records(context.firestore(),'workout_plans').doc('a-second').set({clientId:'client-a'});
  });
  const items = records(dbFor(memberA),'workout_plan_items');
  const list = await assertSucceeds(items.where('planId','in',['a','a-second']).get());
  assert.deepEqual(list.docs.map(d=>d.id).sort(),['a-item','a-second-item']);
  await assertFails(items.where('planId','in',['a','b']).get());
});
test('missing plans or links and revoked assignments deny item reads', async () => {
  const items = records(dbFor(memberA),'workout_plan_items');
  for(const id of ['orphan-item','unlinked-item','a-second-item']) await assertFails(items.doc(id).get());
  await env.withSecurityRulesDisabled(async context => {
    await grant(context.firestore(),memberA).update({active:false});
  });
  await assertFails(items.doc('a-item').get());
  await assertFails(items.where('planId','==','a').get());
});
test('plan item access is read only in this experimental policy', async () => {
  const ownerItems=records(dbFor(studio),'workout_plan_items');
  const studentItems=records(dbFor(memberA),'workout_plan_items');
  assert.equal((await assertSucceeds(ownerItems.get())).size,5);
  for(const items of [ownerItems,studentItems]){
    await assertFails(items.doc('a-item').update({synthetic:false}));
    await assertFails(items.doc('a-item').delete());
    await assertFails(items.doc('new').set({planId:'a'}));
  }
});

test('inactive and missing student profiles suspend grants including inherited plan access', async () => {
  const db = dbFor(memberA);
  const own = records(db,'workout_plans').doc('a');
  const item = records(db,'workout_plan_items').doc('a-item');
  await assertSucceeds(own.get({source:'server'}));
  for (const active of [false, null]) {
    await env.withSecurityRulesDisabled(async context => {
      const profile = records(context.firestore(),'clients').doc('client-a');
      if (active === null) await profile.delete();
      else await profile.update({active});
    });
    for (const kind of collections) {
      await assertFails(records(db,kind).doc('a').get({source:'server'}));
      await assertFails(records(db,kind).where('clientId','==','client-a').get({source:'server'}));
    }
    await assertFails(item.get({source:'server'}));
    await assertSucceeds(records(dbFor(memberB),'workout_plans').doc('b').get({source:'server'}));
  }
});

async function feedbackFixture() {
  const {serverTimestamp} = require('firebase/firestore');
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await records(db,'clients').doc('client-a').update({name:'Aluno A'});
    await records(db,'workout_plans').doc('a').update({title:'Plano A'});
    await records(db,'workout_plans').doc('b').update({title:'Plano B'});
  });
  return {
    userId:studio, clientId:'client-a', clientName:'Aluno A', planId:'a', planTitle:'Plano A',
    rpe:7, feeling:'IDEAL', note:'', timestampMillis:Date.now(),
    createdAt:serverTimestamp(), updatedAt:serverTimestamp()
  };
}

test('linked student can submit immutable feedback for an assigned plan', async () => {
  const data = await feedbackFixture();
  const ref = records(dbFor(memberA),'workout_feedback').doc('submitted');
  await assertSucceeds(ref.set(data));
  assert.equal((await assertSucceeds(ref.get())).get('rpe'), 7);
  await assertFails(records(dbFor(memberB),'workout_feedback').doc('submitted').get());
  await assertFails(ref.set(data));
  await assertFails(ref.update({rpe:1}));
  await assertFails(ref.delete());
});

test('feedback cannot cross identity, plan, studio or trust boundaries', async () => {
  const data = await feedbackFixture();
  const db = dbFor(memberA);
  for (const change of [
    {clientId:'client-b'}, {userId:otherStudio}, {planId:'b',planTitle:'Plano B'},
    {planId:'missing'}, {planId:''}, {clientName:'Aluno B'}, {planTitle:'Plano B'}
  ]) await assertFails(records(db,'workout_feedback').doc().set({...data,...change}));
  await assertFails(records(db,'workout_feedback',otherStudio).doc().set({...data,userId:otherStudio}));
  for (const unauthorized of [env.unauthenticatedContext().firestore(),dbFor(memberB),dbFor(studio)]) {
    await assertFails(records(unauthorized,'workout_feedback').doc().set(data));
  }
});

test('invalid fields and client-supplied server timestamps are denied', async () => {
  const data = await feedbackFixture();
  const col = records(dbFor(memberA),'workout_feedback');
  for (const change of [
    {rpe:0}, {rpe:11}, {rpe:1.5}, {feeling:'OUTRO'}, {note:'a'.repeat(401)},
    {extra:true}, {timestampMillis:-1}, {createdAt:new Date(0)}, {updatedAt:new Date(0)}
  ]) await assertFails(col.doc().set({...data,...change}));
  const {note,...missingField} = data;
  await assertFails(col.doc().set(missingField));
});

test('feedback writes stop when the profile or its grant is disabled', async () => {
  const data = await feedbackFixture();
  const col = records(dbFor(memberA),'workout_feedback');
  await env.withSecurityRulesDisabled(async context => {
    await records(context.firestore(),'clients').doc('client-a').update({active:false});
  });
  await assertFails(col.doc().set(data));
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await records(db,'clients').doc('client-a').update({active:true});
    await grant(db,memberA).update({active:false});
  });
  await assertFails(col.doc().set(data));
});
