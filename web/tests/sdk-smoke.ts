import { auth, db, firebaseApp } from '../src/firebase';
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, getDocFromServer, setDoc, serverTimestamp } from 'firebase/firestore';
import { updateClientPinHash } from '../src/services/firestoreRepository';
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
  await signOut(auth);
  document.getElementById('result')!.textContent = 'PASS';
}
main().catch(error => {
  document.getElementById('result')!.textContent = 'FAIL: ' + String(error);
});
