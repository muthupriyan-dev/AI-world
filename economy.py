"""Jobs, skills, food, housing and money. Total money never changes."""

SCHEMA = """
CREATE TABLE IF NOT EXISTS economy(
 id INTEGER PRIMARY KEY CHECK(id=1), food REAL, wood REAL, houses INTEGER,
 treasury REAL, knowledge REAL, meals_missed INTEGER);
INSERT OR IGNORE INTO economy VALUES(1,100,0,1,1000,0,0)
"""
PER_HOUSE = 4
JOBS = {  # job: the trait that suits it
    "farmer": "patience", "builder": "ambition", "doctor": "kindness",
    "teacher": "extroversion", "scientist": "intelligence", "engineer": "intelligence",
    "merchant": "confidence", "craftsman": "creativity", "researcher": "curiosity"}


def price(e: dict, pop: int) -> float:
    """Scarce food costs more."""
    return round(max(0.5, min(5.0, 10 * pop / max(e["food"], 1))), 2)


def after_tick(e: dict, c, people: list, pop: int) -> None:
    if c.activity == "eat":
        if e["food"] >= 1:
            e["food"] -= 1
            paid = min(c.money, price(e, pop))  # the poor and children still eat
            c.money -= paid
            e["treasury"] += paid
        else:
            c.hunger = min(100.0, c.hunger + 45)
            e["meals_missed"] += 1
    if c.activity == "study" and e["school"]:
        c.education = min(100.0, c.education + 0.005)
    if c.activity != "work" or not c.job:
        return
    level = c.skills.get(c.job, 0.0)
    out = 1 + level / 100
    c.skills[c.job] = min(100.0, level + 0.02 * (0.5 + c.traits["intelligence"]))
    wage = min(e["treasury"], 2.5 if c.id in e["owners"] else 2.0)
    e["treasury"] -= wage
    c.money += wage
    if c.job == "farmer":
        e["food"] = min(max(2000.0, 60.0 * pop), e["food"] + 2.5 * out * (1 + e["knowledge"] / 1000))
    elif c.job in ("builder", "craftsman"):
        e["wood"] += out * (1.0 if c.job == "builder" else 0.3)
        e["wood"] = min(500.0, e["wood"])
    elif c.job == "doctor":
        patient = min(people, key=lambda p: p.health)
        patient.health = min(100.0, patient.health + out)
    elif c.job == "teacher":
        for p in people:
            if p.activity == "study":
                p.education = min(100.0, p.education + 0.005 * out)
    elif c.job in ("scientist", "researcher", "engineer"):
        e["knowledge"] = min(500.0, e["knowledge"] + 0.05 * out)
    # merchant: earns a wage now; market trading comes with a bigger population


def daily(e: dict, people: list, day: int) -> None:
    """Choose jobs (needs first, then talent) and collect a small tax."""
    for c in people:
        if c.death_day is not None:
            e["treasury"] += c.money
            c.money, c.job = 0.0, None
    alive = [c for c in people if c.death_day is None]
    for c in alive:
        tax = c.money * e.get("tax", 0.05)
        c.money -= tax
        e["treasury"] += tax
    workers = [c for c in alive if c.age(day) >= 18]
    while e["wood"] >= 100 and len(alive) + 2 > e["houses"] * PER_HOUSE:
        e["wood"] -= 100
        e["houses"] += 1
    needs = []
    if e["food"] < 50 * len(alive):
        needs += ["farmer"] * (1 + len(alive) // 3)
    if len(alive) + 2 > e["houses"] * PER_HOUSE:
        needs.append("builder")
    free = list(workers)
    for job in needs:
        if free:
            best = max(free, key=lambda c: (c.job == job, c.traits[JOBS[job]], -c.id))
            best.job = job
            free.remove(best)
    for c in free:
        if c.job is None or c.job in needs or (c.job == "farmer" and e["food"] > 1000) or c.job == "builder":
            options = [j for j in JOBS if j != "builder" and (j != "farmer" or e["food"] <= 1000)]
            count = lambda j: sum(w.job == j for w in workers if w is not c)
            c.job = max(options, key=lambda j: c.traits[JOBS[j]] + c.skills.get(j, 0) / 100 - 0.4 * count(j))
