import {doc, getDocFromServer} from 'firebase/firestore';
import {db} from '../src/firebase';
export async function tryReadProfile(studio,clientId) {
  try { await getDocFromServer(doc(db,'users',studio,'clients',clientId)); return 'read'; }
  catch (error) { return error.code; }
}

export async function pauseFixtureFirestore() {
  const {disableNetwork} = await import('firebase/firestore');
  await disableNetwork(db);
}
