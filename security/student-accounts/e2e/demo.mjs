// Demonstration on this computer, with invented data only:
//   npm run setup   (once)
//   npm run demo
// A trainer window and a "phone" window. Neither can reach the internet, and the
// app's Firebase module is replaced by the emulator one, so production is never
// touched. Nothing is published. Stop with Ctrl+C or by closing the browser.
import { createRequire } from 'node:module';
import { APP, AUTH, PROJECT, PT, env, server, startWeb } from './stage.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const selfCheck = process.env.DEMO_CHECK === '1';
const vite = await startWeb(true);
const browser = await chromium.launch({
  headless: selfCheck,
  ...(selfCheck ? { channel: 'chromium' } : {}),
  args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'],
});

let phone;
async function screen(viewport, onInvite) {
  const context = await browser.newContext({ locale: 'pt-PT', viewport });
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (['127.0.0.1', 'localhost'].includes(url.hostname)) return route.continue();
    if (url.hostname === 'wa.me' && onInvite) {
      const invite = /(http\S+\/aluno\/convite\S+)/.exec(url.searchParams.get('text') ?? '')?.[1];
      if (invite) await onInvite(invite);
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<p>Demonstração: o WhatsApp não abre. O convite abriu na janela do telemóvel.</p>' });
    }
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  return page;
}

phone = await screen({ width: 390, height: 780 });
const trainer = await screen({ width: 1200, height: 800 }, async (invite) => { console.log('Convite aberto no telemóvel.'); await phone.goto(invite); });
await phone.goto(`${APP}/aluno/entrar?pt=${PT}`);
await trainer.goto(`${APP}/painel`);
await trainer.getByPlaceholder('pt@newshape.pt').fill('pt@example.invalid');
await trainer.getByPlaceholder(/Mínimo 6/).fill('treinador-ficticio-1');
await trainer.locator('form button[type=submit]').click();
await trainer.getByRole('button', { name: /Alunos/ }).first().waitFor();

// The emulator sends no e-mail: show the recovery links here instead.
const shown = new Set();
const mail = setInterval(async () => {
  try {
    const { oobCodes = [] } = await (await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/oobCodes`)).json();
    for (const code of oobCodes) {
      if (!shown.has(code.oobLink)) console.log(`\nE-mail que seria enviado para ${code.email} (${code.requestType}):\n${code.oobLink}\n`);
      shown.add(code.oobLink);
    }
  } catch { /* emulator shutting down */ }
}, 3000);

async function stop(code = 0) {
  clearInterval(mail);
  await browser.close().catch(() => {});
  server.close();
  await vite.close();
  await env.cleanup();
  process.exit(code);
}
process.on('SIGINT', () => stop());

if (selfCheck) {
  try {
    await trainer.getByRole('button', { name: /Alunos/ }).first().click();
    await trainer.getByText('Ana Ficticia').first().click();
    await trainer.getByRole('button', { name: 'Enviar convite de ativação' }).click();
    await phone.getByRole('heading', { name: 'Ativar a tua conta' }).waitFor();
    await phone.getByLabel('Número de telemóvel').fill('910000001');
    await phone.getByLabel('Palavra-passe', { exact: false }).first().fill('palavra-ficticia-1');
    await phone.getByLabel('Repetir palavra-passe').fill('palavra-ficticia-1');
    await phone.getByRole('button', { name: 'Ativar conta' }).click();
    await phone.getByRole('button', { name: 'Definições' }).waitFor();
    const outside = await phone.evaluate(() => fetch('https://example.com').then(() => 'reached', () => 'blocked'));
    if (outside !== 'blocked') throw new Error('the demo reached the internet');
    console.log('DEMO_CHECK ok: invite, activation, student area; internet blocked');
    await stop(0);
  } catch (error) {
    console.error(`DEMO_CHECK failed: ${error.message.split('\n')[0]}`);
    await stop(1);
  }
} else {
  browser.on('disconnected', () => stop());
  console.log(`
DEMONSTRAÇÃO, só com dados inventados
1. Janela do treinador (já com sessão): Alunos → Ana Ficticia → «Enviar convite de ativação».
2. Janela do telemóvel: ativa com o número 910000001 e uma palavra-passe de 8 ou mais.
   E-mail de recuperação (opcional): ana@example.invalid
3. Sai e volta a entrar; experimenta «Esqueci-me da palavra-passe»: o link aparece aqui.
Para terminar: Ctrl+C.
`);
}
