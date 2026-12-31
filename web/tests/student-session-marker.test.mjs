import assert from 'node:assert/strict';
import test from 'node:test';
import { isAccountUser } from '../src/services/studentSessionMarker.ts';

test('a student account is recognised after the feature is switched off', () => {
  assert.equal(isAccountUser({ uid: 'u1', email: 'ana@example.invalid' }, 'u1'), true);
  assert.equal(isAccountUser({ uid: 'u2', email: 'x@sem-email.invalid' }, null), true);
});

test('a trainer on the same device is not taken for a student', () => {
  assert.equal(isAccountUser({ uid: 'pt', email: 'pt@example.invalid' }, 'u1'), false);
  assert.equal(isAccountUser({ uid: 'pt', email: null }, null), false);
  assert.equal(isAccountUser(null, 'u1'), false);
});
