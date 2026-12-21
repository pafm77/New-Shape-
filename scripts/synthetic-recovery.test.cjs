'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { agendaFixtures, verifyAgenda, checkSnapshot, atRevision, checkRevision, copyWhileWriting } =
  require('./synthetic-recovery-checks.cjs');

const studio = 'synthetic-backup-pt';
function sample() {
  return new Map([
    ['clients/synthetic-a', { active: true }],
    ...agendaFixtures(studio),
  ]);
}

test('a missed confirmed session counts once, pending and altered requests do not', () => {
  const rows = sample();
  assert.equal(rows.get('bookings/missed').attendanceStatus, 'ABSENT');
  assert.equal(rows.get('bookings/makeup').makeup, true);
  assert.equal(rows.get('sessions/private').ptPrivatePersonal, true);
  verifyAgenda(rows, studio);
});

test('legacy records can omit owner and week on the booking, cancelled places stay free', () => {
  const rows = sample();
  rows.set('sessions/legacy', { weekKey: '2026-W51', bookedCount: 1 });
  rows.set('bookings/legacy', { clientId: 'synthetic-a', sessionId: 'legacy', status: 'CONFIRMED' });
  rows.set('bookings/cancelled', { clientId: 'synthetic-c', sessionId: 'legacy', status: 'CANCELLED' });
  verifyAgenda(rows, studio);
});

test('a substitute occupies one place and the original cancellation is preserved', () => {
  const rows = sample();
  const outgoing = rows.get('bookings/outgoing');
  const incoming = rows.get('bookings/substitute');
  assert.notEqual(outgoing.clientId, incoming.clientId);
  assert.equal(outgoing.sessionId, incoming.sessionId);
  assert.equal(outgoing.status, 'CANCELLED');
  assert.equal(incoming.status, 'CONFIRMED');
  assert.equal(rows.get('sessions/' + incoming.sessionId).bookedCount, 1);
  verifyAgenda(rows, studio);
  // Two different students may still be confirmed in a group.
  outgoing.status = 'CONFIRMED';
  rows.get('sessions/' + incoming.sessionId).bookedCount = 2;
  verifyAgenda(rows, studio);
});

test('rejects duplicate confirmations even when the counter equals the number of records', () => {
  const rows = sample();
  rows.set('bookings/legacy-copy', { ...rows.get('bookings/missed') });
  rows.get('sessions/group').bookedCount = 2;
  assert.throws(() => verifyAgenda(rows, studio), /duplicate confirmation/);
});

for (const [label, change, reason] of [
  ['missing week', rows => rows.delete('weeks/2026-W51'), /week missing/],
  ['missing client', rows => rows.delete('clients/synthetic-a'), /client missing/],
  ['missing session', rows => rows.delete('sessions/private'), /session missing/],
  ['wrong studio', rows => { rows.get('sessions/private').userId = 'synthetic-other-pt'; }, /studio mismatch/],
  ['wrong week', rows => { rows.get('bookings/makeup').weekKey = '2026-W51'; }, /week mismatch/],
  ['stale occupancy', rows => { rows.get('sessions/private').bookedCount = 0; }, /occupancy mismatch/],
  ['unexpected status', rows => { rows.get('bookings/missed').status = 'UNKNOWN'; }, /unknown status/],
]) {
  test('rejects ' + label + ' without repairing the snapshot', () => {
    const rows = sample();
    change(rows);
    const before = structuredClone(rows);
    assert.throws(() => verifyAgenda(rows, studio), reason);
    assert.deepEqual(rows, before);
  });
}

const expected = new Map([
  ['clients/a', { phone: '0123' }],
  ['clients/b', { active: false }],
  ['clients/a/history/item', { values: [0, null] }],
]);

function server(rows) {
  const reads = [];
  function collection(path) {
    return {
      async get(options) {
        assert.deepEqual(options, { source: 'server' });
        reads.push(path);
        const docs = [];
        for (const [key, value] of rows) {
          if (key.slice(0, key.lastIndexOf('/')) === path) {
            docs.push({ ref: { path: key }, data: () => value });
          }
        }
        return { docs, empty: docs.length === 0 };
      },
    };
  }
  return { collection, reads };
}

test('reads each collection once, including nested records, regardless of document order', async () => {
  const db = server([...expected].reverse());
  assert.deepEqual(await checkSnapshot(db, expected), expected);
  assert.deepEqual(db.reads, ['clients', 'clients/a/history']);
});

test('seed requires even the nested collection to be empty', async () => {
  await checkSnapshot(server([]), expected, { requireEmpty: true });
  const occupied = server([['clients/a/history/other', {}]]);
  await assert.rejects(checkSnapshot(occupied, expected, { requireEmpty: true }), /Expected empty/);
});

test('verify rejects a missing nested record or an unexpected path with the same count', async () => {
  const rows = new Map(expected);
  rows.delete('clients/a/history/item');
  await assert.rejects(checkSnapshot(server(rows), expected), /Missing synthetic fixture/);
  rows.set('clients/a/history/other', { values: [0, null] });
  await assert.rejects(checkSnapshot(server(rows), expected), /Unexpected document/);
});

test('verify rejects a changed data type without printing the document', async () => {
  const rows = new Map(expected);
  rows.set('clients/a', { phone: 123 });
  await assert.rejects(checkSnapshot(server(rows), expected), { message: 'Fixture differs in clients' });
});

test('an extra, missing or mismatched access grant fails without logging its identifier', async () => {
  const grants = new Map([['student_access/synthetic-uid', { active:true, locked:true }]]);
  const extra = new Map(grants).set('student_access/unexpected-id', { active:true });
  await assert.rejects(checkSnapshot(server(extra), grants),
    { message: 'Unexpected document in synthetic collection: student_access' });
  await assert.rejects(checkSnapshot(server([]), grants), { message: 'Missing synthetic fixture in student_access' });
  const wrong = [['student_access/synthetic-uid', { active:true, locked:false }]];
  await assert.rejects(checkSnapshot(server(wrong), grants), { message: 'Fixture differs in student_access' });
});

test('restoring legacy occupancy preserves the missing counter and checks the capacity', () => {
  const rows = sample();
  const slot = rows.get('sessions/no-counter');
  assert.ok(slot && !Object.hasOwn(slot, 'bookedCount'));
  verifyAgenda(rows, studio);
  assert.ok(!Object.hasOwn(slot, 'bookedCount'));
  rows.set('bookings/overflow', { ...rows.get('bookings/no-counter'), clientId:'synthetic-c' });
  assert.throws(() => verifyAgenda(rows, studio), /capacity exceeded/);
});

test('a current session must not silently lose its counter', () => {
  const rows = sample();
  delete rows.get('sessions/private').bookedCount;
  assert.throws(() => verifyAgenda(rows, studio), /occupancy mismatch/);
});

test('coherent intermediate states are distinct from the final copy', () => {
  const initial = sample();
  const saved = structuredClone(initial);
  for (const n of [2, 3, 4]) {
    const rows = atRevision(initial, '', n, n);
    verifyAgenda(rows, studio);
    assert.equal(rows.get('bookings/pending').status, n % 2 ? 'CONFIRMED' : 'PENDING');
    assert.equal(rows.get('sessions/next-group').bookedCount, n % 2 ? 2 : 1);
    checkRevision(n, 4, n === 4 ? 'verify-final' : 'verify-active');
    assert.throws(() => checkRevision(n, 4, n === 4 ? 'verify-active' : 'verify-final'));
  }
  assert.deepEqual(initial, saved);
});

test('a matching count does not hide records from two different revisions', async () => {
  const initial = sample();
  const expected = atRevision(initial, '', 3, 3);
  const mixed = new Map(expected);
  mixed.set('sessions/next-group', atRevision(initial, '', 1, 1).get('sessions/next-group'));
  verifyAgenda(mixed, studio);
  await assert.rejects(checkSnapshot(server(mixed), expected), /Fixture differs in sessions/);
});

test('missing, future and malformed revisions cannot be accepted', () => {
  for (const n of [undefined, '1', 0, 1, -1, 1.5, 6, NaN, Infinity]) {
    assert.throws(() => checkRevision(n, 5, 'verify-active'));
    assert.throws(() => checkRevision(n, 5, 'verify-final'));
  }
  for (const n of [1, 2, '5', NaN, Infinity]) {
    assert.throws(() => checkRevision(2, n, 'verify-active'));
  }
  assert.throws(() => checkRevision(2, 5, 'unexpected'));
});

test('the last write happens after the live export returns', async () => {
  const events = [];
  let release;
  const copied = new Promise(resolve => { release = resolve; });
  const result = await copyWhileWriting(async n => {
    events.push(n);
    if (n === 2) release();
  }, async () => {
    events.push('start');
    await copied;
    events.push('end');
  });
  assert.deepEqual(events, [1, 'start', 2, 'end', 3]);
  assert.equal(result, 3);
});

test('a failed live export cannot produce a final revision', async () => {
  const writes = [];
  await assert.rejects(copyWhileWriting(async n => { writes.push(n); }, async () => {
    throw Error('export failed');
  }), /export failed/);
  assert.deepEqual(writes, [1,2]);
});

test('a failed concurrent write aborts recovery even if the export succeeds', async () => {
  const writes = [];
  await assert.rejects(copyWhileWriting(async n => {
    writes.push(n);
    if (n === 2) throw Error('write failed');
  }, async () => {}), /write failed/);
  assert.deepEqual(writes, [1,2]);
});
