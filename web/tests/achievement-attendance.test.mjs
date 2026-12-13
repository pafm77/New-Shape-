import { test } from 'node:test';
import assert from 'node:assert/strict';
import { achievementAttendance } from '../src/services/achievementAttendance.ts';

const date = (day) => new Date(2026, 11, day, 12).getTime();
const now = date(13);
const session = (id, day) => ({ id, startMillis: date(day) });
const booking = (sessionId, overrides={}) => ({ clientId:'own', sessionId, status:'CONFIRMED', attendanceStatus:'PRESENT', ...overrides });

test('only own confirmed non-absent past sessions count, once per session', () => {
  const sessions = [session('a',1),session('b',2),session('future',15),session('absent',3),session('foreign',4),session('pending',5)];
  const bookings = [booking('a'),booking('a'),booking('b',{attendanceStatus:''}),booking('future'),booking('absent',{attendanceStatus:'ABSENT'}),booking('foreign',{clientId:'other'}),booking('pending',{status:'PENDING'}),booking('missing')];
  assert.deepEqual(achievementAttendance('own',bookings,sessions,2,now),{totalWorkouts:2,bestStreak:1});
});
test('future bookings cannot unlock a multi-week streak; two past weeks can', () => {
  const sessions=[session('w1',1),session('w2',8),session('w3',15)];
  const bookings=sessions.map(s=>booking(s.id));
  assert.deepEqual(achievementAttendance('own',bookings,sessions,1,now),{totalWorkouts:2,bestStreak:2});
});
test('empty or missing history unlocks no attendance badges', () => {
  assert.deepEqual(achievementAttendance('own',[booking('missing')],[],1,now),{totalWorkouts:0,bestStreak:0});
});
