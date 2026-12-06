import { useEffect, useState } from 'react';

const STORAGE_PREFIX = 'newshape_sent_confirm_v1_';
const CHANGE_EVENT = 'newshape-sent-confirmations-changed';
const MAX_ENTRIES = 400;

type SentMap = Record<string, string>;

function storageKey(uid: string): string {
  return `${STORAGE_PREFIX}${uid || 'default'}`;
}

export function buildSessionsFingerprint(sessionIds: string[]): string {
  return Array.from(new Set(sessionIds.filter(Boolean))).sort().join(',');
}

function entryKey(weekKey: string, clientId: string): string {
  return `${weekKey}|${clientId}`;
}

function readSentMap(uid: string): SentMap {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(storageKey(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as SentMap) : {};
  } catch {
    return {};
  }
}

function writeSentMap(uid: string, map: SentMap): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keys = Object.keys(map);
    let trimmed = map;
    if (keys.length > MAX_ENTRIES) {
      const keep = keys.slice(keys.length - MAX_ENTRIES);
      trimmed = {};
      keep.forEach((k) => {
        trimmed[k] = map[k];
      });
    }
    window.localStorage.setItem(storageKey(uid), JSON.stringify(trimmed));
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: uid }));
  } catch {
    // Ignore quota/storage errors
  }
}

export function isConfirmationSent(
  uid: string,
  weekKey: string,
  clientId: string,
  sessionIds: string[]
): boolean {
  if (!weekKey || !clientId || sessionIds.length === 0) return false;
  const fp = buildSessionsFingerprint(sessionIds);
  if (!fp) return false;
  const map = readSentMap(uid);
  return map[entryKey(weekKey, clientId)] === fp;
}

export function markConfirmationSent(
  uid: string,
  weekKey: string,
  clientId: string,
  sessionIds: string[]
): void {
  if (!weekKey || !clientId || sessionIds.length === 0) return;
  const fp = buildSessionsFingerprint(sessionIds);
  if (!fp) return;
  const map = readSentMap(uid);
  const k = entryKey(weekKey, clientId);
  if (map[k] === fp) return;
  writeSentMap(uid, { ...map, [k]: fp });
}

export function clearConfirmationSent(uid: string, weekKey: string, clientId: string): void {
  if (!weekKey || !clientId) return;
  const map = readSentMap(uid);
  const k = entryKey(weekKey, clientId);
  if (!(k in map)) return;
  const next = { ...map };
  delete next[k];
  writeSentMap(uid, next);
}

export function useSentConfirmationsVersion(uid: string): number {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onLocalChange = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (!detail || detail === uid) {
        setVersion((v) => v + 1);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === storageKey(uid)) {
        setVersion((v) => v + 1);
      }
    };
    window.addEventListener(CHANGE_EVENT, onLocalChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onLocalChange);
      window.removeEventListener('storage', onStorage);
    };
  }, [uid]);

  return version;
}
