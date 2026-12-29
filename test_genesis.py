import os
import tempfile
import unittest

import clock
from engine import World

WEEK = clock.WEEK_S


class GenesisTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = os.path.join(self.dir.name, "t.db")

    def tearDown(self):
        self.dir.cleanup()

    def run_all(self, w, now):
        while w.advance(now):
            pass

    def test_week_is_year_and_two_citizens_age(self):
        w = World(self.path, now=0)
        self.run_all(w, WEEK)
        s = w.state()
        self.assertEqual((s["time"]["year"], s["time"]["day"]), (2, 1))
        self.assertEqual([c["age"] for c in s["citizens"]], [21, 21])
        self.assertTrue(all(c["health"] > 50 for c in s["citizens"]))

    def test_pause_freezes_time(self):
        w = World(self.path, now=0)
        w.control(paused=True, now=3600)
        self.run_all(w, WEEK)
        frozen = w.state()["time"]
        w.control(paused=False, now=WEEK)
        self.run_all(w, WEEK)
        self.assertEqual(w.state()["time"], frozen)

    def test_restart_keeps_state_and_is_deterministic(self):
        a = World(self.path, now=0)
        self.run_all(a, 3600)
        b = World(self.path, now=999)  # restart
        self.run_all(b, 7200)
        c = World(self.path + "2", now=0)
        self.run_all(c, 7200)
        self.assertEqual(b.state(), c.state())

    def test_bad_speed_rejected(self):
        with self.assertRaises(ValueError):
            World(self.path, now=0).control(speed=0)


if __name__ == "__main__":
    unittest.main()
