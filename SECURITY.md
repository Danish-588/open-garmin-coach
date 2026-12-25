# Security Policy

## Handling Garmin Credentials Safely

`open-garmin-coach` is designed so you **never** need to paste your Garmin Connect password into an AI chat or commit credentials to git:

- **Local usage:** Run `open-garmin-coach login` in your own terminal. Your password is read silently via `getpass` and only OAuth session tokens are saved locally to `~/.garth` (or `GARTH_HOME`).
- **Cloud / headless usage:** Run `open-garmin-coach login --export-token` locally and store the resulting `GARTH_TOKEN` string in a secret manager or encrypted environment variable. When `GARTH_TOKEN` is set, the server loads the session in memory without writing token files to disk.
- **Never share tokens in issues or PRs:** Treat `~/.garth/` files and `GARTH_TOKEN` strings like passwords—never attach them to bug reports, logs, or commits.

## Reporting a Vulnerability

If you discover a security issue (such as credential leakage in logs, unsafe token handling, or dependency vulnerabilities):

1. **Do not open a public GitHub issue** with exploit details or sensitive data.
2. Report it privately via GitHub's **Security → Advisories → Report a vulnerability** tab on [`Danish-588/open-garmin-coach`](https://github.com/Danish-588/open-garmin-coach/security/advisories).
3. Include a minimal description, affected version, and reproduction steps (using dummy data only).

We will acknowledge reports promptly and coordinate a fix before public disclosure.
