/**
 * Student sign-in with phone and password. The worker tells which Firebase
 * account a phone belongs to; Firebase checks the password and holds the session.
 */
import type * as AuthModule from 'firebase/auth';
import type * as FirestoreModule from 'firebase/firestore';
import { toE164 } from './phone.ts';
import { ACCOUNT_UID_KEY, NO_EMAIL_DOMAIN } from './studentSessionMarker.ts';
import { createStudentAccounts } from './studentAccounts.ts';

export const PLACEHOLDER_DOMAIN = NO_EMAIL_DOMAIN;
export const MIN_PASSWORD = 8;

export type StudentAuthCode =
  | 'invalid' | 'too-many' | 'unavailable' | 'ambiguous' | 'no-access' | 'invite'
  | 'email-in-use' | 'register' | 'weak-password' | 'phone' | 'email';

export class StudentAuthError extends Error {
  code: StudentAuthCode;
  constructor(code: StudentAuthCode) {
    super(code);
    this.code = code;
  }
}

export interface StudentSession { clientId: string }

interface Dependencies {
  workerUrl: string;
  studio: string;
  auth: AuthModule.Auth;
  db: FirestoreModule.Firestore;
  authFns: typeof AuthModule;
  fsFns: typeof FirestoreModule;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
}

const firebaseCode = (error: unknown) => String((error as { code?: unknown })?.code ?? '');
const fail = (code: StudentAuthCode): never => { throw new StudentAuthError(code); };

function translate(error: unknown): StudentAuthError {
  if (error instanceof StudentAuthError) return error;
  const code = firebaseCode(error);
  if (code === 'auth/too-many-requests') return new StudentAuthError('too-many');
  if (/invalid-credential|wrong-password|user-not-found/.test(code)) return new StudentAuthError('invalid');
  if (code === 'auth/email-already-in-use') return new StudentAuthError('email-in-use');
  if (code === 'auth/weak-password') return new StudentAuthError('weak-password');
  if (code === 'auth/invalid-email') return new StudentAuthError('email');
  return new StudentAuthError('unavailable');
}

export function createStudentAuthClient(deps: Dependencies) {
  const { workerUrl, studio, auth, db, authFns, fsFns, storage } = deps;
  const accounts = createStudentAccounts(fsFns);
  const PENDING_LINK = `newshape_account_link_${studio}`;
  const SESSION = `newshape_account_session_${studio}`;
  const at = (name: string, id: string) => fsFns.doc(db, 'users', studio, name, id);
  // Never the trainer: their own session must stay usable on this device.
  const markAccount = () => {
    const uid = auth.currentUser?.uid;
    if (uid && uid !== studio) storage.setItem(ACCOUNT_UID_KEY, uid);
  };

  async function call(path: string, body: Record<string, unknown>, token?: string): Promise<Record<string, unknown>> {
    let response: Response;
    try {
      response = await deps.fetch(`${workerUrl.replace(/\/$/, '')}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ studio, ...body }),
      });
    } catch {
      return fail('unavailable');
    }
    if (response.status === 401) return fail('invalid');
    if (response.status === 409) return fail('ambiguous');
    if (response.status === 429) return fail('too-many');
    if (!response.ok) return fail('unavailable');
    return response.status === 204 ? {} : response.json();
  }

  // Records phone -> account. If the service is down, the next start retries.
  async function link() {
    storage.setItem(PENDING_LINK, '1');
    try {
      await call('/v1/link', {}, await auth.currentUser!.getIdToken());
      storage.removeItem(PENDING_LINK);
    } catch {
      // The session already works; only sign-in on another device waits.
    }
  }

  // null: not an individual account, or no longer allowed (then signs out).
  async function session(): Promise<StudentSession | null> {
    const user = auth.currentUser;
    if (!user) return null;
    try {
      const grant = await fsFns.getDoc(at('student_access', user.uid));
      if (!grant.exists()) return null;
      const { clientId, active } = grant.data() as { clientId: string; active: boolean };
      if (!active) throw Object.assign(new Error('revoked'), { code: 'permission-denied' });
      await fsFns.getDoc(at('clients', clientId)); // refused when deactivated
      storage.setItem(SESSION, JSON.stringify({ uid: user.uid, clientId }));
      return { clientId };
    } catch (error) {
      if (firebaseCode(error) === 'permission-denied') {
        await signOut();
        return null;
      }
      // Offline: keep the session this device already had.
      const saved = JSON.parse(storage.getItem(SESSION) ?? 'null') as { uid: string; clientId: string } | null;
      if (saved?.uid === user.uid) return { clientId: saved.clientId };
      throw translate(error);
    }
  }

  async function signOut() {
    storage.removeItem(SESSION);
    storage.removeItem(PENDING_LINK);
    await authFns.signOut(auth);
  }

  async function resume() {
    const current = await session();
    if (current && storage.getItem(PENDING_LINK)) await link();
    return current;
  }

  async function login(phone: string, password: string): Promise<StudentSession> {
    if (!toE164(phone) || !password) return fail('invalid');
    const { email } = await call('/v1/login', { phone, password });
    try {
      await authFns.signInWithEmailAndPassword(auth, String(email), password);
    } catch (error) {
      throw translate(error);
    }
    markAccount();
    const current = await session();
    if (!current) {
      await signOut();
      return fail('no-access');
    }
    await link();
    return current;
  }

  // Creates the Firebase account (or finds the one an interrupted attempt left),
  // runs `bind`, and removes the account again if binding is refused.
  async function withAccount(secret: string, password: string, email: string | undefined,
    refused: () => Promise<StudentAuthCode>, bind: (uid: string) => Promise<string>): Promise<StudentSession> {
    if (password.length < MIN_PASSWORD) return fail('weak-password');
    const address = email?.trim().toLowerCase() || `${crypto.randomUUID()}${PLACEHOLDER_DOMAIN}`;
    if (auth.currentUser) await signOut();
    let created: AuthModule.User | null = null;
    try {
      created = (await authFns.createUserWithEmailAndPassword(auth, address, password)).user;
    } catch (error) {
      if (firebaseCode(error) !== 'auth/email-already-in-use') throw translate(error);
      try {
        await authFns.signInWithEmailAndPassword(auth, address, password);
      } catch {
        return fail('email-in-use');
      }
    }
    markAccount();
    const uid = auth.currentUser!.uid;
    let clientId: string;
    try {
      // Already bound by this invite: an earlier attempt succeeded.
      const grant = created ? null : await fsFns.getDoc(at('student_access', uid));
      clientId = grant?.exists() && grant.data().inviteId === secret ? String(grant.data().clientId) : await bind(uid);
    } catch (error) {
      const offline = firebaseCode(error) === 'unavailable';
      const reason = offline ? 'unavailable' : await refused();
      if (created) await authFns.deleteUser(created).catch(() => {});
      await signOut();
      return fail(reason);
    }
    storage.setItem(SESSION, JSON.stringify({ uid, clientId }));
    await link();
    return { clientId };
  }

  const activate = ({ secret, phone, password, email }: { secret: string; phone: string; password: string; email?: string }) => {
    if (!toE164(phone)) return Promise.reject(new StudentAuthError('phone'));
    return withAccount(secret, password, email, async () => 'invite',
      (uid) => accounts.activateAccount(db, studio, uid, secret, phone));
  };

  const register = ({ secret, name, phone, password, email, notes }: { secret: string; name: string; phone: string; password: string; email?: string; notes?: string }) => {
    if (!toE164(phone)) return Promise.reject(new StudentAuthError('phone'));
    // One message for any refusal with a live invite: never "this phone exists".
    const refused = async (): Promise<StudentAuthCode> => {
      const invite = await fsFns.getDoc(at('invites', secret)).catch(() => null);
      const open = invite?.exists() && invite.data().usedBy === null && invite.data().expiresAt.toMillis() > Date.now();
      return open ? 'register' : 'invite';
    };
    return withAccount(secret, password, email, refused,
      (uid) => accounts.registerStudent(db, studio, uid, secret, { name, phone, notes }));
  };

  async function recover(phone: string) {
    if (!toE164(phone)) return fail('phone');
    await call('/v1/recover', { phone });
  }

  async function reauthenticate(password: string) {
    const user = auth.currentUser;
    if (!user?.email) return fail('invalid');
    try {
      await authFns.reauthenticateWithCredential(user, authFns.EmailAuthProvider.credential(user.email, password));
    } catch (error) {
      throw translate(error);
    }
    return user;
  }

  const recoveryEmail = () => {
    const email = auth.currentUser?.email;
    return email && !email.endsWith(PLACEHOLDER_DOMAIN) ? email : null;
  };

  /** The address only replaces the old one when the student opens the link sent to it. */
  async function changeRecoveryEmail(email: string, password: string) {
    const next = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) return fail('email');
    const user = await reauthenticate(password);
    await call('/v1/email-change', { email: next }, await user.getIdToken(true));
    try {
      await authFns.verifyBeforeUpdateEmail(user, next);
    } catch (error) {
      throw translate(error);
    }
  }

  /** Firebase ends the sessions on the other devices when the password changes. */
  async function changePassword(current: string, next: string) {
    if (next.length < MIN_PASSWORD) return fail('weak-password');
    const user = await reauthenticate(current);
    try {
      await authFns.updatePassword(user, next);
    } catch (error) {
      throw translate(error);
    }
  }

  /** Trainer only: after changing a phone, deactivating or revoking a student. */
  async function syncClient(clientId: string) {
    await call('/v1/sync-client', { clientId }, await auth.currentUser!.getIdToken());
  }

  return { login, activate, register, recover, resume, signOut, recoveryEmail, changeRecoveryEmail, changePassword, syncClient };
}

export type StudentAuthClient = ReturnType<typeof createStudentAuthClient>;
