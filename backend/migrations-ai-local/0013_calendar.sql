-- Local synthetic pilot only. Consent covers one occurrence including its title.
CREATE TABLE ai_visibility (
 user_id TEXT NOT NULL, series_id TEXT NOT NULL, version INTEGER NOT NULL,
 ordinal INTEGER NOT NULL, instance_id TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
 PRIMARY KEY(user_id,series_id,ordinal)
);
CREATE TABLE ai_operations (
 user_id TEXT NOT NULL, grant_id TEXT NOT NULL REFERENCES ai_grants(id),
 action TEXT NOT NULL CHECK(action='calendar.create'), operation_key TEXT NOT NULL,
 digest TEXT NOT NULL, event_id TEXT NOT NULL UNIQUE, status INTEGER NOT NULL CHECK(status=201),
 PRIMARY KEY(user_id,grant_id,action,operation_key)
);
