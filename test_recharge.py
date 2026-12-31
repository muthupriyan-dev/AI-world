import io
import json
import random
import time
import unittest
import urllib.error

import llm
import test_ai
from ai_dialogue import AIDialogue
from models import Citizen, decide

LINE = json.dumps({"text": "வணக்கம்", "emotion": "warm"}, ensure_ascii=False)


def http_429(message):
    return urllib.error.HTTPError("u", 429, "x", {"retry-after": "900"}, io.BytesIO(message.encode()))


class QuotaTest(unittest.TestCase):
    def test_only_a_daily_limit_counts_as_used_up(self):
        llm.check_quota(http_429("limit on requests per minute (RPM)"))
        with self.assertRaises(llm.QuotaExhausted) as caught:
            llm.check_quota(http_429("limit on requests per day (RPD)"))
        self.assertEqual(caught.exception.wait, 900)

    def test_resting_citizen_sleeps(self):
        c = Citizen(1, "A", "male", 0, 1, dict.fromkeys(
            ("ambition", "curiosity", "creativity", "extroversion", "intelligence"), 0.5))
        c.resting = True
        self.assertEqual(decide(c, 12, random.Random(1), 25), "sleep")


class EachTheirOwnTest(test_ai.AITest.__bases__[0]):
    setUp, tearDown, texts = test_ai.AITest.setUp, test_ai.AITest.tearDown, test_ai.AITest.texts

    def test_two_providers_take_turns(self):
        a, b = test_ai.Double(LINE), test_ai.Double(LINE)
        self.assertTrue(AIDialogue(self.w, None, providers=[a, b]).run_once())
        self.assertEqual((a.calls, b.calls), (2, 2))

    def test_used_up_provider_puts_its_citizen_to_sleep(self):
        good, empty = test_ai.Double(LINE), test_ai.Double(llm.QuotaExhausted(900))
        ai = AIDialogue(self.w, None, providers=[good, empty])
        before = self.texts()
        self.assertFalse(ai.run_once())
        self.assertEqual(before, self.texts())
        state = self.w.state()["citizens"]
        self.assertEqual(sum(c["recharging"] for c in state), 1)


if __name__ == "__main__":
    unittest.main()
