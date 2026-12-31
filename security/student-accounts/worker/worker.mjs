// PROTOTYPE, not deployed. Phone + password sign-in for students, in front of
// Firebase Authentication. Firebase keeps and checks every password; this only
// finds which account a phone belongs to, without telling anyone else.
// It holds no service account: Firestore is read with the caller's own token, so
// the security rules still apply.
import { toE164 } from '../../../web/src/services/phone.ts';

const PLACEHOLDER = '@sem-email.invalid'; // accounts of students without email
const QUARTER = 15 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR; // the longest window: older counters are useless

const hex = (buffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
async function hmac(env, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.PHONE_PEPPER), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}

// Counts one attempt and says whether the caller is still within the limit.
async function allowed(env, key, max, windowMs) {
  const now = Date.now();
  const row = await env.DB.prepare(
    `INSERT INTO attempts (key, window_start, count) VALUES (?1, ?2, 1)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN window_start <= ?3 THEN 1 ELSE count + 1 END,
       window_start = CASE WHEN window_start <= ?3 THEN ?2 ELSE window_start END
     RETURNING count`,
  ).bind(await hmac(env, key), now, now - windowMs).first();
  return row.count <= max;
}
const forget = async (env, key) => env.DB.prepare('DELETE FROM attempts WHERE key = ?1').bind(await hmac(env, key)).run();
const forgive = async (env, key) => env.DB.prepare('UPDATE attempts SET count = count - 1 WHERE key = ?1').bind(await hmac(env, key)).run();

async function identity(env, action, body) {
  const response = await fetch(`${env.IDENTITY_URL}/accounts:${action}?key=${env.FIREBASE_API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Firebase-Locale': 'pt-PT' }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (response.status >= 500) throw new Error('identity-unavailable');
  return { ok: response.ok, data, limited: String(data.error?.message ?? '').startsWith('TOO_MANY_ATTEMPTS') };
}

async function read(env, token, studio, ...path) {
  const url = `${env.FIRESTORE_URL}/projects/${env.PROJECT_ID}/databases/${env.DATABASE_ID}/documents/users/${studio}/${path.map(encodeURIComponent).join('/')}`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 403 || response.status === 404) return null;
  if (!response.ok) throw new Error('firestore-unavailable');
  return (await response.json()).fields ?? {};
}

async function whoIs(env, request) {
  const token = /^Bearer (\S+)$/.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!token) return null;
  const { ok, data } = await identity(env, 'lookup', { idToken: token });
  const user = ok && data.users?.[0];
  return user && !user.disabled ? { uid: user.localId, email: user.email?.toLowerCase(), token } : null;
}

const validId = (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);

async function login(env, request, { studio, phone, password }) {
  const invalid = [401, { error: 'invalid' }];
  const e164 = typeof phone === 'string' ? toE164(phone) : null;
  if (!e164 || typeof password !== 'string' || password.length < 6 || password.length > 128) return invalid;
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const perAddress = `login-ip:${ip}`;
  const perPair = `login:${studio}:${e164}:${ip}`;
  if (!(await allowed(env, perAddress, 30, QUARTER))
    || !(await allowed(env, perPair, 5, QUARTER))
    || !(await allowed(env, `login-phone:${studio}:${e164}`, 100, HOUR))) return [429, { error: 'too-many' }];

  const { results } = await env.DB.prepare(
    'SELECT uid, email, pending_email FROM logins WHERE studio = ?1 AND phone = ?2 ORDER BY updated_at LIMIT 4',
  ).bind(studio, await hmac(env, e164)).all();
  // An unknown phone costs one check too, so timing does not give it away.
  const candidates = results.length ? results : [{ email: `${crypto.randomUUID()}${PLACEHOLDER}` }];
  const matches = [];
  for (const row of candidates) {
    for (const email of [row.email, row.pending_email].filter(Boolean)) {
      const attempt = await identity(env, 'signInWithPassword', { email, password, returnSecureToken: true });
      if (attempt.limited) return [429, { error: 'too-many' }];
      if (!attempt.ok) continue;
      if (email !== row.email) {
        await env.DB.prepare('UPDATE logins SET email = ?3, pending_email = NULL WHERE studio = ?1 AND uid = ?2')
          .bind(studio, row.uid, email).run();
      }
      matches.push(email);
      break;
    }
  }
  if (!matches.length) return invalid;
  await forget(env, perPair);
  await forgive(env, perAddress);
  // Two people, one phone and one password: never guess who it is.
  return matches.length > 1 ? [409, { error: 'ambiguous' }] : [200, { email: matches[0] }];
}

// Same answer and same timing for every phone: the work happens afterwards.
async function recover(env, request, { studio, phone }, context) {
  const accepted = [202, { ok: true }];
  const e164 = typeof phone === 'string' ? toE164(phone) : null;
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (!(await allowed(env, `recover-ip:${ip}`, 10, HOUR))) return [429, { error: 'too-many' }];
  // Firebase sends 150 recovery mails a day for the whole project.
  if (!e164 || !(await allowed(env, `recover:${studio}:${e164}`, 3, DAY))) return accepted;
  context.waitUntil((async () => {
    const { results } = await env.DB.prepare('SELECT email, pending_email FROM logins WHERE studio = ?1 AND phone = ?2 LIMIT 4')
      .bind(studio, await hmac(env, e164)).all();
    for (const email of results.flatMap((r) => [r.email, r.pending_email])) {
      if (email && !email.endsWith(PLACEHOLDER)) await identity(env, 'sendOobCode', { requestType: 'PASSWORD_RESET', email });
    }
  })());
  return accepted;
}

// Called by the app after sign-in: records phone -> own account.
async function link(env, request, { studio }) {
  const user = await whoIs(env, request);
  if (!user?.email) return [401, { error: 'sign-in' }];
  const access = await read(env, user.token, studio, 'student_access', user.uid);
  const clientId = access?.clientId?.stringValue;
  if (!validId(clientId) || access.active?.booleanValue !== true) return [403, { error: 'not-allowed' }];
  const client = await read(env, user.token, studio, 'clients', clientId);
  if (!client || client.active?.booleanValue === false) return [403, { error: 'not-allowed' }];
  // The record, not the invite: the trainer may have changed the number since.
  const e164 = toE164(client.phone?.stringValue ?? '');
  if (!e164) return [409, { error: 'phone-invalid' }];
  await env.DB.prepare('DELETE FROM logins WHERE studio = ?1 AND client_id = ?2 AND uid <> ?3').bind(studio, clientId, user.uid).run();
  await env.DB.prepare(
    `INSERT INTO logins (studio, uid, client_id, phone, email, pending_email, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6)
     ON CONFLICT (studio, uid) DO UPDATE SET client_id = ?3, phone = ?4, email = ?5,
       pending_email = CASE WHEN pending_email = ?5 THEN NULL ELSE pending_email END`,
  ).bind(studio, user.uid, clientId, await hmac(env, e164), user.email, Date.now()).run();
  return [204];
}

// Called before the app asks Firebase to verify a new address, so that sign-in
// keeps working whichever of the two is current.
async function emailChange(env, request, { studio, email }) {
  const user = await whoIs(env, request);
  if (!user) return [401, { error: 'sign-in' }];
  const next = String(email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next) || next.length > 254 || next.endsWith(PLACEHOLDER)) return [400, { error: 'email' }];
  const row = await env.DB.prepare('UPDATE logins SET pending_email = ?3 WHERE studio = ?1 AND uid = ?2 RETURNING uid')
    .bind(studio, user.uid, next).first();
  return row ? [204] : [403, { error: 'not-allowed' }];
}

// Trainer only: after changing a phone, deactivating or revoking a student.
async function syncClient(env, request, { studio, clientId }) {
  const user = await whoIs(env, request);
  if (!user) return [401, { error: 'sign-in' }];
  if (user.uid !== studio || !validId(clientId)) return [403, { error: 'not-allowed' }];
  const client = await read(env, user.token, studio, 'clients', clientId);
  const account = await read(env, user.token, studio, 'client_accounts', clientId);
  const uid = client && client.active?.booleanValue !== false ? account?.uid?.stringValue : undefined;
  if (!uid) {
    await env.DB.prepare('DELETE FROM logins WHERE studio = ?1 AND client_id = ?2').bind(studio, clientId).run();
    return [204];
  }
  const e164 = toE164(client.phone?.stringValue ?? '');
  if (!e164) return [409, { error: 'phone-invalid' }];
  await env.DB.prepare('DELETE FROM logins WHERE studio = ?1 AND client_id = ?2 AND uid <> ?3').bind(studio, clientId, uid).run();
  await env.DB.prepare('UPDATE logins SET phone = ?3 WHERE studio = ?1 AND uid = ?2').bind(studio, uid, await hmac(env, e164)).run();
  return [204];
}

const ROUTES = {
  '/v1/login': login,
  '/v1/recover': recover,
  '/v1/link': link,
  '/v1/email-change': emailChange,
  '/v1/sync-client': syncClient,
};

export default {
  // Cron trigger: the counters are keyed by phone and address, so keep them only
  // while they limit something.
  async scheduled(event, env) {
    await env.DB.prepare('DELETE FROM attempts WHERE window_start <= ?1').bind(Date.now() - DAY).run();
  },

  async fetch(request, env, context) {
    // Browsers send an Origin; the Android app does not.
    const origin = request.headers.get('Origin');
    const known = origin && env.ALLOWED_ORIGINS.split(',').includes(origin);
    const headers = {
      'Cache-Control': 'no-store',
      ...(known ? {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        Vary: 'Origin',
      } : {}),
    };
    const answer = (status, body) => new Response(body ? JSON.stringify(body) : null,
      { status, headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers });
    if (origin && !known) return answer(403, { error: 'origin' });
    const route = ROUTES[new URL(request.url).pathname];
    if (request.method === 'OPTIONS') return answer(204);
    if (!route || request.method !== 'POST') return answer(404, { error: 'not-found' });
    try {
      const text = await request.text();
      if (text.length > 2048) return answer(400, { error: 'request' });
      let body;
      try { body = JSON.parse(text); } catch { return answer(400, { error: 'request' }); }
      if (!env.STUDIOS.split(',').includes(body?.studio)) return answer(401, { error: 'invalid' });
      return answer(...(await route(env, request, body, context)));
    } catch {
      return answer(503, { error: 'unavailable' }); // no detail leaves the server
    }
  },
};
