// Shared by the browser test (run.mjs) and the demonstration (demo.mjs): the
// app, the Worker code and fictional data, all on this machine's emulators.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '../../..');
const WEB = path.resolve(process.env.E2E_WEB_DIR || `${REPO}/web`); // a web folder with node_modules
const require = createRequire(import.meta.url);
const web = createRequire(`${WEB}/package.json`);
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { default: worker } = await import('../worker/worker.mjs');

export const APP = 'http://127.0.0.1:4173';
const WORKER = 'http://127.0.0.1:8787';
export const AUTH = 'http://127.0.0.1:9099';
export const PROJECT = 'demo-new-shape';

// --- accounts and data ---
const signUp = async (email, password) => (await (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x`,
  { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).localId;
export const PT = await signUp('pt@example.invalid', 'treinador-ficticio-1');
const RULES = fs.readFileSync(`${REPO}/security/student-accounts/student-accounts.rules`, 'utf8');
const loadRules = (rules) => initializeTestEnvironment({ projectId: PROJECT, firestore: { host: '127.0.0.1', port: 8085, rules } });
export const env = await loadRules(RULES);
/** Only the administrator may delete a student: the same rules, naming the fictional trainer instead. */
export const trainerAsAdministrator = () => {
  const rules = RULES.replace(/email\.lower\(\) == '[^']+'/, "email.lower() == 'pt@example.invalid'");
  if (rules === RULES) throw new Error('administrator rule not found');
  return loadRules(rules);
};
const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
export let weekKey; // next week, ISO
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  const at = new Date(Date.now() - 60000);
  const put = (p, d) => db.doc(p).set({ createdAt: at, updatedAt: at, ...d });
  await put(`pt_accounts/${PT}`, { uid: PT, email: 'pt@example.invalid', displayName: 'PT Ficticio', status: 'APPROVED', isAdmin: false, requestedAtMillis: 1, reviewedAtMillis: 1 });
  const u = `users/${PT}`;
  await put(`${u}/settings/studio`, { userId: PT, clientsCanEdit: true, cutoffHours: 2, whatsappWebMode: false, siteBaseUrl: APP, studentPortalCode: 'codigo-ficticio-123', seeded: false });
  for (const [id, name, phone] of [['ana', 'Ana Ficticia', '910000001'], ['bruno', 'Bruno Ficticio', '910000002']]) {
    await put(`${u}/clients/${id}`, { userId: PT, name, phone, notes: '', active: true, newClient: false });
  }
  for (let n = 1; n <= 12; n += 1) {
    await put(`${u}/workout_plans/plano_${n}`, { userId: PT, clientId: 'ana', title: `Plano Ficticio ${n}`, splitLabel: 'A', createdAtMillis: n });
    await put(`${u}/workout_plan_items/item_${n}`, { userId: PT, planId: `plano_${n}`, exerciseId: 'e1', exerciseName: `Exercicio do plano ${n}`, muscleGroup: 'PERNAS', sets: 3, reps: '10', loadKg: '40', restSeconds: 60, notes: '', orderIndex: 0 });
  }
  // The rest of what a student uses: next week's class, an assessment, a payment, a notice.
  const next = new Date(monday); next.setDate(next.getDate() + 7);
  const thursday = new Date(next); thursday.setDate(next.getDate() + 3);
  const week = 1 + Math.round((thursday - new Date(thursday.getFullYear(), 0, 4) - ((thursday.getDay() + 6) % 7 - (new Date(thursday.getFullYear(), 0, 4).getDay() + 6) % 7) * 86400000) / 604800000);
  weekKey = `${thursday.getFullYear()}-W${String(week).padStart(2, '0')}`;
  const start = new Date(next); start.setHours(10);
  await put(`${u}/weeks/${weekKey}`, { userId: PT, weekKey, label: 'Semana ficticia', startDateMillis: next.getTime(), published: true });
  await put(`${u}/sessions/aula`, { userId: PT, weekKey, dayOfWeek: 1, dateLabel: 'Segunda', timeLabel: '10:00', durationMinutes: 60, capacity: 8, note: '', startMillis: start.getTime(), bookedCount: 0 });
  await put(`${u}/physical_assessments/av1`, { userId: PT, clientId: 'ana', dateMillis: Date.now() - 86400000, weightKg: 61.5, ageYears: 36, heightCm: 168, sex: 'F', bodyFatPct: 22, muscleMassKg: 27, visceralFat: 4, bmi: 21.8, bmrKcal: 1380, notes: '' });
  await put(`${u}/payments/pag1`, { userId: PT, clientId: 'ana', monthYear: '2026-12', monthLabel: 'Dezembro', amountEur: 30, paid: false, paidAtMillis: 0, note: '' });
  await put(`${u}/studio_announcements/aviso`, { userId: PT, title: 'Aviso ficticio', message: 'Texto ficticio', durationDays: 7, createdAtMillis: Date.now(), expiresAtMillis: Date.now() + 86400000, active: true });
  await put(`${u}/workout_plans/plano_bruno`, { userId: PT, clientId: 'bruno', title: 'Plano do Bruno', splitLabel: 'A', createdAtMillis: 1 });
});

// --- worker ---
export const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(`${REPO}/security/student-accounts/worker/schema.sql`, 'utf8'));
const DB = { prepare(text) { let args = []; const s = { bind(...v) { args = v; return s; }, async first() { return sql.prepare(text).get(...args) ?? null; }, async all() { return { results: sql.prepare(text).all(...args) }; }, async run() { sql.prepare(text).run(...args); } }; return s; } };
const workerEnv = { DB, PHONE_PEPPER: 'segredo-ficticio', FIREBASE_API_KEY: 'demo-key', PROJECT_ID: PROJECT, DATABASE_ID: '(default)', STUDIOS: PT, ALLOWED_ORIGINS: APP, IDENTITY_URL: `${AUTH}/identitytoolkit.googleapis.com/v1`, FIRESTORE_URL: 'http://127.0.0.1:8085/v1' };
export const server = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const response = await worker.fetch(new Request(WORKER + req.url, { method: req.method, headers: req.headers, ...(chunks.length ? { body: Buffer.concat(chunks) } : {}) }), workerEnv, { waitUntil: () => {} });
  res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(await response.text());
}).listen(8787, '127.0.0.1');

// --- web app, with its Firebase module replaced by the emulator one ---
const from = async (name) => import(pathToFileURL(web.resolve(name)).href);
const { createServer } = await from('vite');
export const startWeb = async (accountsOn, { plugins = [], alias = [] } = {}) => {
  if (accountsOn) process.env.VITE_STUDENT_AUTH_URL = WORKER;
  else delete process.env.VITE_STUDENT_AUTH_URL;
  const server = await createServer({
  configFile: false,
  root: WEB,
  plugins: [(await from('@vitejs/plugin-react')).default(), (await from('@tailwindcss/vite')).default(), ...plugins],
  resolve: { alias: [
    ...alias,
    { find: /^xlsx$/, replacement: `${HERE}/xlsx-stub.js` },
    { find: /^(\.\.?\/)+firebase$/, replacement: `${HERE}/firebase-emulator.ts` },
    ...['app', 'auth', 'firestore'].map((m) => ({ find: new RegExp(`^firebase/${m}$`), replacement: web.resolve(`firebase/${m}`) })),
  ] },
  server: { host: '127.0.0.1', port: 4173, strictPort: true, fs: { allow: [REPO, WEB] } },
  logLevel: 'error',
  });
  await server.listen();
  return server;
};
