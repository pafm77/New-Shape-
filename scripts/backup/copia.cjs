'use strict';
// Guided copy of the New Shape database, run by the owner on their own computer:
//   gcloud auth login
//   node scripts/backup/copia.cjs --apenas-newshape
// It only reads that database: no sign-in accounts, nothing about the other apps
// of the project. The work is done by firestore-backup.cjs; this gets the
// temporary key, shows the cost first and asks for the passphrase twice.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execSync } = require('node:child_process');
const tool = require('./firestore-backup.cjs');

const OPTION = '--apenas-newshape';
const CODE = path.resolve(__dirname, '../..');

const visibleAsk = (question) => new Promise((resolve) => {
  const rl = require('node:readline').createInterface({ input: process.stdin, output: process.stdout });
  rl.question(question, (answer) => { rl.close(); resolve(answer); });
});

async function copy(deps = {}) {
  const {
    argv = process.argv.slice(2), home = os.homedir(), say = console.log, ask = visibleAsk, askHidden = tool.askHidden, now = () => new Date(),
    exec = (command) => execSync(command, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
    backup = (args, env) => tool.main(args, env, ask),
  } = deps;

  if (argv.length !== 1 || argv[0] !== OPTION) {
    throw new Error(`Indica o que copiar: node scripts/backup/copia.cjs ${OPTION}\n(só a base Firestore New Shape, sem contas de utilizador). Não fiz nada.`);
  }
  const out = path.join(home, 'newshape-backup');
  const relative = path.relative(CODE, out);
  if (!relative.startsWith('..') && !path.isAbsolute(relative)) throw new Error('A cópia não pode ficar dentro da pasta do código.');
  fs.mkdirSync(out, { recursive: true, mode: 0o700 });
  tool.checkDestination(out);

  let token;
  try {
    token = exec('gcloud auth print-access-token').trim();
  } catch {
    throw new Error('Não consegui a chave temporária. Instala o Google Cloud CLI e corre primeiro: gcloud auth login');
  }
  if (!token) throw new Error('Chave vazia. Corre primeiro: gcloud auth login');

  const target = ['--real', '--project', tool.NEW_SHAPE.project, '--database', tool.NEW_SHAPE.database];
  const env = { NS_ACCESS_TOKEN: token };
  say('Vou copiar só a base Firestore New Shape. Sem contas de utilizador; as outras bases do projeto não são lidas.');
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

  await backup(['copy', ...target, '--out', out, '--stored-mb', storedMb, '--used-today', usedToday], { ...env, NS_BACKUP_PASSPHRASE: first });
  say('');
  say(`A cópia está em ${out}. Não a envies a ninguém nem a serviços de IA.`);
  say('Para não deixar a sessão aberta neste computador: gcloud auth revoke');
}

module.exports = { copy };

if (require.main === module) {
  copy().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
