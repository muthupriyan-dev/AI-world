"""Persistence (SQLite) and the simulation loop."""
import json
import random
import sqlite3
import time
from contextlib import contextmanager
from dataclasses import asdict, fields

import clock
import economy
import family
import memory
import relationships
import society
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
CREATE TABLE IF NOT EXISTS events(
 id INTEGER PRIMARY KEY, hour INTEGER, kind TEXT, detail TEXT);
"""
COLS = [f.name for f in fields(Citizen)]


class World:
    def __init__(self, path: str = "genesis.db", seed: int = 42,
                 now: float | None = None, mortality: bool = True):
        self.mortality = mortality
        self.path = path
        now = time.time() if now is None else now
        with self._db() as db:
            for statement in (SCHEMA + memory.SCHEMA + ";" + relationships.SCHEMA + ";" + family.SCHEMA + ";" + economy.SCHEMA + ";" + society.SCHEMA).split(";"):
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
    def _db(self):
        """One write transaction: all of it is saved, or none of it."""
        db = sqlite3.connect(self.path, timeout=30, isolation_level=None)
        db.row_factory = sqlite3.Row
        try:
            db.execute("PRAGMA foreign_keys=ON")
            db.execute("BEGIN IMMEDIATE")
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
        return [Citizen(**(dict(r) | {"traits": json.loads(r["traits"]),
                                       "skills": json.loads(r["skills"] or "{}")}))
                for r in db.execute("SELECT * FROM citizens ORDER BY id")]

    def advance(self, now: float | None = None, max_hours: int = 2000) -> int:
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
                self._socialize(db, [c for c in alive if c.age(day) >= 3], hour, w["seed"])
                if hour % 24 == 23:
                    society.daily(db, eco, people, hour)
                    economy.daily(eco, people, day)
                    db.execute("UPDATE economy SET food=?, houses=?", (eco["food"], eco["houses"]))
                    family.daily(db, people, hour, w["seed"], self.mortality)
                    relationships.daily(db, people, hour, w["seed"])
                    for c in people:
                        memory.consolidate(db, c.id, hour)
            for c in people:
                self._save(db, c)
            db.execute("UPDATE economy SET food=:food, wood=:wood, houses=:houses, "
                       "treasury=:treasury, knowledge=:knowledge, meals_missed=:meals_missed", eco)
            db.execute("UPDATE world SET processed_hour=?", (end,))
            return end - start

    def _socialize(self, db, people, hour: int, seed: int) -> None:
        rng = random.Random(f"{seed}:{hour}:talk")
        busy: set[int] = set()
        for a in people:
            if a.activity != "socialize" or a.id in busy:
                continue
            free = [b for b in people
                    if b.id != a.id and b.id not in busy and b.activity != "sleep"]
            if free:
                b = rng.choice(free)
                memory.converse(db, a, b, hour, rng)
                busy |= {a.id, b.id}

    def memories(self, cid: int, limit: int = 50) -> list[dict]:
        with self._db() as db:
            return [dict(r) for r in db.execute(
                "SELECT * FROM memories WHERE citizen_id=? ORDER BY hour DESC, id DESC LIMIT ?",
                (cid, limit))]

    def relationships(self) -> list[dict]:
        with self._db() as db:
            return [dict(r) | {"stage": relationships.stage(r)} for r in
                    db.execute("SELECT * FROM relationships ORDER BY a_id, b_id")]

    def events(self, limit: int = 100) -> list[dict]:
        with self._db() as db:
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
        with self._db() as db:
            people = self._citizens(db)
            bonds = db.execute("SELECT * FROM relationships WHERE bond IS NOT NULL").fetchall()
        return [{"id": c.id, "name": c.name, "generation": c.generation,
                 "parents": [p for p in (c.parent_a, c.parent_b) if p],
                 "children": [k.id for k in people if c.id in (k.parent_a, k.parent_b)],
                 "partners": [{"id": r["a_id"] + r["b_id"] - c.id, "bond": r["bond"]}
                              for r in bonds if c.id in (r["a_id"], r["b_id"])]}
                for c in people]

    def economy(self) -> dict:
        with self._db() as db:
            e = dict(db.execute("SELECT * FROM economy").fetchone())
            alive = [c for c in self._citizens(db) if c.death_day is None]
        jobs = [c.job for c in alive if c.job]
        return e | {"food_price": economy.price(e, len(alive)),
                    "housing_capacity": e["houses"] * economy.PER_HOUSE,
                    "citizen_money": sum(c.money for c in alive),
                    "jobs": {j: jobs.count(j) for j in set(jobs)}}

    def community(self) -> dict:
        with self._db() as db:
            people = self._citizens(db)
            bonds = db.execute("SELECT * FROM relationships").fetchall()
            return dict(db.execute("SELECT * FROM society").fetchone()) | {
                "businesses": [dict(r) for r in db.execute("SELECT * FROM businesses")],
                "friend_groups": society.friend_groups(people, bonds)}

    def save(self, target: str) -> str:
        """Consistent copy of the whole world, even while it is running."""
        src, dst = sqlite3.connect(self.path), sqlite3.connect(target)
        try:
            src.backup(dst)
        finally:
            src.close()
            dst.close()
        return target

    def load(self, source: str) -> None:
        src = sqlite3.connect(source)
        try:
            tables = {r[0] for r in src.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if not {"world", "citizens", "events"} <= tables:
                raise ValueError("not a GENESIS save")
            self.save(self.path + ".before-load")
            dst = sqlite3.connect(self.path)
            try:
                src.backup(dst)
            finally:
                dst.close()
        except sqlite3.DatabaseError:
            raise ValueError("not a GENESIS save")
        finally:
            src.close()
        World(self.path, mortality=self.mortality)  # upgrades older saves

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

    def state(self) -> dict:
        with self._db() as db:
            w = db.execute("SELECT * FROM world").fetchone()
            hour = w["processed_hour"]
            return {"time": clock.calendar(hour), "paused": bool(w["paused"]),
                    "speed": w["speed"],
                    "citizens": [asdict(c) | {"age": c.age(hour // 24), "stage": c.stage(hour // 24)}
                                 for c in self._citizens(db)]}
