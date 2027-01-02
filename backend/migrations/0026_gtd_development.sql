-- Additive; legacy task INSERT/UPDATE explicitly names columns, no triggers.
ALTER TABLE tasks ADD COLUMN gtd_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(gtd_json) AND json_type(gtd_json)='object');
CREATE TABLE gtd_repeat_history (
 user_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, series_id TEXT NOT NULL, task_id TEXT NOT NULL,
 first_day TEXT NOT NULL, last_day TEXT NOT NULL, count INTEGER NOT NULL CHECK(count>0),
 unit TEXT NOT NULL CHECK(unit IN ('day','week','month')), every INTEGER NOT NULL CHECK(every>0), anchor TEXT NOT NULL,
 outcome TEXT NOT NULL CHECK(outcome IN ('done','skipped')), at INTEGER NOT NULL,
 PRIMARY KEY(user_id,id), FOREIGN KEY(user_id,task_id) REFERENCES tasks(user_id,id)
);
CREATE INDEX gtd_repeat_history_series ON gtd_repeat_history(user_id,series_id,at,id);
