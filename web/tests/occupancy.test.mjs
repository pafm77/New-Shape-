import { test } from 'node:test';
import assert from 'node:assert/strict';
import { occupancyCandidates, confirmedBySession } from '../src/services/occupancy.ts';

const booking = (sessionId, status = 'CONFIRMED') => ({ sessionId, status });

test('only upcoming classes whose count disagrees are checked', () => {
  const sessions = [
    { id: 'passada', startMillis: 10, bookedCount: 5 },
    { id: 'certa', startMillis: 200, bookedCount: 1 },
    { id: 'errada', startMillis: 200, bookedCount: 0 },
    { id: 'antiga', startMillis: 200, bookedCount: 2 }, // booked before the downloaded window
    { id: 'sem-campo', startMillis: 200 },
  ];
  assert.deepEqual(occupancyCandidates(sessions, [booking('certa'), booking('errada'), booking('errada', 'PENDING')], 100), [
    { sessionId: 'errada', observed: 0 },
    { sessionId: 'antiga', observed: 2 },
    { sessionId: 'sem-campo', observed: undefined },
  ]);
});

test('counts confirmed bookings only', () => {
  const counts = confirmedBySession([booking('a'), booking('a'), booking('a', 'CANCELLED'), booking('b', 'ALTERED')]);
  assert.deepEqual([...counts], [['a', 2]]);
});
