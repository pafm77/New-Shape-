// Measurement only: the Firestore module of the app, recording what it asks for.
import * as real from 'ns-real-firestore';
// The pre-bundled package cannot be re-exported with `export *`: pass on by name.
export const {
  collection, connectFirestoreEmulator, doc, getFirestore, increment, initializeFirestore, limit, orderBy,
  persistentLocalCache, persistentMultipleTabManager, query, serverTimestamp, where, Timestamp,
} = real;

type Entry = { kind: string; path: string; writes: number; done: boolean };
const log = (kind: string, target?: any, writes = 0): Entry => {
  const w = window as any;
  w.__fs = w.__fs || [];
  const path = target?.path || target?._query?.path?.segments?.join('/') || '';
  const entry = { kind, path: String(path), writes, done: kind === 'write' };
  w.__fs.push(entry);
  return entry;
};
const read = <T>(kind: string, target: unknown, run: () => Promise<T>): Promise<T> => {
  const entry = log(kind, target);
  return run().finally(() => { entry.done = true; });
};

export const getDoc = ((ref: any) => read('server', ref, () => real.getDoc(ref))) as typeof real.getDoc;
// Large test studios only: the emulator drops its channel beyond 10 000 pending
// messages (one per document), so the queries wait for each other.
let previous: Promise<unknown> = Promise.resolve();
const inTurn = <T>(run: () => Promise<T>): Promise<T> => {
  if (!import.meta.env.VITE_E2E_ONE_QUERY_AT_A_TIME) return run();
  const next = previous.then(run, run);
  previous = next.catch(() => {});
  return next;
};
export const getDocs = ((q: any) => read('server', q, () => inTurn(() => real.getDocs(q)))) as typeof real.getDocs;
export const getDocsFromServer = ((q: any) => read('server', q, () => real.getDocsFromServer(q))) as typeof real.getDocsFromServer;
export const getDocsFromCache = ((q: any) => read('cache', q, () => real.getDocsFromCache(q))) as typeof real.getDocsFromCache;
export const onSnapshot = ((ref: any, ...rest: any[]) => {
  const entry = log('listen', ref);
  const at = rest.findIndex((a) => typeof a === 'function');
  if (at >= 0) {
    const next = rest[at];
    rest[at] = (s: unknown) => { entry.done = true; next(s); };
  }
  return (real.onSnapshot as any)(ref, ...rest);
}) as typeof real.onSnapshot;

export const setDoc = ((ref: any, ...a: any[]) => { log('write', ref, 1); return (real.setDoc as any)(ref, ...a); }) as typeof real.setDoc;
export const updateDoc = ((ref: any, ...a: any[]) => { log('write', ref, 1); return (real.updateDoc as any)(ref, ...a); }) as typeof real.updateDoc;
export const deleteDoc = ((ref: any) => { log('write', ref, 1); return real.deleteDoc(ref); }) as typeof real.deleteDoc;
export const addDoc = ((ref: any, data: any) => { log('write', ref, 1); return real.addDoc(ref, data); }) as typeof real.addDoc;
export const runTransaction = ((db: any, work: (tx: any) => Promise<unknown>) => real.runTransaction(db, (tx) => {
  const counted = {
    get: (ref: any) => read('server', ref, () => tx.get(ref)),
    set: (ref: any, ...a: any[]) => { log('write', ref, 1); (tx.set as any)(ref, ...a); return counted; },
    update: (ref: any, ...a: any[]) => { log('write', ref, 1); (tx.update as any)(ref, ...a); return counted; },
    delete: (ref: any) => { log('write', ref, 1); tx.delete(ref); return counted; },
  };
  return work(counted);
})) as typeof real.runTransaction;

export const writeBatch = ((db: any) => {
  const batch = real.writeBatch(db);
  let writes = 0;
  const count = (name: 'set' | 'update' | 'delete') => (...a: any[]) => { writes += 1; (batch as any)[name](...a); return wrapped; };
  const wrapped = {
    set: count('set'),
    update: count('update'),
    delete: count('delete'),
    commit: () => { log('write', { path: 'batch' }, writes); return batch.commit(); },
  };
  return wrapped as unknown as ReturnType<typeof real.writeBatch>;
}) as typeof real.writeBatch;
