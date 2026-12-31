const { chromium } = require('playwright');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch();
  for (const [name, viewport] of [['desktop', { width: 820, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 2 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // Nothing but this preview and the web fonts may be reached.
    await page.route('**/*', (route) =>
      /^http:\/\/127\.0\.0\.1:4173\/|^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(route.request().url())
        ? route.continue() : route.abort());
    await page.goto('http://127.0.0.1:4173/');
    await page.getByRole('button', { name: 'Criar convite' }).click();
    await page.getByRole('button', { name: 'Copiar Convite' }).waitFor();
    const text = await page.locator('#root').innerText();
    const order = ['Link do PT', 'Link do Aluno', 'Entrada na app', 'Convite para novo aluno'].map((t) => text.indexOf(t));
    console.log(name, 'order', order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])) ? 'ok' : order.join(','),
      'overflow', await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), 'errors', errors.length, errors.slice(0, 2).join(' | '));
    await page.screenshot({ path: path.join(process.env.SHOT_DIR || __dirname, `links-${name}.png`), fullPage: true });
    await page.close();
  }
  await browser.close();
})();
