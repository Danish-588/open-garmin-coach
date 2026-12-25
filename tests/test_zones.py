import json
from unittest.mock import patch

import pytest

from garmin_workouts_mcp.main import (
    calculate_training_zones,
    cli_zones,
    main,
    unschedule_workout,
    update_workout,
    validate_workout_files,
)
from garmin_workouts_mcp.zones import (
    calculate_hr_zones,
    calculate_vdot,
    compute_training_zones,
    format_duration,
    format_pace,
    parse_duration_seconds,
    resolve_distance_km,
)


class TestZonesEngine:
    """Tests for deterministic Daniels-Gilbert VDOT and HR zone calculations."""

    def test_parse_duration_seconds_valid_and_invalid(self):
        assert parse_duration_seconds("20:00") == 1200
        assert parse_duration_seconds("3:30:00") == 12600
        assert parse_duration_seconds(" 45:30 ") == 2730

        for bad in ["", "45", "1:60:00", "20:65", "abc:10", "0:00"]:
            with pytest.raises(ValueError):
                parse_duration_seconds(bad)

    def test_resolve_distance_km(self):
        assert resolve_distance_km("5k") == ("5k", 5.0)
        assert resolve_distance_km("half_marathon") == ("half", 21.0975)
        assert resolve_distance_km("marathon") == ("marathon", 42.195)
        assert resolve_distance_km("10km") == ("10km", 10.0)
        assert resolve_distance_km(15.0) == ("15km", 15.0)

        with pytest.raises(ValueError, match="Unsupported distance"):
            resolve_distance_km("ultramega")
        with pytest.raises(ValueError, match="between 0.8 and 200.0"):
            resolve_distance_km(0.2)

    def test_vdot_accuracy_on_standard_benchmarks(self):
        # 5k in 20:00 is ~VDOT 49.8 on the Daniels-Gilbert curve
        vdot_5k = calculate_vdot(5.0, 1200)
        assert 49.0 <= vdot_5k <= 50.5

        # Marathon in 3:30:00 is ~VDOT 44.6
        vdot_mar = calculate_vdot(42.195, 12600)
        assert 44.0 <= vdot_mar <= 45.2

        with pytest.raises(ValueError, match="outside supported range"):
            calculate_vdot(5.0, 180)  # impossibly fast

    def test_compute_training_zones_structure_and_ordering(self):
        result = compute_training_zones("10k", "45:00", max_hr=190, resting_hr=50)

        assert result["vdot"] == pytest.approx(45.3, abs=0.5)
        assert result["input"]["distance"] == "10k"
        assert set(result["equivalent_races"]) == {"5k", "10k", "half", "marathon"}

        paces = result["pace_zones"]
        # Faster pace = smaller min/km: repetition < interval < threshold < marathon < easy
        assert paces["repetition"]["min_per_km_range"][0] < paces["interval"]["min_per_km_range"][0]
        assert paces["interval"]["min_per_km_range"][0] < paces["threshold"]["min_per_km_range"][0]
        assert paces["threshold"]["min_per_km_range"][0] < paces["marathon"]["min_per_km_range"][0]
        assert paces["marathon"]["min_per_km_range"][0] < paces["easy"]["min_per_km_range"][0]
        assert "/km" in paces["easy"]["pace_km"]
        assert "/mi" in paces["easy"]["pace_mi"]

        hr = result["hr_zones"]
        assert hr["method"] == "karvonen_hrr"
        assert hr["zones"]["z2_easy"]["bpm_range"] == [134, 148]

    def test_hr_zones_percent_max_and_validation(self):
        hr = calculate_hr_zones(max_hr=180)
        assert hr["method"] == "percent_max_hr"
        assert hr["zones"]["z2_easy"]["bpm_range"] == [117, 135]

        with pytest.raises(ValueError, match="max_hr"):
            calculate_hr_zones(max_hr=80)
        with pytest.raises(ValueError, match="resting_hr"):
            calculate_hr_zones(max_hr=180, resting_hr=185)
        with pytest.raises(ValueError, match="max_hr must be provided"):
            compute_training_zones("5k", "22:00", resting_hr=50)

    def test_formatting_helpers(self):
        assert format_duration(725) == "12:05"
        assert format_duration(3665) == "1:01:05"
        assert format_pace(5.0) == "5:00"
        assert format_pace(5.0, per_mile=True) == "8:03"


class TestNewMcpToolsAndCLI:
    """Tests for update_workout, unschedule_workout, calculate_training_zones, and CLI tools."""

    @patch("garmin_workouts_mcp.main.garth.connectapi")
    def test_unschedule_workout_success_and_failure(self, mock_connectapi):
        mock_connectapi.return_value = None
        assert unschedule_workout("sched_99") is True
        mock_connectapi.assert_called_once_with(
            "/workout-service/schedule/sched_99", method="DELETE"
        )

        mock_connectapi.side_effect = Exception("Not found")
        assert unschedule_workout("sched_99") is False

    @patch("garmin_workouts_mcp.main.garth.connectapi")
    def test_update_workout_success_and_validation(self, mock_connectapi):
        workout = {
            "name": "Updated Tempo",
            "description": "Adjusted threshold pace",
            "type": "running",
            "steps": [{"stepType": "interval", "stepDuration": 1800}],
        }
        result = update_workout("123456", workout)

        assert result == {"workoutId": "123456", "updated": True}
        mock_connectapi.assert_called_once()
        endpoint = mock_connectapi.call_args.args[0]
        assert endpoint == "/workout-service/workout/123456"
        assert mock_connectapi.call_args.kwargs["method"] == "PUT"
        sent_payload = mock_connectapi.call_args.kwargs["json"]
        assert sent_payload["workoutId"] == 123456
        assert sent_payload["description"] == "Adjusted threshold pace"

        with pytest.raises(ValueError, match="non-empty"):
            update_workout("   ", workout)

    def test_calculate_training_zones_mcp_tool(self):
        res = calculate_training_zones("5k", "22:00", max_hr=185)
        assert res["vdot"] > 40
        assert "hr_zones" in res

    def test_cli_validate_command(self, tmp_path, capsys):
        valid_single = tmp_path / "good.json"
        valid_single.write_text(
            json.dumps({
                "name": "CLI Easy Run",
                "type": "running",
                "steps": [{"stepType": "interval", "stepDuration": 1800}],
            }),
            encoding="utf-8",
        )
        valid_bulk = tmp_path / "bulk.json"
        valid_bulk.write_text(
            json.dumps({
                "items": [{
                    "date": "2026-05-01",
                    "workout": {
                        "name": "CLI Bulk Run",
                        "type": "running",
                        "steps": [{"stepType": "interval", "stepDuration": 1200}],
                    },
                }],
                "delay_seconds": 1.0,
            }),
            encoding="utf-8",
        )
        bad_file = tmp_path / "bad.json"
        bad_file.write_text(
            json.dumps({"name": "Broken", "type": "walking", "steps": []}),
            encoding="utf-8",
        )

        assert validate_workout_files([str(valid_single), str(valid_bulk)]) == 0
        out = capsys.readouterr().out
        assert "CLI Easy Run" in out
        assert "1 bulk workouts validated" in out

        assert validate_workout_files([str(bad_file)]) == 1
        err = capsys.readouterr().err
        assert "Unsupported sport type: walking" in err

    def test_cli_zones_text_and_json(self, capsys):
        assert cli_zones("10k", "45:00", max_hr=190, resting_hr=50) == 0
        out = capsys.readouterr().out
        assert "VDOT" in out
        assert "Heart Rate Zones (karvonen_hrr" in out

        assert cli_zones("5k", "20:00", as_json=True) == 0
        parsed = json.loads(capsys.readouterr().out)
        assert parsed["input"]["distance"] == "5k"

        assert cli_zones("bad-dist", "20:00") == 1

    def test_main_routes_validate_and_zones(self, tmp_path, capsys):
        sample = tmp_path / "run.json"
        sample.write_text(
            json.dumps({
                "name": "Smoke Run",
                "type": "running",
                "steps": [{"stepType": "interval", "stepDuration": 600}],
            }),
            encoding="utf-8",
        )
        main(["validate", str(sample)])
        assert "Smoke Run" in capsys.readouterr().out

        main(["zones", "--distance", "5k", "--time", "21:00", "--json"])
        parsed = json.loads(capsys.readouterr().out)
        assert parsed["vdot"] > 45
