'use strict';
// Guided copy of the real data, run by the owner on their own computer:
//   gcloud auth login
//   node scripts/backup/copia.cjs
// It only reads. The work is done by firestore-backup.cjs; this gets the
// temporary key, shows the cost first and asks for the passphrase twice.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execSync } = require('node:child_process');
const tool = require('./firestore-backup.cjs');

const PROJECT = 'gen-lang-client-0155852066';
const DATABASE = 'ai-studio-android-newshape-d075cea5-72ee-42bf-9cf2-fa777e0d0a4c';
const LIMIT = 40000; // leaves room in the 50 000 daily free reads
const CODE = path.resolve(__dirname, '../..');

const visibleAsk = (question) => new Promise((resolve) => {
  const rl = require('node:readline').createInterface({ input: process.stdin, output: process.stdout });
  rl.question(question, (answer) => { rl.close(); resolve(answer); });
});

async function copy(deps = {}) {
  const {
    home = os.homedir(), say = console.log, ask = visibleAsk, askHidden = tool.askHidden,
    exec = (command) => execSync(command, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
    backup = (argv, env) => tool.main(argv, env, ask),
  } = deps;

  const out = path.join(home, 'newshape-backup');
  const relative = path.relative(CODE, out);
  if (!relative.startsWith('..') && !path.isAbsolute(relative)) throw new Error('A cópia não pode ficar dentro da pasta do código.');

  let token;
  try {
    token = exec('gcloud auth print-access-token').trim();
  } catch {
    throw new Error('Não consegui a chave temporária. Instala o Google Cloud CLI e corre primeiro: gcloud auth login');
  }
  if (!token) throw new Error('Chave vazia. Corre primeiro: gcloud auth login');

  try {
    const others = exec(`gcloud firestore databases list --project=${PROJECT} --format="value(name)"`)
      .split('\n').map((line) => line.trim().split('/').pop()).filter((name) => name && name !== DATABASE);
    if (others.length) say(`ATENÇÃO: o projeto tem outra(s) base(s), que esta cópia não inclui: ${others.join(', ')}. Avisa antes de confiar na cópia.`);
  } catch {
    say('Não consegui listar as bases de dados do projeto; sigo com a base da app.');
  }

  const target = ['--real', '--project', PROJECT, '--database', DATABASE];
  const env = { NS_ACCESS_TOKEN: token };
  const total = await backup(['estimate', ...target], env);
  if (total > LIMIT) throw new Error(`São ${total} registos, mais de 40 000. Não copiei nada: avisa antes de continuar.`);
  if ((await ask('Escreve sim para continuar: ')).trim().toLowerCase() !== 'sim') throw new Error('Cancelado. Nada foi copiado.');

  const first = await askHidden('Frase de cifra, 12 caracteres ou mais (não aparece ao escrever): ');
  if (first.length < 12) throw new Error('A frase precisa de pelo menos 12 caracteres. Nada foi copiado.');
  if (await askHidden('Repete a frase: ') !== first) throw new Error('As duas frases não são iguais. Nada foi copiado.');

  fs.mkdirSync(out, { recursive: true, mode: 0o700 });
  await backup(['copy', ...target, '--out', out], { ...env, NS_BACKUP_PASSPHRASE: first });
  say('');
  say('Falta um passo à mão: guardar os «Parâmetros de hash da palavra-passe» da consola no gestor de palavras-passe.');
  say(`A cópia está em ${out}. Não a envies a ninguém nem a serviços de IA.`);
}

module.exports = { copy };

if (require.main === module) {
  copy().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
