"""Schedule-aware multi-week training block planner.

Builds 1–16 week periodized running blocks (Base → Build → Peak → Taper with
deload weeks) around an athlete's real weekly availability, per-day time caps,
blackout dates, and optional Garmin profile telemetry (VO2max, HR zones, recent
weekly volume). Every generated workout conforms to ``make_payload()``.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta

from .garmin_workout import make_payload
from .zones import compute_training_zones

DAY_NAMES = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
VALID_SLOTS = {"off", "easy", "quality", "long", "cross"}

DEFAULT_WEEKLY_AVAILABILITY: dict[str, dict] = {
    "mon": {"slot": "off", "max_minutes": 0},
    "tue": {"slot": "quality", "max_minutes": 60},
    "wed": {"slot": "easy", "max_minutes": 45},
    "thu": {"slot": "quality", "max_minutes": 60},
    "fri": {"slot": "off", "max_minutes": 0},
    "sat": {"slot": "easy", "max_minutes": 50},
    "sun": {"slot": "long", "max_minutes": 110},
}


def _parse_iso_date(value: str) -> date:
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except ValueError:
        raise ValueError(f"Date '{value}' must be in ISO format (YYYY-MM-DD)") from None


def _normalize_availability(availability: dict | None) -> dict[str, dict]:
    """Normalize a partial or full Mon–Sun schedule dict into canonical day configs."""
    if availability is None:
        return {k: dict(v) for k, v in DEFAULT_WEEKLY_AVAILABILITY.items()}

    if not isinstance(availability, dict):
        raise TypeError("availability must be a dictionary keyed by weekday (mon..sun)")

    normalized: dict[str, dict] = {}
    for day in DAY_NAMES:
        raw = availability.get(day) or availability.get(day.title()) or availability.get(day.upper())
        if raw is None:
            normalized[day] = {"slot": "off", "max_minutes": 0}
            continue
        if isinstance(raw, str):
            slot = raw.strip().lower()
            default_cap = {"off": 0, "easy": 45, "quality": 60, "long": 105, "cross": 45}.get(slot, 45)
            raw_dict = {"slot": slot, "max_minutes": default_cap}
        elif isinstance(raw, dict):
            slot = str(raw.get("slot", "off")).strip().lower()
            cap = int(raw.get("max_minutes", 0 if slot == "off" else 45))
            raw_dict = {"slot": slot, "max_minutes": cap}
        else:
            raise TypeError(f"Invalid availability entry for '{day}'")

        if raw_dict["slot"] not in VALID_SLOTS:
            raise ValueError(
                f"Invalid slot '{raw_dict['slot']}' for '{day}'. "
                f"Expected one of: {', '.join(sorted(VALID_SLOTS))}"
            )
        if raw_dict["slot"] != "off" and raw_dict["max_minutes"] < 15:
            raise ValueError(f"max_minutes for active day '{day}' must be >= 15")
        normalized[day] = raw_dict

    if not any(cfg["slot"] in {"easy", "quality", "long"} for cfg in normalized.values()):
        raise ValueError("Schedule must include at least one running day (easy, quality, or long)")

    return normalized


def _phase_for_week(week_index: int, total_weeks: int, deload_every: int = 4) -> tuple[str, float]:
    """Return ``(phase_name, volume_multiplier)`` for a 0-based week index."""
    if total_weeks == 1:
        return ("Build", 1.0)

    # Taper final 1–2 weeks for blocks >= 4 weeks
    taper_weeks = 2 if total_weeks >= 8 else (1 if total_weeks >= 4 else 0)
    if week_index >= total_weeks - taper_weeks:
        weeks_to_race = total_weeks - week_index
        mult = 0.65 if weeks_to_race == 1 else 0.82
        return ("Taper", mult)

    # Cutback / deload week every Nth week (not on week 1)
    if deload_every >= 3 and week_index > 0 and (week_index + 1) % deload_every == 0:
        return ("Deload", 0.78)

    progress = week_index / max(1, total_weeks - taper_weeks - 1)
    ramp = 0.85 + 0.30 * progress  # smooth 85% -> 115% progression
    if progress < 0.35:
        return ("Base", round(ramp, 2))
    if progress < 0.75:
        return ("Build", round(ramp, 2))
    return ("Peak", round(ramp, 2))


def _pace_target(pace_range: list[float]) -> dict:
    return {"type": "pace", "value": [round(pace_range[0], 2), round(pace_range[1], 2)], "unit": "min_per_km"}


def _hr_target(bpm_range: list[int]) -> dict:
    return {"type": "heart rate", "value": [int(bpm_range[0]), int(bpm_range[1])], "unit": "bpm"}


def _no_target() -> dict:
    return {"type": "no target", "value": None, "unit": None}


def _build_session(
    *,
    slot: str,
    max_minutes: int,
    phase: str,
    volume_mult: float,
    week_num: int,
    quality_index: int,
    philosophy: str,
    zones: dict,
    prefer_hr: bool,
) -> dict:
    """Create a single make_payload-compatible workout respecting ``max_minutes`` and ``phase``."""
    paces = zones["pace_zones"]
    hr_zones = zones.get("hr_zones", {}).get("zones") if prefer_hr else None

    def easy_target() -> dict:
        if hr_zones:
            return _hr_target(hr_zones["z2_easy"]["bpm_range"])
        return _pace_target(paces["easy"]["min_per_km_range"])

    def threshold_target() -> dict:
        if hr_zones:
            return _hr_target(hr_zones["z4_threshold"]["bpm_range"])
        return _pace_target(paces["threshold"]["min_per_km_range"])

    def interval_target() -> dict:
        if hr_zones:
            return _hr_target(hr_zones["z5_vo2max"]["bpm_range"])
        return _pace_target(paces["interval"]["min_per_km_range"])

    def marathon_target() -> dict:
        if hr_zones:
            return _hr_target(hr_zones["z3_steady"]["bpm_range"])
        return _pace_target(paces["marathon"]["min_per_km_range"])

    scaled_minutes = max(20, min(max_minutes, round(max_minutes * min(1.0, volume_mult))))

    if slot == "cross":
        return {
            "name": f"W{week_num:02d} — Aerobic Cross-Train & Mobility",
            "description": f"{phase} phase low-impact aerobic conditioning ({scaled_minutes} min). Keep effort conversational.",
            "type": "cardio",
            "steps": [
                {
                    "stepName": "Aerobic Cross-Train",
                    "stepDescription": "Low-impact steady cardio",
                    "endConditionType": "time",
                    "stepDuration": scaled_minutes * 60,
                    "stepType": "interval",
                    "target": easy_target() if hr_zones else _no_target(),
                }
            ],
        }

    if slot == "easy":
        # Add short strides on non-deload weeks if time >= 35 min
        if phase not in ("Deload", "Taper") and scaled_minutes >= 35:
            main_min = max(20, scaled_minutes - 5)
            return {
                "name": f"W{week_num:02d} — Easy Aerobic + Strides",
                "description": f"{phase} phase aerobic base ({main_min}m easy) + 4x20s smooth strides for cadence.",
                "type": "running",
                "steps": [
                    {
                        "stepName": "Easy Aerobic",
                        "stepDescription": "Conversational effort",
                        "endConditionType": "time",
                        "stepDuration": main_min * 60,
                        "stepType": "interval",
                        "target": easy_target(),
                    },
                    {
                        "stepName": "4x Strides",
                        "stepType": "repeat",
                        "numberOfIterations": 4,
                        "steps": [
                            {
                                "stepName": "Stride",
                                "stepDescription": "Fast, smooth, relaxed form",
                                "endConditionType": "time",
                                "stepDuration": 20,
                                "stepType": "interval",
                                "target": _pace_target(paces["repetition"]["min_per_km_range"])
                                if not hr_zones
                                else _no_target(),
                            },
                            {
                                "stepName": "Walk/Jog Recovery",
                                "stepDescription": "Full recovery",
                                "endConditionType": "time",
                                "stepDuration": 40,
                                "stepType": "recovery",
                                "target": _no_target(),
                            },
                        ],
                    },
                ],
            }

        return {
            "name": f"W{week_num:02d} — Easy Recovery Run",
            "description": f"{phase} phase easy run capped at {scaled_minutes} min. Keep effort strictly conversational.",
            "type": "running",
            "steps": [
                {
                    "stepName": "Easy Run",
                    "stepDescription": "Conversational aerobic pace",
                    "endConditionType": "time",
                    "stepDuration": scaled_minutes * 60,
                    "stepType": "interval",
                    "target": easy_target(),
                }
            ],
        }

    if slot == "long":
        has_finish = phase in ("Build", "Peak") and scaled_minutes >= 70 and philosophy in (
            "daniels",
            "pfitzinger",
            "hansons",
        )
        if has_finish:
            finish_min = max(15, round(scaled_minutes * 0.25))
            base_min = max(30, scaled_minutes - finish_min)
            return {
                "name": f"W{week_num:02d} — Progressive Long Run ({scaled_minutes}m)",
                "description": (
                    f"{phase} phase long run: {base_min}m easy aerobic + {finish_min}m steady Marathon rhythm. "
                    "Practice race fueling (60g carbs/hr + electrolytes)."
                ),
                "type": "running",
                "steps": [
                    {
                        "stepName": "Aerobic Base",
                        "stepDescription": "Relaxed conversational effort",
                        "endConditionType": "time",
                        "stepDuration": base_min * 60,
                        "stepType": "interval",
                        "target": easy_target(),
                    },
                    {
                        "stepName": "Steady Finish",
                        "stepDescription": "Controlled marathon rhythm",
                        "endConditionType": "time",
                        "stepDuration": finish_min * 60,
                        "stepType": "interval",
                        "target": marathon_target(),
                    },
                ],
            }

        return {
            "name": f"W{week_num:02d} — Endurance Long Run ({scaled_minutes}m)",
            "description": (
                f"{phase} phase time-on-feet endurance run ({scaled_minutes} min). "
                "Fuel every 35–40 min and finish with energy in reserve."
            ),
            "type": "running",
            "steps": [
                {
                    "stepName": "Endurance Base",
                    "stepDescription": "Steady conversational long run",
                    "endConditionType": "time",
                    "stepDuration": scaled_minutes * 60,
                    "stepType": "interval",
                    "target": easy_target(),
                }
            ],
        }

    # Quality / key workout — adapt structure cleanly to available max_minutes and phase
    wu_min = 10 if scaled_minutes >= 40 else 8
    cd_min = 8 if scaled_minutes >= 40 else 6
    work_budget = max(12, scaled_minutes - wu_min - cd_min)

    if philosophy == "norwegian" or (quality_index % 2 == 0 and phase != "Peak"):
        rep_min = 6 if work_budget >= 28 else 4
        reps = max(2, min(6, work_budget // (rep_min + 1)))
        return {
            "name": f"W{week_num:02d} — {reps}x{rep_min}m Threshold Cruise",
            "description": (
                f"{phase} phase ({philosophy}): {reps}x{rep_min} min at controlled Threshold with 60s jogs. "
                f"Fits inside your {max_minutes}-min window."
            ),
            "type": "running",
            "steps": [
                {
                    "stepName": "Warm-up",
                    "stepDescription": "Easy jog + mobility",
                    "endConditionType": "time",
                    "stepDuration": wu_min * 60,
                    "stepType": "warmup",
                    "target": easy_target(),
                },
                {
                    "stepName": f"{reps}x Threshold Cruise",
                    "stepType": "repeat",
                    "numberOfIterations": reps,
                    "steps": [
                        {
                            "stepName": "Threshold Rep",
                            "stepDescription": "Comfortably hard, controlled rhythm",
                            "endConditionType": "time",
                            "stepDuration": rep_min * 60,
                            "stepType": "interval",
                            "target": threshold_target(),
                        },
                        {
                            "stepName": "Jog Recovery",
                            "stepDescription": "60s easy float",
                            "endConditionType": "time",
                            "stepDuration": 60,
                            "stepType": "recovery",
                            "target": _no_target(),
                        },
                    ],
                },
                {
                    "stepName": "Cool-down",
                    "stepDescription": "Easy cooldown",
                    "endConditionType": "time",
                    "stepDuration": cd_min * 60,
                    "stepType": "cooldown",
                    "target": easy_target(),
                },
            ],
        }

    if philosophy == "pfitzinger" and quality_index % 2 == 0:
        tempo_min = max(12, min(32, work_budget))
        return {
            "name": f"W{week_num:02d} — {tempo_min}m Lactate Threshold Tempo",
            "description": f"{phase} phase continuous LT tempo ({tempo_min} min) fitted to your {max_minutes}-min slot.",
            "type": "running",
            "steps": [
                {
                    "stepName": "Warm-up",
                    "stepDescription": "Gradual warmup",
                    "endConditionType": "time",
                    "stepDuration": wu_min * 60,
                    "stepType": "warmup",
                    "target": easy_target(),
                },
                {
                    "stepName": "LT Tempo",
                    "stepDescription": "Sustained threshold effort",
                    "endConditionType": "time",
                    "stepDuration": tempo_min * 60,
                    "stepType": "interval",
                    "target": threshold_target(),
                },
                {
                    "stepName": "Cool-down",
                    "stepDescription": "Easy cooldown",
                    "endConditionType": "time",
                    "stepDuration": cd_min * 60,
                    "stepType": "cooldown",
                    "target": easy_target(),
                },
            ],
        }

    # VO2max / Interval / Hill quality session
    rep_min = 3
    rec_min = 2
    reps = max(3, min(7, work_budget // (rep_min + rec_min)))
    is_trail = philosophy == "trail"
    return {
        "name": f"W{week_num:02d} — {reps}x{rep_min}m {'Hill Climbs' if is_trail else 'VO2max Intervals'}",
        "description": (
            f"{phase} phase ({philosophy}): {reps}x{rep_min} min "
            f"{'uphill repeats by effort/HR' if is_trail else 'at Interval pace'} with {rec_min}m easy jogs."
        ),
        "type": "running",
        "steps": [
            {
                "stepName": "Warm-up",
                "stepDescription": "Easy jog + 2 strides",
                "endConditionType": "time",
                "stepDuration": wu_min * 60,
                "stepType": "warmup",
                "target": easy_target(),
            },
            {
                "stepName": f"{reps}x Quality Intervals",
                "stepType": "repeat",
                "numberOfIterations": reps,
                "steps": [
                    {
                        "stepName": "Uphill Climb" if is_trail else "Interval Rep",
                        "stepDescription": "Strong steady effort",
                        "endConditionType": "time",
                        "stepDuration": rep_min * 60,
                        "stepType": "interval",
                        "target": threshold_target() if is_trail else interval_target(),
                    },
                    {
                        "stepName": "Easy Recovery",
                        "stepDescription": "Drop heart rate smoothly",
                        "endConditionType": "time",
                        "stepDuration": rec_min * 60,
                        "stepType": "recovery",
                        "target": _no_target(),
                    },
                ],
            },
            {
                "stepName": "Cool-down",
                "stepDescription": "Relaxed cooldown",
                "endConditionType": "time",
                "stepDuration": cd_min * 60,
                "stepType": "cooldown",
                "target": easy_target(),
            },
        ],
    }


def build_training_block(
    *,
    philosophy: str = "daniels",
    distance: str = "marathon",
    time: str = "3:30:00",
    weeks: int = 8,
    start_date: str | None = None,
    availability: dict | None = None,
    blackout_dates: list[str] | None = None,
    max_hr: int | None = None,
    resting_hr: int | None = None,
    deload_every: int = 4,
) -> dict:
    """Generate a flexible, multi-week Garmin training block ready for bulk scheduling.

    Respects per-day weekly availability, time caps, and blackout dates so the plan
    adapts to the athlete's real life rather than forcing a rigid template.
    """
    if not (1 <= weeks <= 16):
        raise ValueError(f"weeks must be between 1 and 16, got {weeks}")

    phil = philosophy.strip().lower()
    supported_phils = {"daniels", "pfitzinger", "higdon", "polarized", "hansons", "norwegian", "trail"}
    if phil not in supported_phils:
        raise ValueError(
            f"Unsupported philosophy '{philosophy}'. Choose from: {', '.join(sorted(supported_phils))}"
        )

    zones = compute_training_zones(
        distance=distance,
        time=time,
        max_hr=max_hr,
        resting_hr=resting_hr,
    )
    schedule = _normalize_availability(availability)

    blackouts: set[date] = set()
    for d in blackout_dates or []:
        blackouts.add(_parse_iso_date(d))

    if start_date:
        start = _parse_iso_date(start_date)
    else:
        today = date.today()
        days_until_monday = (7 - today.weekday()) % 7 or 7
        start = today + timedelta(days=days_until_monday)

    prefer_hr = phil == "trail" and max_hr is not None
    items: list[dict] = []
    week_summaries: list[dict] = []
    skipped_blackouts: list[str] = []

    for w in range(weeks):
        phase, mult = _phase_for_week(w, weeks, deload_every=deload_every)
        week_start = start + timedelta(days=w * 7)
        week_workouts = 0
        week_minutes = 0
        quality_idx = 0

        for offset in range(7):
            current = week_start + timedelta(days=offset)
            day_key = DAY_NAMES[current.weekday()]
            cfg = schedule[day_key]
            if cfg["slot"] == "off":
                continue

            if current in blackouts:
                skipped_blackouts.append(current.isoformat())
                continue

            workout = _build_session(
                slot=cfg["slot"],
                max_minutes=cfg["max_minutes"],
                phase=phase,
                volume_mult=mult,
                week_num=w + 1,
                quality_index=quality_idx,
                philosophy=phil,
                zones=zones,
                prefer_hr=prefer_hr,
            )
            if cfg["slot"] == "quality":
                quality_idx += 1

            # Validate every generated workout through make_payload immediately
            payload = make_payload(workout)
            week_workouts += 1
            week_minutes += round(payload["estimatedDurationInSecs"] / 60)
            items.append({"date": current.isoformat(), "workout": workout})

        week_summaries.append({
            "week": w + 1,
            "start_date": week_start.isoformat(),
            "phase": phase,
            "load_factor": mult,
            "sessions": week_workouts,
            "estimated_minutes": week_minutes,
        })

    return {
        "philosophy": phil,
        "weeks": weeks,
        "start_date": start.isoformat(),
        "end_date": (start + timedelta(days=weeks * 7 - 1)).isoformat(),
        "vdot": zones["vdot"],
        "pace_zones": zones["pace_zones"],
        "hr_zones": zones.get("hr_zones"),
        "skipped_blackout_dates": skipped_blackouts,
        "week_summaries": week_summaries,
        "total_workouts": len(items),
        "bulk_payload": {
            "items": items,
            "delay_seconds": 1.0,
        },
    }
