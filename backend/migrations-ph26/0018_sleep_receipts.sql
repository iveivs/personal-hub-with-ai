-- Additive technical PH26 receipts; no changes to grants or sleep data.
CREATE TABLE ph26_sleep_reads (
 request_id TEXT PRIMARY KEY NOT NULL, grant_id TEXT NOT NULL REFERENCES ai_grants(id),
 user_id TEXT NOT NULL REFERENCES users(id), at INTEGER NOT NULL, action TEXT NOT NULL CHECK(action IN ('read','stats'))
);
CREATE INDEX ph26_sleep_reads_quota ON ph26_sleep_reads(user_id,at);
CREATE TABLE ph26_sleep_changes (
 grant_id TEXT NOT NULL REFERENCES ai_grants(id), user_id TEXT NOT NULL REFERENCES users(id),
 operation_key TEXT NOT NULL, digest TEXT NOT NULL, request_id TEXT NOT NULL UNIQUE,
 at INTEGER NOT NULL, action TEXT NOT NULL, item_id TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>=0),
 PRIMARY KEY(grant_id,operation_key)
);
CREATE INDEX ph26_sleep_changes_quota ON ph26_sleep_changes(user_id,at);
CREATE TABLE ph26_sleep_confirmations (
 grant_id TEXT NOT NULL REFERENCES ai_grants(id), user_id TEXT NOT NULL REFERENCES users(id),
 grant_version INTEGER NOT NULL, operation_key TEXT NOT NULL, digest TEXT NOT NULL, token_hash TEXT NOT NULL, expires_at INTEGER NOT NULL,
 PRIMARY KEY(grant_id,operation_key)
);
