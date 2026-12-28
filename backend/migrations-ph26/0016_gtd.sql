-- Additive, no grant or user data changes. Technical audit/receipts only.
CREATE TABLE ph26_gtd_reads (
 request_id TEXT PRIMARY KEY NOT NULL,
 grant_id TEXT NOT NULL REFERENCES ai_grants(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 at INTEGER NOT NULL,
 entity TEXT NOT NULL CHECK(entity IN ('tasks','projects','contexts','tags'))
);
CREATE INDEX ph26_gtd_reads_quota ON ph26_gtd_reads(user_id,at);
CREATE TABLE ph26_gtd_changes (
 grant_id TEXT NOT NULL REFERENCES ai_grants(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 operation_key TEXT NOT NULL,
 digest TEXT NOT NULL,
 request_id TEXT NOT NULL UNIQUE,
 at INTEGER NOT NULL,
 action TEXT NOT NULL,
 entity TEXT NOT NULL CHECK(entity IN ('tasks','projects','contexts','tags')),
 item_id TEXT NOT NULL,
 version INTEGER CHECK(version IS NULL OR version>=-1),
 related_id TEXT,
 related_version INTEGER,
 PRIMARY KEY(grant_id,operation_key),
 CHECK((related_id IS NULL)=(related_version IS NULL))
);
CREATE INDEX ph26_gtd_changes_quota ON ph26_gtd_changes(user_id,at);
CREATE TABLE ph26_gtd_confirmations (
 grant_id TEXT NOT NULL REFERENCES ai_grants(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 grant_version INTEGER NOT NULL,
 operation_key TEXT NOT NULL,
 digest TEXT NOT NULL,
 token_hash TEXT NOT NULL,
 expires_at INTEGER NOT NULL,
 PRIMARY KEY(grant_id,operation_key)
);
