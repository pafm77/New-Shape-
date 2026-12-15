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

let prior;
export async function enterSyntheticTrainer(email,password) {
  const {signInWithEmailAndPassword} = await import('firebase/auth');
  if (auth.emulatorConfig?.host!=='127.0.0.1' || auth.emulatorConfig?.port!==9099)
    throw Error('Expected the local test emulator');
  return (await signInWithEmailAndPassword(auth,email,password)).user.uid;
}

export async function testBooking(studio,action) {
  const {collection,getDocsFromServer,query,where} = await import('firebase/firestore');
  const repo = await import('../src/services/firestoreRepository.ts');
  const client = 'pin-client';
  const week = '2026-W51';
  const id = 'bookable';
  const sessions = new Map([[id,{id,weekKey:week,capacity:6,dayOfWeek:2,note:''}]]);
  const days = new Map([[id,2]]);
  const read = async () => {
    const snapshot = await getDocsFromServer(query(collection(db,'users',studio,'bookings'),
      where('clientId','==',client),where('weekKey','==',week)));
    return snapshot.docs.map(d=>({...d.data(),id:d.id}));
  };
  if (action==='remember') {
    prior = await read();
    return prior.map(b=>b.status);
  }
  if (action==='count') return (await getDocFromServer(doc(db,'users',studio,'sessions',id))).get('bookedCount');
  if (['request','confirm','cancelPrior'].includes(action)) {
    try {
      if (action==='confirm') await repo.confirmClientBookings(studio,prior);
      else if (action==='cancelPrior') await repo.submitStudentBookings(studio,week,client,new Set(),prior,days,sessions);
      else await repo.submitStudentBookings(studio,week,client,new Set([id]),[],days,sessions);
      return 'saved';
    } catch (error) {
      if (error.message==='A marcação foi alterada. Atualiza a agenda antes de continuar.') return 'conflict';
      return 'unexpected';
    }
  }
  const live = await read();
  if (action==='cancel') await repo.submitStudentBookings(studio,week,client,new Set(),live,days,sessions);
  if (action==='unavailable') await repo.markStudentUnavailable(studio,week,client,live,sessions);
  const results = await read();
  const response = await getDocFromServer(doc(db,'users',studio,'week_responses',week+'_'+client));
  return {statuses:results.map(b=>b.status),unavailable:response.data()?.status==='UNAVAILABLE'};
}
