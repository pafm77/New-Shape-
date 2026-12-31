'use strict';
// Free Firestore backup over the REST API, so integer, decimal and timestamp
// types survive exactly. Export only reads. Restore works on the emulator only.
// The backup holds personal data: keep it out of the repository.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// Firestore Enterprise counts reads in 4 KiB units of data scanned, and without
// indexes every query scans the whole collection. So the copy is one single query.
const DAILY_GOAL = 35000; // of the 50 000 units a day shared by three apps
const estimateUnits = (storedMb) => Math.ceil(storedMb * 256);

function checkBudget({ storedMb, usedToday, goal = DAILY_GOAL }) {
  const size = Number(storedMb);
  const used = Number(usedToday);
  if (storedMb === undefined || storedMb === '' || !(size > 0)) throw new Error('falta --stored-mb: o tamanho guardado, em MB, visto na consola');
  if (usedToday === undefined || usedToday === '' || !(used >= 0)) throw new Error('falta --used-today: as leituras já gastas hoje pelas três bases de dados');
  const units = estimateUnits(size);
  const total = used + units;
  if (total > goal) throw new Error(`Com a cópia (${units}) o dia ficaria em ${total}, acima de 35 000. Não li nada.`);
  return { units, total };
}

function emulatorTarget(hostPort, project, database) {
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(hostPort)) throw new Error('A local emulator address is required');
  return { base: `http://${hostPort}/v1`, prefix: `projects/${project}/databases/${database}/documents`, emulator: true, token: 'owner' };
}
function realTarget(project, database, token) {
  return { base: 'https://firestore.googleapis.com/v1', prefix: `projects/${project}/databases/${database}/documents`, emulator: false, token };
}

async function call(target, url, body) {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${target.token}`,
      'Content-Type': 'application/json',
      // A personal gcloud token needs the project named for the Auth API.
      ...(!target.emulator && target.project ? { 'x-goog-user-project': target.project } : {}),
    },
    body: body && JSON.stringify(body),
    redirect: 'error',
  });
  // Response bodies can contain personal data, so only the status is reported.
  if (!response.ok) throw failure(response.status);
  return response.json();
}

// No retries anywhere: a second attempt would spend the quota again.
const failure = (status) => new Error(status === 429
  ? 'quota-exceeded 429: a quota do dia acabou. Nada foi guardado; não repitas hoje.'
  : `request-failed ${status}`);

const url = (target, suffix) => `${target.base}/${target.prefix}${suffix}`;

// One query over every collection and subcollection, including those whose
// parent document no longer exists.
const EVERYTHING = { from: [{ allDescendants: true }] };

async function exportDocuments(target, { maxBytes = Infinity } = {}) {
  const response = await fetch(url(target, ':runQuery'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${target.token}`,
      'Content-Type': 'application/json',
      ...(!target.emulator && target.project ? { 'x-goog-user-project': target.project } : {}),
    },
    body: JSON.stringify({ structuredQuery: EVERYTHING }),
    redirect: 'error',
  });
  if (!response.ok) throw failure(response.status);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    // Leaving the loop closes the connection.
    if (bytes > maxBytes) throw new Error('the database is larger than declared: stopped, nothing saved');
    chunks.push(chunk);
  }
  let rows;
  try {
    rows = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Error('incomplete answer from the database: nothing saved');
  }
  // A query can fail half way, after some documents were already sent.
  const failed = rows.find((r) => r.error);
  if (failed) throw failure(failed.error.code);
  const documents = rows.filter((r) => r.document).map(({ document }) => (
    { path: document.name.slice(target.prefix.length + 1), fields: document.fields ?? {} }));
  documents.sort((a, b) => (a.path < b.path ? -1 : 1));
  return { prefix: target.prefix, documents };
}

// ---- Firebase Auth accounts (not part of Firestore) ----
function emulatorAuth(hostPort, project) {
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(hostPort)) throw new Error('A local emulator address is required');
  return { base: `http://${hostPort}/identitytoolkit.googleapis.com/v1/projects/${project}`, project, emulator: true, token: 'owner' };
}
const realAuth = (project, token) =>
  ({ base: `https://identitytoolkit.googleapis.com/v1/projects/${project}`, project, emulator: false, token });

async function exportAccounts(auth) {
  const accounts = [];
  let pageToken = '';
  do {
    const page = await call(auth, `${auth.base}/accounts:batchGet?maxResults=500${pageToken ? `&nextPageToken=${encodeURIComponent(pageToken)}` : ''}`);
    accounts.push(...(page.users ?? []));
    pageToken = page.users?.length ? page.nextPageToken : '';
  } while (pageToken);
  return accounts;
}

async function restoreAccounts(auth, accounts) {
  if (!auth.emulator) throw new Error('restore is emulator-only');
  for (let i = 0; i < accounts.length; i += 500) {
    const result = await call(auth, `${auth.base}/accounts:batchCreate`, { users: accounts.slice(i, i + 500) });
    if (result.error?.length) throw new Error(`restore-failed: ${result.error.length} accounts`);
  }
}

async function writeDocuments(target, documents, precondition) {
  for (let i = 0; i < documents.length; i += 200) {
    await call(target, url(target, ':commit'), {
      writes: documents.slice(i, i + 200).map((d) => ({
        update: { name: `${target.prefix}/${d.path}`, fields: d.fields },
        ...(precondition ? { currentDocument: precondition } : {}),
      })),
    });
  }
}

// References point at a database by name, so they follow the restore target.
function retarget(value, from, to) {
  if (Array.isArray(value)) return value.map((v) => retarget(v, from, to));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) =>
    [k, k === 'referenceValue' && typeof v === 'string' && v.startsWith(`${from}/`) ? to + v.slice(from.length) : retarget(v, from, to)]));
}

async function restoreDocuments(target, backup) {
  if (!target.emulator) throw new Error('restore is emulator-only');
  const documents = backup.documents.map((d) => ({ path: d.path, fields: retarget(d.fields, backup.prefix, target.prefix) }));
  try {
    await writeDocuments(target, documents, { exists: false });
  } catch (err) {
    throw new Error(`restore-failed: ${err.message}`);
  }
}

const canonical = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
};
const digest = (documents) => crypto.createHash('sha256').update(canonical(documents)).digest('hex');

function compare(expected, actual) {
  const map = (b) => new Map(b.documents.map((d) => [d.path, canonical(retarget(d.fields, b.prefix, 'db'))]));
  const a = map(expected);
  const b = map(actual);
  return {
    missing: [...a.keys()].filter((k) => !b.has(k)),
    extra: [...b.keys()].filter((k) => !a.has(k)),
    different: [...a.keys()].filter((k) => b.has(k) && a.get(k) !== b.get(k)),
  };
}

// Links by identifier between studio collections. Old data may already have gaps,
// so compare this list before and after instead of expecting it to be empty.
const LINKS = { clientId: 'clients', planId: 'workout_plans', planItemId: 'workout_plan_items', sessionId: 'sessions' };
function brokenLinks(backup) {
  const paths = new Set(backup.documents.map((d) => d.path));
  const broken = [];
  for (const doc of backup.documents) {
    const [users, studio, , , nested] = doc.path.split('/');
    if (users !== 'users' || nested) continue;
    for (const [field, collection] of Object.entries(LINKS)) {
      const id = doc.fields[field]?.stringValue;
      if (id && !paths.has(`users/${studio}/${collection}/${id}`)) broken.push(`${doc.path} -> ${collection}/${id}`);
    }
  }
  return broken.sort();
}

function insideRepository(dir) {
  for (let current = fs.realpathSync(dir); ; current = path.dirname(current)) {
    if (fs.existsSync(path.join(current, '.git'))) return true;
    if (current === path.dirname(current)) return false;
  }
}

// AES-256-GCM with a key derived from the passphrase. Layout: magic, salt, iv, tag, data.
const MAGIC = Buffer.from('NSBK1');
const keyFrom = (passphrase, salt) => crypto.scryptSync(passphrase, salt, 32, { N: 2 ** 15, maxmem: 64 * 1024 * 1024 });

function encrypt(text, passphrase) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyFrom(passphrase, salt), iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), data]);
}
function decrypt(bytes, passphrase) {
  const [salt, iv, tag, data] = [bytes.subarray(5, 21), bytes.subarray(21, 33), bytes.subarray(33, 49), bytes.subarray(49)];
  if (!passphrase) throw new Error('this backup is encrypted: a passphrase is required');
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyFrom(passphrase, salt), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    throw new Error('wrong passphrase or damaged backup');
  }
}

function saveBackup(backup, dir, { passphrase, now = new Date() } = {}) {
  if (insideRepository(dir)) throw new Error('refusing to save personal data inside-repository');
  const name = `newshape-${now.toISOString().replace(/[:.]/g, '-')}.json${passphrase ? '.enc' : ''}`;
  const file = path.join(dir, name);
  const content = JSON.stringify({
    format: 1, ...backup, count: backup.documents.length, sha256: digest(backup.documents),
    ...(backup.accounts ? { accountsSha256: digest(backup.accounts) } : {}),
  });
  fs.writeFileSync(file, passphrase ? encrypt(content, passphrase) : content, { flag: 'wx', mode: 0o600 });
  return file;
}

function loadBackup(file, { passphrase } = {}) {
  const bytes = fs.readFileSync(file);
  const backup = JSON.parse(bytes.subarray(0, 5).equals(MAGIC) ? decrypt(bytes, passphrase) : bytes.toString('utf8'));
  if (backup.format !== 1 || backup.count !== backup.documents.length || backup.sha256 !== digest(backup.documents)
    || (backup.accounts && backup.accountsSha256 !== digest(backup.accounts))) {
    throw new Error('backup checksum does not match');
  }
  return backup;
}

// Typed without echo, so the passphrase never lands in the shell history.
function askHidden(question) {
  return new Promise((resolve) => {
    const readline = require('node:readline');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    process.stdout.write(question);
    rl._writeToOutput = () => {};
    rl.question('', (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

const MODES = ['estimate', 'copy', 'check', 'restore', 'verify'];

async function main(argv, env, ask = askHidden) {
  const [mode, ...rest] = argv;
  const flags = {};
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--real') flags.real = true;
    else if (rest[i] === '--yes') flags.yes = true;
    else if (rest[i].startsWith('--')) flags[rest[i].slice(2)] = rest[(i += 1)];
  }
  const { project, database, out, file } = flags;
  if (!MODES.includes(mode) || (mode !== 'check' && (!project || !database))) {
    throw new Error(`usage: ${MODES.join('|')} --project P --database D [--out DIR] [--file FILE] [--real]`);
  }
  const passphrase = async () => env.NS_BACKUP_PASSPHRASE || ask('Frase de cifra (não aparece ao escrever): ');
  if (mode === 'check') {
    const backup = loadBackup(file, { passphrase: await passphrase() });
    console.log(`Ficheiro íntegro: ${backup.documents.length} documentos, ${backup.accounts?.length ?? 0} contas, ${brokenLinks(backup).length} ligações já partidas`);
    return;
  }

  // Estimating needs neither a key nor the database.
  if (mode === 'estimate') {
    const units = estimateUnits(Number(flags['stored-mb']));
    if (!(units > 0)) throw new Error('falta --stored-mb: o tamanho guardado, em MB, visto na consola');
    console.log(`A cópia gasta até cerca de ${units} unidades de leitura.`);
    return units;
  }

  let target;
  let auth;
  if (flags.real) {
    if (mode !== 'copy') throw new Error('restore and verify are emulator-only');
    if (!env.NS_ACCESS_TOKEN) throw new Error('NS_ACCESS_TOKEN is required to read a real project');
    target = { ...realTarget(project, database, env.NS_ACCESS_TOKEN), project };
    auth = realAuth(project, env.NS_ACCESS_TOKEN);
  } else {
    if (!env.FIRESTORE_EMULATOR_HOST) throw new Error('set FIRESTORE_EMULATOR_HOST, or pass --real to read a real project');
    target = emulatorTarget(env.FIRESTORE_EMULATOR_HOST, project, database);
    auth = env.FIREBASE_AUTH_EMULATOR_HOST && emulatorAuth(env.FIREBASE_AUTH_EMULATOR_HOST, project);
  }

  if (mode === 'copy') {
    let maxBytes = Infinity;
    if (flags.real) {
      const budget = checkBudget({ storedMb: flags['stored-mb'], usedToday: flags['used-today'] });
      console.log(`A cópia gasta até cerca de ${budget.units} unidades; o dia fica em ${budget.total}.`);
      // The answer is wordier than the stored data; ten times over means the size was wrong.
      maxBytes = Math.max(20, Number(flags['stored-mb']) * 10) * 1024 * 1024;
    }
    const secret = await passphrase();
    if (flags.real) {
      if (secret.length < 12) throw new Error('use a passphrase with at least 12 characters');
      if (!flags.yes && (await ask('Escreve COPIAR para ler os dados reais: ')) !== 'COPIAR') throw new Error('cancelled');
    }
    const backup = await exportDocuments(target, { maxBytes });
    if (auth) backup.accounts = await exportAccounts(auth);
    const saved = saveBackup(backup, out, { passphrase: secret });
    const check = loadBackup(saved, { passphrase: secret });
    const redacted = (check.accounts ?? []).filter((a) => a.passwordHash === Buffer.from('REDACTED').toString('base64')).length;
    console.log(`Guardado e relido: ${check.documents.length} documentos, ${check.accounts?.length ?? 0} contas, ${brokenLinks(check).length} ligações partidas.`);
    if (redacted) console.log(`ATENÇÃO: ${redacted} contas sem resumo da palavra-passe (falta permissão). Essas contas não seriam recuperáveis.`);
    console.log(saved);
    return;
  }

  const backup = loadBackup(file, { passphrase: env.NS_BACKUP_PASSPHRASE || (file.endsWith('.enc') ? await passphrase() : undefined) });
  if (mode === 'restore') {
    await restoreDocuments(target, backup);
    if (auth && backup.accounts) await restoreAccounts(auth, backup.accounts);
  }
  const current = await exportDocuments(target);
  const diff = compare(backup, current);
  const links = brokenLinks(current).length - brokenLinks(backup).length;
  console.log(`Expected ${backup.documents.length}, found ${current.documents.length}; missing ${diff.missing.length}, extra ${diff.extra.length}, different ${diff.different.length}, new broken links ${links}`);
  if (auth && backup.accounts) {
    const restored = new Set((await exportAccounts(auth)).map((a) => a.localId));
    const lost = backup.accounts.filter((a) => !restored.has(a.localId)).length;
    console.log(`Accounts expected ${backup.accounts.length}, missing ${lost}`);
    if (lost) process.exitCode = 1;
  }
  if (diff.missing.length || diff.extra.length || diff.different.length) process.exitCode = 1;
}

module.exports = {
  checkBudget, estimateUnits, emulatorAuth, exportAccounts, restoreAccounts,
  emulatorTarget, exportDocuments, writeDocuments, restoreDocuments, compare, brokenLinks, saveBackup, loadBackup, main,
  insideRepository, askHidden,
};

if (require.main === module) {
  main(process.argv.slice(2), process.env).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
