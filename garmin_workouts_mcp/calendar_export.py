"""RFC 5545 ``.ics`` calendar exporter for Garmin Connect training plans.

Garmin Connect schedules structured workouts onto your watch, but does not block
time on Google Calendar, Apple Calendar, or Outlook. This module converts any
single workout or ``bulk_upload_and_schedule_workouts`` batch into a standards-
compliant ``.ics`` file with workout descriptions, estimated durations, and
optional morning/evening start-time reminders.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from .garmin_workout import make_payload
from .zones import format_duration


def _escape_ics_text(value: str) -> str:
    """Escape special characters per RFC 5545 Section 3.3.11."""
    return (
        value.replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\r\n", "\\n")
        .replace("\n", "\\n")
    )


def _fold_ics_line(line: str) -> str:
    """Fold lines longer than 75 octets using CRLF + single space."""
    if len(line) <= 75:
        return line
    chunks = [line[:75]]
    rest = line[75:]
    while rest:
        chunks.append(" " + rest[:74])
        rest = rest[74:]
    return "\r\n".join(chunks)


def build_ics_calendar(
    items: list[dict],
    *,
    calendar_name: str = "open-garmin-coach Training Plan",
    default_start_time: str | None = None,
) -> str:
    """Generate an RFC 5545 ``.ics`` calendar string from scheduled workout items.

    Args:
        items: List of ``{"date": "YYYY-MM-DD", "workout": {...}}`` dicts.
        calendar_name: Display name for ``X-WR-CALNAME``.
        default_start_time: Optional ``HH:MM`` local wall-clock start time (e.g. ``"06:30"``).
            When omitted, events are exported as all-day calendar entries so they stay
            timezone-agnostic across Google Calendar and Apple Calendar.

    Returns:
        Complete ``VCALENDAR`` string with CRLF line endings.
    """
    if default_start_time is not None:
        try:
            parsed_time = datetime.strptime(default_start_time, "%H:%M")
        except ValueError:
            raise ValueError("default_start_time must be in HH:MM (24-hour) format") from None
    else:
        parsed_time = None

    dtstamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//open-garmin-coach//Training Calendar//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{_escape_ics_text(calendar_name)}",
    ]

    for index, item in enumerate(items):
        if not isinstance(item, dict):
            continue
        date_str = item.get("date")
        workout = item.get("workout")
        if not date_str or not isinstance(workout, dict):
            continue

        day_dt = datetime.strptime(date_str, "%Y-%m-%d")
        payload = make_payload(workout)
        duration_secs = max(60, int(payload["estimatedDurationInSecs"]))
        name = payload["workoutName"]
        sport = payload["sportType"]["sportTypeKey"]
        desc_parts = []
        if payload.get("description"):
            desc_parts.append(str(payload["description"]))
        desc_parts.append(f"Sport: {sport} | Estimated duration: ~{format_duration(duration_secs)}")
        desc_parts.append("Synced via open-garmin-coach")
        description = "\n".join(desc_parts)

        uid = f"ogc-{date_str.replace('-', '')}-{index}@open-garmin-coach"
        lines.append("BEGIN:VEVENT")
        lines.append(f"UID:{uid}")
        lines.append(f"DTSTAMP:{dtstamp}")

        if parsed_time is not None:
            start_dt = day_dt.replace(hour=parsed_time.hour, minute=parsed_time.minute)
            end_dt = start_dt + timedelta(seconds=duration_secs)
            lines.append(f"DTSTART:{start_dt.strftime('%Y%m%dT%H%M%S')}")
            lines.append(f"DTEND:{end_dt.strftime('%Y%m%dT%H%M%S')}")
        else:
            next_day = day_dt + timedelta(days=1)
            lines.append(f"DTSTART;VALUE=DATE:{day_dt.strftime('%Y%m%d')}")
            lines.append(f"DTEND;VALUE=DATE:{next_day.strftime('%Y%m%d')}")

        lines.append(f"SUMMARY:{_escape_ics_text(name)}")
        lines.append(f"DESCRIPTION:{_escape_ics_text(description)}")
        lines.append("END:VEVENT")

    lines.append("END:VCALENDAR")
    return "\r\n".join(_fold_ics_line(line) for line in lines) + "\r\n"
