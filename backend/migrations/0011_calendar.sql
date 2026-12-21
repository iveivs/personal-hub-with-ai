-- Calendar events are independent of GTD tasks. Each series and its
-- occurrence overrides are one versioned aggregate; no hard deletes.
CREATE TABLE calendar_series (
 user_id TEXT NOT NULL REFERENCES users(id),
 id TEXT NOT NULL,
 payload TEXT NOT NULL CHECK(length(payload) <= 200000 AND json_valid(payload)),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 deleted_at INTEGER,
 PRIMARY KEY(user_id,id)
);
