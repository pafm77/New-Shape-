// A request belongs to exactly one active synchronization lifecycle.
export function createRequestGate<K>() {
  let active = false;
  const requests = new Map<K, symbol>();
  return {
    activate() { active = true; },
    invalidate() { active = false; requests.clear(); },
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
    finish(key: K, token: symbol) {
      if (requests.get(key) === token) requests.delete(key);
    },
  };
}
