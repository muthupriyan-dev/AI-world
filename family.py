"""Pregnancy, birth, inheritance, death."""
import random

from economy import PER_HOUSE
from models import TRAITS, Citizen

SCHEMA = """
CREATE TABLE IF NOT EXISTS pregnancies(
 mother INTEGER PRIMARY KEY REFERENCES citizens(id),
 father INTEGER REFERENCES citizens(id), due_hour INTEGER)
"""
GESTATION_DAYS = 270
MAX_CHILDREN = 4
CAPACITY = 50  # carrying capacity until Phase 5 adds food and housing
NAMES = {"female": ("Malar", "Yazhini", "Kayal", "Thendral", "Iniya", "Mathi"),
         "male": ("Kavin", "Ilan", "Maran", "Nilavan", "Vetri", "Arul")}


def inherit(a: Citizen, b: Citizen, rng: random.Random) -> dict[str, float]:
    """Each trait: a random blend of the parents plus a small mutation."""
    traits = {}
    for k in TRAITS:
        w = rng.random()
        value = w * a.traits[k] + (1 - w) * b.traits[k] + rng.gauss(0, 0.08)
        traits[k] = round(max(0.05, min(0.95, value)), 2)
    return traits


def daily(db, people: list[Citizen], hour: int, seed: int, mortality: bool) -> None:
    day = hour // 24
    by_id = {c.id: c for c in people}
    rng = random.Random(f"{seed}:{hour}:family")
    log = lambda kind, text: db.execute(
        "INSERT INTO events(hour,kind,detail) VALUES(?,?,?)", (hour, kind, text))

    for p in db.execute("SELECT * FROM pregnancies WHERE due_hour<=?", (hour,)).fetchall():
        mum, dad = by_id[p["mother"]], by_id[p["father"]]
        cid = max(by_id) + 1
        gender = rng.choice(("female", "male"))
        name = f"{rng.choice(NAMES[gender])}-{cid}"
        child = Citizen(cid, name, gender, day, max(mum.generation, dad.generation) + 1,
                        inherit(mum, dad, rng), mum.id, dad.id)
        people.append(child)
        by_id[cid] = child
        db.execute("DELETE FROM pregnancies WHERE mother=?", (mum.id,))
        log("birth", f"{name} born to {mum.name} and {dad.name}")

    for c in people:
        if c.death_day is not None:
            continue
        age = c.age(day)
        old_age = rng.random() < max(0, age - 60) ** 2 / (1600 * 365) * 4
        if mortality and (c.health <= 0 or old_age):
            c.death_day, c.activity = day, "none"
            db.execute("DELETE FROM pregnancies WHERE mother=?", (c.id,))
            db.execute("UPDATE relationships SET bond='widowed' WHERE bond IN ('partner','married') "
                       "AND (a_id=? OR b_id=?)", (c.id, c.id))
            log("death", f"{c.name} died at age {age}")

    living = sum(c.death_day is None for c in people)
    eco = db.execute("SELECT food, houses FROM economy").fetchone()
    limit = min(CAPACITY, eco["houses"] * PER_HOUSE)
    for r in db.execute("SELECT * FROM relationships WHERE bond='married' ORDER BY a_id").fetchall():
        pair = [by_id[r["a_id"]], by_id[r["b_id"]]]
        mum = next((c for c in pair if c.gender == "female"), None)
        dad = next((c for c in pair if c.gender == "male"), None)
        if not mum or not dad or not 18 <= mum.age(day) <= 45:
            continue
        expecting = db.execute("SELECT COUNT(*) FROM pregnancies").fetchone()[0]
        kids = [c for c in people if c.parent_a == mum.id]
        if (living + expecting >= limit or eco["food"] < 10 * living or len(kids) >= MAX_CHILDREN
                or any(day - k.birth_day < 365 for k in kids)
                or db.execute("SELECT 1 FROM pregnancies WHERE mother=?", (mum.id,)).fetchone()):
            continue
        # both must say yes, each for their own reasons
        if all(rng.random() < 0.02 + 0.08 * c.traits["kindness"] for c in pair):
            db.execute("INSERT INTO pregnancies VALUES(?,?,?)",
                       (mum.id, dad.id, hour + GESTATION_DAYS * 24))
            log("pregnancy", f"{mum.name} and {dad.name} are expecting")
