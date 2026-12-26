<div align="center">

# Open Garmin Coach

**Structured Garmin workouts, built around your real schedule — straight to your watch.**

[![Live Web App](https://img.shields.io/badge/Live%20App-open--garmin--coach.cloud.run-0f5cc0?style=flat&logo=googlecloud&logoColor=white)](https://open-garmin-coach.cloud.run)
[![CI/CD Pipeline](https://github.com/Danish-588/open-garmin-coach/actions/workflows/ci.yml/badge.svg)](https://github.com/Danish-588/open-garmin-coach/actions/workflows/ci.yml)
[![Python 3.10–3.13](https://img.shields.io/badge/python-3.10%20--%203.13-3776ab.svg)](https://www.python.org/)
[![Node.js 22](https://img.shields.io/badge/node-22-339933.svg)](https://nodejs.org/)
[![FastMCP 4.x](https://img.shields.io/badge/FastMCP-4.x-0066cc.svg)](https://github.com/jlowin/fastmcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-d97706.svg)](LICENSE)

[**Open the Live Studio →**](https://open-garmin-coach.cloud.run) &nbsp;·&nbsp; [Workout Studio](https://open-garmin-coach.cloud.run/workouts) &nbsp;·&nbsp; [Learn & Calculators](https://open-garmin-coach.cloud.run/learn) &nbsp;·&nbsp; [CLI & MCP Setup](#option-b-local-cli--mcp-server) &nbsp;·&nbsp; [Security & Privacy](#security--privacy)

<br />

<a href="https://open-garmin-coach.cloud.run">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/fr965-dark-3.jpg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/fr965-light-3.jpg" />
    <img src="docs/assets/fr965-light-3.jpg" alt="Garmin Forerunner 965 Titanium — Open Garmin Coach" width="460" />
  </picture>
</a>

</div>

---

**Open Garmin Coach** is an all-in-one, open-source running studio and Garmin Connect MCP server. Use the [**live web app**](https://open-garmin-coach.cloud.run) with zero downloads—or run the local CLI & MCP server to coach directly from Claude, Antigravity, or your terminal.

### Why Open Garmin Coach?

- **Built Around Real Life, Not Rigid PDFs:** Set your long-run day, duration caps, easy HR ceiling, recurring gym commitments, travel dates, and A/B/C races.
- **Conflict-Aware Calendar (Never Blindly Stacks):** Dragging, dropping, or generating a multi-week plan detects overlaps with both planned workouts and synced Garmin sessions—letting you **Fill open days only**, **Start after current plan**, **Replace**, **Move to next open day**, or **Schedule a double** in one click.
- **Direct Garmin Connect Sync:** Connect Garmin right inside the web studio (Email + Password + automatic MFA, or paste a `GARTH_TOKEN`). Pull your live **VO2max**, **Resting HR**, **7-day mileage**, and **Garmin calendar**—click any synced Garmin workout to edit its steps, and click **Send to Watch** to schedule it straight to your Forerunner.
- **Tactile Visual Step Builder:** Sculpt warmups, repeat blocks, pace or heart-rate targets, and fueling notes with a live Forerunner preview, clickable proportional intensity timeline, one-click zone presets, and **1-click Shift Plan (`-1d`, `+1d`, `+1w`)**.
- **AI Optional — Your Choice of Coach:** Chat with the built-in **Ask Your Coach** drawer using your own Gemini, Claude, or OpenAI key, connect **Claude Desktop / Antigravity** via 23 MCP tools, or plan completely offline with deterministic VDOT & coaching philosophy models.

---

## Architecture

```mermaid
flowchart LR
    U["Runner (Browser)"] --> W["Open Garmin Coach Web App<br/>open-garmin-coach.cloud.run"]
    W <-->|"Google Sign-In &<br/>Owner-Only Cloud Sync"| FB["Firebase Auth +<br/>Cloud Firestore"]
    W <-->|"In-Memory OAuth Session<br/>(Calendar, VO2max, Push)"| GC["Garmin Connect &<br/>Forerunner Watch"]
    W <-->|"Optional BYO Key<br/>(Gemini / Claude / OpenAI)"| AI["In-App AI Coach"]

    DEV["Claude / Antigravity / Terminal"] --> MCP["open-garmin-coach<br/>Python CLI & 23 MCP Tools"]
    MCP <-->|"Local ~/.garth or<br/>GARTH_TOKEN"| GC
```

---

## Getting Started

### Option A: Unified Web App (Recommended — Zero Downloads)

Visit **[https://open-garmin-coach.cloud.run](https://open-garmin-coach.cloud.run)**:

1. **Explore & Plan Immediately:** Try the interactive 7-angle Forerunner 965 showcase, compare 7 running philosophies, calculate VDOT pace & Karvonen HR zones, and sculpt workouts in the [Workout Studio](https://open-garmin-coach.cloud.run/workouts).
2. **Sign in with Google:** Privately sync your multi-week calendar and athlete preferences across devices via Cloud Firestore.
3. **Connect Garmin:** Click **Connect Garmin** in the Workout Studio top bar to sign in with Garmin Connect (supports 2-step MFA or `GARTH_TOKEN`), view your live VO2max & calendar, edit existing Garmin workouts, and push sessions straight to your watch.

<details>
<summary><strong>Self-hosting the web app locally or on Cloud Run</strong></summary>

```bash
git clone https://github.com/Danish-588/open-garmin-coach.git
cd open-garmin-coach
npm install
npm start
# Serves the unified web app + Garmin bridge + AI coach proxy at http://localhost:8080
```

To rebuild the bundled Firebase client (`docs/firebase-client.js`) after editing `web-src/firebase-client.js`:

```bash
npm run build
```

</details>

---

### Option B: Local CLI & MCP Server

Run offline calculators, export `.ics` files, export a `GARTH_TOKEN`, or connect **Claude Desktop / Antigravity** directly to Garmin Connect via MCP:

```bash
# Instant zero-install run via uvx
uvx --from git+https://github.com/Danish-588/open-garmin-coach.git open-garmin-coach --help

# Or install globally once via pipx
pipx install git+https://github.com/Danish-588/open-garmin-coach.git
```

#### 1. Authenticate Once in Your Terminal

```bash
# Interactive login (hidden password prompt + MFA) saved to ~/.garth
open-garmin-coach login

# Or export a portable session token for headless / cloud / web token tab
open-garmin-coach login --export-token
```

#### 2. Add to Your MCP Client (Claude Desktop / Antigravity / Cursor)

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
<summary><strong>Running headless or in CI/cloud?</strong> Use <code>GARTH_TOKEN</code></summary>

Set `GARTH_TOKEN` in your environment or secret manager (never commit it to git). When present, `open-garmin-coach` restores your Garmin session directly in memory via `garth.client.loads()` without touching `~/.garth` or requiring `GARMIN_EMAIL`/`GARMIN_PASSWORD`.

</details>

---

## What's Inside the Web Studio

| Page | Highlights |
| :--- | :--- |
| **[Home](https://open-garmin-coach.cloud.run)** | Scroll- and drag-driven **7-angle photorealistic Forerunner 965 turntable** (dedicated light paper & obsidian dark studio sets), perspective-tracked live AMOLED display, and quick navigation. |
| **[Workout Studio](https://open-garmin-coach.cloud.run/workouts)** | Month/Week calendar, draggable template shelf, **Conflict Resolver** & **Smart Plan Merge**, **Shift Plan (`-1d`/`+1d`/`+1w`)**, tactile Step Builder with mini watch & intensity timeline, **Connect Garmin** modal (MFA + token fallback), **Send to Watch**, **Preferences** modal, **Ask Your Coach** AI drawer, `.ics` export, and bulk JSON copy. |
| **[Learn & Calculators](https://open-garmin-coach.cloud.run/learn)** | Educational breakdowns of 7 running philosophies (*Jack Daniels VDOT, Pete Pfitzinger, Hal Higdon, 80/20 Polarized, Hansons, Norwegian Sub-Threshold, Trail & Ultra*), interactive **VDOT Pace + Karvonen HR Zone Calculator**, and **Race-Day Split & Carb Fueling Planner**. |

---

## Try These AI Prompts (In-App Coach or MCP)

> **Adaptive weekly plan:** *"Pull my Garmin profile and recent readiness, calculate my VDOT zones, check my calendar for conflicts next week, and schedule 4 runs around my 45-minute weekday limit and Sunday long run."*

> **Single structured workout:** *"Upload a 4×6 min threshold cruise session at my current T-pace with 60s jog recoveries, warmup, cooldown, and a fueling note in the description."*

> **Race-day pacing & calendar export:** *"Build a negative-split pacing and gel fueling plan for a 3:30 marathon, then export my final 4 taper weeks to an `.ics` calendar file at 06:30."*

<details>
<summary><strong>Inspect a validated structured workout JSON (<code>examples/daniels_threshold.json</code>)</strong></summary>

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

More CI-validated templates live in [`examples/`](examples/).

</details>

---

## CLI Tools (Offline & Garmin)

Every calculator, validator, and `.ics` exporter works offline with zero login required:

```bash
# Calculate Daniels-Gilbert VDOT pace zones + Karvonen HR zones
open-garmin-coach zones --distance 10k --time 45:00 --max-hr 190 --resting-hr 50

# Generate race-day checkpoint splits & carb fueling cues
open-garmin-coach pace --distance marathon --time 3:30:00 --strategy negative_split

# Convert a bulk workout plan JSON into an .ics file for Google/Apple Calendar
open-garmin-coach export-ics examples/bulk_week_schedule.json --start-time 06:30 --out training.ics

# Validate single or bulk workout JSON files offline against make_payload()
open-garmin-coach validate examples/daniels_threshold.json examples/bulk_week_schedule.json

# Export your Garmin VO2max, HR, PRs & 28-day history JSON (requires login)
open-garmin-coach profile --days 28 --out my-profile.json

# Run the optional localhost-only Python web app
open-garmin-coach app
```

---

## MCP Tools Reference (23 Total)

| Category | Tools | What They Do |
| :--- | :--- | :--- |
| **Athlete & Preferences** | `get_athlete_profile`, `get_training_readiness`, `get_personal_records`, `get_preferences`, `set_preferences` | Pull VO2max, resting/max HR, HRV, PRs, 28-day history, and read/write saved athlete training preferences |
| **Pacing & Planning** | `calculate_training_zones`, `calculate_race_strategy`, `generate_training_block` | Compute Daniels-Gilbert VDOT & HR zones, race splits/fueling, and schedule-aware multi-week blocks |
| **Upload & Scheduling** | `upload_workout`, `update_workout`, `schedule_workout`, `unschedule_workout`, `bulk_upload_and_schedule_workouts` | Create, edit, schedule, unschedule, or rate-limited bulk-upload workouts with descriptions & repeats |
| **Calendar & Export** | `get_calendar`, `check_calendar_conflicts`, `export_block_to_ics` | Read Garmin calendar, catch date conflicts before bulk upload, and export RFC 5545 `.ics` files |
| **Library & Activities** | `list_workouts`, `get_workout`, `delete_workout`, `list_activities`, `get_activity`, `get_activity_weather`, `generate_workout_data_prompt` | Manage saved workouts, inspect completed runs & weather, or generate schema prompts |

---

## Security & Privacy

Open Garmin Coach is designed so your credentials and training data stay strictly under your control:

- **Owner-Only Cloud Sync (`firestore.rules`):** Every workout and preference document in Cloud Firestore enforces strict authenticated owner-only access (`ownerId == request.auth.uid`), immutable ownership fields, explicit schema/type/size validation, and default-deny rules (independently audited at **5/5 Secure**).
- **Zero Plaintext Garmin Password Storage:**
  - On the live web app, Garmin Connect credentials are sent over HTTPS solely to obtain a temporary Garmin OAuth session token held **strictly in server memory** scoped to your verified Firebase Auth UID—passwords are never logged, written to disk, or stored in Firestore. Disconnecting (or idle sleep) clears the session immediately.
  - Prefer not to type your password in the browser? Use the **Session Token** tab with `open-garmin-coach login --export-token`.
- **Session-Only AI Keys:** API keys pasted into **Ask Your Coach** are kept in browser memory for the current session only and sent only when you send a message.
- **Localhost-Only Python App & Safe CLI Auth:** `open-garmin-coach app` binds strictly to `127.0.0.1` with per-session CSRF tokens. CLI OAuth tokens live in `~/.garth` and optional local AI config uses `0600` permissions.
- **Keep Secrets Private:** Treat `~/.garth/`, `GARTH_TOKEN`, and AI API keys like passwords—never commit them to git or share them in issues.
- **Reporting a Vulnerability:** Please do **not** open a public issue with exploit details or sensitive logs. Report security issues privately via [**GitHub Security Advisories**](https://github.com/Danish-588/open-garmin-coach/security/advisories) with a minimal reproduction using dummy data.

> **Disclaimer:** This is an independent, unofficial open-source project and is not affiliated with, endorsed by, or sponsored by Garmin Ltd. Use responsibly and respect Garmin Connect rate limits.

---

## Project Structure & Development

```text
├── docs/                  # Unified responsive web app (Home, Workout Studio, Learn, photoreal assets)
├── web-src/               # Firebase Web SDK source (bundled to docs/firebase-client.js)
├── server.js              # Express server for Cloud Run (serves docs/, /api/coach, /api/garmin/*)
├── garmin-bridge.js       # Zero-dependency Node.js Garmin SSO/MFA/OAuth/API bridge
├── firestore.rules        # Strict least-privilege Cloud Firestore security rules
├── garmin_workouts_mcp/   # Python FastMCP 4.x server, CLI calculators, planner, and local webapp
├── examples/              # CI-validated Garmin workout & bulk schedule JSON templates
└── tests/                 # 137 pytest unit & integration tests
```

Run the full verification suite locally:

```bash
# Python tests & lint
pytest tests/ -q
ruff check .

# Node syntax checks
node --check server.js && node --check garmin-bridge.js && node --check docs/app.js
```

---

## Contributing, Credits & License

- **Project Docs:** [CHANGELOG.md](CHANGELOG.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [Issues & Roadmap](https://github.com/Danish-588/open-garmin-coach/issues)
- **Credits:** Community fork of [`st3v/garmin-workouts-mcp`](https://github.com/st3v/garmin-workouts-mcp) (original copyright Stev Witzel), with prompt inspiration from [`openai-garmin-workout`](https://github.com/veelenga/openai-garmin-workout).
- **License:** MIT — see [LICENSE](LICENSE).
