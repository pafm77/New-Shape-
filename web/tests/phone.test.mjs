import test from 'node:test';
import assert from 'node:assert/strict';
import { toE164 } from '../src/services/phone.ts';

// Fictional numbers only.
test('Portuguese numbers in every stored form give one login identifier', () => {
  for (const input of ['910000001', '910 000 001', '+351 910 000 001', '00351910000001', '351910000001', '(91) 000-0001']) {
    assert.equal(toE164(input), '+351910000001', input);
  }
});

test('other country codes are kept, never cut to nine digits', () => {
  assert.equal(toE164('+55 11 91234-5678'), '+5511912345678');
  assert.equal(toE164('0044 7700 900123'), '+447700900123');
  assert.equal(toE164('7700900123', '+44'), '+447700900123');
});

test('invalid contacts are refused instead of guessed', () => {
  for (const input of ['', 'abc', '12345', '910000001 ou 910000002', '+351 810000001', '+35191000000', '91000000', '+1234567890123456']) {
    assert.equal(toE164(input), null, JSON.stringify(input));
  }
});
