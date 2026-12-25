"""Tests for v0.10.0 features: ICS calendar export, race pacing strategy, and conflict checks."""

from __future__ import annotations

import json
from unittest.mock import patch

import pytest

from garmin_workouts_mcp.calendar_export import build_ics_calendar
from garmin_workouts_mcp.main import (
    calculate_race_strategy,
    check_calendar_conflicts,
    cli_export_ics,
    cli_pace,
    export_block_to_ics,
    main,
)
from garmin_workouts_mcp.zones import compute_race_strategy

SAMPLE_WORKOUT = {
    "name": "Threshold Cruise, Intervals; Test",
    "description": "4 x 1.6 km at T pace\nBring water",
    "type": "running",
    "steps": [
        {
            "stepName": "Warmup",
            "stepType": "warmup",
            "endConditionType": "time",
            "stepDuration": 600,
            "target": {"type": "pace", "value": [5.4, 5.8], "unit": "min_per_km"},
        },
        {
            "stepName": "Main",
            "stepType": "interval",
            "endConditionType": "distance",
            "stepDistance": 5,
            "distanceUnit": "km",
            "target": {"type": "pace", "value": [4.3, 4.45], "unit": "min_per_km"},
        },
    ],
}


class TestCalendarExport:
    def test_build_ics_all_day_events(self):
        ics = build_ics_calendar(
            [{"date": "2026-05-04", "workout": SAMPLE_WORKOUT}],
            calendar_name="Spring Marathon, Block; A",
        )
        assert ics.startswith("BEGIN:VCALENDAR\r\n")
        assert ics.endswith("END:VCALENDAR\r\n")
        assert "X-WR-CALNAME:Spring Marathon\\, Block\\; A" in ics
        assert "DTSTART;VALUE=DATE:20260504" in ics
        assert "DTEND;VALUE=DATE:20260505" in ics
        assert "SUMMARY:Threshold Cruise\\, Intervals\\; Test" in ics
        assert "4 x 1.6 km at T pace\\nBring water" in ics
        assert ics.count("BEGIN:VEVENT") == 1

    def test_build_ics_timed_events(self):
        ics = build_ics_calendar(
            [{"date": "2026-05-04", "workout": SAMPLE_WORKOUT}],
            default_start_time="06:30",
        )
        assert "DTSTART:20260504T063000" in ics
        assert "DTEND:20260504T07" in ics

    def test_build_ics_invalid_start_time_raises(self):
        with pytest.raises(ValueError, match="HH:MM"):
            build_ics_calendar(
                [{"date": "2026-05-04", "workout": SAMPLE_WORKOUT}],
                default_start_time="630am",
            )

    def test_build_ics_skips_malformed_items(self):
        ics = build_ics_calendar([
            "not-a-dict",
            {"date": None, "workout": SAMPLE_WORKOUT},
            {"date": "2026-05-04", "workout": SAMPLE_WORKOUT},
        ])
        assert ics.count("BEGIN:VEVENT") == 1

    def test_export_block_to_ics_mcp_tool(self):
        res = export_block_to_ics(
            items=[{"date": "2026-05-04", "workout": SAMPLE_WORKOUT}],
            calendar_name="My Block",
            default_start_time="07:00",
        )
        assert res["event_count"] == 1
        assert "BEGIN:VCALENDAR" in res["ics"]
        assert "DTSTART:20260504T070000" in res["ics"]

    def test_cli_export_ics_to_file_and_stdout(self, tmp_path, capsys):
        plan_file = tmp_path / "plan.json"
        plan_file.write_text(
            json.dumps({"items": [{"date": "2026-05-04", "workout": SAMPLE_WORKOUT}]}),
            encoding="utf-8",
        )
        out_ics = tmp_path / "plan.ics"

        code = cli_export_ics(str(plan_file), out_path=str(out_ics), start_time="06:15")
        assert code == 0
        assert out_ics.exists()
        assert "DTSTART:20260504T061500" in out_ics.read_text(encoding="utf-8")
        assert "Exported 1 workouts" in capsys.readouterr().out

        # Via main() to stdout
        main(["export-ics", str(plan_file)])
        assert "BEGIN:VCALENDAR" in capsys.readouterr().out

    def test_cli_export_ics_error_on_empty_items(self, tmp_path, capsys):
        bad_file = tmp_path / "empty.json"
        bad_file.write_text(json.dumps({"items": []}), encoding="utf-8")
        assert cli_export_ics(str(bad_file)) == 1
        assert "Error exporting ICS" in capsys.readouterr().err


class TestRaceStrategy:
    def test_compute_race_strategy_negative_split_marathon(self):
        plan = compute_race_strategy("marathon", "3:30:00", strategy="negative_split")
        assert plan["distance"] == "marathon"
        assert plan["target_time"] == "3:30:00"
        assert plan["strategy"] == "negative_split"
        assert len(plan["splits"]) >= 8
        # Last checkpoint equals finish distance and exact goal time
        assert plan["splits"][-1]["checkpoint_km"] == pytest.approx(42.195, abs=0.01)
        assert plan["splits"][-1]["elapsed"] == "3:30:00"
        # First segment slower than last segment for negative split
        assert plan["splits"][0]["segment_pace_km"] > plan["splits"][-1]["segment_pace_km"]
        # Marathon >= 75 min gets fueling cues
        assert len(plan["fueling_cues"]) >= 4

    def test_compute_race_strategy_even_and_conservative_short_race(self):
        even_5k = compute_race_strategy("5k", "20:00", strategy="even")
        assert len(even_5k["splits"]) == 5
        assert even_5k["splits"][0]["segment_pace_km"] == even_5k["splits"][-1]["segment_pace_km"]
        assert even_5k["fueling_cues"] == []

        cons_half = compute_race_strategy("half", "1:40:00", strategy="conservative_start")
        assert cons_half["splits"][-1]["elapsed"] == "1:40:00"
        assert len(cons_half["fueling_cues"]) >= 2

    def test_compute_race_strategy_invalid_strategy_raises(self):
        with pytest.raises(ValueError, match="Unsupported strategy"):
            compute_race_strategy("10k", "45:00", strategy="yolo")

    def test_calculate_race_strategy_mcp_tool(self):
        res = calculate_race_strategy(distance="10k", target_time="42:00", strategy="negative_split")
        assert res["distance"] == "10k"
        assert res["splits"][-1]["elapsed"] == "42:00"

    def test_cli_pace_human_and_json(self, capsys):
        assert cli_pace("half", "1:35:00", strategy="negative_split", as_json=False) == 0
        out = capsys.readouterr().out
        assert "Race Strategy" in out
        assert "Fueling Timeline" in out

        main(["pace", "-d", "10k", "-t", "42:00", "--json"])
        parsed = json.loads(capsys.readouterr().out)
        assert parsed["distance"] == "10k"
        assert parsed["target_time"] == "42:00"

    def test_cli_pace_invalid_returns_nonzero(self, capsys):
        assert cli_pace("marathon", "bad-time") == 1
        assert "Error:" in capsys.readouterr().err


class TestCalendarConflicts:
    @patch("garmin_workouts_mcp.main.garth.connectapi")
    def test_check_calendar_conflicts_multi_month(self, mock_api):
        def fake_calendar(endpoint):
            if "year/2026/month/3" in endpoint:  # April (0-based 3)
                return {
                    "calendarItems": [
                        {
                            "date": "2026-04-30",
                            "itemType": "workout",
                            "id": 9001,
                            "title": "Existing Tempo",
                        },
                        {
                            "date": "2026-04-29",
                            "itemType": "activity",
                            "id": 8001,
                            "title": "Completed Run",
                        },
                    ]
                }
            return {
                "calendarItems": [
                    {
                        "date": "2026-05-02",
                        "itemType": "workout",
                        "workoutId": 9002,
                        "workoutName": "Club Long Run",
                    }
                ]
            }

        mock_api.side_effect = fake_calendar

        res = check_calendar_conflicts(["2026-04-30", "2026-05-01", "2026-05-02"])
        assert res["checked_dates"] == 3
        assert res["conflict_count"] == 2
        assert "2026-04-30" in res["conflicts"]
        assert res["conflicts"]["2026-04-30"][0]["title"] == "Existing Tempo"
        assert "2026-05-02" in res["conflicts"]
        assert res["clear_dates"] == ["2026-05-01"]
        assert mock_api.call_count == 2

    def test_check_calendar_conflicts_invalid_date_raises(self):
        with pytest.raises(ValueError, match="YYYY-MM-DD"):
            check_calendar_conflicts(["2026/05/01"])
