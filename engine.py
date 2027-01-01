"""Persistence (SQLite) and the simulation loop."""
import json
import os
import random
import sqlite3
import time
from contextlib import contextmanager
from dataclasses import asdict, fields

import clock
import economy
import family
import memory
import places
import relationships
import society
import tamil_chat
from models import TRAITS, Citizen, tick

SCHEMA = """
CREATE TABLE IF NOT EXISTS world(
 id INTEGER PRIMARY KEY CHECK(id=1), anchor_real REAL, anchor_world REAL,
 speed REAL, paused INTEGER, processed_hour INTEGER, seed INTEGER);
CREATE TABLE IF NOT EXISTS citizens(
 id INTEGER PRIMARY KEY, name TEXT, gender TEXT, birth_day INTEGER,
 generation INTEGER, traits TEXT, parent_a INTEGER REFERENCES citizens(id),
 parent_b INTEGER REFERENCES citizens(id), energy REAL, hunger REAL,
 social REAL, health REAL, happiness REAL, activity TEXT);
CREATE TABLE IF NOT EXISTS llm_rest(citizen_id INTEGER PRIMARY KEY, until REAL);
CREATE TABLE IF NOT EXISTS events(
 id INTEGER PRIMARY KEY, hour INTEGER, kind TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS history(
 day INTEGER PRIMARY KEY, population INTEGER, living INTEGER, births INTEGER,
 deaths INTEGER, food REAL, wood REAL, houses INTEGER, treasury REAL,
 citizen_money REAL, knowledge REAL, food_price REAL);
CREATE TABLE IF NOT EXISTS employment_history(
 id INTEGER PRIMARY KEY, citizen_id INTEGER REFERENCES citizens(id),
 job TEXT, start_day INTEGER, end_day INTEGER);
"""
BATCH_HOURS = 240  # short transactions while catching up after downtime
AVAILABLE = ("socialize", "idle", "eat", "explore", "create")  # not asleep, working or studying
COLS = [f.name for f in fields(Citizen)]


class World:
    def __init__(self, path: str = "genesis.db", seed: int = 42,
                 now: float | None = None, mortality: bool = True):
        self.mortality = mortality
        self.path = path
        now = time.time() if now is None else now
        db = sqlite3.connect(path, timeout=30)
        db.execute("PRAGMA journal_mode=WAL")
        db.close()
        with self._db() as db:
            for statement in (SCHEMA + memory.SCHEMA + ";" + relationships.SCHEMA + ";" + family.SCHEMA + ";" + economy.SCHEMA + ";" + society.SCHEMA + ";" + tamil_chat.SCHEMA).split(";"):
                if statement.strip():
                    db.execute(statement)
            have = {r["name"] for r in db.execute("PRAGMA table_info(citizens)")}
            for col, kind in (("education", "REAL DEFAULT 0"), ("death_day", "INTEGER"),
                              ("job", "TEXT"), ("skills", "TEXT"), ("money", "REAL DEFAULT 0")):
                if col not in have:  # upgrade an older world without losing it
                    db.execute(f"ALTER TABLE citizens ADD COLUMN {col} {kind}")
            if db.execute("SELECT 1 FROM world").fetchone():
                return
            db.execute("INSERT INTO world VALUES(1,?,0,1,0,0,?)", (now, seed))
            rng = random.Random(seed)
            for i, (name, gender) in enumerate((("Aadhi", "male"), ("Nila", "female")), 1):
                traits = {k: round(rng.uniform(0.2, 0.9), 2) for k in TRAITS}
                self._save(db, Citizen(i, name, gender, -20 * 365, 1, traits))
            db.execute("INSERT INTO events(hour,kind,detail) VALUES(0,'genesis',?)",
                       ("Aadhi and Nila arrived",))

    @contextmanager
    def _db(self, write: bool = True):
        """One transaction. Readers use write=False so they never wait for a tick."""
        db = sqlite3.connect(self.path, timeout=30, isolation_level=None)
        db.row_factory = sqlite3.Row
        try:
            db.execute("PRAGMA foreign_keys=ON")
            db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield db
            db.execute("COMMIT")
        except BaseException:
            if db.in_transaction:
                db.execute("ROLLBACK")
            raise
        finally:
            db.close()

    def _save(self, db, c: Citizen) -> None:
        row = asdict(c) | {"traits": json.dumps(c.traits), "skills": json.dumps(c.skills)}
        updates = ",".join(f"{k}=excluded.{k}" for k in COLS[1:])
        db.execute(f"INSERT INTO citizens({','.join(COLS)}) VALUES({','.join('?' * len(COLS))}) "
                   f"ON CONFLICT(id) DO UPDATE SET {updates}", [row[k] for k in COLS])

    def _citizens(self, db) -> list[Citizen]:
        resting = {r[0] for r in db.execute("SELECT citizen_id FROM llm_rest WHERE until>?", (time.time(),))}
        people = [Citizen(**(dict(r) | {"traits": json.loads(r["traits"]),
                                       "skills": json.loads(r["skills"] or "{}")}))
                for r in db.execute("SELECT * FROM citizens ORDER BY id")]
        for c in people:
            c.resting = c.id in resting  # not saved with the citizen
        return people

    def advance(self, now: float | None = None, max_hours: int = BATCH_HOURS) -> int:
        """Process pending sim hours (also catches up after downtime)."""
        now = time.time() if now is None else now
        with self._db() as db:
            w = db.execute("SELECT * FROM world").fetchone()
            target = clock.sim_hour(clock.world_seconds(
                w["anchor_real"], w["anchor_world"], w["speed"], w["paused"], now))
            start = w["processed_hour"]
            end = min(target, start + max_hours)
            if end <= start:
                return 0
            people = self._citizens(db)
            eco = dict(db.execute("SELECT * FROM economy").fetchone())
            soc = db.execute("SELECT tax, school FROM society").fetchone()
            eco |= {"tax": soc["tax"], "school": soc["school"],
                    "owners": {r[0] for r in db.execute("SELECT owner FROM businesses")}}
            for hour in range(start, end):
                day = hour // 24
                alive = [c for c in people if c.death_day is None]
                for c in alive:
                    tick(c, hour % 24, random.Random(f"{w['seed']}:{hour}:{c.id}"), c.age(day))
                    economy.after_tick(eco, c, alive, len(alive))
                self._socialize(db, [c for c in alive if c.age(day) >= 3], hour, w["seed"], eco | {"pop": len(alive)})
                if hour % 24 == 23:
                    prev_jobs = {c.id: c.job for c in people}
                    society.daily(db, eco, people, hour)
                    economy.daily(eco, people, day)
                    for c in people:
                        if c.job != prev_jobs.get(c.id):
                            db.execute("UPDATE employment_history SET end_day=? WHERE citizen_id=? AND end_day IS NULL", (day, c.id))
                            if c.job:
                                db.execute("INSERT INTO employment_history(citizen_id,job,start_day,end_day) VALUES(?,?,?,NULL)", (c.id, c.job, day))
                    db.execute("UPDATE economy SET food=?, houses=?", (eco["food"], eco["houses"]))
                    family.daily(db, people, hour, w["seed"], self.mortality)
                    relationships.daily(db, people, hour, w["seed"])
                    for c in people:
                        memory.consolidate(db, c.id, hour)
                    # Record daily history snapshot for real population/resource graphs
                    living_now = [c for c in people if c.death_day is None]
                    births_now = sum(1 for c in people if c.parent_a is not None)
                    deaths_now = len(people) - len(living_now)
                    c_money = sum(c.money for c in living_now)
                    db.execute(
                        "INSERT OR REPLACE INTO history VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                        (day, len(people), len(living_now), births_now, deaths_now,
                         round(eco["food"], 2), round(eco["wood"], 2), eco["houses"],
                         round(eco["treasury"], 2), round(c_money, 2),
                         round(eco["knowledge"], 2), economy.price(eco, len(living_now)))
                    )
            for c in people:
                self._save(db, c)
            db.execute("UPDATE economy SET food=:food, wood=:wood, houses=:houses, "
                       "treasury=:treasury, knowledge=:knowledge, meals_missed=:meals_missed", eco)
            db.execute("UPDATE world SET processed_hour=?", (end,))
            return end - start

    def _socialize(self, db, people, hour: int, seed: int, eco: dict | None = None) -> None:
        rng = random.Random(f"{seed}:{hour}:talk")
        busy: set[int] = set()
        for a in people:
            if a.activity != "socialize" or a.id in busy:
                continue
            free = [b for b in people
                    if b.id != a.id and b.id not in busy and b.activity in AVAILABLE
                    and places.place_of(b.activity, b.job, hour) == places.place_of(a.activity, a.job, hour)]
            if free:
                # own choice: closer people and partners are more likely, strangers still possible
                close = {(r["a_id"] + r["b_id"] - a.id): 1 + r["affection"] / 10 + (10 if r["bond"] in ("partner", "married") else 0)
                         for r in db.execute("SELECT * FROM relationships WHERE a_id=? OR b_id=?", (a.id, a.id))}
                b = rng.choices(free, [close.get(c.id, 1) for c in free])[0]
                memory.converse(db, a, b, hour, rng, eco)
                busy |= {a.id, b.id}

    def memories(self, cid: int, limit: int = 50) -> list[dict]:
        with self._db(write=False) as db:
            return [dict(r) for r in db.execute(
                "SELECT * FROM memories WHERE citizen_id=? ORDER BY hour DESC, id DESC LIMIT ?",
                (cid, limit))]

    def conversations(self, citizen_id: int | None = None, category: str | None = None,
                      mood: str | None = None, q: str | None = None,
                      limit: int = 30, offset: int = 0) -> dict:
        with self._db(write=False) as db:
            names = {r["id"]: r["name"] for r in db.execute("SELECT id, name FROM citizens")}
            clauses, params = [], []
            if citizen_id is not None:
                clauses.append("(participant_a=? OR participant_b=?)")
                params += [citizen_id, citizen_id]
            if category and category not in ("all", "recent"):
                if category == "disagreements":
                    clauses.append("(category='disagreement' OR mood<0)")
                else:
                    clauses.append("category=?")
                    params.append(category)
            if mood == "positive":
                clauses.append("mood>0")
            elif mood == "tense":
                clauses.append("mood<0")
            if q and q.strip():
                like = f"%{q.strip()}%"
                clauses.append("(summary LIKE ? OR topic LIKE ? OR id IN "
                               "(SELECT conversation_id FROM conversation_messages WHERE text LIKE ?))")
                params += [like, like, like]
            where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
            total = db.execute(f"SELECT COUNT(*) FROM conversations {where}", params).fetchone()[0]
            rows = db.execute(
                f"SELECT * FROM conversations {where} ORDER BY hour DESC, id DESC LIMIT ? OFFSET ?",
                params + [max(1, min(limit, 100)), max(0, offset)]
            ).fetchall()
            items = []
            for r in rows:
                msgs = [dict(m) | {
                    "speaker_name": names.get(m["speaker_id"], f"#{m['speaker_id']}"),
                    "speaker_name_ta": tamil_chat.ta_name(names.get(m["speaker_id"], "")),
                } for m in db.execute(
                    "SELECT * FROM conversation_messages WHERE conversation_id=? ORDER BY turn_order",
                    (r["id"],)
                ).fetchall()]
                items.append(dict(r) | {
                    "participant_a_name": names.get(r["participant_a"], f"#{r['participant_a']}"),
                    "participant_b_name": names.get(r["participant_b"], f"#{r['participant_b']}"),
                    "participant_a_ta": tamil_chat.ta_name(names.get(r["participant_a"], "")),
                    "participant_b_ta": tamil_chat.ta_name(names.get(r["participant_b"], "")),
                    "topic_ta": tamil_chat.TOPIC_TA.get(r["topic"], r["topic"]),
                    "context": json.loads(r["context_json"] or "{}"),
                    "messages": msgs,
                })
            # Real stored category counts for filter chips
            counts = {
                "all": db.execute("SELECT COUNT(*) FROM conversations").fetchone()[0],
                "friends": db.execute("SELECT COUNT(*) FROM conversations WHERE category='friends'").fetchone()[0],
                "family": db.execute("SELECT COUNT(*) FROM conversations WHERE category='family'").fetchone()[0],
                "work": db.execute("SELECT COUNT(*) FROM conversations WHERE category='work'").fetchone()[0],
                "disagreements": db.execute("SELECT COUNT(*) FROM conversations WHERE category='disagreement' OR mood<0").fetchone()[0],
            }
            cur_hour = db.execute("SELECT processed_hour FROM world").fetchone()[0]
            counts["recent"] = db.execute("SELECT COUNT(*) FROM conversations WHERE hour>=?", (max(0, cur_hour - 72),)).fetchone()[0]
            return {"items": items, "total": total, "counts": counts}

    def history(self, limit: int = 120) -> list[dict]:
        with self._db(write=False) as db:
            rows = db.execute("SELECT * FROM history ORDER BY day DESC LIMIT ?", (max(1, min(limit, 1000)),)).fetchall()
            return [dict(r) | {"year": r["day"] // 365 + 1, "doy": r["day"] % 365 + 1} for r in reversed(rows)]

    def employment_history(self, cid: int) -> list[dict]:
        with self._db(write=False) as db:
            return [dict(r) for r in db.execute(
                "SELECT * FROM employment_history WHERE citizen_id=? ORDER BY start_day DESC, id DESC", (cid,))]

    def relationships(self) -> list[dict]:
        with self._db(write=False) as db:
            return [dict(r) | {"stage": relationships.stage(r)} for r in
                    db.execute("SELECT * FROM relationships ORDER BY a_id, b_id")]

    def events(self, limit: int = 100) -> list[dict]:
        with self._db(write=False) as db:
            return [dict(r) for r in db.execute(
                "SELECT * FROM events ORDER BY id DESC LIMIT ?", (limit,))]

    def add_newcomer(self, name: str, gender: str) -> int:
        """Founder action: an unrelated adult arrives."""
        if gender not in ("female", "male") or not name.strip():
            raise ValueError("name and gender (female/male) required")
        with self._db() as db:
            hour = db.execute("SELECT processed_hour FROM world").fetchone()[0]
            cid = db.execute("SELECT MAX(id) FROM citizens").fetchone()[0] + 1
            rng = random.Random(f"newcomer:{cid}")
            traits = {k: round(rng.uniform(0.2, 0.9), 2) for k in TRAITS}
            self._save(db, Citizen(cid, name.strip(), gender, hour // 24 - 20 * 365, 1, traits))
            db.execute("UPDATE economy SET food=food+60")  # newcomers bring supplies
            db.execute("INSERT INTO events(hour,kind,detail) VALUES(?,'arrival',?)",
                       (hour, f"{name.strip()} arrived"))
            return cid

    def family_tree(self) -> list[dict]:
        with self._db(write=False) as db:
            people = self._citizens(db)
            bonds = db.execute("SELECT * FROM relationships WHERE bond IS NOT NULL").fetchall()
        return [{"id": c.id, "name": c.name, "generation": c.generation,
                 "parents": [p for p in (c.parent_a, c.parent_b) if p],
                 "children": [k.id for k in people if c.id in (k.parent_a, k.parent_b)],
                 "partners": [{"id": r["a_id"] + r["b_id"] - c.id, "bond": r["bond"]}
                              for r in bonds if c.id in (r["a_id"], r["b_id"])]}
                for c in people]

    def economy(self) -> dict:
        with self._db(write=False) as db:
            e = dict(db.execute("SELECT * FROM economy").fetchone())
            alive = [c for c in self._citizens(db) if c.death_day is None]
        jobs = [c.job for c in alive if c.job]
        return e | {"food_price": economy.price(e, len(alive)),
                    "housing_capacity": e["houses"] * economy.PER_HOUSE,
                    "citizen_money": sum(c.money for c in alive),
                    "jobs": {j: jobs.count(j) for j in set(jobs)}}

    def community(self) -> dict:
        with self._db(write=False) as db:
            people = self._citizens(db)
            bonds = db.execute("SELECT * FROM relationships").fetchall()
            return dict(db.execute("SELECT * FROM society").fetchone()) | {
                "businesses": [dict(r) for r in db.execute("SELECT * FROM businesses")],
                "friend_groups": society.friend_groups(people, bonds)}

    def save(self, target: str) -> str:
        """Consistent copy of the whole world. A half-written file is never left at target."""
        partial = target + ".tmp"
        src, dst = sqlite3.connect(self.path), sqlite3.connect(partial)
        try:
            src.backup(dst)
        finally:
            src.close()
            dst.close()
        os.replace(partial, target)
        return target

    def load(self, source: str) -> None:
        src = sqlite3.connect(source)
        try:
            self._validate(src)
            self.save(self.path + ".before-load")
            dst = sqlite3.connect(self.path, timeout=30)
            try:
                src.backup(dst)
            finally:
                dst.close()
        except sqlite3.DatabaseError:
            raise ValueError("not a GENESIS save")
        finally:
            src.close()
        World(self.path, mortality=self.mortality)  # upgrades older saves

    @staticmethod
    def _validate(src) -> None:
        """Check the upload fully before the live world is touched."""
        need = {"world": {"anchor_real", "anchor_world", "speed", "paused", "processed_hour", "seed"},
                "citizens": {"id", "name", "gender", "birth_day", "generation", "traits"},
                "events": {"hour", "kind", "detail"}}
        ok = src.execute("PRAGMA quick_check").fetchone()[0] == "ok"
        for table, cols in need.items():
            ok = ok and cols <= {r[1] for r in src.execute(f"PRAGMA table_info({table})")}
        ok = ok and all(src.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in ("world", "citizens"))
        if not ok:
            raise ValueError("not a GENESIS save")

    def control(self, paused: bool | None = None, speed: float | None = None,
                now: float | None = None) -> None:
        if speed is not None and not 0 < speed <= 1000:
            raise ValueError("speed must be between 0 and 1000")
        now = time.time() if now is None else now
        with self._db() as db:
            w = db.execute("SELECT * FROM world").fetchone()
            ws = clock.world_seconds(w["anchor_real"], w["anchor_world"],
                                     w["speed"], w["paused"], now)
            db.execute("UPDATE world SET anchor_real=?, anchor_world=?, speed=?, paused=?",
                       (now, ws, w["speed"] if speed is None else speed,
                        w["paused"] if paused is None else int(paused)))

    def state(self, now: float | None = None) -> dict:
        with self._db(write=False) as db:
            w = db.execute("SELECT * FROM world").fetchone()
            hour = w["processed_hour"]
            talk = {}  # who talked with whom in the hour that just ran
            for a, b in db.execute("SELECT participant_a, participant_b FROM conversations WHERE hour=?", (hour - 1,)):
                talk[a], talk[b] = b, a
            ws = (w["anchor_world"] if now is None else
                  clock.world_seconds(w["anchor_real"], w["anchor_world"],
                                      w["speed"], bool(w["paused"]), now))
            frac = max(0.0, min(0.9999, clock.sim_hour_float(ws) - hour))
            return {"time": clock.calendar(hour, (hour % 24) + frac), "paused": bool(w["paused"]),
                    "speed": w["speed"],
                    "citizens": [asdict(c) | {"age": c.age(hour // 24), "stage": c.stage(hour // 24),
                                                 "place": places.place_of(c.activity, c.job, hour),
                                                 "talk_with": talk.get(c.id),
                                                 "recharging": getattr(c, "resting", False)}
                                 for c in self._citizens(db)]}
