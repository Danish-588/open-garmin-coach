<div align="center">

# Open Garmin Coach

**Plan your running around real life — and send every workout straight to your Garmin watch.**

[![Live App](https://img.shields.io/badge/Open%20App-open--garmin--coach.cloud.run-0f5cc0?style=flat&logo=googlecloud&logoColor=white)](https://open-garmin-coach.cloud.run)
[![CI](https://github.com/Danish-588/open-garmin-coach/actions/workflows/ci.yml/badge.svg)](https://github.com/Danish-588/open-garmin-coach/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-d97706.svg)](LICENSE)

[**Open the Web App →**](https://open-garmin-coach.cloud.run) &nbsp;·&nbsp; [Workout Studio](https://open-garmin-coach.cloud.run/workouts) &nbsp;·&nbsp; [Learn & Pace Zones](https://open-garmin-coach.cloud.run/learn) &nbsp;·&nbsp; [Garmin Setup Guide](https://open-garmin-coach.cloud.run/token-guide.html) &nbsp;·&nbsp; [Security & Privacy](#security--privacy)

<br />

<a href="https://open-garmin-coach.cloud.run">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/fr965-dark-3.jpg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/fr965-light-3.jpg" />
    <img src="docs/assets/fr965-light-3.jpg" alt="Garmin Forerunner 965 Titanium — Open Garmin Coach" width="420" />
  </picture>
</a>

</div>

---

Most running plans assume your week never changes. **Open Garmin Coach** is a free, open-source training studio built around *your* real schedule — with zero downloads required.

### What You Can Do

- **Start Clean, Plan Your Way:** Your calendar starts empty. Generate a 1–16 week block, drag workouts onto any day, or click **Paste from AI** to drop in a run or full week created by ChatGPT, Claude, or Gemini.
- **No Messy Overlaps:** If you already have runs scheduled, Open Garmin Coach asks before overwriting — letting you **Replace upcoming runs**, **Club onto the end of your plan**, **Fill open days only**, **Shift** the whole schedule (`-1d`, `+1d`, `+1w`), or **Bulk Remove** specific runs in seconds.
- **Easy Step Builder:** Build warmups, intervals, repeat blocks, pace or heart-rate targets, and fueling notes with one-click zone presets and a live watch preview.
- **Send Straight to Your Garmin Watch:** Link your Garmin account once (saved privately to your Google account so it works on your phone and every browser), see your live **VO2max**, **Resting HR**, and **Garmin calendar**, edit existing Garmin runs, and click **Send to Watch**.
- **Learn & Calculate Zones:** Explore 7 proven running philosophies (with suggested days/week and structure), calculate your exact VDOT pace and heart-rate zones, and plan race-day splits & fueling.

---

## Use It in 3 Simple Steps

1. **Open [open-garmin-coach.cloud.run](https://open-garmin-coach.cloud.run)** on your phone or computer.
2. **Sign in with Google** so your calendar and preferences stay synced everywhere.
3. **Click Connect Garmin** in the [Workout Studio](https://open-garmin-coach.cloud.run/workouts) (one-time 60-second setup with a copy-and-paste command for Mac or Windows — [see the guide](https://open-garmin-coach.cloud.run/token-guide.html)).

### Don't Want to Build Workouts by Hand?

Click **Paste from AI** in the Workout Studio:
1. Click **Copy AI Prompt** and paste it into ChatGPT, Claude, or Gemini (even on a free account).
2. Tell the AI what you want (*"Build a 4-day half marathon week around Tuesday gym and a Sunday long run"*).
3. Paste the reply back into Open Garmin Coach — your structured runs appear on the calendar ready to send to your watch.

---

## How It Works

```mermaid
flowchart LR
    U["You (Phone or Computer)"] --> W["Open Garmin Coach<br/>open-garmin-coach.cloud.run"]
    W <-->|"Private Calendar & Preferences"| FB["Google Sign-In +<br/>Cloud Sync"]
    W <-->|"VO2max, Calendar & Send to Watch"| GC["Garmin Connect &<br/>Your Watch"]
    AI["ChatGPT / Claude / Gemini"] -->|"Paste from AI or<br/>In-App Coach"| W
```

---

## For Power Users & Developers (Optional CLI & MCP)

Want to coach directly from **Claude Desktop**, **Antigravity**, or your terminal? Open Garmin Coach also includes a Python CLI and a 23-tool FastMCP 4.x server.

```bash
# Run without installing (requires uv)
uvx --from git+https://github.com/Danish-588/open-garmin-coach.git open-garmin-coach login --export-token

# Or install globally with pipx
pipx install git+https://github.com/Danish-588/open-garmin-coach.git
```

<details>
<summary><strong>MCP Client Config (Claude Desktop / Antigravity / Cursor)</strong></summary>

```json
{
  "mcpServers": {
    "open-garmin-coach": {
      "command": "open-garmin-coach"
    }
  }
}
```

</details>

<details>
<summary><strong>Offline CLI Calculators & Validators</strong></summary>

```bash
# Pace & heart-rate zones
open-garmin-coach zones --distance 10k --time 45:00 --max-hr 190 --resting-hr 50

# Race-day splits & fueling cues
open-garmin-coach pace --distance marathon --time 3:30:00 --strategy negative_split

# Export a plan to .ics (Google / Apple Calendar)
open-garmin-coach export-ics examples/bulk_week_schedule.json --start-time 06:30 --out training.ics

# Validate workout JSON offline
open-garmin-coach validate examples/daniels_threshold.json
```

</details>

<details>
<summary><strong>Self-Hosting, Versioning & Tests</strong></summary>

```bash
# Run the web app locally
npm install && npm start

# Run tests and lint
pytest tests/ -q && ruff check .
node --check server.js && node --check garmin-bridge.js && node --check docs/app.js
```

Releases and version bumps (`pyproject.toml` + `package.json` + GitHub Release notes) are automated via `.github/workflows/release.yml`.

</details>

---

## Security & Privacy

- **Your data is private:** Workouts and preferences are stored under your Google account with strict owner-only Cloud Firestore security rules (independently audited at 5/5).
- **We never store your Garmin password:** Your Garmin session token is generated on your own computer and stored server-side only (never accessible to browser scripts) so it auto-connects when you sign in with Google. Clicking **Disconnect** deletes it immediately.
- **Session-only AI keys:** If you use the in-app **Ask Your Coach** drawer, your API key stays in your browser for that session only and is never saved.
- **Found a security issue?** Please report it privately via [**GitHub Security Advisories**](https://github.com/Danish-588/open-garmin-coach/security/advisories/new) instead of opening a public issue.

> **Disclaimer:** Open Garmin Coach is an independent, unofficial open-source project and is not affiliated with or endorsed by Garmin Ltd.

---

## Credits & License

- **Community & Roadmap:** [CHANGELOG.md](CHANGELOG.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [Issues](https://github.com/Danish-588/open-garmin-coach/issues)
- **Built on:** Community fork of [`st3v/garmin-workouts-mcp`](https://github.com/st3v/garmin-workouts-mcp) (MIT), with prompt inspiration from [`openai-garmin-workout`](https://github.com/veelenga/openai-garmin-workout).
- **License:** MIT — see [LICENSE](LICENSE).
