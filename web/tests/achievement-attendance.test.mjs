import { test } from 'node:test';
import assert from 'node:assert/strict';
import { achievementLoadProgress } from '../src/services/achievementLoadProgress.ts';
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

const load = (exerciseName,numericKg,loggedAtMillis,clientId='own') =>
  ({clientId,exerciseName,numericKg,loggedAtMillis});
test('load progression uses the earliest load and peak for each exercise', () => {
  const logs = [load(' Remo',13,3),load('remo ',10,1),load('REMO',8,4),
    load('B',10,1),load('b',10.05,2),load('C',14,1),load('C',12,1)];
  assert.deepEqual(achievementLoadProgress('own',logs),{prProgressionCount:1,loggedExercisesCount:3});
});
test('invalid and foreign loads do not count towards medals', () => {
  const logs = [load(' ',4,1),load('A',NaN,1),load('B',0,2),load('C',Infinity,3),load('D',10,4,'other')];
  assert.deepEqual(achievementLoadProgress('own',logs),{prProgressionCount:0,loggedExercisesCount:0});
});
test('large unsorted histories require no spread or reorder of input', () => {
  const logs = Array.from({length:150000}, (_,i) => load('A', i === 0 ? 50 : 10, 150000-i));
  assert.deepEqual(achievementLoadProgress('own',logs),{prProgressionCount:1,loggedExercisesCount:1});
  assert.equal(logs[0].numericKg,50);
});
