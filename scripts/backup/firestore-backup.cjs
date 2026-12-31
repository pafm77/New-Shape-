'use strict';
// Free Firestore backup over the REST API, so integer, decimal and timestamp
// types survive exactly. Export only reads. Restore works on the emulator only.
// The backup holds personal data: keep it out of the repository.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PAGE = 300;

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
    headers: { Authorization: `Bearer ${target.token}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    redirect: 'error',
  });
  // Response bodies can contain personal data, so only the status is reported.
  if (!response.ok) throw new Error(`request-failed ${response.status}`);
  return response.json();
}

const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/');
const url = (target, p, suffix = '') => `${target.base}/${target.prefix}${p ? `/${encodePath(p)}` : ''}${suffix}`;

async function collectionIds(target, docPath) {
  const ids = [];
  let pageToken;
  do {
    const page = await call(target, url(target, docPath, ':listCollectionIds'), { pageSize: PAGE, pageToken });
    ids.push(...(page.collectionIds ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return ids.sort();
}

async function exportDocuments(target) {
  const documents = [];
  const visit = async (docPath) => {
    for (const id of await collectionIds(target, docPath)) {
      const collection = docPath ? `${docPath}/${id}` : id;
      let pageToken = '';
      do {
        const page = await call(target, url(target, collection,
          `?pageSize=${PAGE}&showMissing=true${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`));
        for (const doc of page.documents ?? []) {
          const p = doc.name.slice(target.prefix.length + 1);
          // A "missing" document has no create time but can still hold subcollections.
          if (doc.createTime) documents.push({ path: p, fields: doc.fields ?? {} });
          await visit(p);
        }
        pageToken = page.nextPageToken;
      } while (pageToken);
    }
  };
  await visit('');
  documents.sort((a, b) => (a.path < b.path ? -1 : 1));
  return { prefix: target.prefix, documents };
}

async function writeDocuments(target, documents, precondition) {
  for (let i = 0; i < documents.length; i += 200) {
    await call(target, url(target, '', ':commit'), {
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

function saveBackup(backup, dir, now = new Date()) {
  if (insideRepository(dir)) throw new Error('refusing to save personal data inside-repository');
  const file = path.join(dir, `newshape-firestore-${now.toISOString().replace(/[:.]/g, '-')}.json`);
  const content = { format: 1, ...backup, count: backup.documents.length, sha256: digest(backup.documents) };
  fs.writeFileSync(file, JSON.stringify(content), { flag: 'wx', mode: 0o600 });
  return file;
}

function loadBackup(file) {
  const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (backup.format !== 1 || backup.count !== backup.documents.length || backup.sha256 !== digest(backup.documents)) {
    throw new Error('backup checksum does not match');
  }
  return backup;
}

async function main(argv, env) {
  const [mode, ...rest] = argv;
  const flags = {};
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--real') flags.real = true;
    else if (rest[i].startsWith('--')) flags[rest[i].slice(2)] = rest[(i += 1)];
  }
  const { project, database, out, file } = flags;
  if (!['export', 'restore', 'verify'].includes(mode) || !project || !database) {
    throw new Error('usage: export|restore|verify --project P --database D [--out DIR] [--file FILE] [--real]');
  }
  let target;
  if (flags.real) {
    if (mode !== 'export') throw new Error('restore and verify are emulator-only');
    if (!env.NS_ACCESS_TOKEN) throw new Error('NS_ACCESS_TOKEN is required for a real export');
    target = realTarget(project, database, env.NS_ACCESS_TOKEN);
  } else {
    if (!env.FIRESTORE_EMULATOR_HOST) throw new Error('set FIRESTORE_EMULATOR_HOST, or pass --real to export a real project');
    target = emulatorTarget(env.FIRESTORE_EMULATOR_HOST, project, database);
  }
  if (mode === 'export') {
    const backup = await exportDocuments(target);
    const saved = saveBackup(backup, out);
    console.log(`Saved ${backup.documents.length} documents, ${brokenLinks(backup).length} broken links: ${saved}`);
    return;
  }
  const backup = loadBackup(file);
  if (mode === 'restore') await restoreDocuments(target, backup);
  const current = await exportDocuments(target);
  const diff = compare(backup, current);
  const links = brokenLinks(current).length - brokenLinks(backup).length;
  console.log(`Expected ${backup.documents.length}, found ${current.documents.length}; missing ${diff.missing.length}, extra ${diff.extra.length}, different ${diff.different.length}, new broken links ${links}`);
  if (diff.missing.length || diff.extra.length || diff.different.length) process.exitCode = 1;
}

module.exports = {
  emulatorTarget, exportDocuments, writeDocuments, restoreDocuments, compare, brokenLinks, saveBackup, loadBackup, main,
};

if (require.main === module) {
  main(process.argv.slice(2), process.env).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
