-- Only non-financial fencing and authorization metadata in the shared DB.
CREATE TABLE finance_control (
 user_id TEXT PRIMARY KEY REFERENCES users(id),
 generation TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('active','purging','purged')),
 operation_id TEXT,
 subject TEXT,
 challenge_hash TEXT,
 challenge_expires INTEGER,
 challenge_revision INTEGER,
 retention_until INTEGER
);
