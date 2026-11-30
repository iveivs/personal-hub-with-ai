-- Reject overlap at write time, including two devices writing concurrently.
CREATE INDEX sleep_live_interval_idx ON sleep(user_id,start_at,end_at) WHERE deleted_at IS NULL;
CREATE TRIGGER sleep_no_overlap_insert BEFORE INSERT ON sleep
WHEN NEW.deleted_at IS NULL AND EXISTS(
 SELECT 1 FROM sleep WHERE user_id=NEW.user_id AND deleted_at IS NULL
 AND start_at<NEW.end_at AND end_at>NEW.start_at)
BEGIN SELECT RAISE(ABORT,'sleep_overlap'); END;
CREATE TRIGGER sleep_no_overlap_update BEFORE UPDATE OF start_at,end_at,deleted_at ON sleep
WHEN NEW.deleted_at IS NULL AND EXISTS(
 SELECT 1 FROM sleep WHERE user_id=NEW.user_id AND id<>NEW.id AND deleted_at IS NULL
 AND start_at<NEW.end_at AND end_at>NEW.start_at)
BEGIN SELECT RAISE(ABORT,'sleep_overlap'); END;
