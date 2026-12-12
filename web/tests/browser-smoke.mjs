import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { seedPtBrowserFixtures, approvedEmail, pendingEmail, rejectedEmail, password, clientName, planTitle, otherApprovedEmail, otherClientName, otherPlanTitle } from './pt-browser-fixtures.mjs';
const tools = process.env.NS_TOOLS;
if (!tools) throw Error('NS_TOOLS missing');
const require = createRequire(join(tools, 'package.json'));
const { chromium } = require('playwright');
const origin = 'http://127.0.0.1:5173';
const allowed = new Set([origin, 'http://127.0.0.1:9099', 'http://127.0.0.1:8085']);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5173', '--strictPort'], { cwd: 'web', stdio: 'inherit' });
let browser;
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (server.exitCode !== null) throw Error('Vite exited');
    try { if ((await fetch(origin)).ok) { ready = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.ok(ready, 'Local server not ready');
  browser = await chromium.launch({ args: ['--disable-background-networking', '--disable-component-update', '--no-first-run'] });
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } });
  const blocked = [];
  const observed = new Set();
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (!allowed.has(url.origin)) { blocked.push(url.origin); await route.abort(); return; }
    observed.add(url.origin);
    await route.continue();
  });
  const page = await context.newPage();
  await page.goto(origin + '/tests/sdk-smoke.html');
  await page.waitForFunction(() => document.getElementById('result')?.textContent !== 'Pendente', undefined, { timeout: 60000 });
  assert.equal(await page.locator('#result').textContent(), 'PASS');
  assert.ok(observed.has('http://127.0.0.1:9099'), 'Auth emulator traffic missing');
  assert.ok(observed.has('http://127.0.0.1:8085'), 'Firestore emulator traffic missing');
  await page.goto(origin + '/painel');
  await page.getByRole('heading', { name: 'Entrar no Painel PT' }).waitFor({ timeout: 30000 });
  await seedPtBrowserFixtures(tools);
  async function signIn(email) {
    await page.getByPlaceholder('pt@newshape.pt').fill(email);
    await page.getByPlaceholder('Mínimo 6 caracteres').fill(password);
    await page.getByRole('button', {name:'Entrar com E-mail e Palavra-passe',exact:true}).click();
  }
  async function signOut() {
    await page.getByRole('button', {name:'Terminar sessão',exact:true}).filter({visible:true}).click();
    await page.getByRole('heading', {name:'Entrar no Painel PT'}).waitFor({timeout:30000});
  }
  await signIn(pendingEmail);
  await page.getByRole('heading',{name:'Registo PT enviado para confirmação'}).waitFor({timeout:30000});
  assert.equal(await page.getByRole('button',{name:'Alunos',exact:true}).filter({visible:true}).count(),0);
  await signOut();
  await signIn(approvedEmail);
  await page.locator('aside').getByRole('button',{name:'Alunos',exact:true}).click({timeout:30000});
  await page.getByRole('heading',{name:clientName,exact:true}).click({timeout:30000});
  await page.getByRole('heading',{name:clientName,exact:true}).waitFor({timeout:30000});
  await page.getByText(planTitle,{exact:true}).waitFor({timeout:30000});
  const report = page.getByRole('button',{name:'Relatório PDF',exact:true});
  await report.waitFor({timeout:30000});
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(b=>b.textContent?.trim()==='Relatório PDF'&&!b.disabled),undefined,{timeout:30000});
  await page.getByRole('button',{name:'Treino',exact:true}).filter({visible:true}).last().click();
  await page.getByText(planTitle,{exact:true}).first().waitFor({timeout:30000});
  await signOut();
  await signIn(pendingEmail);
  await page.getByRole('heading',{name:'Registo PT enviado para confirmação'}).waitFor({timeout:30000});
  assert.equal(await page.getByText(clientName,{exact:true}).count(),0);
  assert.equal(await page.getByText(planTitle,{exact:true}).count(),0);
  console.log('PASS: pending and approved PT login, profile and plan navigation, report readiness, sign-out and pending account separation');
  await signOut();
  async function checkTrainer(email, ownClient, ownPlan, foreignClient, foreignPlan) {
    await signIn(email);
    await page.locator('aside').getByRole('button',{name:'Alunos',exact:true}).click({timeout:30000});
    await page.getByRole('heading',{name:ownClient,exact:true}).waitFor({timeout:30000});
    assert.equal(await page.getByText(foreignClient,{exact:true}).count(),0);
    await page.getByRole('heading',{name:ownClient,exact:true}).click({timeout:30000});
    await page.getByText(ownPlan,{exact:true}).waitFor({timeout:30000});
    assert.equal(await page.getByText(foreignClient,{exact:true}).count(),0);
    assert.equal(await page.getByText(foreignPlan,{exact:true}).count(),0);
    // Inspect the actual report in each synthetic trainer session.
    const reportButton = page.getByRole('button',{name:'Relatório PDF',exact:true});
    await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(b=>b.textContent?.trim()==='Relatório PDF'&&!b.disabled),undefined,{timeout:30000});
    const [reportPage] = await Promise.all([
      page.waitForEvent('popup',{timeout:30000}),
      reportButton.click()
    ]);
    try {
      await reportPage.locator('.client-name').waitFor({timeout:30000});
      assert.equal(await reportPage.locator('.client-name').textContent(),ownClient);
      assert.ok((await reportPage.title()).includes(ownClient));
      assert.equal(await reportPage.getByText(foreignClient,{exact:true}).count(),0);
      assert.equal(await reportPage.getByText(foreignPlan,{exact:true}).count(),0);
      assert.equal(await reportPage.locator('.section h2').count(),3);
      await reportPage.getByText('Ainda não existem avaliações físicas registadas para este aluno.',{exact:true}).waitFor();
      const pdf = await reportPage.pdf({format:'A4',printBackground:true});
      assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
      assert.ok(pdf.length>1000,'Generated PDF unexpectedly small');
    } finally { await reportPage.close(); }
    await page.getByRole('button',{name:'Treino',exact:true}).filter({visible:true}).last().click();
    await page.getByText(ownPlan,{exact:true}).first().waitFor({timeout:30000});
    assert.equal(await page.getByText(foreignPlan,{exact:true}).count(),0);
    await signOut();
  }
  await checkTrainer(otherApprovedEmail,otherClientName,otherPlanTitle,clientName,planTitle);
  await checkTrainer(approvedEmail,clientName,planTitle,otherClientName,otherPlanTitle);
  console.log('PASS: two approved synthetic trainers, same document IDs in separate namespaces, profile and training isolation after account switching');
  await signIn(rejectedEmail);
  await page.getByRole('heading',{name:'Registo não autorizado'}).waitFor({timeout:30000});
  assert.equal(await page.getByRole('button',{name:'Alunos',exact:true}).filter({visible:true}).count(),0);
  for (const name of [clientName,planTitle,otherClientName,otherPlanTitle]) {
    assert.equal(await page.getByText(name,{exact:true}).count(),0);
  }
  await signOut();
  console.log('PASS: rejected synthetic PT cannot enter panel after approved sessions');
  assert.deepEqual(blocked, [], 'External HTTP requests blocked');
  console.log('PASS: local Auth, Firestore, synthetic student/PIN, login screen; no nonlocal routed HTTP requests');
} finally {
  if (browser) await browser.close();
  server.kill();
}
