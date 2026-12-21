import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planBookingChange, nextBookedCount, createTrainerPlacementGuard} from '../src/services/bookingChanges.ts';

const pending = {id:'item',userId:'studio',clientId:'student',weekKey:'2026-W50',sessionId:'class',
  status:'PENDING',requestedAtMillis:123,attendanceStatus:''};
const confirmed = {...pending,status:'CONFIRMED'};
const cancelled = {...pending,status:'CANCELLED'};
const plan = (mode,expected,live)=>planBookingChange('studio',mode,expected,live);

test('only identical trainer commands in the same login are stopped before the query',async()=>{
  const place = createTrainerPlacementGuard();
  const owner = {uid:'studio'};
  const args = [owner,'target','2026-W50','student'];
  let queries = 0;
  for (const source of [
    {kind:'manual'}, {kind:'move',booking:pending}, {kind:'swap',booking:confirmed},
    {kind:'waitlist',entry:{...pending,createdAtMillis:123}}
  ]) {
    let release;
    const block = new Promise(resolve=>{ release=resolve; });
    const before = queries;
    const query = async()=>{ queries++; };
    const first = place(...args,source,async()=>{ queries++; await block; });
    await assert.rejects(place(...args,structuredClone(source),query),/em curso/);
    await assert.rejects(place(...args,source,query),/em curso/);
    assert.equal(queries,before+1);
    await place({uid:'studio'},...args.slice(1),source,query);
    await place({uid:'other'},...args.slice(1),source,query);
    await place(owner,'other','2026-W50','student',source,query);
    await place(owner,'target','2026-W51','student',source,query);
    await place(owner,'target','2026-W50','other',source,query);
    release();
    await first;
    await place(...args,source,query);
    assert.equal(queries,before+7);
  }
});

test('different booking revisions and origins are checked independently, including after failure',async()=>{
  const place = createTrainerPlacementGuard();
  const args = [{uid:'studio'},'target','2026-W50','student'];
  const origin = {kind:'move',booking:pending};
  const ok = async()=>{};
  await place(...args,origin,async()=>{
    for (const change of [{id:'another'},{status:'CONFIRMED'},{makeup:false},
      {attendanceStatus:'PRESENT'},{requestedAtMillis:124}]) {
      await place(...args,{kind:'move',booking:{...pending,...change}},ok);
    }
    await place(...args,{kind:'swap',booking:pending},ok);
    await place(...args,{kind:'manual'},ok);
  });
  await assert.rejects(place(...args,origin,async()=>{throw Error('offline');}),/offline/);
  await place(...args,origin,ok);
});

test('a concurrent second confirmation does not count the booking twice',()=>{
  for (const status of ['PENDING','ALTERED']) {
    const expected = {...pending,status};
    assert.deepEqual(plan('confirm',expected,expected),{operation:'confirm',delta:1});
    assert.deepEqual(plan('confirm',expected,confirmed),{operation:'skip',delta:0});
    assert.deepEqual(plan('restore',expected,confirmed),{operation:'restore',delta:-1});
    assert.deepEqual(plan('restore',expected,expected),{operation:'skip',delta:0});
  }
});

test('removing a booking decrements the live count once and ignores missing records',()=>{
  assert.deepEqual(plan('remove',confirmed,confirmed),{operation:'delete',delta:-1});
  assert.deepEqual(plan('remove',confirmed,null),{operation:'skip',delta:0});
  assert.deepEqual(plan('remove',null,pending),{operation:'delete',delta:0});
  assert.deepEqual(plan('remove',null,confirmed),{operation:'delete',delta:-1});
  assert.throws(()=>plan('remove',pending,confirmed));
});

test('an old selection cannot replace a change in studio, student, session, week or request',()=>{
  for (const change of [{userId:'other'},{clientId:'other'},{sessionId:'other'},
    {weekKey:'2026-W51'},{requestedAtMillis:124},{attendanceStatus:'PRESENT'},{makeup:true},{status:'CANCELLED'}]) {
    const live = {...pending,...change};
    assert.throws(()=>plan('confirm',pending,live));
    assert.throws(()=>plan('remove',pending,live));
    assert.throws(()=>plan('restore',pending,{...confirmed,...change}));
  }
  assert.throws(()=>plan('confirm',pending,null));
  assert.throws(()=>plan('restore',pending,null));
});

test('cancellation acknowledgement and undo leave other records untouched',()=>{
  assert.deepEqual(plan('confirm',cancelled,cancelled),{operation:'delete',delta:0});
  assert.deepEqual(plan('confirm',cancelled,null),{operation:'skip',delta:0});
  assert.deepEqual(plan('restore',cancelled,null),{operation:'recreate',delta:0});
  assert.deepEqual(plan('restore',cancelled,cancelled),{operation:'skip',delta:0});
  assert.throws(()=>plan('restore',cancelled,confirmed));
});

test('legacy counts remain unknown for reconciliation and never become negative',()=>{
  assert.equal(nextBookedCount(undefined,1),undefined);
  assert.equal(nextBookedCount(3,-2),1);
  assert.equal(nextBookedCount(0,-1),0);
  assert.equal(nextBookedCount(6,1),7);
  for (const count of ['1',NaN,1.5,-1,200]) assert.throws(()=>nextBookedCount(count,1));
});

import {planStudentWeek, studentBookingIds} from '../src/services/bookingChanges.ts';
const weekPlan = (live,previous,selection,unavailable=false) =>
  planStudentWeek('studio','2026-W50','student',live,previous,new Set(selection),unavailable);

test('a stale student screen cannot remove a newer request or revive a deleted one',()=>{
  assert.throws(()=>weekPlan([confirmed],[pending],[]));
  assert.throws(()=>weekPlan([pending],[],[]));
  assert.throws(()=>weekPlan([],[pending],['class']));
  assert.throws(()=>weekPlan([pending],[{...pending,clientId:'other'}],[]));
  assert.throws(()=>weekPlan([pending],[{...pending,weekKey:'2026-W51'}],[]));
});

test('one cancellation per slot, no duplicate delta and no update to an already cancelled request',()=>{
  const duplicate = {...pending,id:'dup'};
  const result = weekPlan([confirmed,duplicate],[confirmed,duplicate],[]);
  assert.deepEqual(result.removed.map(item=>[item.booking.id,item.cancel]),[['item',true],['dup',false]]);
  assert.deepEqual(weekPlan([],[],[]).removed,[]);
  assert.equal(weekPlan([confirmed],[confirmed],[],true).removed[0].cancel,false);
  assert.equal(weekPlan([pending],[pending],[]).removed[0].cancel,false);
});

test('unchanged bookings stay in place and altered requests retain their status',()=>{
  const altered = {...pending,status:'ALTERED'};
  assert.deepEqual(weekPlan([confirmed],[confirmed],['class']).added,[]);
  assert.equal(weekPlan([altered],[altered],['other']).newStatus,'ALTERED');
  assert.equal(weekPlan([],[],['class']).newStatus,'PENDING');
});

test('two devices compute the same first new ID for one week state, independently of order',async()=>{
  const ids = await studentBookingIds('studio','2026-W50','student',['z','abc'],2);
  assert.equal(ids[0],(await studentBookingIds('studio','2026-W50','student',['abc','z'],1))[0]);
  assert.equal(ids[0],'ns2_6824e4700092614de429ac9d0472bc1ebfc1615edbdddddadc6af9b92c2b8a95');
  assert.notEqual(ids[0],ids[1]);
  assert.notEqual(ids[0],(await studentBookingIds('studio','2026-W51','student',['abc','z'],1))[0]);
  assert.notEqual(ids[0],(await studentBookingIds('studio','2026-W50','student',['abc'],1))[0]);
});

test('the weekly screen digest is order independent and binds all displayed booking fields',async()=>{
  const {studentWeekDigest} = await import('../src/services/bookingChanges.ts');
  const other = {...pending,id:'other'};
  const a = await studentWeekDigest([pending,other]);
  assert.match(a,/^[0-9a-f]{64}$/);
  assert.equal(a,await studentWeekDigest([other,{...pending,attendanceStatus:undefined,createdAt:123}]));
  for (const change of [{id:'new'},{userId:'other'},{clientId:'other'},{weekKey:'other'},
    {sessionId:'other'},{status:'CONFIRMED'},{attendanceStatus:'ABSENT'},{makeup:false},{requestedAtMillis:124}]) {
    assert.notEqual(a,await studentWeekDigest([{...pending,...change},other]));
  }
});

test('only a verified withdrawal changes the trainer error, never an unreadable or existing booking',async()=>{
  const {rethrowConfirmationError} = await import('../src/services/bookingChanges.ts');
  const failure = Object.assign(Error('rejected'),{code:'permission-denied'});
  let current = 'studio';
  const check = (probe,records=[pending],error=failure)=>rethrowConfirmationError(
    error,'studio',records,()=>current,probe);
  const original = e=>e===failure;
  await assert.rejects(check(async id=>id===pending.id),/A marcação foi alterada/);
  await assert.rejects(check(async()=>false),original);
  await assert.rejects(check(async()=>{throw Error('offline');}),original);
  let probes = 0;
  const count = async()=>{ probes++; return true; };
  await assert.rejects(check(count,[pending,confirmed]),original);
  await assert.rejects(check(count,[cancelled]),original);
  await assert.rejects(check(count,[pending],Error('offline')),/offline/);
  await assert.rejects(check(async()=>{current='other';return true;}),original);
  await assert.rejects(check(count),original);
  assert.equal(probes,0);
});
