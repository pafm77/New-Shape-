import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolvePtApproval } from '../src/services/ptApprovalState.ts';
const approved = { id: 'synthetic-pt-a', uid: 'synthetic-pt-a', status: 'APPROVED' };
test('approval is bound to the active identity', () => {
  assert.deepEqual(resolvePtApproval('synthetic-pt-a', 'synthetic-pt-a', approved), { ready: true, status: 'APPROVED' });
  assert.deepEqual(resolvePtApproval('synthetic-pt-b', 'synthetic-pt-a', approved), { ready: false, status: 'PENDING' });
});
test('unknown or signed-out identities are not approved', () => {
  assert.deepEqual(resolvePtApproval(null, 'synthetic-pt-a', approved), { ready: false, status: 'PENDING' });
  assert.deepEqual(resolvePtApproval('synthetic-pt-a', 'synthetic-pt-a', null), { ready: true, status: 'PENDING' });
});
test('record identity and path must agree', () => {
  assert.equal(resolvePtApproval('synthetic-pt-a', 'synthetic-pt-a', {...approved, id: 'synthetic-pt-b'}).status, 'PENDING');
  assert.equal(resolvePtApproval('synthetic-pt-a', 'synthetic-pt-a', {...approved, uid: 'synthetic-pt-b'}).status, 'PENDING');
});
test('pending and rejected states remain unchanged', () => {
  for (const status of ['PENDING', 'REJECTED']) {
    assert.equal(resolvePtApproval('synthetic-pt-a', 'synthetic-pt-a', {...approved, status}).status, status);
  }
});
