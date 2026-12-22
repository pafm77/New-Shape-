import { parseRepAverage } from '../utils/repUtils.ts';

export interface LiveCoachingItemLike {
  id: string;
  sets: number;
  reps: string;
  loadKg: string;
  lastRepsDone?: string;
}

export interface LiveCoachingProgress {
  completedSets: number;
  totalSets: number;
  completedExercises: number;
  totalExercises: number;
  pct: number;
  totalVolumeKg: number;
}

export function parseLoadValueKg(raw?: string): number {
  if (!raw) return 0;
  const match = raw.replace(',', '.').match(/\d+(\.\d+)?/);
  if (!match) return 0;
  const val = Number(match[0]);
  if (!Number.isFinite(val) || val < 0) return 0;
  return Math.min(2000, val);
}

/**
 * Computes real-time progress and total volume across the coached workout session.
 * Uses parseRepAverage so multi-set logs like "12, 11, 10" and "3x12" are averaged accurately.
 */
export function computeLiveCoachingProgress(params: {
  items: LiveCoachingItemLike[];
  completedSetsByItemId: Record<string, number>;
  loadByItemId: Record<string, string>;
  repsByItemId: Record<string, string>;
}): LiveCoachingProgress {
  const { items, completedSetsByItemId, loadByItemId, repsByItemId } = params;
  let totalSets = 0;
  let completedSets = 0;
  let completedExercises = 0;
  let totalVolumeKg = 0;

  for (const item of items) {
    const targetSets = Math.max(1, Math.round(item.sets || 1));
    const done = Math.max(0, Math.min(targetSets, completedSetsByItemId[item.id] ?? 0));
    totalSets += targetSets;
    completedSets += done;
    if (done >= targetSets) {
      completedExercises += 1;
    }
    if (done > 0) {
      const loadRaw = loadByItemId[item.id] ?? item.loadKg ?? '';
      const repsRaw = repsByItemId[item.id] ?? item.lastRepsDone ?? item.reps ?? '';
      const kg = parseLoadValueKg(loadRaw);
      const repsAvg = parseRepAverage(repsRaw);
      if (kg > 0 && repsAvg > 0) {
        totalVolumeKg += kg * repsAvg * done;
      }
    }
  }

  const pct = totalSets > 0 ? Math.min(100, Math.round((completedSets / totalSets) * 100)) : 0;
  return {
    completedSets,
    totalSets,
    completedExercises,
    totalExercises: items.length,
    pct,
    totalVolumeKg: Math.round(totalVolumeKg),
  };
}

export function detectNewPersonalRecord(params: {
  previousPrKg: number;
  enteredLoadRaw: string;
}): { isNewPr: boolean; previousKg: number | null; newKg: number } {
  const newKg = parseLoadValueKg(params.enteredLoadRaw);
  const prev = Number.isFinite(params.previousPrKg) && params.previousPrKg > 0 ? params.previousPrKg : 0;
  if (newKg <= 0) {
    return { isNewPr: false, previousKg: prev > 0 ? prev : null, newKg: 0 };
  }
  const isNewPr = newKg > prev + 0.05;
  return { isNewPr, previousKg: prev > 0 ? prev : null, newKg };
}
