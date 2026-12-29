-- Additive workout metadata. Preserve legacy type, IDs, write_nonce, source and all existing measurements.
ALTER TABLE workouts ADD COLUMN activity_type TEXT CHECK(activity_type IN ('drums','rehearsal'));
ALTER TABLE workouts ADD COLUMN local_time TEXT;
ALTER TABLE workouts ADD COLUMN timezone TEXT;
ALTER TABLE workouts ADD COLUMN muscle_groups TEXT CHECK(muscle_groups IS NULL OR json_valid(muscle_groups));
ALTER TABLE workouts ADD COLUMN distance_km REAL CHECK(distance_km BETWEEN 0 AND 100000);
ALTER TABLE workouts ADD COLUMN provenance TEXT CHECK(provenance IS NULL OR json_valid(provenance));
ALTER TABLE workouts ADD COLUMN fingerprint TEXT;
CREATE UNIQUE INDEX workouts_fingerprint_live ON workouts(user_id,fingerprint) WHERE deleted_at IS NULL AND fingerprint IS NOT NULL;
CREATE TABLE exercise_catalogue(
 user_id TEXT NOT NULL REFERENCES users(id),id TEXT NOT NULL,name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),name_key TEXT NOT NULL,
 aliases TEXT NOT NULL CHECK(json_valid(aliases)),alias_keys TEXT NOT NULL CHECK(json_valid(alias_keys)),groups_json TEXT NOT NULL CHECK(json_valid(groups_json)),
 updated_at INTEGER NOT NULL,deleted_at INTEGER,PRIMARY KEY(user_id,id)
);
CREATE UNIQUE INDEX exercise_catalogue_name ON exercise_catalogue(user_id,name_key) WHERE deleted_at IS NULL;
-- Only child table rebuilt to permit unknown reps/duration, and optional explicit catalogue link.
CREATE TABLE workout_sets_new(
 user_id TEXT NOT NULL,workout_id TEXT NOT NULL,id TEXT NOT NULL,position INTEGER NOT NULL CHECK(position>=0),
 exercise_name TEXT NOT NULL CHECK(length(trim(exercise_name)) BETWEEN 1 AND 120),exercise_key TEXT NOT NULL CHECK(length(exercise_key)>0),
 reps INTEGER CHECK(reps BETWEEN 0 AND 10000),kg REAL CHECK(kg BETWEEN 0 AND 10000),minutes REAL CHECK(minutes BETWEEN 0 AND 1440),
 exercise_id TEXT,
 PRIMARY KEY(user_id,workout_id,id),UNIQUE(user_id,workout_id,position),
 FOREIGN KEY(user_id,workout_id) REFERENCES workouts(user_id,id) ON DELETE CASCADE,
 FOREIGN KEY(user_id,exercise_id) REFERENCES exercise_catalogue(user_id,id)
);
INSERT INTO workout_sets_new(user_id,workout_id,id,position,exercise_name,exercise_key,reps,kg,minutes)
 SELECT user_id,workout_id,id,position,exercise_name,exercise_key,reps,kg,minutes FROM workout_sets;
DROP TABLE workout_sets;
ALTER TABLE workout_sets_new RENAME TO workout_sets;
CREATE INDEX workout_sets_exercise_idx ON workout_sets(user_id,exercise_key);
CREATE INDEX workout_sets_catalogue_idx ON workout_sets(user_id,exercise_id);
