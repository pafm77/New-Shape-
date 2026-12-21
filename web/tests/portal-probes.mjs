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
  if (action==='manual') {
    try {
      await repo.addManualBooking(studio,id,week,client);
      return 'saved';
    } catch (error) {
      if (error.message==='Sessão inválida.') return 'auth-changed';
      if (error.message==='A agenda foi alterada. Atualiza antes de continuar.' ||
          error.message==='O aluno já tem uma marcação neste horário.') return 'conflict';
      return 'unexpected';
    }
  }
  if (action==='removeManual') {
    const rows = await read();
    if (rows.length!==1 || rows[0].sessionId!==id || rows[0].status!=='CONFIRMED') throw Error('Expected one booking');
    await repo.removeBooking(studio,rows[0].id,{booking:rows[0]});
    return;
  }
  if (['request','rebook','confirm','cancelPrior'].includes(action)) {
    try {
      if (action==='confirm') await repo.confirmClientBookings(studio,prior);
      else if (action==='cancelPrior') await repo.submitStudentBookings(studio,week,client,new Set(),prior,days,sessions);
      else await repo.submitStudentBookings(studio,week,client,new Set([id]),[],days,sessions,action==='rebook');
      return 'saved';
    } catch (error) {
      if (error.message==='A marcação foi alterada. Atualiza a agenda antes de continuar.') return 'conflict';
      if (['permission-denied','aborted','failed-precondition','not-found','unavailable'].includes(error.code))
        return error.code;
      if (error.message==='Volta a iniciar sessão.') return 'service-denied';
      if (error.message==='Sessão inválida.') return 'auth-changed';
      if (error.message==='Marcação já em curso. Aguarda um momento.') return 'busy';
      if (error.name==='TimeoutError') return 'timeout';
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

export async function testNotice(studio,id,action) {
  const repo = await import('../src/services/firestoreRepository.ts');
  if (action==='create' || action==='wrong-author') {
    if ((auth.currentUser?.uid===studio)!==(action==='create')) return {error:'identity'};
    try {
      return {id:await repo.createStudioAnnouncement(studio,{
        title:'Ensaio',message:'Aviso de teste',durationDays:1
      })};
    } catch (error) {
      if (error.message==='Sessão inválida.') return {error:'author'};
      return {error:error.code};
    }
  }
  if (action==='active') {
    const snapshot = await getDocFromServer(doc(db,'users',studio,'studio_announcements',id));
    if (!snapshot.exists() || snapshot.get('userId')!==studio) throw Error('Notice missing');
    return snapshot.get('active');
  }
  const clientId = 'pin-client';
  if (action==='mark') return repo.markAnnouncementRead(studio,{announcementId:id,clientId,clientName:'Teste Local'});
  if (action==='close') return repo.closeStudioAnnouncement(studio,id);
  const {collection,getDocsFromServer,query,where} = await import('firebase/firestore');
  const results = await getDocsFromServer(query(collection(db,'users',studio,'announcement_reads'),
    where('announcementId','==',id),where('clientId','==',clientId)));
  return results.docs.map(d=>[d.get('readAtMillis'),d.get('updatedAt').toMillis()]);
}
