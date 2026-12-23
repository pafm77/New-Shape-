import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRepAverage } from '../src/utils/repUtils.ts';

test('parseRepAverage preserves single and range values', () => {
  assert.equal(parseRepAverage('12'), 12);
  assert.equal(parseRepAverage('10-12'), 11);
  assert.equal(parseRepAverage('8 - 12 reps'), 10);
});

test('parseRepAverage averages all logged sets instead of only the first two', () => {
  assert.equal(parseRepAverage('12, 11, 10'), 11);
  assert.equal(parseRepAverage('12, 10, 8'), 10);
  assert.equal(parseRepAverage('12 / 10 / 8 / 6'), 9);
});

test('parseRepAverage handles sets x reps notation', () => {
  assert.equal(parseRepAverage('3x12'), 12);
  assert.equal(parseRepAverage('4 × 10'), 10);
  assert.equal(parseRepAverage(' 3X8 '), 8);
});

test('parseRepAverage falls back to 10 on blank, zero or non-numeric strings', () => {
  assert.equal(parseRepAverage(''), 10);
  assert.equal(parseRepAverage('   '), 10);
  assert.equal(parseRepAverage('0'), 10);
  assert.equal(parseRepAverage('até falha'), 10);
});
