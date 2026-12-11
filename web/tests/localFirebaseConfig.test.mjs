import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requireLocalTestOrigin, LOCAL_FIREBASE_CONFIG, LOCAL_HOST, LOCAL_PROJECT_ID, LOCAL_AUTH_PORT, LOCAL_FIRESTORE_PORT, LOCAL_DATABASE_ID } from '../src/localFirebaseConfig.ts';
for (const origin of ['http://127.0.0.1:5173', 'http://127.0.0.1:4173']) {
  test(`accept ${origin}`, () => assert.doesNotThrow(() => requireLocalTestOrigin(origin)));
}
for (const origin of ['https://newshape.vercel.app', 'https://preview.example.invalid', 'http://localhost:5173', 'http://127.0.0.1:9999', 'https://127.0.0.1:5173', '', 'http://127.0.0.1.evil.invalid:5173']) {
  test(`reject ${origin || 'empty'}`, () => assert.throws(() => requireLocalTestOrigin(origin)));
}
test('fixed synthetic configuration', () => {
  assert.equal(LOCAL_PROJECT_ID, 'demo-new-shape');
  assert.equal(LOCAL_FIREBASE_CONFIG.projectId, LOCAL_PROJECT_ID);
  assert.equal(LOCAL_HOST, '127.0.0.1');
  assert.equal(LOCAL_AUTH_PORT, 9099);
  assert.equal(LOCAL_FIRESTORE_PORT, 8085);
  assert.equal(LOCAL_DATABASE_ID, '(default)');
  assert.equal(Object.isFrozen(LOCAL_FIREBASE_CONFIG), true);
});
