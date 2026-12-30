"""Where each citizen is. The server decides; the 3D world only draws it."""
WORKPLACES = {"farmer": "farm", "builder": "workshop", "craftsman": "workshop", "engineer": "workshop",
              "doctor": "clinic", "merchant": "market", "teacher": "school", "scientist": "school",
              "researcher": "school"}


def place_of(activity: str, job: str | None, hour: int) -> str:
    if activity in ("sleep", "eat"):
        return "home"
    if activity == "work":
        return WORKPLACES.get(job, "plaza")
    if activity == "study":
        return "school"
    if activity == "create":
        return "workshop"
    if activity == "explore":
        return "outskirts"
    return "river" if (hour // 24) % 2 else "plaza"  # where the village gathers that day
