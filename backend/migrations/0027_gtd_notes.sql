-- Additive. No change to existing tasks, projects, tags, grants or triggers.
CREATE TABLE gtd_notes (
 user_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL,
 title TEXT NOT NULL, body TEXT NOT NULL, tags_json TEXT NOT NULL CHECK(json_valid(tags_json) AND json_type(tags_json)='array'),
 task_id TEXT, project_id TEXT, search_key TEXT NOT NULL, tag_keys TEXT NOT NULL CHECK(json_valid(tag_keys) AND json_type(tag_keys)='array'), created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL, deleted_at INTEGER,
 PRIMARY KEY(user_id,id)
);
CREATE INDEX gtd_notes_view ON gtd_notes(user_id,deleted_at,id);
-- Store metadata and hashes, not personal payloads. Scope includes credential version.
CREATE TABLE gtd_c_access (
 user_id TEXT NOT NULL, actor TEXT NOT NULL, request_id TEXT PRIMARY KEY, at INTEGER NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('notes.read','notes.change','brief.read'))
);
CREATE INDEX gtd_c_access_rate ON gtd_c_access(user_id,action,at);
CREATE TABLE gtd_note_ops (
 user_id TEXT NOT NULL, actor TEXT NOT NULL, operation_id TEXT NOT NULL, digest TEXT NOT NULL,
 token_hash TEXT, expires_at INTEGER, request_id TEXT NOT NULL,
 note_id TEXT NOT NULL, version INTEGER NOT NULL, related_id TEXT, completed INTEGER NOT NULL CHECK(completed IN (0,1)),
 at INTEGER NOT NULL,
 PRIMARY KEY(user_id,actor,operation_id)
);
