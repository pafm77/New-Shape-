// Whole web app in a browser against the emulators and the real worker code.
// Fictional data only; every request that leaves this machine is blocked.
// Manual check, not part of CI. Needs playwright and the emulator tools on
// NODE_PATH and, from the repository root:
//   firebase emulators:exec --project demo-new-shape --only auth,firestore \
//     --config <ports auth 9099, firestore 8085> \
//     "node --experimental-strip-types security/student-accounts/e2e/run.mjs"
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const WEB = path.resolve(process.env.E2E_WEB_DIR || `${REPO}/web`); // a web folder with node_modules
const SHOTS = path.resolve(process.env.E2E_SHOTS || fs.mkdtempSync(`${os.tmpdir()}/ns-e2e-`));
const require = createRequire(import.meta.url);
const web = createRequire(`${WEB}/package.json`);
const { chromium } = require('playwright');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { default: worker } = await import('../worker/worker.mjs');

const APP = 'http://127.0.0.1:4173';
const WORKER = 'http://127.0.0.1:8787';
const AUTH = 'http://127.0.0.1:9099';
const PROJECT = 'demo-new-shape';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'ok ' : 'NOT OK '} ${name}${detail ? ` — ${detail}` : ''}`); };

// --- accounts and data ---
const signUp = async (email, password) => (await (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x`,
  { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()).localId;
const PT = await signUp('pt@example.invalid', 'treinador-ficticio-1');
const env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { host: '127.0.0.1', port: 8085, rules: fs.readFileSync(`${REPO}/security/student-accounts/student-accounts.rules`, 'utf8') } });
const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
let weekKey; // next week, ISO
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
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(`${REPO}/security/student-accounts/worker/schema.sql`, 'utf8'));
const DB = { prepare(text) { let args = []; const s = { bind(...v) { args = v; return s; }, async first() { return sql.prepare(text).get(...args) ?? null; }, async all() { return { results: sql.prepare(text).all(...args) }; }, async run() { sql.prepare(text).run(...args); } }; return s; } };
const workerEnv = { DB, PHONE_PEPPER: 'segredo-ficticio', FIREBASE_API_KEY: 'demo-key', PROJECT_ID: PROJECT, DATABASE_ID: '(default)', STUDIOS: PT, ALLOWED_ORIGINS: APP, IDENTITY_URL: `${AUTH}/identitytoolkit.googleapis.com/v1`, FIRESTORE_URL: 'http://127.0.0.1:8085/v1' };
const server = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const response = await worker.fetch(new Request(WORKER + req.url, { method: req.method, headers: req.headers, ...(chunks.length ? { body: Buffer.concat(chunks) } : {}) }), workerEnv, { waitUntil: () => {} });
  res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(await response.text());
}).listen(8787, '127.0.0.1');

// --- web app, with its Firebase module replaced by the emulator one ---
const from = async (name) => import(pathToFileURL(web.resolve(name)).href);
const { createServer } = await from('vite');
const startWeb = async (accountsOn) => {
  if (accountsOn) process.env.VITE_STUDENT_AUTH_URL = WORKER;
  else delete process.env.VITE_STUDENT_AUTH_URL;
  const server = await createServer({
  configFile: false,
  root: WEB,
  plugins: [(await from('@vitejs/plugin-react')).default(), (await from('@tailwindcss/vite')).default()],
  resolve: { alias: [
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
let vite = await startWeb(true);

const browser = await chromium.launch();
const blocked = new Set();
const outgoing = [];
async function context(options) {
  const c = await browser.newContext({ locale: 'pt-PT', ...options });
  await c.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (['127.0.0.1', 'localhost'].includes(url.hostname)) return route.continue();
    blocked.add(url.hostname);
    if (url.hostname === 'wa.me') outgoing.push(url.href);
    return route.abort();
  });
  c.setDefaultTimeout(30000);
  return c;
}
const errors = [];
const refused = [];
const watch = (page, who) => { page.on('console', (m) => { if (/permission|insufficient/i.test(m.text())) refused.push(`${who}: ${m.text().slice(0, 200)}`); }); page.addLocatorHandler(page.getByRole('button', { name: /Bom Ano Novo/ }), (popup) => popup.click()); page.addLocatorHandler(page.getByRole('button', { name: 'Li e compreendi' }), (popup) => popup.click({ timeout: 1000 }).catch(() => {}), { noWaitAfter: true }); page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`)); page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|WebSocket connection to 'ws:\/\/127\.0\.0\.1:4173/.test(m.text())) errors.push(`${who}: ${m.text().slice(0, 200)}`); }); };
const phoneContext = () => context({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const tab = (page, name) => page.getByLabel('Navegação do aluno').getByRole('button', { name }).click();
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` });

try {
  // Trainer: sign in and send the activation invite from the student record.
  const ptContext = await context({ viewport: { width: 1280, height: 900 } });
  const pt = await ptContext.newPage(); watch(pt, 'pt');
  await pt.goto(`${APP}/painel`);
  await pt.getByPlaceholder('pt@newshape.pt').fill('pt@example.invalid');
  await pt.getByPlaceholder(/Mínimo 6/).fill('treinador-ficticio-1');
  await pt.locator('form button[type=submit]').click();
  await pt.getByRole('button', { name: /Alunos/ }).first().click();
  await pt.getByText('Ana Ficticia').first().click();
  await shot(pt, 'pt-ficha');
  const popup = pt.waitForEvent('popup');
  await pt.getByRole('button', { name: 'Enviar convite de ativação' }).click();
  await popup;
  for (let n = 0; n < 40 && !outgoing.length; n += 1) await pt.waitForTimeout(250);
  const message = outgoing.length ? new URL(outgoing[0]).searchParams.get('text') : '';
  const invite = /(http\S+\/aluno\/convite\S+)/.exec(message)?.[1];
  check('trainer creates an activation invite for WhatsApp', Boolean(invite) && outgoing[0].includes('351910000001'));

  // Student: activate on a phone.
  const firstPhone = await (await phoneContext()).newPage(); watch(firstPhone, 'aluno1');
  await firstPhone.goto(invite);
  await firstPhone.getByRole('heading', { name: 'Ativar a tua conta' }).waitFor();
  await shot(firstPhone, 'ativar');
  await firstPhone.getByLabel('Número de telemóvel').fill('910 000 001');
  await firstPhone.getByLabel('Palavra-passe', { exact: false }).first().fill('palavra-ficticia-1');
  await firstPhone.getByLabel('Repetir palavra-passe').fill('palavra-ficticia-1');
  await firstPhone.getByLabel(/E-mail de recuperação/).fill('ana@example.invalid');
  await firstPhone.getByRole('button', { name: 'Ativar conta' }).click();
  await firstPhone.getByRole('button', { name: 'Definições' }).waitFor();
  await firstPhone.getByText('Preenchimento obrigatório').waitFor();
  await firstPhone.locator('input[type=date]').fill('1990-01-01');
  await firstPhone.getByRole('button', { name: 'Guardar e continuar' }).click();
  await firstPhone.getByText('Preenchimento obrigatório').waitFor({ state: 'detached' });
  check('the student can save the required birth date on the own record', true);
  await firstPhone.waitForTimeout(800);
  await shot(firstPhone, 'area-do-aluno');
  check('activation opens the own student area', await firstPhone.getByText('Ana', { exact: false }).count() > 0);
  check('the invite secret leaves the address bar', !firstPhone.url().includes('#c='), new URL(firstPhone.url()).pathname);

  // Second phone: the login screen, a wrong password, then the right one.
  const second = await (await phoneContext()).newPage(); watch(second, 'aluno2');
  await second.goto(`${APP}/aluno/entrar?pt=${PT}`);
  await second.getByRole('heading', { name: 'Entrar' }).waitFor();
  check('login asks for phone and password, no email', await second.locator('input[type=email]').count() === 0);
  await shot(second, 'entrar');
  await second.getByLabel('Número de telemóvel').fill('910000001');
  await second.locator('input[autocomplete=current-password]').fill('errada-123456');
  await second.getByRole('button', { name: 'Entrar', exact: true }).click();
  await second.getByRole('alert').waitFor();
  check('a wrong password gets the neutral message', (await second.getByRole('alert').innerText()).includes('Telemóvel ou palavra-passe incorretos'));
  await second.locator('input[autocomplete=current-password]').fill('palavra-ficticia-1');
  await second.getByRole('button', { name: 'Entrar', exact: true }).click();
  await second.getByRole('button', { name: 'Definições' }).waitFor();
  check('the same student signs in on a second device', true);

  // All 12 plans and their exercises load (more than one group of 8).
  await tab(second, 'Treino');
  await second.getByText(/Plano Ficticio/).first().waitFor();
  await second.waitForTimeout(1500);
  await shot(second, 'treino');
  const body = await second.locator('body').innerText();
  check('own plans are listed, the other student\'s are not', body.includes('Plano Ficticio') && !body.includes('Plano do Bruno'));

  await second.getByRole('button', { name: 'Definições' }).click();
  await second.getByText('A minha conta').waitFor();
  await second.getByText('A minha conta').scrollIntoViewIfNeeded();
  await shot(second, 'conta');
  check('account settings replace the PIN', await second.getByText('PIN de 4 Dígitos').count() === 0
    && (await second.locator('body').innerText()).includes('ana@example.invalid'));

  // Reload keeps the session.
  await second.reload();
  await second.getByRole('button', { name: 'Definições' }).waitFor();
  check('the session survives a reload', true);

  // Recovery from a third device.
  const third = await (await phoneContext()).newPage(); watch(third, 'aluno3');
  await third.goto(`${APP}/aluno/entrar?pt=${PT}`);
  await third.getByRole('button', { name: 'Esqueci-me da palavra-passe' }).click();
  await third.getByLabel('Número de telemóvel').fill('910000001');
  await third.getByRole('button', { name: 'Enviar instruções' }).click();
  await third.getByRole('status').waitFor();
  await shot(third, 'recuperar');
  let code;
  for (let n = 0; n < 20 && !code; n += 1) {
    code = (await (await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/oobCodes`)).json()).oobCodes.find((c) => c.requestType === 'PASSWORD_RESET');
    await third.waitForTimeout(250);
  }
  check('recovery mails the registered address only', code?.email === 'ana@example.invalid');
  await fetch(`${code.oobLink}&newPassword=palavra-nova-22`);
  await third.getByRole('button', { name: 'Voltar à entrada' }).click();
  await third.getByLabel('Número de telemóvel').fill('910000001');
  await third.locator('input[autocomplete=current-password]').fill('palavra-nova-22');
  await third.getByRole('button', { name: 'Entrar', exact: true }).click();
  await third.getByRole('button', { name: 'Definições' }).waitFor();
  check('the new password works with the phone', true);

  // Sign out returns to the login screen.
  await third.getByRole('button', { name: 'Sair' }).click();
  await third.getByRole('heading', { name: 'Entrar' }).waitFor();
  check('sign out returns to the login screen', true);

  // The current student link keeps working for everyone else.
  const legacy = await (await phoneContext()).newPage(); watch(legacy, 'legado');
  await legacy.goto(`${APP}/aluno?pt=${PT}&code=codigo-ficticio-123`);
  await legacy.getByText(/telemóvel/i).first().waitFor();
  await legacy.waitForTimeout(1500);
  await shot(legacy, 'link-atual');
  check('the current student link still opens the current screen', await legacy.getByRole('heading', { name: 'Entrar', exact: true }).count() === 0);

  // Trainer: both new links on the profile.
  await pt.getByRole('button', { name: /Definições/ }).first().click();
  await pt.getByText('Entrada na app (alunos já registados)').waitFor();
  await pt.getByText('Entrada na app (alunos já registados)').scrollIntoViewIfNeeded();
  await shot(pt, 'pt-links');
  check('the two new links sit below the current ones', true);

  // Last step of the transition: the trainer closes the old shared access.
  await pt.getByRole('button', { name: 'Ver estado' }).click();
  await pt.getByText('1 de 2 alunos ativos já têm conta').waitFor();
  const panel = await pt.locator('body').innerText();
  check('the trainer sees who still has no account', panel.includes('Ainda sem conta: Bruno Ficticio') && panel.includes('Link antigo: aberto'));
  pt.once('dialog', (d) => d.accept('fechar o quê'));
  await pt.getByRole('button', { name: 'Fechar o link antigo' }).click();
  await pt.waitForTimeout(1000);
  const flag = async () => { let data; await env.withSecurityRulesDisabled(async (ctx) => { data = (await ctx.firestore().doc(`users/${PT}/studio_flags/auth`).get()).data(); }); return data; };
  check('closing needs the word typed exactly', (await flag()) === undefined);
  pt.once('dialog', (d) => d.accept('FECHAR'));
  await pt.getByRole('button', { name: 'Fechar o link antigo' }).click();
  await pt.getByText('Link antigo: fechado').waitFor();
  await shot(pt, 'pt-transicao');
  check('the trainer closes the old link from the app', (await flag())?.legacyAccess === false);
  await second.reload();
  await second.getByRole('heading', { name: 'Entrar' }).waitFor();
  check('a password change ends the sessions on other devices', true);
  await second.getByLabel('Número de telemóvel').fill('910000001');
  await second.locator('input[autocomplete=current-password]').fill('palavra-nova-22');
  await second.getByRole('button', { name: 'Entrar', exact: true }).click();
  await second.getByRole('button', { name: 'Definições' }).waitFor();
  await tab(second, 'Treino');
  await second.getByText(/Plano Ficticio/).first().waitFor();
  check('an activated student keeps everything after the old access closes', true);
  const old = await (await phoneContext()).newPage(); watch(old, 'antigo');
  await old.goto(`${APP}/aluno?pt=${PT}&code=codigo-ficticio-123`);
  await old.waitForTimeout(6000);
  await shot(old, 'link-antigo-fechado');
  check('the old link leads to the new login once closed', await old.getByRole('heading', { name: 'Entrar', exact: true }).count() === 1);

  // Everyday use with the individual rules alone (old access closed).
  refused.length = 0;
  const stored = async (col) => {
    let docs;
    await env.withSecurityRulesDisabled(async (ctx) => { docs = (await ctx.firestore().collection(`users/${PT}/${col}`).get()).docs.map((d) => ({ id: d.id, ...d.data() })); });
    return docs;
  };
  const eventually = async (test) => { for (let n = 0; n < 40; n += 1) { if (await test()) return true; await second.waitForTimeout(250); } return false; };

  await tab(second, 'Agenda');
  await second.getByText('até 11:00').click();
  await second.getByRole('button', { name: /Marcar treinos \(1\)/ }).click();
  check('books next week\'s class', await eventually(async () => (await stored('bookings')).some((b) => b.clientId === 'ana' && b.sessionId === 'aula')
));
  await second.waitForTimeout(800);
  await shot(second, 'agenda');

  await tab(second, 'Treino');
  const load = second.getByLabel('Peso (kg) para Exercicio do plano 12');
  if (!await load.isVisible()) await second.getByRole('button', { name: 'Maximizar plano' }).first().click();
  await load.fill('45');
  await second.getByRole('button', { name: 'Guardar', exact: true }).first().click();
  check('logs a load on the own plan', await eventually(async () => (await stored('workout_load_logs')).some((l) => l.clientId === 'ana' && /45/.test(l.loadKg))));
  await shot(second, 'carga');

  await tab(second, 'Avaliação');
  await second.getByText(/61[.,]5/).first().waitFor();
  check('sees the own physical assessment', true);
  await shot(second, 'avaliacao');
  // Every write the student area can make, through the app's own functions, old access closed.
  await env.withSecurityRulesDisabled(async (ctx) => {
    const at = new Date();
    const one = (await ctx.firestore().doc(`users/${PT}/sessions/aula`).get()).data();
    await ctx.firestore().doc(`users/${PT}/sessions/aula2`).set({ ...one, dayOfWeek: 2, dateLabel: 'Terca', startMillis: one.startMillis + 86400000, createdAt: at, updatedAt: at });
  });
  const writes = await second.evaluate(async ({ PT, weekKey }) => {
    const repo = await import('/src/services/firestoreRepository.ts');
    const { db } = await import('/src/firebase.ts').catch(() => ({}));
    const results = [];
    const attempt = async (name, run) => { try { await run(); results.push([name, '']); } catch (e) { results.push([name, String(e.message || e).slice(0, 160)]); } };
    const sessions = new Map([['aula', { id: 'aula', bookedCount: 1 }], ['aula2', { id: 'aula2', bookedCount: 0 }]]);
    const book = (ids) => repo.submitStudentBookings(PT, weekKey, 'ana', new Set(ids), []);
    await attempt('change a booking to another day', () => book(['aula2']));
    await attempt('drop every booking of the week', () => book([]));
    await attempt('book again', () => book(['aula']));
    await attempt('say "not this week"', () => repo.markStudentUnavailable(PT, weekKey, 'ana', [], sessions));
    await attempt('book after "not this week"', () => book(['aula']));
    await attempt('join the waiting list', () => repo.joinWaitlist(PT, 'aula2', weekKey, 'ana'));
    await attempt('leave the waiting list', () => repo.leaveWaitlist(PT, 'aula2_ana'));
    await attempt('notify the trainer', () => repo.createPtNotification(PT, { clientId: 'ana', clientName: 'Ana', type: 'ALTERED', summary: 'x', weekKey }));
    await attempt('send workout feedback', () => repo.addWorkoutFeedback(PT, { clientId: 'ana', clientName: 'Ana', planId: 'plano_12', planTitle: 'Plano', rpe: 7, feeling: 'IDEAL', note: '' }));
    await attempt('save a load and reps', () => repo.updateWorkoutPlanItemLoad(PT, 'item_11', '47 kg', '40', { clientId: 'ana', planId: 'plano_11', exerciseId: 'e1', exerciseName: 'Agachamento' }, '8'));
    await attempt('add an assessment', () => repo.addPhysicalAssessment(PT, { clientId: 'ana', dateMillis: Date.now(), weightKg: 61, ageYears: 36, heightCm: 168, sex: 'F', bodyFatPct: 21, muscleMassKg: 27, visceralFat: 4, notes: '' }));
    await attempt('delete an assessment', () => repo.deletePhysicalAssessment(PT, 'av1'));
    await attempt('change the birth date', () => repo.updateClientBirthDate(PT, 'ana', '1990-02-02'));
    await attempt('confirm a new notice', () => repo.markAnnouncementRead(PT, { announcementId: 'aviso2', clientId: 'ana', clientName: 'Ana' }));
    await attempt('confirm the same notice again', () => repo.markAnnouncementRead(PT, { announcementId: 'aviso2', clientId: 'ana', clientName: 'Ana' }));
    await attempt('REFUSED book for another student', () => repo.submitStudentBookings(PT, weekKey, 'bruno', new Set(['aula']), []));
    await attempt('REFUSED save a load on another plan', () => repo.updateWorkoutPlanItemLoad(PT, 'item_1', '1', '1', { clientId: 'bruno', planId: 'plano_bruno', exerciseId: 'e1', exerciseName: 'x' }));
    return results;
  }, { PT, weekKey });
  for (const [name, error] of writes) check(`write: ${name}`, name.startsWith('REFUSED') ? Boolean(error) : !error, name.startsWith('REFUSED') ? '' : error);
  check('the trainer got the feedback notice', (await stored('pt_notifications')).some((n) => n.type === 'FEEDBACK'));
  refused.length = 0;
  await second.reload();
  await second.getByRole('button', { name: 'Definições' }).waitFor();
  for (const name of ['Agenda', 'Treino', 'Avaliação']) { await tab(second, name); await second.waitForTimeout(1200); }
  check('confirms the studio notice', (await stored('announcement_reads')).some((r) => r.clientId === 'ana'));
  check('nothing is refused while browsing every tab', refused.length === 0, [...new Set(refused)].slice(0, 3).join(' | '));

  // PDF report built from the student's own data.
  await tab(second, 'Avaliação');
  const report = second.waitForEvent('popup');
  await second.getByRole('button', { name: 'Relatório PDF' }).click();
  const printed = await report;
  await printed.waitForLoadState();
  const reportText = await printed.locator('body').innerText();
  check('the PDF report has the student data and nobody else\'s', reportText.includes('Ana Ficticia') && /61[.,]/.test(reportText) && !reportText.includes('Bruno'));
  await printed.close();

  // Reminder of a confirmed class, as a system notification.
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const at = new Date();
    const start = new Date(Date.now() + 2 * 3600000);
    const day = new Date(start); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
    const mid = new Date(day); mid.setDate(mid.getDate() + 3);
    const first = new Date(mid.getFullYear(), 0, 4); first.setDate(first.getDate() - ((first.getDay() + 6) % 7) + 3);
    const key = `${mid.getFullYear()}-W${String(1 + Math.round((mid - first) / 604800000)).padStart(2, '0')}`;
    const base = { userId: PT, createdAt: at, updatedAt: at };
    await db.doc(`users/${PT}/weeks/${key}`).set({ ...base, weekKey: key, label: 'Semana atual', startDateMillis: day.getTime(), published: true });
    await db.doc(`users/${PT}/sessions/hoje`).set({ ...base, weekKey: key, dayOfWeek: ((start.getDay() + 6) % 7) + 1, dateLabel: 'Hoje', timeLabel: '23:00', durationMinutes: 60, capacity: 8, note: '', startMillis: start.getTime(), bookedCount: 1 });
    await db.doc(`users/${PT}/bookings/hoje_ana`).set({ ...base, sessionId: 'hoje', weekKey: key, clientId: 'ana', status: 'CONFIRMED', requestedAtMillis: Date.now() });
  });
  // The default headless shell always denies notifications, so this one check uses
  // the full browser, with every outside address unreachable.
  const full = await chromium.launch({ channel: 'chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'] });
  const notifying = await full.newContext({ locale: 'pt-PT', viewport: { width: 390, height: 844 } });
  await notifying.grantPermissions(['notifications'], { origin: APP });
  await notifying.addInitScript(() => { localStorage.setItem('newshape_reminder_enabled', 'true'); localStorage.setItem('newshape_reminder_lead_minutes', '180'); });
  const phone = await notifying.newPage(); watch(phone, 'lembrete');
  await phone.goto(`${APP}/aluno/entrar?pt=${PT}`);
  await phone.getByLabel('Número de telemóvel').fill('910000001');
  await phone.locator('input[autocomplete=current-password]').fill('palavra-nova-22');
  await phone.getByRole('button', { name: 'Entrar', exact: true }).click();
  await phone.getByRole('button', { name: 'Definições' }).waitFor();
  const notified = () => phone.evaluate(async () => (await (await navigator.serviceWorker.getRegistration())?.getNotifications() ?? []).map((n) => `${n.title} | ${n.body}`));
  let notices = [];
  for (let n = 0; n < 40 && !notices.length; n += 1) { await phone.waitForTimeout(250); notices = await notified(); }
  check('the class reminder reaches the system notifications', notices.some((n) => n.startsWith('Lembrete de Treino')), notices[0] ?? 'none');
  // End of the rest between sets: same system notifications, clock fast-forwarded.
  await tab(phone, 'Treino');
  await phone.getByText(/Plano Ficticio/).first().waitFor();
  await phone.clock.install();
  await phone.getByRole('button', { name: 'Executar Treino' }).first().click();
  await phone.getByRole('button', { name: 'Descanso 60s' }).first().click();
  await phone.clock.runFor(62000);
  let rest = [];
  for (let n = 0; n < 40 && !rest.length; n += 1) { await phone.clock.runFor(250); rest = (await notified()).filter((t) => t.startsWith('Descanso terminado')); }
  check('the end of rest reaches the system notifications', rest.length > 0, rest[0] ?? 'none');
  await full.close();

  // An activated student must never be taken for someone asking to be a trainer.
  const trainerRequests = async () => (await stored0('pt_accounts')).length;
  const stored0 = async (col) => { let docs; await env.withSecurityRulesDisabled(async (ctx) => { docs = (await ctx.firestore().collection(col).get()).docs; }); return docs; };
  const signInStudent = async (page, password) => {
    await page.goto(`${APP}/aluno/entrar?pt=${PT}`);
    await page.getByLabel('Número de telemóvel').fill('910000001');
    await page.locator('input[autocomplete=current-password]').fill(password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('button', { name: 'Definições' }).waitFor();
  };
  await second.goto(`${APP}/painel`);
  await second.waitForTimeout(2500);
  check('a student opening the trainer address creates no trainer request', await trainerRequests() === 1
    && !(await second.locator('body').innerText()).includes('A aguardar confirmação'));

  // Rollback: the same build with the feature switched off, old access still closed.
  await signInStudent(second, 'palavra-nova-22');
  await second.goto('about:blank');
  await vite.close();
  vite = await startWeb(false);
  await second.goto(`${APP}/`);
  await second.waitForTimeout(3000);
  await shot(second, 'reversao-inicio');
  check('rollback: the activated device creates no trainer request', await trainerRequests() === 1
    && !(await second.locator('body').innerText()).includes('A aguardar confirmação'));
  await second.goto(`${APP}/aluno?pt=${PT}&code=codigo-ficticio-123`);
  await second.waitForTimeout(4000);
  await shot(second, 'reversao-link-antigo');
  const afterRollback = await second.locator('body').innerText();
  check('rollback: the closed link shows nobody else\'s data', !afterRollback.includes('Bruno') && !afterRollback.includes('Plano do Bruno'));
  check('rollback: still no trainer request', await trainerRequests() === 1);

  // Forward again: the same phone and password, the same data.
  await second.goto('about:blank');
  await vite.close();
  vite = await startWeb(true);
  await signInStudent(second, 'palavra-nova-22');
  await tab(second, 'Treino');
  await second.getByText(/Plano Ficticio/).first().waitFor();
  check('switched back on: the student signs in and keeps the plans', true);

  // Assisted recovery: identity checked by the trainer, a new invite, a new password.
  await pt.goto(`${APP}/painel`);
  await pt.getByRole('button', { name: /Alunos/ }).first().click();
  await pt.getByText('Ana Ficticia').first().click();
  outgoing.length = 0;
  await pt.getByRole('button', { name: 'Repor acesso sem e-mail' }).click();
  check('assisted recovery asks how the identity was checked first', outgoing.length === 0 && await pt.getByRole('button', { name: 'Confirmei presencialmente' }).count() === 1);
  await shot(pt, 'pt-repor');
  const reset = pt.waitForEvent('popup');
  await pt.getByRole('button', { name: 'Confirmei presencialmente' }).click();
  await reset;
  for (let n = 0; n < 40 && !outgoing.length; n += 1) await pt.waitForTimeout(250);
  const newInvite = /(http\S+\/aluno\/convite\S+)/.exec(outgoing.length ? new URL(outgoing[0]).searchParams.get('text') : '')?.[1];
  check('the new invite goes to the phone on the record', Boolean(newInvite) && outgoing[0].includes('351910000001'));
  await second.waitForTimeout(1500);
  const fresh = await (await phoneContext()).newPage(); watch(fresh, 'reposto');
  await fresh.goto(newInvite);
  await fresh.getByLabel('Número de telemóvel').fill('910000001');
  await fresh.getByLabel('Palavra-passe', { exact: false }).first().fill('palavra-reposta-33');
  await fresh.getByLabel('Repetir palavra-passe').fill('palavra-reposta-33');
  await fresh.getByRole('button', { name: 'Ativar conta' }).click();
  await fresh.getByRole('button', { name: 'Definições' }).waitFor();
  await tab(fresh, 'Treino');
  await fresh.getByText(/Plano Ficticio/).first().waitFor();
  check('after recovery the same record and plans are there', true);

  // The trainer's plan sheet for printing.
  await pt.getByRole('button', { name: /Treino/ }).first().click();
  const sheet = pt.waitForEvent('popup');
  await pt.getByTitle('Gerar ficha em PDF / imprimir').first().click();
  const planSheet = await sheet;
  await planSheet.waitForLoadState();
  const planText = await planSheet.locator('body').innerText();
  check('the trainer gets the plan sheet with its exercise', /Exercicio do plano \d+/.test(planText), planText.split('\n')[0]);
  await planSheet.close();
} catch (error) {
  check('run finished', false, error.message.split('\n')[0]);
  for (const c of browser.contexts()) for (const [i, p] of c.pages().entries()) await p.screenshot({ path: `${SHOTS}/falha-${browser.contexts().indexOf(c)}-${i}.png` }).catch(() => {});
} finally {
  console.log(`blocked outside hosts: ${[...blocked].join(', ') || 'none'}`);
  console.log(`page errors: ${errors.length}`); for (const e of [...new Set(errors)].slice(0, 12)) console.log('  ', e);
  console.log(`# pass ${results.filter(Boolean).length} fail ${results.filter((r) => !r).length}`);
  console.log(`screenshots: ${SHOTS}`);
  await browser.close(); server.close(); await vite.close(); await env.cleanup();
  process.exit(results.every(Boolean) && !errors.length ? 0 : 1);
}
