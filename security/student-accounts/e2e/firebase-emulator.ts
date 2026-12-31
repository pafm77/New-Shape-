// The app's firebase module, replaced for this run: emulators only, no real project.
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider } from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';

export const FIRESTORE_DATABASE_ID = '(default)';
export const firebaseApp = initializeApp({ projectId: 'demo-new-shape', apiKey: 'demo-key', authDomain: 'demo-new-shape.firebaseapp.com' });
export const auth = getAuth(firebaseApp);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
export const googleProvider = new GoogleAuthProvider();
// The same local cache as the app.
export const db = initializeFirestore(firebaseApp, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
connectFirestoreEmulator(db, '127.0.0.1', 8085);
