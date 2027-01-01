-- A reservation belongs to its original task, not a second editable event.
CREATE TABLE task_intervals (
 user_id TEXT NOT NULL, task_id TEXT NOT NULL, id TEXT NOT NULL,
 start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, timezone TEXT NOT NULL,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
 PRIMARY KEY(user_id,task_id), UNIQUE(user_id,id),
 FOREIGN KEY(user_id,task_id) REFERENCES tasks(user_id,id), CHECK(start_ms<end_ms)
);
CREATE TABLE calendar_revision (user_id TEXT PRIMARY KEY REFERENCES users(id), revision INTEGER NOT NULL);
CREATE TABLE task_interval_operations (
 user_id TEXT NOT NULL REFERENCES users(id), actor TEXT NOT NULL, operation_id TEXT NOT NULL,
 digest TEXT NOT NULL, token_hash TEXT NOT NULL, expires_at INTEGER NOT NULL,
 revision INTEGER NOT NULL, task_id TEXT NOT NULL, task_version INTEGER NOT NULL,
 result TEXT, commit_nonce TEXT, created_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,actor,operation_id)
);
CREATE TABLE task_interval_access (
 user_id TEXT NOT NULL REFERENCES users(id), actor TEXT NOT NULL, at INTEGER NOT NULL,
 request_id TEXT PRIMARY KEY
);
CREATE INDEX task_interval_access_quota ON task_interval_access(user_id,at);
CREATE VIEW calendar_read_with_tasks AS
 SELECT user_id,id,payload,created_at,updated_at,deleted_at,NULL AS source FROM calendar_series
 UNION ALL SELECT user_id,id,payload,created_at,updated_at,NULL,source FROM tyuttori_lessons
 WHERE json_extract(source,'$.status')!='cancelled'
 UNION ALL SELECT b.user_id,b.id,
 json_object('draft',json_object('title','Задача · '||substr(t.title,1,110),
 'notes','Связанный интервал; изменяйте через задачу. taskId='||b.task_id||'; taskVersion='||t.updated_at||'; blockVersion='||b.updated_at||'; zone='||b.timezone,
 'allDay',json('false'),'start',strftime('%Y-%m-%dT%H:%M',b.start_ms/1000,'unixepoch'),'end',strftime('%Y-%m-%dT%H:%M',b.end_ms/1000,'unixepoch'),'timezone','UTC',
 'recurrence',json_object('frequency','none','until',NULL,'count',NULL)),
 'exceptions',json('[]'),'deletedTails',json('[]'),'taskLink',json_object('taskId',b.task_id,'taskVersion',t.updated_at,'startMs',b.start_ms,'endMs',b.end_ms,'timezone',b.timezone,'taskDeleted',json(CASE WHEN t.deleted_at IS NULL THEN 'false' ELSE 'true' END),'done',json(CASE WHEN t.status='done' THEN 'true' ELSE 'false' END))),
 b.created_at,b.updated_at,NULL,NULL
 FROM task_intervals b JOIN tasks t ON t.user_id=b.user_id AND t.id=b.task_id WHERE b.deleted_at IS NULL;
CREATE TRIGGER revision_calendar_series_insert AFTER INSERT ON calendar_series BEGIN
 INSERT INTO calendar_revision(user_id,revision) VALUES(NEW.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER revision_calendar_series_update AFTER UPDATE ON calendar_series BEGIN
 INSERT INTO calendar_revision(user_id,revision) VALUES(NEW.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER revision_calendar_series_delete AFTER DELETE ON calendar_series BEGIN
 INSERT INTO calendar_revision(user_id,revision) VALUES(OLD.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER revision_tyuttori_lessons_insert AFTER INSERT ON tyuttori_lessons BEGIN
 INSERT INTO calendar_revision(user_id,revision) VALUES(NEW.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER revision_tyuttori_lessons_update AFTER UPDATE ON tyuttori_lessons BEGIN
 INSERT INTO calendar_revision(user_id,revision) VALUES(NEW.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER revision_tyuttori_lessons_delete AFTER DELETE ON tyuttori_lessons BEGIN
 INSERT INTO calendar_revision(user_id,revision) VALUES(OLD.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER revision_tyuttori_sync_insert AFTER INSERT ON tyuttori_sync BEGIN
 INSERT INTO calendar_revision(user_id,revision) VALUES(NEW.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER revision_tyuttori_sync_update AFTER UPDATE ON tyuttori_sync BEGIN
 INSERT INTO calendar_revision(user_id,revision) VALUES(NEW.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER revision_tyuttori_sync_delete AFTER DELETE ON tyuttori_sync BEGIN
 INSERT INTO calendar_revision(user_id,revision) VALUES(OLD.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER revision_tyuttori_coverage_insert AFTER INSERT ON tyuttori_coverage BEGIN
 INSERT INTO calendar_revision(user_id,revision) VALUES(NEW.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER revision_tyuttori_coverage_update AFTER UPDATE ON tyuttori_coverage BEGIN
 INSERT INTO calendar_revision(user_id,revision) VALUES(NEW.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER revision_tyuttori_coverage_delete AFTER DELETE ON tyuttori_coverage BEGIN
 INSERT INTO calendar_revision(user_id,revision) VALUES(OLD.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER revision_task_intervals_insert AFTER INSERT ON task_intervals BEGIN
 INSERT INTO calendar_revision(user_id,revision) VALUES(NEW.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER revision_task_intervals_update AFTER UPDATE ON task_intervals BEGIN
 INSERT INTO calendar_revision(user_id,revision) VALUES(NEW.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1;
END;
CREATE TRIGGER revision_task_intervals_delete AFTER DELETE ON task_intervals BEGIN
 INSERT INTO calendar_revision(user_id,revision) VALUES(OLD.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1;
END;
