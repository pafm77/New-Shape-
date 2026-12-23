// New Shape 2.0.1 — PROTOTYPE ONLY. Trusted student-access endpoint for
// Cloudflare Workers (Free plan candidate). Not deployed and not imported by
// the web or Android apps. Uses only Web Crypto + fetch (workerd compatible).
//
// Semantics are ported from security/student-binding-prototype.cjs,
// security/pin-attempt-store-prototype.cjs and
// security/pin-verification-prototype.cjs: a verified Firebase Auth member is
// bound to ONE existing student (clientId) after an online, rate-limited PIN
// check. Firestore rules (security/student-read-policy.rules) then allow that
// member to read only that student's documents. Existing PIN hashes, phone
// numbers and documents are reused unchanged.
//
// Secrets (production only, never in Git): FIREBASE_SA_EMAIL, FIREBASE_SA_KEY.

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
export const getLimits = () => ({ MAX_ATTEMPTS, WINDOW_MS });
const MAX_BODY = 2048;
const ID = /^[a-zA-Z0-9_-]{1,128}$/;
const PHONE = /^[92][0-9]{8}$/;
const enc = new TextEncoder();

class Denied extends Error { constructor(status = 403) { super('denied'); this.status = status; } }
const deny = (status) => { throw new Denied(status); };
const validId = (v) => typeof v === 'string' && ID.test(v);

// ---------- PIN verification (compatible with pbkdf2_sha256$iter$salt$hash) ----------
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
function sameHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
export function parsePinHash(stored) {
  if (typeof stored !== 'string') return null;
  const parts = stored.trim().split('$');
  if (parts.length !== 4) return null;
  const [algo, iterStr, salt, expected] = parts;
  const iterations = Number(iterStr);
  // Workers caps PBKDF2 at 100 000 iterations; current hashes use 50 000.
  if (algo !== 'pbkdf2_sha256' || !Number.isInteger(iterations) || iterations < 1000 || iterations > 100000 ||
      !/^[0-9a-f]{16,64}$/i.test(salt) || !/^[0-9a-f]{64}$/i.test(expected)) return null;
  return { iterations, salt: salt.toLowerCase(), expected: expected.toLowerCase() };
}
export async function derivePin(pin, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('newshape-pin:' + salt), iterations }, key, 256);
  return hex(bits);
}
export async function verifyCompatiblePin(pin, stored) {
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) return false;
  const parsed = parsePinHash(stored);
  if (!parsed) return false;
  return sameHex(await derivePin(pin, parsed.salt, parsed.iterations), parsed.expected);
}
// Pure transition, identical to pin-verification-prototype.cjs.
export function reservePinAttempt(previous, now) {
  if (!Number.isSafeInteger(now) || now < 0) throw new Error('Invalid trusted clock');
  if (previous) {
    if (!Number.isSafeInteger(previous.startMs) || previous.startMs < 0 || previous.startMs > now ||
        !Number.isSafeInteger(previous.count) || previous.count < 1 || previous.count > MAX_ATTEMPTS)
      throw new Error('Invalid attempt state');
    if (now - previous.startMs < WINDOW_MS) {
      if (previous.count >= MAX_ATTEMPTS) return { allowed: false, state: previous };
      return { allowed: true, state: { startMs: previous.startMs, count: previous.count + 1 } };
    }
  }
  return { allowed: true, state: { startMs: now, count: 1 } };
}
export function versionOf(data) {
  const value = Object.hasOwn(data, 'accessVersion') ? data.accessVersion : 0;
  return Number.isInteger(value) && value >= 0 && value <= 2147483647 ? value : null;
}

// ---------- Firestore REST codec ----------
function decode(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return { timestamp: v.timestampValue };
  if ('mapValue' in v) return decodeFields(v.mapValue.fields || {});
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decode);
  return { unsupported: true };
}
const decodeFields = (fields) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, decode(v)]));
function encode(v) {
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (Number.isSafeInteger(v)) return { integerValue: String(v) };
  throw new Error('Unsupported value');
}
const encodeFields = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, encode(v)]));

// ---------- Google credentials (production) ----------
const b64url = (input) => {
  const bytes = typeof input === 'string' ? enc.encode(input) : new Uint8Array(input);
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
let cachedAccess = null;
async function serviceAccessToken(env, now) {
  if (cachedAccess && cachedAccess.until > now + 60000) return cachedAccess.token;
  const pem = env.FIREBASE_SA_KEY.replace(/-----[^-]+-----|\s/g, '');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const iat = Math.floor(now / 1000);
  const unsigned = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64url(JSON.stringify({
    iss: env.FIREBASE_SA_EMAIL, scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 }));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(unsigned));
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + unsigned + '.' + b64url(sig) });
  if (!res.ok) deny(503);
  const json = await res.json();
  cachedAccess = { token: json.access_token, until: now + json.expires_in * 1000 };
  return cachedAccess.token;
}

let cachedKeys = null;
async function verifyIdTokenProduction(token, env, now) {
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) deny(401);
  const header = JSON.parse(new TextDecoder().decode(fromB64url(h)));
  const claims = JSON.parse(new TextDecoder().decode(fromB64url(p)));
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') deny(401);
  if (!cachedKeys || cachedKeys.until < now) {
    const res = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
    if (!res.ok) deny(503);
    cachedKeys = { keys: (await res.json()).keys, until: now + 3600000 };
  }
  const jwk = cachedKeys.keys.find((k) => k.kid === header.kid);
  if (!jwk) deny(401);
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromB64url(s), enc.encode(h + '.' + p))) deny(401);
  const sec = Math.floor(now / 1000);
  if (claims.aud !== env.FIREBASE_PROJECT_ID || claims.iss !== 'https://securetoken.google.com/' + env.FIREBASE_PROJECT_ID ||
      !(claims.exp > sec) || !(claims.iat <= sec + 300) || !validId(claims.sub)) deny(401);
  return { uid: claims.sub, email: claims.email };
}

// ---------- Environment adapter ----------
// Emulator mode is refused unless every endpoint is loopback; it can never be
// combined with production secrets.
export function createBackend(env, now = Date.now) {
  const emulator = env.EMULATOR === '1';
  if (emulator) {
    for (const host of [env.FIRESTORE_EMULATOR_HOST, env.AUTH_EMULATOR_HOST]) {
      if (!/^127\.0\.0\.1:\d{2,5}$/.test(host || '')) throw new Error('Loopback emulator required');
    }
    if (env.FIREBASE_SA_KEY || !String(env.FIREBASE_PROJECT_ID).startsWith('demo-')) throw new Error('Emulator mode refused');
  } else if (!env.FIREBASE_SA_KEY || !env.FIREBASE_SA_EMAIL || !validId(env.FIREBASE_PROJECT_ID)) {
    throw new Error('Missing configuration');
  }
  const root = (emulator ? 'http://' + env.FIRESTORE_EMULATOR_HOST : 'https://firestore.googleapis.com') +
    '/v1/projects/' + env.FIREBASE_PROJECT_ID + '/databases/(default)/documents';
  const name = (path) => 'projects/' + env.FIREBASE_PROJECT_ID + '/databases/(default)/documents/' + path;
  async function call(url, body, method = 'POST') {
    const auth = emulator ? 'Bearer owner' : 'Bearer ' + await serviceAccessToken(env, now());
    const res = await fetch(url, { method, headers: { Authorization: auth, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(8000) });
    if (res.status === 404) return null;
    if (res.status === 409) { const e = new Error('contention'); e.retry = true; throw e; }
    if (!res.ok) deny(503);
    return res.json();
  }
  const get = async (path, transaction) => {
    if (transaction) {
      const rows = await call(root + ':batchGet', { documents: [name(path)], transaction });
      const found = (rows || []).find((r) => r.found)?.found;
      return found ? decodeFields(found.fields || {}) : null;
    }
    const doc = await call(root + '/' + path, undefined, 'GET');
    return doc ? decodeFields(doc.fields || {}) : null;
  };
  return {
    get: (path) => get(path),
    async query(parent, field, values, limit) {
      const rows = await call(root + '/' + parent + ':runQuery', { structuredQuery: {
        from: [{ collectionId: 'clients' }],
        where: { fieldFilter: { field: { fieldPath: field }, op: 'IN', value: { arrayValue: { values: values.map(encode) } } } },
        limit } });
      return (rows || []).filter((r) => r.document).map((r) => ({ id: r.document.name.split('/').pop(), data: decodeFields(r.document.fields || {}) }));
    },
    // Optimistic transaction with retry on contention. `work` returns writes.
    async transaction(work) {
      for (let attempt = 0; attempt < 10; attempt++) {
        const { transaction } = await call(root + ':beginTransaction', {});
        let result;
        try { result = await work({ get: (path) => get(path, transaction) }); } catch (e) {
          await call(root + ':rollback', { transaction }).catch(() => {});
          throw e;
        }
        const writes = (result.writes || []).map((w) => {
          const out = { update: { name: name(w.path), fields: encodeFields(w.fields) } };
          if (w.merge) out.updateMask = { fieldPaths: Object.keys(w.fields) };
          if (w.exists !== undefined) out.currentDocument = { exists: w.exists };
          if (w.serverTime) out.updateTransforms = [{ fieldPath: w.serverTime, setToServerValue: 'REQUEST_TIME' }];
          return out;
        });
        try {
          await call(root + ':commit', { transaction, writes });
          return result.value;
        } catch (e) {
          if (!e.retry) throw e;
          await new Promise((r) => setTimeout(r, 15 * (attempt + 1) + Math.floor(Math.random() * 25)));
        }
      }
      deny(503);
    },
    async verifyIdToken(token) {
      if (typeof token !== 'string' || token.length < 20 || token.length > 8192) deny(401);
      if (!emulator) return verifyIdTokenProduction(token, env, now());
      const res = await fetch('http://' + env.AUTH_EMULATOR_HOST + '/identitytoolkit.googleapis.com/v1/accounts:lookup?key=emulator',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: token }) });
      if (!res.ok) deny(401);
      const user = (await res.json()).users?.[0];
      if (!validId(user?.localId) || user.disabled) deny(401);
      return { uid: user.localId, email: user.email };
    },
  };
}

// ---------- Access logic ----------
async function reserve(db, studioId, key, now) {
  return db.transaction(async (tx) => {
    const path = 'users/' + studioId + '/student_attempts/' + key;
    const result = reservePinAttempt(await tx.get(path), now());
    return { value: result.allowed, writes: result.allowed ? [{ path, fields: result.state }] : [] };
  });
}
async function memberContext(db, studioId, uid) {
  const [member, settings, pt] = await Promise.all([
    db.get('users/' + studioId + '/portal_members/' + uid),
    db.get('users/' + studioId + '/settings/studio'),
    db.get('pt_accounts/' + studioId)]);
  const code = settings?.studentPortalCode;
  if (typeof code !== 'string' || code.length < 8 || member?.memberUid !== uid || member.userId !== studioId ||
      member.inviteCode !== code || pt?.uid !== studioId || pt.status !== 'APPROVED') deny();
}
async function resolvePhone(db, studioId, phone) {
  const groups = phone.match(/.{3}/g);
  // Same legacy spellings as the emulator prototype; never rewrites a number.
  const variants = ['', '+351', '351', '00351', '+351 ', '351 ', '00351 ']
    .flatMap((p) => [phone, groups.join(' '), groups.join('-')].map((n) => p + n));
  const found = [];
  for (let i = 0; i < variants.length; i += 30) {
    found.push(...await db.query('users/' + studioId, 'phone', variants.slice(i, i + 30), 2));
  }
  if (found.length !== 1 || !validId(found[0].id) || found[0].data.active !== true) deny();
  return found[0];
}

export async function bindStudent(db, caller, body, now = Date.now) {
  const { studioId, phone, pin } = body || {};
  if (!validId(studioId) || caller.uid === studioId || !PHONE.test(phone || '') || typeof pin !== 'string' || !/^\d{4}$/.test(pin)) deny(400);
  if (!String(caller.email || '').endsWith('@portal.newshape.local')) deny();
  await memberContext(db, studioId, caller.uid);
  // Per-device budget first: does not reveal whether the phone exists.
  if (!await reserve(db, studioId, 'm_' + caller.uid, now)) deny(429);
  const profile = await resolvePhone(db, studioId, phone);
  const grantPath = 'users/' + studioId + '/student_access/' + caller.uid;
  const previous = await db.get(grantPath);
  if (previous && (previous.clientId !== profile.id || previous.active !== true)) deny();
  if (!await reserve(db, studioId, profile.id, now)) deny(429);
  const version = versionOf(profile.data);
  if (version === null || !await verifyCompatiblePin(pin, profile.data.loginPinHash)) deny();
  const clientPath = 'users/' + studioId + '/clients/' + profile.id;
  return db.transaction(async (tx) => {
    const [current, grant, member] = await Promise.all([tx.get(clientPath), tx.get(grantPath),
      tx.get('users/' + studioId + '/portal_members/' + caller.uid)]);
    if (!current || current.active !== true || current.loginPinHash !== profile.data.loginPinHash ||
        versionOf(current) !== version || current.phone !== profile.data.phone) deny();
    if (grant && (grant.clientId !== profile.id || grant.active !== true || versionOf(grant) === null || versionOf(grant) > version)) deny();
    if (!member || member.memberUid !== caller.uid) deny();
    const writes = [{ path: grantPath, merge: true, serverTime: 'confirmedAt',
      fields: { clientId: profile.id, active: true, locked: false, accessVersion: version } }];
    if (member.clientId !== profile.id) writes.push({ path: 'users/' + studioId + '/portal_members/' + caller.uid, merge: true, exists: true, fields: { clientId: profile.id } });
    return { value: { clientId: profile.id }, writes };
  });
}

export async function lockStudent(db, caller, body) {
  const { studioId } = body || {};
  if (!validId(studioId) || caller.uid === studioId) deny(400);
  const path = 'users/' + studioId + '/student_access/' + caller.uid;
  return db.transaction(async (tx) => {
    const grant = await tx.get(path);
    return { value: { locked: true }, writes: grant && grant.active === true && grant.locked !== true
      ? [{ path, merge: true, exists: true, fields: { locked: true } }] : [] };
  });
}

// ---------- HTTP ----------
export function createHandler({ backend, allowedOrigins, now = Date.now }) {
  return async function handle(request) {
    const origin = request.headers.get('Origin') || '';
    const allowed = allowedOrigins.includes(origin);
    const cors = allowed ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'POST' } : {};
    const reply = (status, body) => new Response(JSON.stringify(body), { status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors } });
    if (!allowed) return reply(403, { ok: false });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const route = new URL(request.url).pathname;
    if (request.method !== 'POST' || !['/v1/student/bind', '/v1/student/lock'].includes(route)) return reply(404, { ok: false });
    try {
      const text = await request.text();
      if (text.length > MAX_BODY) deny(413);
      let body; try { body = JSON.parse(text); } catch { deny(400); }
      const caller = await backend.verifyIdToken((request.headers.get('Authorization') || '').replace(/^Bearer /, ''));
      const result = route === '/v1/student/bind' ? await bindStudent(backend, caller, body, now) : await lockStudent(backend, caller, body);
      return reply(200, { ok: true, ...result });
    } catch (e) {
      // Generic answers only: never reveal which check failed.
      return reply(e instanceof Denied ? e.status : 503, { ok: false });
    }
  };
}

export default {
  async fetch(request, env) {
    const backend = createBackend(env);
    const allowedOrigins = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    return createHandler({ backend, allowedOrigins })(request);
  },
};
