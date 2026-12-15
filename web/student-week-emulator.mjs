// Dev and preview server only. Use a short-lived member context with the
// sandbox week-writer claim, never the administrative test context.
import {
  acceptsStudentRequest, nextBookedCount, planStudentWeek, studentBookingIds, studentWeekDigest
} from './src/services/bookingChanges.ts';
import { isPtOnlyPersonalSession } from './src/types/studio.ts';

const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
const refused = Object.freeze({saved:false});

export async function savePortalWeek(db,body,stamp,cutoffMinutes) {
  const {studioId,clientId,weekKey,selected,unavailable,digest} = body;
  if (!validId(studioId) || !validId(clientId) || !validId(weekKey) || weekKey.length>30 ||
      !validId(weekKey+'_'+clientId) || typeof unavailable!=='boolean' ||
      !Array.isArray(selected) || selected.length>7 || !selected.every(validId) ||
      new Set(selected).size!==selected.length || (unavailable && selected.length) ||
      typeof digest!=='string' || !/^[0-9a-f]{64}$/.test(digest)) return refused;

  const studio = db.doc('users/'+studioId);
  const bookings = studio.collection('bookings');
  const response = studio.collection('week_responses').doc(weekKey+'_'+clientId);
  // A scoped read also checks the student's grant before any session lookups.
  const snapshot = await bookings.where('clientId','==',clientId).where('weekKey','==',weekKey)
    .get({source:'server'});
  const known = snapshot.docs.map(d=>d.id);
  // Reserve the first potential new document in the read set even when
  // marking the week unavailable. A concurrent insert must invalidate it.
  const ids = await studentBookingIds(studioId,weekKey,clientId,known,Math.max(1,selected.length));
  return db.runTransaction(async tx=>{
    const [profile,settings,week,answer,first,...rows] = await Promise.all([
      tx.get(studio.collection('clients').doc(clientId)),
      tx.get(studio.collection('settings').doc('studio')),
      tx.get(studio.collection('weeks').doc(weekKey)),
      tx.get(response), tx.get(bookings.doc(ids[0])),
      ...known.map(id=>tx.get(bookings.doc(id)))
    ]);
    const client = profile.data();
    const policy = settings.data();
    const published = week.data();
    const reply = answer.data();
    if (client?.active!==true || client.userId!==studioId || policy?.userId!==studioId ||
        (policy.clientsCanEdit ?? true)!==true || published?.published!==true ||
        published.userId!==studioId || published.weekKey!==weekKey ||
        first.exists || rows.some(d=>!d.exists) ||
        (reply && (reply.userId!==studioId || reply.weekKey!==weekKey || reply.clientId!==clientId))) return refused;

    const active = rows.map(d=>({...d.data(),id:d.id})).filter(b=>b.status!=='CANCELLED');
    const slots = new Set([...selected,...active.map(b=>b.sessionId)]);
    if (![...slots].every(validId)) return refused;
    const slotDocs = await Promise.all([...slots].map(id=>tx.get(studio.collection('sessions').doc(id))));
    const visible = new Map();
    for (const doc of slotDocs) {
      const session = doc.data();
      if (!session || session.weekKey!==weekKey || session.userId!==studioId ||
          !Number.isInteger(session.capacity) || session.capacity<1 ||
          (session.note!=null && typeof session.note!=='string')) return refused;
      if (!isPtOnlyPersonalSession(session)) visible.set(doc.id,session);
    }
    const live = active.filter(b=>visible.has(b.sessionId));
    // Marking the week unavailable is idempotent. Clearing that answer
    // requires a view that already showed it, including on transaction retry.
    const wasUnavailable = !unavailable && reply?.status==='UNAVAILABLE';
    if (await studentWeekDigest(live,wasUnavailable)!==digest) return refused;
    const selection = new Set(selected);
    const {removed,added,newStatus} = planStudentWeek(studioId,weekKey,clientId,live,live,selection,unavailable);
    const limit = client.weeklySessionLimit ?? 0;
    if (!Number.isInteger(limit) || limit<0 || (limit>0 && selection.size>limit && added.length)) return refused;
    const days = new Set();
    for (const id of selection) {
      const day = visible.get(id)?.dayOfWeek;
      if (!Number.isInteger(day) || day<1 || day>7 || days.has(day)) return refused;
      days.add(day);
    }
    for (const id of added) {
      const session = visible.get(id);
      if (!session || !acceptsStudentRequest(session.capacity,session.bookedCount)) return refused;
    }
    const now = Date.now();
    const cutoff = cutoffMinutes({cutoffMinutes:policy.cutoffMinutes,cutoffHours:policy.cutoffHours ?? 0});
    if (!Number.isFinite(cutoff) || cutoff<0) return refused;
    for (const id of [...added,...removed.map(r=>r.booking.sessionId)]) {
      const start = visible.get(id)?.startMillis;
      if (!Number.isSafeInteger(start) || now>=start || now>start-cutoff*60000) return refused;
    }
    if (added.length>1) {
      const extra = await Promise.all(ids.slice(1,added.length).map(id=>tx.get(bookings.doc(id))));
      if (extra.some(d=>d.exists)) return refused;
    }

    // Only the server chooses status, timestamps and counter changes.
    const deltas = new Map();
    for (const {booking} of removed) {
      if (booking.status==='CONFIRMED') {
        const id = booking.sessionId;
        deltas.set(id,(deltas.get(id) ?? 0)-1);
      }
    }
    for (const [id,delta] of deltas) {
      const count = visible.get(id).bookedCount;
      const next = nextBookedCount(count,delta);
      if (next!==undefined && next!==count)
        tx.update(studio.collection('sessions').doc(id),{bookedCount:next,updatedAt:stamp()});
    }
    if (unavailable) {
      if (!reply) tx.set(response,{userId:studioId,weekKey,clientId,status:'UNAVAILABLE',
        createdAt:stamp(),updatedAt:stamp()});
      else if (reply.status!=='UNAVAILABLE') tx.update(response,{status:'UNAVAILABLE',updatedAt:stamp()});
    } else if (reply) tx.delete(response);
    for (const {booking,cancel} of removed) {
      const ref = bookings.doc(booking.id);
      if (cancel) tx.update(ref,{status:'CANCELLED',requestedAtMillis:now,updatedAt:stamp()});
      else tx.delete(ref);
    }
    added.forEach((sessionId,i)=>tx.set(bookings.doc(ids[i]),{
      userId:studioId,clientId,weekKey,sessionId,status:newStatus,requestedAtMillis:now,
      createdAt:stamp(),updatedAt:stamp()
    }));
    return {saved:true};
  });
}
