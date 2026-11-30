-- Additive migration. No existing records are removed.
ALTER TABLE tasks ADD COLUMN deleted_at INTEGER;
ALTER TABLE sleep ADD COLUMN deleted_at INTEGER;
ALTER TABLE sleep ADD COLUMN start_local TEXT;
ALTER TABLE sleep ADD COLUMN end_local TEXT;
ALTER TABLE meals ADD COLUMN deleted_at INTEGER;
ALTER TABLE daily_metrics ADD COLUMN summary TEXT NOT NULL DEFAULT '';
CREATE INDEX tasks_live_status_idx ON tasks(user_id,status,deleted_at);
CREATE INDEX sleep_live_day_idx ON sleep(user_id,day,deleted_at);
CREATE INDEX meals_live_date_idx ON meals(user_id,date,deleted_at);

CREATE TABLE tags (
 user_id TEXT NOT NULL REFERENCES users(id),
 id TEXT NOT NULL,
 name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 40),
 name_key TEXT NOT NULL CHECK(length(name_key) > 0),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,id), UNIQUE(user_id,name_key)
);
CREATE TABLE task_tags (
 user_id TEXT NOT NULL,
 task_id TEXT NOT NULL,
 tag_id TEXT NOT NULL,
 PRIMARY KEY(user_id,task_id,tag_id),
 FOREIGN KEY(user_id,task_id) REFERENCES tasks(user_id,id) ON DELETE CASCADE,
 FOREIGN KEY(user_id,tag_id) REFERENCES tags(user_id,id) ON DELETE CASCADE
);
CREATE INDEX task_tags_tag_idx ON task_tags(user_id,tag_id);

-- External identity binding. No password storage or automatic registration.
CREATE TABLE user_identities (
 issuer TEXT NOT NULL,
 subject TEXT NOT NULL,
 user_id TEXT NOT NULL REFERENCES users(id),
 created_at INTEGER NOT NULL,
 PRIMARY KEY(issuer,subject)
);
CREATE INDEX user_identities_user_idx ON user_identities(user_id);

-- Only hashes of cryptographically random session tokens are stored.
CREATE TABLE web_sessions (
 token_hash TEXT PRIMARY KEY NOT NULL CHECK(length(token_hash)=64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
 user_id TEXT NOT NULL REFERENCES users(id),
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL CHECK(expires_at > created_at),
 revoked_at INTEGER CHECK(revoked_at IS NULL OR revoked_at >= created_at)
);
CREATE INDEX web_sessions_user_idx ON web_sessions(user_id,expires_at);
