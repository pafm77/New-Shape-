// Runs worker.mjs inside the real Cloudflare runtime (local workerd through
// `wrangler dev`, no Cloudflare account, nothing deployed) against disposable
// emulators. Fictitious data only. Usage: see HANDOVER_2.0.1.md.
import { spawn } from 'node:child_process';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const FS = process.env.FIRESTORE_EMULATOR_HOST; const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!/^127\.0\.0\.1:\d+$/.test(FS || '') || !/^127\.0\.0\.1:\d+$/.test(AUTH || '')) throw new Error('Loopback emulators required');
const WRANGLER = process.env.WRANGLER_BIN; if (!WRANGLER) throw new Error('WRANGLER_BIN required');
const project = 'demo-new-shape'; const studio = 'synthetic-pt-a'; const origin = 'https://newshape.vercel.app';
const root = `http://${FS}/v1/projects/${project}/databases/(default)/documents`;
const enc = v => typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v };
const put = (path, obj) => fetch(`${root}/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify({ fields: Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, enc(v)])) }) }).then(r => assert.ok(r.ok));
const salt = randomBytes(16).toString('hex');
const hash = `pbkdf2_sha256$50000$${salt}$` + pbkdf2Sync('4321', 'newshape-pin:' + salt, 50000, 32, 'sha256').toString('hex');

const user = await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=emulator`, { method: 'POST',
  headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'smoke@portal.newshape.local', password: 'Synthetic-only-123', returnSecureToken: true }) })).json();
await put(`pt_accounts/${studio}`, { uid: studio, status: 'APPROVED' });
await put(`users/${studio}/settings/studio`, { studentPortalCode: 'SYNTH-INVITE-0001' });
await put(`users/${studio}/portal_members/${user.localId}`, { memberUid: user.localId, userId: studio, inviteCode: 'SYNTH-INVITE-0001' });
await put(`users/${studio}/clients/client-smoke`, { name: 'Aluno Fictício', phone: '912000111', loginPinHash: hash, active: true });

const port = 8799;
const dev = spawn(WRANGLER, ['dev', fileURLToPath(new URL('./worker.mjs', import.meta.url)), '--local', '--port', String(port), '--ip', '127.0.0.1',
  '--compatibility-date', '2025-09-01', '--var', 'EMULATOR:1', '--var', `FIRESTORE_EMULATOR_HOST:${FS}`, '--var', `AUTH_EMULATOR_HOST:${AUTH}`,
  '--var', `FIREBASE_PROJECT_ID:${project}`, '--var', `ALLOWED_ORIGINS:${origin}`],
  { env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
let out = ''; dev.stdout.on('data', d => { out += d; }); dev.stderr.on('data', d => { out += d; });
try {
  for (let i = 0; i < 120 && !/Ready on/.test(out); i++) await new Promise(r => setTimeout(r, 500));
  assert.match(out, /Ready on/, 'workerd did not start');
  const bind = pin => fetch(`http://127.0.0.1:${port}/v1/student/bind`, { method: 'POST',
    headers: { Origin: origin, Authorization: 'Bearer ' + user.idToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ studioId: studio, phone: '912000111', pin }) });
  const wrong = await bind('0000'); assert.equal(wrong.status, 403);
  const t = Date.now(); const ok = await bind('4321'); const ms = Date.now() - t;
  assert.equal(ok.status, 200); assert.deepEqual(await ok.json(), { ok: true, clientId: 'client-smoke' });
  const grant = await (await fetch(`${root}/users/${studio}/student_access/${user.localId}`, { headers: { Authorization: 'Bearer owner' } })).json();
  assert.equal(grant.fields.clientId.stringValue, 'client-smoke');
  console.log(`WORKERD_SMOKE PASS (PBKDF2 50000 accepted by workerd; bind round-trip ${ms} ms wall clock, local)`);
} finally { dev.kill('SIGTERM'); }
