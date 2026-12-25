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
  <img src="docs/assets/forerunner-threshold.jpg" alt="Garmin Forerunner 965 displaying a structured threshold workout" width="520" />
</a>

</div>

---

`open-garmin-coach` is a **local Garmin Connect training app & MCP server**. Sign in privately on your own computer, view and drag-and-drop your real Garmin calendar, set your real-life preferences (long-run day, easy caps, fixed commitments, travel, A/B/C races), and coach with a free Gemini/Claude/OpenAI key, via MCP, or in built-in no-AI mode.

### What You Can Do

- **Run the Local App (`open-garmin-coach app`):** Sign into Garmin Connect locally (with 2-step MFA), inspect your real VO2max, readiness, completed runs, and scheduled workouts in a Month/Week calendar, drag-and-drop to reschedule, and edit workouts inline.
- **First-Class Athlete Preferences:** Set your long-run day & duration cap, easy-run pace/HR cap, recurring commitments (gym, sports), travel/blackout dates, and A/B/C race priorities—respected everywhere by the planner, the in-app coach, and MCP.
- **3 Coaching Modes:** Chat with an in-app AI coach (paste a free Gemini, Claude, or OpenAI key stored locally at `0600`), connect **Claude Desktop / Antigravity** via MCP, or use built-in deterministic no-AI planning.
- **Preview First, Sync Safely:** Every AI or planner suggestion is validated via `make_payload()` and shown as a clear diff before syncing to Garmin.

```mermaid
flowchart LR
    A["Your Preferences & Garmin Profile"] --> B["open-garmin-coach app (127.0.0.1)"]
    B <-->|"Live Calendar, Workouts & Telemetry"| C["Garmin Connect & Watch"]
    B <-->|"Optional AI Key (Gemini / Claude / OpenAI)"| D["In-App Coach"]
    A --> E["Claude / Antigravity via MCP"]
    E --> C
```

---

## Quickstart

### 1. Launch Instantly with `uvx` or `pipx` (No Virtualenv Needed)

```bash
# Instant zero-install run via uvx
uvx --from git+https://github.com/Danish-588/open-garmin-coach.git open-garmin-coach app

# Or install globally once via pipx
pipx install git+https://github.com/Danish-588/open-garmin-coach.git
open-garmin-coach app
```

Your browser opens to `http://127.0.0.1:8765` where you can sign into Garmin Connect (with MFA) or click **Try Demo Calendar** to explore offline first (`open-garmin-coach app --demo`). Standalone Windows/macOS desktop packaging is tracked on the roadmap.

### 2. Optional: Connect Claude Desktop / Antigravity via MCP

If you prefer coaching from your MCP client, log in once in your terminal and add the server:

```bash
open-garmin-coach login
```

```json
{
  "mcpServers": {
    "open-garmin-coach": {
      "command": "open-garmin-coach"
    }
  }
}
```

<details>
<summary><strong>Running in the cloud or headless?</strong> Use <code>GARTH_TOKEN</code> instead</summary>

Export a session token locally, then store it in your secret manager or environment variable (never commit it to git):

```bash
open-garmin-coach login --export-token
```

When `GARTH_TOKEN` is set in the environment, `open-garmin-coach` loads your session directly in memory without writing to `~/.garth`.

</details>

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

## MCP Tools (23 Total)

| Category | Tools | What They Do |
| :--- | :--- | :--- |
| **Athlete & Preferences** | `get_athlete_profile`, `get_training_readiness`, `get_personal_records`, `get_preferences`, `set_preferences` | Pull VO2max, resting/max HR, HRV, PRs, 28-day history, and read/write saved athlete training preferences |
| **Pacing & Planning** | `calculate_training_zones`, `calculate_race_strategy`, `generate_training_block` | Compute Daniels-Gilbert VDOT & HR zones, race splits/fueling, and schedule-aware multi-week blocks |
| **Upload & Scheduling** | `upload_workout`, `update_workout`, `schedule_workout`, `unschedule_workout`, `bulk_upload_and_schedule_workouts` | Create, edit, schedule, unschedule, or rate-limited bulk-upload workouts with descriptions & repeats |
| **Calendar & Export** | `get_calendar`, `check_calendar_conflicts`, `export_block_to_ics` | Read Garmin calendar, catch date conflicts before bulk upload, and export RFC 5545 `.ics` files |
| **Library & Activities** | `list_workouts`, `get_workout`, `delete_workout`, `list_activities`, `get_activity`, `get_activity_weather`, `generate_workout_data_prompt` | Manage saved workouts, inspect completed runs & weather, or generate schema prompts |

---

## Security & Privacy

`open-garmin-coach` is built so you **never** have to paste your Garmin password into an AI chat or send credentials to a third-party server:

- **Localhost-only web app:** `open-garmin-coach app` binds strictly to `127.0.0.1`, enforces per-session CSRF tokens on all write requests, and never logs passwords or MFA codes.
- **Safe local auth:** Sign in via the local app or `open-garmin-coach login` (silent `getpass` + MFA). OAuth tokens are saved locally in `~/.garth` (or `GARTH_HOME`), and optional AI keys are saved locally in `~/.open-garmin-coach/ai_config.json` with `0600` file permissions.
- **In-memory cloud auth:** When `GARTH_TOKEN` is set, the session is loaded strictly in memory (`garth.client.loads`) without writing token files to disk.
- **Keep secrets private:** Treat `~/.garth/`, `~/.open-garmin-coach/ai_config.json`, and `GARTH_TOKEN` like passwords—never commit them to git or paste them into GitHub issues.
- **Reporting a vulnerability:** Please do **not** open a public issue with exploit details or sensitive logs. Report security issues privately via [**GitHub Security Advisories**](https://github.com/Danish-588/open-garmin-coach/security/advisories) with a minimal reproduction using dummy data.

> **Disclaimer & Auth Note:** This is an unofficial open-source project and is not affiliated with or endorsed by Garmin Ltd. It currently pins `garth==0.6.3` to avoid HTTP 429 login issues in `garth` 0.8.0; replacing the unmaintained `garth` backend is tracked in [Issues](https://github.com/Danish-588/open-garmin-coach/issues) ahead of PyPI publication.

---

## Contributing, Credits & License

- **Project Docs:** [CHANGELOG.md](CHANGELOG.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [Issues & Roadmap](https://github.com/Danish-588/open-garmin-coach/issues)
- **Credits:** Community fork of [`st3v/garmin-workouts-mcp`](https://github.com/st3v/garmin-workouts-mcp) (original copyright Stev Witzel), with prompt inspiration from [`openai-garmin-workout`](https://github.com/veelenga/openai-garmin-workout).
- **License:** MIT — see [LICENSE](LICENSE).
