# open-garmin-coach

[![CI/CD Pipeline](https://github.com/Danish-588/open-garmin-coach/actions/workflows/ci.yml/badge.svg)](https://github.com/Danish-588/open-garmin-coach/actions/workflows/ci.yml)
[![Python 3.10–3.13](https://img.shields.io/badge/python-3.10%20--%203.13-3776ab.svg)](https://www.python.org/)
[![FastMCP 4.x](https://img.shields.io/badge/FastMCP-4.x-0e7a6d.svg)](https://github.com/jlowin/fastmcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-d44619.svg)](LICENSE)

**Write training plans in plain English. Run them on your Garmin watch.**

`open-garmin-coach` is an open-source Model Context Protocol (MCP) server, VDOT pace & HR zone engine, and CLI for creating, updating, and scheduling structured Garmin Connect workouts through AI assistants like Antigravity or Claude.

> **[Launch the Interactive Training Studio →](https://danish-588.github.io/open-garmin-coach/)**
> Drag-and-drop weekly schedule board, Garmin Forerunner 965 workout preview, local Garmin profile import, VDOT & HR zones, race-day negative-split & fueling planner, and one-click MCP prompt, JSON, or `.ics` calendar export.

```mermaid
flowchart LR
    A["Schedule + Garmin Profile"] --> B["AI Coach (Antigravity / Claude)"]
    B -->|zones + conflict check + bulk_upload| C["open-garmin-coach MCP"]
    C -->|garth API| D["Garmin Connect Calendar"]
    D -->|Auto Sync| E["Garmin Watch"]
```

## Quickstart

### 1. Install in a Clean Virtualenv

```bash
git clone https://github.com/Danish-588/open-garmin-coach.git
cd open-garmin-coach
python -m venv .venv && source .venv/bin/activate
pip install -e .
```

*(Provides `open-garmin-coach`, with `garmin-workouts-mcp` kept as a backwards-compatible alias.)*

### 2. Authenticate Safely

| Mode | Command | How It Works |
| :--- | :--- | :--- |
| **Local terminal (recommended)** | `open-garmin-coach login` | Prompts email, reads password via `getpass`, handles MFA, saves tokens to `~/.garth` (or `GARTH_HOME`). |
| **Cloud / headless** | `open-garmin-coach login --export-token` | Prints a serialized `GARTH_TOKEN`. Store it in a secret/env var (never git); loaded in memory via `garth.client.loads`. |
| **Offline CLI (no login)** | `open-garmin-coach zones` / `pace` / `validate` / `export-ics` | Calculate VDOT/HR zones, race splits, validate workout JSON, or export `.ics` calendars locally without touching Garmin Connect. |

### 3. Connect Your MCP Client

```json
{
  "mcpServers": {
    "open-garmin-coach": {
      "command": "open-garmin-coach"
    }
  }
}
```

For cloud/headless environments, pass `"env": { "GARTH_TOKEN": "<secret>" }`.

## CLI Utilities

```bash
# Export your Garmin VO2max, HR, PRs & 28-day history as local JSON for the web studio
open-garmin-coach profile --days 28 --out my-profile.json

# Calculate VDOT pace zones + Karvonen HR zones (add --json for scripts)
open-garmin-coach zones --distance 10k --time 45:00 --max-hr 190 --resting-hr 50

# Build race-day negative-split checkpoints & gel fueling timeline
open-garmin-coach pace --distance marathon --time 3:30:00 --strategy negative_split

# Convert a bulk training plan JSON into an .ics file for Google/Apple Calendar
open-garmin-coach export-ics examples/bulk_week_schedule.json --start-time 06:30 --out training.ics

# Validate single or bulk workout JSON files offline before uploading
open-garmin-coach validate examples/daniels_threshold.json examples/bulk_week_schedule.json

# Check installed version
open-garmin-coach --version
```

## Example: Prompt → Structured JSON → Garmin Watch

<details>
<summary><strong>1. Single Structured Workout (Daniels Threshold Cruise Intervals)</strong></summary>

**Prompt:** *"Check my Garmin profile & readiness, calculate my zones, and upload a 4×6 min threshold cruise session with 60s jogs and fueling notes."*

**Sample `upload_workout` JSON:** [`examples/daniels_threshold.json`](examples/daniels_threshold.json)

```json
{
  "name": "Daniels — Threshold Cruise Intervals",
  "description": "4x6 min at Threshold (T) pace with 60s jog recoveries. Keep effort comfortably hard and controlled.",
  "type": "running",
  "steps": [
    {
      "stepName": "Warm-up",
      "stepDescription": "Easy aerobic jog + light drills",
      "endConditionType": "time",
      "stepDuration": 720,
      "stepType": "warmup",
      "target": { "type": "pace", "value": [5.5, 5.9], "unit": "min_per_km" }
    },
    {
      "stepName": "4x Threshold Cruise",
      "stepType": "repeat",
      "numberOfIterations": 4,
      "steps": [
        {
          "stepName": "Threshold Cruise",
          "stepDescription": "Smooth T-pace rhythm",
          "endConditionType": "time",
          "stepDuration": 360,
          "stepType": "interval",
          "target": { "type": "pace", "value": [4.67, 4.83], "unit": "min_per_km" }
        },
        {
          "stepName": "Jog Recovery",
          "stepDescription": "Relaxed 60s float",
          "endConditionType": "time",
          "stepDuration": 60,
          "stepType": "recovery",
          "target": { "type": "no target", "value": null, "unit": null }
        }
      ]
    },
    {
      "stepName": "Cool-down",
      "stepDescription": "Easy cooldown jog",
      "endConditionType": "time",
      "stepDuration": 600,
      "stepType": "cooldown",
      "target": { "type": "pace", "value": [5.5, 5.9], "unit": "min_per_km" }
    }
  ]
}
```

</details>

<details>
<summary><strong>2. Bulk Upload &amp; Schedule a Full Multi-Week Block</strong></summary>

Use `generate_training_block` (1–16 weeks around your custom Mon–Sun availability, per-day time caps, and blackout dates), inspect existing dates with `check_calendar_conflicts`, optionally export an `.ics` file via `export_block_to_ics`, and pass the `bulk_payload`—or [`examples/bulk_week_schedule.json`](examples/bulk_week_schedule.json)—to `bulk_upload_and_schedule_workouts`. Every entry is validated locally before calling Garmin Connect, requests are paced (`delay_seconds=1.0`), and the report returns every `workoutId`, `workoutScheduleId`, and any partial failure.

</details>

## MCP Tools (21 Total)

| Tool | Purpose |
| :--- | :--- |
| `get_athlete_profile` | Unified Garmin snapshot: VO2max, resting/max HR, training status, HRV, PRs, and rolling N-day activity history |
| `get_training_readiness` / `get_personal_records` | Daily readiness, HRV, wellness summary, and Garmin Connect PRs for adaptive coaching |
| `calculate_training_zones` | Deterministic Daniels-Gilbert VDOT pace zones (`min_per_km_range`), race predictions, and optional HR zones |
| `calculate_race_strategy` | Race-day checkpoint splits (`even`, `negative_split`, `conservative_start`) and carbohydrate fueling timeline |
| `generate_training_block` | Schedule-first 1–16 week periodized block builder honoring per-day availability, time caps, and blackout dates |
| `check_calendar_conflicts` | Inspect Garmin Connect calendar dates before bulk-scheduling to catch existing workouts |
| `export_block_to_ics` | Convert a scheduled training block into an RFC 5545 `.ics` file for Google, Apple, or Outlook Calendar |
| `bulk_upload_and_schedule_workouts` | Upload & schedule a full block with local pre-validation, request pacing, and partial-failure reporting |
| `upload_workout` / `update_workout` | Create or update structured workouts (with workout-level `description`, repeats, pace/HR/power/cadence/speed targets) |
| `schedule_workout` / `unschedule_workout` | Place workouts on a `YYYY-MM-DD` calendar date or remove scheduled instances without deleting templates |
| `list_workouts` / `get_workout` / `delete_workout` | List, inspect, and delete saved Garmin Connect workouts |
| `get_calendar` | Fetch monthly or weekly Garmin Connect calendar schedules & activities |
| `list_activities` / `get_activity` / `get_activity_weather` | Inspect completed activities and weather conditions |
| `generate_workout_data_prompt` | Generate an LLM schema prompt matching `upload_workout` |

## Disclaimer & Auth Note

- Unofficial open-source project; not affiliated with or endorsed by Garmin Ltd.
- Currently pins `garth==0.6.3` (avoiding `garth` 0.8.0 HTTP 429 login failures). Because upstream `garth` is unmaintained, replacing the auth backend is prioritized on our [Roadmap](https://github.com/Danish-588/open-garmin-coach/issues) ahead of PyPI publication.

## Community, Credits & License

- **Docs & Governance:** [CHANGELOG.md](CHANGELOG.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
- **Credits:** Community fork of [`st3v/garmin-workouts-mcp`](https://github.com/st3v/garmin-workouts-mcp) (original copyright Stev Witzel), with prompt inspiration from [`openai-garmin-workout`](https://github.com/veelenga/openai-garmin-workout).
- **License:** MIT — see [LICENSE](LICENSE).
