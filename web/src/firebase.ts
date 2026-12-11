// Emulator-only development branch. Do not merge this bootstrap into production.
import { initializeApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence, connectAuthEmulator, GoogleAuthProvider } from 'firebase/auth';
import { initializeFirestore, memoryLocalCache, connectFirestoreEmulator } from 'firebase/firestore';
import { LOCAL_FIREBASE_CONFIG, LOCAL_HOST, LOCAL_AUTH_PORT, LOCAL_FIRESTORE_PORT, LOCAL_DATABASE_ID, requireLocalTestOrigin } from './localFirebaseConfig';

requireLocalTestOrigin(window.location.origin);
export const FIRESTORE_DATABASE_ID = LOCAL_DATABASE_ID;
export const firebaseApp = initializeApp(LOCAL_FIREBASE_CONFIG);
export const auth = initializeAuth(firebaseApp, { persistence: inMemoryPersistence });
connectAuthEmulator(auth, `http://${LOCAL_HOST}:${LOCAL_AUTH_PORT}`);
export const db = initializeFirestore(firebaseApp, { localCache: memoryLocalCache() }, FIRESTORE_DATABASE_ID);
connectFirestoreEmulator(db, LOCAL_HOST, LOCAL_FIRESTORE_PORT);

// Preserve existing import contract. External Google sign-in is unavailable in this sandbox.
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
