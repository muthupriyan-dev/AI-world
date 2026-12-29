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

    def test_memories_persist_and_stay_bounded(self):
        self.run_all(World(self.path, now=0), WEEK // 4)
        got = World(self.path, now=WEEK // 4).memories(1, 10000)
        self.assertTrue(got)
        self.assertIn("Nila", got[0]["text"])
        self.assertLessEqual(len(got), 200 + 4 * 24)
        other = World(self.path + "2", now=0)
        self.run_all(other, WEEK // 4)
        self.assertEqual(other.memories(1, 10000), got)

    def test_marriage_needs_both_and_adults(self):
        import relationships as rel
        for answers, expected in (((True, False), None), ((True, True), "partner")):
            w = World(self.path + str(answers), now=0)
            with w._db() as db:
                rel.get(db, 1, 2)
                db.execute("UPDATE relationships SET affection=90, trust=90, talks=50")
                it = iter(answers)
                real, rel.willing = rel.willing, lambda *a: next(it)
                try:
                    rel.daily(db, w._citizens(db), 23, 42)
                finally:
                    rel.willing = real
            self.assertEqual(w.relationships()[0]["bond"], expected)
        w = World(self.path, now=0)
        with w._db() as db:
            rel.get(db, 1, 2)
            db.execute("UPDATE relationships SET affection=90, trust=90")
            db.execute("UPDATE citizens SET birth_day=-10*365")
            for hour in range(23, 2400, 24):
                rel.daily(db, w._citizens(db), hour, 42)
        self.assertIsNone(w.relationships()[0]["bond"])

    def test_births_inherit_and_siblings_never_pair(self):
        w = World(self.path, now=0, mortality=False)
        self.run_all(w, 8 * WEEK)
        kids = [c for c in w.state()["citizens"] if c["parent_a"]]
        self.assertTrue(kids)
        self.assertTrue(all(k["generation"] == 2 and k["activity"] != "work"
                            for k in kids if k["age"] < 18))
        ids = {k["id"] for k in kids}
        self.assertFalse([r for r in w.relationships()
                          if r["bond"] and {r["a_id"], r["b_id"]} <= ids])

    def test_relatives_blocked(self):
        from models import Citizen
        from relationships import related
        def c(i, a=None, b=None):
            return Citizen(i, "x", "male", 0, 1, {}, a, b)
        people = {p.id: p for p in (c(1), c(2), c(3, 1, 2), c(4, 1, 2), c(5),
                                    c(6, 3, 5), c(7, 4, 5), c(8))}
        for x, y in ((3, 4), (1, 6), (4, 6), (6, 7)):
            self.assertTrue(related(people[x], people[y], people), (x, y))
        self.assertFalse(related(people[6], people[8], people))

    def test_economy_holds(self):
        w = World(self.path, now=0, mortality=False)
        self.run_all(w, 5 * WEEK)
        e, s = w.economy(), w.state()
        self.assertAlmostEqual(e["treasury"] + e["citizen_money"], 1000, places=4)
        self.assertGreaterEqual(e["food"], 0)
        self.assertTrue(all(c["health"] > 50 for c in s["citizens"]))
        self.assertTrue(all(c["job"] is None for c in s["citizens"] if c["age"] < 18))

    def test_government_emerges_only_with_enough_adults(self):
        w = World(self.path, now=0, mortality=False)
        self.run_all(w, WEEK // 52)
        self.assertIsNone(w.community()["leader"])
        for i, gender in enumerate(("male", "female", "male")):
            w.add_newcomer(f"N{i}", gender)
        self.run_all(w, WEEK // 26)
        self.assertIsNotNone(w.community()["leader"])
        e = w.economy()
        self.assertAlmostEqual(e["treasury"] + e["citizen_money"], 1000, places=4)

    def test_save_and_load(self):
        w = World(self.path, now=0)
        save = w.save(self.path + ".save")
        w.add_newcomer("Selvi", "female")
        w.load(save)
        self.assertEqual(len(w.state()["citizens"]), 2)
        with open(self.path + ".bad", "w") as f:
            f.write("junk" * 100)
        with self.assertRaises(ValueError):
            w.load(self.path + ".bad")

    def test_large_population_does_not_starve(self):
        w = World(self.path, now=0)
        for i in range(48):
            w.add_newcomer(f"c{i}", ("female", "male")[i % 2])
        self.run_all(w, WEEK // 4)
        self.assertEqual(sum(c["death_day"] is None for c in w.state()["citizens"]), 50)

    def test_bad_speed_rejected(self):
        with self.assertRaises(ValueError):
            World(self.path, now=0).control(speed=0)


if __name__ == "__main__":
    unittest.main()
