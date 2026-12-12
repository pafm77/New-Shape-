'use strict';

// The test suite clears data between tests. Never accept a real project or a remote endpoint.
function requireSyntheticTestTarget(env = process.env) {
  const projectId = 'demo-new-shape';
  const firestoreEndpoint = '127.0.0.1:8085';
  const authEndpoint = '127.0.0.1:9099';
  for (const key of ['GCP_PROJECT', 'GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT']) {
    if (env[key] !== undefined && env[key] !== projectId) {
      throw new Error('Synthetic test project required');
    }
  }
  if (env.FIRESTORE_EMULATOR_HOST !== undefined && env.FIRESTORE_EMULATOR_HOST !== firestoreEndpoint) {
    throw new Error('Exact local Firestore emulator endpoint required');
  }
  if (env.FIREBASE_AUTH_EMULATOR_HOST !== undefined && env.FIREBASE_AUTH_EMULATOR_HOST !== authEndpoint) {
    throw new Error('Exact local Auth emulator endpoint required');
  }
  return Object.freeze({ projectId, host: '127.0.0.1', port: 8085 });
}

module.exports = { requireSyntheticTestTarget };
