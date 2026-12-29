"""Citizen model and the rule/utility brain (no LLM needed)."""
import random
from dataclasses import dataclass

TRAITS = ("extroversion", "curiosity", "creativity", "patience",
          "confidence", "kindness", "ambition", "intelligence")


@dataclass
class Citizen:
    id: int
    name: str
    gender: str
    birth_day: int
    generation: int
    traits: dict[str, float]
    parent_a: int | None = None
    parent_b: int | None = None
    energy: float = 80.0
    hunger: float = 20.0
    social: float = 30.0
    health: float = 100.0
    happiness: float = 70.0
    activity: str = "idle"

    def age(self, day: int) -> int:
        return (day - self.birth_day) // 365


def clamp(v: float) -> float:
    return max(0.0, min(100.0, v))


def routine(c: Citizen) -> tuple[int, int]:
    """Personal wake and bed hours, shaped by personality."""
    return (5 + round(3 * (1 - c.traits["ambition"])),
            21 + round(2 * c.traits["curiosity"]))


def decide(c: Citizen, hod: int, rng: random.Random) -> str:
    t = c.traits
    wake, bed = routine(c)
    night = hod < wake or hod >= bed
    meal = hod in (wake + 1, 13, 19)
    scores = {
        "sleep": (100 - c.energy) * (1.6 if night else 0.6),
        "eat": c.hunger * 1.2 + (25 if meal else 0),
        "socialize": c.social * (0.5 + t["extroversion"]),
        "explore": 0 if night else 20 + 50 * t["curiosity"],
        "create": 0 if night else 15 + 50 * t["creativity"],
        "work": 0 if night else 20 + 50 * t["ambition"],
    }
    return max(scores, key=lambda a: scores[a] + rng.uniform(0, 15))


def tick(c: Citizen, hod: int, rng: random.Random) -> None:
    """Advance one citizen by one sim hour."""
    c.activity = decide(c, hod, rng)
    c.hunger = clamp(c.hunger + 4)
    c.energy = clamp(c.energy - 4)
    c.social = clamp(c.social + 3)
    if c.activity == "sleep":
        c.energy = clamp(c.energy + 16)
    elif c.activity == "eat":
        c.hunger = clamp(c.hunger - 45)
    elif c.activity == "socialize":
        c.social = clamp(c.social - 30)
    stressed = c.hunger > 85 or c.energy < 15
    c.health = clamp(c.health + (-1 if stressed else 0.5))
    mood = (c.energy + (100 - c.hunger) + (100 - c.social)) / 3
    c.happiness = clamp(c.happiness * 0.9 + mood * 0.1)
