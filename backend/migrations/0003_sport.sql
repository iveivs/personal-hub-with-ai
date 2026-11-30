CREATE TABLE workouts (
 user_id TEXT NOT NULL REFERENCES users(id),
 id TEXT NOT NULL,
 date TEXT NOT NULL,
 title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 120),
 type TEXT NOT NULL CHECK(type IN ('strength','cardio','mobility','other')),
 minutes REAL CHECK(minutes BETWEEN 0 AND 1440),
 kcal REAL CHECK(kcal BETWEEN 0 AND 100000),
 average_bpm INTEGER CHECK(average_bpm BETWEEN 1 AND 300),
 notes TEXT NOT NULL DEFAULT '',
 source TEXT NOT NULL CHECK(source IN ('manual','apple_health')),
 external_id TEXT,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 deleted_at INTEGER,
 CHECK((source='manual' AND external_id IS NULL) OR (source='apple_health' AND external_id IS NOT NULL AND length(external_id)>0)),
 PRIMARY KEY(user_id,id), UNIQUE(user_id,source,external_id)
);
CREATE INDEX workouts_date_idx ON workouts(user_id,date,deleted_at);
CREATE TABLE workout_sets (
 user_id TEXT NOT NULL,
 workout_id TEXT NOT NULL,
 id TEXT NOT NULL,
 position INTEGER NOT NULL CHECK(position>=0),
 exercise_name TEXT NOT NULL CHECK(length(trim(exercise_name)) BETWEEN 1 AND 120),
 exercise_key TEXT NOT NULL CHECK(length(exercise_key)>0),
 reps INTEGER CHECK(reps BETWEEN 0 AND 10000),
 kg REAL CHECK(kg BETWEEN 0 AND 10000),
 minutes REAL CHECK(minutes BETWEEN 0 AND 1440),
 CHECK(COALESCE(reps,0)>0 OR COALESCE(minutes,0)>0),
 PRIMARY KEY(user_id,workout_id,id),
 UNIQUE(user_id,workout_id,position),
 FOREIGN KEY(user_id,workout_id) REFERENCES workouts(user_id,id) ON DELETE CASCADE
);
CREATE INDEX workout_sets_exercise_idx ON workout_sets(user_id,exercise_key);
