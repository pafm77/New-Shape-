'use strict';
const { requireSyntheticTestTarget } = require('../scripts/firestore-test-target.cjs');
const { projectId, host, port } = requireSyntheticTestTarget();
const assert = require('node:assert/strict');
assert.equal(process.env.GCP_PROJECT, projectId);
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, host + ':' + port);
const { initializeTestEnvironment, assertFails } = require('@firebase/rules-unit-testing');
const { test, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { reserveStoredAttempt } = require('./pin-attempt-store-prototype.cjs');
const { MAX_ATTEMPTS, WINDOW_MS } = require('./pin-verification-prototype.cjs');
let env;
const studio = 'synthetic-pt-a';
const clock = () => 1000000;
const refFor = (db, pt, student) => db.doc('users/' + pt + '/student_attempts/' + student);
before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: {
    host, port, rules: fs.readFileSync(path.join(__dirname, 'student-read-policy.rules'), 'utf8')
  }});
});
after(async () => { if (env) await env.cleanup(); });

test('concurrent reservations never exceed the allowed budget', { timeout: 90000 }, async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    // Two batches of concurrent calls, followed by another independent attempt.
    const all = [];
    for (let i=0; i<2; i++) {
      const results = await Promise.all([0,1,2].map(() => reserveStoredAttempt(db, studio, 'concurrent', clock)));
      all.push(...results);
    }
    assert.equal(all.filter(Boolean).length, MAX_ATTEMPTS);
    assert.equal(await reserveStoredAttempt(db, studio, 'concurrent', clock), false);
    assert.deepEqual((await refFor(db,studio,'concurrent').get()).data(), { startMs: clock(), count: MAX_ATTEMPTS });
  });
});
test('budgets are independent by studio and stable student identity', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await refFor(db,studio,'blocked').set({startMs:clock(),count:MAX_ATTEMPTS});
    assert.equal(await reserveStoredAttempt(db,studio,'blocked',clock), false);
    assert.equal(await reserveStoredAttempt(db,studio,'other',clock), true);
    assert.equal(await reserveStoredAttempt(db,'synthetic-pt-b','blocked',clock), true);
    assert.equal(await reserveStoredAttempt(db,studio,'blocked',() => clock()+WINDOW_MS), true);
  });
});
test('invalid persisted state denies reservation instead of resetting it', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await refFor(db,studio,'invalid').set({startMs:clock(),count:0});
    await assert.rejects(reserveStoredAttempt(db,studio,'invalid',clock));
    assert.deepEqual((await refFor(db,studio,'invalid').get()).data(), {startMs:clock(),count:0});
  });
});
test('experimental policy denies client access to the private counters', async () => {
  for (const uid of [studio,'synthetic-member-a']) {
    const db = env.authenticatedContext(uid).firestore();
    const ref = refFor(db,studio,'private-counter');
    await assertFails(ref.get());
    await assertFails(ref.set({startMs:clock(),count:1}));
    await assertFails(ref.delete());
  }
});
