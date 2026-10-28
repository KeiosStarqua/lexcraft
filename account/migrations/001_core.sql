-- 001 core (plan unit A1): the profile of a signed-in customer.
-- Better Auth owns user/session/account/verification; this table hangs off `user`.
-- Cascade makes account deletion remove the profile even if an eraser was skipped.
CREATE TABLE profile (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  nickname TEXT NOT NULL,
  avatar_id TEXT,
  age_affirmed_at INTEGER,
  updated_at INTEGER NOT NULL
);
