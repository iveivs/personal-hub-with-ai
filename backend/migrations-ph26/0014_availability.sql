-- Additive, applied after 0013 only on the personal PH26 database.
-- No backfill: every existing and future grant starts without availability.
CREATE TABLE ph26_availability_permissions (
 grant_id TEXT PRIMARY KEY NOT NULL REFERENCES ai_grants(id),
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 updated_at INTEGER NOT NULL
);
CREATE TABLE ph26_availability_audit (
 id INTEGER PRIMARY KEY,
 grant_id TEXT NOT NULL REFERENCES ai_grants(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 at INTEGER NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('enable','disable','check')),
 request_id TEXT NOT NULL UNIQUE
);
CREATE INDEX ph26_availability_quota ON ph26_availability_audit(user_id,action,at);
CREATE TRIGGER ph26_availability_insert AFTER INSERT ON ph26_availability_permissions BEGIN
 INSERT INTO ph26_availability_audit(grant_id,user_id,at,action,request_id)
 SELECT NEW.grant_id,user_id,NEW.updated_at,CASE NEW.enabled WHEN 1 THEN 'enable' ELSE 'disable' END,lower(hex(randomblob(16)))
 FROM ai_grants WHERE id=NEW.grant_id;
END;
CREATE TRIGGER ph26_availability_update AFTER UPDATE OF enabled ON ph26_availability_permissions
WHEN OLD.enabled<>NEW.enabled BEGIN
 INSERT INTO ph26_availability_audit(grant_id,user_id,at,action,request_id)
 SELECT NEW.grant_id,user_id,NEW.updated_at,CASE NEW.enabled WHEN 1 THEN 'enable' ELSE 'disable' END,lower(hex(randomblob(16)))
 FROM ai_grants WHERE id=NEW.grant_id;
END;
CREATE TRIGGER ph26_availability_revoke AFTER UPDATE OF revoked_at ON ai_grants
WHEN NEW.revoked_at IS NOT NULL BEGIN
 UPDATE ph26_availability_permissions SET enabled=0,updated_at=NEW.revoked_at WHERE grant_id=NEW.id AND enabled=1;
END;
