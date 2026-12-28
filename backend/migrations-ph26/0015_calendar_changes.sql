-- Additive personal PH26 mutation receipts. No grant or calendar backfill.
CREATE TABLE ph26_calendar_changes (
 grant_id TEXT NOT NULL REFERENCES ai_grants(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 operation_key TEXT NOT NULL,
 digest TEXT NOT NULL,
 request_id TEXT NOT NULL UNIQUE,
 at INTEGER NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('edit','trash','restore')),
 series_id TEXT NOT NULL,
 version INTEGER NOT NULL,
 next_id TEXT,
 next_version INTEGER,
 PRIMARY KEY(grant_id,operation_key),
 CHECK((next_id IS NULL)=(next_version IS NULL))
);
CREATE INDEX ph26_calendar_changes_quota ON ph26_calendar_changes(user_id,at);

-- Pending confirmations contain only hashes and technical metadata; no calendar payload.
CREATE TABLE ph26_calendar_confirmations (
 grant_id TEXT NOT NULL REFERENCES ai_grants(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 grant_version INTEGER NOT NULL,
 operation_key TEXT NOT NULL,
 digest TEXT NOT NULL,
 token_hash TEXT NOT NULL,
 expires_at INTEGER NOT NULL,
 PRIMARY KEY(grant_id,operation_key)
);
