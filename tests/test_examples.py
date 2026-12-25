import json
from datetime import datetime
from pathlib import Path

import pytest

from garmin_workouts_mcp.garmin_workout import make_payload

EXAMPLES_DIR = Path(__file__).resolve().parent.parent / "examples"


@pytest.mark.parametrize(
    "filename",
    [
        "daniels_threshold.json",
        "polarized_easy_strides.json",
    ],
)
def test_single_workout_examples_valid_for_make_payload(filename: str):
    """Ensure every single-workout example JSON produces a valid Garmin payload."""
    workout = json.loads((EXAMPLES_DIR / filename).read_text(encoding="utf-8"))
    payload = make_payload(workout)

    assert payload["workoutName"] == workout["name"]
    assert payload["description"] == workout["description"]
    assert payload["sportType"]["sportTypeKey"] == "running"
    assert payload["estimatedDurationInSecs"] > 0
    assert len(payload["workoutSegments"][0]["workoutSteps"]) == len(workout["steps"])


def test_bulk_week_schedule_example_valid():
    """Ensure bulk_week_schedule.json has valid dates and make_payload-compatible workouts."""
    data = json.loads((EXAMPLES_DIR / "bulk_week_schedule.json").read_text(encoding="utf-8"))

    assert isinstance(data["items"], list)
    assert len(data["items"]) >= 3
    assert data["delay_seconds"] >= 0

    for item in data["items"]:
        datetime.strptime(item["date"], "%Y-%m-%d")
        payload = make_payload(item["workout"])
        assert payload["workoutName"] == item["workout"]["name"]
        assert payload["description"] == item["workout"]["description"]
        assert payload["estimatedDurationInSecs"] > 0
