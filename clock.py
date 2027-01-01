"""World clock. Rule: 1 real week = 1 sim year (365 days) at speed 1."""
WEEK_S = 7 * 24 * 3600
HOURS_PER_YEAR = 365 * 24
SEASONS = ("Spring", "Summer", "Autumn", "Winter")


def world_seconds(anchor_real: float, anchor_world: float, speed: float,
                  paused: bool, now: float) -> float:
    if paused:
        return anchor_world
    return anchor_world + max(0.0, now - anchor_real) * speed


def sim_hour(ws: float) -> int:
    return int(ws * HOURS_PER_YEAR // WEEK_S)


def sim_hour_float(ws: float) -> float:
    return float(ws * HOURS_PER_YEAR / WEEK_S)


def calendar(hour: int, hour_float: float | None = None) -> dict:
    day, hod = divmod(hour, 24)
    year, doy = divmod(day, 365)
    hf = float(hod) if hour_float is None else max(0.0, min(23.9999, hour_float % 24.0))
    return {"year": year + 1, "day": doy + 1, "hour": hod, "hour_float": round(hf, 4),
            "season": SEASONS[doy * 4 // 365], "is_night": hod < 6 or hod >= 19}
