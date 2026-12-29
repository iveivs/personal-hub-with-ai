-- Must be applied to the separate FINANCE_DB, never DB.
CREATE TABLE finance_state (
 user_id TEXT PRIMARY KEY,
 generation TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>=0),
 payload TEXT NOT NULL CHECK(json_valid(payload)),
 purge_operation TEXT
);
