import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plansAddPatch, applyWorkoutPlansPatch, applyWorkoutPlanItemsPatch } from '../src/services/secondaryBundlePatch.ts';

const sentinel = { server: 'timestamp' };
const writes = [
  { id: 'novo', data: { userId: 'pt', clientId: 'ana', title: 'Pernas', splitLabel: 'A', createdAtMillis: 20, createdAt: sentinel, updatedAt: sentinel } },
  { id: 'item2', data: { userId: 'pt', planId: 'novo', exerciseName: 'Agachamento', orderIndex: 1, createdAt: sentinel, updatedAt: sentinel } },
  { id: 'item1', data: { userId: 'pt', planId: 'novo', exerciseName: 'Prensa', orderIndex: 0, createdAt: sentinel, updatedAt: sentinel } },
];
const oldPlan = { id: 'antigo', createdAtMillis: 10 };
const oldItem = { id: 'velho', planId: 'antigo', orderIndex: 0 };

test('saved plans and exercises appear without reading the database again', () => {
  const patch = plansAddPatch(writes);
  const plans = applyWorkoutPlansPatch([oldPlan], patch);
  assert.deepEqual(plans.map((p) => p.id), ['novo', 'antigo']);
  assert.equal(plans[0].title, 'Pernas');
  assert.ok(!('createdAt' in plans[0]) && !('updatedAt' in plans[0]));
  const items = applyWorkoutPlanItemsPatch([oldItem], patch);
  assert.deepEqual(items.map((i) => i.id), ['velho', 'item1', 'item2']);
});

test('applying twice does not duplicate', () => {
  const patch = plansAddPatch(writes);
  const once = applyWorkoutPlanItemsPatch([], patch);
  assert.equal(applyWorkoutPlanItemsPatch(once, patch).length, 2);
  assert.equal(applyWorkoutPlansPatch(applyWorkoutPlansPatch([], patch), patch).length, 1);
});
