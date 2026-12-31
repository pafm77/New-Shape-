import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planItemBatches } from '../src/services/planItemBatches.ts';

const ids = Array.from({ length: 31 }, (_, i) => `p${i}`);

test('as few queries as the rules allow', () => {
  assert.deepEqual(planItemBatches(ids, false).map((b) => b.length), [30, 1]);
  // An individual account is checked plan by plan, and a query allows 10 checks.
  assert.deepEqual(planItemBatches(ids, true).map((b) => b.length), [8, 8, 8, 7]);
  assert.deepEqual(planItemBatches(ids.slice(0, 12), false).length, 1);
  assert.deepEqual(planItemBatches([], true), []);
});

test('every plan is asked for once', () => {
  assert.deepEqual(planItemBatches([...ids, ...ids], false).flat(), ids);
});
