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
        const data = kind==='clients' ? {
          userId:studio,name:'Teste',active:true,phone:'000000001',notes:'',newClient:false,
          birthDate:'',loginPinHash:'',createdAt:new Date(),updatedAt:new Date()
        } : kind==='workout_plan_items' ? {planId:clientId} : {clientId};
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

function writeFixture() {
  const firebase = require('firebase/compat/app');
  require('firebase/compat/firestore');
  const stamp = firebase.firestore.FieldValue.serverTimestamp();
  return {
    db:env.authenticatedContext(member).firestore(),
    owner:env.authenticatedContext(studio).firestore(),
    common:{userId:studio,createdAt:stamp,updatedAt:stamp},
    stamp
  };
}

test('profile updates keep the phone, identity and administrative fields intact',async()=>{
  const {db,stamp} = writeFixture();
  const client = db.doc(root+'clients/a');
  await client.update({birthDate:'2000-01-02',updatedAt:stamp});
  await denied(db.doc(root+'clients/b').update({birthDate:'2000-01-02',updatedAt:stamp}));
  for (const change of [{phone:'000000002'},{active:false},{monthlyFeeEur:1},{weeklySessionLimit:2},
    {userId:'other'},{accessVersion:1}]) await denied(client.update({...change,updatedAt:stamp}));
  const current = (await client.get(server)).data();
  assert.equal(current.birthDate,'2000-01-02');
  assert.equal(current.phone,'000000001');
  assert.equal(current.active,true);
  assert.equal(current.loginPinHash,'');
});

test('training writes must reference the assigned plan and its own exercise',async()=>{
  const {db,owner,common,stamp} = writeFixture();
  const itemKey = root+'workout_plan_items/';
  for (const id of ['a','b']) {
    await owner.doc(itemKey+'movement-'+id).set({...common,planId:id,exerciseId:'move',exerciseName:'Teste',
      muscleGroup:'Teste',sets:2,reps:'8',loadKg:'5',restSeconds:60,notes:'',orderIndex:0});
  }
  const load = {...common,clientId:'a',planId:'a',planItemId:'movement-a',exerciseId:'move',
    exerciseName:'Teste',loadKg:'6',numericKg:6,loggedAtMillis:2};
  const log = db.doc(root+'workout_load_logs/log-a');
  await denied(log.set({...load,planId:'b',planItemId:'movement-b'}));
  await denied(log.set({...load,clientId:'b'}));
  await denied(db.doc(itemKey+'movement-b').update({loadKg:'8',updatedAt:stamp}));
  const mixed = db.batch();
  mixed.update(db.doc(itemKey+'movement-a'),{loadKg:'6',updatedAt:stamp});
  mixed.set(log,{...load,planItemId:'movement-b'});
  await denied(mixed.commit());
  assert.equal((await owner.doc(itemKey+'movement-a').get(server)).get('loadKg'),'5');
  const own = db.batch();
  own.update(db.doc(itemKey+'movement-a'),{loadKg:'6',updatedAt:stamp});
  own.set(log,load);
  await own.commit();
  assert.equal((await log.get(server)).get('numericKg'),6);
  assert.equal((await owner.doc(itemKey+'movement-b').get(server)).get('loadKg'),'5');
  const feedback = {...common,clientId:'a',clientName:'Teste',planId:'a',planTitle:'Treino',rpe:6,
    feeling:'IDEAL',note:'',timestampMillis:1};
  const ref = db.doc(root+'workout_feedback/feedback-a');
  await denied(ref.set({...feedback,planId:'b'}));
  await denied(ref.set({...feedback,clientId:'b'}));
  await ref.set(feedback);
  await denied(ref.delete());
});

test('a student can manage their own assessments without affecting another profile',async()=>{
  const {db,owner,common,stamp} = writeFixture();
  const data = {...common,clientId:'a',dateMillis:1,weightKg:70,ageYears:25,heightCm:170,sex:'M',
    bodyFatPct:20,muscleMassKg:30,visceralFat:5,bmi:24,bmrKcal:1600,notes:''};
  const own = db.doc(root+'physical_assessments/new-a');
  const foreign = db.doc(root+'physical_assessments/new-b');
  await denied(foreign.set({...data,clientId:'b'}));
  await owner.doc(foreign.path).set({...data,clientId:'b'});
  await own.set(data);
  await own.update({weightKg:71,updatedAt:stamp});
  await denied(own.update({clientId:'b',updatedAt:stamp}));
  await denied(foreign.update({weightKg:71,updatedAt:stamp}));
  await denied(foreign.delete());
  await own.delete();
  assert.equal((await owner.doc(foreign.path).get(server)).get('weightKg'),70);
});

test('waitlist entries belong to the requested public session and week',async()=>{
  const {db,owner,common} = writeFixture();
  const weekKey = '2026-W48';
  const base = {...common,weekKey,capacity:4,bookedCount:4,note:'',startMillis:Date.now()+3600000,
    dayOfWeek:3,dateLabel:'Quarta',timeLabel:'12:00',durationMinutes:60};
  await owner.doc(root+'sessions/open').set(base);
  await owner.doc(root+'sessions/private').set({...base,ptPrivatePersonal:true});
  const data = {...common,weekKey,clientId:'a',sessionId:'open',createdAtMillis:1};
  const entry = db.doc(root+'waitlist_entries/open_a');
  await denied(entry.set({...data,weekKey:'2026-W49'}));
  await denied(db.doc(root+'waitlist_entries/open_b').set(data));
  await denied(db.doc(root+'waitlist_entries/private_a').set({...data,sessionId:'private'}));
  await denied(db.doc(root+'waitlist_entries/unknown_a').set({...data,sessionId:'unknown'}));
  await entry.set(data);
  await denied(db.doc(root+'waitlist_entries/b').delete());
  await entry.delete();
  assert.equal((await owner.doc(entry.path).get(server)).exists,false);
});

test('receipts are individual and can only be created for an active announcement',async()=>{
  const {db,owner,common,stamp} = writeFixture();
  const now = Date.now();
  const notice = {...common,title:'Teste',message:'Mensagem',durationDays:1,
    active:true,createdAtMillis:now-5000,expiresAtMillis:now+60000};
  const data = {...common,clientId:'a',clientName:'Teste',announcementId:'notice',readAtMillis:now};
  const receipt = db.doc(root+'announcement_reads/notice_a');
  await denied(receipt.set(data));
  await owner.doc(root+'studio_announcements/notice').set(notice);
  await denied(db.doc(root+'announcement_reads/notice_b').set(data));
  await denied(db.doc(root+'announcement_reads/notice_b').set({...data,clientId:'b'}));
  await receipt.set(data);
  await denied(receipt.update({readAtMillis:now+1,updatedAt:stamp}));
  assert.equal((await receipt.get(server)).get('readAtMillis'),now);
  for (const [id,change] of [['ended',{expiresAtMillis:now-1}],['closed',{active:false}]]) {
    await owner.doc(root+'studio_announcements/'+id).set({...notice,...change});
    await denied(db.doc(root+'announcement_reads/'+id+'_a').set({...data,announcementId:id}));
  }
});

test('only the trainer can create a studio notice and close it',async()=>{
  const {db,owner,common,stamp} = writeFixture();
  const now = Date.now();
  const notice = {...common,title:'Ensaio',message:'Aviso de teste',durationDays:1,
    active:true,createdAtMillis:now,expiresAtMillis:now+86400000};
  const ref = owner.collection(root+'studio_announcements').doc();
  await denied(db.doc(ref.path).set(notice));
  await owner.runTransaction(async tx=>{
    assert.equal((await tx.get(ref)).exists,false);
    tx.set(ref,notice);
  });
  const published = await ref.get(server);
  assert.equal(published.get('userId'),studio);
  assert.equal(published.get('active'),true);
  const close = {active:false,updatedAt:stamp};
  await denied(db.doc(ref.path).update(close));
  assert.equal((await ref.get(server)).get('active'),true);
  await ref.update(close);
  assert.equal((await ref.get(server)).get('active'),false);
});
