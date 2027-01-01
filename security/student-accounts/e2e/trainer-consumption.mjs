// What the trainer's area asks of the database, measured in a real browser.
// Fictional studio (one year, 50 students), emulators only. The requests are
// observed; the units are computed with the Enterprise model of NS-CLAUDE-007
// (no indexes: every query pays the whole collection, in 4 KiB units).
// Same setup as run.mjs. E2E_WEB_DIR picks which version of the web app to measure:
//   node --experimental-strip-types security/student-accounts/e2e/trainer-consumption.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { APP, PT, env, server, startWeb, trainerAsAdministrator, REPO } from './stage.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.resolve(process.env.E2E_WEB_DIR || `${REPO}/web`);
const STUDENTS = Number(process.env.STUDENTS || 50);

// ---- fictional studio, one year of use ----
const u = `users/${PT}`;
const day = 86400000;
const now = Date.now();
const id = (n) => String(n).padStart(2, '0');
const docs = [];
const add = (collection, name, data) => docs.push([`${u}/${collection}/${name}`, { userId: PT, ...data, createdAt: new Date(now - 30 * day), updatedAt: new Date(now - 30 * day) }]);
const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
const weekOf = (ago) => {
  const start = new Date(monday.getTime() - ago * 7 * day);
  const thursday = new Date(start.getTime() + 3 * day);
  const n = Math.floor((thursday - new Date(thursday.getFullYear(), 0, 1)) / (7 * day)) + 1;
  return { key: `${thursday.getFullYear()}-W${id(n)}`, start: start.getTime() };
};
for (let s = 1; s <= STUDENTS; s += 1) {
  add('clients', `al${id(s)}`, { name: `Aluno ${id(s)} Ficticio`, phone: `9100${String(10000 + s)}`, notes: '', active: true, newClient: false, trainingType: 'GRUPO', monthlyFeeEur: 30 });
  for (let p = 0; p < 6; p += 1) {
    add('workout_plans', `p${s}_${p}`, { clientId: `al${id(s)}`, title: `Treino ${'ABCDEF'[p]} do aluno ${s}`, splitLabel: 'A', availableFromDate: '', activeUntilDate: '', sourcePlanId: '', createdAtMillis: now - p * 30 * day });
    for (let i = 0; i < 8; i += 1) add('workout_plan_items', `i${s}_${p}_${i}`, { planId: `p${s}_${p}`, exerciseId: 'e1', exerciseName: `Exercicio ficticio ${i}`, muscleGroup: 'PERNAS', sets: 3, reps: '10-12', loadKg: '40', lastLoadKg: '40', lastRepsDone: '10', lastLoggedAtMillis: now, restSeconds: 90, notes: '', orderIndex: i, supersetGroup: '' });
  }
  for (let l = 0; l < 120; l += 1) add('workout_load_logs', `l${s}_${l}`, { clientId: `al${id(s)}`, planId: `p${s}_0`, planItemId: `i${s}_0_0`, exerciseId: 'e1', exerciseName: 'Exercicio ficticio 0', loadKg: '40', repsDone: '10', numericKg: 40, loggedAtMillis: now - l * 3 * day });
  for (let f = 0; f < 30; f += 1) add('workout_feedback', `f${s}_${f}`, { clientId: `al${id(s)}`, clientName: `Aluno ${id(s)} Ficticio`, planId: `p${s}_0`, planTitle: 'Treino A', rpe: 7, feeling: 'IDEAL', note: 'Correu bem.', timestampMillis: now - f * 12 * day });
  for (let a = 0; a < 4; a += 1) add('physical_assessments', `a${s}_${a}`, { clientId: `al${id(s)}`, dateMillis: now - a * 90 * day, weightKg: 70, ageYears: 30, heightCm: 170, sex: 'F', bodyFatPct: 22, muscleMassKg: 30, visceralFat: 4, bmi: 24, bmrKcal: 1500, notes: '' });
  for (let m = 0; m < 12; m += 1) add('payments', `y${s}_${m}`, { clientId: `al${id(s)}`, monthYear: `2026-${id(m + 1)}`, monthLabel: 'Mes', amountEur: 30, paid: true, paidAtMillis: now - m * 30 * day, note: 'MbWay' });
}
for (let w = 0; w < 52; w += 1) {
  const week = weekOf(w);
  add('weeks', week.key, { weekKey: week.key, label: 'Semana ficticia', startDateMillis: week.start, published: true });
  for (let c = 0; c < 12; c += 1) add('sessions', `s${w}_${c}`, { weekKey: week.key, dayOfWeek: (c % 6) + 1, dateLabel: 'Segunda', timeLabel: '18:00', durationMinutes: 60, capacity: 8, note: '', startMillis: week.start + (c % 6) * day, bookedCount: 0, ptPrivatePersonal: false });
  for (let s = 1; s <= STUDENTS; s += 1) {
    for (let b = 0; b < 2; b += 1) add('bookings', `b${w}_${s}_${b}`, { sessionId: `s${w}_${(s + b) % 12}`, weekKey: week.key, clientId: `al${id(s)}`, status: 'CONFIRMED', attendanceStatus: 'PRESENT', requestedAtMillis: week.start - day });
    if (s % 2 === w % 2) add('week_responses', `r${w}_${s}`, { weekKey: week.key, clientId: `al${id(s)}`, status: 'REMINDED' });
  }
}
for (let n = 0; n < 30 * STUDENTS; n += 1) add('pt_notifications', `n${n}`, { clientId: `al${id((n % STUDENTS) + 1)}`, clientName: 'Aluno Ficticio', type: 'ALTERED', summary: 'Aluno Ficticio alterou o horario de segunda para quarta.', weekKey: weekOf(1).key, read: true, timestampMillis: now - day - n * 3600000 });
for (let t = 0; t < 5; t += 1) add('templates', `modelo${t}`, { templateKey: `modelo${t}`, title: 'Modelo', description: '', body: 'Texto ficticio do modelo.', defaultBody: 'Texto ficticio do modelo.' });

// The places taken in each class agree with the bookings, as in a healthy studio.
const taken = new Map();
for (const [p, data] of docs) if (p.startsWith(`${u}/bookings/`)) taken.set(data.sessionId, (taken.get(data.sessionId) ?? 0) + 1);
for (const [p, data] of docs) if (p.startsWith(`${u}/sessions/`)) data.bookedCount = taken.get(p.split('/').pop()) ?? 0;

await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await db.doc(`${u}/settings/studio`).set({ seeded: true, cutoffMinutes: 15, reminderLeadMinutes: 60, birthDateReminderUntilMillis: now + day }, { merge: true });
  for (let i = 0; i < docs.length; i += 400) {
    const batch = db.batch();
    for (const [p, data] of docs.slice(i, i + 400)) batch.set(db.doc(p), data);
    await batch.commit();
  }
});

// ---- Firestore storage size of what is stored ----
const text = (s) => Buffer.byteLength(s, 'utf8') + 1;
const value = (v) => {
  if (typeof v === 'string') return text(v);
  if (typeof v === 'number') return 8;
  if (typeof v === 'boolean' || v === null) return 1;
  if (typeof v.toMillis === 'function') return 8;
  if (Array.isArray(v)) return v.reduce((sum, x) => sum + value(x), 0);
  return Object.entries(v).reduce((sum, [k, x]) => sum + text(k) + value(x), 0);
};
const sizeOf = (p, data) => p.split('/').reduce((sum, part) => sum + text(part), 16) + value(data) + 32;
const bytes = new Map(); // collection -> bytes
const documentBytes = new Map();
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  const names = ['clients', 'weeks', 'sessions', 'bookings', 'week_responses', 'fidelizacoes', 'pt_notifications', 'waitlist_entries', 'exercises', 'workout_plans', 'workout_plan_items', 'workout_load_logs', 'workout_feedback', 'physical_assessments', 'payments', 'templates', 'settings', 'studio_announcements', 'announcement_reads', 'portal_members'];
  for (const name of [...names.map((n) => `${u}/${n}`), 'pt_accounts']) {
    (await db.collection(name).get()).forEach((d) => {
      const size = sizeOf(d.ref.path, d.data());
      bytes.set(name, (bytes.get(name) ?? 0) + size);
      documentBytes.set(d.ref.path, size);
    });
  }
});
const units = (size) => Math.max(1, Math.ceil(size / 4096));
const cost = (entries) => {
  const total = { queries: 0, units: 0, writes: 0, by: {} };
  for (const e of entries) {
    if (e.kind === 'write') { total.writes += e.writes; continue; }
    if (e.kind === 'cache') continue;
    const isDocument = e.path.split('/').length % 2 === 0;
    const spent = units(isDocument ? documentBytes.get(e.path) ?? 0 : bytes.get(e.path) ?? 0);
    const name = e.path.split('/')[2] ?? e.path.split('/')[0];
    total.queries += 1;
    total.units += spent;
    total.by[name] = (total.by[name] ?? 0) + spent;
  }
  return total;
};

// ---- the app, with the counting module in front of Firestore ----
await trainerAsAdministrator();
const web = createRequire(`${WEB}/package.json`);
const vite = await startWeb(false, {
  alias: [
    { find: /^ns-real-firestore$/, replacement: web.resolve('firebase/firestore') },
    { find: /^firebase\/firestore$/, replacement: `${HERE}/counting-firestore.ts` },
  ],
  plugins: [{ name: 'fictional-administrator', enforce: 'pre', transform: (code, file) => (file.endsWith('/types/studio.ts') ? code.replace(/(SUPER_ADMIN_EMAIL = )'[^']+'/, "$1'pt@example.invalid'") : null) }],
});
const browser = await chromium.launch();
const context = await browser.newContext({ locale: 'pt-PT', viewport: { width: 1280, height: 900 } });
await context.route('**/*', (route) => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
context.setDefaultTimeout(60000);

const errors = [];
let page;
const open = async () => {
  page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.addLocatorHandler(page.getByRole('button', { name: /Bom Ano Novo/ }), (popup) => popup.click());
  await page.goto(`${APP}/painel`);
};
let seen = 0;
const settle = async () => {
  let last = '';
  for (let still = 0, n = 0; still < 8 && n < 240; n += 1) {
    await page.waitForTimeout(500);
    const state = await page.evaluate(() => { const all = window.__fs || []; return `${all.length}/${all.filter((e) => !e.done).length}`; });
    still = state === last && state.endsWith('/0') ? still + 1 : 0;
    last = state;
  }
};
const steps = [];
let current = '';
const step = async (name, action) => {
  current = name;
  await action();
  await settle();
  const all = await page.evaluate(() => window.__fs || []);
  steps.push({ name, ...cost(all.slice(seen)) });
  seen = all.length;
};
const nav = (name) => page.getByRole('button', { name }).first().click();
const record = () => page.getByText('Aluno 01 Ficticio').first().click();

const HEAVY = ['exercises', 'workout_plans', 'workout_plan_items', 'workout_load_logs', 'workout_feedback', 'physical_assessments'];
const heavy = (s) => HEAVY.reduce((sum, name) => sum + (s.by[name] ?? 0), 0);
const last = () => steps[steps.length - 1];
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed += 1; console.log(`${ok ? 'ok ' : 'NOT OK '} ${name}${detail ? ` — ${detail}` : ''}`); };
const visible = (content) => page.getByText(content, { exact: false }).first().waitFor({ timeout: STUDENTS > 100 ? 90000 : 15000 }).then(() => true, () => false);
const studio = (run) => env.withSecurityRulesDisabled((ctx) => run(ctx.firestore()));
const reopen = async () => { await page.close(); seen = 0; await open(); await page.getByRole('button', { name: /Alunos/ }).first().waitFor(); };

try {
  await step('Abrir a app (Início)', async () => {
    await open();
    await page.getByPlaceholder('pt@newshape.pt').fill('pt@example.invalid');
    await page.getByPlaceholder(/Mínimo 6/).fill('treinador-ficticio-1');
    await page.locator('form button[type=submit]').click();
    await page.getByRole('button', { name: /Alunos/ }).first().waitFor();
  });
  await step('Separador Alunos', () => nav(/Alunos/));
  check('the student list reads no plans, loads or assessments', heavy(last()) === 0, `${heavy(last())} units`);
  await step('Ficha de um aluno', record);
  check('the record shows the plans of the student', await visible('Treino A do aluno 1'));
  check('the report can be made once the data is there', await page.getByRole('button', { name: 'Relatório PDF' }).isEnabled());
  await step('Separador Treino', () => nav(/Treino/));
  await step('Separador Avaliação', () => nav(/Avalia/));
  // Meanwhile, a student records new loads on their phone.
  await studio(async (db) => {
    const all = (await db.collection(`${u}/workout_plan_items`).get()).docs;
    for (let i = 0; i < all.length; i += 400) {
      const batch = db.batch();
      all.slice(i, i + 400).forEach((d) => batch.update(d.ref, { loadKg: '99' }));
      await batch.commit();
    }
  });
  await step('Duplicar um plano', async () => {
    await nav(/Treino/);
    await page.getByTitle('Duplicar plano como cópia independente').first().click();
    await page.getByPlaceholder('Ex.: Treino A (Cópia)').fill('Copia Ficticia');
    await page.getByRole('button', { name: /^(Duplicar|Criar cópia)/ }).last().click();
    await page.getByText('Copia Ficticia').first().waitFor();
  });

  let copyId = '';
  await studio(async (db) => {
    copyId = (await db.collection(`${u}/workout_plans`).where('title', '==', 'Copia Ficticia').get()).docs[0].id;
    const items = (await db.collection(`${u}/workout_plan_items`).where('planId', '==', copyId).get()).docs;
    const loads = [...new Set(items.map((d) => d.data().loadKg))].join(', ');
    check('the copy has the loads recorded on another device', items.length === 8 && loads === '99', `${items.length} exercises, loads ${loads}`);
  });

  await step('Fechar e voltar a abrir', reopen);
  await step('…Alunos', () => nav(/Alunos/));
  await step('…ficha', record);
  await step('…Treino', () => nav(/Treino/));
  check('reopening soon after does not read the training data again', steps.slice(-3).every((s) => heavy(s) === 0), `${steps.slice(-3).reduce((sum, s) => sum + heavy(s), 0)} units`);
  check('what the trainer saved is in the copy on the device', await visible('Copia Ficticia'));

  const refresh = () => page.getByRole('button', { name: /Atualizar/ }).first().click({ timeout: 10000 });
  await studio((db) => db.doc(`${u}/workout_plans/${copyId}`).update({ title: 'Nome dado noutro aparelho' }));
  let said = false;
  await step('Atualizar à mão', async () => {
    await refresh();
    said = await visible('Dados atualizados'); // the notice goes away after a few seconds
  });
  check('the refresh button shows a change made on another device', await visible('Nome dado noutro aparelho'));
  check('the refresh button says it finished', said);
  await context.setOffline(true);
  await refresh();
  check('without network the button says so and the screen keeps the data', (await visible('Não foi possível atualizar')) && (await visible('Nome dado noutro aparelho')));
  await context.setOffline(false);
  await settle();
  // A phone: the button sits above the content and must not widen the page.
  for (const width of [360, 412]) {
    const phone = await context.newPage();
    phone.addLocatorHandler(phone.getByRole('button', { name: /Bom Ano Novo/ }), (popup) => popup.click());
    await phone.setViewportSize({ width, height: 780 });
    await phone.goto(`${APP}/painel`);
    await phone.getByRole('button', { name: /Alunos/ }).last().click();
    await phone.getByText('Aluno 01 Ficticio').first().click();
    const button = phone.getByRole('button', { name: 'Atualizar dados' });
    await button.waitFor();
    await phone.waitForTimeout(1500);
    const right = await phone.evaluate(() => Math.max(...[...document.querySelectorAll('header button, button[aria-label="Atualizar dados"]')].filter((b) => b.getBoundingClientRect().width).map((b) => Math.round(b.getBoundingClientRect().right))));
    check(`the refresh button fits a ${width} px phone`, right <= width, `rightmost button ends at ${right}`);
    if (process.env.E2E_SHOTS) await phone.screenshot({ path: `${process.env.E2E_SHOTS}/trainer-${width}.png`, clip: { x: 0, y: 0, width, height: 260 } });
    await phone.close();
  }
  await page.evaluate(() => { window.__fs = []; });
  seen = 0;

  await step('Recarregar a página e abrir Treino', async () => {
    await page.reload(); seen = 0;
    await page.getByRole('button', { name: /Alunos/ }).first().waitFor();
    await nav(/Treino/);
  });
  check('reloading the page reads from the server', heavy(last()) > 0);

  await studio((db) => db.doc(`${u}/pt_notifications/nova`).set({ userId: PT, clientId: 'al01', clientName: 'Aluno 01 Ficticio', type: 'FEEDBACK', summary: 'Comentario ficticio novo.', weekKey: weekOf(0).key, read: false, timestampMillis: Date.now(), createdAt: new Date(), updatedAt: new Date() }));
  await step('Voltar a abrir depois de um comentário novo', async () => { await reopen(); await nav(/Treino/); });
  check('a new comment from a student fetches the training data again', heavy(last()) > 0, `${heavy(last())} units`);

  await studio((db) => db.doc(`${u}/pt_notifications/nova`).delete());
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage).filter((k) => k.startsWith('ns_module_copy:'))) {
      const stamp = JSON.parse(localStorage.getItem(key));
      localStorage.setItem(key, JSON.stringify({ ...stamp, at: stamp.at - 11 * 60000 }));
    }
  });
  await step('Voltar a abrir passados 11 minutos, Treino', async () => { await reopen(); await nav(/Treino/); });
  check('after ten minutes the server is asked again', heavy(last()) > 0);

  await step('Eliminar um aluno com 6 planos', async () => {
    await nav(/Alunos/);
    await record();
    await page.getByRole('button', { name: 'Eliminar conta' }).click();
    await page.getByRole('button', { name: 'Eliminar permanentemente' }).click();
    await page.getByRole('button', { name: 'Eliminar permanentemente' }).waitFor({ state: 'detached' });
  });
  const left = [];
  let others = 0;
  await studio(async (db) => {
    for (const name of ['clients', 'bookings', 'week_responses', 'payments', 'workout_load_logs', 'workout_feedback', 'physical_assessments', 'workout_plans', 'workout_plan_items', 'pt_notifications']) {
      (await db.collection(`${u}/${name}`).get()).forEach((d) => {
        const data = d.data();
        const mine = d.id === 'al01' || data.clientId === 'al01' || /^p1_/.test(data.planId ?? '');
        if (mine) left.push(`${name}/${d.id}`);
        else if (name === 'workout_plan_items') others += 1;
      });
    }
  });
  check('nothing of the deleted student is left', left.length === 0, left.slice(0, 5).join(', '));
  check('the exercises of the other students are all there', others >= (STUDENTS - 1) * 48, `${others}`);
  const items = units(bytes.get(`${u}/workout_plan_items`));
  check('deleting reads the exercises once, not once per plan', (last().by.workout_plan_items ?? 0) <= items * 1.1, `${last().by.workout_plan_items} units`);

  const n = (v) => v.toLocaleString('pt-PT', { useGrouping: 'always' });
  const stored = [...bytes].reduce((sum, [, b]) => sum + b, 0);
  console.log(`# ${STUDENTS} alunos fictícios, ${n(documentBytes.size)} documentos, ${n(Math.round(stored / 1024))} KiB; app: ${path.basename(WEB)}`);
  console.log('| Passo | Consultas ao servidor | Unidades | Escritas |\n|---|---|---|---|');
  for (const s of steps) console.log(`| ${s.name} | ${s.queries} | ${n(s.units)} | ${s.writes} |`);
  if (process.env.E2E_OUT) fs.writeFileSync(process.env.E2E_OUT, JSON.stringify({ students: STUDENTS, documents: documentBytes.size, stored, steps }, null, 2));
} catch (error) {
  console.log(`NOT OK no passo "${current}": ${error.message.split('\n').slice(0, 6).join(' | ')}`);
  await page?.screenshot({ path: `${process.env.E2E_SHOTS || os.tmpdir()}/trainer-consumption-failure.png` });
  process.exitCode = 1;
} finally {
  if (failed) process.exitCode = 1;
  if (errors.length) { console.log(`page errors: ${errors.join(' | ').slice(0, 400)}`); process.exitCode = 1; }
  await browser.close(); server.close(); await vite.close(); await env.cleanup();
  process.exit(process.exitCode ?? 0);
}
