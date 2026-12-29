import random
import unittest

import tamil_chat
from models import TRAITS, Citizen


def make(i, **kw):
    return Citizen(i, ("Aadhi", "Nila")[i - 1], ("male", "female")[i - 1], 0, 1,
                   {k: 0.5 for k in TRAITS}, **kw)


def lines(a, b, mood=1, last=None, said=frozenset()):
    turns = tamil_chat._build_turns(a, b, 10, mood, "general", None, None, last, set(said), random.Random(1))
    return [t[1] for t in turns]


class DialogueTest(unittest.TestCase):
    def test_answer_matches_real_state(self):
        self.assertIn("பசியா", lines(make(1), make(2, hunger=90))[1])

    def test_no_work_talk_without_a_job(self):
        self.assertNotIn("விவசாயம்", " ".join(lines(make(1), make(2))))
        self.assertIn("விவசாயம்", " ".join(lines(make(1), make(2, job="farmer"))))

    def test_quarrel_is_remembered(self):
        self.assertNotIn("எப்படி", lines(make(1), make(2), last={"mood": -1})[0])

    def test_recent_greeting_is_not_repeated(self):
        first = lines(make(1), make(2))[0]
        self.assertNotEqual(first, lines(make(1), make(2), said={first})[0])


if __name__ == "__main__":
    unittest.main()
