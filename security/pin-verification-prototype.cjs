'use strict';
// Experimental trusted-side primitives only. No HTTP handler, SDK or production connection.
const { pbkdf2, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const derive = promisify(pbkdf2);
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;

async function verifyCompatiblePin(pin, storedHash) {
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin) || typeof storedHash !== 'string') return false;
  const parts = storedHash.trim().split('$');
  if (parts.length !== 4) return false;
  const [algo, iterStr, salt, expected] = parts;
  const iterations = Number(iterStr);
  if (algo !== 'pbkdf2_sha256' || !Number.isInteger(iterations) || iterations < 1000 || iterations > 200000 ||
      !/^[0-9a-f]{16,64}$/i.test(salt) || !/^[0-9a-f]{64}$/i.test(expected)) return false;
  const computed = await derive(pin, 'newshape-pin:' + salt.toLowerCase(), iterations, 32, 'sha256');
  return timingSafeEqual(computed, Buffer.from(expected, 'hex'));
}

// Pure transition. A trusted service must reserve in a single atomic transaction
// keyed by studio and stable student identity BEFORE any verification.
// Never accept timestamps or attempt counters supplied by the client.
function reservePinAttempt(previous, now) {
  if (!Number.isSafeInteger(now) || now < 0 || now > Number.MAX_SAFE_INTEGER - WINDOW_MS) throw new Error('Invalid trusted clock');
  if (previous !== null) {
    if (!previous || !Number.isSafeInteger(previous.startMs) || previous.startMs < 0 ||
        previous.startMs > now || !Number.isSafeInteger(previous.count) ||
        previous.count < 1 || previous.count > MAX_ATTEMPTS) throw new Error('Invalid attempt state');
    if (now - previous.startMs < WINDOW_MS) {
      if (previous.count >= MAX_ATTEMPTS) return { allowed: false, state: { ...previous } };
      return { allowed: true, state: { startMs: previous.startMs, count: previous.count + 1 } };
    }
  }
  return { allowed: true, state: { startMs: now, count: 1 } };
}
module.exports = { verifyCompatiblePin, reservePinAttempt, MAX_ATTEMPTS, WINDOW_MS };
