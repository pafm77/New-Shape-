import type {BookingRecord} from '../types/studio';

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
      expected.requestedAtMillis !== current.requestedAtMillis ||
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

export function nextBookedCount(observed: unknown, delta: number): number | undefined {
  // Older schedules without a counter use the existing server reconciliation.
  if (observed === undefined) return undefined;
  if (typeof observed !== 'number' || !Number.isSafeInteger(observed) || observed < 0 ||
      observed > 200 || observed + delta > 200) return stale();
  return Math.max(0,observed+delta);
}
