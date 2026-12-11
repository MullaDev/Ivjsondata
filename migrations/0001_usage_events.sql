CREATE TABLE usage_events (
  batch_id TEXT PRIMARY KEY,
  tweak_id TEXT NOT NULL,
  tweak_name TEXT NOT NULL,
  online_ms INTEGER NOT NULL CHECK (online_ms >= 0),
  download_bytes INTEGER NOT NULL CHECK (download_bytes >= 0),
  upload_bytes INTEGER NOT NULL CHECK (upload_bytes >= 0),
  sessions INTEGER NOT NULL CHECK (sessions >= 0),
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX usage_events_tweak_id_idx ON usage_events (tweak_id);
