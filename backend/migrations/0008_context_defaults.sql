-- Provision default contexts once per owner, without resurrecting removed defaults.
CREATE TABLE context_initializations (
 user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id),
 initialized_at INTEGER NOT NULL,
 nonce TEXT NOT NULL
);
