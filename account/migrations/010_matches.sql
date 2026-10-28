-- 010 matches (plan unit F2): one record per finished room and one row per seat.
-- `room_key` is the rooms server's room id: the idempotency key, so a retried POST never duplicates.
-- `user_id` is NULL for a guest seat and for an account that was deleted: deleting an account
-- anonymises its seats (the eraser also replaces the nickname); the SET NULL is the safety net.
-- A record states what was agreed and what happened. It is never a rule and tracks no fulfilment.
CREATE TABLE match_record (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_key TEXT NOT NULL UNIQUE,
  venue TEXT NOT NULL,
  table_label TEXT,
  pack_id TEXT NOT NULL,
  reward_mode TEXT NOT NULL CHECK (reward_mode IN ('friendly', 'friendly-bet')),
  reward_text TEXT,
  agreed_at INTEGER,
  reason TEXT NOT NULL CHECK (reason IN ('completed', 'ended', 'expired')),
  started_at INTEGER NOT NULL,
  finished_at INTEGER NOT NULL,
  recorded_at INTEGER NOT NULL
);

CREATE TABLE match_player (
  match_id INTEGER NOT NULL REFERENCES match_record(id) ON DELETE CASCADE,
  seat INTEGER NOT NULL,
  nickname TEXT NOT NULL,
  user_id TEXT REFERENCES user(id) ON DELETE SET NULL,
  score INTEGER NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('win', 'loss', 'tie', 'none')),
  PRIMARY KEY (match_id, seat)
);

CREATE INDEX match_player_user ON match_player (user_id, match_id) WHERE user_id IS NOT NULL;
CREATE INDEX match_record_finished ON match_record (finished_at DESC, id DESC);
