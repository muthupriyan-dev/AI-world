"""Citizen memory and rule-based conversations (no LLM needed)."""
import random

import relationships
import tamil_chat

SCHEMA = """
CREATE TABLE IF NOT EXISTS memories(
 id INTEGER PRIMARY KEY, citizen_id INTEGER REFERENCES citizens(id),
 about_id INTEGER REFERENCES citizens(id), hour INTEGER, kind TEXT,
 topic TEXT, mood INTEGER, importance INTEGER, text TEXT);
CREATE INDEX IF NOT EXISTS memories_by_pair ON memories(citizen_id, about_id, topic, hour)
"""
TOPICS = {"curiosity": "the land around them", "creativity": "new ideas",
          "ambition": "future plans", "kindness": "each other's wellbeing"}
SHORT_HOURS = 3 * 24
LONG_LIMIT = 200


def remember(db, cid, about, hour, kind, topic, mood, importance, text):
    db.execute("INSERT INTO memories(citizen_id,about_id,hour,kind,topic,mood,importance,text) "
               "VALUES(?,?,?,?,?,?,?,?)",
               (cid, about, hour, kind, topic, mood, importance, text))


def converse(db, a, b, hour: int, rng: random.Random, eco: dict | None = None) -> None:
    topic_key = rng.choices(list(TOPICS), [a.traits[k] + b.traits[k] for k in TOPICS])[0]
    topic = TOPICS[topic_key]
    warmth = (a.traits["kindness"] + b.traits["kindness"] + b.traits["patience"]) / 3
    moods = []
    for me, other in ((a, b), (b, a)):
        last = db.execute("SELECT mood FROM memories WHERE citizen_id=? AND about_id=? "
                          "AND topic=? ORDER BY hour DESC, id DESC LIMIT 1",
                          (me.id, other.id, topic)).fetchone()
        bias = 0.1 * last["mood"] if last else 0.0  # the past colours the present
        mood = 1 if rng.random() < warmth + bias else -1
        first = db.execute("SELECT 1 FROM memories WHERE citizen_id=? AND about_id=?",
                           (me.id, other.id)).fetchone() is None
        moods.append(mood)
        verb = "enjoyed" if mood > 0 else "disagreed while"
        again = " again" if last else ""
        remember(db, me.id, other.id, hour, "long" if first else "short", topic, mood,
                 3 if first else 1, f"I {verb} talking with {other.name} about {topic}{again}.")
        me.happiness = max(0.0, min(100.0, me.happiness + 2 * mood))

    relationships.after_talk(db, a, b, sum(moods) >= 0, hour)

    # Record natural multi-turn Tamil transcript using an isolated deterministic RNG
    # so existing memory RNG consumption remains completely unchanged.
    p_a, p_b = sorted((a.id, b.id))
    rel_row = db.execute("SELECT * FROM relationships WHERE a_id=? AND b_id=?", (p_a, p_b)).fetchone()
    rel = (dict(rel_row) | {"stage": relationships.stage(rel_row)}) if rel_row else None
    talk_mood = 1 if sum(moods) >= 0 else -1
    ta_rng = random.Random(f"ta:{hour}:{a.id}:{b.id}:{topic_key}")
    tamil_chat.record_conversation(db, a, b, hour, topic_key, topic, talk_mood, rel, eco, ta_rng)


def consolidate(db, cid: int, hour: int) -> None:
    """End of day: summarise old short-term memories, then forget them."""
    cutoff = hour - SHORT_HOURS
    rows = db.execute("SELECT about_id, topic, COUNT(*) n, SUM(mood) m FROM memories "
                      "WHERE citizen_id=? AND kind='short' AND hour<? "
                      "GROUP BY about_id, topic ORDER BY about_id, topic", (cid, cutoff)).fetchall()
    for r in rows:
        mood = 1 if r["m"] >= 0 else -1
        remember(db, cid, r["about_id"], cutoff, "long", r["topic"], mood, 2,
                 f"Talked {r['n']} time(s) about {r['topic']}; mostly "
                 f"{'good' if mood > 0 else 'tense'}.")
    db.execute("DELETE FROM memories WHERE citizen_id=? AND kind='short' AND hour<?", (cid, cutoff))
    db.execute("DELETE FROM memories WHERE id IN (SELECT id FROM memories WHERE citizen_id=? "
               "AND kind='long' ORDER BY importance DESC, hour DESC, id DESC LIMIT -1 OFFSET ?)",
               (cid, LONG_LIMIT))
