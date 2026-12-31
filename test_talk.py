import os
import tempfile
import unittest

import clock
from engine import World


class TalkTest(unittest.TestCase):
    def test_state_reports_partners_both_ways(self):
        with tempfile.TemporaryDirectory() as folder:
            w = World(os.path.join(folder, "w.db"), now=0, mortality=False)
            seen = False
            for day in range(1, 15):
                for step in range(24):
                    w.advance(now=((day - 1) * 24 + step + 1) * clock.WEEK_S / 8760)
                    people = {c["id"]: c for c in w.state()["citizens"]}
                    for c in people.values():
                        if c["talk_with"]:
                            seen = True
                            self.assertEqual(people[c["talk_with"]]["talk_with"], c["id"])
            self.assertTrue(seen)


if __name__ == "__main__":
    unittest.main()
