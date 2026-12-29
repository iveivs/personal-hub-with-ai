-- Separate FINANCE_DB only. No aggregate row size ceiling.
CREATE TABLE finance_state (
 user_id TEXT PRIMARY KEY,
 generation TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>=0),
 purge_operation TEXT,
 fence INTEGER NOT NULL DEFAULT 0,
 write_marker TEXT
);
CREATE TABLE finance_items (
 user_id TEXT NOT NULL REFERENCES finance_state(user_id),
 kind TEXT NOT NULL CHECK(kind IN ('accounts','categories','entries','obligations','estimates','settings','receipts')),
 id TEXT NOT NULL,
 payload TEXT NOT NULL CHECK(json_valid(payload)),
 PRIMARY KEY(user_id,kind,id)
) WITHOUT ROWID;
CREATE TABLE finance_confirmations (
 user_id TEXT NOT NULL, operation_key TEXT NOT NULL,
 generation TEXT NOT NULL, revision INTEGER NOT NULL,
 subject TEXT NOT NULL, digest TEXT NOT NULL, token_hash TEXT NOT NULL, expires INTEGER NOT NULL,
 PRIMARY KEY(user_id,operation_key)
);
