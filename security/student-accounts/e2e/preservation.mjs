// What the candidate writes on its own. Data in the shapes older versions left
// behind (missing and unknown fields, an unknown collection), today's rules,
// the new login off. Every screen is visited; then the database is compared
// document by document, including the time each one was last written.
//   node --experimental-strip-types security/student-accounts/e2e/preservation.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { APP, PT, env, server, startWeb, REPO, PROJECT } from './stage.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const u = `users/${PT}`;

await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await db.doc(`${u}/settings/studio`).set({ seeded: true, birthDateReminderUntilMillis: Date.now() + 86400000, campoAntigo: 'manter' }, { merge: true });
  await db.doc(`${u}/clients/ana`).set({ birthDate: '1990-05-05' }, { merge: true }); // or the app asks for it first
  // Older shapes: no optional fields, and fields this version does not know.
  await db.doc(`${u}/clients/antigo`).set({ userId: PT, name: 'Carlos Antigo Ficticio', phone: '910000003', notes: 'Notas antigas', loginPinHash: 'resumo-ficticio', campoDesconhecido: { lista: [1, 'dois'] } });
  await db.doc(`${u}/workout_plans/plano_antigo`).set({ userId: PT, clientId: 'antigo', title: 'Plano Antigo', campoAntigo: 7 });
  await db.doc(`${u}/workout_plan_items/item_antigo`).set({ userId: PT, planId: 'plano_antigo', exerciseName: 'Exercicio antigo' });
  await db.doc(`${u}/workout_load_logs/carga_antiga`).set({ userId: PT, clientId: 'antigo', exerciseName: 'Exercicio antigo', loadKg: '20', loggedAtMillis: 1000 });
  await db.doc(`${u}/physical_assessments/avaliacao_antiga`).set({ userId: PT, clientId: 'antigo', dateMillis: 1000, weightKg: 70 });
  await db.doc(`${u}/payments/pagamento_antigo`).set({ userId: PT, clientId: 'antigo', monthYear: '2025-01', amountEur: 25, paid: true });
  await db.doc(`${u}/colecao_antiga/registo`).set({ userId: PT, texto: 'não conhecido por esta versão' });
  await db.doc(`${u}/clients/antigo/notas_antigas/uma`).set({ userId: PT, texto: 'subcoleção antiga' });
});

// --- every document, with its last write time, straight from the emulator ---
const ROOT = `http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/(default)/documents`;
const rest = async (url, init = {}) => {
  const response = await fetch(url, { ...init, headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' } });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
};
const dump = async (parent = ROOT, found = new Map()) => {
  const { collectionIds = [] } = await rest(`${parent}:listCollectionIds`, { method: 'POST', body: '{"pageSize":200}' });
  for (const collection of collectionIds) {
    let token = '';
    do {
      const page = await rest(`${parent}/${collection}?pageSize=300&showMissing=true${token ? `&pageToken=${token}` : ''}`);
      for (const document of page.documents ?? []) {
        const name = document.name.split('/documents/')[1];
        if (document.createTime) found.set(name, { fields: document.fields ?? {}, written: document.updateTime });
        await dump(`${ROOT}/${name}`, found);
      }
      token = page.nextPageToken ?? '';
    } while (token);
  }
  return found;
};
const compare = (before, after) => {
  const short = (name) => name.replace(PT, '<pt>');
  const added = [...after.keys()].filter((k) => !before.has(k)).map(short);
  const removed = [...before.keys()].filter((k) => !after.has(k)).map(short);
  const rewritten = [...before.keys()].filter((k) => after.has(k) && after.get(k).written !== before.get(k).written).map((k) => {
    const a = before.get(k).fields; const b = after.get(k).fields;
    const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((f) => JSON.stringify(a[f]) !== JSON.stringify(b[f]));
    return `${short(k)} [${fields.join(', ')}]`;
  });
  return { added, removed, rewritten };
};

// --- today's rules, naming the fictional trainer as administrator ---
const rules = fs.readFileSync(`${REPO}/firestore.rules`, 'utf8');
const asTrainer = rules.replace(/email\.lower\(\) == '[^']+'/, "email.lower() == 'pt@example.invalid'");
if (asTrainer === rules) throw new Error('administrator rule not found');
await initializeTestEnvironment({ projectId: PROJECT, firestore: { host: '127.0.0.1', port: 8085, rules: asTrainer } });

const vite = await startWeb(false, {
  plugins: [{ name: 'fictional-administrator', enforce: 'pre', transform: (code, file) => (file.endsWith('/types/studio.ts') ? code.replace(/(SUPER_ADMIN_EMAIL = )'[^']+'/, "$1'pt@example.invalid'") : null) }],
});
const browser = await chromium.launch();
const errors = [];
const refused = [];
const device = async (width = 1280, height = 900) => {
  const context = await browser.newContext({ locale: 'pt-PT', viewport: { width, height } });
  await context.route('**/*', (route) => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  context.setDefaultTimeout(30000);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (/permission|insufficient/i.test(m.text())) refused.push(m.text().slice(0, 200)); });
  page.addLocatorHandler(page.getByRole('button', { name: /Bom Ano Novo/ }), (popup) => popup.click());
  page.addLocatorHandler(page.getByRole('button', { name: 'Li e compreendi' }), (popup) => popup.click({ timeout: 1000 }).catch(() => {}), { noWaitAfter: true });
  return page;
};
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed += 1; console.log(`${ok ? 'ok ' : 'NOT OK '} ${name}${detail ? ` — ${detail}` : ''}`); };
const list = (entries) => (entries.length ? entries.join('; ') : 'nada');
const visited = [];
let current = 'entrar';

try {
  const before = await dump();
  const pt = await device();
  const pause = () => pt.waitForTimeout(2500);
  const press = async (name) => {
    current = String(name);
    await pt.getByRole('button', { name }).first().click();
    await pause();
    visited.push(current.replace(/[/^$]/g, ''));
  };
  await pt.goto(`${APP}/painel`);
  await pt.getByPlaceholder('pt@newshape.pt').fill('pt@example.invalid');
  await pt.getByPlaceholder(/Mínimo 6/).fill('treinador-ficticio-1');
  await pt.locator('form button[type=submit]').click();
  await pt.getByRole('button', { name: /Alunos/ }).first().waitFor();
  await pause();
  await press(/Alunos/);
  current = 'ficha';
  await pt.getByText('Carlos Antigo Ficticio').first().click();
  await pt.getByText('Plano Antigo').first().waitFor();
  check('the record of an old student opens with the old plan', true);
  await pause();
  for (const name of [/Treino/, /^Marcações/, /^Agenda/, /^Exercícios/, /Avalia/, /Gestão/, /^Finanças/, /^Assiduidade/, /^Avisos/, /^Fidelizações/, /Início/]) await press(name);
  await press(/Alunos/);
  await press(/Treino/);
  await press(/Atualizar/);
  current = 'recarregar';
  await pt.reload();
  await pt.getByRole('button', { name: /Alunos/ }).first().waitFor();
  await pause();

  const afterTrainer = await dump();
  const trainer = compare(before, afterTrainer);
  console.log(`# percorrido: ${visited.join(', ')}`);
  console.log(`# treinador — criados: ${list(trainer.added)}`);
  console.log(`# treinador — reescritos: ${list(trainer.rewritten)}`);
  check('browsing the trainer area removes no document', trainer.removed.length === 0, list(trainer.removed));
  const oldKeys = [...before.keys()].filter((k) => /antig/.test(k));
  check('the old documents are not written at all', oldKeys.every((k) => afterTrainer.get(k)?.written === before.get(k).written), `${oldKeys.length} documents`);

  current = 'aluno';
  const student = await device(390, 780); // a phone, where students are
  await student.goto(`${APP}/aluno?pt=${PT}&code=codigo-ficticio-123`);
  await student.waitForTimeout(6000);
  // The current link asks for the phone number.
  await student.getByPlaceholder('912 345 678').fill('910000001');
  await student.getByRole('button', { name: 'Continuar' }).click();
  await student.getByRole('button', { name: 'Agora não · Entrar sem PIN' }).click();
  const nav = student.getByLabel('Navegação do aluno');
  await nav.waitFor();
  for (const name of [/Treino/, /Avalia/, /Agenda/]) { await nav.getByRole('button', { name }).click(); await student.waitForTimeout(3000); }
  check('the student reaches training, assessments and the agenda through the current link', true);
  const afterStudent = await dump();
  const learner = compare(afterTrainer, afterStudent);
  console.log(`# aluno — criados: ${list(learner.added)}`);
  console.log(`# aluno — reescritos: ${list(learner.rewritten)}`);
  check('the current student link removes and rewrites nothing of the studio data', learner.removed.length === 0 && !learner.rewritten.some((r) => !/portal_members/.test(r)), list([...learner.removed, ...learner.rewritten]));

  current = 'duplicar';
  await press(/Treino/);
  await pt.getByTitle('Duplicar plano como cópia independente').first().click();
  await pt.getByPlaceholder('Ex.: Treino A (Cópia)').fill('Copia Ficticia');
  await pt.getByRole('button', { name: /^(Duplicar|Criar cópia)/ }).last().click();
  await pt.getByText('Copia Ficticia').first().waitFor();
  await pause();
  const copy = compare(afterStudent, await dump());
  console.log(`# duplicar — criados: ${copy.added.length}; reescritos: ${list(copy.rewritten)}`);
  check('duplicating a plan only creates documents', copy.added.length > 0 && copy.removed.length === 0 && copy.rewritten.length === 0, list([...copy.removed, ...copy.rewritten]));
  check('no screen was refused by the rules', refused.length === 0, refused.slice(0, 3).join(' | '));
} catch (error) {
  if (process.env.E2E_SHOTS) for (const context of browser.contexts()) for (const page of context.pages()) await page.screenshot({ path: `${process.env.E2E_SHOTS}/preservation-${page.viewportSize().width}.png` });
  console.log(`NOT OK no passo "${current}": ${error.message.split('\n').slice(0, 5).join(' | ')}`);
  process.exitCode = 1;
} finally {
  if (errors.length) { console.log(`page errors: ${errors.join(' | ').slice(0, 400)}`); process.exitCode = 1; }
  if (failed) process.exitCode = 1;
  await browser.close(); server.close(); await vite.close(); await env.cleanup();
  process.exit(process.exitCode ?? 0);
}
