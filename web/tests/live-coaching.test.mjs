import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLiveCoachingProgress,
  detectNewPersonalRecord,
  parseLoadValueKg,
} from '../src/services/liveCoachingUtils.ts';

test('parseLoadValueKg handles decimals, commas, units, and invalid strings', () => {
  assert.equal(parseLoadValueKg('42,5 kg'), 42.5);
  assert.equal(parseLoadValueKg('100kg'), 100);
  assert.equal(parseLoadValueKg('Peso corporal'), 0);
  assert.equal(parseLoadValueKg(''), 0);
});

test('computeLiveCoachingProgress aggregates completed sets, exercises, and multi-set volume accurately', () => {
  const items = [
    { id: 'i1', sets: 3, reps: '10-12', loadKg: '50 kg', lastRepsDone: '10' },
    { id: 'i2', sets: 2, reps: '12', loadKg: '20 kg' },
  ];
  const progress = computeLiveCoachingProgress({
    items,
    completedSetsByItemId: { i1: 3, i2: 1 },
    loadByItemId: { i1: '60 kg', i2: '22,5 kg' },
    repsByItemId: { i1: '12, 11, 10', i2: '12' }, // avg 11 * 60 * 3 = 1980; 12 * 22.5 * 1 = 270
  });

  assert.equal(progress.completedSets, 4);
  assert.equal(progress.totalSets, 5);
  assert.equal(progress.completedExercises, 1);
  assert.equal(progress.totalExercises, 2);
  assert.equal(progress.pct, 80);
  assert.equal(progress.totalVolumeKg, 2250);
});

test('detectNewPersonalRecord identifies genuine PRs above tolerance', () => {
  assert.deepEqual(detectNewPersonalRecord({ previousPrKg: 60, enteredLoadRaw: '60.02 kg' }), {
    isNewPr: false,
    previousKg: 60,
    newKg: 60.02,
  });
  assert.deepEqual(detectNewPersonalRecord({ previousPrKg: 60, enteredLoadRaw: '62,5 kg' }), {
    isNewPr: true,
    previousKg: 60,
    newKg: 62.5,
  });
  assert.deepEqual(detectNewPersonalRecord({ previousPrKg: 0, enteredLoadRaw: '40 kg' }), {
    isNewPr: true,
    previousKg: null,
    newKg: 40,
  });
});
