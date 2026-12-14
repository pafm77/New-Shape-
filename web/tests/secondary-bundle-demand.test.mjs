import {test} from 'node:test';
import assert from 'node:assert/strict';
import {trainingAndAssessmentDemand as demand, trainingReads, withBundleReadiness} from '../src/services/secondaryBundleDemand.ts';
test('PT browsing clients does not load plans or assessments',()=>{
  assert.deepEqual(demand('PT','clients','agenda'),{training:false,assessments:false});
});
test('opening a client profile needs plans and assessments for all existing functions',()=>{
  assert.deepEqual(demand('PT','clients','agenda',true),{training:true,assessments:true});
});
test('PT training and assessment tabs keep their original data requirements',()=>{
  assert.deepEqual(demand('PT','training','agenda'),{training:true,assessments:false});
  assert.deepEqual(demand('PT','assessment','agenda'),{training:true,assessments:true});
  assert.deepEqual(demand('PT','home','agenda',true),{training:false,assessments:false});
});
test('student portal data requirements remain unchanged',()=>{
  assert.deepEqual(demand('STUDENT','clients','agenda',true),{training:false,assessments:false});
  assert.deepEqual(demand('STUDENT','clients','treino'),{training:true,assessments:false});
  assert.deepEqual(demand('STUDENT','clients','avaliacao'),{training:true,assessments:true});
});

test('refresh marks only its module not ready and preserves other readiness',()=>{
  const before = {training:true,assessments:true,payments:true,templates:false,announcements:false};
  const refreshing = withBundleReadiness(before,'training',false);
  assert.deepEqual(refreshing,{...before,training:false});
  assert.equal(before.training,true);
  assert.equal(withBundleReadiness(refreshing,'training',false),refreshing);
  assert.deepEqual(withBundleReadiness(refreshing,'training',true),before);
});
test('a failed refresh stays eligible for retry without changing independent modules',()=>{
  const before={training:true,assessments:true};
  const afterFailure=withBundleReadiness(before,'assessments',false);
  assert.equal(afterFailure.assessments,false);
  assert.equal(afterFailure.training,true);
  assert.deepEqual(withBundleReadiness(afterFailure,'assessments',true),before);
});

test('achievement details skip plans and exercises; a later training visit fills only missing groups', () => {
  const started = new Set();
  const issue = reason => trainingReads(reason).filter(key => !started.has(key) && started.add(key));
  assert.deepEqual(issue('achievements'), ['workoutLogs','feedback','assessments']);
  assert.deepEqual(issue('achievements'), []);
  assert.deepEqual(issue('training'), ['training']);
  assert.deepEqual(issue('training'), []);
});
test('feedback changes do not request the catalogue, plans or logs', () => {
  assert.deepEqual(trainingReads('feedback'), ['feedback']);
  assert.deepEqual(trainingReads('training'), ['training','workoutLogs','feedback']);
});
