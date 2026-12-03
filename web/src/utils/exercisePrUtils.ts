import {
  WorkoutLoadLogRecord,
  WorkoutPlanItemRecord,
  WorkoutPlanRecord,
} from '../types/studio';
import { parseNumericLoadKg } from '../components/ExerciseLastLoadBadge';

export function normalizeExerciseKey(exerciseId: string, exerciseName: string): string {
  const cleanName = exerciseName.trim().toLowerCase().replace(/\s+/g, ' ');
  return cleanName || exerciseId.trim().toLowerCase();
}

export interface ExercisePrEntry {
  exerciseName: string;
  prKg: number;
  prLabel: string;
  prDateMillis: number;
  latestKg: number;
  latestLabel: string;
  entriesCount: number;
}

/**
 * Computes each exercise's Personal Record (PR) and latest load for a given student
 * across both `workout_load_logs` and current/previous `workout_plan_items`.
 */
export function computeClientExercisePrs(params: {
  clientId: string;
  workoutLoadLogs: WorkoutLoadLogRecord[];
  workoutPlans: WorkoutPlanRecord[];
  workoutPlanItems: WorkoutPlanItemRecord[];
}): Map<string, ExercisePrEntry> {
  const { clientId, workoutLoadLogs, workoutPlans, workoutPlanItems } = params;
  const map = new Map<string, ExercisePrEntry>();

  const registerPoint = (
    exerciseId: string,
    exerciseName: string,
    loadLabel: string,
    numericKg: number,
    ts: number
  ) => {
    if (!exerciseName.trim() || !loadLabel.trim() || numericKg <= 0) return;
    const key = normalizeExerciseKey(exerciseId, exerciseName);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        exerciseName: exerciseName.trim(),
        prKg: numericKg,
        prLabel: loadLabel.trim(),
        prDateMillis: ts,
        latestKg: numericKg,
        latestLabel: loadLabel.trim(),
        entriesCount: 1,
      });
      return;
    }
    const nextPr = numericKg > existing.prKg;
    map.set(key, {
      exerciseName: existing.exerciseName,
      prKg: nextPr ? numericKg : existing.prKg,
      prLabel: nextPr ? loadLabel.trim() : existing.prLabel,
      prDateMillis: nextPr ? ts : existing.prDateMillis,
      latestKg: ts >= existing.prDateMillis ? numericKg : existing.latestKg,
      latestLabel: ts >= existing.prDateMillis ? loadLabel.trim() : existing.latestLabel,
      entriesCount: existing.entriesCount + 1,
    });
  };

  workoutLoadLogs
    .filter((l) => l.clientId === clientId)
    .sort((a, b) => a.loggedAtMillis - b.loggedAtMillis)
    .forEach((l) => {
      const kg = l.numericKg > 0 ? l.numericKg : parseNumericLoadKg(l.loadKg) ?? 0;
      registerPoint(l.exerciseId, l.exerciseName, l.loadKg, kg, l.loggedAtMillis);
    });

  const clientPlanIds = new Set(
    workoutPlans.filter((p) => p.clientId === clientId).map((p) => p.id)
  );
  workoutPlanItems
    .filter((i) => clientPlanIds.has(i.planId))
    .forEach((item) => {
      const currentKg = parseNumericLoadKg(item.loadKg) ?? 0;
      const lastKg = parseNumericLoadKg(item.lastLoadKg) ?? 0;
      const key = normalizeExerciseKey(item.exerciseId, item.exerciseName);
      const alreadyHasLogs = map.has(key);
      if (!alreadyHasLogs) {
        if (lastKg > 0 && item.lastLoadKg) {
          registerPoint(
            item.exerciseId,
            item.exerciseName,
            item.lastLoadKg,
            lastKg,
            Math.max(0, (item.lastLoggedAtMillis || Date.now()) - 86_400_000)
          );
        }
        if (currentKg > 0 && item.loadKg) {
          registerPoint(
            item.exerciseId,
            item.exerciseName,
            item.loadKg,
            currentKg,
            item.lastLoggedAtMillis || Date.now()
          );
        }
      } else {
        // Still update PR if current item's loadKg exceeds logged PR
        const existing = map.get(key)!;
        if (currentKg > existing.prKg && item.loadKg) {
          map.set(key, {
            ...existing,
            prKg: currentKg,
            prLabel: item.loadKg.trim(),
            prDateMillis: item.lastLoggedAtMillis || Date.now(),
          });
        }
      }
    });

  return map;
}
