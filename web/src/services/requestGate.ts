// A request belongs to exactly one active synchronization lifecycle.
export function createRequestGate<K>() {
  let active = false;
  const requests = new Map<K, symbol>();
  const pending = new Set<K>();
  return {
    activate() { active = true; },
    invalidate() { active = false; requests.clear(); pending.clear(); },
    has(key: K) { return active && requests.has(key); },
    begin(key: K, force = false): symbol | null {
      if (!active || (!force && requests.has(key))) return null;
      const token = Symbol();
      requests.set(key, token);
      return token;
    },
    isCurrent(key: K, token: symbol) {
      return active && requests.get(key) === token;
    },
    // A burst during a fetch needs at most one trailing refresh.
    queueRefresh(key: K): boolean {
      if (!active) return false;
      if (!requests.has(key)) return true;
      pending.add(key);
      return false;
    },
    finish(key: K, token: symbol): boolean {
      if (!active || requests.get(key) !== token) return false;
      requests.delete(key);
      return pending.delete(key);
    },
  };
}
