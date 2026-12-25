import json
from datetime import date, timedelta
from unittest.mock import patch

import pytest

from garmin_workouts_mcp.garmin_workout import make_payload
from garmin_workouts_mcp.main import (
    cli_profile,
    generate_training_block,
    get_athlete_profile,
    get_personal_records,
    get_training_readiness,
    main,
)
from garmin_workouts_mcp.planner import build_training_block
from garmin_workouts_mcp.profile import summarize_activity_history


class TestAthleteProfileAndTelemetry:
    """Tests for Garmin athlete profile, readiness, PRs, and activity aggregation."""

    def test_summarize_activity_history_aggregates_runs_and_filters_window(self):
        today = date.today()
        recent_date = (today - timedelta(days=3)).isoformat()
        old_date = (today - timedelta(days=60)).isoformat()

        activities = [
            {
                "activityId": 1,
                "activityName": "Threshold Cruise",
                "activityType": {"typeKey": "running"},
                "startTimeLocal": f"{recent_date} 06:30:00",
                "distance": 12000.0,
                "duration": 3600.0,
                "averageHR": 162,
                "maxHR": 184,
            },
            {
                "activityId": 2,
                "activityName": "Recovery Spin",
                "activityType": {"typeKey": "cycling"},
                "startTimeLocal": f"{recent_date} 18:00:00",
                "distance": 20000.0,
                "duration": 2400.0,
                "averageHR": 128,
                "maxHR": 145,
            },
            {
                "activityId": 3,
                "activityName": "Old Run Outside Window",
                "activityType": {"typeKey": "running"},
                "startTimeLocal": f"{old_date} 07:00:00",
                "distance": 30000.0,
                "duration": 9000.0,
            },
        ]

        summary = summarize_activity_history(activities, days=28)
        assert summary["total_activities"] == 2
        assert summary["total_distance_km"] == 32.0
        assert summary["longest_run_km"] == 12.0
        assert summary["avg_run_pace_min_per_km"] == 5.0
        assert summary["max_hr_observed"] == 184
        assert summary["sport_counts"] == {"running": 1, "cycling": 1}

    @patch("garmin_workouts_mcp.profile.garth.connectapi")
    def test_get_athlete_profile_aggregates_and_degrades_gracefully(self, mock_connectapi):
        today_iso = date.today().isoformat()

        def fake_api(endpoint, *args, **kwargs):
            if "socialProfile" in endpoint:
                return {"displayName": "runner_42", "fullName": "Alex Runner"}
            if "user-settings" in endpoint:
                return {"userData": {"weight": 68500, "restingHeartRate": 48, "maxHeartRate": 191}}
            if "maxmet" in endpoint:
                return [{"generic": {"vo2MaxPreciseValue": 54.2}, "cycling": {"vo2MaxValue": 52}}]
            if "hrv" in endpoint:
                raise RuntimeError("Watch does not support HRV")
            if "daily" in endpoint:
                return {"restingHeartRate": 47, "bodyBatteryMostRecentValue": 78}
            if "personalrecord" in endpoint:
                return [{"typeId": 3, "value": 1220.0}]
            if "activities" in endpoint:
                return [
                    {
                        "activityId": 10,
                        "activityName": "Morning Run",
                        "activityType": {"typeKey": "running"},
                        "startTimeLocal": f"{today_iso} 06:00:00",
                        "distance": 10000.0,
                        "duration": 3000.0,
                        "averageHR": 148,
                        "maxHR": 168,
                    }
                ]
            return {"mostRecentTrainingStatus": {"latestTrainingStatusData": {}}}

        mock_connectapi.side_effect = fake_api
        profile = get_athlete_profile(days=28)

        assert profile["athlete"]["display_name"] == "runner_42"
        assert profile["athlete"]["vo2max_running"] == 54.2
        assert profile["athlete"]["vo2max_cycling"] == 52.0
        assert profile["athlete"]["resting_hr"] == 47
        assert profile["athlete"]["max_hr"] == 191
        assert profile["athlete"]["weight_kg"] == 68.5
        assert profile["readiness_snapshot"]["hrv"] is None
        assert any("hrv" in w for w in profile["warnings"])
        assert profile["history"]["longest_run_km"] == 10.0

    @patch("garmin_workouts_mcp.profile.garth.connectapi")
    def test_get_training_readiness_and_personal_records(self, mock_connectapi):
        def fake_api(endpoint, *args, **kwargs):
            if "socialProfile" in endpoint:
                return {"displayName": "runner_42"}
            if "trainingreadiness" in endpoint:
                return {"score": 74, "level": "HIGH"}
            if "personalrecord" in endpoint:
                return [{"typeId": 3, "value": 1200}]
            return {}

        mock_connectapi.side_effect = fake_api

        readiness = get_training_readiness("2026-05-10")
        assert readiness["date"] == "2026-05-10"
        assert readiness["readiness"]["score"] == 74

        prs = get_personal_records()
        assert prs["display_name"] == "runner_42"
        assert len(prs["records"]) == 1

        with pytest.raises(ValueError, match="ISO format"):
            get_training_readiness("05/10/2026")

    @patch("garmin_workouts_mcp.main.fetch_athlete_profile")
    @patch("garmin_workouts_mcp.main.login")
    def test_cli_profile_writes_file(self, mock_login, mock_fetch, tmp_path, capsys):
        mock_fetch.return_value = {
            "schema_version": 1,
            "athlete": {"vo2max_running": 53.0},
            "history": {"total_activities": 12, "avg_weekly_run_km": 42.5},
        }
        out_file = tmp_path / "profile.json"
        assert cli_profile(days=28, out_path=str(out_file)) == 0
        mock_login.assert_called_once()
        assert json.loads(out_file.read_text(encoding="utf-8"))["athlete"]["vo2max_running"] == 53.0
        assert "VO2max: 53.0" in capsys.readouterr().out

        # Also test CLI routing via main(["profile", ...])
        out_file2 = tmp_path / "profile2.json"
        main(["profile", "--days", "14", "--out", str(out_file2)])
        mock_fetch.assert_called_with(days=14)


class TestMultiWeekScheduleAwarePlanner:
    """Tests for custom-availability multi-week training block generation."""

    def test_custom_availability_time_caps_and_blackout_dates(self):
        # Custom non-standard schedule: long run on Saturday (not Sunday!),
        # short 35m Tuesday window, cross-train Monday, blackout on a Thursday
        availability = {
            "mon": {"slot": "cross", "max_minutes": 40},
            "tue": {"slot": "quality", "max_minutes": 35},
            "wed": {"slot": "off", "max_minutes": 0},
            "thu": {"slot": "easy", "max_minutes": 45},
            "fri": {"slot": "off", "max_minutes": 0},
            "sat": {"slot": "long", "max_minutes": 95},
            "sun": {"slot": "off", "max_minutes": 0},
        }

        block = build_training_block(
            philosophy="norwegian",
            distance="half",
            time="1:38:00",
            weeks=8,
            start_date="2026-06-01",  # Monday
            availability=availability,
            blackout_dates=["2026-06-04", "2026-06-20"],  # Thu week 1, Sat week 3
            max_hr=190,
            resting_hr=50,
            deload_every=4,
        )

        assert block["weeks"] == 8
        assert block["skipped_blackout_dates"] == ["2026-06-04", "2026-06-20"]
        # 8 weeks * 4 active days - 2 blackout dates = 30 workouts
        assert block["total_workouts"] == 30

        phases = [w["phase"] for w in block["week_summaries"]]
        assert "Deload" in phases
        assert phases[-1] == "Taper"

        # Every generated workout must pass make_payload() cleanly and respect blackout dates
        scheduled_dates = {item["date"] for item in block["bulk_payload"]["items"]}
        assert "2026-06-04" not in scheduled_dates
        assert "2026-06-20" not in scheduled_dates
        for item in block["bulk_payload"]["items"]:
            payload = make_payload(item["workout"])
            assert payload["estimatedDurationInSecs"] > 0

    def test_generate_training_block_mcp_tool_and_validation(self):
        res = generate_training_block(
            philosophy="trail",
            distance="50k",
            time="5:10:00",
            weeks=4,
            start_date="2026-07-06",
            max_hr=185,
            resting_hr=52,
        )
        assert res["weeks"] == 4
        assert res["hr_zones"]["method"] == "karvonen_hrr"
        assert res["total_workouts"] > 0

        with pytest.raises(ValueError, match="between 1 and 16"):
            build_training_block(weeks=24)

        with pytest.raises(ValueError, match="at least one running day"):
            build_training_block(availability={"mon": "off", "tue": "cross"})
