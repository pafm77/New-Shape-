import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAssessmentsPatch,
  applyExercisesPatch,
  applyFeedbackPatch,
  applyPaymentsPatch,
  applyTemplatesPatch,
  applyWorkoutLoadLogsPatch,
  applyWorkoutPlanItemsPatch,
  applyWorkoutPlansPatch,
} from '../src/services/secondaryBundlePatch.ts';

test('exercise upsert sorts by muscle group and name without mutating input', () => {
  const initial = [
    { id: 'e1', userId: 'pt', name: 'Remada', muscleGroup: 'Costas', equipment: 'Barra', instructions: '', custom: true },
  ];
  const next = applyExercisesPatch(initial, {
    kind: 'exerciseUpsert',
    record: { id: 'e2', userId: 'pt', name: 'Supino', muscleGroup: 'Peito', equipment: 'Barra', instructions: '', custom: true },
  });
  assert.equal(initial.length, 1);
  assert.deepEqual(next.map((e) => e.id), ['e1', 'e2']);
  const deleted = applyExercisesPatch(next, { kind: 'exerciseDelete', id: 'e1' });
  assert.deepEqual(deleted.map((e) => e.id), ['e2']);
});

test('plan schedule update and deletion preserve unrelated plans and items', () => {
  const plans = [
    { id: 'p1', userId: 'pt', clientId: 'c1', title: 'A', splitLabel: 'A', availableFromDate: '', activeUntilDate: '', createdAtMillis: 1 },
    { id: 'p2', userId: 'pt', clientId: 'c2', title: 'B', splitLabel: 'B', availableFromDate: '', activeUntilDate: '2026-12-31', createdAtMillis: 2 },
  ];
  const updated = applyWorkoutPlansPatch(plans, {
    kind: 'planUpdateSchedule',
    id: 'p1',
    availableFromDate: '2027-01-01',
    activeUntilDate: '2027-02-01',
  });
  assert.equal(updated[0].availableFromDate, '2027-01-01');
  assert.equal(updated[0].activeUntilDate, '2027-02-01');
  assert.equal(updated[1].activeUntilDate, '2026-12-31');

  const remaining = applyWorkoutPlansPatch(updated, { kind: 'plansDelete', planIds: ['p1'] });
  assert.deepEqual(remaining.map((p) => p.id), ['p2']);
});

test('workout plan item load, reps, superset link/ungroup, add, and delete patches preserve invariants', () => {
  const base = [
    { id: 'i1', userId: 'pt', planId: 'p1', exerciseId: 'ex1', exerciseName: 'Supino', muscleGroup: 'Peito', sets: 3, reps: '10', loadKg: '40 kg', lastLoadKg: '35 kg', lastRepsDone: '10', lastLoggedAtMillis: 100, restSeconds: 90, notes: '', orderIndex: 0, supersetGroup: '' },
  ];

  // Add item grouped with previous
  const afterAdd = applyWorkoutPlanItemsPatch(base, {
    kind: 'planItemUpsert',
    record: { id: 'i2', userId: 'pt', planId: 'p1', exerciseId: 'ex2', exerciseName: 'Crucifixo', muscleGroup: 'Peito', sets: 3, reps: '12', loadKg: '12 kg', lastLoadKg: '', lastRepsDone: '', lastLoggedAtMillis: 0, restSeconds: 60, notes: '', orderIndex: 1, supersetGroup: 'sg_1' },
    updatedPrevious: { id: 'i1', patch: { supersetGroup: 'sg_1', restSeconds: 0 } },
  });
  assert.equal(afterAdd[0].supersetGroup, 'sg_1');
  assert.equal(afterAdd[0].restSeconds, 0);
  assert.equal(afterAdd[1].id, 'i2');

  // Patch load + repsDone on i1
  const afterLoad = applyWorkoutPlanItemsPatch(afterAdd, {
    kind: 'planItemPatch',
    id: 'i1',
    patch: { loadKg: '45 kg', lastLoadKg: '40 kg', lastRepsDone: '12, 11, 10', lastLoggedAtMillis: 200 },
  });
  assert.equal(afterLoad[0].loadKg, '45 kg');
  assert.equal(afterLoad[0].lastRepsDone, '12, 11, 10');
  assert.equal(afterLoad[1].loadKg, '12 kg');

  // Remove i2 and restore lone i1
  const afterDelete = applyWorkoutPlanItemsPatch(afterLoad, {
    kind: 'planItemDelete',
    id: 'i2',
    updatedLone: { id: 'i1', patch: { supersetGroup: '', restSeconds: 60 } },
  });
  assert.equal(afterDelete.length, 1);
  assert.equal(afterDelete[0].supersetGroup, '');
  assert.equal(afterDelete[0].restSeconds, 60);
});

test('workout load log append deduplicates by id and keeps ascending order', () => {
  const log1 = { id: 'l1', userId: 'pt', clientId: 'c1', planId: 'p1', planItemId: 'i1', exerciseId: 'ex1', exerciseName: 'Supino', loadKg: '40 kg', repsDone: '10', numericKg: 40, loggedAtMillis: 100 };
  const log2 = { id: 'l2', userId: 'pt', clientId: 'c1', planId: 'p1', planItemId: 'i1', exerciseId: 'ex1', exerciseName: 'Supino', loadKg: '45 kg', repsDone: '12', numericKg: 45, loggedAtMillis: 200 };
  const once = applyWorkoutLoadLogsPatch([log2], { kind: 'workoutLogAppend', record: log1 });
  assert.deepEqual(once.map((l) => l.id), ['l1', 'l2']);
  const dedup = applyWorkoutLoadLogsPatch(once, { kind: 'workoutLogAppend', record: log1 });
  assert.equal(dedup, once);
});

test('assessments, feedback, templates, and payments patches keep exact sorting and immutability', () => {
  const a1 = { id: 'a1', userId: 'pt', clientId: 'c1', dateMillis: 100, weightKg: 70, ageYears: 30, heightCm: 175, sex: 'M', bodyFatPct: 15, muscleMassKg: 35, visceralFat: 5, bmi: 22.9, bmrKcal: 1650, notes: '' };
  const a2 = { ...a1, id: 'a2', dateMillis: 200, weightKg: 69 };
  const assessments = applyAssessmentsPatch([a2], { kind: 'assessmentUpsert', record: a1 });
  assert.deepEqual(assessments.map((a) => a.id), ['a1', 'a2']);
  assert.deepEqual(applyAssessmentsPatch(assessments, { kind: 'assessmentDelete', id: 'a1' }).map((a) => a.id), ['a2']);

  const f1 = { id: 'f1', userId: 'pt', clientId: 'c1', clientName: 'Ana', planId: 'p1', planTitle: 'A', rpe: 7, feeling: 'IDEAL', note: '', timestampMillis: 100 };
  const f2 = { ...f1, id: 'f2', timestampMillis: 300 };
  const feedback = applyFeedbackPatch([f1], { kind: 'feedbackUpsert', record: f2 });
  assert.deepEqual(feedback.map((f) => f.id), ['f2', 'f1']);
  assert.deepEqual(applyFeedbackPatch(feedback, { kind: 'feedbackDelete', id: 'f2' }).map((f) => f.id), ['f1']);

  const templates = applyTemplatesPatch([{ templateKey: 'k1', body: 'old' }], { kind: 'templateUpdateBody', templateKey: 'k1', body: 'new' });
  assert.equal(templates[0].body, 'new');

  const payments = applyPaymentsPatch([{ id: 'pay1' }, { id: 'pay2' }], { kind: 'paymentDelete', id: 'pay1' });
  assert.deepEqual(payments.map((p) => p.id), ['pay2']);
});
