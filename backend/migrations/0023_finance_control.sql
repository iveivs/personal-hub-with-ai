-- Contains no finance payload. Apply BEFORE cutover; old finance writes are
-- fenced as soon as the owner's control row exists. Never remove this fence.
CREATE TABLE finance_control (
 user_id TEXT PRIMARY KEY REFERENCES users(id),
 generation TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('migrating','active','purging','purged','starting')),
 operation_id TEXT,
 subject TEXT,
 challenge_hash TEXT,
 challenge_expires INTEGER,
 challenge_revision INTEGER,
 retention_until INTEGER,
 next_generation TEXT,
 admission INTEGER NOT NULL DEFAULT 0,
 rate_window INTEGER NOT NULL DEFAULT 0,
 rate_count INTEGER NOT NULL DEFAULT 0
);
CREATE TRIGGER finance_legacy_insert_fence BEFORE INSERT ON finance_entries
WHEN EXISTS(SELECT 1 FROM finance_control WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'finance_cutover_fenced'); END;
CREATE TRIGGER finance_legacy_update_fence BEFORE UPDATE ON finance_entries
WHEN EXISTS(SELECT 1 FROM finance_control WHERE user_id=OLD.user_id)
 OR EXISTS(SELECT 1 FROM finance_control WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'finance_cutover_fenced'); END;
CREATE TRIGGER finance_legacy_delete_fence BEFORE DELETE ON finance_entries
WHEN EXISTS(SELECT 1 FROM finance_control WHERE user_id=OLD.user_id AND status<>'migrating')
BEGIN SELECT RAISE(ABORT,'finance_cutover_fenced'); END;
