CREATE TABLE journal_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  raw_text TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE journal_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  note_id INTEGER NOT NULL,
  category TEXT NOT NULL,
  text TEXT NOT NULL,
  comment TEXT NOT NULL DEFAULT '',
  emotion TEXT NOT NULL DEFAULT '',
  recorded_at TEXT NOT NULL,
  linked_type TEXT,
  linked_id INTEGER
);

CREATE TABLE journal_analyses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scope TEXT NOT NULL,
  period_key TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (scope, period_key)
);

CREATE INDEX idx_journal_items_time ON journal_items (recorded_at, id);
CREATE INDEX idx_journal_items_category ON journal_items (category, recorded_at);
CREATE INDEX idx_journal_notes_time ON journal_notes (recorded_at, id);
