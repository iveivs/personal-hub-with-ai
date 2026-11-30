-- Gate task and tag writes within one D1 transaction.
ALTER TABLE tasks ADD COLUMN write_nonce TEXT;
