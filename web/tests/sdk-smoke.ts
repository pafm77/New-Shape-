import { auth, db, firebaseApp } from '../src/firebase';
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, doc, getDocFromServer, getDocsFromServer, query, where, writeBatch, setDoc, serverTimestamp, disableNetwork, enableNetwork } from 'firebase/firestore';
import type {BookingRecord} from '../src/types/studio';
import {promoteWaitlistEntry,moveBooking,swapBookingToSession,addManualBooking,confirmClientBookings,restoreBookings,removeBooking,syncSessionBookedCounts,updateClientPinHash,submitStudentBookings,markStudentUnavailable} from '../src/services/firestoreRepository';
import { hashStudentPin, verifyStudentPin } from '../src/services/pinCrypto';

async function main() {
  if (firebaseApp.options.projectId !== 'demo-new-shape') throw Error('Invalid project');
  if (auth.emulatorConfig?.host !== '127.0.0.1' || auth.emulatorConfig.port !== 9099) throw Error('Invalid auth emulator');
  const { user } = await createUserWithEmailAndPassword(auth, 'sdk-smoke@example.invalid', 'SyntheticOnly-123456!');
  const pin = '0123';
  const hash = await hashStudentPin(pin);
  if (!(await verifyStudentPin(pin, hash)) || await verifyStudentPin('1234', hash)) throw Error('PIN round trip failed');
  const ref = doc(db, 'users', user.uid, 'clients', 'synthetic-client');
  await setDoc(ref, { userId: user.uid, name: 'Aluno Fictício', phone: '000000001', notes: '', active: true, newClient: false, loginPinHash: hash, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  const result = await getDocFromServer(ref);
  if (!result.exists() || result.data().name !== 'Aluno Fictício' || result.data().phone !== '000000001' || result.data().loginPinHash !== hash) throw Error('Read/write round trip failed');
  const replacement = await hashStudentPin('0042');
  await updateClientPinHash(user.uid, ref.id, replacement, hash);
  let staleRejected = false;
  try { await updateClientPinHash(user.uid, ref.id, '', hash); }
  catch { staleRejected = true; }
  const current = (await getDocFromServer(ref)).data();
  if (!staleRejected || current?.loginPinHash !== replacement || current?.phone !== result.data().phone) {
    throw Error('Concurrent PIN change not preserved');
  }
  const sessionId = 'local-session';
  const session = doc(db,'users',user.uid,'sessions',sessionId);
  const timestamps = {createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
  await setDoc(session, {userId:user.uid,weekKey:'2026-W50',dayOfWeek:1,dateLabel:'Segunda',
    timeLabel:'12:00',durationMinutes:60,capacity:6,note:'',startMillis:Date.now(),bookedCount:2,...timestamps});
  for (const status of ['CONFIRMED','PENDING']) {
    await setDoc(doc(db,'users',user.uid,'bookings','local-'+status), {
      userId:user.uid,weekKey:'2026-W50',sessionId,clientId:ref.id,status,requestedAtMillis:1,...timestamps,
    });
  }
  async function checkOccupancy(observed: number, active: boolean, expected: number) {
    await syncSessionBookedCounts(user.uid, [{sessionId,observed}], () => active);
    if ((await getDocFromServer(session)).get('bookedCount') !== expected) throw Error('Occupancy check failed');
  }
  await checkOccupancy(2,false,2);
  await checkOccupancy(3,true,2);
  await checkOccupancy(2,true,1);
  await checkOccupancy(1,true,1);
  const pending: BookingRecord = {id:'local-PENDING',userId:user.uid,weekKey:'2026-W50',
    sessionId,clientId:ref.id,status:'PENDING',requestedAtMillis:1,attendanceStatus:''};
  const first: BookingRecord = {...pending,id:'local-CONFIRMED',status:'CONFIRMED'};
  const confirmed: BookingRecord = {...pending,status:'CONFIRMED'};
  async function checkBooking(count:number,status:string | undefined) {
    const live = await getDocFromServer(doc(db,'users',user.uid,'bookings',pending.id));
    if (live.data()?.status !== status || (await getDocFromServer(session)).get('bookedCount') !== count)
      throw Error('Inconsistent booking transaction');
  }
  // Two real concurrent operations, including a duplicate within the request.
  await Promise.all([confirmClientBookings(user.uid,[pending,pending]),confirmClientBookings(user.uid,[pending])]);
  await checkBooking(2,'CONFIRMED');
  await Promise.all([restoreBookings(user.uid,[pending]),restoreBookings(user.uid,[pending])]);
  await checkBooking(1,'PENDING');
  let rejected = false;
  try { await confirmClientBookings(user.uid,[pending,{...first,sessionId:'old-session'}]); }
  catch { rejected = true; }
  if (!rejected) throw Error('Stale booking accepted');
  await checkBooking(1,'PENDING');
  await confirmClientBookings(user.uid,[pending]);
  await Promise.all([removeBooking(user.uid,first.id,{booking:first}),
    removeBooking(user.uid,pending.id,{booking:confirmed})]);
  await removeBooking(user.uid,first.id,{booking:first});
  await checkBooking(0,undefined);
  const history = collection(db,'users',user.uid,'bookings');
  // Race two trainers against the same waitlist entry, then transfer one booking.
  const owner = user.uid;
  const entry = {id:'local-wait',userId:owner,sessionId,weekKey:pending.weekKey,clientId:ref.id,createdAtMillis:1};
  const wait = doc(db,'users',owner,'waitlist_entries',entry.id);
  const {id: waitId,...waitFields} = entry;
  await setDoc(wait,{...waitFields,...timestamps});
  const stale = await Promise.allSettled([promoteWaitlistEntry(owner,{...entry,createdAtMillis:2})]);
  if (stale[0].status!=='rejected' || !(await getDocFromServer(wait)).exists()) throw Error('Stale waitlist promotion');
  async function oneWinner(requests:Promise<void>[]) {
    const results = await Promise.allSettled(requests);
    if (results.filter(r=>r.status==='fulfilled').length!==1) throw Error('Expected one successful booking');
  }
  await oneWinner([promoteWaitlistEntry(owner,entry),promoteWaitlistEntry(owner,entry)]);
  if ((await getDocFromServer(wait)).exists()) throw Error('Waitlist entry still present');
  const getOnlyBooking = async (target:string) => {
    const docs = (await getDocsFromServer(history)).docs;
    if (docs.length!==1 || docs[0].get('sessionId')!==target || docs[0].get('status')!=='CONFIRMED')
      throw Error('Expected one confirmation');
    return {...docs[0].data(),id:docs[0].id} as BookingRecord;
  };
  const promoted = await getOnlyBooking(sessionId);
  await checkBooking(1,undefined);
  const baseSlot = (await getDocFromServer(session)).data()!;
  const target = doc(db,'users',owner,'sessions','local-transfer');
  const next = doc(db,'users',owner,'sessions','local-next');
  const nextWeek = '2026-W51';
  await setDoc(target,{...baseSlot,bookedCount:0,...timestamps});
  await setDoc(next,{...baseSlot,weekKey:nextWeek,bookedCount:0,...timestamps});
  await oneWinner([moveBooking(owner,promoted,target.id),moveBooking(owner,promoted,target.id)]);
  const moved = await getOnlyBooking(target.id);
  if (moved.id!==promoted.id || (await getDocFromServer(target)).get('bookedCount')!==1)
    throw Error('Unexpected same-week transfer');
  await checkBooking(0,undefined);
  const swap = () => swapBookingToSession(owner,moved,{id:next.id,weekKey:nextWeek});
  await oneWinner([swap(),swap()]);
  const swapped = await getOnlyBooking(next.id);
  if (swapped.weekKey!==nextWeek || (await getDocFromServer(target)).get('bookedCount')!==0 ||
      (await getDocFromServer(next)).get('bookedCount')!==1) throw Error('Unexpected new-week transfer');
  await removeBooking(owner,swapped.id,{booking:swapped});
  const manual = () => addManualBooking(owner,sessionId,entry.weekKey,entry.clientId);
  await oneWinner([manual(),manual()]);
  const added = await getOnlyBooking(sessionId);
  await checkBooking(1,undefined);
  await removeBooking(owner,added.id,{booking:added});
  await checkBooking(0,undefined);
  // A stale or disconnected student screen must not silently overwrite a newer booking.
  // This uses the real repository with synthetic owner auth and isolated SDK traffic.
  const reconnectWeek = '2026-W52';
  const reconnectSlot = doc(db,'users',owner,'sessions','local-reconnect');
  await setDoc(reconnectSlot,{...baseSlot,weekKey:reconnectWeek,bookedCount:0,...timestamps});
  const reconnectBookings = query(history,where('clientId','==',ref.id),where('weekKey','==',reconnectWeek));
  const reconnectAnswer = doc(db,'users',owner,'week_responses',reconnectWeek+'_'+ref.id);
  const choose = (previous:BookingRecord[], selected:Set<string>) =>
    submitStudentBookings(owner,reconnectWeek,ref.id,selected,previous);
  async function expectRejected(operation:()=>Promise<void>, message:string) {
    let rejected = false;
    try { await operation(); } catch { rejected = true; }
    if (!rejected) throw Error(message);
  }
  // Warm the empty query; a cached result must not substitute for the server.
  if (!(await getDocsFromServer(reconnectBookings)).empty) throw Error('Unexpected reconnect fixture');
  await disableNetwork(db);
  try {
    await expectRejected(()=>choose([],new Set([reconnectSlot.id])),'Offline submission accepted');
  } finally { await enableNetwork(db); }
  if (!(await getDocsFromServer(reconnectBookings)).empty ||
      (await getDocFromServer(reconnectAnswer)).exists() ||
      (await getDocFromServer(reconnectSlot)).get('bookedCount')!==0)
    throw Error('Offline submission changed server state');
  const fullSlot = doc(db,'users',owner,'sessions','local-full');
  await setDoc(fullSlot,{...baseSlot,weekKey:reconnectWeek,bookedCount:baseSlot.capacity,...timestamps});
  await expectRejected(()=>choose([],new Set([fullSlot.id])),'Full session accepted');
  if (!(await getDocsFromServer(reconnectBookings)).empty ||
      (await getDocFromServer(fullSlot)).get('bookedCount')!==baseSlot.capacity)
    throw Error('Rejected request changed the week');
  await markStudentUnavailable(owner,reconnectWeek,ref.id,[]);
  await expectRejected(()=>choose([],new Set([reconnectSlot.id])),'Stale selection cleared unavailability');
  if (!(await getDocsFromServer(reconnectBookings)).empty ||
      (await getDocFromServer(reconnectAnswer)).get('status')!=='UNAVAILABLE')
    throw Error('Stale selection modified reply');
  await submitStudentBookings(owner,reconnectWeek,ref.id,new Set([reconnectSlot.id]),[],undefined,undefined,true);
  const requested = (await getDocsFromServer(reconnectBookings)).docs;
  if (requested.length!==1 || requested[0].get('status')!=='PENDING') throw Error('Retry did not create one request');
  const old = {...requested[0].data(),id:requested[0].id} as BookingRecord;
  await confirmClientBookings(owner,[old]);
  await expectRejected(()=>choose([old],new Set()),'Stale student cancellation accepted');
  const fresh = {...old,status:'CONFIRMED'} as BookingRecord;
  if ((await getDocFromServer(requested[0].ref)).get('status')!=='CONFIRMED' ||
      (await getDocFromServer(reconnectSlot)).get('bookedCount')!==1)
    throw Error('Stale cancellation modified confirmation');
  await choose([fresh],new Set());
  const finalWeek = (await getDocsFromServer(reconnectBookings)).docs;
  if (finalWeek.length!==1 || finalWeek[0].id!==old.id || finalWeek[0].get('status')!=='CANCELLED' ||
      (await getDocFromServer(reconnectSlot)).get('bookedCount')!==0 ||
      (await getDocFromServer(reconnectAnswer)).exists()) throw Error('Inconsistent fresh cancellation');
  // Keep the original synthetic query benchmark independent of this new scenario.
  await removeBooking(owner,old.id);
  for (const makeup of [true,false]) {
    const cancelled:BookingRecord = {...pending,id:'old-cancelled',status:'CANCELLED',makeup};
    const cancelledRef = doc(history,cancelled.id);
    const {id:cancelId,...fields} = cancelled;
    await setDoc(cancelledRef,{...fields,...timestamps});
    await confirmClientBookings(owner,[cancelled]);
    if ((await getDocFromServer(cancelledRef)).exists()) throw Error('Cancellation still present');
    await restoreBookings(owner,[cancelled]);
    const recovered = await getDocFromServer(cancelledRef);
    if (recovered.get('makeup')!==makeup || recovered.get('status')!=='CANCELLED')
      throw Error('Lost optional booking field');
    await confirmClientBookings(owner,[cancelled]);
  }
  const batch = writeBatch(db);
  for (let week=39;week<=50;week++) {
    for (let n=0;n<2;n++) {
      batch.set(doc(history,'history-'+week+'-'+n),{
        userId:user.uid,weekKey:'2026-W'+week,sessionId,clientId:ref.id,status:'PENDING',requestedAtMillis:n,...timestamps
      });
    }
  }
  await batch.commit();
  const byStudent = query(history,where('clientId','==',ref.id));
  const all = await getDocsFromServer(byStudent);
  const weekly = await getDocsFromServer(query(byStudent,where('weekKey','==','2026-W50')));
  const filtered = all.docs.filter(d=>d.get('weekKey')==='2026-W50').map(d=>d.id).sort();
  if (all.size!==24 || weekly.size!==2 || filtered.join()!==weekly.docs.map(d=>d.id).sort().join())
    throw Error('Unexpected weekly query comparison');
  await signOut(auth);
  document.getElementById('result')!.textContent = 'PASS';
}
main().catch(error => {
  document.getElementById('result')!.textContent = 'FAIL: ' + String(error);
});
