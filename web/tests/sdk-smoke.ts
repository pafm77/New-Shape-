import { auth, db, firebaseApp } from '../src/firebase';
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, doc, getDocFromServer, getDocsFromServer, query, where, writeBatch, setDoc, serverTimestamp } from 'firebase/firestore';
import type {BookingRecord} from '../src/types/studio';
import {confirmClientBookings,restoreBookings,removeBooking,syncSessionBookedCounts,updateClientPinHash} from '../src/services/firestoreRepository';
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
