import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequestGate } from '../src/services/requestGate.ts';

test('inactive lifecycle cannot start a request', () => {
  const gate = createRequestGate();
  assert.equal(gate.begin('training'), null);
});
test('deduplicates ordinary requests independently by key', () => {
  const gate = createRequestGate();
  gate.activate();
  const first = gate.begin('training');
  assert.ok(first);
  assert.equal(gate.begin('training'), null);
  assert.ok(gate.begin('payments'));
  assert.equal(gate.isCurrent('training', first), true);
  gate.finish('training', first);
  assert.equal(gate.has('training'), false);
  assert.ok(gate.begin('training'));
});
test('new refresh supersedes old result and old cleanup', () => {
  const gate = createRequestGate();
  gate.activate();
  const first = gate.begin('training');
  const second = gate.begin('training', true);
  assert.ok(first && second);
  assert.equal(gate.isCurrent('training', first), false);
  gate.finish('training', first);
  assert.equal(gate.isCurrent('training', second), true);
});
test('invalidating and reactivating cannot revive pending work', () => {
  const gate = createRequestGate();
  gate.activate();
  const old = gate.begin('training');
  gate.invalidate();
  assert.equal(gate.isCurrent('training', old), false);
  assert.equal(gate.begin('training', true), null);
  gate.activate();
  const current = gate.begin('training');
  gate.finish('training', old);
  assert.equal(gate.isCurrent('training', old), false);
  assert.equal(gate.isCurrent('training', current), true);
});
test('separate lifecycles do not share results', () => {
  const a = createRequestGate();
  const b = createRequestGate();
  a.activate();
  b.activate();
  const first = a.begin('training');
  const second = b.begin('training');
  a.invalidate();
  assert.equal(a.isCurrent('training', first), false);
  assert.equal(b.isCurrent('training', first), false);
  assert.equal(b.isCurrent('training', second), true);
});
