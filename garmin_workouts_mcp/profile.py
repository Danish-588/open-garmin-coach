"""Garmin Connect athlete profile, VO2max, readiness, PRs, and activity history aggregator.

Every Garmin Connect telemetry call degrades gracefully: if a watch or account does
not support a specific metric (for example, HRV or Training Status), that field is
returned as ``None`` and recorded under ``warnings`` instead of failing the request.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Any

import garth

SOCIAL_PROFILE_ENDPOINT = "/userprofile-service/socialProfile"
USER_SETTINGS_ENDPOINT = "/userprofile-service/userprofile/user-settings"
MAXMET_LATEST_ENDPOINT = "/metrics-service/metrics/maxmet/latest/{iso_date}"
TRAINING_STATUS_ENDPOINT = "/metrics-service/metrics/trainingstatus/aggregated/{iso_date}"
TRAINING_READINESS_ENDPOINT = "/metrics-service/metrics/trainingreadiness/{iso_date}"
HRV_ENDPOINT = "/hrv-service/hrv/{iso_date}"
DAILY_SUMMARY_ENDPOINT = "/usersummary-service/usersummary/daily/{display_name}"
PERSONAL_RECORDS_ENDPOINT = "/personalrecord-service/personalrecord/prs/{display_name}"
LIST_ACTIVITIES_ENDPOINT = "/activitylist-service/activities/search/activities"
CALENDAR_MONTH_ENDPOINT = "/calendar-service/year/{year}/month/{month}"


def _safe_connectapi(
    endpoint: str,
    *,
    label: str,
    warnings: list[str],
    params: dict[str, Any] | None = None,
) -> Any:
    """Call ``garth.connectapi`` and return ``None`` + warning if unavailable."""
    try:
        if params is not None:
            return garth.connectapi(endpoint, "GET", params=params)
        return garth.connectapi(endpoint)
    except Exception as e:  # noqa: BLE001
        warnings.append(f"{label}: {e}")
        return None


def _extract_vo2max(maxmet_data: Any) -> dict[str, float | None]:
    """Extract running and cycling VO2max values from Garmin maxmet payloads."""
    running: float | None = None
    cycling: float | None = None

    entries = maxmet_data if isinstance(maxmet_data, list) else ([maxmet_data] if isinstance(maxmet_data, dict) else [])
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        generic = entry.get("generic")
        if isinstance(generic, dict):
            val = generic.get("vo2MaxPreciseValue") or generic.get("vo2MaxValue")
            if isinstance(val, (int, float)) and running is None:
                running = round(float(val), 1)
        cyc = entry.get("cycling")
        if isinstance(cyc, dict):
            val = cyc.get("vo2MaxPreciseValue") or cyc.get("vo2MaxValue")
            if isinstance(val, (int, float)) and cycling is None:
                cycling = round(float(val), 1)
        # Flat fallback structure
        if running is None and isinstance(entry.get("vo2MaxValue"), (int, float)):
            running = round(float(entry["vo2MaxValue"]), 1)

    return {"running": running, "cycling": cycling}


def summarize_activity_history(activities: list[dict] | None, days: int = 28) -> dict:
    """Aggregate recent Garmin activities into weekly volume, longest run, and sport mix."""
    if not isinstance(activities, list):
        activities = []

    cutoff = date.today() - timedelta(days=days)
    recent: list[dict] = []
    by_sport: dict[str, int] = defaultdict(int)
    weekly_km: dict[str, float] = defaultdict(float)

    total_distance_m = 0.0
    total_duration_s = 0.0
    run_distance_m = 0.0
    run_duration_s = 0.0
    longest_run_m = 0.0
    hr_samples: list[float] = []
    max_hr_observed = 0

    for act in activities:
        if not isinstance(act, dict):
            continue
        start_str = str(act.get("startTimeLocal") or act.get("startTimeGMT") or "")
        act_date: date | None = None
        if len(start_str) >= 10:
            try:
                act_date = datetime.strptime(start_str[:10], "%Y-%m-%d").date()
            except ValueError:
                act_date = None
        if act_date is not None and act_date < cutoff:
            continue

        dist = float(act.get("distance") or 0.0)
        dur = float(act.get("duration") or 0.0)
        sport = (
            act.get("activityType", {}).get("typeKey", "other")
            if isinstance(act.get("activityType"), dict)
            else "other"
        )
        by_sport[sport] += 1
        total_distance_m += dist
        total_duration_s += dur

        avg_hr = act.get("averageHR")
        if isinstance(avg_hr, (int, float)) and avg_hr > 0:
            hr_samples.append(float(avg_hr))
        act_max_hr = act.get("maxHR")
        if isinstance(act_max_hr, (int, float)) and act_max_hr > max_hr_observed:
            max_hr_observed = int(act_max_hr)

        if "running" in sport or "run" in sport:
            run_distance_m += dist
            run_duration_s += dur
            longest_run_m = max(longest_run_m, dist)

        if act_date is not None:
            week_monday = act_date - timedelta(days=act_date.weekday())
            weekly_km[week_monday.isoformat()] += dist / 1000.0

        recent.append({
            "activityId": str(act.get("activityId", "")),
            "name": act.get("activityName") or sport,
            "sport": sport,
            "date": act_date.isoformat() if act_date else None,
            "distance_km": round(dist / 1000.0, 2),
            "duration_min": round(dur / 60.0, 1),
            "average_hr": int(avg_hr) if isinstance(avg_hr, (int, float)) else None,
        })

    weeks_span = max(1.0, days / 7.0)
    avg_run_pace = (
        round((run_duration_s / 60.0) / (run_distance_m / 1000.0), 2)
        if run_distance_m > 0
        else None
    )

    weekly_series = [
        {"week_start": wk, "distance_km": round(km, 1)}
        for wk, km in sorted(weekly_km.items())
    ]

    return {
        "window_days": days,
        "total_activities": len(recent),
        "total_distance_km": round(total_distance_m / 1000.0, 1),
        "total_duration_hours": round(total_duration_s / 3600.0, 1),
        "avg_weekly_distance_km": round((total_distance_m / 1000.0) / weeks_span, 1),
        "avg_weekly_run_km": round((run_distance_m / 1000.0) / weeks_span, 1),
        "longest_run_km": round(longest_run_m / 1000.0, 1),
        "avg_run_pace_min_per_km": avg_run_pace,
        "avg_hr": round(sum(hr_samples) / len(hr_samples)) if hr_samples else None,
        "max_hr_observed": max_hr_observed or None,
        "sport_counts": dict(by_sport),
        "weekly_volume": weekly_series,
        "recent_activities": recent[:15],
    }


def fetch_training_readiness(target_date: str | None = None) -> dict:
    """Fetch daily training readiness, HRV, training status, and wellness summary."""
    iso_date = target_date or date.today().isoformat()
    try:
        datetime.strptime(iso_date, "%Y-%m-%d")
    except ValueError:
        raise ValueError("Date must be in ISO format (YYYY-MM-DD)") from None

    warnings: list[str] = []
    social = _safe_connectapi(SOCIAL_PROFILE_ENDPOINT, label="socialProfile", warnings=warnings)
    display_name = social.get("displayName") if isinstance(social, dict) else None

    readiness = _safe_connectapi(
        TRAINING_READINESS_ENDPOINT.format(iso_date=iso_date),
        label="trainingReadiness",
        warnings=warnings,
    )
    status = _safe_connectapi(
        TRAINING_STATUS_ENDPOINT.format(iso_date=iso_date),
        label="trainingStatus",
        warnings=warnings,
    )
    hrv = _safe_connectapi(
        HRV_ENDPOINT.format(iso_date=iso_date),
        label="hrv",
        warnings=warnings,
    )
    daily_summary = (
        _safe_connectapi(
            DAILY_SUMMARY_ENDPOINT.format(display_name=display_name),
            label="dailySummary",
            warnings=warnings,
            params={"calendarDate": iso_date},
        )
        if display_name
        else None
    )

    return {
        "date": iso_date,
        "readiness": readiness,
        "training_status": status,
        "hrv": hrv,
        "daily_summary": daily_summary,
        "warnings": warnings,
    }


def fetch_personal_records() -> dict:
    """Fetch Garmin Connect personal records (5K, 10K, Half, Marathon, longest run, etc.)."""
    warnings: list[str] = []
    social = _safe_connectapi(SOCIAL_PROFILE_ENDPOINT, label="socialProfile", warnings=warnings)
    display_name = social.get("displayName") if isinstance(social, dict) else None
    if not display_name:
        return {"records": [], "warnings": warnings or ["Could not resolve Garmin displayName"]}

    prs = _safe_connectapi(
        PERSONAL_RECORDS_ENDPOINT.format(display_name=display_name),
        label="personalRecords",
        warnings=warnings,
    )
    return {
        "display_name": display_name,
        "records": prs if isinstance(prs, list) else ([] if prs is None else [prs]),
        "warnings": warnings,
    }


def fetch_athlete_profile(days: int = 28) -> dict:
    """Build a unified athlete profile snapshot from Garmin Connect for AI coaching & UI import."""
    if not (1 <= days <= 365):
        raise ValueError(f"days must be between 1 and 365, got {days}")

    iso_today = date.today().isoformat()
    warnings: list[str] = []

    social = _safe_connectapi(SOCIAL_PROFILE_ENDPOINT, label="socialProfile", warnings=warnings)
    settings = _safe_connectapi(USER_SETTINGS_ENDPOINT, label="userSettings", warnings=warnings)
    maxmet = _safe_connectapi(
        MAXMET_LATEST_ENDPOINT.format(iso_date=iso_today),
        label="vo2max",
        warnings=warnings,
    )
    training_status = _safe_connectapi(
        TRAINING_STATUS_ENDPOINT.format(iso_date=iso_today),
        label="trainingStatus",
        warnings=warnings,
    )
    hrv = _safe_connectapi(
        HRV_ENDPOINT.format(iso_date=iso_today),
        label="hrv",
        warnings=warnings,
    )

    display_name = social.get("displayName") if isinstance(social, dict) else None
    full_name = social.get("fullName") if isinstance(social, dict) else None

    daily_summary = (
        _safe_connectapi(
            DAILY_SUMMARY_ENDPOINT.format(display_name=display_name),
            label="dailySummary",
            warnings=warnings,
            params={"calendarDate": iso_today},
        )
        if display_name
        else None
    )
    prs = (
        _safe_connectapi(
            PERSONAL_RECORDS_ENDPOINT.format(display_name=display_name),
            label="personalRecords",
            warnings=warnings,
        )
        if display_name
        else None
    )

    raw_activities = _safe_connectapi(
        LIST_ACTIVITIES_ENDPOINT,
        label="activities",
        warnings=warnings,
        params={"limit": min(100, max(30, days * 2)), "start": 0},
    )
    history = summarize_activity_history(raw_activities, days=days)
    vo2max = _extract_vo2max(maxmet)

    # Pull current & next month scheduled workouts so the web calendar can display and edit them
    today_dt = date.today()
    next_month_dt = (today_dt.replace(day=28) + timedelta(days=4)).replace(day=1)
    upcoming_calendar: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for month_dt in (today_dt, next_month_dt):
        cal_payload = _safe_connectapi(
            CALENDAR_MONTH_ENDPOINT.format(year=month_dt.year, month=month_dt.month - 1),
            label=f"calendar_{month_dt.year}_{month_dt.month:02d}",
            warnings=warnings,
        )
        cal_items = cal_payload.get("calendarItems", []) if isinstance(cal_payload, dict) else []
        for entry in cal_items:
            if not isinstance(entry, dict):
                continue
            item_date = entry.get("date")
            item_type = str(entry.get("itemType", "")).lower()
            if not item_date or (item_type != "workout" and not entry.get("workoutId")):
                continue
            key = f"{item_date}:{entry.get('id') or entry.get('workoutId') or entry.get('title')}"
            if key in seen_ids:
                continue
            seen_ids.add(key)
            upcoming_calendar.append({
                "date": item_date,
                "scheduleId": entry.get("id"),
                "workoutId": entry.get("workoutId"),
                "title": entry.get("title") or entry.get("workoutName") or "Scheduled Workout",
                "sport": str(entry.get("sportTypeKey") or "running").lower(),
                "durationSecs": entry.get("duration") or entry.get("estimatedDurationInSecs") or 2700,
            })

    user_data = settings.get("userData", {}) if isinstance(settings, dict) else {}
    resting_hr = (
        daily_summary.get("restingHeartRate")
        if isinstance(daily_summary, dict) and daily_summary.get("restingHeartRate")
        else user_data.get("restingHeartRate")
    )
    max_hr = user_data.get("maxHeartRate") or history.get("max_hr_observed")

    return {
        "schema_version": 1,
        "generated_at": iso_today,
        "athlete": {
            "display_name": display_name,
            "full_name": full_name,
            "vo2max_running": vo2max["running"],
            "vo2max_cycling": vo2max["cycling"],
            "resting_hr": resting_hr,
            "max_hr": max_hr,
            "weight_kg": round(user_data["weight"] / 1000.0, 1)
            if isinstance(user_data.get("weight"), (int, float))
            else None,
        },
        "readiness_snapshot": {
            "training_status": training_status,
            "hrv": hrv,
            "daily_summary": daily_summary,
        },
        "personal_records": prs if isinstance(prs, list) else [],
        "history": history,
        "upcoming_calendar": sorted(upcoming_calendar, key=lambda x: x["date"]),
        "warnings": warnings,
    }
