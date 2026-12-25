# Contributing to open-garmin-coach

Thanks for helping make **open-garmin-coach** better for runners and developers!

## Development Setup

Always use a clean virtual environment (never downgrade `fastmcp` in place):

```bash
git clone https://github.com/Danish-588/open-garmin-coach.git
cd open-garmin-coach
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
pip install -e .
```

## Running Tests & Linting

```bash
make test   # pytest with coverage
make lint   # ruff check .
```

> **Important:** Unit tests must mock `garth` calls and **never** require a live Garmin account, touch `~/.garth`, or include personal workout/activity data or tokens.

## Adding a New MCP Tool

1. Add the `@mcp.tool` function in `garmin_workouts_mcp/main.py` with clear type annotations and a concise docstring (LLMs read this schema directly).
2. Add the tool name to `expected_tools` in `tests/test_integration.py`.
3. Add unit tests in `tests/test_main.py` covering success, validation, and API error paths.
4. Add a one-line entry to the MCP Tools table in `README.md`.

## Submitting a Training Philosophy to `docs/`

You can either open a **[Training Philosophy issue](https://github.com/Danish-588/open-garmin-coach/issues/new?template=training_philosophy.yml)** or submit a PR directly:

1. Add your methodology object to `PHILOSOPHIES` and a matching sample week case in `generateSampleWeek()` inside `docs/app.js`.
2. Keep descriptions **original and educational**—do not copy copyrighted book schedules verbatim.
3. Ensure every generated workout matches `garmin_workouts_mcp.garmin_workout.make_payload` (decimal `min_per_km` pace targets or `heart rate` / `no target`).
4. Verify locally with `node --check docs/app.js` and open `docs/index.html` in a browser.

## Pull Request Checklist

- [ ] `make test` passes (including `tests/test_examples.py`)
- [ ] `make lint` (`ruff check .`) passes with zero errors
- [ ] No credentials, tokens, or personal Garmin data included
- [ ] Upstream MIT license (`LICENSE`) preserved
