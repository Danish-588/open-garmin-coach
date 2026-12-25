<div align="center">

# open-garmin-coach

**Structured Garmin workouts, built around your real schedule.**

[![CI/CD Pipeline](https://github.com/Danish-588/open-garmin-coach/actions/workflows/ci.yml/badge.svg)](https://github.com/Danish-588/open-garmin-coach/actions/workflows/ci.yml)
[![Python 3.10–3.13](https://img.shields.io/badge/python-3.10%20--%203.13-3776ab.svg)](https://www.python.org/)
[![FastMCP 4.x](https://img.shields.io/badge/FastMCP-4.x-0066cc.svg)](https://github.com/jlowin/fastmcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-d97706.svg)](LICENSE)

[**Launch the Interactive Studio →**](https://danish-588.github.io/open-garmin-coach/) &nbsp;·&nbsp; [Quickstart](#quickstart) &nbsp;·&nbsp; [Example Prompts](#try-these-prompts) &nbsp;·&nbsp; [CLI Tools](#cli-tools) &nbsp;·&nbsp; [Security & Privacy](#security--privacy)

<br />

<a href="https://danish-588.github.io/open-garmin-coach/">
  <img src="docs/assets/forerunner-965.jpg" alt="Garmin Forerunner 965 displaying a structured threshold workout step" width="520" />
</a>

</div>

---

`open-garmin-coach` connects AI assistants like **Antigravity** and **Claude** directly to **Garmin Connect** via the Model Context Protocol (MCP). Instead of manually clicking through 20 workout steps in Garmin Connect—or getting forced into a rigid template—you can pull your real VO2max, heart rate, and recent training history, plan multi-week blocks around the days you can actually run, and sync everything straight to your watch and calendar.

### What You Can Do

- **Plan visually in the browser:** Drag and drop workouts across a 7-day board, set per-day time caps and blackout dates, preview VDOT/HR zones & race splits, and export `.json` or `.ics` in the [**Interactive Studio**](https://danish-588.github.io/open-garmin-coach/).
- **Coach with your real Garmin data:** Pull your VO2max, resting/max HR, HRV/readiness, PRs, and 28-day activity history so workouts match your actual fitness.
- **Sync full training blocks safely:** Check existing Garmin calendar conflicts, validate payloads locally, and bulk-upload & schedule multi-week blocks with built-in rate-limit pacing.
- **Keep your calendar & race day aligned:** Export workouts to Google/Apple Calendar (`.ics`) and compute negative-split race checkpoints with gel fueling cues.

```mermaid
flowchart LR
    A["Your Schedule + Garmin Profile"] --> B["Antigravity / Claude"]
    B -->|"zones · conflict check · bulk upload"| C["open-garmin-coach MCP"]
    C -->|"Garmin Connect API"| D["Garmin Calendar & Watch"]
    C -->|"export-ics"| E["Google / Apple Calendar"]
```

---

## Quickstart

### 1. Install

```bash
git clone https://github.com/Danish-588/open-garmin-coach.git
cd open-garmin-coach
python -m venv .venv && source .venv/bin/activate
pip install -e .
```

*(Installs `open-garmin-coach`, plus `garmin-workouts-mcp` as a backwards-compatible alias.)*

### 2. Log In to Garmin Connect

Run the interactive login in your own terminal—your password is read silently via `getpass` and supports Garmin MFA:

```bash
open-garmin-coach login
```

<details>
<summary><strong>Running in the cloud or headless?</strong> Use <code>GARTH_TOKEN</code> instead</summary>

Export a session token locally, then store it in your secret manager or environment variable (never commit it to git):

```bash
open-garmin-coach login --export-token
```

When `GARTH_TOKEN` is set in the environment, `open-garmin-coach` loads your session directly in memory without writing to `~/.garth`.

</details>

### 3. Add to Your MCP Client

Add this to your Antigravity / Claude Desktop MCP config:

```json
{
  "mcpServers": {
    "open-garmin-coach": {
      "command": "open-garmin-coach"
    }
  }
}
```

*(For cloud/headless setups, add `"env": { "GARTH_TOKEN": "<your-secret>" }`.)*

---

## Try These Prompts

Once connected, just talk to your AI assistant:

> **Adaptive weekly plan:** *"Pull my Garmin profile and recent readiness, calculate my VDOT zones, check my calendar for conflicts next week, and schedule 4 runs around my 45-minute weekday limit and Sunday long run."*

> **Single structured workout:** *"Upload a 4×6 min threshold cruise session at my current T-pace with 60s jog recoveries, warmup, cooldown, and a fueling note in the description."*

> **Race-day pacing & calendar export:** *"Build a negative-split pacing and gel fueling plan for a 3:30 marathon, then export my final 4 taper weeks to an `.ics` calendar file at 06:30."*

<details>
<summary><strong>See an example structured workout JSON (<code>examples/daniels_threshold.json</code>)</strong></summary>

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

More validated templates live in [`examples/`](examples/).

</details>

---

## CLI Tools

Every offline calculator and exporter works right from the terminal—no Garmin login required:

```bash
# Calculate Daniels-Gilbert VDOT pace zones + Karvonen HR zones
open-garmin-coach zones --distance 10k --time 45:00 --max-hr 190 --resting-hr 50

# Generate race-day checkpoint splits & carb fueling cues
open-garmin-coach pace --distance marathon --time 3:30:00 --strategy negative_split

# Convert a bulk workout plan JSON into an .ics file for Google/Apple Calendar
open-garmin-coach export-ics examples/bulk_week_schedule.json --start-time 06:30 --out training.ics

# Validate single or bulk workout JSON files offline before uploading
open-garmin-coach validate examples/daniels_threshold.json examples/bulk_week_schedule.json

# Export your local Garmin VO2max, HR, PRs & 28-day history JSON for the web studio (uses login)
open-garmin-coach profile --days 28 --out my-profile.json
```

---

## MCP Tools (21 Total)

| Category | Tools | What They Do |
| :--- | :--- | :--- |
| **Athlete & Readiness** | `get_athlete_profile`, `get_training_readiness`, `get_personal_records` | Pull VO2max, resting/max HR, HRV, training status, PRs, and rolling N-day history |
| **Pacing & Planning** | `calculate_training_zones`, `calculate_race_strategy`, `generate_training_block` | Compute Daniels-Gilbert VDOT & HR zones, race splits/fueling, and 1–16 week schedule-aware blocks |
| **Upload & Scheduling** | `upload_workout`, `update_workout`, `schedule_workout`, `unschedule_workout`, `bulk_upload_and_schedule_workouts` | Create, edit, schedule, unschedule, or rate-limited bulk-upload workouts with descriptions & repeats |
| **Calendar & Export** | `get_calendar`, `check_calendar_conflicts`, `export_block_to_ics` | Read Garmin calendar, catch date conflicts before bulk upload, and export RFC 5545 `.ics` files |
| **Library & Activities** | `list_workouts`, `get_workout`, `delete_workout`, `list_activities`, `get_activity`, `get_activity_weather`, `generate_workout_data_prompt` | Manage saved workouts, inspect completed runs & weather, or generate schema prompts |

---

## Security & Privacy

`open-garmin-coach` is built so you **never** have to paste your Garmin password into an AI chat or commit personal data to git:

- **Safe local auth:** `open-garmin-coach login` reads your password silently via `getpass` and saves only OAuth session tokens locally in `~/.garth` (or `GARTH_HOME`).
- **In-memory cloud auth:** When `GARTH_TOKEN` is set, the session is loaded strictly in memory (`garth.client.loads`) without writing token files to disk.
- **Browser-local studio:** Imported `my-profile.json` snapshots stay in your browser (`localStorage`) and are never uploaded to any third-party server.
- **Keep secrets private:** Treat `~/.garth/`, `GARTH_TOKEN`, and exported `my-profile.json` files like passwords—never commit them to git or paste them into GitHub issues.
- **Reporting a vulnerability:** Please do **not** open a public issue with exploit details or sensitive logs. Report security issues privately via [**GitHub Security Advisories**](https://github.com/Danish-588/open-garmin-coach/security/advisories) with a minimal reproduction using dummy data.

> **Disclaimer & Auth Note:** This is an unofficial open-source project and is not affiliated with or endorsed by Garmin Ltd. It currently pins `garth==0.6.3` to avoid HTTP 429 login issues in `garth` 0.8.0; replacing the unmaintained `garth` backend is tracked in [Issues](https://github.com/Danish-588/open-garmin-coach/issues) ahead of PyPI publication.

---

## Contributing, Credits & License

- **Project Docs:** [CHANGELOG.md](CHANGELOG.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [Issues & Roadmap](https://github.com/Danish-588/open-garmin-coach/issues)
- **Credits:** Community fork of [`st3v/garmin-workouts-mcp`](https://github.com/st3v/garmin-workouts-mcp) (original copyright Stev Witzel), with prompt inspiration from [`openai-garmin-workout`](https://github.com/veelenga/openai-garmin-workout).
- **License:** MIT — see [LICENSE](LICENSE).
