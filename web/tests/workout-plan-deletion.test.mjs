import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlanDeletionBatches } from '../src/types/studio.ts';

// Fictional data only. Each batch commits atomically, so a plan and its
// exercises must travel together: a failed batch then leaves whole plans.
const items = (planId, n) => Array.from({ length: n }, (_, i) => ({ id: `${planId}_i${i}`, planId }));

test('a plan and all of its exercises are deleted in the same batch', () => {
  const planIds = ['p1', 'p2', 'p3'];
  const all = [...items('p1', 3), ...items('p2', 3), ...items('p3', 3)];
  const batches = buildPlanDeletionBatches(planIds, all, 8);
  assert.equal(batches.length, 2);
  for (const batch of batches) {
    assert.ok(batch.planIds.length + batch.itemIds.length <= 8);
    for (const itemId of batch.itemIds) {
      assert.ok(batch.planIds.includes(itemId.split('_')[0]), `${itemId} separated from its plan`);
    }
  }
  assert.deepEqual(batches.flatMap((b) => b.planIds), planIds);
  assert.deepEqual(batches.flatMap((b) => b.itemIds), all.map((i) => i.id));
});

test('a plan larger than a batch keeps its plan document until the last batch', () => {
  const batches = buildPlanDeletionBatches(['big'], items('big', 9), 4);
  assert.deepEqual(batches.map((b) => b.planIds), [[], [], ['big']]);
  assert.equal(batches.flatMap((b) => b.itemIds).length, 9);
  assert.ok(batches.every((b) => b.planIds.length + b.itemIds.length <= 4));
});

test('exercises of other plans are never included', () => {
  const batches = buildPlanDeletionBatches(['p1'], [...items('p1', 2), ...items('p2', 2)]);
  assert.deepEqual(batches, [{ planIds: ['p1'], itemIds: ['p1_i0', 'p1_i1'] }]);
});

test('an item listed twice is deleted once', () => {
  const twice = [...items('p1', 1), ...items('p1', 1)];
  assert.deepEqual(buildPlanDeletionBatches(['p1'], twice), [{ planIds: ['p1'], itemIds: ['p1_i0'] }]);
});

test('a plan without exercises is still deleted', () => {
  assert.deepEqual(buildPlanDeletionBatches(['p1'], []), [{ planIds: ['p1'], itemIds: [] }]);
});
