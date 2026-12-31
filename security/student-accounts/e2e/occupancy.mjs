// The trainer's app may repair the number of places taken in a class. It must never
// lower it just because older bookings are outside the four weeks it downloads.
// Same setup as run.mjs (fictional data, emulators, real app in a browser):
//   node --experimental-strip-types security/student-accounts/e2e/occupancy.mjs
import { createRequire } from 'node:module';
import { APP, PT, env, weekKey, server, startWeb } from './stage.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'ok ' : 'NOT OK '} ${name}${detail ? ` — ${detail}` : ''}`); };

const u = `users/${PT}`;
const day = 86400000;
const session = (bookedCount, days) => ({ userId: PT, weekKey, dayOfWeek: 3, dateLabel: 'Quarta', timeLabel: '18:00', durationMinutes: 60,
  capacity: 2, note: '', startMillis: Date.now() + days * day, bookedCount, createdAt: new Date(), updatedAt: new Date() });
const booking = (sessionId, clientId, daysAgo) => ({ userId: PT, sessionId, weekKey, clientId, status: 'CONFIRMED',
  requestedAtMillis: Date.now() - daysAgo * day, createdAt: new Date(), updatedAt: new Date() });
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  // Full class, booked six weeks ago: the app does not download these bookings.
  await db.doc(`${u}/sessions/cheia`).set(session(2, 5));
  await db.doc(`${u}/bookings/antiga1`).set(booking('cheia', 'ana', 42));
  await db.doc(`${u}/bookings/antiga2`).set(booking('cheia', 'bruno', 43));
  // A count that really is wrong and can be seen from recent bookings.
  await db.doc(`${u}/sessions/errada`).set(session(0, 6));
  await db.doc(`${u}/bookings/recente`).set(booking('errada', 'ana', 1));
});
const stored = async (id) => {
  let value;
  await env.withSecurityRulesDisabled(async (ctx) => { value = (await ctx.firestore().doc(`${u}/sessions/${id}`).get()).data(); });
  return value;
};
const before = await stored('cheia');

const vite = await startWeb(false);
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ locale: 'pt-PT', viewport: { width: 1280, height: 900 } });
  await context.route('**/*', (route) => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  const pt = await context.newPage();
  await pt.goto(`${APP}/painel`);
  await pt.getByPlaceholder('pt@newshape.pt').fill('pt@example.invalid');
  await pt.getByPlaceholder(/Mínimo 6/).fill('treinador-ficticio-1');
  await pt.locator('form button[type=submit]').click();
  await pt.getByRole('button', { name: /Alunos/ }).first().waitFor();
  for (let n = 0; n < 40 && (await stored('errada')).bookedCount !== 1; n += 1) await pt.waitForTimeout(250);
  await pt.waitForTimeout(3000);

  const full = await stored('cheia');
  check('a full class booked long ago stays full', full.bookedCount === 2, `bookedCount=${full.bookedCount}`);
  check('the full class is not rewritten', full.updatedAt.toMillis() === before.updatedAt.toMillis());
  check('a wrong count is still repaired', (await stored('errada')).bookedCount === 1, `bookedCount=${(await stored('errada')).bookedCount}`);
} catch (error) {
  check('run finished', false, error.message.split('\n')[0]);
} finally {
  console.log(`# pass ${results.filter(Boolean).length} fail ${results.filter((r) => !r).length}`);
  await browser.close(); server.close(); await vite.close(); await env.cleanup();
  process.exit(results.every(Boolean) ? 0 : 1);
}
