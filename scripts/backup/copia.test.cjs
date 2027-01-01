'use strict';
// The guided copy: no network and no real project. gcloud and the backup tool are fakes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { copy } = require('./copia.cjs');

const TOKEN = 'chave-temporaria-ficticia';
// 05:00 in Lisbon is late in the day the quota counts (it ends around 08:00).
const LATE = new Date('2026-01-15T05:00:00Z');
function setup(t, { answers = ['20', '9000', 'sim'], secrets = ['uma frase bem longa', 'uma frase bem longa'], now = LATE, gcloud, argv = ['--apenas-newshape'] } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-home-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const calls = [];
  const printed = [];
  const commands = [];
  const deps = {
    argv,
    home,
    now: () => now,
    say: (line) => printed.push(line),
    ask: async () => answers.shift(),
    askHidden: async () => secrets.shift(),
    exec: (command) => {
      commands.push(command);
      if (gcloud === 'missing') throw new Error('not found');
      return `${TOKEN}\n`;
    },
    backup: async (argv, env) => { calls.push({ argv, env }); },
  };
  return { home, calls, printed, commands, deps };
}
const modes = (calls) => calls.map((c) => c.argv[0]);

test('checks the budget, then copies the app database into a folder outside the code', async (t) => {
  const { home, calls, printed, deps } = setup(t);
  await copy(deps);
  assert.deepEqual(modes(calls), ['copy']);
  const argv = calls[0].argv;
  assert.equal(argv[argv.indexOf('--stored-mb') + 1], '20');
  assert.equal(argv[argv.indexOf('--used-today') + 1], '9000');
  assert.match(printed.join('\n'), /5\s120 unidades/);
  assert.doesNotMatch(printed.join('\n'), /ainda tem muitas horas/);
  assert.ok(argv.includes('--real'));
  assert.ok(!argv.includes('--yes'), 'the tool still asks for COPIAR');
  assert.equal(argv[argv.indexOf('--project') + 1], 'gen-lang-client-0155852066');
  assert.match(argv[argv.indexOf('--database') + 1], /^ai-studio-android-newshape-/);
  assert.equal(argv[argv.indexOf('--out') + 1], path.join(home, 'newshape-backup'));
  assert.equal(calls[0].env.NS_ACCESS_TOKEN, TOKEN);
  assert.equal(calls[0].env.NS_BACKUP_PASSPHRASE, 'uma frase bem longa');
  assert.ok(!printed.join('\n').includes(TOKEN), 'the key is never shown');
});

test('nothing is copied without gcloud, a matching long phrase and a yes', async (t) => {
  const cases = [
    [{ gcloud: 'missing' }, /gcloud auth login/],
    [{ secrets: ['uma frase bem longa', 'uma frase bem lonja'] }, /não são iguais/],
    [{ secrets: ['curta', 'curta'] }, /12 caracteres/],
    [{ answers: ['20', '9000', 'não'] }, /Cancelado/],
    [{ answers: ['20', '30000', 'sim'] }, /35 000/],
    [{ answers: ['muitos', '9000', 'sim'] }, /--stored-mb/],
  ];
  for (const [options, message] of cases) {
    const { calls, deps } = setup(t, options);
    await assert.rejects(copy(deps), message);
    assert.ok(!modes(calls).includes('copy'), String(message));
  }
});

test('a copy early in the quota day is warned about', async (t) => {
  const { printed, deps } = setup(t, { now: new Date('2026-01-15T11:00:00Z') });
  await copy(deps);
  assert.match(printed.join('\n'), /ainda tem muitas horas/);
});

test('a size typed with a comma is understood', async (t) => {
  const { calls, deps } = setup(t, { answers: ['1,5', '0', 'sim'] });
  await copy(deps);
  assert.equal(calls[0].argv[calls[0].argv.indexOf('--stored-mb') + 1], '1.5');
});

test('without the explicit option nothing happens at all', async (t) => {
  for (const argv of [[], ['--tudo']]) {
    const { calls, commands, deps } = setup(t, { argv });
    await assert.rejects(copy(deps), /--apenas-newshape/);
    assert.deepEqual([calls, commands], [[], []]);
  }
});

test('only the temporary key is asked of gcloud: nothing about other databases or accounts', async (t) => {
  const { commands, printed, deps } = setup(t);
  await copy(deps);
  assert.deepEqual(commands, ['gcloud auth print-access-token']);
  assert.doesNotMatch(printed.join('\n'), /hash|outra\(s\) base/i);
  assert.match(printed.join('\n'), /Sem contas/);
});

test('a home folder synced to the cloud is refused before anything else', async (t) => {
  const { home, calls, commands, deps } = setup(t);
  await assert.rejects(copy({ ...deps, home: path.join(home, 'OneDrive') }), /sincronizada/);
  assert.deepEqual([calls, commands], [[], []]);
});

test('a destination inside the code folder is refused', async (t) => {
  const { calls, deps } = setup(t);
  await assert.rejects(copy({ ...deps, home: __dirname }), /code folder|pasta do código|inside-repository/);
  assert.deepEqual(calls, []);
  fs.rmSync(path.join(__dirname, 'newshape-backup'), { recursive: true, force: true });
});
