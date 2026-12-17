-- Families table: stores family JSON blobs (members and their relationships)
CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
