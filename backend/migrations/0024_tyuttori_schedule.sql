-- Separate read-only cache; no mutation of manual calendar or finance.
CREATE TABLE tyuttori_sync (
 user_id TEXT PRIMARY KEY REFERENCES users(id),
 workspace_id TEXT NOT NULL, teacher_id TEXT NOT NULL,
 last_success INTEGER, snapshot_at INTEGER, snapshot_id TEXT,
 status TEXT NOT NULL DEFAULT 'pending', retry_at INTEGER NOT NULL DEFAULT 0,
 lease TEXT, lease_until INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE tyuttori_lessons (
 user_id TEXT NOT NULL REFERENCES users(id),
 workspace_id TEXT NOT NULL, external_id TEXT NOT NULL, id TEXT NOT NULL,
 starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL,
 payload TEXT NOT NULL CHECK(json_valid(payload)),
 source TEXT NOT NULL CHECK(json_valid(source)),
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,workspace_id,external_id),
 UNIQUE(user_id,id), CHECK(starts_at<ends_at)
);
CREATE INDEX tyuttori_range ON tyuttori_lessons(user_id,starts_at,ends_at);
CREATE TABLE tyuttori_coverage (
 user_id TEXT NOT NULL REFERENCES users(id), from_at INTEGER NOT NULL, to_at INTEGER NOT NULL,
 synced_at INTEGER NOT NULL, PRIMARY KEY(user_id,from_at,to_at), CHECK(from_at<to_at)
);
CREATE VIEW calendar_read_series AS
 SELECT user_id,id,payload,created_at,updated_at,deleted_at,NULL AS source FROM calendar_series
 UNION ALL SELECT user_id,id,payload,created_at,updated_at,NULL,source FROM tyuttori_lessons
 WHERE json_extract(source,'$.status')!='cancelled';
