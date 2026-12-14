import { matchesStudentSession, canReplacePin, validStudentId } from '../src/services/studentSession.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashStudentPin, verifyStudentPin, isValidFourDigitPin } from '../src/services/pinCrypto.ts';

// Synthetic reference vector generated independently with Python hashlib.
const fixture = 'pbkdf2_sha256$50000$00112233445566778899aabbccddeeff$b6465f75bbdaf958c4d968e628f782c17d2dca877fefe3004c40b67aeb0e4fb3';
test('existing compatible PIN format including leading zero', async () => {
  assert.equal(await verifyStudentPin('0123', fixture), true);
  assert.equal(await verifyStudentPin('1234', fixture), false);
  assert.equal(await verifyStudentPin('123', fixture), false);
});
test('reject invalid format without changing existing hash', async () => {
  assert.equal(await verifyStudentPin('0123', 'invalid'), false);
  assert.equal(isValidFourDigitPin('0123'), true);
  assert.equal(isValidFourDigitPin('12345'), false);
});
test('new synthetic hash retains cross-platform format', async () => {
  const hash = await hashStudentPin('0123');
  assert.match(hash, /^pbkdf2_sha256\$50000\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
  assert.equal(await verifyStudentPin('0123', hash), true);
});


const session = { memberUid: 'member', studioUid: 'studio', clientId: 'student', pinHash: fixture };
test('student confirmation belongs to this member, studio, student and current PIN only', () => {
  assert.ok(matchesStudentSession(session, 'member', 'studio', 'student', fixture));
  for (const field of Object.keys(session)) {
    assert.equal(matchesStudentSession({...session,[field]:'other'}, 'member', 'studio', 'student', fixture), false);
  }
  assert.equal(matchesStudentSession(null, 'member', 'studio', 'student', fixture), false);
  assert.equal(matchesStudentSession(session, undefined, 'studio', 'student', fixture), false);
});
test('a saved ID alone cannot resume an account without a PIN', () => {
  assert.equal(matchesStudentSession(null, 'member', 'studio', 'student', ''), false);
  assert.ok(matchesStudentSession({...session,pinHash:''}, 'member','studio','student',undefined));
  assert.equal(matchesStudentSession({...session,pinHash:''}, 'member','studio','student',fixture), false);
});
test('PIN changes require the last observed version, including first setup', () => {
  assert.ok(canReplacePin(undefined, ''));
  assert.ok(canReplacePin(fixture, fixture));
  assert.equal(canReplacePin(fixture, ''), false);
  assert.equal(canReplacePin('', fixture), false);
  assert.equal(canReplacePin('other', fixture), false);
  assert.equal(canReplacePin(false, ''), false);
});

test('portal selection accepts document IDs only', () => {
  assert.equal(validStudentId('a_B-01'), 'a_B-01');
  for (const id of [undefined, '', 'a/b', 'test test', 'x'.repeat(129)]) {
    assert.equal(validStudentId(id), '');
  }
});
