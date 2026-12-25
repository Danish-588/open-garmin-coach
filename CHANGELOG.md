# Changelog

All notable changes to **open-garmin-coach** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
