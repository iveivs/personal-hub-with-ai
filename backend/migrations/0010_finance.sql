-- Cash-flow ledger in integer kopecks (RUB); no bank account balances.
CREATE TABLE finance_entries (
 user_id TEXT NOT NULL REFERENCES users(id),
 id TEXT NOT NULL,
 date TEXT NOT NULL,
 direction TEXT NOT NULL CHECK(direction IN ('income','expense')),
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor BETWEEN 1 AND 10000000000),
 category TEXT NOT NULL CHECK(length(trim(category)) BETWEEN 1 AND 80),
 title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 250),
 notes TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 deleted_at INTEGER,
 PRIMARY KEY(user_id,id)
);
CREATE INDEX finance_date_idx ON finance_entries(user_id,date,deleted_at);
