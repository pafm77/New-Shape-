'use strict';
// Prototype for individual student accounts (option B). Emulator only: no app
// code imports this file. It adds new documents and never rewrites existing ones,
// except the two cases marked "owner action".
const { doc, getDoc, getDocs, collection, query, where, writeBatch, serverTimestamp, Timestamp, setDoc } =
  require('firebase/firestore');
const { randomBytes } = require('node:crypto');

const INVITE_DAYS = 7;
const newId = () => randomBytes(24).toString('base64url');
const at = (db, studio, name, id) => doc(db, 'users', studio, name, id);

// Same normalisation as web/src/data/seedCatalog.ts, so old numbers keep matching.
function normalizePhone(input) {
  let digits = String(input ?? '').replace(/\D/g, '');
  if (digits.startsWith('00351')) digits = digits.slice(5);
  else if (digits.startsWith('351') && digits.length > 9) digits = digits.slice(3);
  return digits.slice(0, 9);
}
const validPhone = (phone) => /^[29]\d{8}$/.test(phone);

// Links. The invite secret goes after "#", which browsers do not send to servers.
const base = (url) => url.replace(/\/$/, '');
const accessLink = (siteUrl, studio) => `${base(siteUrl)}/aluno/entrar?pt=${encodeURIComponent(studio)}`;
const inviteLink = (siteUrl, studio, secret) =>
  `${base(siteUrl)}/aluno/convite?pt=${encodeURIComponent(studio)}#c=${secret}`;

const e164 = async (input) => (await import('../../web/src/services/phone.ts')).toE164(input);

// ---- Owner (personal trainer) ----
async function issueInvite(db, studio, fields, days = INVITE_DAYS) {
  const secret = newId();
  await setDoc(at(db, studio, 'invites', secret), {
    ...fields,
    usedBy: null,
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + days * 86_400_000),
  });
  return secret;
}
// Only the newest activation invite of a student stays usable.
async function cancelInvites(db, studio, clientId) {
  const open = await getDocs(query(collection(db, 'users', studio, 'invites'), where('clientId', '==', clientId)));
  const batch = writeBatch(db);
  open.docs.filter((d) => d.data().usedBy === null).forEach((d) => {
    batch.delete(d.ref);
    batch.delete(at(db, studio, 'invite_checks', d.id));
  });
  await batch.commit();
}

async function issueActivationInvite(db, studio, clientId, days) {
  const client = await getDoc(at(db, studio, 'clients', clientId));
  if (!client.exists()) throw new Error('unknown-client');
  const accessVersion = client.data().accessVersion ?? 0;
  const phone = await e164(client.data().phone);
  if (!phone) throw new Error('client-phone-invalid'); // the trainer fixes the record first
  await cancelInvites(db, studio, clientId);
  const secret = await issueInvite(db, studio, { type: 'claim', clientId, accessVersion }, days);
  // Readable by the trainer and by the rules only.
  await setDoc(at(db, studio, 'invite_checks', secret), { phone });
  return secret;
}
const issueRegistrationInvite = (db, studio, days) => issueInvite(db, studio, { type: 'register' }, days);

// Owner action: the old account loses access at once; a new invite can follow.
async function revokeAccess(db, studio, clientId) {
  await cancelInvites(db, studio, clientId);
  const account = await getDoc(at(db, studio, 'client_accounts', clientId));
  if (!account.exists()) return false;
  const batch = writeBatch(db);
  batch.update(at(db, studio, 'student_access', account.data().uid), { active: false });
  batch.delete(at(db, studio, 'client_accounts', clientId));
  await batch.commit();
  return true;
}

// Owner action, run once before registration opens. Only creates index documents.
async function backfillPhoneIndex(db, studio) {
  const clients = await getDocs(collection(db, 'users', studio, 'clients'));
  const byPhone = new Map();
  const unreadable = [];
  clients.docs.forEach((d) => {
    const phone = normalizePhone(d.data().phone);
    if (!validPhone(phone)) unreadable.push(d.id);
    else byPhone.set(phone, [...(byPhone.get(phone) ?? []), d.id].sort());
  });
  for (const [phone, ids] of byPhone) {
    const ref = at(db, studio, 'phone_index', phone);
    if (!(await getDoc(ref)).exists()) await setDoc(ref, { clientId: ids[0], createdAt: serverTimestamp() });
  }
  await setDoc(at(db, studio, 'studio_flags', 'registration'), { phoneIndexReady: true });
  return {
    indexed: byPhone.size,
    shared: [...byPhone.values()].filter((ids) => ids.length > 1),
    unreadable,
  };
}

// ---- Student ----
function bind(batch, db, studio, uid, secret, clientId, accessVersion, phone) {
  batch.update(at(db, studio, 'invites', secret), { usedBy: uid, usedAt: serverTimestamp() });
  batch.set(at(db, studio, 'student_access', uid), {
    clientId, active: true, accessVersion, inviteId: secret, createdAt: serverTimestamp(),
    ...(phone ? { phone } : {}),
  });
  batch.set(at(db, studio, 'client_accounts', clientId), { uid, inviteId: secret, createdAt: serverTimestamp() });
}

// Links the signed-in account to an existing student record. The student types
// the phone on the record: the link alone is not enough.
async function activateAccount(db, studio, uid, secret, typedPhone) {
  const phone = await e164(typedPhone);
  if (!phone) throw new Error('invalid-phone');
  const invite = await getDoc(at(db, studio, 'invites', secret));
  if (!invite.exists() || invite.data().type !== 'claim') throw new Error('invalid-invite');
  const { clientId, accessVersion = 0 } = invite.data();
  const batch = writeBatch(db);
  bind(batch, db, studio, uid, secret, clientId, accessVersion, phone);
  await batch.commit();
  return clientId;
}

// Creates a new student record together with its account.
async function registerStudent(db, studio, uid, secret, { name, phone, notes = '' }) {
  const clean = normalizePhone(phone);
  if (!validPhone(clean)) throw new Error('invalid-phone');
  const clientId = newId();
  const batch = writeBatch(db);
  batch.set(at(db, studio, 'clients', clientId), {
    userId: studio, name: name.trim(), phone: clean, notes, active: true, newClient: true,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  batch.set(at(db, studio, 'phone_index', clean), { clientId, createdAt: serverTimestamp() });
  bind(batch, db, studio, uid, secret, clientId, 0);
  await batch.commit();
  return clientId;
}

module.exports = {
  normalizePhone, validPhone, accessLink, inviteLink, issueActivationInvite, issueRegistrationInvite,
  revokeAccess, backfillPhoneIndex, activateAccount, registerStudent,
};
