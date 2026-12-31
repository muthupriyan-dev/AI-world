import random
import unittest

from models import Citizen, decide


def citizen(**values):
    traits = dict.fromkeys(("ambition", "curiosity", "creativity", "extroversion", "intelligence"), 0.5)
    c = Citizen(1, "A", "female", 0, 1, traits, **values)
    c.job = "farmer"
    return c


class RoutineTest(unittest.TestCase):
    def pick(self, c, hour, age=25):
        return decide(c, hour, random.Random(1), age)

    def test_sleeps_through_the_night(self):
        self.assertEqual({self.pick(citizen(energy=100), h) for h in (23, 0, 1, 2, 3)}, {"sleep"})

    def test_starving_wakes_to_eat(self):
        self.assertEqual(self.pick(citizen(hunger=90), 2), "eat")

    def test_works_in_work_hours_and_children_study(self):
        self.assertEqual(self.pick(citizen(), 10), "work")
        self.assertEqual(self.pick(citizen(), 10, age=10), "study")

    def test_no_job_means_no_work(self):
        c = citizen()
        c.job = None
        self.assertNotIn("work", {self.pick(c, h) for h in range(24)})

    def test_sick_citizen_rests(self):
        self.assertEqual(self.pick(citizen(health=10), 10), "sleep")


if __name__ == "__main__":
    unittest.main()
