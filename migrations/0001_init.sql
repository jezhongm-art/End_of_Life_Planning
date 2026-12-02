PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS notebooks (
  id TEXT PRIMARY KEY,
  recovery_code TEXT NOT NULL UNIQUE,
  pin_hash TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  pin_failed_attempts INTEGER NOT NULL DEFAULT 0,
  pin_locked_until INTEGER,
  state_json TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  share_enabled INTEGER NOT NULL DEFAULT 0,
  share_code TEXT UNIQUE,
  share_passcode_hash TEXT,
  share_passcode_salt TEXT,
  share_failed_attempts INTEGER NOT NULL DEFAULT 0,
  share_locked_until INTEGER,
  shared_scopes_json TEXT NOT NULL DEFAULT '{"items":false,"analysis":false,"wishes":true,"memos":true,"talkLogs":false}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notebook_sessions (
  token_hash TEXT PRIMARY KEY,
  notebook_id TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'family')),
  member_name TEXT NOT NULL DEFAULT '',
  share_code_version TEXT,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  last_used_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_notebook_id ON notebook_sessions(notebook_id);

CREATE TABLE IF NOT EXISTS memo_photos (
  notebook_id TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
  memo_id TEXT NOT NULL,
  data_url TEXT NOT NULL,
  byte_length INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (notebook_id, memo_id)
);

CREATE TABLE IF NOT EXISTS consult_cards (
  id TEXT PRIMARY KEY,
  notebook_id TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
  topic_tag TEXT NOT NULL DEFAULT '相談',
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  author_role TEXT NOT NULL CHECK (author_role IN ('owner', 'family')),
  author_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_consult_cards_notebook_updated
  ON consult_cards(notebook_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS consult_replies (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES consult_cards(id) ON DELETE CASCADE,
  notebook_id TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
  author_role TEXT NOT NULL CHECK (author_role IN ('owner', 'family')),
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_consult_replies_card_created
  ON consult_replies(card_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_consult_replies_notebook
  ON consult_replies(notebook_id);
