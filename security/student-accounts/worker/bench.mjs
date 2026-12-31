// CPU used per request by the Worker inside workerd, Cloudflare's runtime, with
// stub services and fictional data. An upper bound: it also counts the local D1
// simulator and HTTP handling, which production bills separately or not at all.
// It is not the metric of the Cloudflare dashboard. Linux only.
//
//   npm install --prefix /some/scratch miniflare@4 esbuild
//   NODE_PATH=/some/scratch/node_modules node security/student-accounts/worker/bench.mjs
import { createRequire } from 'node:module';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const tools = (process.env.NODE_PATH ?? '').split(':').filter(Boolean);
const require = createRequire(import.meta.url);
const load = (name) => require(require.resolve(name, { paths: tools }));
const { Miniflare } = load('miniflare');
const { build } = load('esbuild');

const N = Number(process.env.N ?? 1000);
const PEPPER = 'segredo-ficticio';
const STUDIO = 'pt_ficticio';
const here = fileURLToPath(new URL('.', import.meta.url));
const bundled = (await build({ entryPoints: [`${here}worker.mjs`], bundle: true, format: 'esm', write: false })).outputFiles[0].text;
const empty = 'export default { async fetch() { return new Response(null, { status: 204 }); } };';

const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
async function stubs(request) {
  const url = new URL(request.url);
  if (url.pathname.endsWith(':signInWithPassword')) {
    const { password } = await request.json();
    return password === 'certa-123456' ? reply({ idToken: 'x' }) : reply({ error: { message: 'INVALID_LOGIN_CREDENTIALS' } }, 400);
  }
  if (url.pathname.endsWith(':lookup')) return reply({ users: [{ localId: 'uid1', email: 'a@exemplo.invalid' }] });
  if (url.pathname.endsWith(':sendOobCode')) return reply({});
  if (url.pathname.includes('/student_access/')) return reply({ fields: { clientId: { stringValue: 'c1' }, active: { booleanValue: true } } });
  return reply({ fields: { phone: { stringValue: '910000000' }, active: { booleanValue: true } } });
}

async function start(script) {
  const mf = new Miniflare({
    modules: true, script, compatibilityDate: '2026-07-01', d1Databases: ['DB'], outboundService: stubs,
    bindings: {
      FIREBASE_API_KEY: 'demo', PROJECT_ID: 'demo', DATABASE_ID: '(default)', STUDIOS: STUDIO, PHONE_PEPPER: PEPPER,
      ALLOWED_ORIGINS: 'https://app.exemplo.invalid', IDENTITY_URL: 'https://identity.invalid/v1', FIRESTORE_URL: 'https://firestore.invalid/v1',
    },
  });
  await mf.ready;
  return mf;
}

// utime + stime of the workerd processes started by this script, in milliseconds.
function cpu() {
  let ticks = 0;
  for (const pid of fs.readdirSync('/proc').filter((p) => /^\d+$/.test(p))) {
    try {
      const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
      const [name, rest] = [stat.slice(stat.indexOf('(') + 1, stat.lastIndexOf(')')), stat.slice(stat.lastIndexOf(')') + 2).split(' ')];
      if (name === 'workerd' && Number(rest[1]) === process.pid) ticks += Number(rest[11]) + Number(rest[12]);
    } catch { /* the process ended */ }
  }
  return ticks * 10;
}

const phone = (i) => `91${String(i).padStart(7, '0')}`;
const post = (path, body, i, extra = {}) => [`https://auth.exemplo.invalid${path}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: 'https://app.exemplo.invalid', 'CF-Connecting-IP': `198.51.${i >> 8 & 255}.${i & 255}`, ...extra },
  body: JSON.stringify({ studio: STUDIO, ...body }),
}];

async function measure(mf, name, make, expected, offset) {
  const before = cpu();
  for (let i = 0; i < N; i += 1) {
    const response = await mf.dispatchFetch(...make(offset + i));
    await response.arrayBuffer();
    if (response.status !== expected) throw new Error(`${name}: ${response.status}`);
  }
  return [name, ((cpu() - before) / N).toFixed(2)];
}

const baseline = await start(empty);
for (let i = 0; i < 200; i += 1) await (await baseline.dispatchFetch('https://x.invalid')).arrayBuffer(); // warm up
const rows = [await measure(baseline, 'empty Worker (runtime overhead)', (i) => post('/x', {}, i), 204, 0)];
await baseline.dispose();

const mf = await start(bundled);
const db = await mf.getD1Database('DB');
for (const statement of fs.readFileSync(`${here}schema.sql`, 'utf8').replace(/--.*$/gm, '').split(';')) {
  if (statement.trim()) await db.prepare(statement).run();
}
const hmac = (text) => createHmac('sha256', PEPPER).update(text).digest('hex');
for (let i = 0; i < N; i += 100) {
  await db.batch(Array.from({ length: Math.min(100, N - i) }, (_, k) => db
    .prepare('INSERT INTO logins VALUES (?1, ?2, ?3, ?4, ?5, NULL, 1)')
    .bind(STUDIO, `u${i + k}`, `c${i + k}`, hmac(`+351${phone(i + k)}`), `a${i + k}@exemplo.invalid`)));
}
rows.push(await measure(mf, 'login, right password', (i) => post('/v1/login', { phone: phone(i), password: 'certa-123456' }, i), 200, 0));
rows.push(await measure(mf, 'login, unknown phone', (i) => post('/v1/login', { phone: phone(i), password: 'errada-123456' }, i), 401, 100000));
rows.push(await measure(mf, 'recovery', (i) => post('/v1/recover', { phone: phone(i - 200000) }, i), 202, 200000));
rows.push(await measure(mf, 'link after login', (i) => post('/v1/link', {}, i, { Authorization: 'Bearer x' }), 204, 300000));
await mf.dispose();

console.log(`N=${N} per case, one request at a time.`);
console.log('| Case | CPU ms per request, upper bound |\n|---|---|');
for (const [name, ms] of rows) console.log(`| ${name} | ${ms} |`);
