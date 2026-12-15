import {doc, getDocFromServer} from 'firebase/firestore';
import {auth,db} from '../src/firebase';
export async function tryReadProfile(studio,clientId) {
  try { await getDocFromServer(doc(db,'users',studio,'clients',clientId)); return 'read'; }
  catch (error) { return error.code; }
}

export async function pauseFixtureFirestore() {
  const {disableNetwork} = await import('firebase/firestore');
  await disableNetwork(db);
}

export async function confirmedLinkTime(studio,clientId) {
  const ref = doc(db,'users',studio,'portal_members',auth.currentUser.uid);
  const link = (await getDocFromServer(ref)).data();
  return link?.clientId===clientId ? link.updatedAt.toMillis() : null;
}
