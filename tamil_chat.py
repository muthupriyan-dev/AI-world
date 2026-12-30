"""Natural Tamil multi-turn conversation engine (local, deterministic, zero paid API needed).

Stores real multi-turn spoken Tamil dialogues anchored to each citizen's actual
personality traits, relationship bond/stage, shared memories, current activity,
job, needs, season, time of day, and world economy state.
"""
import json
import random

SCHEMA = """
CREATE TABLE IF NOT EXISTS conversations(
 id INTEGER PRIMARY KEY,
 hour INTEGER,
 topic TEXT,
 category TEXT,
 mood INTEGER,
 language TEXT DEFAULT 'ta',
 participant_a INTEGER REFERENCES citizens(id),
 participant_b INTEGER REFERENCES citizens(id),
 context_json TEXT,
 summary TEXT
);
CREATE TABLE IF NOT EXISTS conversation_ai(
 conversation_id INTEGER PRIMARY KEY, provider TEXT, status TEXT, created REAL,
 outcome INTEGER, original_json TEXT
);
CREATE TABLE IF NOT EXISTS conversation_messages(
 id INTEGER PRIMARY KEY,
 conversation_id INTEGER REFERENCES conversations(id),
 speaker_id INTEGER REFERENCES citizens(id),
 turn_order INTEGER,
 text TEXT,
 emotion TEXT,
 timestamp_hour INTEGER
);
CREATE INDEX IF NOT EXISTS conv_by_hour ON conversations(hour DESC, id DESC);
CREATE INDEX IF NOT EXISTS conv_by_pair ON conversations(participant_a, participant_b, hour DESC);
CREATE INDEX IF NOT EXISTS conv_msg_by_conv ON conversation_messages(conversation_id, turn_order);
"""

# Natural Tamil display names for built-in founders, newcomers, and common generated names
TAMIL_NAMES = {
    "Aadhi": "ஆதி",
    "Nila": "நிலா",
    "Selvi": "செல்வி",
    "Karthik": "கார்த்திக்",
    "Anbu": "அன்பு",
    "Divya": "திவ்யா",
    "Malar": "மலர்",
    "Yazhini": "யாழினி",
    "Kayal": "கயல்",
    "Thendral": "தென்றல்",
    "Iniya": "இனியா",
    "Mathi": "மதி",
    "Kavin": "கவின்",
    "Ilan": "இளன்",
    "Maran": "மாறன்",
    "Nilavan": "நிலவன்",
    "Vetri": "வெற்றி",
    "Arul": "அருள்",
}

JOB_TA = {
    "farmer": "விவசாயம்",
    "builder": "கட்டுமானப் பணி",
    "doctor": "மருத்துவப் பணி",
    "teacher": "கற்பித்தல்",
    "scientist": "அறிவியல் ஆராய்ச்சி",
    "engineer": "பொறியியல் பணி",
    "merchant": "வணிகம்",
    "craftsman": "கைவினைப் பணி",
    "researcher": "ஆய்வுப் பணி",
}

JOB_PLACE_TA = {
    "farmer": "தோட்டத்திற்கு",
    "builder": "கட்டுமான இடத்திற்கு",
    "doctor": "மருத்துவமனைக்கு",
    "teacher": "பள்ளிக்கூடத்திற்கு",
    "scientist": "ஆய்வுக்கூடத்திற்கு",
    "engineer": "பட்டறைக்கு",
    "merchant": "சந்தைக்கு",
    "craftsman": "கைவினைப் பட்டறைக்கு",
    "researcher": "ஆராய்ச்சி மையத்திற்கு",
}

SEASON_TA = {
    "Spring": "வசந்த காலம்",
    "Summer": "கோடை காலம்",
    "Autumn": "இலையுதிர் காலம்",
    "Winter": "குளிர்காலம்",
}

TOPIC_TA = {
    "the land around them": "ஊரும் இயற்கையும்",
    "new ideas": "புதிய சிந்தனைகள்",
    "future plans": "எதிர்காலத் திட்டங்கள்",
    "each other's wellbeing": "நலமும் அன்பும்",
    "family": "குடும்ப விஷயங்கள்",
    "work": "வேலை & திறன்",
    "disagreement": "கருத்து வேறுபாடு",
}


def ta_name(name: str) -> str:
    """Convert known citizen names (including numbered names like Mathi-8) into Tamil script."""
    if not name:
        return "நண்பர்"
    if name in TAMIL_NAMES:
        return TAMIL_NAMES[name]
    if "-" in name:
        base, rest = name.split("-", 1)
        if base in TAMIL_NAMES:
            return f"{TAMIL_NAMES[base]}-{rest}"
    return name


def _part_of_day(hour: int) -> str:
    hod = hour % 24
    if 5 <= hod < 11:
        return "காலை"
    if 11 <= hod < 16:
        return "மதியம்"
    if 16 <= hod < 20:
        return "மாலை"
    return "இரவு"


def _is_family(a, b, rel) -> bool:
    if rel and rel.get("bond") in ("married", "partner"):
        return True
    if a.id in (b.parent_a, b.parent_b) or b.id in (a.parent_a, a.parent_b):
        return True
    if a.parent_a and a.parent_a in (b.parent_a, b.parent_b):
        return True
    return False


def _choose_category(a, b, rel, mood: int, topic_key: str, rng: random.Random) -> str:
    if mood < 0:
        return "disagreement"
    if _is_family(a, b, rel):
        return "family" if rng.random() < 0.7 else "general"
    if (a.job or b.job) and (topic_key in ("ambition", "curiosity") or rng.random() < 0.35):
        return "work"
    if rel and (rel.get("affection", 0) >= 30 or rel.get("talks", 0) >= 8):
        return "friends"
    return "general"


def _emotion_for(c, mood: int, category: str) -> str:
    if mood < 0:
        return "tense"
    if category == "family":
        return "warm"
    if c.happiness >= 75:
        return "happy"
    if c.energy < 35:
        return "tired"
    if c.hunger > 65:
        return "hungry"
    if category == "work":
        return "focused"
    return "calm"


DOING_TA = {"eat": "சாப்பிட்டுட்டு இருக்கேன்", "explore": "ஊரைச் சுத்திப் பார்த்துட்டு இருக்கேன்",
            "create": "புதுசா ஒண்ணு செஞ்சுட்டு இருக்கேன்"}


def _state_line(c) -> str:
    """How the citizen really is right now."""
    if c.health < 40:
        return "உடம்பு அவ்வளவா சரியில்ல."
    if c.hunger > 55:
        return "கொஞ்சம் பசியா இருக்கு."
    if c.energy < 35:
        return "ரொம்பச் சோர்வா இருக்கு."
    if c.happiness >= 75:
        return "ரொம்பச் சந்தோஷமா இருக்கேன்."
    return "நல்லாத்தான் இருக்கேன்."


def _build_turns(a, b, hour: int, mood: int, category: str, rel, eco, last, said: set,
                 rng: random.Random) -> list[tuple[int, str, str]]:
    """Question/answer exchanges. Every statement comes from stored state."""
    na, nb = ta_name(a.name), ta_name(b.name)
    bond = (rel or {}).get("bond")
    turns = []

    def pick(*options):  # prefer a line this pair has not used recently
        fresh = [o for o in options if o not in said]
        return rng.choice(fresh or list(options))

    def say(who, text, emotion):
        turns.append((who.id, text, emotion))

    if last and last["mood"] < 0 and mood > 0:  # make up after a quarrel
        say(a, pick(f"{nb}, போன தடவை நமக்குள்ள கொஞ்சம் மனஸ்தாபம் ஆயிடுச்சு. மனசுல வச்சுக்காத.",
                    f"{nb}, அன்னிக்கு நான் பேசினது உனக்கு வருத்தமா இருந்திருந்தா மன்னிச்சிடு."), "warm")
        say(b, pick("பரவாயில்ல, நானும் கொஞ்சம் அவசரப்பட்டுட்டேன்.",
                    "நீயே வந்து பேசினது சந்தோஷம். அதை விட்டுடலாம்."), "warm")
    else:
        hello = {"married": "என் அன்பே", "partner": "என் அன்பே"}.get(bond)
        call = f"{hello}, " if hello else f"{nb}, "
        say(a, pick(call + "எப்படி இருக்க?", call + "இன்னிக்கு எப்படிப் போகுது?",
                    call + "உடம்பும் மனசும் எப்படி இருக்கு?"), _emotion_for(a, mood, category))
        say(b, f"{_state_line(b)} {pick('நீ எப்படி இருக்க?', 'உன் பக்கம் எப்படி?')}",
            _emotion_for(b, mood, category))
        say(a, _state_line(a), _emotion_for(a, mood, category))

    if mood < 0:
        say(a, pick(f"{nb}, ஒரு விஷயத்துல எனக்கு உன் கருத்தோட ஒத்துப்போக முடியல.",
                    f"{nb}, நீ சொல்றத என்னால ஏத்துக்க முடியல."), "tense")
        say(b, pick("என் பக்கத்தையும் கொஞ்சம் கேட்டுட்டுப் பேசு.",
                    "எல்லாரும் ஒரே மாதிரி யோசிக்கணும்னு இல்லையே."), "tense")
        say(a, "சரி, அமைதியா யோசிச்சிட்டு அப்புறம் பேசலாம்." if a.traits["patience"] >= 0.5
            else "இப்போ இதைப் பத்திப் பேச எனக்கு மனசில்ல.", "tense")
        return turns

    if eco and eco.get("food", 0) < 10 * eco.get("pop", 2):
        say(a, "ஊர்ல உணவு இருப்பு குறைஞ்சிட்டு வருது. கவலையா இருக்கு.", "worried")
        say(b, "ஆமா, உணவை வீணாக்காம பாத்துக்கணும்.", "focused")
    elif b.job:
        work = JOB_TA.get(b.job, "வேலை")
        say(a, pick(f"உன் {work} எப்படிப் போகுது?", f"{work} பக்கம் என்ன விசேஷம்?"), "calm")
        skill = b.skills.get(b.job, 0)
        say(b, "இப்போ நல்லாக் கைவந்துடுச்சு." if skill >= 50
            else "இன்னும் கத்துக்கிட்டுத்தான் இருக்கேன்.", "focused")
    else:
        say(a, pick("இப்போ என்ன பண்ணிட்டு இருக்க?", "இன்னிக்கு எப்படிப் பொழுது போகுது?"), "calm")
        say(b, DOING_TA.get(b.activity, "பெருசா ஒண்ணும் இல்ல, சும்மா பேசலாம்னு இருக்கேன்") + ".", "calm")

    if category == "family":
        say(a, pick("நம்ம குடும்பம் ஒண்ணா இருக்கிறதே எனக்குப் பெரிய பலம்.",
                    "எது வந்தாலும் நான் உன் கூட இருக்கேன்."), "warm")
        say(b, pick("எனக்கும் அப்படித்தான் தோணுது.", "அதைக் கேட்கவே நிம்மதியா இருக்கு."), "warm")
    elif (rel or {}).get("affection", 0) >= 30:
        say(a, pick("உன்கிட்ட பேசினா மனசு லேசாயிடுது.", "நீ நல்ல நண்பன்னு எனக்குத் தெரியும்."
                    if b.gender == "male" else "நீ நல்ல தோழின்னு எனக்குத் தெரியும்."), "happy")
        say(b, pick("நானும் அதையே நினைச்சேன்.", "அப்போ அடிக்கடி பேசலாம்."), "happy")
    else:
        say(a, pick("சரி, அப்புறம் பார்க்கலாம்.", "சரி, உடம்பைப் பாத்துக்கோ."), "calm")
        say(b, pick("சரி, போயிட்டு வா.", "நீயும் பாத்துக்கோ."), "calm")
    return turns


def record_conversation(db, a, b, hour: int, topic_key: str, topic: str, mood: int, rel, eco, rng: random.Random) -> int:
    """Create a persistent Tamil multi-turn conversation row and its speaker messages."""
    p_a, p_b = sorted((a.id, b.id))
    prior_talks = (rel or {}).get("talks", 0)
    category = _choose_category(a, b, rel, mood, topic_key, rng)
    last = db.execute("SELECT mood FROM conversations WHERE participant_a=? AND participant_b=? "
                      "ORDER BY hour DESC, id DESC LIMIT 1", (p_a, p_b)).fetchone()
    said = {r[0] for r in db.execute(
        "SELECT text FROM conversation_messages WHERE conversation_id IN (SELECT id FROM conversations "
        "WHERE participant_a=? AND participant_b=? ORDER BY hour DESC, id DESC LIMIT 4)", (p_a, p_b))}
    turns = _build_turns(a, b, hour, mood, category, rel, eco, last, said, rng)

    day = hour // 24
    season = ("Spring", "Summer", "Autumn", "Winter")[(day % 365) * 4 // 365]
    ctx = {
        "season": season,
        "activity_a": a.activity,
        "activity_b": b.activity,
        "job_a": a.job,
        "job_b": b.job,
        "relationship_stage": (rel or {}).get("stage", "acquaintance"),
        "talks_before": prior_talks,
    }
    summary = f"{ta_name(a.name)} மற்றும் {ta_name(b.name)} — {TOPIC_TA.get(topic, topic)}"

    cur = db.execute(
        "INSERT INTO conversations(hour,topic,category,mood,language,participant_a,participant_b,context_json,summary) "
        "VALUES(?,?,?,?,?,?,?,?,?)",
        (hour, topic, category, mood, "ta", p_a, p_b, json.dumps(ctx, ensure_ascii=False), summary),
    )
    conv_id = cur.lastrowid
    for idx, (speaker_id, text, emotion) in enumerate(turns, 1):
        db.execute(
            "INSERT INTO conversation_messages(conversation_id,speaker_id,turn_order,text,emotion,timestamp_hour) "
            "VALUES(?,?,?,?,?,?)",
            (conv_id, speaker_id, idx, text, emotion, hour),
        )
    # Keep database bounded over very long runs (retain latest 1,200 conversations)
    if conv_id % 100 == 0:
        cutoff_row = db.execute(
            "SELECT id FROM conversations ORDER BY id DESC LIMIT 1 OFFSET 1200"
        ).fetchone()
        if cutoff_row:
            cid_cut = cutoff_row[0]
            db.execute("DELETE FROM conversation_messages WHERE conversation_id<=? AND conversation_id NOT IN "
                       "(SELECT conversation_id FROM conversation_ai WHERE status='done')", (cid_cut,))
            db.execute("DELETE FROM conversations WHERE id<=? AND id NOT IN "
                       "(SELECT conversation_id FROM conversation_ai WHERE status='done')", (cid_cut,))
    return conv_id
