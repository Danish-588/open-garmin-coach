"""Local web application server for open-garmin-coach.

Binds strictly to ``127.0.0.1`` and serves the athlete-first UI alongside a
JSON API that talks directly to Garmin Connect (via ``garth``) on the user's
own machine. Credentials and optional AI API keys never leave the local machine.
"""

from __future__ import annotations

import copy
import json
import logging
import mimetypes
import os
import secrets
import threading
import time
import webbrowser
from datetime import date, datetime, timedelta
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

import garth

from .coach_ai import ask_coach
from .garmin_workout import make_payload
from .planner import build_training_block_from_preferences
from .preferences import (
    clear_ai_config,
    get_public_ai_status,
    load_preferences,
    save_ai_config,
    save_preferences,
)
from .profile import fetch_athlete_profile

logger = logging.getLogger(__name__)

WEBUI_DIR = Path(__file__).parent / "webui"
CALENDAR_MONTH_ENDPOINT = "/calendar-service/year/{year}/month/{month}"
CREATE_WORKOUT_ENDPOINT = "/workout-service/workout"
GET_WORKOUT_ENDPOINT = "/workout-service/workout/{workout_id}"
LIST_WORKOUTS_ENDPOINT = "/workout-service/workouts"
SCHEDULE_WORKOUT_ENDPOINT = "/workout-service/schedule/{workout_id}"
UNSCHEDULE_WORKOUT_ENDPOINT = "/workout-service/schedule/{schedule_id}"


def _build_demo_state() -> dict[str, Any]:
    """Generate realistic demo Garmin profile & calendar around today's date."""
    today = date.today()
    items: list[dict[str, Any]] = []
    workouts_db: dict[str, dict[str, Any]] = {}

    # Completed activities over the past 14 days
    past_templates = [
        (-13, "Easy Aerobic Run", "running", 8.2, 2760, 141),
        (-11, "Threshold Cruise 4x6m", "running", 11.4, 3320, 166),
        (-9, "Recovery Jog", "running", 6.5, 2280, 136),
        (-7, "Sunday Long Run", "running", 19.6, 6540, 149),
        (-5, "Track Intervals 6x800m", "running", 10.2, 3100, 171),
        (-3, "Easy Run + Strides", "running", 8.8, 2940, 143),
        (-1, "Shakeout Run", "running", 6.0, 2040, 138),
    ]
    for idx, (offset, title, sport, km, dur, hr) in enumerate(past_templates, start=1):
        d = (today + timedelta(days=offset)).isoformat()
        items.append({
            "kind": "activity",
            "id": f"demo-act-{idx}",
            "activityId": f"demo-act-{idx}",
            "date": d,
            "title": title,
            "sport": sport,
            "distanceKm": km,
            "durationSecs": dur,
            "avgHr": hr,
        })

    # Upcoming scheduled workouts over the next 21 days
    upcoming_templates = [
        (
            0,
            "Threshold Cruise — 4x6m",
            "running",
            3360,
            "Controlled threshold reps with 60s float jogs. Keep rhythm relaxed.",
            [
                {"stepName": "Warm-up", "stepDescription": "Easy jog", "endConditionType": "time", "stepDuration": 600, "stepType": "warmup", "target": {"type": "pace", "value": [5.4, 5.8], "unit": "min_per_km"}},
                {
                    "stepName": "4x Threshold",
                    "stepType": "repeat",
                    "numberOfIterations": 4,
                    "steps": [
                        {"stepName": "Threshold Rep", "stepDescription": "Comfortably hard", "endConditionType": "time", "stepDuration": 360, "stepType": "interval", "target": {"type": "pace", "value": [4.35, 4.5], "unit": "min_per_km"}},
                        {"stepName": "Jog Float", "stepDescription": "60s easy", "endConditionType": "time", "stepDuration": 60, "stepType": "recovery", "target": {"type": "no target", "value": None, "unit": None}},
                    ],
                },
                {"stepName": "Cool-down", "stepDescription": "Easy jog", "endConditionType": "time", "stepDuration": 600, "stepType": "cooldown", "target": {"type": "pace", "value": [5.5, 5.9], "unit": "min_per_km"}},
            ],
        ),
        (
            2,
            "Easy Aerobic + Strides",
            "running",
            2700,
            "Conversational aerobic run finished with 4x20s smooth strides.",
            [
                {"stepName": "Easy Aerobic", "stepDescription": "Conversational", "endConditionType": "time", "stepDuration": 2400, "stepType": "interval", "target": {"type": "pace", "value": [5.35, 5.75], "unit": "min_per_km"}},
                {"stepName": "4x Strides", "stepType": "repeat", "numberOfIterations": 4, "steps": [
                    {"stepName": "Stride", "stepDescription": "Smooth fast turnover", "endConditionType": "time", "stepDuration": 20, "stepType": "interval", "target": {"type": "no target", "value": None, "unit": None}},
                    {"stepName": "Walk/Jog", "stepDescription": "Full recovery", "endConditionType": "time", "stepDuration": 40, "stepType": "recovery", "target": {"type": "no target", "value": None, "unit": None}},
                ]},
            ],
        ),
        (
            4,
            "VO2max 5x3m Hills",
            "running",
            3180,
            "Strong uphill efforts at 5K effort; jog back down smoothly.",
            [
                {"stepName": "Warm-up", "stepDescription": "Easy jog", "endConditionType": "time", "stepDuration": 600, "stepType": "warmup", "target": {"type": "pace", "value": [5.4, 5.8], "unit": "min_per_km"}},
                {"stepName": "5x Hill Reps", "stepType": "repeat", "numberOfIterations": 5, "steps": [
                    {"stepName": "Uphill Rep", "stepDescription": "Strong steady drive", "endConditionType": "time", "stepDuration": 180, "stepType": "interval", "target": {"type": "pace", "value": [4.1, 4.3], "unit": "min_per_km"}},
                    {"stepName": "Easy Jog Down", "stepDescription": "Drop heart rate", "endConditionType": "time", "stepDuration": 120, "stepType": "recovery", "target": {"type": "no target", "value": None, "unit": None}},
                ]},
                {"stepName": "Cool-down", "stepDescription": "Easy jog", "endConditionType": "time", "stepDuration": 480, "stepType": "cooldown", "target": {"type": "pace", "value": [5.5, 5.9], "unit": "min_per_km"}},
            ],
        ),
        (
            6,
            "Progressive Long Run (100m)",
            "running",
            6000,
            "75m relaxed aerobic base + 25m steady marathon rhythm. Practice fueling.",
            [
                {"stepName": "Aerobic Base", "stepDescription": "Conversational effort", "endConditionType": "time", "stepDuration": 4500, "stepType": "interval", "target": {"type": "pace", "value": [5.35, 5.75], "unit": "min_per_km"}},
                {"stepName": "Steady Finish", "stepDescription": "Controlled marathon pace", "endConditionType": "time", "stepDuration": 1500, "stepType": "interval", "target": {"type": "pace", "value": [4.7, 4.9], "unit": "min_per_km"}},
            ],
        ),
        (
            9,
            "Easy Recovery Run",
            "running",
            2400,
            "Keep effort strictly conversational — absorb Sunday's long run.",
            [
                {"stepName": "Easy Run", "stepDescription": "Conversational", "endConditionType": "time", "stepDuration": 2400, "stepType": "interval", "target": {"type": "pace", "value": [5.45, 5.85], "unit": "min_per_km"}},
            ],
        ),
        (
            13,
            "Endurance Long Run (110m)",
            "running",
            6600,
            "Steady time on feet. Fuel every 35 minutes.",
            [
                {"stepName": "Endurance Base", "stepDescription": "Relaxed steady", "endConditionType": "time", "stepDuration": 6600, "stepType": "interval", "target": {"type": "pace", "value": [5.35, 5.75], "unit": "min_per_km"}},
            ],
        ),
    ]
    for idx, (offset, title, sport, dur, desc, steps) in enumerate(upcoming_templates, start=1):
        wid = f"demo-w-{idx}"
        sid = f"demo-s-{idx}"
        d = (today + timedelta(days=offset)).isoformat()
        workouts_db[wid] = {
            "workoutId": wid,
            "name": title,
            "description": desc,
            "type": sport,
            "steps": steps,
        }
        items.append({
            "kind": "workout",
            "id": sid,
            "scheduleId": sid,
            "workoutId": wid,
            "date": d,
            "title": title,
            "sport": sport,
            "durationSecs": dur,
            "description": desc,
        })

    profile = {
        "schema_version": 1,
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "athlete": {
            "display_name": "Alex (Demo)",
            "vo2max_running": 54.2,
            "vo2max_cycling": None,
            "resting_hr": 48,
            "max_hr": 191,
            "lactate_threshold_hr": 172,
        },
        "readiness": {
            "score": 82,
            "level": "HIGH",
            "hrv_status": "BALANCED",
            "training_status": "PRODUCTIVE",
        },
        "history": {
            "window_days": 28,
            "total_activities": 18,
            "total_distance_km": 194.6,
            "total_duration_hours": 17.8,
            "avg_weekly_distance_km": 48.7,
            "avg_weekly_run_km": 48.7,
            "longest_run_km": 21.4,
            "avg_run_pace_min_per_km": 5.24,
            "avg_hr": 146,
            "max_hr_observed": 184,
            "weekly_volume": [
                {"week_start": (today - timedelta(days=21)).isoformat(), "distance_km": 44.2},
                {"week_start": (today - timedelta(days=14)).isoformat(), "distance_km": 50.8},
                {"week_start": (today - timedelta(days=7)).isoformat(), "distance_km": 54.1},
                {"week_start": today.isoformat(), "distance_km": 45.5},
            ],
        },
        "personal_records": [
            {"label": "5K", "time": "20:14"},
            {"label": "10K", "time": "42:08"},
            {"label": "Half Marathon", "time": "1:33:40"},
        ],
        "warnings": [],
    }
    return {
        "profile": profile,
        "calendar": items,
        "workouts": workouts_db,
        "next_id": 100,
    }


def _normalize_garmin_calendar(raw_cal: Any) -> list[dict[str, Any]]:
    """Extract both scheduled workouts and completed activities from a Garmin month response."""
    if not isinstance(raw_cal, dict):
        return []
    out: list[dict[str, Any]] = []
    for item in raw_cal.get("calendarItems") or []:
        if not isinstance(item, dict):
            continue
        itype = str(item.get("itemType") or "").lower()
        iso = str(item.get("date") or "")[:10]
        if not iso:
            continue
        if itype == "workout":
            sid = str(item.get("id") or "")
            wid = str(item.get("workoutId") or "")
            out.append({
                "kind": "workout",
                "id": sid or wid,
                "scheduleId": sid,
                "workoutId": wid,
                "date": iso,
                "title": str(item.get("title") or "Scheduled Workout"),
                "sport": str(item.get("sportTypeKey") or "running"),
                "durationSecs": int(item.get("duration") or 0),
                "description": str(item.get("description") or ""),
            })
        elif itype == "activity":
            aid = str(item.get("id") or "")
            dist_m = float(item.get("distance") or 0.0)
            out.append({
                "kind": "activity",
                "id": aid,
                "activityId": aid,
                "date": iso,
                "title": str(item.get("title") or "Completed Activity"),
                "sport": str(item.get("activityTypeId") or item.get("sportTypeKey") or "running"),
                "distanceKm": round(dist_m / 1000.0, 2) if dist_m else None,
                "durationSecs": int(item.get("duration") or 0),
                "avgHr": item.get("averageHR"),
            })
    return out


class CoachAppState:
    """Thread-safe state container for the local open-garmin-coach server."""

    def __init__(self, *, demo_mode: bool = False, garth_home: str | None = None) -> None:
        self.lock = threading.RLock()
        self.csrf_token = secrets.token_urlsafe(24)
        self.garth_home = os.path.expanduser(garth_home or os.environ.get("GARTH_HOME", "~/.garth"))
        self.demo_mode = demo_mode
        self.authenticated = False
        self.auth_source = "none"  # "none" | "garth_token" | "saved_session" | "login" | "demo"
        self.pending_mfa: dict[str, dict[str, Any]] = {}
        self.cached_profile: dict[str, Any] | None = None
        self.demo = _build_demo_state()

        if demo_mode:
            self.authenticated = True
            self.auth_source = "demo"
        else:
            self._try_resume_existing()

    def _try_resume_existing(self) -> None:
        """Silently resume a saved Garmin session if GARTH_TOKEN or ~/.garth exists."""
        garth_token = os.environ.get("GARTH_TOKEN")
        if garth_token:
            try:
                garth.client.loads(garth_token)
                self.authenticated = True
                self.auth_source = "garth_token"
                return
            except Exception as e:  # noqa: BLE001
                logger.warning("Could not load GARTH_TOKEN: %s", e)

        try:
            garth.resume(self.garth_home)
            self.authenticated = True
            self.auth_source = "saved_session"
        except Exception:  # noqa: BLE001
            self.authenticated = False
            self.auth_source = "none"

    def enter_demo(self) -> dict[str, Any]:
        with self.lock:
            self.demo_mode = True
            self.authenticated = True
            self.auth_source = "demo"
            return self.session_info()

    def session_info(self) -> dict[str, Any]:
        with self.lock:
            return {
                "authenticated": self.authenticated,
                "demo": self.demo_mode,
                "auth_source": self.auth_source,
                "csrf_token": self.csrf_token,
                "ai": get_public_ai_status(),
            }

    def start_login(self, email: str, password: str) -> dict[str, Any]:
        if not email or not password:
            raise ValueError("Email and password are required")

        with self.lock:
            result = garth.client.login(email, password, return_on_mfa=True)
            if isinstance(result, tuple) and len(result) == 2 and result[0] == "needs_mfa":
                mfa_token = secrets.token_urlsafe(18)
                self.pending_mfa[mfa_token] = {
                    "state": result[1],
                    "created_at": time.time(),
                }
                return {"status": "mfa_required", "mfa_token": mfa_token}

            garth.save(self.garth_home)
            self.demo_mode = False
            self.authenticated = True
            self.auth_source = "login"
            self.cached_profile = None
            return {"status": "authenticated", "session": self.session_info()}

    def complete_mfa(self, mfa_token: str, code: str) -> dict[str, Any]:
        if not mfa_token or not code:
            raise ValueError("MFA token and code are required")

        with self.lock:
            entry = self.pending_mfa.pop(mfa_token, None)
            if not entry:
                raise ValueError("MFA session expired. Please sign in again.")
            garth.client.resume_login(entry["state"], code.strip())
            garth.save(self.garth_home)
            self.demo_mode = False
            self.authenticated = True
            self.auth_source = "login"
            self.cached_profile = None
            return {"status": "authenticated", "session": self.session_info()}

    def logout(self) -> dict[str, Any]:
        with self.lock:
            was_demo = self.demo_mode
            self.demo_mode = False
            self.authenticated = False
            self.auth_source = "none"
            self.cached_profile = None
            self.pending_mfa.clear()
            if not was_demo and not os.environ.get("GARTH_TOKEN"):
                for fname in ("oauth1_token.json", "oauth2_token.json"):
                    fpath = Path(self.garth_home) / fname
                    if fpath.exists():
                        try:
                            fpath.unlink()
                        except OSError:
                            pass
            return self.session_info()

    def get_profile(self, *, refresh: bool = False) -> dict[str, Any]:
        with self.lock:
            if not self.authenticated:
                raise PermissionError("Not signed in to Garmin Connect")
            if self.demo_mode:
                return copy.deepcopy(self.demo["profile"])
            if self.cached_profile is None or refresh:
                self.cached_profile = fetch_athlete_profile(days=28)
            return self.cached_profile

    def get_calendar(self, year: int, month: int) -> dict[str, Any]:
        """Return scheduled workouts and completed activities for a 1-based month."""
        if not (1 <= month <= 12):
            raise ValueError("month must be between 1 and 12")
        with self.lock:
            if not self.authenticated:
                raise PermissionError("Not signed in to Garmin Connect")
            prefix = f"{year:04d}-{month:02d}-"
            if self.demo_mode:
                items = [copy.deepcopy(it) for it in self.demo["calendar"] if it["date"].startswith(prefix)]
                return {"year": year, "month": month, "items": items}
            endpoint = CALENDAR_MONTH_ENDPOINT.format(year=year, month=month - 1)
            raw = garth.connectapi(endpoint)
            return {"year": year, "month": month, "items": _normalize_garmin_calendar(raw)}

    def get_workout(self, workout_id: str) -> dict[str, Any]:
        with self.lock:
            if not self.authenticated:
                raise PermissionError("Not signed in to Garmin Connect")
            if self.demo_mode:
                w = self.demo["workouts"].get(workout_id)
                if not w:
                    raise KeyError(f"Workout '{workout_id}' not found")
                return copy.deepcopy(w)
            endpoint = GET_WORKOUT_ENDPOINT.format(workout_id=workout_id)
            return garth.connectapi(endpoint) or {}

    def schedule_workout(self, *, iso_date: str, workout: dict[str, Any]) -> dict[str, Any]:
        datetime.strptime(iso_date, "%Y-%m-%d")
        payload = make_payload(workout)
        with self.lock:
            if not self.authenticated:
                raise PermissionError("Not signed in to Garmin Connect")
            if self.demo_mode:
                self.demo["next_id"] += 1
                nid = self.demo["next_id"]
                wid = f"demo-w-{nid}"
                sid = f"demo-s-{nid}"
                w_copy = copy.deepcopy(workout)
                w_copy["workoutId"] = wid
                self.demo["workouts"][wid] = w_copy
                entry = {
                    "kind": "workout",
                    "id": sid,
                    "scheduleId": sid,
                    "workoutId": wid,
                    "date": iso_date,
                    "title": payload["workoutName"],
                    "sport": payload["sportType"]["sportTypeKey"],
                    "durationSecs": int(payload["estimatedDurationInSecs"]),
                    "description": str(workout.get("description") or ""),
                }
                self.demo["calendar"].append(entry)
                return {"workoutId": wid, "scheduleId": sid, "item": entry}

            created = garth.connectapi(CREATE_WORKOUT_ENDPOINT, "POST", json=payload)
            wid = str((created or {}).get("workoutId") or "")
            if not wid:
                raise RuntimeError("Garmin did not return a workoutId")
            sched = garth.connectapi(
                SCHEDULE_WORKOUT_ENDPOINT.format(workout_id=wid),
                "POST",
                json={"date": iso_date},
            )
            sid = str((sched or {}).get("workoutScheduleId") or "")
            return {
                "workoutId": wid,
                "scheduleId": sid,
                "item": {
                    "kind": "workout",
                    "id": sid or wid,
                    "scheduleId": sid,
                    "workoutId": wid,
                    "date": iso_date,
                    "title": payload["workoutName"],
                    "sport": payload["sportType"]["sportTypeKey"],
                    "durationSecs": int(payload["estimatedDurationInSecs"]),
                    "description": str(workout.get("description") or ""),
                },
            }

    def move_workout(self, *, schedule_id: str, workout_id: str, to_date: str) -> dict[str, Any]:
        datetime.strptime(to_date, "%Y-%m-%d")
        with self.lock:
            if not self.authenticated:
                raise PermissionError("Not signed in to Garmin Connect")
            if self.demo_mode:
                for it in self.demo["calendar"]:
                    if it.get("kind") == "workout" and (
                        it.get("scheduleId") == schedule_id or it.get("id") == schedule_id
                    ):
                        it["date"] = to_date
                        return {"scheduleId": it["scheduleId"], "workoutId": it["workoutId"], "date": to_date}
                raise KeyError(f"Scheduled workout '{schedule_id}' not found")

            if schedule_id:
                garth.connectapi(
                    UNSCHEDULE_WORKOUT_ENDPOINT.format(schedule_id=schedule_id),
                    "DELETE",
                )
            sched = garth.connectapi(
                SCHEDULE_WORKOUT_ENDPOINT.format(workout_id=workout_id),
                "POST",
                json={"date": to_date},
            )
            new_sid = str((sched or {}).get("workoutScheduleId") or "")
            return {"scheduleId": new_sid, "workoutId": workout_id, "date": to_date}

    def update_workout(self, *, workout_id: str, workout: dict[str, Any]) -> dict[str, Any]:
        payload = make_payload(workout)
        with self.lock:
            if not self.authenticated:
                raise PermissionError("Not signed in to Garmin Connect")
            if self.demo_mode:
                w_copy = copy.deepcopy(workout)
                w_copy["workoutId"] = workout_id
                self.demo["workouts"][workout_id] = w_copy
                for it in self.demo["calendar"]:
                    if it.get("workoutId") == workout_id:
                        it["title"] = payload["workoutName"]
                        it["durationSecs"] = int(payload["estimatedDurationInSecs"])
                        it["description"] = str(workout.get("description") or "")
                return {"workoutId": workout_id, "title": payload["workoutName"]}

            payload["workoutId"] = int(workout_id) if workout_id.isdigit() else workout_id
            garth.connectapi(
                GET_WORKOUT_ENDPOINT.format(workout_id=workout_id),
                "PUT",
                json=payload,
            )
            return {"workoutId": workout_id, "title": payload["workoutName"]}

    def unschedule_workout(self, *, schedule_id: str) -> dict[str, Any]:
        with self.lock:
            if not self.authenticated:
                raise PermissionError("Not signed in to Garmin Connect")
            if self.demo_mode:
                before = len(self.demo["calendar"])
                self.demo["calendar"] = [
                    it
                    for it in self.demo["calendar"]
                    if not (it.get("kind") == "workout" and (it.get("scheduleId") == schedule_id or it.get("id") == schedule_id))
                ]
                if len(self.demo["calendar"]) == before:
                    raise KeyError(f"Scheduled workout '{schedule_id}' not found")
                return {"removed": schedule_id}

            garth.connectapi(
                UNSCHEDULE_WORKOUT_ENDPOINT.format(schedule_id=schedule_id),
                "DELETE",
            )
            return {"removed": schedule_id}

    def apply_actions(self, actions: dict[str, Any]) -> dict[str, Any]:
        """Execute a confirmed batch of add/move/remove actions against Garmin."""
        results = {"added": [], "moved": [], "removed": [], "errors": []}
        delay = 0.0 if self.demo_mode else 0.45

        for item in actions.get("remove") or []:
            try:
                res = self.unschedule_workout(schedule_id=str(item["scheduleId"]))
                results["removed"].append(res)
            except Exception as e:  # noqa: BLE001
                results["errors"].append(f"Remove failed: {e}")
            if delay:
                time.sleep(delay)

        for item in actions.get("move") or []:
            try:
                res = self.move_workout(
                    schedule_id=str(item["scheduleId"]),
                    workout_id=str(item["workoutId"]),
                    to_date=str(item["to_date"]),
                )
                results["moved"].append(res)
            except Exception as e:  # noqa: BLE001
                results["errors"].append(f"Move failed: {e}")
            if delay:
                time.sleep(delay)

        for item in actions.get("add") or []:
            try:
                res = self.schedule_workout(iso_date=str(item["date"]), workout=item["workout"])
                results["added"].append(res)
            except Exception as e:  # noqa: BLE001
                results["errors"].append(f"Add ({item.get('date')}) failed: {e}")
            if delay:
                time.sleep(delay)

        return results


def create_server(
    *,
    host: str = "127.0.0.1",
    port: int = 8765,
    demo_mode: bool = False,
    garth_home: str | None = None,
) -> ThreadingHTTPServer:
    """Create a configured local ``ThreadingHTTPServer`` instance."""
    if host not in {"127.0.0.1", "localhost"}:
        raise ValueError("open-garmin-coach local app only binds to 127.0.0.1 for security")

    state = CoachAppState(demo_mode=demo_mode, garth_home=garth_home)

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:
            logger.debug("HTTP: " + format, *args)

        def _send_json(self, data: Any, status: int = 200) -> None:
            raw = json.dumps(data).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(raw)

        def _read_json(self) -> dict[str, Any]:
            length = int(self.headers.get("Content-Length") or 0)
            if length > 2_000_000:
                raise ValueError("Request body too large")
            body = self.rfile.read(length) if length > 0 else b"{}"
            parsed = json.loads(body.decode("utf-8") or "{}")
            if not isinstance(parsed, dict):
                raise TypeError("JSON body must be an object")
            return parsed

        def _require_csrf(self) -> bool:
            token = self.headers.get("X-Coach-Token", "")
            if not secrets.compare_digest(token, state.csrf_token):
                self._send_json({"error": "Invalid or missing session token"}, status=403)
                return False
            return True

        def _serve_static(self, rel_path: str) -> None:
            clean = rel_path.lstrip("/") or "index.html"
            target = (WEBUI_DIR / clean).resolve()
            if not str(target).startswith(str(WEBUI_DIR.resolve())) or not target.is_file():
                self._send_json({"error": "Not found"}, status=404)
                return
            mime, _ = mimetypes.guess_type(str(target))
            data = target.read_bytes()
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", f"{mime or 'application/octet-stream'}; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:
            parsed = urlparse(self.path)
            path = parsed.path
            qs = parse_qs(parsed.query)

            try:
                if path == "/api/session":
                    self._send_json(state.session_info())
                    return
                if path == "/api/preferences":
                    self._send_json(load_preferences())
                    return
                if path == "/api/ai/config":
                    self._send_json(get_public_ai_status())
                    return
                if path == "/api/profile":
                    refresh = qs.get("refresh", ["0"])[0] in {"1", "true"}
                    self._send_json(state.get_profile(refresh=refresh))
                    return
                if path == "/api/calendar":
                    today = date.today()
                    year = int(qs.get("year", [str(today.year)])[0])
                    month = int(qs.get("month", [str(today.month)])[0])
                    self._send_json(state.get_calendar(year, month))
                    return
                if path.startswith("/api/workout/"):
                    wid = path.removeprefix("/api/workout/").strip("/")
                    self._send_json(state.get_workout(wid))
                    return
                if not path.startswith("/api/"):
                    self._serve_static(path)
                    return
                self._send_json({"error": "Unknown API endpoint"}, status=404)
            except PermissionError as e:
                self._send_json({"error": str(e)}, status=401)
            except KeyError as e:
                self._send_json({"error": str(e)}, status=404)
            except ValueError as e:
                self._send_json({"error": str(e)}, status=400)
            except Exception as e:
                logger.exception("GET %s failed", path)
                self._send_json({"error": str(e)}, status=500)

        def do_POST(self) -> None:
            parsed = urlparse(self.path)
            path = parsed.path
            if not self._require_csrf():
                return

            try:
                body = self._read_json()
                if path == "/api/login":
                    res = state.start_login(
                        str(body.get("email") or "").strip(),
                        str(body.get("password") or ""),
                    )
                    self._send_json(res)
                    return
                if path == "/api/login/mfa":
                    res = state.complete_mfa(
                        str(body.get("mfa_token") or ""),
                        str(body.get("code") or ""),
                    )
                    self._send_json(res)
                    return
                if path == "/api/demo":
                    self._send_json(state.enter_demo())
                    return
                if path == "/api/logout":
                    self._send_json(state.logout())
                    return
                if path == "/api/schedule":
                    res = state.schedule_workout(
                        iso_date=str(body.get("date") or ""),
                        workout=body.get("workout") or {},
                    )
                    self._send_json(res, status=201)
                    return
                if path == "/api/move":
                    res = state.move_workout(
                        schedule_id=str(body.get("scheduleId") or ""),
                        workout_id=str(body.get("workoutId") or ""),
                        to_date=str(body.get("to_date") or ""),
                    )
                    self._send_json(res)
                    return
                if path == "/api/plan/generate":
                    prefs = load_preferences()
                    profile = state.get_profile() if state.authenticated else None
                    athlete = (profile or {}).get("athlete") or {}
                    today = date.today()
                    existing_dates: set[str] = set()
                    if state.authenticated:
                        for m_off in (0, 1):
                            dt = (today.replace(day=1) + timedelta(days=32 * m_off)).replace(day=1)
                            cal = state.get_calendar(dt.year, dt.month)
                            for it in cal.get("items") or []:
                                if it.get("kind") == "workout":
                                    existing_dates.add(it["date"])
                    block = build_training_block_from_preferences(
                        prefs,
                        weeks=body.get("weeks"),
                        until_race=bool(body.get("until_race", False)),
                        start_date=body.get("start_date"),
                        distance=body.get("distance"),
                        time=body.get("time"),
                        max_hr=athlete.get("max_hr"),
                        resting_hr=athlete.get("resting_hr"),
                        existing_dates=existing_dates,
                    )
                    self._send_json(block)
                    return
                if path == "/api/plan/apply":
                    res = state.apply_actions(body.get("actions") or {})
                    self._send_json(res)
                    return
                if path == "/api/coach":
                    prefs = load_preferences()
                    profile = state.get_profile() if state.authenticated else None
                    cal_items = body.get("calendar_items")
                    if cal_items is None and state.authenticated:
                        today = date.today()
                        cal_items = state.get_calendar(today.year, today.month).get("items", [])
                    res = ask_coach(
                        messages=body.get("messages") or [],
                        preferences=prefs,
                        profile=profile,
                        calendar_items=cal_items,
                        demo_mode=state.demo_mode,
                    )
                    self._send_json(res)
                    return
                self._send_json({"error": "Unknown API endpoint"}, status=404)
            except PermissionError as e:
                self._send_json({"error": str(e)}, status=401)
            except KeyError as e:
                self._send_json({"error": str(e)}, status=404)
            except (ValueError, TypeError) as e:
                self._send_json({"error": str(e)}, status=400)
            except Exception as e:
                logger.exception("POST %s failed", path)
                self._send_json({"error": str(e)}, status=500)

        def do_PUT(self) -> None:
            parsed = urlparse(self.path)
            path = parsed.path
            if not self._require_csrf():
                return

            try:
                body = self._read_json()
                if path == "/api/preferences":
                    self._send_json(save_preferences(body))
                    return
                if path == "/api/ai/config":
                    res = save_ai_config(
                        provider=str(body.get("provider") or "gemini"),
                        api_key=body.get("api_key"),
                        model=body.get("model"),
                    )
                    self._send_json(res)
                    return
                if path.startswith("/api/workout/"):
                    wid = path.removeprefix("/api/workout/").strip("/")
                    res = state.update_workout(workout_id=wid, workout=body.get("workout") or body)
                    self._send_json(res)
                    return
                self._send_json({"error": "Unknown API endpoint"}, status=404)
            except PermissionError as e:
                self._send_json({"error": str(e)}, status=401)
            except KeyError as e:
                self._send_json({"error": str(e)}, status=404)
            except (ValueError, TypeError) as e:
                self._send_json({"error": str(e)}, status=400)
            except Exception as e:
                logger.exception("PUT %s failed", path)
                self._send_json({"error": str(e)}, status=500)

        def do_DELETE(self) -> None:
            parsed = urlparse(self.path)
            path = parsed.path
            if not self._require_csrf():
                return

            try:
                if path == "/api/ai/config":
                    self._send_json(clear_ai_config())
                    return
                if path.startswith("/api/schedule/"):
                    sid = path.removeprefix("/api/schedule/").strip("/")
                    self._send_json(state.unschedule_workout(schedule_id=sid))
                    return
                self._send_json({"error": "Unknown API endpoint"}, status=404)
            except PermissionError as e:
                self._send_json({"error": str(e)}, status=401)
            except KeyError as e:
                self._send_json({"error": str(e)}, status=404)
            except Exception as e:
                logger.exception("DELETE %s failed", path)
                self._send_json({"error": str(e)}, status=500)

    server = ThreadingHTTPServer((host, port), Handler)
    server.coach_state = state  # type: ignore[attr-defined]
    return server


def run_app(*, port: int = 8765, open_browser: bool = True, demo_mode: bool = False) -> int:
    """Start the local open-garmin-coach app server and block until Ctrl-C."""
    server = create_server(host="127.0.0.1", port=port, demo_mode=demo_mode)
    actual_port = server.server_address[1]
    url = f"http://127.0.0.1:{actual_port}"
    mode_tag = " (demo mode)" if demo_mode else ""
    print(f"open-garmin-coach app running at {url}{mode_tag}")
    print("Press Ctrl-C to stop.")
    if open_browser:
        threading.Timer(0.4, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down open-garmin-coach.")
    finally:
        server.server_close()
    return 0
