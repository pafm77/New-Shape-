/** Wires the student account code to the app's Firebase instances. */
import {
  createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, reauthenticateWithCredential,
  signInWithEmailAndPassword, signOut, updatePassword, verifyBeforeUpdateEmail,
} from 'firebase/auth';
import {
  collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, where, writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { STUDENT_AUTH_URL } from './studentAccountMode';
import { accessLink, createStudentAccounts, inviteLink, registrationLink, type Verification } from './studentAccounts';
import { createStudentAuthClient, type StudentAuthClient } from './studentAuthClient';

// Named imports only, so the rest of the Firebase SDK can still be left out of the bundle.
const authFns = {
  createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, reauthenticateWithCredential,
  signInWithEmailAndPassword, signOut, updatePassword, verifyBeforeUpdateEmail,
} as unknown as typeof import('firebase/auth');
const fsFns = {
  collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, where, writeBatch,
} as unknown as typeof import('firebase/firestore');

const clients = new Map<string, StudentAuthClient>();

export function studentAuthClient(studio: string): StudentAuthClient {
  let client = clients.get(studio);
  if (!client) {
    client = createStudentAuthClient({
      workerUrl: STUDENT_AUTH_URL, studio, auth, db, authFns, fsFns,
      storage: window.localStorage, fetch: (url, init) => window.fetch(url, init),
    });
    clients.set(studio, client);
  }
  return client;
}

/** Trainer actions, or null while individual accounts are off. */
export function trainerAccounts(studio: string) {
  if (!STUDENT_AUTH_URL) return null;
  const accounts = createStudentAccounts(fsFns);
  const sync = (clientId: string) => studentAuthClient(studio).syncClient(clientId);
  return {
    accessLink: (siteUrl: string) => accessLink(siteUrl, studio),
    async registrationLink(siteUrl: string) {
      await accounts.backfillPhoneIndex(db, studio);
      return registrationLink(siteUrl, studio, await accounts.issueRegistrationInvite(db, studio));
    },
    async activationLink(siteUrl: string, clientId: string) {
      return inviteLink(siteUrl, studio, await accounts.issueActivationInvite(db, studio, clientId));
    },
    async resetLink(siteUrl: string, clientId: string, verifiedBy: Verification) {
      const secret = await accounts.resetAccess(db, studio, clientId, verifiedBy);
      await sync(clientId); // the old phone entry goes now
      return inviteLink(siteUrl, studio, secret);
    },
    status: () => accounts.transitionStatus(db, studio),
    closeSharedAccess: () => accounts.closeSharedAccess(db, studio),
    async revoke(clientId: string) {
      await accounts.revokeAccess(db, studio, clientId);
      await sync(clientId);
    },
    sync,
  };
}

/**
 * Before a student record is deleted. Also with the feature off: a rollback
 * leaves these documents behind, and it must not block a deletion.
 */
export async function eraseStudentAccess(studio: string, clientId: string) {
  try {
    await createStudentAccounts(fsFns).eraseAccess(db, studio, clientId);
  } catch (error) {
    if (STUDENT_AUTH_URL) throw error;
  }
  // The Worker keeps an e-mail per login. If this fails the entry gives no access.
  if (STUDENT_AUTH_URL) await studentAuthClient(studio).syncClient(clientId).catch(() => {});
}

/** Old shared link: has the trainer closed that way in? False when off or unreadable. */
export async function sharedAccessClosed(studio: string): Promise<boolean> {
  if (!STUDENT_AUTH_URL) return false;
  try {
    const flag = await getDoc(doc(db, 'users', studio, 'studio_flags', 'auth'));
    return flag.exists() && flag.data().legacyAccess === false;
  } catch {
    return false;
  }
}
