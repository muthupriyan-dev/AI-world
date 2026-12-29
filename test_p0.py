import os
import sqlite3
import tempfile
import threading
import unittest

import clock
from engine import AVAILABLE, World


class P0Test(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = os.path.join(self.dir.name, "w.db")
        self.w = World(self.path, now=0, mortality=False)

    def tearDown(self):
        self.dir.cleanup()

    def test_one_week_is_one_year(self):
        self.assertEqual(clock.sim_hour(clock.WEEK_S), 8760)

    def test_bad_save_leaves_world_untouched(self):
        bad = os.path.join(self.dir.name, "bad.db")
        db = sqlite3.connect(bad)
        db.executescript("CREATE TABLE world(x); CREATE TABLE citizens(x); CREATE TABLE events(x);")
        db.close()
        with self.assertRaises(ValueError):
            self.w.load(bad)
        self.assertEqual(len(self.w.state()["citizens"]), 2)

    def test_reads_do_not_wait_for_a_writer(self):
        with self.w._db() as db:
            db.execute("UPDATE world SET seed=seed")
            done = []
            t = threading.Thread(target=lambda: done.append(self.w.state()))
            t.start()
            t.join(3)
            self.assertTrue(done)

    def test_busy_citizens_are_not_interrupted(self):
        people = []
        with self.w._db(write=False) as db:
            people = self.w._citizens(db)
        for busy in ("work", "study", "sleep"):
            self.assertNotIn(busy, AVAILABLE)
            people[0].activity, people[1].activity = "socialize", busy
            with self.w._db() as db:
                self.w._socialize(db, people, 10, 42)
        self.assertEqual(self.w.conversations()["total"], 0)

    def test_two_workers_do_not_repeat_hours(self):
        other = World(self.path, mortality=False)
        done = []
        now = clock.WEEK_S / 365 * 5
        ts = [threading.Thread(target=lambda w=w: done.append(w.advance(now))) for w in (self.w, other)]
        [t.start() for t in ts]
        [t.join() for t in ts]
        self.assertEqual(sum(done), clock.sim_hour(now))


if __name__ == "__main__":
    unittest.main()
