import io
import json
import os
import tempfile
import unittest
import urllib.error

import clock
import llm
from ai_dialogue import AIDialogue
from engine import World

GOOD = json.dumps({"turns": [{"speaker": i, "text": "வணக்கம், எப்படி இருக்க?"} for i in (1, 2, 1)], "outcome": 1}, ensure_ascii=False)


class Double:  # test stand-in for a provider
    name = "double"

    def __init__(self, reply):
        self.reply, self.calls = reply, 0

    def generate(self, system, prompt):
        self.calls += 1
        if isinstance(self.reply, Exception):
            raise self.reply
        return self.reply


class AITest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.w = World(os.path.join(self.dir.name, "w.db"), now=0, mortality=False)
        for day in range(1, 60):
            self.w.advance(clock.WEEK_S / 365 * day)
            if self.w.conversations()["total"]:
                break

    def tearDown(self):
        self.dir.cleanup()

    def texts(self):
        with self.w._db(write=False) as db:
            return [r[0] for r in db.execute("SELECT text FROM conversation_messages ORDER BY id")]

    def test_offline_keeps_rule_dialogue(self):
        self.assertIsNone(llm.from_env({}))
        before = self.texts()
        self.assertTrue(before)
        self.assertFalse(AIDialogue(self.w, None).run_once())
        self.assertEqual(before, self.texts())

    def test_enabled_stores_transcript_and_original(self):
        self.assertTrue(AIDialogue(self.w, Double(GOOD)).run_once())
        self.assertEqual(self.texts().count("வணக்கம், எப்படி இருக்க?"), 3)
        with self.w._db(write=False) as db:
            self.assertTrue(json.loads(db.execute("SELECT original_json FROM conversation_ai").fetchone()[0]))

    def test_non_tamil_output_is_rejected(self):
        before = self.texts()
        self.assertFalse(AIDialogue(self.w, Double(GOOD.replace("வணக்கம்", "hello"))).run_once())
        self.assertEqual(before, self.texts())

    def test_failures_open_the_circuit(self):
        provider = Double(llm.LLMError("HTTP 500"))
        ai = AIDialogue(self.w, provider)
        for _ in range(5):
            ai.run_once()
        self.assertEqual(provider.calls, 3)

    def test_daily_limit(self):
        provider = Double(GOOD)
        self.assertFalse(AIDialogue(self.w, provider, daily_limit=0).run_once())
        self.assertEqual(provider.calls, 0)

    def test_gemini_retries_timeouts_and_hides_key(self):
        seen = []

        def opener(request, timeout):
            seen.append(request)
            if len(seen) < 3:
                raise TimeoutError()
            return io.BytesIO(json.dumps({"candidates": [{"content": {"parts": [{"text": "ok"}]}}]}).encode())

        provider = llm.GeminiProvider("SECRET", "m", opener=opener, sleep=lambda s: None)
        self.assertEqual(provider.generate("s", "p"), "ok")
        self.assertEqual(len(seen), 3)
        self.assertNotIn("SECRET", seen[0].full_url)

        def denied(request, timeout):
            raise urllib.error.HTTPError(request.full_url, 403, "no", {}, None)

        with self.assertRaises(llm.LLMError):
            llm.GeminiProvider("SECRET", "m", opener=denied).generate("s", "p")


if __name__ == "__main__":
    unittest.main()
