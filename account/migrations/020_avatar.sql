-- 020 avatars (plan unit V1): generated and stock avatars, and the daily quota counters.
-- Only the finished 256 px image is stored (`bytes`). The selfie never reaches this database.
-- `owner_user_id` is NULL for guest and stock avatars; the cascade removes a deleted account's avatars
-- even if an eraser was skipped.
CREATE TABLE avatar (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT REFERENCES user(id) ON DELETE CASCADE,
  style TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'ready', 'failed')),
  consent_version TEXT,
  consent_at INTEGER,
  created_at INTEGER NOT NULL,
  mime TEXT,
  bytes BLOB,
  -- SHA-256 hex of the guest delete key; NULL for a signed-in owner's and a stock avatar.
  delete_key_hash TEXT,
  -- The quota slot a pending job holds, so a stuck job can give it back. Cleared once settled.
  quota_day TEXT,
  quota_key TEXT
);

CREATE INDEX avatar_owner ON avatar (owner_user_id) WHERE owner_user_id IS NOT NULL;
CREATE INDEX avatar_status ON avatar (status, created_at);

-- key_hash is a salted hash (user, guest bucket) or a fixed label ('global', 'attempts'): no raw IP or user id.
CREATE TABLE avatar_usage (
  day TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, key_hash)
);
