import test from 'node:test';
import assert from 'node:assert/strict';
import { findRelatedWorkoutPlans } from '../src/types/studio.ts';

// Fictional data only. "Related" decides what "Apagar da plataforma" deletes.
const plan = (id, clientId, overrides = {}) => ({
  id,
  userId: 'pt_ficticio',
  clientId,
  title: 'Treino A',
  splitLabel: 'Peito',
  sourcePlanId: '',
  createdAtMillis: 1_000,
  ...overrides,
});

const relatedIds = (target, all) => findRelatedWorkoutPlans(target, all).map((p) => p.id);

test('plans created separately with the same title and split are not related', () => {
  const a = plan('a', 'aluno_a', { createdAtMillis: 1_000 });
  const b = plan('b', 'aluno_b', { createdAtMillis: 2_000 });
  const c = plan('c', 'aluno_c', { title: ' treino a ', splitLabel: 'PEITO', createdAtMillis: 3_000 });
  assert.deepEqual(relatedIds(a, [a, b, c]), ['a']);
});

test('an independent duplicate never drags the original with it', () => {
  const original = plan('original', 'aluno_a', { createdAtMillis: 1_000 });
  const copy = plan('copy', 'aluno_b', { createdAtMillis: 5_000 });
  assert.deepEqual(relatedIds(copy, [original, copy]), ['copy']);
});

test('copies linked by sourcePlanId stay related, even when renamed', () => {
  const model = plan('model', '');
  const copy = plan('copy', 'aluno_a', { title: 'Outro nome', sourcePlanId: 'model', createdAtMillis: 2_000 });
  const other = plan('other', 'aluno_b', { createdAtMillis: 3_000 });
  assert.deepEqual(relatedIds(model, [model, copy, other]), ['model', 'copy']);
  assert.deepEqual(relatedIds(copy, [model, copy, other]), ['model', 'copy']);
});

test('group plans sharing a grp_ lineage stay related', () => {
  const a = plan('a', 'aluno_a', { sourcePlanId: 'grp_1' });
  const b = plan('b', 'aluno_b', { sourcePlanId: 'grp_1' });
  assert.deepEqual(relatedIds(a, [a, b]), ['a', 'b']);
});

test('legacy copies written in the same batch (no sourcePlanId) stay related', () => {
  const a = plan('a', 'aluno_a', { sourcePlanId: undefined, createdAtMillis: 7_000 });
  const b = plan('b', 'aluno_b', { sourcePlanId: undefined, createdAtMillis: 7_000 });
  const later = plan('later', 'aluno_c', { sourcePlanId: undefined, createdAtMillis: 9_000 });
  assert.deepEqual(relatedIds(a, [a, b, later]), ['a', 'b']);
});

test('a shared timestamp alone does not relate plans with different names', () => {
  const a = plan('a', 'aluno_a');
  const b = plan('b', 'aluno_a', { title: 'Treino B' });
  const c = plan('c', 'aluno_a', { splitLabel: 'Pernas' });
  assert.deepEqual(relatedIds(a, [a, b, c]), ['a']);
});

test('a missing creation timestamp is never treated as the same batch', () => {
  const a = plan('a', 'aluno_a', { createdAtMillis: 0 });
  const b = plan('b', 'aluno_b', { createdAtMillis: 0 });
  assert.deepEqual(relatedIds(a, [a, b]), ['a']);
});

// The only writers that stamp several copies with one createdAtMillis
// (group creation and "assign to students") always target different students.
test('same name and timestamp for one student is ambiguous and kept apart', () => {
  const a = plan('a', 'aluno_a');
  const b = plan('b', 'aluno_a');
  assert.deepEqual(relatedIds(a, [a, b]), ['a']);
});

test('an unassigned model is never related to a student plan by timestamp', () => {
  const model = plan('model', '');
  const assigned = plan('assigned', 'aluno_a');
  assert.deepEqual(relatedIds(model, [model, assigned]), ['model']);
  assert.deepEqual(relatedIds(assigned, [model, assigned]), ['assigned']);
});
