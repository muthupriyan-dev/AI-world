"""School, businesses, elections, community votes and traditions."""

SCHEMA = """
CREATE TABLE IF NOT EXISTS society(
 id INTEGER PRIMARY KEY CHECK(id=1), leader INTEGER REFERENCES citizens(id),
 elected_day INTEGER, tax REAL, school INTEGER);
INSERT OR IGNORE INTO society VALUES(1,NULL,NULL,0.05,0);
CREATE TABLE IF NOT EXISTS businesses(
 owner INTEGER PRIMARY KEY REFERENCES citizens(id), kind TEXT, founded_day INTEGER)
"""
GOVERNANCE_MIN_ADULTS = 5  # no government until there are enough people to need one


def daily(db, e: dict, people: list, hour: int) -> None:
    day = hour // 24
    alive = [c for c in people if c.death_day is None]
    adults = [c for c in alive if c.age(day) >= 18]
    s = dict(db.execute("SELECT * FROM society").fetchone())
    log = lambda kind, text: db.execute(
        "INSERT INTO events(hour,kind,detail) VALUES(?,?,?)", (hour, kind, text))

    if not s["school"] and e["wood"] >= 150 and sum(5 <= c.age(day) < 18 for c in alive) >= 3:
        e["wood"] -= 150
        s["school"] = 1
        log("school", "The community built its first school")

    db.execute("DELETE FROM businesses WHERE owner IN (SELECT id FROM citizens WHERE death_day IS NOT NULL)")
    owners = {r["owner"] for r in db.execute("SELECT owner FROM businesses")}
    for c in adults:
        if c.id not in owners and c.job and c.skills.get(c.job, 0) >= 50 and c.money >= 100:
            c.money -= 50
            e["treasury"] += 50
            db.execute("INSERT INTO businesses VALUES(?,?,?)", (c.id, c.job, day))
            owners.add(c.id)
            log("business", f"{c.name} started a {c.job} business")

    ids = {c.id for c in adults}
    term_over = s["elected_day"] is None or day - s["elected_day"] >= 4 * 365
    if len(adults) >= GOVERNANCE_MIN_ADULTS and (term_over or s["leader"] not in ids):
        bonds = {(r["a_id"], r["b_id"]): r["affection"]
                 for r in db.execute("SELECT * FROM relationships")}

        def liking(voter, c):
            return (c.traits["kindness"] + c.traits["confidence"]
                    + bonds.get(tuple(sorted((voter.id, c.id))), 0) / 100)

        votes = [max((c for c in adults if c.id != v.id), key=lambda c: (liking(v, c), -c.id)).id
                 for v in adults]
        winner = max(adults, key=lambda c: (votes.count(c.id), -c.id))
        s["leader"], s["elected_day"] = winner.id, day
        log("election", f"{winner.name} was elected leader")

    if s["leader"] in ids and day % 365 == 180:  # yearly community vote on tax
        proposal = 0.10 if e["treasury"] < 300 else 0.03
        if proposal != s["tax"]:
            # generous people back a rise; those with savings back a cut
            yes = sum(c.traits["kindness"] > 0.45 if proposal > s["tax"] else c.money > 50
                      for c in adults)
            if yes * 2 > len(adults):
                s["tax"] = proposal
                log("law", f"Tax changed to {proposal:.0%} ({yes}/{len(adults)} votes)")

    if day % 365 == 0 and day:  # tradition
        for c in alive:
            c.happiness = min(100.0, c.happiness + 15)
        log("festival", "Founding Day was celebrated")

    db.execute("UPDATE society SET leader=?, elected_day=?, tax=?, school=?",
               (s["leader"], s["elected_day"], s["tax"], s["school"]))
    e["tax"], e["school"], e["owners"] = s["tax"], s["school"], owners


def friend_groups(people: list, bonds: list) -> list[list[int]]:
    group = {c.id: {c.id} for c in people if c.death_day is None}
    for r in bonds:
        a, b = r["a_id"], r["b_id"]
        if r["affection"] >= 30 and a in group and b in group and group[a] is not group[b]:
            group[a] |= group[b]
            for member in group[b]:
                group[member] = group[a]
    return [sorted(g) for g in {id(g): g for g in group.values()}.values() if len(g) > 1]
