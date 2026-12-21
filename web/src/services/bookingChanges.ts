import type {BookingRecord, WaitlistEntryRecord} from '../types/studio';

export type TrainerSource =
  | {kind:'manual'}
  | {kind:'waitlist'; entry:WaitlistEntryRecord}
  | {kind:'move'|'swap'; booking:BookingRecord};

// Only suppress repeat submissions from this login while the original is
// pending. Never cache Firestore data or reuse a previous write's result.
export function createTrainerPlacementGuard() {
  const pending = new WeakMap<object, Set<string>>();
  return async (owner:{uid:string}, sessionId:string, weekKey:string, clientId:string,
    source:TrainerSource, commit:()=>Promise<void>):Promise<void> => {
    const b = 'booking' in source ? source.booking : null;
    const w = 'entry' in source ? source.entry : null;
    const key = JSON.stringify([owner.uid,sessionId,weekKey,clientId,source.kind,
      b && [b.id,b.userId,b.sessionId,b.weekKey,b.clientId,b.status,b.attendanceStatus ?? '',
        b.requestedAtMillis,b.makeup ?? null],
      w && [w.id,w.userId,w.sessionId,w.weekKey,w.clientId,w.createdAtMillis]]);
    const active = pending.get(owner) ?? new Set<string>();
    if (active.has(key)) throw Error('Marcação já em curso. Aguarda um momento.');
    pending.set(owner,active);
    active.add(key);
    try { await commit(); }
    finally { active.delete(key); }
  };
}

export type BookingAction = 'confirm' | 'restore' | 'remove';
type Change = {
  operation: 'skip' | 'delete' | 'confirm' | 'restore' | 'recreate';
  delta: -1 | 0 | 1;
};

function stale(): never {
  throw Error('A marcação foi alterada. Atualiza a agenda antes de continuar.');
}

// Retry decisions use the record read in the transaction, never the displayed count.
export function planBookingChange(
  uid: string, action: BookingAction, expected: BookingRecord | null, current: BookingRecord | null
): Change {
  const skip: Change = {operation:'skip',delta:0};
  if (expected && expected.userId !== uid) return stale();
  if (!current) {
    if (action === 'remove') return skip;
    if (expected?.status !== 'CANCELLED') return stale();
    return action === 'restore' ? {operation:'recreate',delta:0} : skip;
  }
  if (current.userId !== uid || !current.sessionId || !current.clientId ||
      !['PENDING','ALTERED','CONFIRMED','CANCELLED'].includes(current.status)) return stale();
  if (expected && (expected.id !== current.id || expected.clientId !== current.clientId ||
      expected.weekKey !== current.weekKey || expected.sessionId !== current.sessionId ||
      expected.requestedAtMillis !== current.requestedAtMillis || expected.makeup !== current.makeup ||
      (expected.attendanceStatus ?? '') !== (current.attendanceStatus ?? ''))) return stale();

  if (action === 'remove') {
    if (expected && expected.status !== current.status) return stale();
    return {operation:'delete',delta:current.status === 'CONFIRMED' ? -1 : 0};
  }
  if (!expected) return stale();
  if (action === 'restore') {
    if (current.status === expected.status) return skip;
    if (current.status !== 'CONFIRMED' || !['PENDING','ALTERED'].includes(expected.status)) return stale();
    return {operation:'restore',delta:-1};
  }
  if (current.status === 'CONFIRMED' && expected.status !== 'CANCELLED') return skip;
  if (current.status !== expected.status) return stale();
  return current.status === 'CANCELLED' ? {operation:'delete',delta:0} : {operation:'confirm',delta:1};
}

// Only applies to newly requested slots. Older schedules can omit the
// counter and still use the existing server reconciliation.
export function acceptsStudentRequest(capacity:unknown, count:unknown):boolean {
  return typeof capacity==='number' && Number.isSafeInteger(capacity) && capacity>1 &&
    (count===undefined || (typeof count==='number' && Number.isSafeInteger(count) &&
      count>=0 && count<capacity));
}

export function nextBookedCount(observed: unknown, delta: number): number | undefined {
  // Older schedules without a counter use the existing server reconciliation.
  if (observed === undefined) return undefined;
  if (typeof observed !== 'number' || !Number.isSafeInteger(observed) || observed < 0 ||
      observed > 200 || observed + delta > 200) return stale();
  return Math.max(0,observed+delta);
}

export function planStudentWeek(
  uid:string, weekKey:string, clientId:string, live:BookingRecord[], previous:BookingRecord[],
  selected:ReadonlySet<string>, unavailable:boolean
) {
  const prior = new Map(previous.map(b=>[b.id,b]));
  if (prior.size !== live.length || prior.size !== previous.length) return stale();
  for (const booking of live) {
    const expected = prior.get(booking.id);
    if (!expected || booking.clientId !== clientId || booking.weekKey !== weekKey ||
        booking.status === 'CANCELLED') return stale();
    planBookingChange(uid,'remove',expected,booking);
  }
  const active = [...live].sort((a,b)=>
    Number(b.status==='CONFIRMED')-Number(a.status==='CONFIRMED') ||
    a.requestedAtMillis-b.requestedAtMillis || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const changed = active.some(b=>b.status==='CONFIRMED' || b.status==='ALTERED');
  const seen = new Set<string>();
  const removed: {booking:BookingRecord;cancel:boolean}[] = [];
  for (const booking of active) {
    const first = !seen.has(booking.sessionId);
    seen.add(booking.sessionId);
    if (!first || !selected.has(booking.sessionId)) {
      removed.push({booking,cancel:first && !unavailable && !selected.size && changed});
    }
  }
  return {removed,added:[...selected].filter(id=>!seen.has(id)),newStatus:changed?'ALTERED':'PENDING'};
}

async function digestHex(text:string):Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)));
  return Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('');
}

// Compare only fields that affect a booking decision. No student record is
// sent back to the server as an instruction to create, edit or remove it.
export async function studentWeekDigest(bookings:BookingRecord[], wasUnavailable=false):Promise<string> {
  const ordered = [...bookings].sort((a,b)=>a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return digestHex(JSON.stringify([wasUnavailable,ordered.map(b=>[
    b.id,b.userId,b.weekKey,b.clientId,b.sessionId,b.status,b.attendanceStatus ?? '',
    b.makeup ?? null,b.requestedAtMillis
  ])]));
}

// Two concurrent submissions against the same set of existing IDs contend
// for the same first new document. Existing identifiers are never rewritten.
export async function studentBookingIds(
  uid:string,weekKey:string,clientId:string,ids:string[],count:number
):Promise<string[]> {
  const base = [uid,weekKey,clientId,...[...ids].sort()].join('\0');
  return Promise.all(Array.from({length:count},async (_,i)=>{
    return 'ns2_'+await digestHex(base+'\0'+i);
  }));
}

// A concurrent removal can make the emulator reject an update before it
// reports a transaction conflict. Preserve a denial unless absence is proven.
export async function rethrowConfirmationError(
  error:unknown, uid:string, bookings:BookingRecord[], currentUser:()=>string|undefined,
  missingOnServer:(id:string)=>Promise<boolean>
):Promise<never> {
  const code = (error as {code?:string})?.code;
  const booking = bookings[0];
  if ((code==='permission-denied' || code==='not-found') && bookings.length===1 &&
      booking.userId===uid && booking.status!=='CANCELLED' && currentUser()===uid) {
    const missing = await missingOnServer(booking.id).catch(()=>false);
    if (missing && currentUser()===uid) return stale();
  }
  throw error;
}
