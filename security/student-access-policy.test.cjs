'use strict';
// Exercise the exact in-memory policy installed by the student web sandbox.
const assert = require('node:assert/strict');
const {test,before,after} = require('node:test');
const fs = require('node:fs');
const {requireSyntheticTestTarget} = require('../scripts/firestore-test-target.cjs');
const {sandboxRules} = require('./student-access-sandbox-rules.cjs');
const {projectId,host,port} = requireSyntheticTestTarget();
assert.equal(process.env.GCP_PROJECT,projectId);
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,host+':'+port);
const {initializeTestEnvironment} = require('@firebase/rules-unit-testing');
const studio = 'test-portal-studio';
const member = 'test-portal-member';
const root = 'users/'+studio+'/';
const kinds = ['clients','bookings','week_responses','payments','fidelizacoes','workout_plans',
  'workout_plan_items','physical_assessments','workout_load_logs','waitlist_entries',
  'announcement_reads','workout_feedback'];
const server = {source:'server'};
const denied = promise => assert.rejects(promise,error=>error.code==='permission-denied');
let env;
before(async()=>{
  const rules = sandboxRules(fs.readFileSync(require.resolve('../firestore.rules'),'utf8'));
  env = await initializeTestEnvironment({projectId,firestore:{host,port,rules}});
  await env.withSecurityRulesDisabled(async context=>{
    const db = context.firestore();
    const batch = db.batch();
    batch.set(db.doc('pt_accounts/'+studio),{uid:studio,status:'APPROVED'});
    batch.set(db.doc(root+'settings/studio'),{studentPortalCode:'synthetic-only'});
    for (const id of [member,'unconfirmed']) {
      batch.set(db.doc(root+'portal_members/'+id),{memberUid:id,inviteCode:'synthetic-only',userId:studio,clientId:'a'});
    }
    batch.set(db.doc(root+'student_access/'+member),{active:true,clientId:'a',accessVersion:0,confirmedAt:new Date(Date.now()-60000)});
    for (const clientId of ['a','b']) {
      for (const kind of kinds) {
        const data = kind==='clients' ? {active:true} : kind==='workout_plan_items' ? {planId:clientId} : {clientId};
        batch.set(db.doc(root+kind+'/'+clientId),data);
      }
    }
    for (let i=0;i<5;i++) {
      batch.set(db.doc(root+'workout_plans/plan-'+i),{clientId:'a'});
      batch.set(db.doc(root+'workout_plan_items/item-'+i),{planId:'plan-'+i});
    }
    await batch.commit();
  });
});
after(async()=>{if (env) await env.cleanup();});

for (const kind of kinds) {
  test('portal enforces own record and rejects broad reads for '+kind,async()=>{
    const db = env.authenticatedContext(member).firestore();
    const other = env.authenticatedContext('unconfirmed').firestore();
    const col = db.collection(root+kind);
    assert.ok((await col.doc('a').get(server)).exists);
    await denied(col.doc('b').get(server));
    await denied(other.doc(root+kind+'/a').get(server));
    await denied(col.get(server));
    if (kind!=='clients') {
      const field = kind==='workout_plan_items' ? 'planId' : 'clientId';
      assert.ok((await col.where(field,'==','a').get(server)).size>0);
      await denied(col.where(field,'in',['a','b']).get(server));
    }
  });
}

test('a weekly response belongs to its student and week before and after the first write',async()=>{
  const firebase = require('firebase/compat/app');
  require('firebase/compat/firestore');
  const stamp = firebase.firestore.FieldValue.serverTimestamp();
  const weekKey = '2026-W50';
  const db = env.authenticatedContext(member,{nsWeekWriter:true}).firestore();
  const path = root+'week_responses/'+weekKey+'_';
  const direct = env.authenticatedContext(member).firestore().doc(path+'a');
  const reply = db.doc(path+'a');
  const foreign = db.doc(path+'b');
  const data = {userId:studio,weekKey,clientId:'a',status:'UNAVAILABLE',createdAt:stamp,updatedAt:stamp};
  assert.equal((await reply.get(server)).exists,false);
  await denied(foreign.get(server));
  await denied(env.authenticatedContext('unconfirmed').firestore().doc(path+'a').get(server));
  await denied(foreign.set(data));
  await denied(foreign.set({...data,clientId:'b'}));
  await denied(reply.set({...data,weekKey:'2026-W51'}));
  await denied(direct.set(data));
  await reply.set(data);
  await denied(direct.delete());
  await denied(direct.update({status:'REMINDED',updatedAt:stamp}));
  assert.equal((await reply.get(server)).get('clientId'),'a');
  await denied(reply.update({clientId:'b',updatedAt:stamp}));
  await reply.delete();
  assert.equal((await reply.get(server)).exists,false);
});

test('five authorized parent plans fit one query, a foreign plan invalidates the batch',async()=>{
  const items = env.authenticatedContext(member).firestore().collection(root+'workout_plan_items');
  const plans = Array.from({length:5},(_,i)=>'plan-'+i);
  assert.equal((await items.where('planId','in',plans).get(server)).size,5);
  await denied(items.where('planId','in',[...plans.slice(0,4),'b']).get(server));
});

test('portal members cannot issue their own grant, change another profile or remove a foreign booking',async()=>{
  const db = env.authenticatedContext(member).firestore();
  await denied(db.doc(root+'student_access/'+member).set({active:true,clientId:'b'}));
  await denied(db.doc(root+'clients/b').update({active:false}));
  await denied(db.doc(root+'bookings/b').delete());
  await denied(db.doc(root+'student_attempts/a').get(server));
  await denied(db.doc(root+'student_registrations/a').get(server));
});

test('new invitation, trainer suspension and device lock each require a valid session',async()=>{
  const student = env.authenticatedContext(member).firestore();
  const read = ()=>student.doc(root+'clients/a').get(server);
  await env.withSecurityRulesDisabled(async context=>{
    const db = context.firestore();
    for (const [path,field,blocked,allowed] of [
      [root+'settings/studio','studentPortalCode','rotated-code','synthetic-only'],
      ['pt_accounts/'+studio,'status','PENDING','APPROVED'],
      [root+'student_access/'+member,'locked',true,false]
    ]) {
      await db.doc(path).update({[field]:blocked});
      await denied(read());
      await db.doc(path).update({[field]:allowed});
      assert.ok((await read()).exists);
    }
  });
});

test('mixed schedules can only be listed by an authorized filter or the owner',async()=>{
  const read = db=>db.collection(root+'sessions').get(server);
  const claim = {nsAgendaReader:true};
  await denied(read(env.authenticatedContext(member).firestore()));
  await denied(read(env.authenticatedContext('unconfirmed',claim).firestore()));
  await read(env.authenticatedContext(member,claim).firestore());
  await read(env.authenticatedContext(studio).firestore());
});

test('the device can lock only itself and cannot restore or extend that access',async()=>{
  const db = env.authenticatedContext(member).firestore();
  const path = root+'student_access/'+member;
  const grant = db.doc(path);
  const read = ()=>db.doc(root+'clients/a').get(server);
  await denied(env.authenticatedContext('unconfirmed').firestore().doc(path).update({locked:true}));
  await denied(grant.update({locked:true,clientId:'b'}));
  await grant.update({locked:true});
  await denied(read());
  await denied(grant.update({locked:false}));
  await denied(grant.update({confirmedAt:new Date()}));
  await env.withSecurityRulesDisabled(async context=>{
    const ref = context.firestore().doc(path);
    for (const confirmedAt of [null,new Date(Date.now()+3600000),new Date(Date.now()-9*3600000)]) {
      await ref.update({locked:false,confirmedAt});
      await denied(read());
    }
    await ref.update({confirmedAt:new Date(Date.now()-60000)});
    assert.ok((await read()).exists);
  });
});

test('the client cannot claim or replace the profile link in a membership',async()=>{
  const firebase = require('firebase/compat/app');
  require('firebase/compat/firestore');
  const stamp = firebase.firestore.FieldValue.serverTimestamp();
  const id = 'fresh-member';
  const ref = env.authenticatedContext(id).firestore().doc(root+'portal_members/'+id);
  const memberData = {memberUid:id,inviteCode:'synthetic-only',userId:studio,createdAt:stamp,updatedAt:stamp};
  await denied(ref.set({...memberData,clientId:'a'}));
  await ref.set(memberData);
  await denied(ref.update({clientId:'a',updatedAt:stamp}));
  await env.withSecurityRulesDisabled(async context=>{
    await context.firestore().doc(root+'portal_members/'+id).update({clientId:'a'});
  });
  await denied(ref.update({clientId:'b',updatedAt:stamp}));
  assert.equal((await ref.get(server)).get('clientId'),'a');
});

test('weekly transactions require current membership and a distinct service context',async()=>{
  const firebase = require('firebase/compat/app');
  require('firebase/compat/firestore');
  const stamp = firebase.firestore.FieldValue.serverTimestamp();
  const weekKey = '2026-W48';
  const sessionId = 'local-public';
  const writer = {nsWeekWriter:true};
  const direct = env.authenticatedContext(member).firestore();
  const service = env.authenticatedContext(member,writer).firestore();
  const pending = env.authenticatedContext('unconfirmed',writer).firestore();
  const reader = env.authenticatedContext(member,{nsAgendaReader:true}).firestore();
  const owner = env.authenticatedContext(studio).firestore();
  const common = {userId:studio,weekKey,createdAt:stamp,updatedAt:stamp};
  const path = root+'sessions/'+sessionId;
  await owner.doc(path).set({...common,capacity:6,bookedCount:1,note:'',startMillis:Date.now()+3600000,
    dayOfWeek:3,dateLabel:'Quarta',timeLabel:'12:00',durationMinutes:60});
  const booking = root+'bookings/local-request';
  const data = {...common,clientId:'a',sessionId,status:'PENDING',requestedAtMillis:123};
  for (const db of [direct,pending,reader]) {
    await denied(db.doc(booking).set(data));
    await denied(db.doc(path).update({bookedCount:0,updatedAt:stamp}));
  }
  await denied(service.doc(booking).set({...data,clientId:'b'}));
  await denied(service.doc(booking).set({...data,status:'CONFIRMED'}));
  await service.doc(booking).set(data);
  await denied(direct.doc(booking).update({status:'ALTERED',updatedAt:stamp}));
  await denied(direct.doc(booking).delete());
  await denied(service.doc(booking).update({status:'ALTERED',attendanceStatus:'PRESENT',updatedAt:stamp}));
  await denied(service.doc(path).update({capacity:3,updatedAt:stamp}));
  assert.equal((await owner.doc(path).get(server)).get('bookedCount'),1);
  assert.equal((await owner.doc(booking).get(server)).get('status'),'PENDING');
  await owner.doc(booking).update({status:'CONFIRMED',updatedAt:stamp});
  const batch = service.batch();
  batch.update(service.doc(path),{bookedCount:0,updatedAt:stamp});
  batch.update(service.doc(booking),{status:'CANCELLED',updatedAt:stamp});
  await batch.commit();
  assert.equal((await owner.doc(path).get(server)).get('bookedCount'),0);
  assert.equal((await owner.doc(booking).get(server)).get('status'),'CANCELLED');
});

test('notifications to the trainer are scoped to the current student',async()=>{
  const firebase = require('firebase/compat/app');
  require('firebase/compat/firestore');
  const stamp = firebase.firestore.FieldValue.serverTimestamp();
  const db = env.authenticatedContext(member).firestore();
  const ref = db.doc(root+'pt_notifications/synthetic-alert');
  const data = {userId:studio,clientId:'a',clientName:'Teste',type:'ALTERED',summary:'Alteração de teste',
    weekKey:'2026-W50',read:false,timestampMillis:1,createdAt:stamp,updatedAt:stamp};
  await denied(ref.set({...data,clientId:'b'}));
  await ref.set(data);
  await denied(ref.get(server));
  await denied(ref.update({read:true,updatedAt:stamp}));
  const trainer = env.authenticatedContext(studio).firestore();
  assert.equal((await trainer.doc(ref.path).get(server)).get('clientId'),'a');
});
