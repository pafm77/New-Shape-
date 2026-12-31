// The cost model against Google's own pricing examples for Firestore Enterprise.
import test from 'node:test';
import assert from 'node:assert/strict';
import { indexedUnits, scanUnits, openingToday } from './simulate-reads.mjs';

test('official example: 128 index entries of 256 B and 128 documents of 4 KiB are 136 units', () => {
  assert.equal(indexedUnits(128, 4096, 256), 136);
});

test('official example: scanning 100 documents of 1 KiB is 25 units', () => {
  assert.equal(scanUnits(100, 1024), 25);
});

test('a document found through an index costs at least one unit on its own', () => {
  assert.equal(indexedUnits(100, 500, 0), 100);
});

test('an index costs more than the scan when the query returns most of the collection', () => {
  assert.ok(indexedUnits(800, 500) > scanUnits(1000, 500));
});

test('opening the student area: indexes remove the growth with the number of students', () => {
  const open = (students, indexed) => openingToday({ students, plans: 3, weeks: 26, indexed });
  assert.equal(open(50, false), 669);
  assert.equal(open(50, true), 141);
  assert.equal(open(500, true), open(50, true));
});
