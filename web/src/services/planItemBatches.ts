/**
 * How plan ids are grouped to fetch their exercises. Without an index every query
 * reads the whole collection, so use as few as possible: 30 is the `in` limit, and
 * an individual student account is checked plan by plan (10 checks per query).
 */
export function planItemBatches(planIds: string[], checkedPerPlan: boolean): string[][] {
  const ids = Array.from(new Set(planIds));
  const size = checkedPerPlan ? 8 : 30;
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += size) batches.push(ids.slice(i, i + size));
  return batches;
}
