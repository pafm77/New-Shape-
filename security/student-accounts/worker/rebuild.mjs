// Rebuilds the login database (D1) from a backup, when the database, its secret
// or the Cloudflare account is lost. It only reads the backup file: no account and
// no Firestore document is touched. The result holds e-mail addresses: keep it
// out of the repository and delete it after loading.
//
//   node --experimental-strip-types security/student-accounts/worker/rebuild.mjs \
//     --file <copy.enc> --studios <trainer uid> --out <folder outside the code>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { toE164 } from '../../../web/src/services/phone.ts';
import { hmacHex } from './phone-key.mjs';

const require = createRequire(import.meta.url);
const { loadBackup, insideRepository, askHidden } = require('../../../scripts/backup/firestore-backup.cjs');
const CODE = fileURLToPath(new URL('../../../', import.meta.url)); // a ZIP download has no .git

const text = (field) => field?.stringValue ?? '';
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;
const validId = (id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id);

export async function rebuild(backup, { studios, pepper, now = Date.now() }) {
  if (!backup.accounts) throw new Error('the backup has no accounts');
  const documents = new Map(backup.documents.map((d) => [d.path, d.fields]));
  const accounts = new Map(backup.accounts.map((a) => [a.localId, a]));
  const statements = [];
  const skipped = [];
  for (const studio of studios) {
    if (!validId(studio)) throw new Error('invalid studio id');
    const prefix = `users/${studio}/client_accounts/`;
    for (const [name, binding] of documents) {
      if (!name.startsWith(prefix)) continue;
      const clientId = name.slice(prefix.length);
      const uid = text(binding.uid);
      const access = documents.get(`users/${studio}/student_access/${uid}`);
      const client = documents.get(`users/${studio}/clients/${clientId}`);
      const account = accounts.get(uid);
      // The same conditions under which the Worker accepts a login registration.
      const phone = toE164(text(client?.phone));
      const reason = !validId(clientId) || !validId(uid) ? 'invalid-id'
        : access?.active?.booleanValue !== true || text(access.clientId) !== clientId ? 'no-access'
        : !client || client.active?.booleanValue === false ? 'record-inactive'
        : !account?.email ? 'no-account'
        : account.disabled ? 'account-disabled'
        : !phone ? 'phone-invalid' : null;
      if (reason) { skipped.push({ clientId, reason }); continue; }
      statements.push(`INSERT OR REPLACE INTO logins (studio, uid, client_id, phone, email, pending_email, updated_at) VALUES (${[
        studio, uid, clientId, await hmacHex(pepper, phone), account.email.toLowerCase(),
      ].map(quote).join(', ')}, NULL, ${Math.trunc(now)});`);
    }
  }
  return { sql: `${statements.sort().join('\n')}\n`, rows: statements.length, skipped };
}

export async function main(argv, env, ask = askHidden) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 2) flags[argv[i].slice(2)] = argv[i + 1];
  const { file, studios, out } = flags;
  if (!file || !studios || !out) throw new Error('usage: --file COPY --studios UID[,UID] --out DIR');
  const relative = path.relative(CODE, fs.realpathSync(out));
  if (insideRepository(out) || (!relative.startsWith('..') && !path.isAbsolute(relative))) {
    throw new Error('refusing to save personal data inside-repository');
  }
  const passphrase = file.endsWith('.enc') ? env.NS_BACKUP_PASSPHRASE || await ask('Frase de cifra da cópia: ') : undefined;
  const pepper = env.PHONE_PEPPER || await ask('PHONE_PEPPER (o segredo que o Worker vai usar): ');
  if (pepper.length < 16) throw new Error('PHONE_PEPPER needs at least 16 characters');
  const { sql, rows, skipped } = await rebuild(loadBackup(file, { passphrase }), { studios: studios.split(','), pepper });
  const target = path.join(out, `rebuild-logins-${new Date().toISOString().replace(/[:.]/g, '-')}.sql`);
  fs.writeFileSync(target, sql, { flag: 'wx', mode: 0o600 });
  console.log(`Logins reconstruídos: ${rows}. Deixados de fora: ${skipped.length}.`);
  for (const { clientId, reason } of skipped) console.log(`  ficha ${clientId}: ${reason}`);
  console.log(target);
  return target;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2), process.env).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
