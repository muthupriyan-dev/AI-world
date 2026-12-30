"""Provider-independent LLM layer. A provider has a name and generate(system, prompt) -> str."""
import json
import os
import time
import urllib.error
import urllib.request


class LLMError(Exception):
    pass


class GeminiProvider:
    name = "gemini"

    def __init__(self, key: str, model: str, timeout: float = 20, attempts: int = 3,
                 opener=urllib.request.urlopen, sleep=time.sleep):
        self._key, self.model, self.timeout = key, model, timeout
        self.attempts, self._open, self._sleep = attempts, opener, sleep

    def generate(self, system: str, prompt: str) -> str:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
        body = {"systemInstruction": {"parts": [{"text": system}]},
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {"responseMimeType": "application/json"}}
        # key goes in a header, never in the URL (URLs end up in logs)
        request = urllib.request.Request(url, json.dumps(body).encode(), {
            "Content-Type": "application/json", "x-goog-api-key": self._key})
        for attempt in range(self.attempts):
            try:
                with self._open(request, timeout=self.timeout) as response:
                    data = json.load(response)
                return "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"])
            except urllib.error.HTTPError as error:
                reason, retry = f"HTTP {error.code}", error.code in (429, 500, 502, 503, 504)
            except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
                reason, retry = type(error).__name__, True
            except (KeyError, IndexError, TypeError, ValueError):
                reason, retry = "bad response", False
            if not retry or attempt == self.attempts - 1:
                raise LLMError(reason)
            self._sleep(2 ** attempt)
        raise LLMError("no attempts")


PROVIDERS = {"gemini": lambda env: GeminiProvider(
    env["GEMINI_API_KEY"], env.get("GEMINI_MODEL", "gemini-3.5-flash-lite"))
    if env.get("GEMINI_API_KEY") else None}


def from_env(env=os.environ):
    """None means offline: the rule engine alone."""
    factory = PROVIDERS.get(env.get("LLM_PROVIDER", "gemini"))
    return factory(env) if factory else None
