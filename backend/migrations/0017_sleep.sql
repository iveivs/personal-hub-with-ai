-- Rebuild only sleep, preserving every interval, ID, version, note, legacy rating and trash state.
-- D1 migration runs in a transaction; no references target sleep rows.
CREATE TABLE sleep_next (
 user_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL,
 type TEXT NOT NULL CHECK(type IN ('night','nap','day')),
 start_at INTEGER, end_at INTEGER, timezone TEXT NOT NULL, day TEXT NOT NULL,
 quality INTEGER CHECK(quality BETWEEN 1 AND 5), notes TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
 start_local TEXT, end_local TEXT,
 duration_minutes INTEGER, awake_minutes INTEGER CHECK(awake_minutes IS NULL OR awake_minutes>=0),
 approximate INTEGER NOT NULL DEFAULT 0 CHECK(approximate IN (0,1)),
 PRIMARY KEY(user_id,id),
 CHECK((start_at IS NOT NULL AND end_at IS NOT NULL AND end_at>start_at AND duration_minutes IS NULL)
 OR (start_at IS NULL AND end_at IS NULL AND start_local IS NULL AND end_local IS NULL AND duration_minutes IS NOT NULL AND duration_minutes>0)),
 CHECK(awake_minutes IS NULL OR awake_minutes<COALESCE((end_at-start_at)/60000.0,duration_minutes))
);
INSERT INTO sleep_next(user_id,id,type,start_at,end_at,timezone,day,quality,notes,created_at,updated_at,deleted_at,start_local,end_local)
 SELECT user_id,id,type,start_at,end_at,timezone,day,quality,notes,created_at,updated_at,deleted_at,start_local,end_local FROM sleep;
CREATE TABLE sleep_ratings (
 user_id TEXT NOT NULL REFERENCES users(id), day TEXT NOT NULL, rating INTEGER CHECK(rating BETWEEN 1 AND 5),
 updated_at INTEGER NOT NULL, PRIMARY KEY(user_id,day)
);
-- Choose most recently edited live non-null historical rating on each day; stable tie-break by ID.
-- Original individual ratings remain in sleep.quality, including conflicting and trashed values.
INSERT INTO sleep_ratings(user_id,day,rating,updated_at)
 SELECT s.user_id,s.day,s.quality,s.updated_at FROM sleep s
 WHERE s.deleted_at IS NULL AND s.quality IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM sleep other WHERE other.user_id=s.user_id AND other.day=s.day AND other.deleted_at IS NULL AND other.quality IS NOT NULL
 AND (other.updated_at>s.updated_at OR (other.updated_at=s.updated_at AND other.id>s.id)));
CREATE TABLE sleep_goals (
 user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id), minutes INTEGER CHECK(minutes IS NULL OR minutes BETWEEN 1 AND 1440),
 updated_at INTEGER NOT NULL
);
DROP TABLE sleep;
ALTER TABLE sleep_next RENAME TO sleep;
CREATE INDEX sleep_live_day_idx ON sleep(user_id,day,deleted_at);
CREATE INDEX sleep_live_interval_idx ON sleep(user_id,start_at,end_at) WHERE deleted_at IS NULL;
CREATE TRIGGER sleep_no_overlap_insert BEFORE INSERT ON sleep
WHEN NEW.deleted_at IS NULL AND NEW.start_at IS NOT NULL AND EXISTS(
 SELECT 1 FROM sleep WHERE user_id=NEW.user_id AND deleted_at IS NULL AND start_at<NEW.end_at AND end_at>NEW.start_at)
BEGIN SELECT RAISE(ABORT,'sleep_overlap'); END;
CREATE TRIGGER sleep_no_overlap_update BEFORE UPDATE OF start_at,end_at,deleted_at ON sleep
WHEN NEW.deleted_at IS NULL AND NEW.start_at IS NOT NULL AND EXISTS(
 SELECT 1 FROM sleep WHERE user_id=NEW.user_id AND id<>NEW.id AND deleted_at IS NULL AND start_at<NEW.end_at AND end_at>NEW.start_at)
BEGIN SELECT RAISE(ABORT,'sleep_overlap'); END;
-- Identical duration-only records are ambiguous; never silently duplicate.
CREATE TRIGGER sleep_no_duplicate_insert BEFORE INSERT ON sleep
WHEN NEW.deleted_at IS NULL AND NEW.start_at IS NULL AND EXISTS(
 SELECT 1 FROM sleep WHERE user_id=NEW.user_id AND deleted_at IS NULL AND start_at IS NULL AND day=NEW.day AND type=NEW.type
 AND duration_minutes=NEW.duration_minutes AND awake_minutes IS NEW.awake_minutes)
BEGIN SELECT RAISE(ABORT,'sleep_duplicate'); END;
CREATE TRIGGER sleep_no_duplicate_update BEFORE UPDATE OF start_at,day,type,duration_minutes,awake_minutes,deleted_at ON sleep
WHEN NEW.deleted_at IS NULL AND NEW.start_at IS NULL AND EXISTS(
 SELECT 1 FROM sleep WHERE user_id=NEW.user_id AND id<>NEW.id AND deleted_at IS NULL AND start_at IS NULL AND day=NEW.day AND type=NEW.type
 AND duration_minutes=NEW.duration_minutes AND awake_minutes IS NEW.awake_minutes)
BEGIN SELECT RAISE(ABORT,'sleep_duplicate'); END;
