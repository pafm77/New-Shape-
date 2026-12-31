'use strict';
// The guided copy: no network and no real project. gcloud and the backup tool are fakes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { copy } = require('./copia.cjs');

const TOKEN = 'chave-temporaria-ficticia';
function setup(t, { answers = ['sim'], secrets = ['uma frase bem longa', 'uma frase bem longa'], total = 1200, gcloud, databases } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-home-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const calls = [];
  const printed = [];
  const deps = {
    home,
    say: (line) => printed.push(line),
    ask: async () => answers.shift(),
    askHidden: async () => secrets.shift(),
    exec: (command) => {
      if (gcloud === 'missing') throw new Error('not found');
      if (command.startsWith('gcloud auth print-access-token')) return `${TOKEN}\n`;
      return databases ?? 'projects/p/databases/ai-studio-android-newshape-d075cea5-72ee-42bf-9cf2-fa777e0d0a4c\n';
    },
    backup: async (argv, env) => { calls.push({ argv, env }); return argv[0] === 'estimate' ? total : undefined; },
  };
  return { home, calls, printed, deps };
}
const modes = (calls) => calls.map((c) => c.argv[0]);

test('estimates, then copies the app database into a folder outside the code', async (t) => {
  const { home, calls, printed, deps } = setup(t);
  await copy(deps);
  assert.deepEqual(modes(calls), ['estimate', 'copy']);
  const argv = calls[1].argv;
  assert.ok(argv.includes('--real'));
  assert.ok(!argv.includes('--yes'), 'the tool still asks for COPIAR');
  assert.equal(argv[argv.indexOf('--project') + 1], 'gen-lang-client-0155852066');
  assert.match(argv[argv.indexOf('--database') + 1], /^ai-studio-android-newshape-/);
  assert.equal(argv[argv.indexOf('--out') + 1], path.join(home, 'newshape-backup'));
  assert.equal(calls[1].env.NS_ACCESS_TOKEN, TOKEN);
  assert.equal(calls[1].env.NS_BACKUP_PASSPHRASE, 'uma frase bem longa');
  assert.ok(!printed.join('\n').includes(TOKEN), 'the key is never shown');
});

test('nothing is copied without gcloud, a matching long phrase and a yes', async (t) => {
  const cases = [
    [{ gcloud: 'missing' }, /gcloud auth login/],
    [{ secrets: ['uma frase bem longa', 'uma frase bem lonja'] }, /não são iguais/],
    [{ secrets: ['curta', 'curta'] }, /12 caracteres/],
    [{ answers: ['não'] }, /Cancelado/],
    [{ total: 40001 }, /40 000/],
  ];
  for (const [options, message] of cases) {
    const { calls, deps } = setup(t, options);
    await assert.rejects(copy(deps), message);
    assert.ok(!modes(calls).includes('copy'), String(message));
  }
});

test('other databases in the project are reported', async (t) => {
  const { printed, deps } = setup(t, {
    databases: 'projects/p/databases/(default)\nprojects/p/databases/ai-studio-android-newshape-d075cea5-72ee-42bf-9cf2-fa777e0d0a4c\n',
  });
  await copy(deps);
  assert.match(printed.join('\n'), /outra\(s\) base\(s\).*\(default\)/);
});

test('a destination inside the code folder is refused', async (t) => {
  const { calls, deps } = setup(t);
  await assert.rejects(copy({ ...deps, home: __dirname }), /pasta do código/);
  assert.deepEqual(calls, []);
  fs.rmSync(path.join(__dirname, 'newshape-backup'), { recursive: true, force: true });
});
