"""Provider-independent LLM layer. A provider has a name and generate(system, prompt) -> str."""
import json
import os
import re
import time
import urllib.error
import urllib.request


class LLMError(Exception):
    pass


class QuotaExhausted(LLMError):
    """The daily allowance is used up. wait is the number of seconds before trying again."""

    def __init__(self, wait: float):
        super().__init__("daily limit reached")
        self.wait = wait


def check_quota(error) -> None:
    """Raise QuotaExhausted for a daily 429. A per-minute 429 is left to the normal retry."""
    if error.code != 429:
        return
    try:
        body = error.read().decode(errors="replace")
    except Exception:
        return
    if not re.search(r"per ?day|\(RPD\)|\(TPD\)", body, re.I):
        return
    try:
        wait = float(error.headers.get("retry-after"))
    except (TypeError, ValueError, AttributeError):
        wait = 3600.0
    raise QuotaExhausted(min(max(wait, 600.0), 86400.0))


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
                check_quota(error)
                reason, retry = f"HTTP {error.code}", error.code in (429, 500, 502, 503, 504)
            except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
                reason, retry = type(error).__name__, True
            except (KeyError, IndexError, TypeError, ValueError):
                reason, retry = "bad response", False
            if not retry or attempt == self.attempts - 1:
                raise LLMError(reason)
            self._sleep(2 ** attempt)
        raise LLMError("no attempts")


class GroqProvider:
    name = "groq"

    def __init__(self, key: str, model: str, timeout: float = 20, opener=urllib.request.urlopen):
        self._key, self.model, self.timeout, self._open = key, model, timeout, opener

    def generate(self, system: str, prompt: str) -> str:
        body = {"model": self.model, "response_format": {"type": "json_object"},
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": prompt}]}
        request = urllib.request.Request("https://api.groq.com/openai/v1/chat/completions", json.dumps(body).encode(), {
            "Content-Type": "application/json", "Authorization": f"Bearer {self._key}",
            "User-Agent": "genesis-world/1.0"})
        try:
            with self._open(request, timeout=self.timeout) as response:
                return json.load(response)["choices"][0]["message"]["content"]
        except urllib.error.HTTPError as error:
            check_quota(error)
            raise LLMError(f"HTTP {error.code}")
        except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
            raise LLMError(type(error).__name__)
        except (KeyError, IndexError, TypeError, ValueError):
            raise LLMError("bad response")


def all_from_env(env=os.environ) -> list:
    """Every provider that has a key. Citizens are shared out between them."""
    found = []
    if env.get("GEMINI_API_KEY"):
        found.append(PROVIDERS["gemini"](env))
    if env.get("GROQ_API_KEY"):
        found.append(GroqProvider(env["GROQ_API_KEY"], env.get("GROQ_MODEL", "openai/gpt-oss-120b")))
    return found


PROVIDERS = {"gemini": lambda env: GeminiProvider(
    env["GEMINI_API_KEY"], env.get("GEMINI_MODEL", "gemini-3.5-flash-lite"))
    if env.get("GEMINI_API_KEY") else None}


def from_env(env=os.environ):
    """None means offline: the rule engine alone."""
    factory = PROVIDERS.get(env.get("LLM_PROVIDER", "gemini"))
    return factory(env) if factory else None
