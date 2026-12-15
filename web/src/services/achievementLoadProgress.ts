type Load = {clientId: string; exerciseName: string; numericKg: number; loggedAtMillis: number};

// The existing medal only needs the earliest valid load and the maximum
// per exercise. Keep the first occurrence on ties, as with a stable sort.
export function achievementLoadProgress(clientId: string, logs: readonly Load[]) {
  const values = new Map<string, { first: Load; max: number }>();
  for (const log of logs) {
    if (log.clientId !== clientId || !Number.isFinite(log.numericKg) || log.numericKg <= 0 ||
        !Number.isFinite(log.loggedAtMillis)) continue;
    const name = log.exerciseName.trim().toLowerCase();
    if (!name) continue;
    const entry = values.get(name);
    if (!entry) {
      values.set(name, {first:log, max:log.numericKg});
    } else {
      if (log.loggedAtMillis < entry.first.loggedAtMillis) entry.first = log;
      entry.max = Math.max(entry.max, log.numericKg);
    }
  }
  let prProgressionCount = 0;
  for (const {first, max} of values.values()) {
    if (max > first.numericKg + 0.05) prProgressionCount++;
  }
  return {prProgressionCount, loggedExercisesCount:values.size};
}
