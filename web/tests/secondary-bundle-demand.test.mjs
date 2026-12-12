import {test} from 'node:test';
import assert from 'node:assert/strict';
import {trainingAndAssessmentDemand as demand} from '../src/services/secondaryBundleDemand.ts';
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
