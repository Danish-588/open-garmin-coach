import argparse
import getpass
import json
import logging
import os
import sys
import time
from datetime import datetime
from pathlib import Path

import garth
from fastmcp import FastMCP

from . import __version__
from .calendar_export import build_ics_calendar
from .garmin_workout import make_payload
from .planner import build_training_block
from .preferences import load_preferences, save_preferences
from .profile import (
    fetch_athlete_profile,
    fetch_personal_records,
    fetch_training_readiness,
)
from .webapp import run_app
from .zones import compute_race_strategy, compute_training_zones, format_duration

LIST_WORKOUTS_ENDPOINT = "/workout-service/workouts"
GET_WORKOUT_ENDPOINT = "/workout-service/workout/{workout_id}"
GET_ACTIVITY_ENDPOINT = "/activity-service/activity/{activity_id}"
GET_ACTIVITY_WEATHER_ENDPOINT = "/activity-service/activity/{activity_id}/weather"
LIST_ACTIVITIES_ENDPOINT = "/activitylist-service/activities/search/activities"
CREATE_WORKOUT_ENDPOINT = "/workout-service/workout"
SCHEDULE_WORKOUT_ENDPOINT = "/workout-service/schedule/{workout_id}"
UNSCHEDULE_WORKOUT_ENDPOINT = "/workout-service/schedule/{workout_schedule_id}"
CALENDAR_WEEK_ENDPOINT = "/calendar-service/year/{year}/month/{month}/day/{day}/start/{start}"
CALENDAR_MONTH_ENDPOINT = "/calendar-service/year/{year}/month/{month}"

# Set up logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s',
    stream=sys.stderr
)
logger = logging.getLogger(__name__)

mcp = FastMCP(name="GarminConnectWorkoutsServer")

@mcp.tool
def list_workouts() -> dict:
    """
    List all workouts available on Garmin Connect.

    Returns:
        A dictionary containing a list of workouts.
    """
    workouts = garth.connectapi(LIST_WORKOUTS_ENDPOINT)
    return {"workouts": workouts}

@mcp.tool
def get_workout(workout_id: str) -> dict:
    """
    Get details of a specific workout by its ID.

    Args:
        workout_id: ID of the workout to retrieve.

    Returns:
        Workout details as a dictionary.
    """
    endpoint = GET_WORKOUT_ENDPOINT.format(workout_id=workout_id)
    workout = garth.connectapi(endpoint)
    return {"workout": workout}

@mcp.tool
def get_activity(activity_id: str) -> dict:
    """
    Get details of a specific activity by its ID. An activity represents a completed run, ride, swim, etc.

    Args:
        activity_id: ID of the activity to retrieve. As returned by the `get_calendar` tool.

    Returns:
        Activity details as a dictionary.
    """
    endpoint = GET_ACTIVITY_ENDPOINT.format(activity_id=activity_id)
    activity = garth.connectapi(endpoint)
    return activity

@mcp.tool
def list_activities(
    limit: int = 20,
    start: int = 0,
    activityType: str | None = None,
    search: str | None = None,
) -> dict:
    """
    List activities (completed runs, rides, swims, etc.) from Garmin Connect.

    Args:
        limit: Number of activities to return (default=20)
        start: Starting position for pagination (default=0)
        activityType: Filter by activity type. Accepted values include:
            - "auto_racing", "backcountry_skiing_snowboarding_ws", "bouldering", "breathwork"
            - "cross_country_skiing_ws", "cycling", "diving", "e_sport", "fitness_equipment"
            - "hiking", "indoor_climbing", "motorcycling", "multi_sport", "offshore_grinding"
            - "onshore_grinding", "other", "resort_skiing_snowboarding_ws", "running"
            - "safety", "skate_skiing_ws", "surfing", "swimming", "walking"
            - "windsurfing", "winter_sports", "yoga"
        search: Search for activities containing this string in their name

    Returns:
        A dictionary containing a list of activities and pagination info.
    """
    params = {
        "limit": limit,
        "start": start
    }

    if activityType is not None:
        params["activityType"] = activityType

    if search is not None:
        params["search"] = search

    activities = garth.connectapi(LIST_ACTIVITIES_ENDPOINT, "GET", params=params)
    return {"activities": activities}

@mcp.tool
def get_activity_weather(activity_id: str) -> dict:
    """
    Get weather information for a specific activity.

    Args:
        activity_id: ID of the activity to retrieve weather for.

    Returns:
        Weather details as a dictionary containing temperature, conditions, etc.
    """
    endpoint = GET_ACTIVITY_WEATHER_ENDPOINT.format(activity_id=activity_id)
    weather = garth.connectapi(endpoint)
    return weather

@mcp.tool
def schedule_workout(workout_id: str, date: str) -> dict:
    """
    Schedule a workout on Garmin Connect.

    Args:
        workout_id: ID of the workout to schedule.
        date: Date to schedule the workout in ISO format (YYYY-MM-DD).

    Returns:
        workoutScheduleId: ID of the scheduled workout.

    Raises:
        ValueError: If the date format is incorrect.
        RuntimeError: If scheduling the workout fails.
    """

    # verify date format
    try:
        datetime.strptime(date, "%Y-%m-%d")
    except ValueError:
        raise ValueError("Date must be in ISO format (YYYY-MM-DD)")

    payload = {
        "date": date,
    }

    endpoint = SCHEDULE_WORKOUT_ENDPOINT.format(workout_id=workout_id)
    result = garth.connectapi(endpoint, method="POST", json=payload)
    workout_scheduled_id = result.get("workoutScheduleId")
    if workout_scheduled_id is None:
        raise RuntimeError(f"Scheduling workout failed: {result}")

    return {"workoutScheduleId": str(workout_scheduled_id)}


@mcp.tool
def unschedule_workout(workout_schedule_id: str) -> bool:
    """
    Remove a scheduled workout instance from the Garmin Connect calendar
    without deleting the underlying workout template.

    Args:
        workout_schedule_id: The schedule ID returned by `schedule_workout` or
            `bulk_upload_and_schedule_workouts` (also visible in `get_calendar`).

    Returns:
        True if unscheduling succeeded, False otherwise.
    """
    endpoint = UNSCHEDULE_WORKOUT_ENDPOINT.format(
        workout_schedule_id=workout_schedule_id
    )
    try:
        garth.connectapi(endpoint, method="DELETE")
        logger.info("Scheduled workout %s removed successfully", workout_schedule_id)
        return True
    except Exception as e:  # noqa: BLE001
        logger.error("Failed to unschedule workout %s: %s", workout_schedule_id, e)
        return False


@mcp.tool
def delete_workout(workout_id: str) -> bool:
    """
    Delete a workout from Garmin Connect.

    Args:
        workout_id: ID of the workout to delete.

    Returns:
        True if the deletion was successful, False otherwise.
    """
    endpoint = GET_WORKOUT_ENDPOINT.format(workout_id=workout_id)

    try:
        garth.connectapi(endpoint, method="DELETE")
        logger.info("Workout %s deleted successfully", workout_id)
        return True
    except Exception as e:  # noqa: BLE001
        logger.error("Failed to delete workout %s: %s", workout_id, e)
        return False

@mcp.tool
def upload_workout(workout_data: dict) -> dict:
    """
    Uploads a structured workout to Garmin Connect.

    Args:
        workout_data: Workout data in JSON format to upload. Use the `generate_workout_data_prompt` tool to create a prompt for the LLM to generate this data.

    Returns:
        The uploaded workout's ID on Garmin Connect.

    Raises:
        RuntimeError: If the upload fails or the workout ID is not returned.
    """

    logger.info("Workout data received from client: %s", workout_data)

    try:
        # Convert to Garmin payload format
        payload = make_payload(workout_data)

        # logging the payload for debugging
        logger.info("Payload to be sent to Garmin Connect: %s", payload)

        # Create workout on Garmin Connect
        result = garth.connectapi("/workout-service/workout", method="POST", json=payload)

        # logging the result for debugging
        logger.info("Response from Garmin Connect: %s", result)

        workout_id = result.get("workoutId")

        if workout_id is None:
            raise RuntimeError("No workout ID returned")

        return {"workoutId": str(workout_id)}

    except Exception as e:  # noqa: BLE001
        raise RuntimeError(f"Failed to upload workout to Garmin Connect: {e}")


@mcp.tool
def update_workout(workout_id: str, workout_data: dict) -> dict:
    """
    Update an existing structured workout on Garmin Connect in place.

    Args:
        workout_id: ID of the existing workout on Garmin Connect.
        workout_data: Full replacement workout data in the same JSON format accepted by
            `upload_workout` (name, optional description, type, and steps).

    Returns:
        Dictionary confirming the updated `workoutId` and `updated: True`.

    Raises:
        ValueError: If `workout_id` is empty.
        RuntimeError: If converting or updating the workout fails.
    """
    workout_id_str = str(workout_id).strip()
    if not workout_id_str:
        raise ValueError("workout_id must be a non-empty string")

    try:
        payload = make_payload(workout_data)
        payload["workoutId"] = (
            int(workout_id_str) if workout_id_str.isdigit() else workout_id_str
        )
        endpoint = GET_WORKOUT_ENDPOINT.format(workout_id=workout_id_str)
        garth.connectapi(endpoint, method="PUT", json=payload)
        logger.info("Workout %s updated successfully", workout_id_str)
        return {"workoutId": workout_id_str, "updated": True}
    except Exception as e:  # noqa: BLE001
        raise RuntimeError(f"Failed to update workout {workout_id_str}: {e}")


@mcp.tool
def calculate_training_zones(
    distance: str,
    time: str,
    max_hr: int | None = None,
    resting_hr: int | None = None,
) -> dict:
    """
    Calculate deterministic VDOT pace zones (Easy, Marathon, Threshold, Interval,
    Repetition), equivalent race predictions, and optional Heart Rate zones from a
    recent or goal race performance.

    Returns Garmin-ready decimal `min_per_km_range` values that can be passed directly
    into `upload_workout` or `bulk_upload_and_schedule_workouts`, eliminating LLM pace
    conversion errors.

    Args:
        distance: Race distance name ('5k', '10k', '15k', 'half', 'marathon', '50k')
            or a numeric distance in kilometers (e.g., '10' or '21.1').
        time: Finish time in 'MM:SS' or 'H:MM:SS' format (e.g., '21:30' or '3:30:00').
        max_hr: Optional maximum heart rate in bpm (100-240) to include 5 HR zones.
        resting_hr: Optional resting heart rate in bpm to use Karvonen Heart Rate Reserve
            (requires `max_hr`).

    Returns:
        Dictionary with `vdot`, `equivalent_races`, `pace_zones` (with `min_per_km_range`,
        `pace_km`, `pace_mi`), and optional `hr_zones`.
    """
    return compute_training_zones(
        distance=distance,
        time=time,
        max_hr=max_hr,
        resting_hr=resting_hr,
    )


@mcp.tool
def get_athlete_profile(days: int = 28) -> dict:
    """
    Fetch a comprehensive Garmin Connect athlete profile snapshot for personalized coaching:
    running/cycling VO2max, resting & max HR, weight, training status, HRV, daily summary,
    personal records, and a rolling N-day activity history summary (weekly volume, longest run,
    average pace, sport breakdown).

    Missing watch metrics degrade gracefully to None with a `warnings` list.

    Args:
        days: Lookback window in days for activity history aggregation (1-365, default=28).

    Returns:
        Structured athlete profile dictionary ready for AI coaching or importing into the
        open-garmin-coach web app.
    """
    return fetch_athlete_profile(days=days)


@mcp.tool
def get_training_readiness(date: str | None = None) -> dict:
    """
    Fetch daily Garmin Connect training readiness, training status, HRV, and wellness summary
    so an AI coach can adapt today's workout to real recovery.

    Args:
        date: Optional ISO date string (YYYY-MM-DD). Defaults to today.

    Returns:
        Dictionary with `date`, `readiness`, `training_status`, `hrv`, `daily_summary`,
        and any `warnings`.
    """
    return fetch_training_readiness(target_date=date)


@mcp.tool
def get_personal_records() -> dict:
    """
    Fetch Garmin Connect personal records (5K, 10K, Half Marathon, Marathon, longest run, etc.)
    to calibrate training paces from real race history.

    Returns:
        Dictionary containing `display_name`, `records`, and any `warnings`.
    """
    return fetch_personal_records()


@mcp.tool
def generate_training_block(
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
    """
    Generate a flexible, multi-week (1-16 weeks) periodized training block built around
    the athlete's real weekly availability, per-day time budgets, and blackout dates.

    Returns a complete `bulk_payload` validated through `make_payload()` that can be
    passed straight to `bulk_upload_and_schedule_workouts` (or customized first).

    Args:
        philosophy: Training methodology ('daniels', 'pfitzinger', 'higdon', 'polarized',
            'hansons', 'norwegian', or 'trail').
        distance: Goal/calibration race distance ('5k', '10k', 'half', 'marathon', '50k', or km).
        time: Race time in 'MM:SS' or 'H:MM:SS' format to derive VDOT zones.
        weeks: Number of weeks to generate (1-16, default=8).
        start_date: Optional Monday ISO date (YYYY-MM-DD). Defaults to next Monday.
        availability: Optional Mon-Sun schedule mapping each weekday ('mon'..'sun') to
            `{"slot": "off"|"easy"|"quality"|"long"|"cross", "max_minutes": int}` (or slot string).
        blackout_dates: Optional list of ISO dates (YYYY-MM-DD) when workouts should be skipped.
        max_hr: Optional max heart rate (bpm) for HR zone calibration.
        resting_hr: Optional resting heart rate (bpm) for Karvonen HRR zones.
        deload_every: Insert a cutback/deload week every N weeks (default=4).

    Returns:
        Summary with `vdot`, `pace_zones`, `hr_zones`, `week_summaries`,
        `skipped_blackout_dates`, and `bulk_payload`.
    """
    return build_training_block(
        philosophy=philosophy,
        distance=distance,
        time=time,
        weeks=weeks,
        start_date=start_date,
        availability=availability,
        blackout_dates=blackout_dates,
        max_hr=max_hr,
        resting_hr=resting_hr,
        deload_every=deload_every,
    )


@mcp.tool
def calculate_race_strategy(
    distance: str,
    target_time: str,
    strategy: str = "negative_split",
) -> dict:
    """
    Generate race-day checkpoint splits and a practical carb/gel fueling timeline.

    Args:
        distance: Race distance ('5k', '10k', 'half', 'marathon', '50k', or km).
        target_time: Goal finish time in 'MM:SS' or 'H:MM:SS' format.
        strategy: Pacing profile ('even', 'negative_split', or 'conservative_start').

    Returns:
        Dictionary with average paces, checkpoint splits, and fueling cues.
    """
    return compute_race_strategy(
        distance=distance,
        target_time=target_time,
        strategy=strategy,
    )


@mcp.tool
def export_block_to_ics(
    items: list[dict],
    calendar_name: str = "open-garmin-coach Training Plan",
    default_start_time: str | None = None,
) -> dict:
    """
    Export scheduled Garmin workout items to an RFC 5545 `.ics` calendar string
    compatible with Google Calendar, Apple Calendar, and Outlook so training
    sessions block time alongside real-life meetings.

    Args:
        items: List of `{"date": "YYYY-MM-DD", "workout": {...}}` entries.
        calendar_name: Calendar display title.
        default_start_time: Optional `HH:MM` 24-hour local start time (e.g., "06:30").
            If omitted, creates timezone-safe all-day events.

    Returns:
        Dictionary with `event_count` and `ics` text content.
    """
    ics_text = build_ics_calendar(
        items,
        calendar_name=calendar_name,
        default_start_time=default_start_time,
    )
    return {
        "event_count": ics_text.count("BEGIN:VEVENT"),
        "ics": ics_text,
    }


@mcp.tool
def check_calendar_conflicts(dates: list[str]) -> dict:
    """
    Inspect the athlete's existing Garmin Connect calendar before bulk-scheduling
    a new block to detect dates that already have scheduled workouts.

    Args:
        dates: List of candidate ISO dates (`YYYY-MM-DD`) to check.

    Returns:
        Dictionary with `checked_dates`, `conflicts` (date -> existing items),
        and `clear_dates`.
    """
    parsed_dates: list[tuple[str, datetime]] = []
    months_needed: set[tuple[int, int]] = set()
    for d in dates:
        try:
            dt = datetime.strptime(d, "%Y-%m-%d")
        except ValueError:
            raise ValueError(f"Date '{d}' must be in ISO format (YYYY-MM-DD)") from None
        parsed_dates.append((d, dt))
        months_needed.add((dt.year, dt.month))

    scheduled_by_date: dict[str, list[dict]] = {}
    for year, month in sorted(months_needed):
        endpoint = CALENDAR_MONTH_ENDPOINT.format(year=year, month=month - 1)
        cal = garth.connectapi(endpoint)
        cal_items = cal.get("calendarItems", []) if isinstance(cal, dict) else []
        for entry in cal_items:
            if not isinstance(entry, dict):
                continue
            item_date = entry.get("date")
            item_type = str(entry.get("itemType", "")).lower()
            if item_date and (item_type == "workout" or entry.get("workoutId") or entry.get("workouts")):
                scheduled_by_date.setdefault(item_date, []).append({
                    "id": entry.get("id") or entry.get("workoutId"),
                    "title": entry.get("title") or entry.get("workoutName") or "Scheduled workout",
                    "itemType": entry.get("itemType", "workout"),
                })

    conflicts: dict[str, list[dict]] = {}
    clear_dates: list[str] = []
    for iso, _ in parsed_dates:
        if iso in scheduled_by_date:
            conflicts[iso] = scheduled_by_date[iso]
        else:
            clear_dates.append(iso)

    return {
        "checked_dates": len(parsed_dates),
        "conflict_count": len(conflicts),
        "conflicts": conflicts,
        "clear_dates": clear_dates,
    }


@mcp.tool
def bulk_upload_and_schedule_workouts(
    items: list[dict],
    delay_seconds: float = 1.0,
) -> dict:
    """
    Upload and optionally schedule multiple structured workouts on Garmin Connect
    with built-in request pacing and per-item partial-failure reporting.

    Each item is validated locally (including its schedule date) before any Garmin
    API call is made for that item so malformed inputs do not leave orphaned workouts.
    If an item fails to upload or schedule, processing continues for the remaining
    items and the returned report records every workoutId, workoutScheduleId, and error.

    Args:
        items: List of workout entries. Each entry is a dictionary with:
            - "workout" (dict, required): Structured workout data compatible with `upload_workout`.
            - "date" (str, optional): ISO date string (YYYY-MM-DD) on which to schedule
              the workout after uploading. Omit or set to null to upload without scheduling.
        delay_seconds: Seconds to sleep between consecutive Garmin Connect API requests
            to avoid HTTP 429 rate limits (default: 1.0). Must be >= 0.

    Returns:
        A summary dictionary with counts (`total`, `succeeded`, `partial`, `failed`)
        and a `results` list containing per-item status, IDs, and any error details.

    Raises:
        ValueError: If `delay_seconds` is negative.
    """
    if delay_seconds < 0:
        raise ValueError("delay_seconds must be non-negative")

    results = []
    succeeded = 0
    partial = 0
    failed = 0
    api_call_made = False

    for index, item in enumerate(items):
        if not isinstance(item, dict):
            failed += 1
            results.append({
                "index": index,
                "name": None,
                "date": None,
                "status": "failed",
                "failedStage": "validate",
                "workoutId": None,
                "workoutScheduleId": None,
                "error": "Each item must be a dictionary with a 'workout' key",
            })
            continue

        workout = item.get("workout")
        date = item.get("date")
        name = workout.get("name") if isinstance(workout, dict) else None

        # Validate workout payload and date locally before calling Garmin API
        try:
            if not isinstance(workout, dict):
                raise TypeError("Item 'workout' must be a dictionary")

            if date is not None:
                if not isinstance(date, str):
                    raise TypeError("Date must be in ISO format (YYYY-MM-DD)")
                try:
                    datetime.strptime(date, "%Y-%m-%d")
                except ValueError:
                    raise ValueError("Date must be in ISO format (YYYY-MM-DD)")

            payload = make_payload(workout)
        except Exception as e:  # noqa: BLE001
            failed += 1
            results.append({
                "index": index,
                "name": name,
                "date": date,
                "status": "failed",
                "failedStage": "validate",
                "workoutId": None,
                "workoutScheduleId": None,
                "error": str(e),
            })
            continue

        # Upload workout
        if api_call_made and delay_seconds > 0:
            time.sleep(delay_seconds)
        api_call_made = True

        try:
            upload_result = garth.connectapi(
                CREATE_WORKOUT_ENDPOINT, method="POST", json=payload
            )
            workout_id = (
                upload_result.get("workoutId")
                if isinstance(upload_result, dict)
                else None
            )
            if workout_id is None:
                raise RuntimeError("No workout ID returned")
            workout_id = str(workout_id)
        except Exception as e:  # noqa: BLE001
            failed += 1
            results.append({
                "index": index,
                "name": name,
                "date": date,
                "status": "failed",
                "failedStage": "upload",
                "workoutId": None,
                "workoutScheduleId": None,
                "error": str(e),
            })
            continue

        # Schedule workout if date was provided
        if date is None:
            succeeded += 1
            results.append({
                "index": index,
                "name": name,
                "date": None,
                "status": "succeeded",
                "failedStage": None,
                "workoutId": workout_id,
                "workoutScheduleId": None,
                "error": None,
            })
            continue

        if delay_seconds > 0:
            time.sleep(delay_seconds)

        try:
            endpoint = SCHEDULE_WORKOUT_ENDPOINT.format(workout_id=workout_id)
            schedule_result = garth.connectapi(
                endpoint, method="POST", json={"date": date}
            )
            schedule_id = (
                schedule_result.get("workoutScheduleId")
                if isinstance(schedule_result, dict)
                else None
            )
            if schedule_id is None:
                raise RuntimeError(f"Scheduling workout failed: {schedule_result}")
        except Exception as e:  # noqa: BLE001
            partial += 1
            results.append({
                "index": index,
                "name": name,
                "date": date,
                "status": "partial",
                "failedStage": "schedule",
                "workoutId": workout_id,
                "workoutScheduleId": None,
                "error": str(e),
            })
            continue

        succeeded += 1
        results.append({
            "index": index,
            "name": name,
            "date": date,
            "status": "succeeded",
            "failedStage": None,
            "workoutId": workout_id,
            "workoutScheduleId": str(schedule_id),
            "error": None,
        })

    return {
        "total": len(items),
        "succeeded": succeeded,
        "partial": partial,
        "failed": failed,
        "results": results,
    }


@mcp.tool
def get_calendar(year: int, month: int, day: int | None = None, start: int = 1) -> dict:
    """
    Get calendar data from Garmin Connect for different time periods.

    Args:
        year: Year (e.g., 2025)
        month: Month (1-12)
        day: Day of month (1-31). If provided, gets corresponding weekly view that includes this day.
             If omitted, gets monthly view for the entire month.
        start: Day offset for weekly queries (defaults to 1). Controls which day of the week
               the 7-day period begins. Each increment shifts the start date forward by one day:
               - start=0: Week starts on Sunday
               - start=1: Week starts on Monday (DEFAULT)
               - start=2: Week starts on Tuesday
               - start=3: Week starts on Wednesday
               - start=4: Week starts on Thursday
               And so on. Different start values return different 7-day windows with varying
               calendar items, useful for different training schedules and calendar preferences.

    Returns:
        Calendar data with workouts and activities for the specified period.

    Raises:
        ValueError: If any of the date parameters are invalid.
    """
    # Input validation
    if not (1900 <= year <= 2100):
        raise ValueError(f"Year must be between 1900 and 2100, got {year}")

    if not (1 <= month <= 12):
        raise ValueError(f"Month must be between 1 and 12, got {month}")

    if day is not None and not (1 <= day <= 31):
        raise ValueError(f"Day must be between 1 and 31, got {day}")

    # Convert month from 1-based (human readable) to 0-based (Garmin API)
    garmin_month = month - 1

    if day is not None:
        # Weekly view
        endpoint = CALENDAR_WEEK_ENDPOINT.format(
            year=year, month=garmin_month, day=day, start=start
        )
        view_type = "week"
    else:
        # Monthly view (default)
        endpoint = CALENDAR_MONTH_ENDPOINT.format(
            year=year, month=garmin_month
        )
        view_type = "month"

    calendar_data = garth.connectapi(endpoint)

    return {
        "calendar": calendar_data,
        "view_type": view_type,
        "period": {
            "year": year,
            "month": month,
            "day": day,
            "start": start if day else None
        }
    }

@mcp.tool
def generate_workout_data_prompt(description: str) -> dict:
    """
    Generate prompt for LLM to create structured workout data based on a natural language description. The LLM
    should use the returned prompt to generate a JSON object that can then be used with the `upload_workout` tool.

    Args:
        description: Natural language description of the workout

    Returns:
        Prompt for the LLM to generate structured workout data
    """

    return {"prompt": f"""
    You are a fitness coach.
    Given the following workout description, create a structured JSON object that represents the workout.
    The generated JSON should be compatible with the `upload_workout` tool.

    Workout Description:
    {description}

    Requirements:
    - The output must be valid JSON.
    - Optionally include a top-level "description" string for workout-level notes (e.g., fueling, effort cues, logistics).
    - For pace targets, use decimal minutes per km (e.g., 4:40 min/km = 4.67 minutes per km)
    - For time-based steps, use stepDuration in seconds
    - For distance-based steps, use stepDistance with appropriate distanceUnit
    - Use the following structure for the workout object:
    {{
    "name": "Workout Name",
    "description": "Optional workout-level notes",
    "type": "running" | "cycling" | "swimming" | "cardio" | "strength",
    "steps": [
        {{
        "stepName": "Step Name",
        "stepDescription": "Description",
        "endConditionType": "time" | "distance",
        "stepDuration": duration_in_seconds,
        "stepDistance": distance_value,
        "distanceUnit": "m" | "km" | "mile",
        "stepType": "warmup" | "cooldown" | "interval" | "recovery" | "rest" | "repeat",
        "target": {{
            "type": "no target" | "pace" | "heart rate" | "power" | "cadence" | "speed",
            "value": [minValue, maxValue] | singleValue,
            "unit": "min_per_km" | "bpm" | "watts"
        }},
        "numberOfIterations": number,
        "steps": []
        }}
    ]
    }}

    Examples:
    - For 4:40 min/km pace: "value": 4.67 or "value": [4.5, 4.8]
    - For 160 bpm heart rate: "value": 160 or "value": [150, 170]
    - For no target: "type": "no target", "value": null, "unit": null
    """}


@mcp.tool
def get_preferences() -> dict:
    """
    Read the athlete's saved training preferences from ~/.open-garmin-coach/preferences.json.

    Includes long-run day/duration/terrain, easy-run caps, weekly fixed commitments,
    travel date ranges, A/B/C race priorities, max sessions/week, and units.
    Always call this before building or modifying a training plan so every workout
    respects the athlete's real-life constraints.
    """
    return load_preferences()


@mcp.tool
def set_preferences(preferences: dict) -> dict:
    """
    Update and save the athlete's training preferences to ~/.open-garmin-coach/preferences.json.

    Args:
        preferences: Full or partial preferences dict (merged safely with defaults).

    Returns:
        The normalized, saved preferences dictionary.
    """
    current = load_preferences()
    merged = {**current, **(preferences if isinstance(preferences, dict) else {})}
    return save_preferences(merged)


def _prompt_mfa() -> str:
    """Prompt interactively for a Garmin Connect MFA code."""
    return input("MFA code: ").strip()


def interactive_login(
    garth_home: str | None = None,
    export_token: bool = False,
) -> None:
    """Interactively log in to Garmin Connect and save session tokens."""
    target_home = garth_home or os.environ.get("GARTH_HOME", "~/.garth")

    try:
        email = input("Garmin Connect email: ").strip()
        password = getpass.getpass("Garmin Connect password: ")
    except (KeyboardInterrupt, EOFError):
        logger.error("Login cancelled.")
        sys.exit(1)
        return

    if not email or not password:
        logger.error("Email and password are required.")
        sys.exit(1)
        return

    try:
        garth.login(email, password, prompt_mfa=_prompt_mfa)
    except (KeyboardInterrupt, EOFError):
        logger.error("Login cancelled.")
        sys.exit(1)
    except Exception as e:  # noqa: BLE001
        logger.error("Login failed: %s", e)
        sys.exit(1)
    else:
        garth.save(target_home)
        print(f"Login successful. Tokens saved to {target_home}")
        if export_token:
            print(
                "\nGARTH_TOKEN (store this in a secret manager or environment variable, "
                "never commit it to git):"
            )
            print(garth.client.dumps())


def login():
    """Login to Garmin Connect."""
    garth_token = os.environ.get("GARTH_TOKEN")
    if garth_token:
        try:
            garth.client.loads(garth_token)
        except Exception as e:  # noqa: BLE001
            logger.error("Failed to load GARTH_TOKEN: %s", e)
            sys.exit(1)
        return

    garth_home = os.environ.get("GARTH_HOME", "~/.garth")
    try:
        garth.resume(garth_home)
    except Exception:  # noqa: BLE001
        email = os.environ.get("GARMIN_EMAIL")
        password = os.environ.get("GARMIN_PASSWORD")

        if not email or not password:
            raise ValueError(
                "Garmin email and password must be provided via environment variables "
                "(GARMIN_EMAIL, GARMIN_PASSWORD). Or set GARTH_TOKEN, or run "
                "'open-garmin-coach login' to authenticate interactively."
            )

        try:
            garth.login(email, password)
        except Exception as e:  # noqa: BLE001
            logger.error("Login failed: %s", e)
            sys.exit(1)
        else:
            # Save credentials for future use
            garth.save(garth_home)


def validate_workout_files(paths: list[str]) -> int:
    """Validate one or more workout or bulk-schedule JSON files offline via make_payload."""
    has_errors = False

    for raw_path in paths:
        file_path = Path(raw_path)
        try:
            data = json.loads(file_path.read_text(encoding="utf-8"))
        except Exception as e:  # noqa: BLE001
            print(f"FAIL  {raw_path}: could not read JSON ({e})", file=sys.stderr)
            has_errors = True
            continue

        if isinstance(data, dict) and isinstance(data.get("items"), list):
            item_errors = 0
            for idx, item in enumerate(data["items"]):
                try:
                    if not isinstance(item, dict) or not isinstance(item.get("workout"), dict):
                        raise TypeError("each item must be a dict with a 'workout' dict")
                    date = item.get("date")
                    if date is not None:
                        if not isinstance(date, str):
                            raise TypeError("date must be YYYY-MM-DD")
                        datetime.strptime(date, "%Y-%m-%d")
                    payload = make_payload(item["workout"])
                    dur = format_duration(payload["estimatedDurationInSecs"])
                    date_tag = f" [{date}]" if date else ""
                    print(
                        f"OK    {raw_path}#{idx}{date_tag}: {payload['workoutName']} "
                        f"({payload['sportType']['sportTypeKey']}, ~{dur})"
                    )
                except Exception as e:  # noqa: BLE001
                    print(f"FAIL  {raw_path}#{idx}: {e}", file=sys.stderr)
                    item_errors += 1
                    has_errors = True
            if item_errors == 0:
                print(f"VALID {raw_path}: {len(data['items'])} bulk workouts validated")
        elif isinstance(data, dict):
            try:
                payload = make_payload(data)
                dur = format_duration(payload["estimatedDurationInSecs"])
                steps = len(payload["workoutSegments"][0]["workoutSteps"])
                print(
                    f"OK    {raw_path}: {payload['workoutName']} "
                    f"({payload['sportType']['sportTypeKey']}, {steps} top-level steps, ~{dur})"
                )
            except Exception as e:  # noqa: BLE001
                print(f"FAIL  {raw_path}: {e}", file=sys.stderr)
                has_errors = True
        else:
            print(f"FAIL  {raw_path}: expected a JSON object", file=sys.stderr)
            has_errors = True

    return 1 if has_errors else 0


def cli_zones(
    distance: str,
    time_str: str,
    max_hr: int | None = None,
    resting_hr: int | None = None,
    as_json: bool = False,
) -> int:
    """Compute and print VDOT pace and optional HR zones to stdout."""
    try:
        result = compute_training_zones(
            distance=distance,
            time=time_str,
            max_hr=max_hr,
            resting_hr=resting_hr,
        )
    except ValueError as e:
        print(f"Error: {e}", file=sys.stderr)
        return 1

    if as_json:
        print(json.dumps(result, indent=2))
        return 0

    inp = result["input"]
    print(f"open-garmin-coach Training Zones — {inp['distance']} in {inp['time']} (VDOT {result['vdot']})")
    equiv = result["equivalent_races"]
    print(
        f"Equivalent Races:  5K {equiv['5k']}  |  10K {equiv['10k']}  |  "
        f"Half {equiv['half']}  |  Marathon {equiv['marathon']}"
    )
    print("\nPace Zones (Garmin JSON uses min_per_km):")
    for name, zone in result["pace_zones"].items():
        print(
            f"  {name.title():11s} {zone['pace_km']:16s}  ({zone['pace_mi']:16s})  "
            f"json={zone['min_per_km_range']}"
        )

    if "hr_zones" in result:
        hr = result["hr_zones"]
        print(f"\nHeart Rate Zones ({hr['method']}, max={hr['max_hr']} bpm):")
        for name, zone in hr["zones"].items():
            lo, hi = zone["bpm_range"]
            print(f"  {name:13s} {lo:>3d}–{hi:<3d} bpm  — {zone['description']}")

    return 0


def cli_profile(days: int = 28, out_path: str | None = None) -> int:
    """Authenticate and export a local Garmin athlete profile JSON snapshot."""
    login()
    try:
        snapshot = fetch_athlete_profile(days=days)
    except Exception as e:  # noqa: BLE001
        print(f"Error fetching Garmin profile: {e}", file=sys.stderr)
        return 1

    rendered = json.dumps(snapshot, indent=2)
    if out_path:
        target = Path(out_path)
        target.write_text(rendered + "\n", encoding="utf-8")
        athlete = snapshot["athlete"]
        hist = snapshot["history"]
        print(
            f"Saved Garmin profile snapshot to {target} "
            f"(VO2max: {athlete['vo2max_running']}, {hist['total_activities']} activities "
            f"in {days}d, {hist['avg_weekly_run_km']} km/wk)."
        )
        print("Tip: Keep this file out of git. Import it locally in the open-garmin-coach web app.")
    else:
        print(rendered)
    return 0


def cli_export_ics(
    input_path: str,
    out_path: str | None = None,
    start_time: str | None = None,
    calendar_name: str = "open-garmin-coach Training Plan",
) -> int:
    """Convert a bulk schedule JSON file into an RFC 5545 .ics calendar file."""
    try:
        raw = json.loads(Path(input_path).read_text(encoding="utf-8"))
        items = raw["items"] if isinstance(raw, dict) and isinstance(raw.get("items"), list) else []
        if not items:
            raise ValueError("Input JSON must contain a non-empty 'items' array with dates and workouts")
        ics_text = build_ics_calendar(
            items,
            calendar_name=calendar_name,
            default_start_time=start_time,
        )
    except Exception as e:  # noqa: BLE001
        print(f"Error exporting ICS: {e}", file=sys.stderr)
        return 1

    if out_path:
        Path(out_path).write_text(ics_text, encoding="utf-8")
        print(f"Exported {ics_text.count('BEGIN:VEVENT')} workouts to {out_path}")
    else:
        print(ics_text, end="")
    return 0


def cli_pace(distance: str, target_time: str, strategy: str = "negative_split", as_json: bool = False) -> int:
    """Print a race-day pacing and fueling plan."""
    try:
        plan = compute_race_strategy(distance=distance, target_time=target_time, strategy=strategy)
    except ValueError as e:
        print(f"Error: {e}", file=sys.stderr)
        return 1

    if as_json:
        print(json.dumps(plan, indent=2))
        return 0

    print(
        f"open-garmin-coach Race Strategy — {plan['distance']} in {plan['target_time']} "
        f"({plan['strategy']}, avg {plan['average_pace_km']} / {plan['average_pace_mi']})"
    )
    print("\nCheckpoint Splits:")
    for sp in plan["splits"]:
        print(
            f"  {sp['checkpoint_km']:>5.1f} km   {sp['segment_pace_km']:10s}  "
            f"({sp['segment_pace_mi']:10s})   elapsed {sp['elapsed']}"
        )
    if plan["fueling_cues"]:
        print("\nFueling Timeline:")
        for cue in plan["fueling_cues"]:
            print(f"  {cue['elapsed_min']:>3d} min   {cue['cue']}")
    return 0


def build_arg_parser() -> argparse.ArgumentParser:
    """Build the CLI argument parser for open-garmin-coach."""
    parser = argparse.ArgumentParser(
        prog="open-garmin-coach",
        description="open-garmin-coach — Garmin Connect Workouts MCP Server & CLI",
    )
    parser.add_argument(
        "--version",
        action="version",
        version=f"open-garmin-coach {__version__}",
    )
    subparsers = parser.add_subparsers(dest="command")

    login_parser = subparsers.add_parser(
        "login",
        help="Interactively log in to Garmin Connect and save tokens locally.",
    )
    login_parser.add_argument(
        "--garth-home",
        default=None,
        help="Directory to store Garmin session tokens (defaults to GARTH_HOME or ~/.garth).",
    )
    login_parser.add_argument(
        "--export-token",
        action="store_true",
        help="Print a serialized GARTH_TOKEN string after login for cloud/headless use.",
    )

    validate_parser = subparsers.add_parser(
        "validate",
        help="Validate workout or bulk-schedule JSON files locally without Garmin login.",
    )
    validate_parser.add_argument(
        "files",
        nargs="+",
        help="One or more JSON files to validate against Garmin Connect payload rules.",
    )

    zones_parser = subparsers.add_parser(
        "zones",
        help="Calculate VDOT pace zones and optional heart-rate zones from a race time.",
    )
    zones_parser.add_argument(
        "-d",
        "--distance",
        required=True,
        help="Race distance (5k, 10k, 15k, half, marathon, 50k, or km value).",
    )
    zones_parser.add_argument(
        "-t",
        "--time",
        required=True,
        help="Race finish time in MM:SS or H:MM:SS format (e.g., 45:00 or 3:30:00).",
    )
    zones_parser.add_argument(
        "--max-hr",
        type=int,
        default=None,
        help="Optional max heart rate in bpm (100-240) to compute HR zones.",
    )
    zones_parser.add_argument(
        "--resting-hr",
        type=int,
        default=None,
        help="Optional resting heart rate in bpm for Karvonen HRR zones (requires --max-hr).",
    )
    zones_parser.add_argument(
        "--json",
        action="store_true",
        dest="as_json",
        help="Output machine-readable JSON.",
    )

    profile_parser = subparsers.add_parser(
        "profile",
        help="Export your Garmin VO2max, HR, PRs, and recent activity history as local JSON for the web app.",
    )
    profile_parser.add_argument(
        "--days",
        type=int,
        default=28,
        help="Activity history lookback window in days (default: 28).",
    )
    profile_parser.add_argument(
        "--out",
        default=None,
        help="Write JSON snapshot to a local file instead of stdout (never commit to git).",
    )

    ics_parser = subparsers.add_parser(
        "export-ics",
        help="Convert a bulk training plan JSON file into an .ics file for Google/Apple Calendar.",
    )
    ics_parser.add_argument("file", help="Path to bulk schedule JSON file.")
    ics_parser.add_argument("--out", default=None, help="Output .ics path (defaults to stdout).")
    ics_parser.add_argument(
        "--start-time",
        default=None,
        help="Optional HH:MM local wall-clock start time (omit for all-day events).",
    )

    pace_parser = subparsers.add_parser(
        "pace",
        help="Generate race-day checkpoint splits and fueling cues.",
    )
    pace_parser.add_argument("-d", "--distance", required=True, help="Race distance (5k, 10k, half, marathon, 50k).")
    pace_parser.add_argument("-t", "--time", required=True, help="Goal finish time (MM:SS or H:MM:SS).")
    pace_parser.add_argument(
        "--strategy",
        default="negative_split",
        choices=["even", "negative_split", "conservative_start"],
        help="Pacing profile (default: negative_split).",
    )
    pace_parser.add_argument("--json", action="store_true", dest="as_json", help="Output JSON.")

    app_parser = subparsers.add_parser(
        "app",
        help="Launch the local open-garmin-coach web app with live Garmin sign-in, calendar, preferences, and AI coach.",
    )
    app_parser.add_argument(
        "--port",
        type=int,
        default=8765,
        help="Localhost port to bind to (default: 8765).",
    )
    app_parser.add_argument(
        "--no-browser",
        action="store_true",
        help="Do not automatically open the browser tab.",
    )
    app_parser.add_argument(
        "--demo",
        action="store_true",
        help="Start in offline demo mode with realistic sample Garmin data (no sign-in required).",
    )
    return parser


def main(argv: list[str] | None = None):
    """Main entry point for the console script."""
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    if args.command == "app":
        exit_code = run_app(
            port=args.port,
            open_browser=not args.no_browser,
            demo_mode=args.demo,
        )
        if exit_code != 0:
            sys.exit(exit_code)
        return

    if args.command == "login":
        interactive_login(garth_home=args.garth_home, export_token=args.export_token)
        return

    if args.command == "validate":
        exit_code = validate_workout_files(args.files)
        if exit_code != 0:
            sys.exit(exit_code)
        return

    if args.command == "zones":
        exit_code = cli_zones(
            distance=args.distance,
            time_str=args.time,
            max_hr=args.max_hr,
            resting_hr=args.resting_hr,
            as_json=args.as_json,
        )
        if exit_code != 0:
            sys.exit(exit_code)
        return

    if args.command == "profile":
        exit_code = cli_profile(days=args.days, out_path=args.out)
        if exit_code != 0:
            sys.exit(exit_code)
        return

    if args.command == "export-ics":
        exit_code = cli_export_ics(args.file, out_path=args.out, start_time=args.start_time)
        if exit_code != 0:
            sys.exit(exit_code)
        return

    if args.command == "pace":
        exit_code = cli_pace(args.distance, args.time, strategy=args.strategy, as_json=args.as_json)
        if exit_code != 0:
            sys.exit(exit_code)
        return

    login()
    mcp.run()


if __name__ == "__main__":
    main()
