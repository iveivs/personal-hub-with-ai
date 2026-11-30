-- Unique write marker gates all child mutations in the same D1 batch.
ALTER TABLE workouts ADD COLUMN write_nonce TEXT;
