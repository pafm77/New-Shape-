/**
 * Computes the representative repetition count for volume calculations.
 * - Handles NxM sets-by-reps notation (e.g. "3x12" -> 12).
 * - Averages all positive integers found (e.g. "10-12" -> 11, "12, 11, 10" -> 11).
 * - Falls back to 10 when no positive rep count is present.
 */
export function parseRepAverage(reps: string): number {
  const setsByReps = reps.match(/^\s*\d+\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*$/i);
  if (setsByReps) {
    const value = Number(setsByReps[1].replace(',', '.'));
    if (Number.isFinite(value) && value > 0) return value;
  }
  const matches = reps.match(/\d+/g);
  if (!matches || matches.length === 0) return 10;
  const nums = matches.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return 10;
  return nums.reduce((sum, n) => sum + n, 0) / nums.length;
}
