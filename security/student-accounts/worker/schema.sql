-- Cloudflare D1. Rebuildable from the Firestore bindings plus the Auth accounts.
CREATE TABLE IF NOT EXISTS logins (
  studio TEXT NOT NULL,
  uid TEXT NOT NULL,
  client_id TEXT NOT NULL,
  phone TEXT NOT NULL, -- HMAC of the E.164 number, never the number
  email TEXT NOT NULL,
  pending_email TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (studio, uid)
);
CREATE INDEX IF NOT EXISTS logins_phone ON logins (studio, phone);
CREATE INDEX IF NOT EXISTS logins_client ON logins (studio, client_id);
-- Keys are SHA-256 hashes, so no phone or address is stored here in clear.
CREATE TABLE IF NOT EXISTS attempts (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);
