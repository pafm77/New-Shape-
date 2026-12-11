import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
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
  const context = await browser.newContext({ serviceWorkers: 'block' });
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
  assert.deepEqual(blocked, [], 'External HTTP requests blocked');
  console.log('PASS: local Auth, Firestore, synthetic student/PIN, login screen; no nonlocal routed HTTP requests');
} finally {
  if (browser) await browser.close();
  server.kill();
}
