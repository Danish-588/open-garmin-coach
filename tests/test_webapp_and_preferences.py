"""Unit tests for athlete preferences, preference-aware planner, AI coach proxy, and local web app server."""

from __future__ import annotations

import json
import os
import stat
import threading
import urllib.error
import urllib.request
from unittest.mock import patch

import pytest

from garmin_workouts_mcp.coach_ai import ask_coach, validate_coach_actions
from garmin_workouts_mcp.garmin_workout import make_payload
from garmin_workouts_mcp.main import get_preferences, set_preferences
from garmin_workouts_mcp.planner import build_training_block_from_preferences
from garmin_workouts_mcp.preferences import (
    clear_ai_config,
    derive_weekly_availability,
    get_public_ai_status,
    load_preferences,
    save_ai_config,
)
from garmin_workouts_mcp.webapp import create_server


def _http_json(url: str, *, method: str = "GET", body: dict | None = None, token: str = "") -> tuple[int, dict]:
    headers = {"Accept": "application/json"}
    if token:
        headers["X-Coach-Token"] = token
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode("utf-8"))


class TestPreferencesAndPlanner:
    def test_preferences_roundtrip_and_mcp_tools(self, tmp_path, monkeypatch):
        monkeypatch.setenv("OPEN_GARMIN_COACH_HOME", str(tmp_path))

        defaults = load_preferences()
        assert defaults["units"] == "km"
        assert defaults["long_run"]["preferred_days"] == ["sun"]

        updated = set_preferences({
            "units": "mi",
            "max_sessions_per_week": 4,
            "long_run": {"preferred_days": ["sat"], "max_minutes": 105, "terrain": "trail"},
            "easy_run": {"preferred_days": ["mon", "thu"], "typical_minutes": 40, "hr_cap_bpm": 146},
            "commitments": [{"label": "Gym", "days": ["fri"], "type": "blocked"}],
            "races": [{"name": "City Half", "date": "2026-09-20", "distance": "half", "goal_time": "1:35:00", "priority": "A"}],
        })
        assert updated["units"] == "mi"
        assert updated["long_run"]["preferred_days"] == ["sat"]
        assert get_preferences()["races"][0]["name"] == "City Half"

    def test_derive_availability_respects_commitments_and_no_back_to_back(self):
        prefs = {
            "max_sessions_per_week": 4,
            "max_quality_per_week": 2,
            "no_back_to_back_hard": True,
            "long_run": {"preferred_days": ["sun"], "max_minutes": 120, "terrain": "road"},
            "quality_days": ["sat", "tue", "wed"],  # sat is adjacent to sun; wed is adjacent to tue
            "easy_run": {"preferred_days": ["thu", "fri"], "typical_minutes": 45},
            "commitments": [{"label": "Football", "days": ["mon"], "type": "blocked"}],
            "day_caps": {"mon": 60, "tue": 60, "wed": 60, "thu": 45, "fri": 45, "sat": 60, "sun": 120},
        }
        sched = derive_weekly_availability(prefs)
        assert sched["mon"]["slot"] == "off"  # blocked commitment honored
        assert sched["sun"]["slot"] == "long"
        assert sched["sat"]["slot"] != "quality"  # no back-to-back with Sunday long run
        assert sched["tue"]["slot"] == "quality"
        assert sched["wed"]["slot"] != "quality"  # no back-to-back with Tuesday quality
        active_runs = sum(1 for v in sched.values() if v["slot"] in {"easy", "quality", "long"})
        assert active_runs <= 4

    def test_preference_planner_handles_travel_races_and_existing_dates(self):
        prefs = {
            "philosophy": "daniels",
            "units": "km",
            "target_mode": "hr",
            "max_sessions_per_week": 5,
            "warmup_minutes": 12,
            "cooldown_minutes": 8,
            "long_run": {"preferred_days": ["sun"], "max_minutes": 100, "terrain": "trail"},
            "easy_run": {"preferred_days": ["wed", "sat"], "typical_minutes": 40, "hr_cap_bpm": 145},
            "quality_days": ["tue", "thu"],
            "travel_ranges": [
                {"label": "Trip", "start": "2026-06-09", "end": "2026-06-10", "mode": "blocked"},
                {"label": "Conference", "start": "2026-06-16", "end": "2026-06-16", "mode": "easy_only"},
            ],
            "races": [
                {"name": "Tune-up 10K", "date": "2026-06-21", "distance": "10k", "goal_time": "44:00", "priority": "B"},
                {"name": "Goal Half", "date": "2026-07-12", "distance": "half", "goal_time": "1:36:00", "priority": "A"},
            ],
            "existing_workouts_policy": "keep",
        }
        block = build_training_block_from_preferences(
            prefs,
            until_race=True,
            start_date="2026-06-01",
            max_hr=190,
            resting_hr=48,
            existing_dates={"2026-06-02"},
        )
        assert block["weeks"] == 6
        dates = {it["date"]: it["workout"] for it in block["bulk_payload"]["items"]}
        assert "2026-06-02" not in dates  # kept existing workout
        assert "2026-06-09" not in dates  # blocked travel
        assert "2026-06-10" not in dates  # blocked travel
        assert "2026-06-21" in dates and "Race (B)" in dates["2026-06-21"]["name"]
        assert "2026-07-12" in dates and "Race (A)" in dates["2026-07-12"]["name"]
        for it in block["bulk_payload"]["items"]:
            payload = make_payload(it["workout"])
            assert payload["estimatedDurationInSecs"] > 0

    def test_ai_config_permissions_and_masking(self, tmp_path, monkeypatch):
        monkeypatch.setenv("OPEN_GARMIN_COACH_HOME", str(tmp_path))
        status = save_ai_config(provider="gemini", api_key="AIzaSyTestSecretKey9876")
        assert status["configured"] is True
        assert status["provider"] == "gemini"
        assert "SecretKey" not in status["key_hint"]
        assert status["key_hint"].endswith("9876")

        cfg_path = tmp_path / "ai_config.json"
        mode = stat.S_IMODE(os.stat(cfg_path).st_mode)
        assert mode == 0o600

        cleared = clear_ai_config()
        assert cleared["configured"] is False
        assert get_public_ai_status()["configured"] is False


class TestCoachAI:
    def test_offline_coach_generates_validated_plan(self, tmp_path, monkeypatch):
        monkeypatch.setenv("OPEN_GARMIN_COACH_HOME", str(tmp_path))
        res = ask_coach(
            messages=[{"role": "user", "content": "Build a 3-week plan for me"}],
            preferences=load_preferences(),
            profile={"athlete": {"max_hr": 188, "resting_hr": 50}},
            calendar_items=[],
            demo_mode=True,
        )
        assert res["mode"] == "offline"
        assert len(res["actions"]["add"]) > 0
        assert res["warnings"] == []

    def test_gemini_provider_with_mocked_http_validates_payloads(self, tmp_path, monkeypatch):
        monkeypatch.setenv("OPEN_GARMIN_COACH_HOME", str(tmp_path))
        save_ai_config(provider="gemini", api_key="fake-gemini-key")

        fake_reply = {
            "reply": "Added a relaxed 35m run for tomorrow.",
            "actions": {
                "add": [
                    {
                        "date": "2026-06-15",
                        "workout": {
                            "name": "Easy 35m",
                            "description": "Stay relaxed.",
                            "type": "running",
                            "steps": [
                                {
                                    "stepName": "Easy",
                                    "stepDescription": "Conversational",
                                    "endConditionType": "time",
                                    "stepDuration": 2100,
                                    "stepType": "interval",
                                    "target": {"type": "no target", "value": None, "unit": None},
                                }
                            ],
                        },
                    }
                ],
                "move": [],
                "remove": [],
            },
        }

        with patch("garmin_workouts_mcp.coach_ai._http_post_json") as mock_post:
            mock_post.return_value = {
                "candidates": [{"content": {"parts": [{"text": json.dumps(fake_reply)}]}}]
            }
            res = ask_coach(
                messages=[{"role": "user", "content": "Add a short easy run tomorrow"}],
                preferences=load_preferences(),
                profile=None,
                calendar_items=[],
                demo_mode=False,
            )

        assert res["mode"] == "gemini"
        assert len(res["actions"]["add"]) == 1
        assert res["actions"]["add"][0]["estimated_minutes"] == 35
        assert res["warnings"] == []

    def test_validate_coach_actions_filters_bad_workouts(self):
        actions, warnings = validate_coach_actions({
            "add": [{"date": "2026-06-15", "workout": {"name": "Broken", "type": "unknown_sport", "steps": []}}],
            "move": [],
            "remove": [],
        })
        assert actions["add"] == []
        assert len(warnings) == 1


class TestLocalWebAppServer:
    def test_refuses_non_localhost_bind(self):
        with pytest.raises(ValueError, match="127.0.0.1"):
            create_server(host="0.0.0.0", port=0, demo_mode=True)

    def test_demo_server_full_calendar_and_csrf_flow(self, tmp_path, monkeypatch):
        monkeypatch.setenv("OPEN_GARMIN_COACH_HOME", str(tmp_path))
        server = create_server(host="127.0.0.1", port=0, demo_mode=True)
        port = server.server_address[1]
        base = f"http://127.0.0.1:{port}"
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()

        try:
            # Session & CSRF token
            code, sess = _http_json(f"{base}/api/session")
            assert code == 200
            assert sess["authenticated"] is True
            assert sess["demo"] is True
            token = sess["csrf_token"]

            # Missing CSRF token rejected
            code, _ = _http_json(f"{base}/api/preferences", method="PUT", body={"units": "mi"})
            assert code == 403

            # Preferences PUT succeeds with CSRF
            code, prefs = _http_json(
                f"{base}/api/preferences",
                method="PUT",
                body={"units": "mi", "max_sessions_per_week": 4},
                token=token,
            )
            assert code == 200
            assert prefs["units"] == "mi"

            # Profile & Calendar GET
            code, prof = _http_json(f"{base}/api/profile")
            assert code == 200
            assert prof["athlete"]["vo2max_running"] == 54.2

            # Schedule new workout, move it, update it, remove it
            workout = {
                "name": "Test Shakeout",
                "description": "Easy",
                "type": "running",
                "steps": [
                    {
                        "stepName": "Easy",
                        "stepDescription": "Relaxed",
                        "endConditionType": "time",
                        "stepDuration": 1800,
                        "stepType": "interval",
                        "target": {"type": "no target", "value": None, "unit": None},
                    }
                ],
            }
            code, created = _http_json(
                f"{base}/api/schedule",
                method="POST",
                body={"date": "2026-12-28", "workout": workout},
                token=token,
            )
            assert code == 201
            sid = created["scheduleId"]
            wid = created["workoutId"]

            code, moved = _http_json(
                f"{base}/api/move",
                method="POST",
                body={"scheduleId": sid, "workoutId": wid, "to_date": "2026-12-29"},
                token=token,
            )
            assert code == 200
            assert moved["date"] == "2026-12-29"

            workout["name"] = "Updated Shakeout"
            code, updated = _http_json(
                f"{base}/api/workout/{wid}",
                method="PUT",
                body={"workout": workout},
                token=token,
            )
            assert code == 200
            assert updated["title"] == "Updated Shakeout"

            code, removed = _http_json(f"{base}/api/schedule/{sid}", method="DELETE", token=token)
            assert code == 200
            assert removed["removed"] == sid
        finally:
            server.shutdown()
            server.server_close()

    @patch.dict("os.environ", {}, clear=True)
    @patch("garmin_workouts_mcp.webapp.garth.save")
    @patch("garmin_workouts_mcp.webapp.garth.resume", side_effect=Exception("No session"))
    @patch("garmin_workouts_mcp.webapp.garth.client.resume_login")
    @patch("garmin_workouts_mcp.webapp.garth.client.login")
    def test_live_login_with_two_step_mfa(self, mock_login, mock_resume_login, _mock_resume, mock_save, tmp_path):
        mock_login.return_value = ("needs_mfa", {"client": "fake", "signin_params": {}})
        mock_resume_login.return_value = ("oauth1", "oauth2")

        server = create_server(host="127.0.0.1", port=0, demo_mode=False, garth_home=str(tmp_path))
        port = server.server_address[1]
        base = f"http://127.0.0.1:{port}"
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()

        try:
            code, sess = _http_json(f"{base}/api/session")
            assert code == 200
            assert sess["authenticated"] is False
            token = sess["csrf_token"]

            code, login_res = _http_json(
                f"{base}/api/login",
                method="POST",
                body={"email": "runner@example.com", "password": "secret"},
                token=token,
            )
            assert code == 200
            assert login_res["status"] == "mfa_required"
            mfa_token = login_res["mfa_token"]

            code, mfa_res = _http_json(
                f"{base}/api/login/mfa",
                method="POST",
                body={"mfa_token": mfa_token, "code": "654321"},
                token=token,
            )
            assert code == 200
            assert mfa_res["status"] == "authenticated"
            mock_resume_login.assert_called_once_with({"client": "fake", "signin_params": {}}, "654321")
            mock_save.assert_called_once()
        finally:
            server.shutdown()
            server.server_close()

    @patch.dict("os.environ", {"GARTH_TOKEN": "fake-serialized-token"}, clear=True)
    @patch("garmin_workouts_mcp.webapp.garth.client.loads")
    def test_session_auto_resumes_from_garth_token(self, mock_loads, tmp_path):
        server = create_server(host="127.0.0.1", port=0, demo_mode=False, garth_home=str(tmp_path))
        try:
            info = server.coach_state.session_info()
            assert info["authenticated"] is True
            assert info["auth_source"] == "garth_token"
            mock_loads.assert_called_once_with("fake-serialized-token")
        finally:
            server.server_close()
