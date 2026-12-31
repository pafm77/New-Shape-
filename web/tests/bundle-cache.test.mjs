import test from 'node:test';
import assert from 'node:assert/strict';
import { REUSE_MILLIS, canReuse, loadSnapshots, newestEvent } from '../src/services/bundleCache.ts';

const NOW = 1_800_000_000_000;
const stamp = { at: NOW - 60_000, counts: [2, 0] };

test('a copy fetched a moment ago can be shown again', () => {
  assert.equal(canReuse(stamp, { now: NOW }), true);
});

test('an old copy, a missing one or one from the future is fetched again', () => {
  assert.equal(canReuse(null, { now: NOW }), false);
  assert.equal(canReuse(stamp, { now: stamp.at + REUSE_MILLIS }), false);
  assert.equal(canReuse(stamp, { now: stamp.at - 1 }), false);
});

test('reloading the page or asking for fresh data goes to the server', () => {
  assert.equal(canReuse(stamp, { now: NOW, reloaded: true }), false);
  assert.equal(canReuse(stamp, { now: NOW, fresh: true }), false);
});

function fakes({ cache = [], server = [], stored = null } = {}) {
  const calls = { cache: 0, server: 0 };
  const storage = new Map(stored ? [['k', JSON.stringify(stored)]] : []);
  const snap = (size, fromCache) => ({ size, metadata: { fromCache } });
  return {
    calls,
    storage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    saved: () => JSON.parse(storage.get('k') ?? 'null'),
    fromCache: async (q) => { calls.cache += 1; return snap(cache[q] ?? 0, true); },
    fromServer: async (q) => { calls.server += 1; return snap(server[q]?.size ?? server[q] ?? 0, server[q]?.offline ?? false); },
  };
}

test('the first fetch goes to the server and is remembered', async () => {
  const f = fakes({ server: [2, 0] });
  const result = await loadSnapshots({ key: 'k', sources: [0, 1], now: NOW, ...f });
  assert.equal(result.fetchedAt, null);
  assert.deepEqual(f.calls, { cache: 0, server: 2 });
  assert.deepEqual(f.saved(), { at: NOW, counts: [2, 0] });
});

test('within the window the copy on the device is used and nothing is read', async () => {
  const f = fakes({ cache: [2, 0], stored: stamp });
  const result = await loadSnapshots({ key: 'k', sources: [0, 1], now: NOW, ...f });
  assert.equal(result.fetchedAt, stamp.at);
  assert.deepEqual(f.calls, { cache: 2, server: 0 });
  assert.equal(f.saved().at, stamp.at, 'reusing does not extend the window');
});

test('if the device lost part of the copy, everything comes from the server', async () => {
  const f = fakes({ cache: [1, 0], server: [2, 0], stored: stamp });
  const result = await loadSnapshots({ key: 'k', sources: [0, 1], now: NOW, ...f });
  assert.equal(result.fetchedAt, null);
  assert.equal(f.calls.server, 2);
});

test('a missing query is skipped and keeps its place', async () => {
  const f = fakes({ server: [3, 0, 1] });
  const { snapshots } = await loadSnapshots({ key: 'k', sources: [null, 0, 2], now: NOW, ...f });
  assert.equal(snapshots[0], null);
  assert.deepEqual(f.saved().counts, [0, 3, 1]);
});

test('an answer that came from the device because there was no network is not remembered', async () => {
  const f = fakes({ server: [{ size: 2, offline: true }, 0] });
  await loadSnapshots({ key: 'k', sources: [0, 1], now: NOW, ...f });
  assert.equal(f.saved(), null);
});

test('broken or blocked storage never stops the load', async () => {
  const f = fakes({ server: [1] });
  f.storage.getItem = () => '{not json';
  f.storage.setItem = () => { throw new Error('blocked'); };
  const { snapshots } = await loadSnapshots({ key: 'k', sources: [0], now: NOW, ...f });
  assert.equal(snapshots[0].size, 1);
});

test('the newest student event of one kind', () => {
  const list = [
    { type: 'FEEDBACK', timestampMillis: 5 },
    { type: 'ASSESSMENT', timestampMillis: 9 },
    { type: 'FEEDBACK', timestampMillis: 7 },
  ];
  assert.equal(newestEvent(list, 'FEEDBACK'), 7);
  assert.equal(newestEvent(list, 'CANCELLED'), 0);
});
