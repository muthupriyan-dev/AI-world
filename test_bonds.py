import os
import tempfile
import unittest

import relationships
from engine import World


class BondTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.w = World(os.path.join(self.dir.name, "w.db"), now=0)

    def tearDown(self):
        self.dir.cleanup()

    def bond_after_a_day(self, affection, trust):
        with self.w._db() as db:
            people = self.w._citizens(db)
            relationships.get(db, 1, 2)
            db.execute("UPDATE relationships SET bond='married', affection=?, trust=?", (affection, trust))
            relationships.daily(db, people, 23, 42)
            return db.execute("SELECT bond FROM relationships").fetchone()[0]

    def test_broken_marriage_ends(self):
        self.assertIsNone(self.bond_after_a_day(10, 10))
        self.assertEqual(self.w.events()[0]["kind"], "separated")

    def test_healthy_marriage_stays(self):
        self.assertEqual(self.bond_after_a_day(80, 80), "married")


if __name__ == "__main__":
    unittest.main()
