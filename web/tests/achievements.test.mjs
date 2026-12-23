import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeStudentAchievements,
  getMondayMidnightLocal,
} from '../src/services/achievementUtils.ts';

function makeWeekSessionsAndBookings(countPerWeek, weeksAgoList, clientId = 'c1', nowMillis = Date.UTC(2026, 11, 23, 12, 0, 0)) {
  const sessions = [];
  const bookings = [];
  let seq = 0;
  for (const wAgo of weeksAgoList) {
    // Base Monday at 10:00 local-ish UTC relative to reference Monday (2026-12-21)
    for (let i = 0; i < countPerWeek; i++) {
      seq += 1;
      const d = new Date(nowMillis);
      d.setHours(10, 0, 0, 0);
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - wAgo * 7 + i);
      const id = `s-${seq}`;
      sessions.push({ id, startMillis: d.getTime() });
      bookings.push({ clientId, sessionId: id, status: 'CONFIRMED', attendanceStatus: 'PRESENT' });
    }
  }
  return { sessions, bookings };
}

const byId = (summary, id) => summary.badges.find((b) => b.id === id);

test('ignores future confirmed, cancelled, waitlist, ABSENT, duplicate, and invalid sessions for workouts and streaks', () => {
  const now = new Date(2026, 11, 23, 12, 0, 0).getTime(); // Wed Dec 23 2026
  const pastMon = new Date(2026, 11, 21, 9, 0, 0).getTime();
  const futureThu = new Date(2026, 11, 24, 9, 0, 0).getTime();
  const futureNextMon = new Date(2026, 11, 28, 9, 0, 0).getTime();
  const futureWeek2 = new Date(2027, 0, 4, 9, 0, 0).getTime();
  const futureWeek3 = new Date(2027, 0, 11, 9, 0, 0).getTime();

  const sessions = [
    { id: 'past-1', startMillis: pastMon },
    { id: 'cancelled-1', startMillis: pastMon - 86_400_000 * 7 },
    { id: 'absent-1', startMillis: pastMon - 86_400_000 * 14 },
    { id: 'invalid-0', startMillis: 0 },
    { id: 'invalid-nan', startMillis: Number.NaN },
    { id: 'future-1', startMillis: futureThu },
    { id: 'future-2', startMillis: futureNextMon },
    { id: 'future-3', startMillis: futureWeek2 },
    { id: 'future-4', startMillis: futureWeek3 },
  ];

  const bookings = [
    { clientId: 'c1', sessionId: 'past-1', status: 'CONFIRMED', attendanceStatus: '' },
    // Duplicate of same session must only count once
    { clientId: 'c1', sessionId: 'past-1', status: 'CONFIRMED', attendanceStatus: 'PRESENT' },
    // Other client must be ignored
    { clientId: 'c2', sessionId: 'past-1', status: 'CONFIRMED', attendanceStatus: 'PRESENT' },
    { clientId: 'c1', sessionId: 'cancelled-1', status: 'CANCELLED', attendanceStatus: '' },
    { clientId: 'c1', sessionId: 'absent-1', status: 'CONFIRMED', attendanceStatus: 'ABSENT' },
    { clientId: 'c1', sessionId: 'invalid-0', status: 'CONFIRMED', attendanceStatus: 'PRESENT' },
    { clientId: 'c1', sessionId: 'invalid-nan', status: 'CONFIRMED', attendanceStatus: 'PRESENT' },
    // Future confirmed bookings across 4 consecutive weeks must NEVER grant streak_2w or streak_4w
    { clientId: 'c1', sessionId: 'future-1', status: 'CONFIRMED', attendanceStatus: '' },
    { clientId: 'c1', sessionId: 'future-2', status: 'CONFIRMED', attendanceStatus: '' },
    { clientId: 'c1', sessionId: 'future-3', status: 'CONFIRMED', attendanceStatus: '' },
    { clientId: 'c1', sessionId: 'future-4', status: 'CONFIRMED', attendanceStatus: '' },
  ];

  const summary = computeStudentAchievements({
    client: { id: 'c1', weeklyGoalSessions: 1 },
    bookings,
    sessions,
    workoutLoadLogs: [],
    assessments: [],
    feedbackItems: [],
    nowMillis: now,
  });

  assert.equal(summary.totalWorkouts, 1);
  assert.equal(summary.bestStreak, 1);
  assert.equal(byId(summary, 'first_workout').unlocked, true);
  assert.equal(byId(summary, 'streak_2w').unlocked, false);
  assert.equal(byId(summary, 'streak_4w').unlocked, false);
});

test('evaluates all 8 medal thresholds accurately including 1/10/25/50 workouts and 2w/4w streaks', () => {
  const now = new Date(2026, 11, 23, 18, 0, 0).getTime();

  // 0 workouts baseline
  const zero = computeStudentAchievements({
    client: { id: 'c1' },
    bookings: [],
    sessions: [],
    workoutLoadLogs: [],
    assessments: [],
    feedbackItems: [],
    nowMillis: now,
  });
  assert.equal(zero.goal, 2); // default fallback
  assert.equal(zero.unlockedCount, 0);
  assert.equal(zero.lockedCount, 8);
  assert.ok(zero.nextBadge !== null);

  // 9 workouts (below ten_workouts) + 3 consecutive weeks (below streak_4w)
  const nine = makeWeekSessionsAndBookings(3, [1, 2, 3], 'c1', now);
  const s9 = computeStudentAchievements({
    client: { id: 'c1', weeklySessionLimit: 3 },
    bookings: nine.bookings,
    sessions: nine.sessions,
    workoutLoadLogs: [],
    assessments: [{ clientId: 'c1' }],
    feedbackItems: [{ clientId: 'c1' }, { clientId: 'c1' }],
    nowMillis: now,
  });
  assert.equal(s9.goal, 3);
  assert.equal(s9.totalWorkouts, 9);
  assert.equal(s9.bestStreak, 3);
  assert.equal(byId(s9, 'first_workout').unlocked, true);
  assert.equal(byId(s9, 'ten_workouts').unlocked, false);
  assert.equal(byId(s9, 'streak_2w').unlocked, true);
  assert.equal(byId(s9, 'streak_4w').unlocked, false);
  assert.equal(byId(s9, 'tracker').unlocked, false);
  assert.equal(s9.nextBadge.id, 'ten_workouts');

  // 50 workouts across 25 weeks (2/week) + PR progression + 3 feedbacks => all 8 unlocked
  const weeks = Array.from({ length: 25 }, (_, i) => i + 1);
  const fifty = makeWeekSessionsAndBookings(2, weeks, 'c1', now);
  const s50 = computeStudentAchievements({
    client: { id: 'c1', weeklyGoalSessions: 2 },
    bookings: fifty.bookings,
    sessions: fifty.sessions,
    workoutLoadLogs: [
      { clientId: 'c1', exerciseName: 'Supino ', numericKg: 40, loggedAtMillis: 1000 },
      { clientId: 'c1', exerciseName: ' supino', numericKg: 42.5, loggedAtMillis: 2000 },
    ],
    assessments: [],
    feedbackItems: [{ clientId: 'c1' }, { clientId: 'c1' }, { clientId: 'c1' }],
    nowMillis: now,
  });
  assert.equal(s50.totalWorkouts, 50);
  assert.equal(s50.bestStreak, 25);
  assert.equal(s50.unlockedCount, 8);
  assert.equal(s50.lockedCount, 0);
  assert.equal(s50.nextBadge, null);
  assert.equal(s50.prProgressionCount, 1);
  assert.equal(byId(s50, 'fifty_workouts').unlocked, true);
  assert.equal(byId(s50, 'pr_breaker').progressText, '1 PR(s)');
  assert.equal(byId(s50, 'tracker').unlocked, true);
});

test('handles PR tolerance (+0.05 kg) and 3-distinct-exercises unlock rule', () => {
  const now = Date.now();
  // +0.05 kg does NOT unlock PR progression
  const tiny = computeStudentAchievements({
    client: { id: 'c1' },
    bookings: [],
    sessions: [],
    workoutLoadLogs: [
      { clientId: 'c1', exerciseName: 'Agachamento', numericKg: 50, loggedAtMillis: 100 },
      { clientId: 'c1', exerciseName: 'Agachamento', numericKg: 50.05, loggedAtMillis: 200 },
    ],
    assessments: [],
    nowMillis: now,
  });
  assert.equal(byId(tiny, 'pr_breaker').unlocked, false);
  assert.equal(byId(tiny, 'pr_breaker').progressText, '1/3 ex.');

  // 3 distinct logged exercises unlocks pr_breaker even without progression
  const three = computeStudentAchievements({
    client: { id: 'c1' },
    bookings: [],
    sessions: [],
    workoutLoadLogs: [
      { clientId: 'c1', exerciseName: 'Ex A', numericKg: 20, loggedAtMillis: 100 },
      { clientId: 'c1', exerciseName: 'Ex B', numericKg: 30, loggedAtMillis: 200 },
      { clientId: 'c1', exerciseName: 'Ex C', numericKg: 40, loggedAtMillis: 300 },
    ],
    assessments: [],
    nowMillis: now,
  });
  assert.equal(byId(three, 'pr_breaker').unlocked, true);
  assert.equal(byId(three, 'pr_breaker').progressText, '3/3 ex.');
});

test('keeps streaks contiguous across Europe/Lisbon DST transitions and year boundaries', () => {
  const prevTz = process.env.TZ;
  process.env.TZ = 'Europe/Lisbon';
  try {
    // Year boundary: Mon 2026-12-28 through Sun 2027-01-10 (2 consecutive weeks)
    const nowYear = new Date(2027, 0, 15, 12, 0, 0).getTime();
    const yearRes = computeStudentAchievements({
      client: { id: 'c1', weeklyGoalSessions: 1 },
      sessions: [
        { id: 'y1', startMillis: new Date(2026, 11, 31, 22, 0, 0).getTime() }, // Thu of week 2026-12-28
        { id: 'y2', startMillis: new Date(2027, 0, 1, 9, 0, 0).getTime() },   // Fri of SAME week 2026-12-28
        { id: 'y3', startMillis: new Date(2027, 0, 4, 8, 0, 0).getTime() },   // Mon of week 2027-01-04
      ],
      bookings: [
        { clientId: 'c1', sessionId: 'y1', status: 'CONFIRMED' },
        { clientId: 'c1', sessionId: 'y2', status: 'CONFIRMED' },
        { clientId: 'c1', sessionId: 'y3', status: 'CONFIRMED' },
      ],
      workoutLoadLogs: [],
      assessments: [],
      nowMillis: nowYear,
    });
    assert.equal(getMondayMidnightLocal(new Date(2026, 11, 31, 22, 0, 0).getTime()),
                 getMondayMidnightLocal(new Date(2027, 0, 1, 9, 0, 0).getTime()));
    assert.equal(yearRes.bestStreak, 2);
    assert.equal(byId(yearRes, 'streak_2w').unlocked, true);

    // Europe/Lisbon DST spring-forward (2026-03-29) & fall-back (2026-10-25)
    const nowDst = new Date(2026, 10, 5, 12, 0, 0).getTime();
    const springRes = computeStudentAchievements({
      client: { id: 'c1', weeklyGoalSessions: 1 },
      sessions: [
        { id: 'sp1', startMillis: new Date(2026, 2, 24, 10, 0, 0).getTime() }, // week before spring DST
        { id: 'sp2', startMillis: new Date(2026, 2, 31, 10, 0, 0).getTime() }, // week after spring DST
        { id: 'fa1', startMillis: new Date(2026, 9, 20, 10, 0, 0).getTime() }, // week before fall DST
        { id: 'fa2', startMillis: new Date(2026, 9, 27, 10, 0, 0).getTime() }, // week after fall DST
      ],
      bookings: [
        { clientId: 'c1', sessionId: 'sp1', status: 'CONFIRMED' },
        { clientId: 'c1', sessionId: 'sp2', status: 'CONFIRMED' },
        { clientId: 'c1', sessionId: 'fa1', status: 'CONFIRMED' },
        { clientId: 'c1', sessionId: 'fa2', status: 'CONFIRMED' },
      ],
      workoutLoadLogs: [],
      assessments: [],
      nowMillis: nowDst,
    });
    assert.equal(springRes.totalWorkouts, 4);
    assert.equal(springRes.bestStreak, 2);
    assert.equal(byId(springRes, 'streak_2w').unlocked, true);
  } finally {
    if (prevTz === undefined) delete process.env.TZ;
    else process.env.TZ = prevTz;
  }
});
