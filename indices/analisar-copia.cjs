'use strict';
// Says which indexes would pay off, from a backup copy already on this computer.
// Reads nothing from Firebase and prints only counts, sizes and collection names.
//   node indices/analisar-copia.cjs <ficheiro da cópia>
const { loadBackup, askHidden } = require('../scripts/backup/firestore-backup.cjs');
const consultas = require('./consultas.json');

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;

// ---- Firestore storage size rules ----
const stringSize = (s) => Buffer.byteLength(s, 'utf8') + 1;
function valueSize(v) {
  if ('stringValue' in v) return stringSize(v.stringValue);
  if ('integerValue' in v || 'doubleValue' in v || 'timestampValue' in v) return 8;
  if ('booleanValue' in v || 'nullValue' in v) return 1;
  if ('bytesValue' in v) return Buffer.from(v.bytesValue, 'base64').length;
  if ('referenceValue' in v) return nameSize(v.referenceValue.split('/documents/')[1] ?? v.referenceValue);
  if ('geoPointValue' in v) return 16;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).reduce((sum, x) => sum + valueSize(x), 0);
  return fieldsSize(v.mapValue?.fields ?? {});
}
const fieldsSize = (fields) => Object.entries(fields).reduce((sum, [k, v]) => sum + stringSize(k) + valueSize(v), 0);
const nameSize = (path) => path.split('/').reduce((sum, part) => sum + stringSize(part), 16);
const documentSize = (doc) => nameSize(doc.path) + fieldsSize(doc.fields) + 32;
// Collection name, document name, indexed value and 48 bytes.
const entrySize = (collection, doc, field) =>
  stringSize(collection) + stringSize(doc.id) + (doc.fields[field] ? valueSize(doc.fields[field]) : 1) + 48;

// ---- The same time limits the app uses ----
const today = (now) => Math.floor(now / DAY) * DAY;
const monday = (now) => today(now) - ((new Date(now).getUTCDay() + 6) % 7) * DAY;
function weekKey(millis) {
  const thursday = new Date(millis + 3 * DAY);
  const year = thursday.getUTCFullYear();
  const week = Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / WEEK) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

const text = (doc, field) => doc.fields[field]?.stringValue;
function number(doc, field) {
  const v = doc.fields[field] ?? {};
  return v.timestampValue ? Date.parse(v.timestampValue) : Number(v.integerValue ?? v.doubleValue ?? NaN);
}

/** The group a typical student gets: the middle one by size, among those with data. */
function median(groups) {
  const sorted = [...groups].sort((a, b) => a.length - b.length);
  return sorted[Math.floor(sorted.length / 2)] ?? [];
}
function groupBy(docs, key) {
  const groups = new Map();
  for (const doc of docs) {
    const k = key(doc);
    if (k !== undefined) groups.set(k, [...(groups.get(k) ?? []), doc]);
  }
  return groups;
}

function found(query, docs, studio, now) {
  const { tipo, campo, valor } = query;
  if (tipo === 'igual') return median(groupBy(docs, (d) => text(d, campo)).values());
  if (tipo === 'em') {
    const owner = new Map((studio.get('workout_plans') ?? []).map((p) => [p.id, text(p, 'clientId')]));
    return median(groupBy(docs, (d) => owner.get(text(d, campo))).values());
  }
  if (tipo === 'ultimos') return [...docs].sort((a, b) => number(b, campo) - number(a, campo)).slice(0, valor);
  const from = cutoff(query, now);
  return docs.filter((d) => (typeof from === 'string' ? text(d, campo) >= from : number(d, campo) >= from));
}

/** The lower limit of a time window, as the app computes it. */
function cutoff({ campo, valor }, now) {
  if (campo === 'weekKey') return weekKey(monday(now) - valor * WEEK);
  return campo === 'expiresAtMillis' ? today(now) : monday(now) - valor * WEEK;
}

const units = (bytes) => Math.max(1, Math.ceil(bytes / 4096));

function verdict(total, scan, indexed) {
  if (!total) return 'sem dados';
  if (Math.abs(scan - indexed) < 10) return 'não vale a pena';
  if (indexed > scan) return 'NÃO CRIAR (ficava mais caro)';
  return indexed * 2 <= scan ? 'CRIAR' : 'pouca diferença: medir antes';
}

function analyse(backup, queries, { now = Date.now() } = {}) {
  const studios = new Map();
  for (const doc of backup.documents) {
    const parts = doc.path.split('/');
    if (parts[0] !== 'users' || parts.length !== 4) continue;
    const [, uid, collection, id] = parts;
    if (!studios.has(uid)) studios.set(uid, new Map());
    const studio = studios.get(uid);
    if (!studio.has(collection)) studio.set(collection, []);
    studio.get(collection).push({ ...doc, id, size: documentSize(doc) });
  }
  const bytesOf = (docs) => docs.reduce((sum, d) => sum + d.size, 0);
  // Queries never leave one studio, so the largest one is the worst case.
  const studio = [...studios.values()].sort((a, b) => bytesOf([...b.values()].flat()) - bytesOf([...a.values()].flat()))[0] ?? new Map();

  const indexes = [];
  const openings = {};
  const everything = {};
  for (const query of queries) {
    if (query.ramo !== 'main') continue;
    const { colecao, tipo, campo, quem, quando } = query;
    const docs = studio.get(colecao) ?? [];
    let before = tipo === 'ponto' ? 1 : units(bytesOf(docs));
    let after = before;
    if (['igual', 'em', 'desde', 'ultimos'].includes(tipo)) {
      const hits = found(query, docs, studio, now);
      const indexed = Math.max(1, Math.ceil(hits.reduce((sum, d) => sum + entrySize(colecao, d, campo), 0) / 4096)
        + hits.reduce((sum, d) => sum + units(d.size), 0));
      const everywhere = [...studios.values()].reduce((sum, s) => sum + (s.get(colecao)?.length ?? 0), 0);
      const row = {
        colecao, campo, quem, quando, documents: docs.length, hits: hits.length,
        scan: before, indexed, verdict: verdict(docs.length, before, indexed), writesToBuild: everywhere,
      };
      indexes.push(row);
      if (row.verdict === 'CRIAR') after = indexed;
    } else if (tipo === 'outro') {
      continue;
    }
    for (const [totals, counts] of [[openings, quando === 'abertura'], [everything, true]]) {
      totals[quem] ??= { before: 0, after: 0 };
      if (counts) {
        totals[quem].before += before;
        totals[quem].after += after;
      }
    }
  }
  const known = new Set(queries.map((q) => q.colecao));
  const collections = [...studio].filter(([name]) => known.has(name))
    .map(([name, docs]) => ({ name, documents: docs.length, kib: Math.ceil(bytesOf(docs) / 1024) }))
    .sort((a, b) => b.kib - a.kib);
  return { studios: studios.size, collections, indexes, openings, everything };
}

function report(result) {
  const lines = [
    `Estúdio com mais dados (de ${result.studios}). Estimativa a partir da cópia; nada foi lido do Firebase.`,
    '',
    '| Coleção | Documentos | KiB |', '|---|---|---|',
    ...result.collections.map((c) => `| ${c.name} | ${c.documents} | ${c.kib} |`),
    '',
    'Unidades de leitura por consulta:',
    '',
    '| Índice | Quem | Devolve | Sem índice | Com índice | Escritas para criar | Veredicto |',
    '|---|---|---|---|---|---|---|',
    ...result.indexes.map((i) => `| ${i.colecao}.${i.campo} | ${i.quem} | ${i.hits} de ${i.documents} | ${i.scan} | ${i.indexed} | ${i.writesToBuild} | ${i.verdict} |`),
  ];
  for (const [title, totals] of [['Uma abertura da app', result.openings], ['Abrindo todos os separadores', result.everything]]) {
    lines.push('', `${title}:`, '', '| Quem | Hoje | Só com os índices CRIAR |', '|---|---|---|',
      ...Object.entries(totals).map(([who, t]) => `| ${who} | ${t.before} | ${t.after} |`));
  }
  lines.push('', 'Não conta atualizações em direto, as verificações das regras nem quantas vezes a app é aberta.');
  return lines.join('\n');
}

async function main(argv, env, { print = console.log, ask = askHidden } = {}) {
  const [file] = argv;
  if (!file) throw new Error('uso: node indices/analisar-copia.cjs <ficheiro da cópia>');
  const passphrase = env.NS_BACKUP_PASSPHRASE
    || (file.endsWith('.enc') ? await ask('Frase de cifra (não aparece ao escrever): ') : undefined);
  print(report(analyse(loadBackup(file, { passphrase }), consultas)));
}

module.exports = { analyse, report, documentSize, found, cutoff, main };

if (require.main === module) {
  main(process.argv.slice(2), process.env).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
