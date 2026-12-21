import sqlite3
import unittest
from pathlib import Path

class SchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.execute('PRAGMA foreign_keys = ON')
        for migration in sorted((Path(__file__).resolve().parents[1] / 'migrations').glob('*.sql')):
            self.db.executescript(migration.read_text())
        self.db.executemany("INSERT INTO users VALUES (?, 'UTC', 1, 1)", [('a',), ('b',)])
        self.db.execute("INSERT INTO tasks(user_id,id,title,status,created_at,updated_at) VALUES ('a','t','Synthetic','inbox',1,1)")
        self.db.executemany("INSERT INTO tags VALUES (?,?,?,?,1,1)", [('a','x','A','a'),('b','y','B','b')])

    def tearDown(self):
        self.db.close()

    def test_owner_bound_tag_links(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO task_tags VALUES ('a','t','y')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO task_tags VALUES ('b','t','y')")
        self.db.execute("INSERT INTO task_tags VALUES ('a','t','x')")
        self.db.execute("DELETE FROM tags WHERE user_id='a' AND id='x'")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM task_tags").fetchone()[0],0)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM tasks").fetchone()[0],1)

    def test_owner_bound_project(self):
        self.db.execute("INSERT INTO projects VALUES ('b','p','P','','active',1,1)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE tasks SET project_id='p' WHERE user_id='a' AND id='t'")

    def test_session_hash_and_expiry(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO web_sessions VALUES ('raw','a',1,2,NULL)")
        h='a'*64
        self.db.execute("INSERT INTO web_sessions VALUES (?,?,1,10,NULL)",(h,'a'))
        query='SELECT user_id FROM web_sessions WHERE token_hash=? AND revoked_at IS NULL AND expires_at>?'
        self.assertEqual(self.db.execute(query,(h,9)).fetchone(),('a',))
        self.assertIsNone(self.db.execute(query,(h,10)).fetchone())
        self.db.execute("UPDATE web_sessions SET revoked_at=5 WHERE token_hash=?",(h,))
        self.assertIsNone(self.db.execute(query,(h,6)).fetchone())

    def test_nullable_nutrients_and_reversible_trash(self):
        self.db.execute("INSERT INTO meals(user_id,id,title,date,meal,source,created_at,updated_at) VALUES ('a','m','Synthetic','2026-01-01','lunch','manual',1,1)")
        self.assertIsNone(self.db.execute("SELECT kcal FROM meals").fetchone()[0])
        self.db.execute("UPDATE tasks SET deleted_at=5 WHERE user_id='a' AND id='t'")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL").fetchone()[0],0)
        self.db.execute("UPDATE tasks SET deleted_at=NULL WHERE user_id='a' AND id='t'")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL").fetchone()[0],1)

    def test_sport_owner_isolation_and_import_deduplication(self):
        self.db.execute("INSERT INTO workouts(user_id,id,date,title,type,source,external_id,created_at,updated_at) VALUES ('a','w','2026-01-01','Synthetic','strength','apple_health','external',1,1)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO workout_sets(user_id,workout_id,id,position,exercise_name,exercise_key,reps) VALUES ('b','w','s',0,'Test','test',10)")
        self.db.execute("INSERT INTO workout_sets(user_id,workout_id,id,position,exercise_name,exercise_key,reps,kg) VALUES ('a','w','s',0,'Test','test',10,60)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO workouts(user_id,id,date,title,type,source,external_id,created_at,updated_at) VALUES ('a','w2','2026-01-01','Synthetic','strength','apple_health','external',1,1)")
        self.assertEqual(self.db.execute("SELECT reps*kg FROM workout_sets WHERE user_id='a'").fetchone()[0],600)

    def test_calendar_owner_and_json_integrity(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO calendar_series VALUES ('unknown','event','{}',1,1,NULL)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO calendar_series VALUES ('a','event','not-json',1,1,NULL)")
        self.db.execute("INSERT INTO calendar_series VALUES ('a','event','{}',1,1,NULL)")
        self.db.execute("INSERT INTO calendar_series VALUES ('b','event','{}',1,1,NULL)")
        self.db.execute("UPDATE calendar_series SET deleted_at=5 WHERE user_id='a' AND id='event'")
        self.assertIsNone(self.db.execute("SELECT deleted_at FROM calendar_series WHERE user_id='b' AND id='event'").fetchone()[0])

if __name__ == '__main__':
    unittest.main()
