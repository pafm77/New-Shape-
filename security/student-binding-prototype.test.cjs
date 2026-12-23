'use strict';
const { requireSyntheticTestTarget } = require('../scripts/firestore-test-target.cjs');
const { projectId, host, port } = requireSyntheticTestTarget();
const assert = require('node:assert/strict');
assert.equal(process.env.GCP_PROJECT, projectId);
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, host + ':' + port);
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { test, before, after, beforeEach } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { establishStudentBinding, revokeStudentBinding, expireStudentSessions } = require('./student-binding-prototype.cjs');
const { MAX_ATTEMPTS } = require('./pin-verification-prototype.cjs');
const vector = 'pbkdf2_sha256$50000$00112233445566778899aabbccddeeff$b6465f75bbdaf958c4d968e628f782c17d2dca877fefe3004c40b67aeb0e4fb3';
const studioId = 'synthetic-pt-a';
const memberUid = 'synthetic-member-a';
const a = {studioId, memberUid, clientId:'client-a'};
const b = {...a,clientId:'client-b'};
const clock = () => 1000000;
const refFor = (db, kind, id) => db.doc('users/' + studioId + '/' + kind + '/' + id);
let env;
before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: {
    host, port, rules: fs.readFileSync(path.join(__dirname,'student-read-policy.rules'),'utf8')
  }});
});
after(async () => { if (env) await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await Promise.all([
      refFor(db,'clients','client-a').set({active:true,loginPinHash:vector}),
      refFor(db,'clients','client-b').set({active:true,loginPinHash:vector}),
      refFor(db,'clients','inactive').set({active:false,loginPinHash:vector}),
      refFor(db,'workout_plans','a').set({clientId:'client-a'}),
      refFor(db,'workout_plans','b').set({clientId:'client-b'})
    ]);
  });
});
test('verified synthetic PIN creates the correct binding and authorizes only own records', async () => {
  const student = env.authenticatedContext(memberUid).firestore();
  await assertFails(refFor(student,'workout_plans','a').get());
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    assert.equal(await establishStudentBinding(db,a,'0123',clock),true);
    assert.deepEqual((await refFor(db,'student_access',memberUid).get()).data(),{clientId:'client-a',active:true,accessVersion:0});
  });
  await assertSucceeds(refFor(student,'workout_plans','a').get());
  await assertFails(refFor(student,'workout_plans','b').get());
  await assertFails(refFor(student,'student_access',memberUid).update({clientId:'client-b'}));
});
test('incorrect PIN, missing or inactive student produce no binding', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    assert.equal(await establishStudentBinding(db,a,'1234',clock),false);
    assert.equal(await establishStudentBinding(db,{...a,clientId:'missing'},'0123',clock),false);
    assert.equal(await establishStudentBinding(db,{...a,clientId:'inactive'},'0123',clock),false);
    assert.equal((await refFor(db,'student_access',memberUid).get()).exists,false);
  });
});
test('existing binding cannot be reassigned or reactivated by login', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    assert.equal(await establishStudentBinding(db,a,'0123',clock),true);
    assert.equal(await establishStudentBinding(db,a,'0123',clock),true);
    assert.equal(await establishStudentBinding(db,b,'0123',clock),false);
    const grant = refFor(db,'student_access',memberUid);
    await grant.update({active:false});
    assert.equal(await establishStudentBinding(db,a,'0123',clock),false);
    assert.deepEqual((await grant.get()).data(),{clientId:'client-a',active:false,accessVersion:0});
  });
});
test('exhausted budget denies even a correct PIN', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    for(let i=0;i<MAX_ATTEMPTS;i++) assert.equal(await establishStudentBinding(db,a,'1234',clock),false);
    assert.equal(await establishStudentBinding(db,a,'0123',clock),false);
    assert.equal((await refFor(db,'student_access',memberUid).get()).exists,false);
  });
});
test('concurrent valid requests cannot create conflicting bindings', {timeout:90000}, async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const results = await Promise.all([establishStudentBinding(db,a,'0123',clock),establishStudentBinding(db,b,'0123',clock)]);
    assert.equal(results.filter(Boolean).length,1);
    const grant = (await refFor(db,'student_access',memberUid).get()).data();
    assert.equal(grant.clientId,results[0]?'client-a':'client-b');
    assert.equal(grant.active,true);
  });
});

test('trusted revocation is idempotent and preserves the assignment and other fields', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const grant = refFor(db,'student_access',memberUid);
    await grant.set({clientId:a.clientId,active:true,synthetic:true});
    assert.equal(await revokeStudentBinding(db,b), false);
    assert.equal((await grant.get()).data().active,true);
    assert.equal(await revokeStudentBinding(db,a),true);
    assert.equal(await revokeStudentBinding(db,a),true);
    assert.equal(await establishStudentBinding(db,a,'0123',clock),false);
    assert.deepEqual((await grant.get()).data(),{clientId:a.clientId,active:false,synthetic:true});
  });
  const student = env.authenticatedContext(memberUid).firestore();
  await assertFails(refFor(student,'workout_plans','a').get({source:'server'}));
});

test('revocation survives concurrent provisioning and further login attempts', {timeout:90000}, async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const [revoked] = await Promise.all([
      revokeStudentBinding(db,a), establishStudentBinding(db,a,'0123',clock),
    ]);
    assert.equal(revoked,true);
    assert.equal(await establishStudentBinding(db,a,'0123',clock),false);
    assert.deepEqual((await refFor(db,'student_access',memberUid).get()).data(),
      {clientId:a.clientId,active:false,accessVersion:0});
  });
});

test('expiring all sessions requires fresh confirmation per device and preserves credentials', async () => {
  const second = {...a, memberUid:'synthetic-member-second'};
  const readPlan = uid => refFor(env.authenticatedContext(uid).firestore(),'workout_plans','a').get({source:'server'});
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const profile = refFor(db,'clients',a.clientId);
    await profile.update({phone:'000000001',synthetic:true});
    const original = (await profile.get()).data();
    assert.equal(await establishStudentBinding(db,a,'0123',clock),true);
    assert.equal(await establishStudentBinding(db,second,'0123',clock),true);
    await assertSucceeds(readPlan(memberUid));
    await assertSucceeds(readPlan(second.memberUid));
    assert.equal(await expireStudentSessions(db,studioId,a.clientId,0),true);
    assert.equal(await expireStudentSessions(db,studioId,a.clientId,0),false);
    assert.deepEqual((await profile.get()).data(),{...original,accessVersion:1});
    await assertFails(readPlan(memberUid));
    await assertFails(readPlan(second.memberUid));
    assert.equal(await establishStudentBinding(db,a,'1234',clock),false);
    await assertFails(readPlan(memberUid));
    assert.equal(await establishStudentBinding(db,a,'0123',clock),true);
    await assertSucceeds(readPlan(memberUid));
    await assertFails(readPlan(second.memberUid));
    assert.equal(await revokeStudentBinding(db,second),true);
    assert.equal(await establishStudentBinding(db,second,'0123',clock),false);
  });
});

test('legacy assignments expire without changing unrelated profiles', {timeout:90000}, async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await refFor(db,'student_access',memberUid).set({clientId:a.clientId,active:true});
    const other = refFor(db,'clients',b.clientId);
    const original = (await other.get()).data();
    const results = await Promise.all([0,1].map(() => expireStudentSessions(db,studioId,a.clientId,0)));
    assert.equal(results.filter(Boolean).length,1);
    assert.deepEqual((await other.get()).data(),original);
  });
  const student = env.authenticatedContext(memberUid).firestore();
  await assertFails(refFor(student,'workout_plans','a').get({source:'server'}));
  await assertFails(refFor(student,'clients',a.clientId).update({accessVersion:0}));
  await assertFails(refFor(student,'student_access',memberUid).update({accessVersion:1}));
});

test('invalid access versions fail closed without implicit repair', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    assert.equal(await expireStudentSessions(db,studioId,'missing',0),false);
    const profile = refFor(db,'clients',a.clientId);
    const grant = refFor(db,'student_access',memberUid);
    for (const value of [-1, null, '1', 1.5]) {
      await profile.update({accessVersion:value});
      await grant.set({clientId:a.clientId,active:true,accessVersion:value});
      assert.equal(await expireStudentSessions(db,studioId,a.clientId,value),false);
      assert.equal(await establishStudentBinding(db,a,'0123',clock),false);
      const student = env.authenticatedContext(memberUid).firestore();
      await assertFails(refFor(student,'workout_plans','a').get({source:'server'}));
      assert.equal((await profile.get()).get('accessVersion'),value);
    }
  });
});

test('a locked device needs fresh verification without reviving a revoked grant', async () => {
  const student = env.authenticatedContext(memberUid).firestore();
  const readPlan = () => refFor(student,'workout_plans','a').get({source:'server'});
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const grant = refFor(db,'student_access',memberUid);
    await grant.set({clientId:a.clientId,active:true,locked:true,accessVersion:0});
    await assertFails(readPlan());
    await assertFails(refFor(student,'student_access',memberUid).update({locked:false}));
    assert.equal(await establishStudentBinding(db,a,'1234',clock),false);
    await assertFails(readPlan());
    assert.equal(await establishStudentBinding(db,a,'0123',clock),true);
    await assertSucceeds(readPlan());
    await grant.update({locked:true,active:false});
    assert.equal(await establishStudentBinding(db,a,'0123',clock),false);
    await assertFails(readPlan());
  });
});
