// Test fixture only. Auth and Firestore must both be local emulators.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import guard from '../../scripts/firestore-test-target.cjs';
export const password = 'SyntheticOnly-123456!';
export const approvedEmail = 'ui-approved@example.invalid';
export const pendingEmail = 'ui-pending@example.invalid';
export const rejectedEmail = 'ui-rejected@example.invalid';
export const clientName = 'Aluno Fictício UI';
export const planTitle = 'Plano Fictício UI';
export const otherApprovedEmail = 'ui-other-approved@example.invalid';
export const otherClientName = 'Outro Aluno Fictício UI';
export const otherPlanTitle = 'Outro Plano Fictício UI';
// Reserved for this local-only fixture; never send messages or call these values.
export const clientPhone = '900000001';
export const otherClientPhone = '900000002';

export async function seedPtBrowserFixtures(tools) {
  const { projectId, host, port } = guard.requireSyntheticTestTarget();
  assert.equal(process.env.GCP_PROJECT, projectId);
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, host + ':' + port);
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
  const require = createRequire(join(tools, 'package.json'));
  const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
  async function create(email) {
    const response = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-synthetic-key', {
      method:'POST', redirect:'error', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({email,password,returnSecureToken:true}),signal:AbortSignal.timeout(15000)
    });
    assert.equal(response.status,200,'Synthetic account creation failed');
    const {localId} = await response.json();
    assert.ok(typeof localId === 'string' && localId.length > 0);
    return localId;
  }
  const approved = await create(approvedEmail);
  const pending = await create(pendingEmail);
  const rejected = await create(rejectedEmail);
  const otherApproved = await create(otherApprovedEmail);
  const env = await initializeTestEnvironment({projectId,firestore:{host,port}});
  try {
    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      const batch = db.batch();
      for (const [uid,email,status] of [[approved,approvedEmail,'APPROVED'],[pending,pendingEmail,'PENDING'],[rejected,rejectedEmail,'REJECTED'],[otherApproved,otherApprovedEmail,'APPROVED']]) {
        batch.set(db.doc('pt_accounts/'+uid),{uid,email,status,isAdmin:false,displayName:'PT Fictício',requestedAtMillis:1,reviewedAtMillis:status==='APPROVED'?1:0});
      }
      const root = 'users/'+approved+'/';
      batch.set(db.doc(root+'settings/studio'),{userId:approved,seeded:true,studentPortalCode:'synthetic-local-only',cutoffMinutes:15,reminderLeadMinutes:60,siteBaseUrl:'http://127.0.0.1:5173'});
      batch.set(db.doc(root+'clients/ui-client'),{userId:approved,name:clientName,phone:clientPhone,notes:'',active:true,newClient:false,monthlyFeeEur:0,fidelizacaoMonths:0,fidelizacaoStartMillis:0,trainingType:'PERSONALIZADO',birthDate:'2000-01-01',createdAtMillis:1});
      batch.set(db.doc(root+'workout_plans/ui-plan'),{userId:approved,clientId:'ui-client',title:planTitle,splitLabel:'',createdAtMillis:1});
      batch.set(db.doc(root+'workout_plan_items/ui-item'),{userId:approved,planId:'ui-plan',exerciseName:'Exercício Fictício',orderIndex:0,sets:3,reps:'10'});
      // Same document IDs in a different trainer namespace exercise stale-cache isolation.
      const otherRoot = 'users/'+otherApproved+'/';
      batch.set(db.doc(otherRoot+'settings/studio'),{userId:otherApproved,seeded:true,studentPortalCode:'other-synthetic-local-only',cutoffMinutes:15,reminderLeadMinutes:60,siteBaseUrl:'http://127.0.0.1:5173'});
      batch.set(db.doc(otherRoot+'clients/ui-client'),{userId:otherApproved,name:otherClientName,phone:otherClientPhone,notes:'',active:true,newClient:false,monthlyFeeEur:0,fidelizacaoMonths:0,fidelizacaoStartMillis:0,trainingType:'PERSONALIZADO',birthDate:'2000-01-02',createdAtMillis:1});
      batch.set(db.doc(otherRoot+'workout_plans/ui-plan'),{userId:otherApproved,clientId:'ui-client',title:otherPlanTitle,splitLabel:'',createdAtMillis:1});
      batch.set(db.doc(otherRoot+'workout_plan_items/ui-item'),{userId:otherApproved,planId:'ui-plan',exerciseName:'Outro Exercício Fictício',orderIndex:0,sets:3,reps:'10'});
      // Separate synthetic student with a PIN and an attended session.
      const pinClient = 'pin-client';
      const pinHash = 'pbkdf2_sha256$50000$00112233445566778899aabbccddeeff$b6465f75bbdaf958c4d968e628f782c17d2dca877fefe3004c40b67aeb0e4fb3';
      batch.set(db.doc(root+'clients/'+pinClient), {
        userId:approved, name:'Teste Local', phone:'900000003', active:true, newClient:false,
        loginPinHash:pinHash, birthDate:'2000-01-03', trainingType:'PERSONALIZADO'
      });
      const past = Date.now() - 3_600_000;
      batch.set(db.doc(root+'sessions/ui-past'), {
        userId:approved, startMillis:past, capacity:6, bookedCount:1, durationMinutes:30,
      });
      batch.set(db.doc(root+'weeks/2026-W51'), {
        userId:approved,weekKey:'2026-W51',label:'Semana de teste',startDateMillis:Date.now(),published:true
      });
      batch.set(db.doc(root+'sessions/bookable'), {
        userId:approved,weekKey:'2026-W51',dayOfWeek:2,dateLabel:'Terça',timeLabel:'18:00',
        createdAt:new Date(),updatedAt:new Date(),
        startMillis:Date.now()+86400000,capacity:6,bookedCount:0,durationMinutes:30,note:''
      });
      for (const [id,extra] of [
        ['private-flag',{ptPrivatePersonal:true}],
        ['private-capacity',{capacity:1}],
        ['private-note',{note:'Personalizado'}]
      ]) {
        batch.set(db.doc(root+'sessions/'+id),{
          userId:approved,startMillis:past,capacity:6,bookedCount:0,durationMinutes:30,...extra
        });
      }
      batch.set(db.doc(root+'bookings/ui-past-booking'), {
        userId:approved, sessionId:'ui-past', clientId:pinClient, status:'CONFIRMED',
        attendanceStatus:'PRESENT', requestedAtMillis:past,
      });
      for (let i=0; i<3; i++) {
        const planId = 'portal-plan-' + i;
        batch.set(db.doc(root+'workout_plans/'+planId), {
          clientId:pinClient, title:'Treino local '+i, createdAtMillis:past+i
        });
        for (let j=0; j<6; j++) {
          batch.set(db.doc(root+'workout_plan_items/'+planId+'-'+j), {
            planId, exerciseName:'Exercício '+j, orderIndex:j
          });
        }
        batch.set(db.doc(root+'workout_feedback/feedback-'+i), {clientId:pinClient,timestampMillis:past+i});
      }
      for (let i=0; i<4; i++) {
        batch.set(db.doc(root+'workout_load_logs/log-'+i), {
          clientId:pinClient, exerciseName:'Exercício local', loggedAtMillis:past+i, numericKg:10+i
        });
      }
      for (let i=0; i<2; i++) {
        batch.set(db.doc(root+'physical_assessments/assessment-'+i), {clientId:pinClient, dateMillis:past+i});
      }
      await batch.commit();
    });
    return approved;
  } finally { await env.cleanup(); }
}

// Simulate the trainer changing just the seeded profile during a live session.
export async function setFixtureStudentActive(tools, studio, active) {
  const { projectId, host, port } = guard.requireSyntheticTestTarget();
  assert.equal(process.env.GCP_PROJECT, projectId);
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, host + ':' + port);
  assert.match(studio, /^[a-zA-Z0-9_-]{1,128}$/);
  const require = createRequire(join(tools, 'package.json'));
  const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
  const env = await initializeTestEnvironment({ projectId, firestore: { host, port } });
  try {
    await env.withSecurityRulesDisabled(async context => {
      const ref = context.firestore().doc('users/' + studio + '/clients/pin-client');
      assert.equal((await ref.get()).get('userId'), studio);
      await ref.update({active});
    });
  } finally { await env.cleanup(); }
}

// Inspect the previous disposable device directly after the page changed
// identity. A fresh page being unable to read the profile alone proves less.
export async function assertFixtureDeviceLocked(tools, studio, uid) {
  const {projectId,host,port} = guard.requireSyntheticTestTarget();
  assert.equal(process.env.GCP_PROJECT,projectId);
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST,host+':'+port);
  if (![studio,uid].every(id=>typeof id==='string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id)))
    throw Error('Invalid synthetic device');
  const require = createRequire(join(tools,'package.json'));
  const {initializeTestEnvironment} = require('@firebase/rules-unit-testing');
  const env = await initializeTestEnvironment({projectId,firestore:{host,port}});
  try {
    await env.withSecurityRulesDisabled(async context=>{
      const ref = context.firestore().doc('users/'+studio+'/student_access/'+uid);
      assert.equal((await ref.get({source:'server'})).get('locked'),true);
    });
  } finally { await env.cleanup(); }
}
