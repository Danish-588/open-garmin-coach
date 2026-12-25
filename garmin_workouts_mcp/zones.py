"""Deterministic physiological training-zone calculators (VDOT pace & HR zones).

Implements the published Daniels & Gilbert (1979) oxygen-cost and sustainable
%VO2max equations alongside Karvonen Heart Rate Reserve (HRR) and %MaxHR zones.
All pace ranges include decimal ``min_per_km`` values ready for Garmin Connect
``make_payload`` workout targets.
"""

from __future__ import annotations

import math

KM_PER_MILE = 1.609344

RACE_DISTANCES_KM: dict[str, float] = {
    "5k": 5.0,
    "10k": 10.0,
    "15k": 15.0,
    "half": 21.0975,
    "half_marathon": 21.0975,
    "marathon": 42.195,
    "50k": 50.0,
    "ultra50k": 50.0,
}

# Intensity bands as fractions of VDOT (low_fraction -> slower pace, high_fraction -> faster pace)
PACE_ZONE_BANDS: dict[str, tuple[float, float, str]] = {
    "easy": (0.65, 0.74, "Conversational aerobic base and recovery"),
    "marathon": (0.79, 0.84, "Sustained marathon race rhythm and economy"),
    "threshold": (0.86, 0.89, "Comfortably hard lactate-clearance pace (~1h race effort)"),
    "interval": (0.95, 1.00, "VO2max repeats (3-5 min intervals)"),
    "repetition": (1.05, 1.10, "Fast neuromuscular speed and running economy"),
}

KARVONEN_BANDS: list[tuple[str, float, float, str]] = [
    ("z1_recovery", 0.50, 0.60, "Active recovery and warm-up"),
    ("z2_easy", 0.60, 0.70, "Aerobic base and endurance"),
    ("z3_steady", 0.70, 0.80, "Aerobic stamina and marathon rhythm"),
    ("z4_threshold", 0.80, 0.90, "Lactate threshold"),
    ("z5_vo2max", 0.90, 1.00, "VO2max intervals"),
]

PERCENT_MAX_HR_BANDS: list[tuple[str, float, float, str]] = [
    ("z1_recovery", 0.55, 0.65, "Active recovery and warm-up"),
    ("z2_easy", 0.65, 0.75, "Aerobic base and endurance"),
    ("z3_steady", 0.75, 0.82, "Aerobic stamina and marathon rhythm"),
    ("z4_threshold", 0.82, 0.90, "Lactate threshold"),
    ("z5_vo2max", 0.90, 0.98, "VO2max intervals"),
]


def parse_duration_seconds(time_str: str) -> int:
    """Parse ``MM:SS`` or ``H:MM:SS`` duration strings into total seconds."""
    if not isinstance(time_str, str) or not time_str.strip():
        raise ValueError("Time must be a non-empty string in MM:SS or H:MM:SS format")

    parts = [p.strip() for p in time_str.strip().split(":")]
    if len(parts) not in (2, 3) or not all(p.isdigit() for p in parts):
        raise ValueError(f"Invalid time format '{time_str}'. Expected MM:SS or H:MM:SS")

    nums = [int(p) for p in parts]
    if len(nums) == 2:
        minutes, seconds = nums
        if seconds >= 60:
            raise ValueError(f"Seconds must be < 60 in '{time_str}'")
        total = minutes * 60 + seconds
    else:
        hours, minutes, seconds = nums
        if minutes >= 60 or seconds >= 60:
            raise ValueError(f"Minutes and seconds must be < 60 in '{time_str}'")
        total = hours * 3600 + minutes * 60 + seconds

    if total <= 0:
        raise ValueError("Duration must be greater than zero")
    return total


def resolve_distance_km(distance: str | float) -> tuple[str, float]:
    """Resolve a named distance (e.g., ``'10k'``, ``'half'``, ``'marathon'``) or numeric km."""
    if isinstance(distance, (int, float)) and not isinstance(distance, bool):
        km = float(distance)
        if not (0.8 <= km <= 200.0):
            raise ValueError(f"Distance in km must be between 0.8 and 200.0, got {km}")
        return (f"{km:g}km", km)

    if not isinstance(distance, str) or not distance.strip():
        raise ValueError("Distance must be a named race ('5k', '10k', 'half', 'marathon', '50k') or km value")

    key = distance.strip().lower().replace(" ", "_").replace("-", "_")
    if key in RACE_DISTANCES_KM:
        canonical = "half" if key == "half_marathon" else ("50k" if key == "ultra50k" else key)
        return (canonical, RACE_DISTANCES_KM[key])

    # Allow strings like "10km" or "21.1"
    stripped = key.removesuffix("km")
    try:
        km = float(stripped)
    except ValueError:
        supported = ", ".join(sorted({"5k", "10k", "15k", "half", "marathon", "50k"}))
        raise ValueError(f"Unsupported distance '{distance}'. Use one of: {supported} or a km number.") from None

    if not (0.8 <= km <= 200.0):
        raise ValueError(f"Distance in km must be between 0.8 and 200.0, got {km}")
    return (f"{km:g}km", km)


def _vo2_cost(velocity_m_per_min: float) -> float:
    """Oxygen cost (ml/kg/min) at a given running speed in meters/min (Daniels-Gilbert)."""
    return -4.60 + 0.182258 * velocity_m_per_min + 0.000104 * (velocity_m_per_min**2)


def _percent_vo2max(duration_min: float) -> float:
    """Sustainable fraction of VO2max for a race lasting ``duration_min`` minutes."""
    return (
        0.8
        + 0.1894393 * math.exp(-0.012778 * duration_min)
        + 0.2989558 * math.exp(-0.1932605 * duration_min)
    )


def _velocity_for_vo2(target_vo2: float) -> float:
    """Invert Daniels-Gilbert oxygen cost equation to velocity in meters/min."""
    a = 0.000104
    b = 0.182258
    c = -(4.60 + target_vo2)
    discriminant = b * b - 4 * a * c
    if discriminant < 0:
        raise ValueError("Target VO2 is outside physiological bounds")
    return (-b + math.sqrt(discriminant)) / (2 * a)


def calculate_vdot(distance_km: float, time_seconds: int) -> float:
    """Estimate VDOT from a race distance (km) and finish time (seconds)."""
    duration_min = time_seconds / 60.0
    velocity = (distance_km * 1000.0) / duration_min
    vdot = _vo2_cost(velocity) / _percent_vo2max(duration_min)
    if not (20.0 <= vdot <= 90.0):
        raise ValueError(
            f"Computed VDOT ({vdot:.1f}) is outside supported range 20–90. "
            "Verify your race distance and finish time."
        )
    return round(vdot, 1)


def predict_race_seconds(vdot: float, distance_km: float) -> int:
    """Solve for equivalent finish time (seconds) at ``distance_km`` for a given VDOT."""
    lo = (distance_km / 0.45) * 60.0  # faster than world-record pace (~2:13/km)
    hi = (distance_km / 0.06) * 60.0  # ~16:40/km walking bound
    for _ in range(50):
        mid = (lo + hi) / 2.0
        dur_min = mid / 60.0
        vel = (distance_km * 1000.0) / dur_min
        est_vdot = _vo2_cost(vel) / _percent_vo2max(dur_min)
        if est_vdot > vdot:
            lo = mid
        else:
            hi = mid
    return round((lo + hi) / 2.0)


def format_duration(total_seconds: int) -> str:
    """Format seconds as ``MM:SS`` (under 1h) or ``H:MM:SS``."""
    hours = total_seconds // 3600
    minutes = (total_seconds % 3600) // 60
    seconds = total_seconds % 60
    if hours > 0:
        return f"{hours}:{minutes:02d}:{seconds:02d}"
    return f"{minutes}:{seconds:02d}"


def format_pace(min_per_km: float, per_mile: bool = False) -> str:
    """Format decimal minutes/km as ``M:SS`` (in /km or /mi)."""
    val = min_per_km * KM_PER_MILE if per_mile else min_per_km
    total_sec = round(val * 60)
    return f"{total_sec // 60}:{total_sec % 60:02d}"


def calculate_hr_zones(max_hr: int, resting_hr: int | None = None) -> dict:
    """Calculate 5-zone heart rate bands using Karvonen HRR (if resting_hr given) or %MaxHR."""
    if not (100 <= max_hr <= 240):
        raise ValueError(f"max_hr must be between 100 and 240 bpm, got {max_hr}")

    if resting_hr is not None:
        if not (30 <= resting_hr < max_hr):
            raise ValueError(f"resting_hr must be between 30 and max_hr ({max_hr}), got {resting_hr}")
        hrr = max_hr - resting_hr
        zones = {
            name: {
                "bpm_range": [round(resting_hr + low * hrr), round(resting_hr + high * hrr)],
                "description": desc,
            }
            for name, low, high, desc in KARVONEN_BANDS
        }
        return {
            "method": "karvonen_hrr",
            "max_hr": max_hr,
            "resting_hr": resting_hr,
            "zones": zones,
        }

    zones = {
        name: {
            "bpm_range": [round(low * max_hr), round(high * max_hr)],
            "description": desc,
        }
        for name, low, high, desc in PERCENT_MAX_HR_BANDS
    }
    return {
        "method": "percent_max_hr",
        "max_hr": max_hr,
        "resting_hr": None,
        "zones": zones,
    }


def compute_training_zones(
    distance: str | float,
    time: str,
    max_hr: int | None = None,
    resting_hr: int | None = None,
) -> dict:
    """Compute VDOT, equivalent race predictions, Garmin-ready pace zones, and optional HR zones."""
    dist_label, dist_km = resolve_distance_km(distance)
    time_sec = parse_duration_seconds(time)
    vdot = calculate_vdot(dist_km, time_sec)

    pace_zones: dict[str, dict] = {}
    for zone_name, (low_frac, high_frac, desc) in PACE_ZONE_BANDS.items():
        fast_vel = _velocity_for_vo2(vdot * high_frac)
        slow_vel = _velocity_for_vo2(vdot * low_frac)
        fast_min_km = round(1000.0 / fast_vel, 2)
        slow_min_km = round(1000.0 / slow_vel, 2)
        pace_zones[zone_name] = {
            "min_per_km_range": [fast_min_km, slow_min_km],
            "pace_km": f"{format_pace(fast_min_km)}–{format_pace(slow_min_km)} /km",
            "pace_mi": f"{format_pace(fast_min_km, True)}–{format_pace(slow_min_km, True)} /mi",
            "description": desc,
        }

    equivalent_races = {
        key: format_duration(predict_race_seconds(vdot, km))
        for key, km in [("5k", 5.0), ("10k", 10.0), ("half", 21.0975), ("marathon", 42.195)]
    }

    result: dict = {
        "vdot": vdot,
        "input": {
            "distance": dist_label,
            "distance_km": dist_km,
            "time": format_duration(time_sec),
            "time_seconds": time_sec,
        },
        "equivalent_races": equivalent_races,
        "pace_zones": pace_zones,
    }

    if max_hr is not None:
        result["hr_zones"] = calculate_hr_zones(max_hr, resting_hr)
    elif resting_hr is not None:
        raise ValueError("max_hr must be provided when resting_hr is specified")

    return result


def compute_race_strategy(
    distance: str | float,
    target_time: str,
    strategy: str = "negative_split",
) -> dict:
    """Calculate race-day checkpoint splits and fueling schedule.

    Args:
        distance: Named race ('5k', '10k', 'half', 'marathon', '50k') or km value.
        target_time: Goal finish time ('MM:SS' or 'H:MM:SS').
        strategy: One of ``'even'``, ``'negative_split'`` (first half ~1.5% slower,
            second half ~1.5% faster), or ``'conservative_start'`` (first 25% eased).

    Returns:
        Dictionary with average paces, checkpoint splits, and fueling cues.
    """
    valid_strategies = {"even", "negative_split", "conservative_start"}
    strat = strategy.strip().lower()
    if strat not in valid_strategies:
        raise ValueError(
            f"Unsupported strategy '{strategy}'. Choose from: {', '.join(sorted(valid_strategies))}"
        )

    dist_label, dist_km = resolve_distance_km(distance)
    total_sec = parse_duration_seconds(target_time)
    avg_sec_per_km = total_sec / dist_km

    # Choose clean checkpoint intervals based on distance
    step_km = 1.0 if dist_km <= 10.0 else 5.0
    checkpoints: list[float] = []
    pos = step_km
    while pos < dist_km - 0.1:
        checkpoints.append(round(pos, 2))
        pos += step_km
    checkpoints.append(round(dist_km, 3))

    # Build segment pace weights that average out to exactly total_sec
    prev = 0.0
    raw_segments: list[tuple[float, float, float]] = []
    for cp in checkpoints:
        seg_len = cp - prev
        midpoint_frac = (prev + seg_len / 2.0) / dist_km
        if strat == "even":
            weight = 1.0
        elif strat == "negative_split":
            # Smoothly transitions from +1.5% slower early to -1.5% faster late
            weight = 1.015 - 0.03 * midpoint_frac
        else:
            # Conservative opening quarter (+2.5%), steady middle, slight kick late
            weight = 1.025 if midpoint_frac < 0.25 else (0.995 if midpoint_frac < 0.8 else 0.985)
        raw_segments.append((cp, seg_len, seg_len * weight))
        prev = cp

    weighted_sum = sum(w for _, _, w in raw_segments)
    cumulative = 0.0
    splits: list[dict] = []
    for cp, seg_len, weighted in raw_segments:
        seg_sec = total_sec * (weighted / weighted_sum)
        cumulative += seg_sec
        seg_mpk = (seg_sec / seg_len) / 60.0
        splits.append({
            "checkpoint_km": cp,
            "segment_pace_km": f"{format_pace(seg_mpk)} /km",
            "segment_pace_mi": f"{format_pace(seg_mpk, True)} /mi",
            "elapsed": format_duration(round(cumulative)),
        })

    # Practical carb fueling plan for races over 75 minutes
    fueling_cues: list[dict] = []
    if total_sec >= 4500:
        interval_min = 35
        t_min = interval_min
        gel_num = 1
        while t_min < (total_sec / 60.0) - 15:
            fueling_cues.append({
                "elapsed_min": t_min,
                "cue": f"Gel / 25–30g carbs #{gel_num} + water at aid station",
            })
            t_min += interval_min
            gel_num += 1

    return {
        "distance": dist_label,
        "distance_km": dist_km,
        "target_time": format_duration(total_sec),
        "strategy": strat,
        "average_pace_km": f"{format_pace(avg_sec_per_km / 60.0)} /km",
        "average_pace_mi": f"{format_pace(avg_sec_per_km / 60.0, True)} /mi",
        "splits": splits,
        "fueling_cues": fueling_cues,
    }

