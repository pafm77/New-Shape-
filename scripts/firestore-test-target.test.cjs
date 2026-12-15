'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { requireSyntheticTestTarget } = require('./firestore-test-target.cjs');

test('defaults to a fixed synthetic target', () => {
  assert.deepEqual(requireSyntheticTestTarget({}), { projectId: 'demo-new-shape', host: '127.0.0.1', port: 8085 });
});
test('accepts explicit matching local settings', () => {
  assert.equal(requireSyntheticTestTarget({
    GCP_PROJECT: 'demo-new-shape', GCLOUD_PROJECT: 'demo-new-shape',
    GOOGLE_CLOUD_PROJECT: 'demo-new-shape',
    FIRESTORE_EMULATOR_HOST: '127.0.0.1:8085', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  }).projectId, 'demo-new-shape');
});
test('rejects other project IDs and empty overrides for all supported aliases', () => {
  for (const key of ['GCP_PROJECT', 'GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT']) {
    for (const value of ['not-the-synthetic-project', '', ' demo-new-shape']) {
      assert.throws(() => requireSyntheticTestTarget({ [key]: value }), /Synthetic test project required/);
    }
  }
});
test('rejects malformed or nonlocal Firestore endpoints', () => {
  for (const endpoint of ['', '127.0.0.1:8085:extra', '127.0.0.1:8086', 'example.invalid:8085', 'http://127.0.0.1:8085', 'localhost:8085']) {
    assert.throws(() => requireSyntheticTestTarget({ FIRESTORE_EMULATOR_HOST: endpoint }), /Exact local Firestore/);
  }
});
test('rejects malformed or nonlocal Auth endpoints', () => {
  for (const endpoint of ['', '127.0.0.1:9099:extra', '127.0.0.1:9098', 'example.invalid:9099']) {
    assert.throws(() => requireSyntheticTestTarget({ FIREBASE_AUTH_EMULATOR_HOST: endpoint }), /Exact local Auth/);
  }
});
test('refuses inherited external credentials without printing their values', () => {
  for (const key of ['GOOGLE_APPLICATION_CREDENTIALS', 'FIREBASE_TOKEN', 'GOOGLE_OAUTH_ACCESS_TOKEN']) {
    assert.throws(() => requireSyntheticTestTarget({[key]:'synthetic-marker'}), error =>
      /Remove external credentials/.test(error.message) && !error.message.includes('synthetic-marker'));
  }
});
