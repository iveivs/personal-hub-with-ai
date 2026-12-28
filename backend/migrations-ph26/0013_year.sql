-- Apply once after 0012_personal in one atomic D1 batch.
-- Old grants retain their exact deadline. Keep the 0.2.0 range for rollback.
-- Build children against the replacement parent with FK enforcement ON.
CREATE TABLE ai_grants_45 (
 id TEXT PRIMARY KEY NOT NULL,
 user_id TEXT NOT NULL REFERENCES users(id),
 environment TEXT NOT NULL CHECK(environment='personal'),
 token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash)=64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
 label TEXT NOT NULL CHECK(length(trim(label)) BETWEEN 1 AND 80),
 scopes TEXT NOT NULL CHECK(json_valid(scopes) AND json_type(scopes)='array' AND scopes='["calendar.read","calendar.create"]'),
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL CHECK(expires_at>created_at AND (expires_at-created_at<=604800000 OR expires_at-created_at=31536000000)),
 revoked_at INTEGER CHECK(revoked_at IS NULL OR revoked_at>=created_at),
 version INTEGER NOT NULL DEFAULT 0 CHECK(version>=0),
 updated_at INTEGER NOT NULL,
 request_id TEXT NOT NULL
);
CREATE TABLE ai_audit_45 (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 request_id TEXT NOT NULL,
 user_id TEXT NOT NULL REFERENCES users(id),
 grant_id TEXT NOT NULL REFERENCES ai_grants_45(id),
 action TEXT NOT NULL CHECK(action IN ('grant.issue','grant.reduce','grant.revoke','probe','calendar.read','calendar.create','calendar.replay','calendar.conflict')),
 scope TEXT CHECK(scope IS NULL OR scope IN ('calendar.read','calendar.create','calendar.update','calendar.delete','calendar.restore')),
 result TEXT NOT NULL CHECK(result IN ('success','denied')),
 error_code TEXT CHECK(error_code IS NULL OR error_code IN ('scope_denied','unauthorized')),
 version INTEGER NOT NULL,
 bucket INTEGER GENERATED ALWAYS AS (at/60000) STORED,
 CHECK((result='success' AND error_code IS NULL) OR (result='denied' AND error_code IS NOT NULL))
);
CREATE TABLE ai_operations_45 (
 user_id TEXT NOT NULL, grant_id TEXT NOT NULL REFERENCES ai_grants_45(id),
 action TEXT NOT NULL CHECK(action='calendar.create'), operation_key TEXT NOT NULL,
 digest TEXT NOT NULL, event_id TEXT NOT NULL UNIQUE, status INTEGER NOT NULL CHECK(status=201),
 PRIMARY KEY(user_id,grant_id,action,operation_key)
);

-- Copy before installing triggers so grant.issue is never replayed.
INSERT INTO ai_grants_45 SELECT * FROM ai_grants;
INSERT INTO ai_audit_45(id,at,request_id,user_id,grant_id,action,scope,result,error_code,version)
 SELECT id,at,request_id,user_id,grant_id,action,scope,result,error_code,version FROM ai_audit;
INSERT INTO ai_operations_45 SELECT * FROM ai_operations;

DROP TABLE ai_operations;
DROP TABLE ai_audit;
DROP TABLE ai_grants;
ALTER TABLE ai_grants_45 RENAME TO ai_grants;
ALTER TABLE ai_audit_45 RENAME TO ai_audit;
ALTER TABLE ai_operations_45 RENAME TO ai_operations;

CREATE INDEX ai_grants_owner_idx ON ai_grants(user_id,environment,id);

CREATE INDEX ai_audit_owner_idx ON ai_audit(user_id,id DESC);
CREATE INDEX ai_audit_quota_idx ON ai_audit(user_id,action,result,at);
CREATE INDEX ai_audit_grant_quota_idx ON ai_audit(grant_id,action,result,at);
-- At most one denial per scope/error/grant/minute; no unknown-credential payloads.
CREATE UNIQUE INDEX ai_audit_denial_idx ON ai_audit(grant_id,COALESCE(scope,''),error_code,bucket) WHERE result='denied';

-- Atomic management audit: if insertion into audit fails, the grant mutation fails.
CREATE TRIGGER ai_grants_issue_audit AFTER INSERT ON ai_grants
BEGIN
 INSERT INTO ai_audit(at,request_id,user_id,grant_id,action,result,version)
 VALUES (NEW.updated_at,NEW.request_id,NEW.user_id,NEW.id,'grant.issue','success',NEW.version);
END;
CREATE TRIGGER ai_grants_update_audit AFTER UPDATE OF version ON ai_grants
BEGIN
 INSERT INTO ai_audit(at,request_id,user_id,grant_id,action,result,version)
 VALUES (NEW.updated_at,NEW.request_id,NEW.user_id,NEW.id,
   CASE WHEN NEW.revoked_at IS NOT NULL THEN 'grant.revoke' ELSE 'grant.reduce' END,'success',NEW.version);
END;

CREATE UNIQUE INDEX ph26_single ON ai_grants(user_id) WHERE revoked_at IS NULL;
CREATE TRIGGER ph26_clear AFTER UPDATE OF revoked_at ON ai_grants
WHEN NEW.revoked_at IS NOT NULL BEGIN
 DELETE FROM ai_visibility WHERE user_id=NEW.user_id;
END;
