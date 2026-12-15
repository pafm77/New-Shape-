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
  if (action==='request') {
    try {
      await repo.submitStudentBookings(studio,week,client,new Set([id]),[],days,sessions);
      return 'saved';
    } catch (error) {
      if (error.code==='permission-denied' || error.message==='A marcação foi alterada. Atualiza a agenda antes de continuar.') return 'conflict';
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
