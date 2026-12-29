"""Relationships grow from conversations. Partnership and marriage need both to agree."""
import random

SCHEMA = """
CREATE TABLE IF NOT EXISTS relationships(
 a_id INTEGER REFERENCES citizens(id), b_id INTEGER REFERENCES citizens(id),
 affection REAL, trust REAL, talks INTEGER, conflicts INTEGER,
 bond TEXT, since_hour INTEGER, PRIMARY KEY(a_id, b_id))
"""
ADULT = 18


def compatibility(a, b) -> float:
    return 1 - sum(abs(a.traits[k] - b.traits[k]) for k in a.traits) / len(a.traits)


def related(a, b, by_id) -> bool:
    """Blocks parents, grandparents, siblings, aunts/uncles and first cousins."""
    def parents(c):
        return [by_id[p] for p in (c.parent_a, c.parent_b) if p]

    def line(c):  # self, parents, grandparents
        ps = parents(c)
        return {c.id} | {p.id for p in ps} | {g.id for p in ps for g in parents(p)}

    return bool(line(a) & line(b))


def stage(r) -> str:
    if r["bond"]:
        return r["bond"]
    if r["affection"] >= 60 and r["trust"] >= 50:
        return "close friend"
    if r["affection"] >= 30:
        return "friend"
    return "acquaintance" if r["talks"] else "stranger"


def get(db, x: int, y: int) -> dict:
    a, b = sorted((x, y))
    db.execute("INSERT OR IGNORE INTO relationships VALUES(?,?,0,20,0,0,NULL,NULL)", (a, b))
    return dict(db.execute("SELECT * FROM relationships WHERE a_id=? AND b_id=?", (a, b)).fetchone())


def _married(db, cid: int) -> bool:
    return db.execute("SELECT 1 FROM relationships WHERE bond IN ('partner','married') "
                      "AND (a_id=? OR b_id=?)", (cid, cid)).fetchone() is not None


def _log(db, hour: int, kind: str, detail: str) -> None:
    db.execute("INSERT INTO events(hour,kind,detail) VALUES(?,?,?)", (hour, kind, detail))


def after_talk(db, a, b, good: bool, hour: int) -> None:
    r = get(db, a.id, b.id)
    fit = compatibility(a, b)
    if good:
        r["affection"] += 0.6 * fit
        r["trust"] += 0.5 * fit
    else:
        r["affection"] -= 0.4
        r["trust"] -= 0.3
        r["conflicts"] += 1
    db.execute("UPDATE relationships SET affection=?, trust=?, talks=talks+1, conflicts=? "
               "WHERE a_id=? AND b_id=?",
               (max(0, min(100, r["affection"])), max(0, min(100, r["trust"])),
                r["conflicts"], r["a_id"], r["b_id"]))


def willing(c, r, fit: float, rng: random.Random) -> bool:
    """One citizen's own answer. Affection, fit and personality all matter."""
    keen = 0.05 + 0.2 * fit * c.traits["confidence"]
    return rng.random() < keen * r["affection"] / 100


def daily(db, people, hour: int, seed: int) -> None:
    by_id = {c.id: c for c in people}
    day = hour // 24
    for row in db.execute("SELECT * FROM relationships ORDER BY a_id, b_id").fetchall():
        a, b = by_id[row["a_id"]], by_id[row["b_id"]]
        if a.death_day is not None or b.death_day is not None or related(a, b, by_id) or min(a.age(day), b.age(day)) < ADULT:
            continue
        rng = random.Random(f"{seed}:{hour}:{a.id}:{b.id}:bond")
        fit = compatibility(a, b)
        if row["bond"] in ("partner", "married") and (row["affection"] < 30 or row["trust"] < 25):
            db.execute("UPDATE relationships SET bond=NULL, since_hour=? WHERE a_id=? AND b_id=?",
                       (hour, a.id, b.id))
            _log(db, hour, "separated", f"{a.name} and {b.name} separated")
            continue
        if row["bond"] is None:
            ready = (row["affection"] >= 65 and row["trust"] >= 55
                     and not _married(db, a.id) and not _married(db, b.id))
            new = "partner"
        elif row["bond"] == "partner":
            ready = (hour - row["since_hour"] >= 90 * 24
                     and row["affection"] >= 75 and row["trust"] >= 70)
            new = "married"
        else:
            continue
        if not ready:
            continue
        yes_a, yes_b = willing(a, row, fit, rng), willing(b, row, fit, rng)
        if yes_a and yes_b:
            db.execute("UPDATE relationships SET bond=?, since_hour=? WHERE a_id=? AND b_id=?",
                       (new, hour, a.id, b.id))
            _log(db, hour, new, f"{a.name} and {b.name} are now {new}")
