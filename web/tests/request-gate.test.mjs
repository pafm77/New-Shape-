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

test('ten dirty events during one fetch require only one trailing fetch', () => {
  const gate = createRequestGate();
  gate.activate();
  let requests = 0;
  const first = gate.begin('training');
  requests++;
  assert.ok(first);
  for (let i=0; i<10; i++) assert.equal(gate.queueRefresh('training'), false);
  assert.equal(gate.finish('training', first), true);
  const trailing = gate.begin('training');
  requests++;
  assert.ok(trailing);
  assert.equal(gate.finish('training', trailing), false);
  assert.equal(requests, 2);
});
test('a later mutation during the trailing refresh is retained', () => {
  const gate = createRequestGate();
  gate.activate();
  const first = gate.begin('training');
  assert.equal(gate.queueRefresh('training'), false);
  assert.equal(gate.finish('training', first), true);
  const second = gate.begin('training');
  assert.equal(gate.queueRefresh('training'), false);
  assert.equal(gate.finish('training', second), true);
  const third = gate.begin('training');
  assert.equal(gate.finish('training', third), false);
});
test('queued refreshes cannot survive a session change or stale completion', () => {
  const gate = createRequestGate();
  gate.activate();
  const first = gate.begin('training');
  gate.queueRefresh('training');
  gate.invalidate();
  assert.equal(gate.queueRefresh('training'), false);
  gate.activate();
  const current = gate.begin('training');
  assert.equal(gate.finish('training', first), false);
  assert.equal(gate.finish('training', current), false);
});
test('different bundles retain independent refresh scheduling', () => {
  const gate = createRequestGate();
  gate.activate();
  const training = gate.begin('training');
  const payments = gate.begin('payments');
  assert.equal(gate.queueRefresh('training'), false);
  assert.equal(gate.finish('payments', payments), false);
  assert.equal(gate.finish('training', training), true);
  assert.equal(gate.queueRefresh('assessments'), true);
});
