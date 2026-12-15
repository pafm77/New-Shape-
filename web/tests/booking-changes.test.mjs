import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planBookingChange, nextBookedCount} from '../src/services/bookingChanges.ts';

const pending = {id:'item',userId:'studio',clientId:'student',weekKey:'2026-W50',sessionId:'class',
  status:'PENDING',requestedAtMillis:123,attendanceStatus:''};
const confirmed = {...pending,status:'CONFIRMED'};
const cancelled = {...pending,status:'CANCELLED'};
const plan = (mode,expected,live)=>planBookingChange('studio',mode,expected,live);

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
    {weekKey:'2026-W51'},{requestedAtMillis:124},{attendanceStatus:'PRESENT'},{status:'CANCELLED'}]) {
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
