-- Keep linked task versions coherent when catalogue entries are removed.
CREATE TRIGGER context_detach_before_delete BEFORE DELETE ON contexts
BEGIN
 UPDATE tasks SET context_id=NULL,updated_at=updated_at+1
 WHERE user_id=OLD.user_id AND context_id=OLD.id;
END;
CREATE TRIGGER task_tag_insert_version AFTER INSERT ON task_tags
BEGIN
 UPDATE tasks SET updated_at=updated_at+1 WHERE user_id=NEW.user_id AND id=NEW.task_id;
END;
CREATE TRIGGER task_tag_delete_version AFTER DELETE ON task_tags
BEGIN
 UPDATE tasks SET updated_at=updated_at+1 WHERE user_id=OLD.user_id AND id=OLD.task_id;
END;
-- Check project status atomically in the database, including restore.
CREATE TRIGGER task_active_project_insert BEFORE INSERT ON tasks
WHEN NEW.project_id IS NOT NULL AND NEW.deleted_at IS NULL AND NEW.status NOT IN ('done','reference')
 AND NOT EXISTS(SELECT 1 FROM projects WHERE user_id=NEW.user_id AND id=NEW.project_id AND status='active')
BEGIN SELECT RAISE(ABORT,'project_not_active'); END;
CREATE TRIGGER task_active_project_update BEFORE UPDATE OF project_id,status,deleted_at ON tasks
WHEN NEW.project_id IS NOT NULL AND NEW.deleted_at IS NULL AND NEW.status NOT IN ('done','reference')
 AND NOT EXISTS(SELECT 1 FROM projects WHERE user_id=NEW.user_id AND id=NEW.project_id AND status='active')
BEGIN SELECT RAISE(ABORT,'project_not_active'); END;
CREATE TRIGGER project_close_guard BEFORE UPDATE OF status ON projects
WHEN NEW.status<>'active' AND EXISTS(SELECT 1 FROM tasks WHERE user_id=NEW.user_id AND project_id=NEW.id AND deleted_at IS NULL AND status NOT IN ('done','reference'))
BEGIN SELECT RAISE(ABORT,'project_has_open_tasks'); END;
