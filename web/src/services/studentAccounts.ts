/**
 * Invites and bindings for individual student accounts. The Firestore functions
 * are passed in, so the app and the emulator tests run the same code.
 * It only adds documents and never rewrites existing ones, except where noted.
 */
import type * as FirestoreModule from 'firebase/firestore';
import { toE164 } from './phone.ts';

type Db = FirestoreModule.Firestore;
type Batch = FirestoreModule.WriteBatch;

const INVITE_DAYS = 7;

/** How the trainer checked who is asking before giving access again. */
export const VERIFICATIONS = ['presencial', 'videochamada'] as const;
export type Verification = (typeof VERIFICATIONS)[number];

export interface TransitionStatus {
  sharedAccessOpen: boolean;
  active: number;
  activated: number;
  pending: string[]; // names of active students without an account
}

const newId = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** How a phone is stored on a student record: 9 digits for Portugal, as today. */
export function storedPhone(input: unknown): string | null {
  const e164 = toE164(String(input ?? ''));
  if (!e164) return null;
  return e164.startsWith('+351') ? e164.slice(4) : e164;
}

const base = (url: string) => url.replace(/\/$/, '');
export const accessLink = (siteUrl: string, studio: string) =>
  `${base(siteUrl)}/aluno/entrar?pt=${encodeURIComponent(studio)}`;
/** The invite secret goes after "#", which browsers do not send to servers. */
export const inviteLink = (siteUrl: string, studio: string, secret: string) =>
  `${base(siteUrl)}/aluno/convite?pt=${encodeURIComponent(studio)}#c=${secret}`;
export const registrationLink = (siteUrl: string, studio: string, secret: string) =>
  `${base(siteUrl)}/aluno/convite?pt=${encodeURIComponent(studio)}#r=${secret}`;

export function createStudentAccounts(fs: typeof FirestoreModule) {
  const { doc, getDoc, getDocs, collection, query, where, writeBatch, serverTimestamp, Timestamp, setDoc } = fs;
  const at = (db: Db, studio: string, name: string, id: string) => doc(db, 'users', studio, name, id);

  // ---- Trainer ----
  async function issueInvite(db: Db, studio: string, fields: Record<string, unknown>, days = INVITE_DAYS) {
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
  async function cancelInvites(db: Db, studio: string, clientId: string) {
    const open = await getDocs(query(collection(db, 'users', studio, 'invites'), where('clientId', '==', clientId)));
    const batch = writeBatch(db);
    open.docs.filter((d) => d.data().usedBy === null).forEach((d) => {
      batch.delete(d.ref);
      batch.delete(at(db, studio, 'invite_checks', d.id));
    });
    await batch.commit();
  }

  async function issueActivationInvite(db: Db, studio: string, clientId: string, days?: number, extra: Record<string, unknown> = {}) {
    const client = await getDoc(at(db, studio, 'clients', clientId));
    if (!client.exists()) throw new Error('unknown-client');
    const accessVersion = client.data().accessVersion ?? 0;
    const phone = toE164(String(client.data().phone ?? ''));
    if (!phone) throw new Error('client-phone-invalid'); // the trainer fixes the record first
    await cancelInvites(db, studio, clientId);
    const secret = await issueInvite(db, studio, { type: 'claim', clientId, accessVersion, ...extra }, days);
    // Readable by the trainer and by the rules only.
    await setDoc(at(db, studio, 'invite_checks', secret), { phone });
    return secret;
  }

  const issueRegistrationInvite = (db: Db, studio: string, days?: number) =>
    issueInvite(db, studio, { type: 'register' }, days);

  /** The old account loses access at once; a new invite can follow. */
  async function revokeAccess(db: Db, studio: string, clientId: string) {
    await cancelInvites(db, studio, clientId);
    const account = await getDoc(at(db, studio, 'client_accounts', clientId));
    if (!account.exists()) return false;
    const batch = writeBatch(db);
    batch.update(at(db, studio, 'student_access', account.data().uid), { active: false });
    batch.delete(at(db, studio, 'client_accounts', clientId));
    await batch.commit();
    return true;
  }

  /**
   * Assisted recovery, for a student with no usable email. The trainer never sees
   * or sets a password: the old account loses access and a new invite follows.
   */
  async function resetAccess(db: Db, studio: string, clientId: string, verifiedBy?: Verification) {
    if (!verifiedBy || !VERIFICATIONS.includes(verifiedBy)) throw new Error('identity-not-verified');
    await revokeAccess(db, studio, clientId);
    return issueActivationInvite(db, studio, clientId, undefined, { recovery: verifiedBy });
  }

  /** Who already has an account, and whether the old shared link still works. */
  async function transitionStatus(db: Db, studio: string): Promise<TransitionStatus> {
    const clients = await getDocs(collection(db, 'users', studio, 'clients'));
    const accounts = new Set((await getDocs(collection(db, 'users', studio, 'client_accounts'))).docs.map((d) => d.id));
    const flag = await getDoc(at(db, studio, 'studio_flags', 'auth'));
    const active = clients.docs.filter((d) => d.data().active !== false);
    const pending = active.filter((d) => !accounts.has(d.id)).map((d) => String(d.data().name ?? d.id)).sort();
    return {
      sharedAccessOpen: flag.data()?.legacyAccess !== false,
      active: active.length,
      activated: active.length - pending.length,
      pending,
    };
  }

  /** From here on, only individual accounts. The rules do not let the app undo it. */
  const closeSharedAccess = (db: Db, studio: string) =>
    setDoc(at(db, studio, 'studio_flags', 'auth'), { legacyAccess: false, closedAt: serverTimestamp() });

  /**
   * A deleted student leaves nothing of the individual login behind, and a phone
   * shared with a relative stays indexed. With rules that do not know these
   * collections there is nothing to remove.
   */
  async function eraseAccess(db: Db, studio: string, clientId: string) {
    const mine = (name: string) => getDocs(query(collection(db, 'users', studio, name), where('clientId', '==', clientId)));
    try {
      const [access, invites, phones] = await Promise.all([mine('student_access'), mine('invites'), mine('phone_index')]);
      const account = await getDoc(at(db, studio, 'client_accounts', clientId));
      const batch = writeBatch(db);
      access.docs.forEach((d) => batch.delete(d.ref));
      invites.docs.forEach((d) => {
        batch.delete(d.ref);
        batch.delete(at(db, studio, 'invite_checks', d.id)); // holds the phone
      });
      if (account.exists()) batch.delete(account.ref);
      if (!phones.empty) {
        const others = (await getDocs(collection(db, 'users', studio, 'clients'))).docs.filter((d) => d.id !== clientId);
        phones.docs.forEach((entry) => {
          const next = others.find((d) => storedPhone(d.data().phone) === entry.id);
          if (next) batch.set(entry.ref, { clientId: next.id, createdAt: serverTimestamp() });
          else batch.delete(entry.ref);
        });
      }
      await batch.commit();
    } catch (error) {
      if ((error as { code?: string }).code !== 'permission-denied') throw error;
    }
  }

  /** Run once before registration opens. Only creates index documents. */
  async function backfillPhoneIndex(db: Db, studio: string) {
    const clients = await getDocs(collection(db, 'users', studio, 'clients'));
    const byPhone = new Map<string, string[]>();
    const unreadable: string[] = [];
    clients.docs.forEach((d) => {
      const phone = storedPhone(d.data().phone);
      if (!phone) unreadable.push(d.id);
      else byPhone.set(phone, [...(byPhone.get(phone) ?? []), d.id].sort());
    });
    for (const [phone, ids] of byPhone) {
      const ref = at(db, studio, 'phone_index', phone);
      if (!(await getDoc(ref)).exists()) await setDoc(ref, { clientId: ids[0], createdAt: serverTimestamp() });
    }
    await setDoc(at(db, studio, 'studio_flags', 'registration'), { phoneIndexReady: true });
    return { indexed: byPhone.size, shared: [...byPhone.values()].filter((ids) => ids.length > 1), unreadable };
  }

  // ---- Student ----
  function bind(batch: Batch, db: Db, studio: string, uid: string, secret: string, clientId: string, accessVersion: number, phone?: string) {
    batch.update(at(db, studio, 'invites', secret), { usedBy: uid, usedAt: serverTimestamp() });
    batch.set(at(db, studio, 'student_access', uid), {
      clientId, active: true, accessVersion, inviteId: secret, createdAt: serverTimestamp(),
      ...(phone ? { phone } : {}),
    });
    batch.set(at(db, studio, 'client_accounts', clientId), { uid, inviteId: secret, createdAt: serverTimestamp() });
  }

  /** Links the account to an existing record. The link alone is not enough: the phone on the record is needed. */
  async function activateAccount(db: Db, studio: string, uid: string, secret: string, typedPhone: string) {
    const phone = toE164(typedPhone);
    if (!phone) throw new Error('invalid-phone');
    const invite = await getDoc(at(db, studio, 'invites', secret));
    if (!invite.exists() || invite.data().type !== 'claim') throw new Error('invalid-invite');
    const { clientId, accessVersion = 0 } = invite.data();
    const batch = writeBatch(db);
    bind(batch, db, studio, uid, secret, clientId, accessVersion, phone);
    await batch.commit();
    return clientId as string;
  }

  /** Creates a new student record together with its account. */
  async function registerStudent(db: Db, studio: string, uid: string, secret: string,
    { name, phone, notes = '' }: { name: string; phone: string; notes?: string }) {
    const clean = storedPhone(phone);
    if (!clean) throw new Error('invalid-phone');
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

  return {
    issueActivationInvite, issueRegistrationInvite, revokeAccess, backfillPhoneIndex, activateAccount, registerStudent,
    resetAccess, transitionStatus, closeSharedAccess, eraseAccess,
  };
}
