-- Existing initial-schema context rows may predate the normalized key.
ALTER TABLE contexts ADD COLUMN name_key TEXT;
CREATE UNIQUE INDEX contexts_name_key_idx ON contexts(user_id,name_key);
