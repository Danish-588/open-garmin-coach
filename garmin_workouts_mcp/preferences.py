"""Local athlete preferences and AI provider configuration store.

Stores training preferences (long-run rules, easy-run caps, fixed weekly
commitments, travel blocks, multi-race A/B/C calendar, target mode, units)
in ``~/.open-garmin-coach/preferences.json`` so the local web app, the
deterministic planner, the in-app AI coach, and MCP clients all respect the
exact same athlete constraints.

API keys for optional in-app AI coaching are stored separately in
``~/.open-garmin-coach/ai_config.json`` with ``0600`` file permissions and are
never exposed in full to the browser or committed to git.
"""

from __future__ import annotations

import copy
import json
import os
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

DAY_NAMES = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
VALID_UNITS = {"km", "mi"}
VALID_TARGET_MODES = {"pace", "hr"}
VALID_TERRAINS = {"road", "trail", "mixed", "track", "treadmill"}
VALID_PRIORITIES = {"A", "B", "C"}
VALID_EXISTING_POLICIES = {"keep", "replace"}
VALID_AI_PROVIDERS = {"gemini", "anthropic", "openai"}

DEFAULT_PREFERENCES: dict[str, Any] = {
    "onboarding_completed": False,
    "units": "km",
    "target_mode": "pace",
    "philosophy": "daniels",
    "max_sessions_per_week": 5,
    "max_quality_per_week": 2,
    "no_back_to_back_hard": True,
    "warmup_minutes": 10,
    "cooldown_minutes": 10,
    "long_run": {
        "preferred_days": ["sun"],
        "max_minutes": 120,
        "terrain": "road",
    },
    "easy_run": {
        "preferred_days": ["wed", "sat"],
        "typical_minutes": 45,
        "pace_cap_min_per_km": None,
        "hr_cap_bpm": None,
    },
    "quality_days": ["tue", "thu"],
    "day_caps": {
        "mon": 0,
        "tue": 60,
        "wed": 45,
        "thu": 60,
        "fri": 0,
        "sat": 50,
        "sun": 120,
    },
    "commitments": [],
    "travel_ranges": [],
    "races": [],
    "existing_workouts_policy": "keep",
    "notes": "",
}


def get_config_dir() -> Path:
    """Return the local config directory (defaults to ``~/.open-garmin-coach``)."""
    override = os.environ.get("OPEN_GARMIN_COACH_HOME")
    if override:
        return Path(override).expanduser()
    return Path.home() / ".open-garmin-coach"


def _preferences_path() -> Path:
    return get_config_dir() / "preferences.json"


def _ai_config_path() -> Path:
    return get_config_dir() / "ai_config.json"


def _clean_days(days: Any, fallback: list[str]) -> list[str]:
    if not isinstance(days, list):
        return list(fallback)
    out: list[str] = []
    for d in days:
        key = str(d).strip().lower()[:3]
        if key in DAY_NAMES and key not in out:
            out.append(key)
    return out


def _clamp_int(val: Any, lo: int, hi: int, default: int) -> int:
    try:
        n = int(val)
    except (TypeError, ValueError):
        return default
    return max(lo, min(hi, n))


def _opt_float(val: Any, lo: float, hi: float) -> float | None:
    if val is None or val == "":
        return None
    try:
        f = float(val)
    except (TypeError, ValueError):
        return None
    if not (lo <= f <= hi):
        return None
    return round(f, 2)


def _opt_int(val: Any, lo: int, hi: int) -> int | None:
    if val is None or val == "":
        return None
    try:
        n = int(val)
    except (TypeError, ValueError):
        return None
    if not (lo <= n <= hi):
        return None
    return n


def _valid_iso_date(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    text = value.strip()
    try:
        datetime.strptime(text, "%Y-%m-%d")
        return text
    except ValueError:
        return None


def normalize_preferences(raw: dict[str, Any] | None) -> dict[str, Any]:
    """Merge partial user input onto defaults with strict sanitization."""
    prefs = copy.deepcopy(DEFAULT_PREFERENCES)
    if not isinstance(raw, dict):
        return prefs

    prefs["onboarding_completed"] = bool(raw.get("onboarding_completed", prefs["onboarding_completed"]))

    units = str(raw.get("units", prefs["units"])).strip().lower()
    prefs["units"] = units if units in VALID_UNITS else "km"

    target_mode = str(raw.get("target_mode", prefs["target_mode"])).strip().lower()
    prefs["target_mode"] = target_mode if target_mode in VALID_TARGET_MODES else "pace"

    phil = str(raw.get("philosophy", prefs["philosophy"])).strip().lower()
    valid_phils = {"daniels", "pfitzinger", "higdon", "polarized", "hansons", "norwegian", "trail"}
    prefs["philosophy"] = phil if phil in valid_phils else "daniels"

    prefs["max_sessions_per_week"] = _clamp_int(
        raw.get("max_sessions_per_week"), 1, 7, prefs["max_sessions_per_week"]
    )
    prefs["max_quality_per_week"] = _clamp_int(
        raw.get("max_quality_per_week"), 0, 4, prefs["max_quality_per_week"]
    )
    prefs["no_back_to_back_hard"] = bool(raw.get("no_back_to_back_hard", True))
    prefs["warmup_minutes"] = _clamp_int(raw.get("warmup_minutes"), 0, 30, prefs["warmup_minutes"])
    prefs["cooldown_minutes"] = _clamp_int(raw.get("cooldown_minutes"), 0, 30, prefs["cooldown_minutes"])

    # Long run
    lr_raw = raw.get("long_run") if isinstance(raw.get("long_run"), dict) else {}
    lr_days = _clean_days(lr_raw.get("preferred_days"), prefs["long_run"]["preferred_days"])
    lr_terrain = str(lr_raw.get("terrain", prefs["long_run"]["terrain"])).strip().lower()
    prefs["long_run"] = {
        "preferred_days": lr_days or ["sun"],
        "max_minutes": _clamp_int(lr_raw.get("max_minutes"), 30, 360, prefs["long_run"]["max_minutes"]),
        "terrain": lr_terrain if lr_terrain in VALID_TERRAINS else "road",
    }

    # Easy run
    er_raw = raw.get("easy_run") if isinstance(raw.get("easy_run"), dict) else {}
    er_days = _clean_days(er_raw.get("preferred_days"), prefs["easy_run"]["preferred_days"])
    prefs["easy_run"] = {
        "preferred_days": er_days,
        "typical_minutes": _clamp_int(
            er_raw.get("typical_minutes"), 15, 180, prefs["easy_run"]["typical_minutes"]
        ),
        "pace_cap_min_per_km": _opt_float(er_raw.get("pace_cap_min_per_km"), 3.0, 12.0),
        "hr_cap_bpm": _opt_int(er_raw.get("hr_cap_bpm"), 90, 210),
    }

    # Quality days
    if "quality_days" in raw:
        prefs["quality_days"] = _clean_days(raw.get("quality_days"), [])

    # Per-day time caps
    caps_raw = raw.get("day_caps") if isinstance(raw.get("day_caps"), dict) else {}
    day_caps: dict[str, int] = {}
    for d in DAY_NAMES:
        day_caps[d] = _clamp_int(caps_raw.get(d, prefs["day_caps"][d]), 0, 360, prefs["day_caps"][d])
    prefs["day_caps"] = day_caps

    # Fixed commitments (gym, sports, blocked days, time windows)
    commitments: list[dict[str, Any]] = []
    if isinstance(raw.get("commitments"), list):
        for idx, item in enumerate(raw["commitments"][:25]):
            if not isinstance(item, dict):
                continue
            label = str(item.get("label") or "").strip()[:60]
            days = _clean_days(item.get("days"), [])
            if not label or not days:
                continue
            ctype = str(item.get("type", "blocked")).strip().lower()
            if ctype not in {"blocked", "cross", "time_limit"}:
                ctype = "blocked"
            commitments.append({
                "id": str(item.get("id") or f"c-{idx + 1}")[:32],
                "label": label,
                "days": days,
                "type": ctype,
                "time_window": str(item.get("time_window") or "").strip()[:40],
                "max_run_minutes": _opt_int(item.get("max_run_minutes"), 0, 180),
            })
    prefs["commitments"] = commitments

    # Travel / blackout date ranges
    travel: list[dict[str, Any]] = []
    if isinstance(raw.get("travel_ranges"), list):
        for idx, item in enumerate(raw["travel_ranges"][:30]):
            if not isinstance(item, dict):
                continue
            start_s = _valid_iso_date(item.get("start"))
            end_s = _valid_iso_date(item.get("end")) or start_s
            if not start_s or not end_s:
                continue
            if end_s < start_s:
                start_s, end_s = end_s, start_s
            mode = str(item.get("mode", "blocked")).strip().lower()
            if mode not in {"blocked", "easy_only"}:
                mode = "blocked"
            travel.append({
                "id": str(item.get("id") or f"t-{idx + 1}")[:32],
                "label": str(item.get("label") or "Travel").strip()[:60],
                "start": start_s,
                "end": end_s,
                "mode": mode,
            })
    prefs["travel_ranges"] = travel

    # Races (A/B/C priority)
    races: list[dict[str, Any]] = []
    if isinstance(raw.get("races"), list):
        for idx, item in enumerate(raw["races"][:15]):
            if not isinstance(item, dict):
                continue
            rdate = _valid_iso_date(item.get("date"))
            if not rdate:
                continue
            name = str(item.get("name") or "Target Race").strip()[:80]
            dist = str(item.get("distance") or "half").strip().lower()
            prio = str(item.get("priority") or "A").strip().upper()
            if prio not in VALID_PRIORITIES:
                prio = "B"
            races.append({
                "id": str(item.get("id") or f"r-{idx + 1}")[:32],
                "name": name,
                "date": rdate,
                "distance": dist,
                "goal_time": str(item.get("goal_time") or "").strip()[:16],
                "priority": prio,
            })
    races.sort(key=lambda r: r["date"])
    prefs["races"] = races

    policy = str(raw.get("existing_workouts_policy", prefs["existing_workouts_policy"])).strip().lower()
    prefs["existing_workouts_policy"] = policy if policy in VALID_EXISTING_POLICIES else "keep"

    prefs["notes"] = str(raw.get("notes") or "").strip()[:1000]
    return prefs


def load_preferences() -> dict[str, Any]:
    """Load saved preferences from disk, falling back to defaults."""
    path = _preferences_path()
    if not path.exists():
        return copy.deepcopy(DEFAULT_PREFERENCES)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return copy.deepcopy(DEFAULT_PREFERENCES)
    return normalize_preferences(data)


def save_preferences(raw: dict[str, Any]) -> dict[str, Any]:
    """Validate, normalize, and persist preferences locally."""
    prefs = normalize_preferences(raw)
    path = _preferences_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(prefs, indent=2) + "\n", encoding="utf-8")
    return prefs


def expand_travel_dates(travel_ranges: list[dict[str, Any]]) -> tuple[set[str], set[str]]:
    """Expand travel ranges into ``(blocked_dates, easy_only_dates)`` ISO sets."""
    blocked: set[str] = set()
    easy_only: set[str] = set()
    for item in travel_ranges or []:
        start_s = _valid_iso_date(item.get("start"))
        end_s = _valid_iso_date(item.get("end")) or start_s
        if not start_s or not end_s:
            continue
        cur = datetime.strptime(start_s, "%Y-%m-%d").date()
        end = datetime.strptime(end_s, "%Y-%m-%d").date()
        mode = item.get("mode", "blocked")
        # Guard against absurd multi-year ranges
        steps = 0
        while cur <= end and steps < 366:
            iso = cur.isoformat()
            if mode == "easy_only":
                easy_only.add(iso)
            else:
                blocked.add(iso)
            cur += timedelta(days=1)
            steps += 1
    return blocked, easy_only


def derive_weekly_availability(prefs: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Convert athlete preferences + commitments into a Mon-Sun availability map."""
    p = normalize_preferences(prefs)
    caps = p["day_caps"]
    blocked_days: set[str] = set()
    cross_days: set[str] = set()
    cap_overrides: dict[str, int] = {}

    for c in p["commitments"]:
        for d in c["days"]:
            if c["type"] == "blocked":
                blocked_days.add(d)
            elif c["type"] == "cross":
                cross_days.add(d)
            elif c["type"] == "time_limit" and c.get("max_run_minutes") is not None:
                prev = cap_overrides.get(d, caps[d])
                cap_overrides[d] = min(prev, c["max_run_minutes"])

    schedule: dict[str, dict[str, Any]] = {}
    for d in DAY_NAMES:
        schedule[d] = {"slot": "off", "max_minutes": 0}

    # Assign long run day (first preferred day that isn't blocked)
    long_day: str | None = None
    for d in p["long_run"]["preferred_days"]:
        if d not in blocked_days:
            long_day = d
            break
    if long_day:
        cap = cap_overrides.get(long_day, caps.get(long_day) or p["long_run"]["max_minutes"])
        cap = max(30, min(p["long_run"]["max_minutes"], cap or p["long_run"]["max_minutes"]))
        schedule[long_day] = {"slot": "long", "max_minutes": cap}

    # Assign quality days (respecting max_quality_per_week and no_back_to_back_hard)
    quality_assigned: list[int] = []
    long_idx = DAY_NAMES.index(long_day) if long_day else -10
    for d in p["quality_days"]:
        if len(quality_assigned) >= p["max_quality_per_week"]:
            break
        if d in blocked_days or d == long_day:
            continue
        idx = DAY_NAMES.index(d)
        if p["no_back_to_back_hard"]:
            too_close_long = abs(idx - long_idx) in (1, 6)
            too_close_q = any(abs(idx - q) in (1, 6) for q in quality_assigned)
            if too_close_long or too_close_q:
                continue
        cap = cap_overrides.get(d, caps.get(d) or 60)
        if cap < 20:
            cap = 45
        schedule[d] = {"slot": "quality", "max_minutes": cap}
        quality_assigned.append(idx)

    # Assign easy days
    for d in p["easy_run"]["preferred_days"]:
        if d in blocked_days or schedule[d]["slot"] != "off":
            continue
        cap = cap_overrides.get(d, caps.get(d) or p["easy_run"]["typical_minutes"])
        if cap < 15:
            cap = p["easy_run"]["typical_minutes"]
        schedule[d] = {"slot": "easy", "max_minutes": min(cap, max(30, p["easy_run"]["typical_minutes"] + 15))}

    # Fill additional open days with easy runs if user has day_caps > 0 and under max_sessions_per_week
    def _run_count() -> int:
        return sum(1 for v in schedule.values() if v["slot"] in {"easy", "quality", "long"})

    for d in DAY_NAMES:
        if _run_count() >= p["max_sessions_per_week"]:
            break
        if d in blocked_days or d in cross_days or schedule[d]["slot"] != "off":
            continue
        if caps.get(d, 0) >= 20:
            cap = cap_overrides.get(d, caps[d])
            if cap >= 20:
                schedule[d] = {"slot": "easy", "max_minutes": min(cap, p["easy_run"]["typical_minutes"])}

    # Trim easy days first if total running sessions exceed max_sessions_per_week
    while _run_count() > p["max_sessions_per_week"]:
        easy_days = [d for d in reversed(DAY_NAMES) if schedule[d]["slot"] == "easy"]
        if easy_days:
            schedule[easy_days[0]] = {"slot": "off", "max_minutes": 0}
        else:
            q_days = [d for d in reversed(DAY_NAMES) if schedule[d]["slot"] == "quality"]
            if q_days:
                schedule[q_days[0]] = {"slot": "off", "max_minutes": 0}
            else:
                break

    # Add cross-training commitments on remaining non-running days
    for d in cross_days:
        if schedule[d]["slot"] == "off":
            schedule[d] = {"slot": "cross", "max_minutes": 45}

    # Ensure at least one running day exists
    if _run_count() == 0:
        fallback_day = next((d for d in DAY_NAMES if d not in blocked_days), "sun")
        schedule[fallback_day] = {"slot": "easy", "max_minutes": p["easy_run"]["typical_minutes"]}

    return schedule


def get_primary_race(prefs: dict[str, Any], today: date | None = None) -> dict[str, Any] | None:
    """Return the next upcoming A-priority race (or next race overall if no A-race)."""
    ref = today or date.today()
    iso_ref = ref.isoformat()
    upcoming = [r for r in prefs.get("races", []) if r.get("date", "") >= iso_ref]
    if not upcoming:
        return None
    a_races = [r for r in upcoming if r.get("priority") == "A"]
    return a_races[0] if a_races else upcoming[0]


# ---- Local-only AI configuration (0600 permissions) ----

def load_ai_config() -> dict[str, Any]:
    """Load local AI provider configuration (internal use only)."""
    path = _ai_config_path()
    if not path.exists():
        return {"provider": "gemini", "model": "gemini-2.5-flash", "api_key": ""}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {"provider": "gemini", "model": "gemini-2.5-flash", "api_key": ""}
    provider = str(data.get("provider", "gemini")).strip().lower()
    if provider not in VALID_AI_PROVIDERS:
        provider = "gemini"
    default_models = {
        "gemini": "gemini-2.5-flash",
        "anthropic": "claude-sonnet-4-20250514",
        "openai": "gpt-4o-mini",
    }
    return {
        "provider": provider,
        "model": str(data.get("model") or default_models[provider]).strip(),
        "api_key": str(data.get("api_key") or "").strip(),
    }


def save_ai_config(*, provider: str, api_key: str | None = None, model: str | None = None) -> dict[str, Any]:
    """Save AI provider config with 0600 permissions. Keeps existing key if api_key is None."""
    existing = load_ai_config()
    prov = provider.strip().lower()
    if prov not in VALID_AI_PROVIDERS:
        raise ValueError(f"Unsupported AI provider '{provider}'. Choose gemini, anthropic, or openai.")
    default_models = {
        "gemini": "gemini-2.5-flash",
        "anthropic": "claude-sonnet-4-20250514",
        "openai": "gpt-4o-mini",
    }
    new_key = existing["api_key"] if api_key is None else api_key.strip()
    new_model = (model or "").strip() or (
        existing["model"] if prov == existing["provider"] else default_models[prov]
    )
    payload = {"provider": prov, "model": new_model, "api_key": new_key}
    path = _ai_config_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass
    return get_public_ai_status()


def clear_ai_config() -> dict[str, Any]:
    """Remove saved AI key from disk."""
    path = _ai_config_path()
    if path.exists():
        path.unlink()
    return get_public_ai_status()


def get_public_ai_status() -> dict[str, Any]:
    """Return safe AI config metadata without ever exposing the raw API key."""
    cfg = load_ai_config()
    key = cfg["api_key"]
    hint = f"…{key[-4:]}" if len(key) >= 6 else ("••••" if key else "")
    return {
        "configured": bool(key),
        "provider": cfg["provider"],
        "model": cfg["model"],
        "key_hint": hint,
    }
