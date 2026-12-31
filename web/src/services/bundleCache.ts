// The trainer's heavy collections (plans, exercises, loads, comments, assessments)
// cost the whole collection every time they are read. When the app is opened again
// shortly after, the copy already on the device is shown instead.
// Reloading the page, or a save that asks for fresh data, always goes to the server.

/** How long the copy on the device may be shown. 0 turns this off. */
export const REUSE_MILLIS = 10 * 60_000;

export type BundleStamp = { at: number; counts: number[] };

type Snapshot = { size: number; metadata: { fromCache: boolean } };
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function canReuse(
  stamp: BundleStamp | null,
  { now, reloaded = false, fresh = false }: { now: number; reloaded?: boolean; fresh?: boolean }
): boolean {
  if (!stamp || reloaded || fresh) return false;
  return now >= stamp.at && now - stamp.at < REUSE_MILLIS;
}

/** When the latest notification of this kind was created; 0 when there is none. */
export function newestEvent(list: Array<{ type: string; timestampMillis: number }>, type: string): number {
  return list.reduce((latest, n) => (n.type === type && n.timestampMillis > latest ? n.timestampMillis : latest), 0);
}

function readStamp(storage: Store | undefined, key: string): BundleStamp | null {
  try {
    const value = JSON.parse(storage?.getItem(key) ?? 'null');
    return value && typeof value.at === 'number' && Array.isArray(value.counts) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Runs a module's queries. `fetchedAt` is when the data left the server if it was
 * taken from the device, and null when it was read now.
 */
export async function loadSnapshots<Q, S extends Snapshot>(options: {
  key: string;
  sources: Array<Q | null>;
  storage: Store | undefined;
  fromCache: (source: Q) => Promise<S>;
  fromServer: (source: Q) => Promise<S>;
  now: number;
  reloaded?: boolean;
  fresh?: boolean;
}): Promise<{ snapshots: Array<S | null>; fetchedAt: number | null }> {
  const { key, sources, storage, fromCache, fromServer, now } = options;
  const run = (read: (source: Q) => Promise<S>) =>
    Promise.all(sources.map((source) => (source === null ? Promise.resolve(null) : read(source))));

  const stamp = readStamp(storage, key);
  if (stamp && canReuse(stamp, options)) {
    try {
      const snapshots = await run(fromCache);
      // Fewer documents than were fetched: the device lost part of the copy.
      if (snapshots.every((s, i) => (s?.size ?? 0) >= (stamp.counts[i] ?? Infinity))) {
        return { snapshots, fetchedAt: stamp.at };
      }
    } catch {
      // No copy to read: ask the server.
    }
  }

  const snapshots = await run(fromServer);
  // Without network the answer comes from the device: that is not a new copy.
  if (snapshots.every((s) => !s?.metadata.fromCache)) {
    try {
      storage?.setItem(key, JSON.stringify({ at: now, counts: snapshots.map((s) => s?.size ?? 0) }));
    } catch {
      // Storage full or blocked: read from the server next time.
    }
  }
  return { snapshots, fetchedAt: null };
}
