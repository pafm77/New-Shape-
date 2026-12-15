import { auth, db, firebaseApp } from '../src/firebase';
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, getDocFromServer, setDoc, serverTimestamp } from 'firebase/firestore';
import { syncSessionBookedCounts, updateClientPinHash } from '../src/services/firestoreRepository';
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
  await signOut(auth);
  document.getElementById('result')!.textContent = 'PASS';
}
main().catch(error => {
  document.getElementById('result')!.textContent = 'FAIL: ' + String(error);
});
