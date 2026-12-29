import os
import re
import tempfile
import unittest

import clock
from engine import World

TAMIL_RANGE = re.compile(r"[\u0B80-\u0BFF]")


class TamilAndApisTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = os.path.join(self.dir.name, "t.db")

    def tearDown(self):
        self.dir.cleanup()

    def run_all(self, w, now):
        while w.advance(now):
            pass

    def test_tamil_conversations_persist_and_filter(self):
        w = World(self.path, now=0, mortality=False)
        w.add_newcomer("Selvi", "female")
        w.add_newcomer("Karthik", "male")
        self.run_all(w, clock.WEEK_S // 6)

        res = w.conversations(limit=10)
        self.assertGreater(res["total"], 0)
        self.assertGreater(res["counts"]["all"], 0)
        first = res["items"][0]
        self.assertEqual(first["language"], "ta")
        self.assertGreaterEqual(len(first["messages"]), 3)
        for msg in first["messages"]:
            self.assertTrue(TAMIL_RANGE.search(msg["text"]), f"Expected Tamil script in: {msg['text']}")

        # Citizen-specific filter works
        c1 = w.conversations(citizen_id=1, limit=5)
        self.assertTrue(all(1 in (i["participant_a"], i["participant_b"]) for i in c1["items"]))

        # History snapshots recorded daily
        hist = w.history(limit=100)
        self.assertGreater(len(hist), 10)
        self.assertIn("food", hist[-1])
        self.assertIn("treasury", hist[-1])
        self.assertIn("living", hist[-1])

        # Employment history tracks assigned jobs
        emp = w.employment_history(1)
        self.assertGreaterEqual(len(emp), 1)
        self.assertTrue(emp[0]["job"])


if __name__ == "__main__":
    unittest.main()
