# open-garmin-coach

[![CI/CD Pipeline](https://github.com/Danish-588/open-garmin-coach/actions/workflows/ci.yml/badge.svg)](https://github.com/Danish-588/open-garmin-coach/actions/workflows/ci.yml)
[![Python 3.10–3.13](https://img.shields.io/badge/python-3.10%20--%203.13-3776ab.svg)](https://www.python.org/)
[![FastMCP 4.x](https://img.shields.io/badge/FastMCP-4.x-0d9488.svg)](https://github.com/jlowin/fastmcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-eb5e28.svg)](LICENSE)

**Turn natural-language running plans and training philosophies into structured Garmin watch workouts via MCP.**

> **Try it live:** **[Interactive Philosophy Explorer & MCP Prompt Builder →](https://danish-588.github.io/open-garmin-coach/)**
> Compare 7 running philosophies, calculate training pace zones, preview color-coded workout weeks, and copy ready-to-run MCP prompts or Garmin JSON.
>
> *(Community fork of [`st3v/garmin-workouts-mcp`](https://github.com/st3v/garmin-workouts-mcp). Repository URL reflects the planned rename to `Danish-588/open-garmin-coach`.)*

```mermaid
flowchart LR
    A["Natural Language / Plan"] --> B["AI Coach (Antigravity / Claude)"]
    B -->|MCP Tools| C["open-garmin-coach"]
    C -->|garth API| D["Garmin Connect Calendar"]
    D -->|Auto Sync| E["Garmin Watch"]
```

## Quickstart

### 1. Install (Clean Venv)

```bash
git clone https://github.com/Danish-588/open-garmin-coach.git
cd open-garmin-coach
python -m venv .venv && source .venv/bin/activate
pip install -e .
```

*(Exposes `open-garmin-coach`, with `garmin-workouts-mcp` kept as a backwards-compatible CLI alias.)*

### 2. Authenticate (No Plaintext Passwords in Chat)

| Environment | Command | How It Works |
| :--- | :--- | :--- |
| **Local terminal (recommended)** | `open-garmin-coach login` | Prompts email, reads password silently via `getpass`, handles MFA, saves tokens to `~/.garth` (or `GARTH_HOME`). |
| **Cloud / headless** | `open-garmin-coach login --export-token` | Prints a serialized `GARTH_TOKEN` string. Store it in a secret/env var (never git); the server loads it via `garth.client.loads` without writing `~/.garth`. |
| **Legacy env vars** | `GARMIN_EMAIL` + `GARMIN_PASSWORD` | Fallback if neither `GARTH_TOKEN` nor `~/.garth` is present. |

### 3. Connect Your MCP Client

Add `open-garmin-coach` to Antigravity, Claude Desktop, or any MCP client:

```json
{
  "mcpServers": {
    "open-garmin-coach": {
      "command": "open-garmin-coach"
    }
  }
}
```

For cloud/headless clients, pass `"env": { "GARTH_TOKEN": "<secret>" }` (never commit tokens to git).

## Example: Prompt → Structured JSON → Garmin Watch

<details>
<summary><strong>1. Single Structured Workout (Daniels Threshold Cruise Intervals)</strong></summary>

**Prompt:** *"Upload a 4×6 min threshold cruise session at 4:40–4:50/km with 60s jogs and fueling notes."*

**MCP Tool Call (`upload_workout`):** see [`examples/daniels_threshold.json`](examples/daniels_threshold.json)

```json
{
  "name": "Daniels — Threshold Cruise Intervals",
  "description": "4x6 min at Threshold (T) pace with 60s jogs. Controlled comfortably hard effort.",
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
<summary><strong>2. Bulk Upload &amp; Schedule a Full Training Week</strong></summary>

Call `bulk_upload_and_schedule_workouts` with [`examples/bulk_week_schedule.json`](examples/bulk_week_schedule.json) to validate locally first, pace Garmin API requests (`delay_seconds=1.0`), and get a per-item report of every `workoutId`, `workoutScheduleId`, and any partial failures.

</details>

## MCP Tools

| Tool | Purpose |
| :--- | :--- |
| `bulk_upload_and_schedule_workouts` | Upload & schedule a batch of workouts with rate-limit pacing and partial-failure reporting |
| `upload_workout` | Upload a structured workout (supports top-level `description`, repeats, pace/HR/power/cadence/speed targets) |
| `schedule_workout` | Schedule a workout on a specific `YYYY-MM-DD` calendar date |
| `list_workouts` / `get_workout` / `delete_workout` | Inspect and manage saved Garmin Connect workouts |
| `get_calendar` | View monthly or weekly Garmin Connect calendar workouts & activities |
| `list_activities` / `get_activity` / `get_activity_weather` | Inspect completed activities and activity weather |
| `generate_workout_data_prompt` | Generate an LLM prompt matching the `upload_workout` JSON schema |

## Roadmap Highlights

- **Shipped:** FastMCP 4.x compatibility, `garth==0.6.3` pin, workout-level `description`, interactive `login` CLI + MFA, `GARTH_TOKEN` cloud auth, bulk upload-and-schedule tool, interactive GitHub Pages app.
- **Next:** Long-term `garth` replacement, `update_workout` / `unschedule_workout` tools, built-in VDOT/HR zone helper, Streamable HTTP remote mode.

See the full interactive roadmap and vote or propose ideas on the **[Interactive Web App](https://danish-588.github.io/open-garmin-coach/#roadmap)** or in **[GitHub Issues](https://github.com/Danish-588/open-garmin-coach/issues)**.

## Disclaimer & Auth Note

- This is an **unofficial** open-source integration and is not affiliated with or endorsed by Garmin Ltd.
- Authentication currently pins `garth==0.6.3` (avoiding `garth` 0.8.0 HTTP 429 login failures). Because upstream `garth` is deprecated/unmaintained, a long-term auth replacement is planned before PyPI publication.

## Credits & License

- Community fork of [`st3v/garmin-workouts-mcp`](https://github.com/st3v/garmin-workouts-mcp) (original copyright Stev Witzel), with prompt design inspiration from [`openai-garmin-workout`](https://github.com/veelenga/openai-garmin-workout).
- Licensed under the **MIT License** — see [LICENSE](LICENSE). Contributions welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
