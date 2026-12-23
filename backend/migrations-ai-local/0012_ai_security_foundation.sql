-- Local-only, synthetic-data foundation. NOT in production migration directory.
CREATE TABLE ai_grants (
 id TEXT PRIMARY KEY NOT NULL,
 user_id TEXT NOT NULL REFERENCES users(id),
 environment TEXT NOT NULL CHECK(environment='test'),
 token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash)=64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
 label TEXT NOT NULL CHECK(length(trim(label)) BETWEEN 1 AND 80),
 scopes TEXT NOT NULL CHECK(json_valid(scopes) AND json_type(scopes)='array' AND json_array_length(scopes) BETWEEN 1 AND 5),
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL CHECK(expires_at>created_at AND expires_at-created_at<=604800000),
 revoked_at INTEGER CHECK(revoked_at IS NULL OR revoked_at>=created_at),
 version INTEGER NOT NULL DEFAULT 0 CHECK(version>=0),
 updated_at INTEGER NOT NULL,
 request_id TEXT NOT NULL
);
CREATE INDEX ai_grants_owner_idx ON ai_grants(user_id,environment,id);

CREATE TABLE ai_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 request_id TEXT NOT NULL,
 user_id TEXT NOT NULL REFERENCES users(id),
 grant_id TEXT NOT NULL REFERENCES ai_grants(id),
 action TEXT NOT NULL CHECK(action IN ('grant.issue','grant.reduce','grant.revoke','probe','calendar.read','calendar.create','calendar.replay','calendar.conflict')),
 scope TEXT CHECK(scope IS NULL OR scope IN ('calendar.read','calendar.create','calendar.update','calendar.delete','calendar.restore')),
 result TEXT NOT NULL CHECK(result IN ('success','denied')),
 error_code TEXT CHECK(error_code IS NULL OR error_code IN ('scope_denied','unauthorized')),
 version INTEGER NOT NULL,
 bucket INTEGER GENERATED ALWAYS AS (at/60000) STORED,
 CHECK((result='success' AND error_code IS NULL) OR (result='denied' AND error_code IS NOT NULL))
);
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
