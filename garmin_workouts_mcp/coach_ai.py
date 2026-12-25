"""In-app AI coach proxy supporting Gemini (free tier), Claude, and OpenAI.

Uses only the Python standard library (``urllib.request``) so no extra
packages are required. Every proposed workout is validated through
``make_payload()`` before it is ever shown to the athlete or sent to Garmin.
"""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta
from typing import Any

from .garmin_workout import make_payload
from .planner import build_training_block_from_preferences
from .preferences import load_ai_config

WORKOUT_SCHEMA_HINT = """Each workout in actions.add must follow this exact JSON schema:
{
  "date": "YYYY-MM-DD",
  "workout": {
    "name": "Short workout title",
    "description": "1-2 sentence coaching cue",
    "type": "running",
    "steps": [
      {
        "stepName": "Warm-up",
        "stepDescription": "Easy jog",
        "endConditionType": "time",
        "stepDuration": 600,
        "stepType": "warmup",
        "target": {"type": "pace", "value": [5.4, 5.8], "unit": "min_per_km"}
      }
    ]
  }
}
Valid sport types: running, cycling, swimming, cardio, strength.
Valid stepType: warmup, cooldown, interval, recovery, rest, repeat (with numberOfIterations and nested steps).
Valid endConditionType: time (stepDuration in seconds) or distance (stepDistance + distanceUnit: m|km|mile).
Valid target.type: pace (min_per_km), heart rate (bpm), power (watts), no target (value: null, unit: null)."""


def build_coach_system_prompt(
    *,
    preferences: dict[str, Any],
    profile: dict[str, Any] | None,
    calendar_items: list[dict[str, Any]] | None,
    today: str | None = None,
) -> str:
    """Assemble a concise, constraint-aware system prompt for the AI coach."""
    today_iso = today or date.today().isoformat()
    compact_profile = {}
    if isinstance(profile, dict):
        athlete = profile.get("athlete") or {}
        hist = profile.get("history") or {}
        readiness = profile.get("readiness") or {}
        compact_profile = {
            "vo2max": athlete.get("vo2max_running"),
            "resting_hr": athlete.get("resting_hr"),
            "max_hr": athlete.get("max_hr"),
            "avg_weekly_run_km": hist.get("avg_weekly_run_km"),
            "longest_run_km": hist.get("longest_run_km"),
            "readiness_score": readiness.get("score") if isinstance(readiness, dict) else None,
        }

    upcoming = (calendar_items or [])[:40]
    return (
        "You are an encouraging, pragmatic running coach inside open-garmin-coach.\n"
        f"Today is {today_iso}.\n"
        "Always honor the athlete's preferences, fixed commitments, travel dates, "
        "long-run day/max duration, easy-run caps, and A/B/C race priorities.\n"
        "Speak plainly like a human coach — no technical jargon.\n\n"
        f"ATHLETE PREFERENCES:\n{json.dumps(preferences, indent=2)}\n\n"
        f"GARMIN TELEMETRY:\n{json.dumps(compact_profile, indent=2)}\n\n"
        f"CURRENT CALENDAR ITEMS:\n{json.dumps(upcoming, indent=2)}\n\n"
        f"{WORKOUT_SCHEMA_HINT}\n\n"
        "Respond ONLY with valid JSON (no markdown fences) matching:\n"
        "{\n"
        '  "reply": "Concise 2-4 sentence coaching response",\n'
        '  "actions": {\n'
        '    "add": [{"date": "YYYY-MM-DD", "workout": {...}}],\n'
        '    "move": [{"scheduleId": "...", "workoutId": "...", "from_date": "YYYY-MM-DD", "to_date": "YYYY-MM-DD", "title": "..."}],\n'
        '    "remove": [{"scheduleId": "...", "date": "YYYY-MM-DD", "title": "..."}]\n'
        "  }\n"
        "}\n"
        "If no calendar edits are needed, return empty arrays for add, move, and remove."
    )


def _extract_json_object(text: str) -> dict[str, Any]:
    """Parse JSON from an LLM response, tolerating accidental code fences."""
    cleaned = text.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, re.DOTALL)
    if fence:
        cleaned = fence.group(1)
    else:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end > start:
            cleaned = cleaned[start : end + 1]
    data = json.loads(cleaned)
    if not isinstance(data, dict):
        raise TypeError("AI response must be a JSON object")
    return data


def _http_post_json(url: str, payload: dict[str, Any], headers: dict[str, str], timeout: int = 45) -> dict[str, Any]:
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/json", **headers},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            detail = e.read().decode("utf-8")[:300]
        except (OSError, UnicodeDecodeError):
            detail = ""
        raise RuntimeError(f"AI provider HTTP {e.code}: {detail or e.reason}") from e
    except urllib.error.URLError as e:
        raise RuntimeError(f"Could not reach AI provider: {e.reason}") from e


def _call_provider(
    *,
    provider: str,
    model: str,
    api_key: str,
    system_prompt: str,
    messages: list[dict[str, str]],
) -> str:
    if provider == "gemini":
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model}:generateContent?key={api_key}"
        )
        contents = [
            {
                "role": "model" if m.get("role") == "assistant" else "user",
                "parts": [{"text": str(m.get("content", ""))}],
            }
            for m in messages[-10:]
        ]
        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": contents,
            "generationConfig": {"temperature": 0.4, "responseMimeType": "application/json"},
        }
        resp = _http_post_json(url, payload, headers={})
        candidates = resp.get("candidates") or []
        if not candidates:
            raise RuntimeError("Gemini returned no candidates")
        parts = candidates[0].get("content", {}).get("parts") or []
        return "".join(str(p.get("text", "")) for p in parts)

    if provider == "anthropic":
        url = "https://api.anthropic.com/v1/messages"
        anth_msgs = [
            {
                "role": "assistant" if m.get("role") == "assistant" else "user",
                "content": str(m.get("content", "")),
            }
            for m in messages[-10:]
        ]
        payload = {
            "model": model,
            "max_tokens": 4096,
            "system": system_prompt,
            "messages": anth_msgs,
        }
        resp = _http_post_json(
            url,
            payload,
            headers={"x-api-key": api_key, "anthropic-version": "2023-06-01"},
        )
        blocks = resp.get("content") or []
        return "".join(str(b.get("text", "")) for b in blocks if b.get("type") == "text")

    if provider == "openai":
        url = "https://api.openai.com/v1/chat/completions"
        oai_msgs = [{"role": "system", "content": system_prompt}] + [
            {
                "role": "assistant" if m.get("role") == "assistant" else "user",
                "content": str(m.get("content", "")),
            }
            for m in messages[-10:]
        ]
        payload = {
            "model": model,
            "temperature": 0.4,
            "response_format": {"type": "json_object"},
            "messages": oai_msgs,
        }
        resp = _http_post_json(
            url,
            payload,
            headers={"Authorization": f"Bearer {api_key}"},
        )
        choices = resp.get("choices") or []
        if not choices:
            raise RuntimeError("OpenAI returned no choices")
        return str(choices[0].get("message", {}).get("content", ""))

    raise ValueError(f"Unsupported AI provider '{provider}'")


def validate_coach_actions(raw_actions: dict[str, Any] | None) -> tuple[dict[str, list], list[str]]:
    """Validate every workout proposed by the AI through ``make_payload``."""
    actions = raw_actions if isinstance(raw_actions, dict) else {}
    valid_add: list[dict[str, Any]] = []
    valid_move: list[dict[str, Any]] = []
    valid_remove: list[dict[str, Any]] = []
    warnings: list[str] = []

    for idx, item in enumerate(actions.get("add") or []):
        if not isinstance(item, dict):
            continue
        iso = str(item.get("date") or "").strip()
        workout = item.get("workout")
        try:
            datetime.strptime(iso, "%Y-%m-%d")
            if not isinstance(workout, dict):
                raise TypeError("Missing workout object")
            payload = make_payload(workout)
            valid_add.append({
                "date": iso,
                "workout": workout,
                "estimated_minutes": round(payload["estimatedDurationInSecs"] / 60),
                "name": payload["workoutName"],
                "sport": payload["sportType"]["sportTypeKey"],
            })
        except Exception as e:  # noqa: BLE001
            warnings.append(f"Skipped invalid proposed workout #{idx + 1}: {e}")

    for item in actions.get("move") or []:
        if not isinstance(item, dict):
            continue
        to_date = str(item.get("to_date") or "").strip()
        sid = str(item.get("scheduleId") or "").strip()
        wid = str(item.get("workoutId") or "").strip()
        try:
            datetime.strptime(to_date, "%Y-%m-%d")
            if sid and wid:
                valid_move.append({
                    "scheduleId": sid,
                    "workoutId": wid,
                    "from_date": str(item.get("from_date") or ""),
                    "to_date": to_date,
                    "title": str(item.get("title") or "Workout"),
                })
        except ValueError:
            warnings.append(f"Skipped move with invalid date '{to_date}'")

    for item in actions.get("remove") or []:
        if not isinstance(item, dict):
            continue
        sid = str(item.get("scheduleId") or "").strip()
        if sid:
            valid_remove.append({
                "scheduleId": sid,
                "date": str(item.get("date") or ""),
                "title": str(item.get("title") or "Workout"),
            })

    return {"add": valid_add, "move": valid_move, "remove": valid_remove}, warnings


def offline_coach_reply(
    *,
    prompt: str,
    preferences: dict[str, Any],
    profile: dict[str, Any] | None,
    calendar_items: list[dict[str, Any]] | None,
) -> dict[str, Any]:
    """Deterministic no-API-key fallback coach for common planning requests."""
    lower = prompt.strip().lower()
    today = date.today()
    athlete = (profile or {}).get("athlete") or {}
    max_hr = athlete.get("max_hr")
    resting_hr = athlete.get("resting_hr")

    # Detect "build / generate N week plan"
    week_match = re.search(r"(\d{1,2})\s*[- ]?week", lower)
    wants_plan = any(k in lower for k in ("plan", "block", "schedule", "build", "generate", "prepare"))
    if wants_plan or week_match:
        weeks = int(week_match.group(1)) if week_match else 4
        weeks = max(1, min(26, weeks))
        until_race = "until race" in lower or "to race" in lower
        existing_dates = {
            str(it.get("date"))
            for it in (calendar_items or [])
            if it.get("kind") == "workout" and it.get("date")
        }
        block = build_training_block_from_preferences(
            preferences,
            weeks=weeks,
            until_race=until_race,
            max_hr=max_hr,
            resting_hr=resting_hr,
            existing_dates=existing_dates,
        )
        raw_actions = {"add": block["bulk_payload"]["items"], "move": [], "remove": []}
        actions, warnings = validate_coach_actions(raw_actions)
        return {
            "mode": "offline",
            "reply": (
                f"I built a {block['weeks']}-week {block['philosophy'].title()} block "
                f"({len(actions['add'])} sessions, starting {block['start_date']}) "
                "using your preferences, commitments, and race calendar. "
                "Review the preview below and click Apply to sync to Garmin."
            ),
            "actions": actions,
            "warnings": warnings,
        }

    # Detect "easy run" or "recovery"
    if any(k in lower for k in ("easy", "recovery", "shakeout", "jog")):
        target_day = today + timedelta(days=1)
        mins = int(preferences.get("easy_run", {}).get("typical_minutes") or 40)
        workout = {
            "name": f"Easy Shakeout ({mins}m)",
            "description": "Conversational aerobic run respecting your easy-run cap.",
            "type": "running",
            "steps": [
                {
                    "stepName": "Easy Aerobic",
                    "stepDescription": "Relaxed conversational effort",
                    "endConditionType": "time",
                    "stepDuration": mins * 60,
                    "stepType": "interval",
                    "target": {"type": "no target", "value": None, "unit": None},
                }
            ],
        }
        actions, warnings = validate_coach_actions(
            {"add": [{"date": target_day.isoformat(), "workout": workout}], "move": [], "remove": []}
        )
        return {
            "mode": "offline",
            "reply": f"Added a {mins}-minute easy shakeout for tomorrow ({target_day.isoformat()}). Click Apply to save it to Garmin.",
            "actions": actions,
            "warnings": warnings,
        }

    return {
        "mode": "offline",
        "reply": (
            "I'm running in local no-AI mode right now. Try asking me to "
            "'Build a 6-week plan' or 'Add an easy recovery run tomorrow' — "
            "or paste a free Gemini API key in Settings to unlock full conversational AI coaching."
        ),
        "actions": {"add": [], "move": [], "remove": []},
        "warnings": [],
    }


def ask_coach(
    *,
    messages: list[dict[str, str]],
    preferences: dict[str, Any],
    profile: dict[str, Any] | None,
    calendar_items: list[dict[str, Any]] | None,
    demo_mode: bool = False,
) -> dict[str, Any]:
    """Run an AI coaching turn using the locally saved API key, or offline fallback."""
    if not messages:
        raise ValueError("At least one message is required")

    cfg = load_ai_config()
    last_user = str(messages[-1].get("content", "")).strip()

    if demo_mode or not cfg["api_key"]:
        return offline_coach_reply(
            prompt=last_user,
            preferences=preferences,
            profile=profile,
            calendar_items=calendar_items,
        )

    system_prompt = build_coach_system_prompt(
        preferences=preferences,
        profile=profile,
        calendar_items=calendar_items,
    )
    raw_text = _call_provider(
        provider=cfg["provider"],
        model=cfg["model"],
        api_key=cfg["api_key"],
        system_prompt=system_prompt,
        messages=messages,
    )
    parsed = _extract_json_object(raw_text)
    actions, warnings = validate_coach_actions(parsed.get("actions"))
    return {
        "mode": cfg["provider"],
        "model": cfg["model"],
        "reply": str(parsed.get("reply") or "Here is what I suggest for your calendar."),
        "actions": actions,
        "warnings": warnings,
    }
