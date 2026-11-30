-- Initial schema for existing PersonalHub modules. Finance follows separately.
CREATE TABLE users (
 id TEXT PRIMARY KEY NOT NULL,
 timezone TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE TABLE contexts (
 user_id TEXT NOT NULL REFERENCES users(id),
 id TEXT NOT NULL,
 name TEXT NOT NULL CHECK(length(trim(name)) > 0),
 position INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,id), UNIQUE(user_id,name)
);
CREATE TABLE projects (
 user_id TEXT NOT NULL REFERENCES users(id),
 id TEXT NOT NULL,
 title TEXT NOT NULL CHECK(length(trim(title)) > 0),
 outcome TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL CHECK(status IN ('active','someday','done')),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,id)
);
CREATE TABLE tasks (
 user_id TEXT NOT NULL REFERENCES users(id),
 id TEXT NOT NULL,
 title TEXT NOT NULL CHECK(length(trim(title)) > 0),
 notes TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL CHECK(status IN ('inbox','next','waiting','calendar','someday','reference','done')),
 prev_status TEXT CHECK(prev_status IN ('inbox','next','waiting','calendar','someday','reference')),
 context_id TEXT,
 project_id TEXT,
 time_estimate TEXT CHECK(time_estimate IN ('5','15','30','60')),
 energy TEXT CHECK(energy IN ('low','mid','high')),
 waiting_for TEXT NOT NULL DEFAULT '',
 due TEXT,
 focus TEXT,
 urgent INTEGER NOT NULL DEFAULT 0 CHECK(urgent IN (0,1)),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 done_at INTEGER,
 PRIMARY KEY(user_id,id),
 FOREIGN KEY(user_id,context_id) REFERENCES contexts(user_id,id),
 FOREIGN KEY(user_id,project_id) REFERENCES projects(user_id,id)
);
CREATE INDEX tasks_status_idx ON tasks(user_id,status);
CREATE INDEX tasks_project_idx ON tasks(user_id,project_id);
CREATE INDEX tasks_context_idx ON tasks(user_id,context_id);
CREATE INDEX tasks_due_idx ON tasks(user_id,due);
CREATE TABLE reviews (
 user_id TEXT NOT NULL REFERENCES users(id),
 id TEXT NOT NULL,
 checks_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(checks_json) AND json_type(checks_json)='object'),
 completed_at INTEGER,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,id)
);
CREATE UNIQUE INDEX reviews_one_open_idx ON reviews(user_id) WHERE completed_at IS NULL;
CREATE TABLE sleep (
 user_id TEXT NOT NULL REFERENCES users(id),
 id TEXT NOT NULL,
 type TEXT NOT NULL CHECK(type IN ('night','nap','day')),
 start_at INTEGER NOT NULL,
 end_at INTEGER NOT NULL CHECK(end_at > start_at),
 timezone TEXT NOT NULL,
 day TEXT NOT NULL,
 quality INTEGER CHECK(quality BETWEEN 1 AND 5),
 notes TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,id)
);
CREATE INDEX sleep_day_idx ON sleep(user_id,day);
CREATE TABLE meals (
 user_id TEXT NOT NULL REFERENCES users(id),
 id TEXT NOT NULL,
 title TEXT NOT NULL CHECK(length(trim(title)) > 0),
 date TEXT NOT NULL,
 time TEXT,
 meal TEXT NOT NULL CHECK(meal IN ('breakfast','lunch','dinner','snack')),
 grams REAL CHECK(grams >= 0),
 kcal REAL CHECK(kcal >= 0),
 protein REAL CHECK(protein >= 0),
 fat REAL CHECK(fat >= 0),
 carbs REAL CHECK(carbs >= 0),
 source TEXT NOT NULL CHECK(source IN ('photo','text','manual')),
 notes TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,id)
);
CREATE INDEX meals_date_idx ON meals(user_id,date);
CREATE TABLE daily_metrics (
 user_id TEXT NOT NULL REFERENCES users(id),
 day TEXT NOT NULL,
 energy INTEGER CHECK(energy BETWEEN 1 AND 5),
 wellbeing TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,day)
);
