type AchievementBooking = { clientId: string; sessionId: string; status: string; attendanceStatus: string };
type AchievementSession = { id: string; startMillis: number };

// Use the existing confirmed/non-absent criterion, only for distinct past sessions.
// No network or storage: callers supply the already available history.
export function achievementAttendance(clientId: string, bookings: readonly AchievementBooking[], sessions: readonly AchievementSession[], goal: number, now: number): { totalWorkouts: number; bestStreak: number } {
  const starts = new Map(sessions.map(s => [s.id, s.startMillis]));
  const counted = new Set<string>();
  const byWeek = new Map<number, number>();
  for (const b of bookings) {
    if (b.clientId !== clientId || b.status !== 'CONFIRMED' || b.attendanceStatus === 'ABSENT' || counted.has(b.sessionId)) continue;
    const start = starts.get(b.sessionId);
    if (start === undefined || !Number.isFinite(start) || start <= 0 || start > now) continue;
    counted.add(b.sessionId);
    const date = new Date(start);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    const week = date.getTime();
    byWeek.set(week, (byWeek.get(week) ?? 0) + 1);
  }
  let bestStreak = 0, run = 0, previous: number | null = null;
  for (const week of [...byWeek.keys()].filter(w => (byWeek.get(w) ?? 0) >= Math.max(1, goal)).sort((a,b) => a-b)) {
    const next = previous === null ? null : new Date(previous);
    if (next) next.setDate(next.getDate() + 7);
    run = next?.getTime() === week ? run + 1 : 1;
    bestStreak = Math.max(bestStreak, run);
    previous = week;
  }
  return { totalWorkouts: counted.size, bestStreak };
}
