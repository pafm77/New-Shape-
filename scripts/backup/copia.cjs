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
const CODE = path.resolve(__dirname, '../..');

const visibleAsk = (question) => new Promise((resolve) => {
  const rl = require('node:readline').createInterface({ input: process.stdin, output: process.stdout });
  rl.question(question, (answer) => { rl.close(); resolve(answer); });
});

async function copy(deps = {}) {
  const {
    home = os.homedir(), say = console.log, ask = visibleAsk, askHidden = tool.askHidden, now = () => new Date(),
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
  // The quota day ends at midnight in California, about 08:00 in Portugal.
  const californiaHour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'America/Los_Angeles' }).format(now()));
  if (californiaHour < 21) {
    say('ATENÇÃO: o dia da quota ainda tem muitas horas pela frente. É mais seguro copiar entre as 05:00 e as 07:00.');
  }
  const storedMb = (await ask('Dados guardados na base New Shape, em MB (consola): ')).trim().replace(',', '.');
  const usedToday = (await ask('Leituras já gastas hoje, somando as três bases de dados: ')).trim().replace(/\s/g, '');
  const { units, total } = tool.checkBudget({ storedMb, usedToday });
  say(`A cópia gasta até cerca de ${units.toLocaleString('pt-PT', { useGrouping: 'always' })} unidades; o dia fica em ${total.toLocaleString('pt-PT', { useGrouping: 'always' })} de 35 000.`);
  if ((await ask('Escreve sim para continuar: ')).trim().toLowerCase() !== 'sim') throw new Error('Cancelado. Nada foi copiado.');

  const first = await askHidden('Frase de cifra, 12 caracteres ou mais (não aparece ao escrever): ');
  if (first.length < 12) throw new Error('A frase precisa de pelo menos 12 caracteres. Nada foi copiado.');
  if (await askHidden('Repete a frase: ') !== first) throw new Error('As duas frases não são iguais. Nada foi copiado.');

  fs.mkdirSync(out, { recursive: true, mode: 0o700 });
  await backup(['copy', ...target, '--out', out, '--stored-mb', storedMb, '--used-today', usedToday], { ...env, NS_BACKUP_PASSPHRASE: first });
  say('');
  say('Falta um passo à mão: guardar os «Parâmetros de hash da palavra-passe» da consola no gestor de palavras-passe.');
  say(`A cópia está em ${out}. Não a envies a ninguém nem a serviços de IA.`);
  say('Para saber que índices compensam, sem ler nada do Firebase: node indices/analisar-copia.cjs <ficheiro indicado acima>');
}

module.exports = { copy };

if (require.main === module) {
  copy().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
