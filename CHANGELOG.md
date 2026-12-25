# Changelog

All notable changes to **open-garmin-coach** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.11.0] — 2026-12-25

### Added
- **Local Web Application (`open-garmin-coach app`):**
  - Dependency-free `127.0.0.1` local HTTP server (`garmin_workouts_mcp/webapp.py`) with CSRF token protection, direct Garmin Connect sign-in + 2-step MFA (`garth` `return_on_mfa` / `resume_login`), automatic session resume (`GARTH_TOKEN` / `~/.garth`), and `--demo` offline mode.
  - Athlete-first UI (`garmin_workouts_mcp/webui/`) with a live Month/Week Garmin calendar showing both completed activities and scheduled workouts, drag-and-drop rescheduling, inline workout editor drawer, quick add-run flow, and clear sync status.
- **First-Class Athlete Preferences (`garmin_workouts_mcp/preferences.py`):**
  - Persisted locally in `~/.open-garmin-coach/preferences.json` and exposed to MCP via `get_preferences` and `set_preferences` (23 MCP tools total).
  - Supports long-run preferred days/max duration/terrain, easy-run days/duration/pace or HR cap, recurring commitments (gym, sports, time windows), travel/blackout ranges (blocked or easy-only), multi-race A/B/C calendar with auto-taper and post-race recovery, units, warm-up/cool-down defaults, and existing-workout policy.
  - Preference-aware planner `build_training_block_from_preferences` supporting 1–26 weeks or "until next A-race".
- **In-App AI Coach Proxy (`garmin_workouts_mcp/coach_ai.py`):**
  - Optional conversational coach supporting Google Gemini (free tier), Anthropic Claude, and OpenAI using a locally saved key (`~/.open-garmin-coach/ai_config.json`, `0600` permissions), plus a built-in no-AI fallback.
  - Every proposed workout is validated via `make_payload()` and previewed as a diff before syncing to Garmin.

### Changed
- **Photoreal Forerunner 965 Landing Page (`docs/`):**
  - Replaced procedural Three.js geometry with high-resolution studio renders of the Garmin Forerunner 965 that smoothly transition on scroll, paired with a live `<canvas>` AMOLED workout overlay and interactive drag-and-drop demo week.

## [0.10.0] — 2026-12-25

### Added
- **RFC 5545 Calendar Export (`garmin_workouts_mcp/calendar_export.py`):**
  - `export_block_to_ics` MCP tool and `open-garmin-coach export-ics <file> [--out] [--start-time HH:MM]` CLI command to export scheduled workouts into `.ics` files for Google Calendar, Apple Calendar, and Outlook.
- **Race-Day Pacing & Fueling Strategy (`garmin_workouts_mcp/zones.py`):**
  - `calculate_race_strategy` MCP tool and `open-garmin-coach pace -d <dist> -t <time> [--strategy] [--json]` CLI command generating checkpoint splits (`even`, `negative_split`, `conservative_start`) and carbohydrate/gel fueling cues for races >= 75 minutes.
- **Calendar Conflict Detection (`garmin_workouts_mcp/main.py`):**
  - `check_calendar_conflicts(dates)` MCP tool inspecting existing Garmin Connect calendar months before bulk-scheduling so new blocks never silently collide with existing workouts.

### Changed
- **Editorial Web Studio Redesign (`docs/`):**
  - Replaced synthetic CSS 3D chrome and neon colors with a calm Swiss/Garmin palette (`#f6f5f2` warm studio paper, `#121417` ink, `#0066cc` Garmin blue, `#d97706` threshold amber + Dark mode) and `Inter` + `JetBrains Mono` typography.
  - Added high-resolution **Garmin Forerunner 965** studio photography and editorial running photography (`docs/assets/`), plus real project, Garmin, and MCP reference links.
  - Reorganized the workspace into 3 focused progressive-disclosure tabs: **Schedule** (HTML5 drag-and-drop 7-day weekly board, draggable workout template chips, per-day blackout/time caps, inline step editor), **Profile & Pacing** (local Garmin profile dropzone, VDOT/HR zones, race-day splits & fueling), and **Export & Sync** (MCP prompt, week/block JSON, and `.ics` download).

## [0.9.0] — 2026-12-25

### Added
- **Garmin Athlete Telemetry & Profile Aggregation (`garmin_workouts_mcp/profile.py`):**
  - `get_athlete_profile(days=28)` MCP tool combining running/cycling VO2max, resting & max HR, weight, training status, HRV, daily summary, personal records, and rolling N-day activity history (weekly volume trend, longest run, average pace, sport breakdown) with graceful degradation for unsupported watch metrics.
  - `get_training_readiness(date)` and `get_personal_records()` MCP tools for recovery-aware coaching and race-history calibration.
  - `open-garmin-coach profile [--days 28] [--out my-profile.json]` CLI subcommand to export a local JSON snapshot for browser import (never committed to git).
- **Schedule-First Multi-Week Block Planner (`garmin_workouts_mcp/planner.py`):**
  - `generate_training_block(...)` MCP tool building 1–16 week periodized blocks (Base → Build → Peak → Taper + configurable deload weeks) around custom Mon–Sun availability, per-day time budgets, and travel/event blackout dates.
- **3D Layered Web Studio (`docs/`):**
  - Rebuilt with a Carbon Kinetic + Volt palette (and Alpine Light mode), `Bricolage Grotesque` / `IBM Plex Sans` / `IBM Plex Mono` typography, and true CSS 3D depth layers.
  - Pointer-tilting multi-layer 3D Garmin watch artifact with glass glare, pushers, zone progress arc, and auto-play step simulator.
  - 3D isometric multi-week volume skyline (click any week prism to inspect or customize), local Garmin Profile drag-and-drop importer (`localStorage` only), flexible Mon–Sun schedule builder with per-day time caps & blackout dates, inline workout step customizer, and full-block `.json` export.

## [0.8.0] — 2026-12-25

### Added
- **Deterministic VDOT & HR Zones Engine (`garmin_workouts_mcp/zones.py`):**
  - Implements Daniels & Gilbert (1979) oxygen-cost and sustainable `%VO2max` equations for Easy, Marathon, Threshold, Interval, and Repetition pace zones plus equivalent 5K/10K/Half/Marathon race predictions.
  - Supports Karvonen Heart Rate Reserve (`--max-hr` + `--resting-hr`) and `%MaxHR` (`--max-hr`) 5-zone bands.
- **New MCP tools:**
  - `calculate_training_zones` — returns Garmin-ready `min_per_km_range` values and optional HR zones so LLMs never hallucinate pace math.
  - `update_workout` — updates an existing Garmin Connect workout in place (`PUT /workout-service/workout/{workout_id}`).
  - `unschedule_workout` — removes a scheduled instance from the Garmin calendar without deleting the workout template (`DELETE /workout-service/schedule/{workout_schedule_id}`).
- **New CLI subcommands & flags:**
  - `open-garmin-coach validate <files...>` — validates single or bulk workout JSON files offline via `make_payload()`.
  - `open-garmin-coach zones --distance <dist> --time <time> [--max-hr] [--resting-hr] [--json]` — prints training zones from the terminal.
  - `open-garmin-coach --version` — prints the installed package version.
- **Interactive Web App (`docs/`):**
  - Interactive Garmin watch-face step simulator with zone progress arc and step-by-step navigation.
  - Exact Daniels-Gilbert VDOT calculator, race equivalencies strip, optional HR zones, and one-click `.json` download.
  - Daylight Editorial & Night Run themes.
- **Project Governance & CI:**
  - Added `CHANGELOG.md` and `SECURITY.md`.
  - Expanded GitHub Actions CI to test Python 3.10, 3.12, and 3.13 plus Node-to-Python validation of all generated `docs/app.js` workouts against `make_payload()`.

### Fixed
- Isolated `os.environ` (`clear=True`) in upstream login integration tests so an ambient `GARTH_TOKEN` or `GARTH_HOME` environment variable never interferes with local test runs.
- Updated `pyproject.toml` to PEP 639 `license = "MIT"` / `license-files = ["LICENSE"]` to eliminate setuptools deprecation warnings.

## [0.7.0] — 2026-12-25

### Added
- Rebranded community fork as **`open-garmin-coach`** (keeping `garmin-workouts-mcp` as a secondary CLI alias and preserving the upstream MIT `LICENSE`).
- Workout-level `description` support in `make_payload()` and `generate_workout_data_prompt`.
- Interactive `open-garmin-coach login [--garth-home PATH] [--export-token]` CLI subcommand using `getpass` and Garmin MFA prompts.
- In-memory `GARTH_TOKEN` authentication via `garth.client.loads` for cloud and headless environments without writing `~/.garth`.
- `bulk_upload_and_schedule_workouts` MCP tool with local pre-validation, configurable inter-request pacing (`delay_seconds`), and per-item `succeeded` / `partial` / `failed` reporting.
- Zero-build GitHub Pages app (`docs/`), validated `examples/*.json` fixtures, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, and GitHub issue/PR templates.

### Changed
- Migrated all 38 failing upstream tests to **FastMCP 4.x** (`mcp.list_tools()` and directly callable `@mcp.tool` functions).
- Pinned `garth==0.6.3` in both `pyproject.toml` and `requirements.txt` to avoid `garth` 0.8.0 HTTP 429 login errors and its broken `logfire` transitive dependency.
- Removed unsupported `walking` sport type from `generate_workout_data_prompt` and `DEFAULT_PACE` (kept `walking` for `list_activities` filtering).

### Fixed
- Fixed `garth.save` fallthrough in `login()` when `garth.login` fails (moved into `else:` block and mocked `garth.save` in tests so `~/.garth` is never overwritten on failure).

## [0.6.1] — Upstream Base

- Forked from [`st3v/garmin-workouts-mcp`](https://github.com/st3v/garmin-workouts-mcp) at commit `f2f3ddb` (`v0.6.1`, MIT License).
