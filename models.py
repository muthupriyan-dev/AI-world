"""Citizen model and the rule/utility brain (no LLM needed)."""
import random
from dataclasses import dataclass, field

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
    education: float = 0.0
    death_day: int | None = None
    job: str | None = None
    skills: dict[str, float] = field(default_factory=dict)
    money: float = 0.0

    def age(self, day: int) -> int:
        end = day if self.death_day is None else self.death_day
        return (end - self.birth_day) // 365

    def stage(self, day: int) -> str:
        if self.death_day is not None:
            return "deceased"
        age = self.age(day)
        for limit, name in ((3, "infant"), (13, "child"), (18, "teenager"),
                            (30, "young adult"), (60, "adult")):
            if age < limit:
                return name
        return "elder"


def clamp(v: float) -> float:
    return max(0.0, min(100.0, v))


def routine(c: Citizen) -> tuple[int, int]:
    """Personal wake and bed hours, shaped by personality."""
    return (5 + round(3 * (1 - c.traits["ambition"])),
            21 + round(2 * c.traits["curiosity"]))


def decide(c: Citizen, hod: int, rng: random.Random, age: int = 20) -> str:
    t = c.traits
    wake, bed = routine(c)
    night = hod < wake or hod >= bed
    meal = hod in (wake + 1, 13, 19)
    if getattr(c, "resting", False):  # their AI allowance is used up: sleep until it refills
        return "eat" if c.hunger >= 70 else "sleep"
    # Daily routine: urgent needs first, then the clock, then personality
    if night and c.hunger < 80:
        return "sleep"  # sleep through the night instead of re-deciding every hour
    if c.hunger >= 70:
        return "eat"
    if c.health < 30 or c.energy < 15:
        return "sleep"  # sick or exhausted: rest
    if not night and not meal and c.hunger < 60:
        if age >= 18 and c.job and wake < hod < 17:
            return "work"
        if 5 <= age < 18 and 9 <= hod < 15:
            return "study"
    scores = {
        "sleep": (100 - c.energy) * (1.6 if night else 0.6),
        "eat": c.hunger * 1.2 + (25 if meal else 0),
        "socialize": c.social * (0.5 + t["extroversion"]),
        "explore": 0 if night else 20 + 50 * t["curiosity"],
        "create": 0 if night else 15 + 50 * t["creativity"],
        "work": 0 if night else 20 + 50 * t["ambition"],
    }
    if age >= 18 and not c.job:
        del scores["work"]  # nothing to do until the village gives them a job
    if age < 18:  # no jobs for children
        del scores["work"]
        if age >= 5 and not night:
            scores["study"] = 40 + 40 * t["curiosity"]
        if age < 3:
            scores = {k: scores[k] for k in ("sleep", "eat")}
    return max(scores, key=lambda a: scores[a] + rng.uniform(0, 15))


def tick(c: Citizen, hod: int, rng: random.Random, age: int = 20) -> None:
    """Advance one citizen by one sim hour."""
    c.activity = decide(c, hod, rng, age)
    c.hunger = clamp(c.hunger + 4)
    c.energy = clamp(c.energy - 4)
    c.social = clamp(c.social + 3)
    if c.activity == "sleep":
        c.energy = clamp(c.energy + 16)
    elif c.activity == "eat":
        c.hunger = clamp(c.hunger - 45)
    elif c.activity == "socialize":
        c.social = clamp(c.social - 30)
    elif c.activity == "study":
        c.education = clamp(c.education + 0.005 * (1 + c.traits["intelligence"]))
    stressed = c.hunger > 85 or c.energy < 15
    c.health = clamp(c.health + (-1 if stressed else 0.5))
    mood = (c.energy + (100 - c.hunger) + (100 - c.social)) / 3
    c.happiness = clamp(c.happiness * 0.9 + mood * 0.1)
