import os
import tempfile
import unittest

import clock
import places
from engine import World


class PlaceTest(unittest.TestCase):
    def test_different_places_no_talk_same_place_talk(self):
        with tempfile.TemporaryDirectory() as folder:
            w = World(os.path.join(folder, "w.db"), now=0)
            with w._db() as db:
                people = w._citizens(db)
                people[0].activity, people[1].activity = "socialize", "explore"
                w._socialize(db, people, 10, 42)
            self.assertEqual(w.conversations()["total"], 0)
            with w._db() as db:
                people[1].activity = "socialize"
                w._socialize(db, people, 11, 42)
            self.assertEqual(w.conversations()["total"], 1)

    def test_founders_still_meet_over_a_month(self):
        with tempfile.TemporaryDirectory() as folder:
            w = World(os.path.join(folder, "w.db"), now=0, mortality=False)
            w.advance(clock.WEEK_S / 365 * 30)
            self.assertGreater(w.conversations()["total"], 0)
            self.assertIn(w.state()["citizens"][0]["place"],
                          {"home", "plaza", "river", "school", "workshop", "outskirts", "farm", "market", "clinic"})


if __name__ == "__main__":
    unittest.main()
