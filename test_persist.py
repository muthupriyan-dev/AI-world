import os
import tempfile
import unittest

import clock
import persist
from engine import World


class FakeStore:
    def __init__(self):
        self.items = []

    def put(self, data):
        self.items.append(data)

    def latest(self):
        return self.items[-1] if self.items else None


class BrokenStore(FakeStore):
    def latest(self):
        raise ConnectionError("database down")


class PersistTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.old = os.path.join(self.dir.name, "old.db")
        self.new = os.path.join(self.dir.name, "new.db")

    def tearDown(self):
        self.dir.cleanup()

    def test_world_survives_a_lost_disk(self):
        store = FakeStore()
        a = World(self.old, now=0)
        a.add_newcomer("Selvi", "female")
        a.advance(clock.WEEK_S / 365 * 3)
        persist.backup(a, store)
        self.assertTrue(persist.restore(self.new, store))
        b = World(self.new)
        self.assertEqual(a.state(), b.state())

    def test_database_outage_never_creates_a_new_world(self):
        with self.assertRaises(ConnectionError):
            persist.restore(self.new, BrokenStore())
        self.assertFalse(os.path.exists(self.new))

    def test_existing_local_world_is_not_overwritten(self):
        World(self.old)
        self.assertFalse(persist.restore(self.old, BrokenStore()))


if __name__ == "__main__":
    unittest.main()
