'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { verifyCompatiblePin, reservePinAttempt, MAX_ATTEMPTS, WINDOW_MS } = require('./pin-verification-prototype.cjs');
const vector = 'pbkdf2_sha256$50000$00112233445566778899aabbccddeeff$b6465f75bbdaf958c4d968e628f782c17d2dca877fefe3004c40b67aeb0e4fb3';
test('trusted verifier preserves the Android and web synthetic vector', async () => {
  assert.equal(await verifyCompatiblePin('0123', vector), true);
  assert.equal(await verifyCompatiblePin('1234', vector), false);
});
test('existing compatible uppercase hex and whitespace are accepted', async () => {
  const [algorithm, iterations, salt, digest] = vector.split('$');
  assert.equal(await verifyCompatiblePin('0123', ' ' + [algorithm, iterations, salt.toUpperCase(), digest.toUpperCase()].join('$') + ' '), true);
});
test('malformed, missing and out-of-bounds inputs are rejected', async () => {
  for (const hash of ['', null, 'invalid', vector.replace('$50000$', '$200001$'), vector.replace('$50000$', '$999$')]) {
    assert.equal(await verifyCompatiblePin('0123', hash), false);
  }
  for (const pin of ['123', '01234', 123, null, 'abcd']) assert.equal(await verifyCompatiblePin(pin, vector), false);
});
test('attempt reservation has a bounded allowance', () => {
  let state = null;
  for (let i=0; i<MAX_ATTEMPTS; i++) {
    const next = reservePinAttempt(state, 1000+i);
    assert.equal(next.allowed, true);
    state = next.state;
  }
  const denied = reservePinAttempt(state, 1010);
  assert.equal(denied.allowed, false);
  assert.deepEqual(denied.state, state);
});
test('attempt window expires at the defined boundary', () => {
  const state = { startMs: 1000, count: MAX_ATTEMPTS };
  assert.equal(reservePinAttempt(state, 1000 + WINDOW_MS - 1).allowed, false);
  assert.deepEqual(reservePinAttempt(state, 1000 + WINDOW_MS), { allowed: true, state: { startMs: 1000+WINDOW_MS, count: 1 } });
});
test('invalid state and backward clock fail closed', () => {
  for (const previous of [undefined, {}, {startMs:1001,count:1}, {startMs:0,count:0}, {startMs:0,count:6}]) {
    assert.throws(() => reservePinAttempt(previous, 1000));
  }
  assert.throws(() => reservePinAttempt(null, NaN));
});
