/**
 * Places taken in a class. The trainer's app downloads only recent bookings, so
 * those can show that a count may be wrong, never what it should be.
 */
import type { BookingRecord, TrainingSessionRecord } from '../types/studio';

export interface OccupancyCandidate { sessionId: string; observed: number | undefined }

export function confirmedBySession(bookings: Array<Pick<BookingRecord, 'sessionId' | 'status'>>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const b of bookings) {
    if (b.status === 'CONFIRMED') counts.set(b.sessionId, (counts.get(b.sessionId) ?? 0) + 1);
  }
  return counts;
}

/** Classes from `sinceMillis` on whose stored count differs from the bookings at hand. */
export function occupancyCandidates(
  sessions: Array<Pick<TrainingSessionRecord, 'id' | 'startMillis' | 'bookedCount'>>,
  bookings: Array<Pick<BookingRecord, 'sessionId' | 'status'>>,
  sinceMillis: number
): OccupancyCandidate[] {
  const visible = confirmedBySession(bookings);
  return sessions
    .filter((s) => s.startMillis >= sinceMillis && s.bookedCount !== (visible.get(s.id) ?? 0))
    .map((s) => ({ sessionId: s.id, observed: s.bookedCount }));
}
