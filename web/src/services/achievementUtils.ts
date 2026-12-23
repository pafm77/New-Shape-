export interface AchievementClientInput {
  id: string;
  weeklyGoalSessions?: number;
  weeklySessionLimit?: number;
}

export interface AchievementBookingInput {
  clientId: string;
  sessionId: string;
  status: string;
  attendanceStatus?: string;
}

export interface AchievementSessionInput {
  id: string;
  startMillis: number;
}

export interface AchievementLoadLogInput {
  clientId: string;
  exerciseName: string;
  numericKg: number;
  loggedAtMillis: number;
}

export interface AchievementAssessmentInput {
  clientId: string;
}

export interface AchievementFeedbackInput {
  clientId: string;
}

export type AchievementBadgeId =
  | 'first_workout'
  | 'ten_workouts'
  | 'twentyfive_workouts'
  | 'fifty_workouts'
  | 'streak_2w'
  | 'streak_4w'
  | 'pr_breaker'
  | 'tracker';

export interface AchievementBadgeResult {
  id: AchievementBadgeId;
  title: string;
  subtitle: string;
  unlocked: boolean;
  current: number;
  target: number;
  progressRatio: number;
  progressText: string;
}

export interface AchievementSummary {
  goal: number;
  totalWorkouts: number;
  bestStreak: number;
  prProgressionCount: number;
  loggedExercisesCount: number;
  assessmentsCount: number;
  feedbackCount: number;
  unlockedCount: number;
  lockedCount: number;
  overallRatio: number;
  nextBadge: AchievementBadgeResult | null;
  badges: AchievementBadgeResult[];
}

/**
 * Returns local midnight on Monday for the given epoch timestamp.
 * Uses calendar-day arithmetic so Europe/Lisbon DST transitions stay aligned.
 */
export function getMondayMidnightLocal(epochMillis: number): number {
  const d = new Date(epochMillis);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0=Sun, 1=Mon...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.getTime();
}

export function resolveWeeklyGoal(client: AchievementClientInput): number {
  if (client.weeklyGoalSessions && client.weeklyGoalSessions > 0) {
    return client.weeklyGoalSessions;
  }
  if (client.weeklySessionLimit && client.weeklySessionLimit > 0) {
    return client.weeklySessionLimit;
  }
  return 2;
}

/**
 * Computes all 8 student badges purely in memory from already-loaded data.
 * Strictly ignores future sessions, cancelled/waitlist bookings, ABSENT records,
 * invalid timestamps, and duplicate bookings for the same session.
 */
export function computeStudentAchievements(params: {
  client: AchievementClientInput;
  bookings: readonly AchievementBookingInput[];
  sessions: readonly AchievementSessionInput[];
  workoutLoadLogs: readonly AchievementLoadLogInput[];
  assessments: readonly AchievementAssessmentInput[];
  feedbackItems?: readonly AchievementFeedbackInput[];
  nowMillis?: number;
}): AchievementSummary {
  const {
    client,
    bookings,
    sessions,
    workoutLoadLogs,
    assessments,
    feedbackItems = [],
    nowMillis = Date.now(),
  } = params;

  const goal = resolveWeeklyGoal(client);
  const sessionStartById = new Map<string, number>();
  for (const s of sessions) {
    sessionStartById.set(s.id, s.startMillis);
  }

  const countedSessionIds = new Set<string>();
  const countByWeek = new Map<number, number>();

  for (const b of bookings) {
    if (b.clientId !== client.id) continue;
    if (b.status !== 'CONFIRMED') continue;
    if (b.attendanceStatus === 'ABSENT') continue;
    if (countedSessionIds.has(b.sessionId)) continue;

    const startMillis = sessionStartById.get(b.sessionId);
    if (
      startMillis === undefined ||
      !Number.isFinite(startMillis) ||
      startMillis <= 0 ||
      startMillis > nowMillis
    ) {
      continue;
    }

    countedSessionIds.add(b.sessionId);
    const weekStart = getMondayMidnightLocal(startMillis);
    countByWeek.set(weekStart, (countByWeek.get(weekStart) ?? 0) + 1);
  }

  const totalWorkouts = countedSessionIds.size;

  const metWeeks = Array.from(countByWeek.entries())
    .filter(([, count]) => count >= goal)
    .map(([weekStart]) => weekStart)
    .sort((a, b) => a - b);

  let bestStreak = 0;
  let run = 0;
  let previousWeek: number | null = null;
  for (const weekStart of metWeeks) {
    if (previousWeek !== null) {
      const expectedNext = new Date(previousWeek);
      expectedNext.setDate(expectedNext.getDate() + 7);
      run = expectedNext.getTime() === weekStart ? run + 1 : 1;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    previousWeek = weekStart;
  }

  const clientLogs = workoutLoadLogs.filter(
    (l) => l.clientId === client.id && Number.isFinite(l.numericKg) && l.numericKg > 0
  );
  const logsByExercise = new Map<string, AchievementLoadLogInput[]>();
  for (const l of clientLogs) {
    const key = l.exerciseName.trim().toLowerCase();
    if (!key) continue;
    const arr = logsByExercise.get(key) ?? [];
    arr.push(l);
    logsByExercise.set(key, arr);
  }

  let prProgressionCount = 0;
  logsByExercise.forEach((list) => {
    const sorted = [...list].sort((a, b) => a.loggedAtMillis - b.loggedAtMillis);
    if (sorted.length < 2) return;
    const firstKg = sorted[0].numericKg;
    const maxKg = Math.max(...sorted.map((x) => x.numericKg));
    if (maxKg > firstKg + 0.05) prProgressionCount += 1;
  });

  const loggedExercisesCount = logsByExercise.size;
  const prUnlocked = prProgressionCount > 0 || loggedExercisesCount >= 3;

  const assessmentsCount = assessments.filter((a) => a.clientId === client.id).length;
  const feedbackCount = feedbackItems.filter((f) => f.clientId === client.id).length;
  const trackingUnlocked = assessmentsCount >= 2 || feedbackCount >= 3;

  const clampRatio = (cur: number, target: number) =>
    Math.min(1, Math.max(0, target > 0 ? cur / target : 0));

  const badges: AchievementBadgeResult[] = [
    {
      id: 'first_workout',
      title: 'Primeiro Passo',
      subtitle: '1º treino concluído',
      unlocked: totalWorkouts >= 1,
      current: Math.min(totalWorkouts, 1),
      target: 1,
      progressRatio: clampRatio(totalWorkouts, 1),
      progressText: `${Math.min(totalWorkouts, 1)}/1`,
    },
    {
      id: 'ten_workouts',
      title: 'Em Ritmo',
      subtitle: '10 treinos feitos',
      unlocked: totalWorkouts >= 10,
      current: Math.min(totalWorkouts, 10),
      target: 10,
      progressRatio: clampRatio(totalWorkouts, 10),
      progressText: `${Math.min(totalWorkouts, 10)}/10`,
    },
    {
      id: 'twentyfive_workouts',
      title: 'Dedicação Total',
      subtitle: '25 treinos feitos',
      unlocked: totalWorkouts >= 25,
      current: Math.min(totalWorkouts, 25),
      target: 25,
      progressRatio: clampRatio(totalWorkouts, 25),
      progressText: `${Math.min(totalWorkouts, 25)}/25`,
    },
    {
      id: 'fifty_workouts',
      title: 'Lenda New Shape',
      subtitle: '50 treinos feitos',
      unlocked: totalWorkouts >= 50,
      current: Math.min(totalWorkouts, 50),
      target: 50,
      progressRatio: clampRatio(totalWorkouts, 50),
      progressText: `${Math.min(totalWorkouts, 50)}/50`,
    },
    {
      id: 'streak_2w',
      title: 'Ritmo Certo',
      subtitle: '2 semanas seguidas',
      unlocked: bestStreak >= 2,
      current: Math.min(bestStreak, 2),
      target: 2,
      progressRatio: clampRatio(bestStreak, 2),
      progressText: `${Math.min(bestStreak, 2)}/2 sem.`,
    },
    {
      id: 'streak_4w',
      title: 'Mês Perfeito',
      subtitle: '4 semanas seguidas',
      unlocked: bestStreak >= 4,
      current: Math.min(bestStreak, 4),
      target: 4,
      progressRatio: clampRatio(bestStreak, 4),
      progressText: `${Math.min(bestStreak, 4)}/4 sem.`,
    },
    {
      id: 'pr_breaker',
      title: 'Quebra-Recordes',
      subtitle: 'Subiu carga / PR',
      unlocked: prUnlocked,
      current: prUnlocked ? 1 : Math.min(loggedExercisesCount, 3),
      target: prUnlocked ? 1 : 3,
      progressRatio: prUnlocked ? 1 : clampRatio(loggedExercisesCount, 3),
      progressText:
        prProgressionCount > 0
          ? `${prProgressionCount} PR(s)`
          : `${Math.min(loggedExercisesCount, 3)}/3 ex.`,
    },
    {
      id: 'tracker',
      title: 'Foco & Evolução',
      subtitle: '2 avaliações ou 3 feedbacks',
      unlocked: trackingUnlocked,
      current: trackingUnlocked ? 1 : Math.min(assessmentsCount, 2),
      target: trackingUnlocked ? 1 : 2,
      progressRatio: trackingUnlocked
        ? 1
        : Math.max(clampRatio(assessmentsCount, 2), clampRatio(feedbackCount, 3)),
      progressText: trackingUnlocked
        ? 'Ativo ✓'
        : feedbackCount > 0 && assessmentsCount === 0
        ? `${feedbackCount}/3 feedback`
        : `${assessmentsCount}/2 aval.`,
    },
  ];

  const unlockedCount = badges.filter((b) => b.unlocked).length;
  const lockedBadges = badges.filter((b) => !b.unlocked);
  const nextBadge =
    lockedBadges.length === 0
      ? null
      : [...lockedBadges].sort((a, b) => b.progressRatio - a.progressRatio)[0];

  return {
    goal,
    totalWorkouts,
    bestStreak,
    prProgressionCount,
    loggedExercisesCount,
    assessmentsCount,
    feedbackCount,
    unlockedCount,
    lockedCount: lockedBadges.length,
    overallRatio: badges.length > 0 ? unlockedCount / badges.length : 0,
    nextBadge,
    badges,
  };
}
