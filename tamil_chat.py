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


def _build_turns(a, b, hour: int, topic: str, category: str, mood: int, rel, eco, prior_talks: int, rng: random.Random) -> list[tuple[int, str, str]]:
    """Build 3-5 context-aware spoken Tamil dialogue turns."""
    na, nb = ta_name(a.name), ta_name(b.name)
    hod = hour % 24
    day = hour // 24
    season = ("Spring", "Summer", "Autumn", "Winter")[(day % 365) * 4 // 365]
    season_ta = SEASON_TA[season]
    pod = _part_of_day(hour)
    job_a = JOB_TA.get(a.job, "தினசரிப் பணிகள்")
    job_b = JOB_TA.get(b.job, "தினசரிப் பணிகள்")
    place_a = JOB_PLACE_TA.get(a.job, "ஊர் மைதானத்திற்கு")
    place_b = JOB_PLACE_TA.get(b.job, "தோட்டத்திற்கு")
    food_val = round(eco["food"]) if eco else 100
    low_food = eco is not None and food_val < 20 * max(1, (eco.get("pop", 2)))
    skill_a = round(a.skills.get(a.job, 0)) if a.job else 0

    emo_a = _emotion_for(a, mood, category)
    emo_b = _emotion_for(b, mood, category)

    # Opening greeting tailored by relationship & time of day
    if category == "disagreement":
        openings = [
            f"{nb}, நாம கொஞ்சம் வெளிப்படையா பேசணும். {TOPIC_TA.get(topic, 'இந்த விஷயம்')} பத்தி எனக்கு வேற கருத்து இருக்கு.",
            f"இப்போ என்னால இத அப்படியே விட்டுட்டுப் போக முடியல {nb}. நாம எடுத்த முடிவு சரியில்லன்னு தோணுது.",
            f"{nb}, உன்னோட அணுகுமுறையில எனக்கு ஒரு சின்ன வருத்தம் இருக்கு. கொஞ்சம் கேட்கிறியா?",
        ]
        replies = [
            f"{na}, நானும் அதத்தான் யோசிச்சிட்டு இருந்தேன். ஆனா என் பக்கமும் நியாயம் இருக்குல்ல?",
            f"நீ கோபமா பேசற மாதிரி இருக்கு {na}. நான் வேணும்னே அப்படி செய்யல, சூழ்நிலை அப்படி ஆகிடுச்சு.",
            f"எனக்கு புரியுது, ஆனா உடனே என் மேல தப்பு சொல்றது சரியில்ல {na}.",
        ]
        follow_a = [
            f"சரி, நம்ம ரெண்டு பேருக்கும் இடையில புரிதல் குறைஞ்சிருச்சு போல. அப்புறம் அமைதியா பேசுவோம்." if a.traits["patience"] >= 0.5 else f"இப்போ பேசிப் பயனில்லை {nb}. கொஞ்ச நேரம் கழிச்சு பார்க்கலாம்.",
            f"நாம ரெண்டு பேரும் ஒரே ஊர்ல தான் வாழறோம். பொறுமையா யோசிச்சுப் பார்.",
        ]
        follow_b = [
            f"சரி {na}, நானும் இதைப் பத்தி மறுபடியும் யோசிச்சுப் பார்க்கிறேன்.",
            f"அமைதியான மனதோட அடுத்த தடவை சந்திக்கும்போது பேசுவோம்.",
        ]
        turns = [
            (a.id, rng.choice(openings), "tense"),
            (b.id, rng.choice(replies), "tense"),
            (a.id, rng.choice(follow_a), "calm" if a.traits["patience"] > 0.65 else "tense"),
            (b.id, rng.choice(follow_b), "calm"),
        ]
        return turns

    if category == "family":
        bond = (rel or {}).get("bond")
        if bond in ("married", "partner"):
            greetings = [
                f"வணக்கம் {nb}! இந்த {pod} நேரம் உன்னோட பேசுறது ரொம்ப நிம்மதியா இருக்கு.",
                f"எப்படி இருக்க {nb}? இன்று {season_ta} காற்று ரொம்ப இதமா வீசுது இல்லையா?",
                f"{nb}, வேலை எல்லாம் எப்படிப் போகுது? சோர்வா தெரியற மாதிரி இருக்கு.",
            ]
        else:
            greetings = [
                f"அன்பான {nb}, இன்று எப்படிப் போகுது உனக்கு?",
                f"நம் குடும்பம் நல்லபடியா வளர்ந்து வரது பார்த்தா ரொம்ப சந்தோஷமா இருக்கு {nb}!",
            ]
        mood_line_b = (
            f"நான் நல்லா இருக்கேன் {na}. இப்போ {place_b} போலாம்னு நினைக்கிறேன்."
            if b.energy >= 40
            else f"கொஞ்சம் சோர்வா இருக்கு {na}, ஆனா உன்னப் பார்த்ததும் மனசு லேசாயிடுச்சு."
        )
        food_line = (
            f"நம்ம ஊர்ல உணவு கொஞ்சம் குறைவா இருக்கு ({food_val}). இன்னைக்கு கவனமா திட்டமிடணும்."
            if low_food
            else f"வீடும் குடும்பமும் பாதுகாப்பா இருக்கு. சேர்ந்து சமைச்சு சாப்பிடலாம்."
        )
        closing_b = rng.choice([
            f"சரி {na}, நானும் உன்னுடன் வரேன். சேர்ந்திருந்தா எல்லா வேலையும் எளிதா முடிஞ்சிடும்.",
            f"ரொம்ப நன்றி {na}! இந்த மாதிரி பேச்சுதான் நமக்குப் பெரிய பலம்.",
            f"கண்டிப்பா! {pod} நேரத்துல மறுபடியும் ஊர் மைதானத்தில் சந்திப்போம்.",
        ])
        turns = [
            (a.id, rng.choice(greetings), emo_a),
            (b.id, mood_line_b, emo_b),
            (a.id, food_line, "warm"),
            (b.id, closing_b, "happy"),
        ]
        return turns

    if category == "work":
        open_lines = [
            f"வணக்கம் {nb}! நான் இன்னைக்கு {job_a} பக்கம் கவனம் செலுத்திட்டிருக்கேன். உனக்கு எப்படிப் போகுது?",
            f"{nb}, {season_ta} நேரத்துல {job_a} வேலை கொஞ்சம் அதிகமாயிடுச்சு. உன்னோட {job_b} எப்படி இருக்கு?",
            f"காலை வணக்கம் {nb}! என் திறன் இப்போ {skill_a}% அளவுக்கு வளர்ந்திருக்குன்னு நினைக்கிறேன்." if hod < 12 and a.job else f"{nb}, நம்ம ஊர் முன்னேற்றத்துக்கு இன்னும் என்ன பண்ணலாம்?",
        ]
        reply_b = [
            f"நல்ல முயற்சி {na}! நானும் {job_b} பண்ணிட்டு தான் இருக்கேன். எல்லாரும் சேர்ந்தா ஊர் வேகமா வளரும்.",
            f"ஆமா {na}, இந்த {season_ta} நேரத்துல வேலை கொஞ்சம் சவாலா இருக்கு. ஆனா தொடர்ந்து கத்துக்கிட்டா எளிதாகும்.",
            f"நானும் {place_b} போற வழியில தான் இருந்தேன் {na}. {job_b} விஷயமா நிறைய திட்டம் வச்சிருக்கேன்.",
        ]
        idea_a = (
            f"உணவு இருப்பு {food_val} தான் இருக்கு. விவசாயத்துக்கு அதிக ஆதரவு கொடுக்கணும்!"
            if low_food
            else (
                f"எனக்கு புதிய வழிகள்ல யோசிச்சு வேலை செய்யறது பிடிக்கும். இன்னும் சில திறன்களை வளர்த்துக்கப் போறேன்."
                if a.traits["creativity"] >= 0.55 or a.traits["intelligence"] >= 0.55
                else f"நேரத்துக்கு முடிச்சு அடுத்த பணியை தொடங்கலாம்னு இருக்கேன்."
            )
        )
        reply_b2 = rng.choice([
            f"அருமையான யோசனை {na}! அடுத்த சந்திப்புல இன்னும் விரிவா பேசலாம்.",
            f"சரி {na}, நானும் உன்னுடன் இணைஞ்சு உதவி செய்யத் தயார்.",
            f"நிச்சயமா! தொடர்ந்து நல்லா முயற்சி பண்ணுவோம்.",
        ])
        turns = [
            (a.id, rng.choice(open_lines), "focused"),
            (b.id, rng.choice(reply_b), emo_b),
            (a.id, idea_a, "focused" if a.traits["ambition"] >= 0.5 else "calm"),
            (b.id, reply_b2, "happy"),
        ]
        if a.traits["extroversion"] > 0.65 and rng.random() < 0.5:
            turns.append((a.id, f"நல்லது {nb}, உன்னோட பேசினதும் புது உற்சாகம் வந்திடுச்சு!", "happy"))
        return turns

    # Friends / General natural spoken Tamil
    if prior_talks > 5:
        openings = [
            f"வணக்கம் {nb}! மறுபடியும் உன்னப் பார்க்கிறது ரொம்ப சந்தோஷமா இருக்கு. இன்று எப்படி இருக்கிறாய்?",
            f"அட {nb}! இந்த {pod} நேரத்துல உன்னோடு பேசணும்னுதான் நினைச்சேன். எல்லாம் நல்லா இருக்கா?",
            f"{nb}, நாம ஏற்கனவே நிறைய தடவை பேசியிருக்கோம். இன்று {season_ta} வானிலை ரொம்ப அழகா இருக்கு இல்லையா?",
        ]
    else:
        openings = [
            f"வணக்கம் {nb}! இன்று எப்படி இருக்கிறாய்?",
            f"நல்ல {pod} {nb}! நீ இந்தப் பக்கம் வந்திருக்கிறாய், எல்லாம் நலமா?",
            f"வணக்கம் {nb}, கொஞ்ச நேரம் நின்று பேசலாமா? ஊர்ல புதுசு புதுசா விஷயங்கள் நடக்குது.",
        ]

    replies_mid = [
        f"நான் நன்றாக இருக்கிறேன் {na}! இன்று {place_b} செல்லலாம் என்று நினைக்கிறேன்.",
        f"நல்லா இருக்கேன் {na}, கொஞ்சம் பசியா இருக்கு; சீக்கிரம் சாப்பிடப் போகணும்." if b.hunger > 55 else f"எல்லாம் நலம் {na}! இன்று மனசு ரொம்ப அமைதியா இருக்கு.",
        f"இன்று கொஞ்சம் வேகமா நாள் போகுது {na}. ஆனா உன்னோட பேசறதுக்கு நேரம் கிடைச்சது நல்லா இருக்கு.",
    ]

    topic_lines = {
        "the land around them": f"இந்த {season_ta} காலத்துல ஆற்றங்கரையும் தோட்டமும் பசுமையா இருக்குல்ல {nb}? நடந்து போகவே பிடிக்குது.",
        "new ideas": f"நம்ம ஊரை இன்னும் அழகாக்க எனக்கு சில புதிய யோசனைகள் இருக்கு {nb}. எல்லாரும் சேர்ந்து செஞ்சா நல்லா இருக்கும்.",
        "future plans": f"எதிர்காலத்துல நம்ம சமூகத்தில் இன்னும் நிறைய வீடுகளும் பள்ளிக்கூடமும் வளரும்னு எனக்கு நம்பிக்கை இருக்கு.",
        "each other's wellbeing": f"நீ நல்லா சாப்பிட்டு ஓய்வெடுக்க மறந்துடாத {nb}. உடல் நலம்தான் எல்லாத்துக்கும் முக்கியம்.",
    }
    line_a2 = topic_lines.get(topic, f"இன்று உன்னுடன் பேசுவது ரொம்ப நல்ல அனுபவமா இருக்கு {nb}.")
    closing_b = rng.choice([
        f"நானும் உன்னுடன் வருகிறேன் {na}. அங்கே நிறைய வேலை இருக்கிறது!",
        f"கண்டிப்பா {na}, நீ சொல்றது ரொம்ப சரி. அப்புறம் மறுபடியும் சந்திப்போம்!",
        f"ஆமா {na}, நம்ம ஊர்ல இப்படி ஒற்றுமையா இருப்பதுதான் பெருமை.",
        f"சரி {na}, நல்லா பாத்துக்கோ. அடுத்த {pod} நேரத்துல பேசலாம்!",
    ])
    turns = [
        (a.id, rng.choice(openings), emo_a),
        (b.id, rng.choice(replies_mid), emo_b),
        (a.id, line_a2, "happy" if mood > 0 else "calm"),
        (b.id, closing_b, "happy"),
    ]
    if b.traits["curiosity"] > 0.65 and rng.random() < 0.45:
        turns.append((a.id, f"நிச்சயமா {nb}, நீ கேட்டதை மனசுல வச்சிருக்கேன். கூடிய சீக்கிரம் சேர்ந்து செய்வோம்!", "warm"))
    return turns


def record_conversation(db, a, b, hour: int, topic_key: str, topic: str, mood: int, rel, eco, rng: random.Random) -> int:
    """Create a persistent Tamil multi-turn conversation row and its speaker messages."""
    p_a, p_b = sorted((a.id, b.id))
    prior_talks = (rel or {}).get("talks", 0)
    category = _choose_category(a, b, rel, mood, topic_key, rng)
    turns = _build_turns(a, b, hour, topic, category, mood, rel, eco, prior_talks, rng)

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
            db.execute("DELETE FROM conversation_messages WHERE conversation_id<=?", (cid_cut,))
            db.execute("DELETE FROM conversations WHERE id<=?", (cid_cut,))
    return conv_id
