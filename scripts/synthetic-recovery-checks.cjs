'use strict';
const assert = require('node:assert/strict');
const { isDeepStrictEqual } = require('node:util');
const { setTimeout: delay } = require('node:timers/promises');

// Two consecutive Mondays in Lisbon. Keep the fixture independent of the
// executor's clock, time zone and the current week in the application.
function agendaFixtures(userId) {
  const first = '2026-W51';
  const next = '2026-W52';
  const monday = Date.UTC(2026, 11, 14);
  const following = Date.UTC(2026, 11, 21);
  const week = (weekKey, startDateMillis) => ({ userId, weekKey, startDateMillis, published: true });
  const session = (weekKey, day, hour, personal = false) => ({
    userId, weekKey, dayOfWeek: 1, dateLabel: 'Segunda', timeLabel: hour + ':00',
    durationMinutes: 60, note: '', startMillis: day + hour * 3600000,
    capacity: personal ? 1 : 6, ptPrivatePersonal: personal, bookedCount: 1,
  });
  const booking = (clientId, sessionId, weekKey, status, attendanceStatus = '') => ({
    userId, clientId, sessionId, weekKey, status, attendanceStatus, requestedAtMillis: monday - 1000,
  });
  return [
    ['clients/synthetic-c', { userId, name: 'Aluno Fictício C', phone: '000000004', active: true }],
    ['weeks/' + first, week(first, monday)],
    ['weeks/' + next, week(next, following)],
    ['sessions/group', session(first, monday, 10)],
    ['sessions/private', session(first, monday, 14, true)],
    ['sessions/next-group', session(next, following, 10)],
    ['sessions/replacement', session(next, following, 16)],
    ['sessions/no-counter', { weekKey: first, startMillis: monday + 8 * 3600000, capacity: 1 }],
    ['bookings/no-counter', { clientId: 'synthetic-a', sessionId: 'no-counter', status: 'CONFIRMED' }],
    ['bookings/missed', booking('synthetic-a', 'group', first, 'CONFIRMED', 'ABSENT')],
    ['bookings/altered', booking('synthetic-c', 'group', first, 'ALTERED')],
    ['bookings/personal', booking('synthetic-a', 'private', first, 'CONFIRMED', 'PRESENT')],
    ['bookings/makeup', { ...booking('synthetic-a', 'next-group', next, 'CONFIRMED', 'PRESENT'), makeup: true }],
    ['bookings/pending', booking('synthetic-c', 'next-group', next, 'PENDING')],
    ['bookings/outgoing', booking('synthetic-a', 'replacement', next, 'CANCELLED')],
    ['bookings/substitute', booking('synthetic-c', 'replacement', next, 'CONFIRMED')],
  ];
}

// Check the links and recompute occupancy independently of the stored totals.
// The original sample includes older records without a userId or booking week.
function verifyAgenda(rows, studio) {
  const weeks = new Set();
  const sessions = new Map();
  const confirmed = new Map();
  for (const [path, data] of rows) {
    const [kind, id, nested] = path.split('/');
    if (nested || !['weeks', 'sessions', 'bookings', 'clients'].includes(kind)) continue;
    if (data.userId !== undefined) assert.equal(data.userId, studio, 'studio mismatch');
    if (kind === 'weeks') weeks.add(data.weekKey);
    if (kind === 'sessions') sessions.set(id, data);
  }
  for (const [path, booking] of rows) {
    if (!/^bookings\/[^/]+$/.test(path)) continue;
    const session = sessions.get(booking.sessionId);
    assert.ok(session, 'session missing');
    assert.ok(rows.has('clients/' + booking.clientId), 'client missing');
    if (booking.weekKey !== undefined) assert.equal(booking.weekKey, session.weekKey, 'week mismatch');
    assert.ok(['PENDING', 'ALTERED', 'CONFIRMED', 'CANCELLED'].includes(booking.status), 'unknown status');
    if (booking.status === 'CONFIRMED') {
      const clients = confirmed.get(booking.sessionId) ?? new Set();
      assert.ok(!clients.has(booking.clientId), 'duplicate confirmation');
      clients.add(booking.clientId);
      confirmed.set(booking.sessionId, clients);
    }
  }
  for (const [id, session] of sessions) {
    assert.ok(weeks.has(session.weekKey), 'week missing');
    const count = confirmed.get(id)?.size ?? 0;
    if (session.capacity !== undefined) assert.ok(count <= session.capacity, 'capacity exceeded');
    if (id === 'no-counter' && !Object.hasOwn(session, 'bookedCount')) continue;
    assert.equal(session.bookedCount, count, 'occupancy mismatch');
  }
}

// Model one atomic change. The two records carry the same timestamp, so a
// mixture of two even (or two odd) revisions cannot pass on occupancy alone.
function atRevision(initial, root, n, updatedAt) {
  const rows = new Map(initial);
  const booking = root + 'bookings/pending';
  const session = root + 'sessions/next-group';
  assert.ok(rows.has(booking) && rows.has(session));
  rows.set(booking, { ...rows.get(booking), status: n % 2 ? 'CONFIRMED' : 'PENDING', updatedAt });
  rows.set(session, { ...rows.get(session), bookedCount: n % 2 ? 2 : 1, updatedAt });
  return rows;
}

function checkRevision(n, final, mode) {
  assert.ok(Number.isSafeInteger(final) && final >= 3 && final <= 201, 'invalid final revision');
  // Revision 1 predates the export. Require evidence of at least one later write.
  assert.ok(Number.isSafeInteger(n) && n >= 2 && n <= final, 'invalid revision');
  assert.ok(mode === 'verify-final' || mode === 'verify-active', 'unknown verification');
  assert.ok(mode === 'verify-final' ? n === final : n < final, 'wrong recovery point');
}

async function copyWhileWriting(write, copy) {
  let revision = 1;
  await write(revision);
  let finished = false;
  const exporting = copy().finally(() => { finished = true; });
  async function changeAgenda() {
    do {
      await write(++revision);
      await delay(40);
    } while (!finished && revision < 200);
  }
  // Wait for both operations, including on failure, before closing the emulators.
  const results = await Promise.allSettled([exporting, changeAgenda()]);
  for (const result of results) if (result.status === 'rejected') throw result.reason;
  await write(++revision);
  return revision;
}

// Read each collection once. Only report known fixture paths on failure,
// never the contents of a document or an unexpected identifier.
async function checkSnapshot(db, expected, { requireEmpty = false } = {}) {
  const collections = new Set();
  for (const path of expected.keys()) collections.add(path.slice(0, path.lastIndexOf('/')));
  const restored = new Map();
  for (const path of collections) {
    const snapshot = await db.collection(path).get({ source: 'server' });
    if (requireEmpty) {
      assert.ok(snapshot.empty, 'Expected empty synthetic collection: ' + path);
      continue;
    }
    for (const doc of snapshot.docs) {
      assert.ok(expected.has(doc.ref.path), 'Unexpected document in synthetic collection: ' + path);
      restored.set(doc.ref.path, doc.data());
    }
  }
  if (requireEmpty) return;
  for (const [path, data] of expected) {
    // Access grants may have a synthetic Auth UID as their document ID.
    const collection = path.slice(0, path.lastIndexOf('/'));
    assert.ok(restored.has(path), 'Missing synthetic fixture in ' + collection);
    assert.ok(isDeepStrictEqual(restored.get(path), data), 'Fixture differs in ' + collection);
  }
  return restored;
}

module.exports = { agendaFixtures, verifyAgenda, checkSnapshot, atRevision, checkRevision, copyWhileWriting };
