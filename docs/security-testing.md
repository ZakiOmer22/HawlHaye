# Security testing

One command runs the whole local security suite and produces a branded Word report.

```bash
npm run security:scan                      # headers, auth, CORS/CSRF, injection, rate limits + ZAP baseline, Nuclei, Semgrep, OSV, Trivy, Gitleaks, Hadolint, npm audit
npm run security:scan -- --attack          # adds the attack simulation + ZAP active scan (slow)
npm run security:scan -- --skip-zap        # skip the Docker web scanners
npm run security:scan -- --skip-code       # skip Semgrep / OSV / Trivy / Gitleaks / Hadolint
npm run security:scan -- --skip-bruteforce # do not trip the login rate limiter
```

## In the app (Settings → Security check-up tab)
Administrators run a safe, read-only self-check without a terminal. Tabs: **Check** (pick what to check, report details, start; results show a verdict, plain-language "what this means / how to fix" for every problem, and the technical log), **Report designer**, and **History**.
- **Report designer** builds the Word report from blocks: logos, title, report details, heading, text, highlighted note, custom table, signature lines, divider, spacer, page break, and every result section. Drag blocks (or use the arrows) to reorder, click a block to edit it, undo/redo, and use `{organization}`, `{title}`, `{date}`, `{preparedBy}`, `{target}` in any text. Page settings cover colours, font, size, page size, margins, language (English, Somali, Arabic), header, footer and page numbers. **Download a sample** shows the result before you run anything.
- **Templates**: save a design under a name, update or delete it. Shared by all administrators (table `report_templates`); any past run can be downloaded again with a different template.
- **History**: the last 50 runs are stored (`security_scan_runs`).
- The check-up includes a **Server settings, accounts & backups** area: distinct secret keys, https, audit-trail integrity, demo passwords on leadership accounts, two-step login for administrators and the Dean, and a recent encrypted backup.
- **It cannot lock you out.** Its requests to the API carry an in-memory token that the rate limiters skip (loopback only), so running it from the machine you are logged in on does not use up the login budget ([ADR 0004](adr/0004-scan-token-for-rate-limits.md)). It restarts nothing.
- It is quick (usually a few seconds) because it makes roughly 60 small requests to your own server; the command-line suite is the slow, deep one.
- The UI never starts Docker scanners or scans a URL you type (that would be a server-side request risk). ZAP, Nuclei, Semgrep and the dependency scans stay on the command line below.

## Rules
- **Local or staging only.** The script refuses non-localhost targets unless you pass `--i-own-this`. Never scan production or anyone else's system.
- Requires Node 22 and Docker Desktop (Docker is only needed for ZAP, Nuclei and the code scanners).
- Start the API (`npm run dev:api`) and the web app (`npm run dev:web`) first.

## Test accounts (`.env`, never committed)
```
TEST_EMAIL=admin@mail.com
TEST_PASSWORD=...
KNOWN_EMAIL=admin@mail.com
TEST_EMAIL2=dean@mail.com      # a second user in another role/office, for the IDOR checks
TEST_PASSWORD2=...             # optional: defaults to TEST_PASSWORD
```
Use throwaway accounts without 2FA. These must be demo or staging users only.

## Output (`security-report/`, git-ignored)
| File | What |
| --- | --- |
| `HAWLHAYE-security-report.docx` | Branded report with logos, findings, and the full run log |
| `summary.md` | Same result in Markdown |
| `results.json` | Machine-readable results |
| `zap-*.html/json`, `nuclei.jsonl`, `semgrep.json`, `trivy.json`, `gitleaks.json`, `osv.json` | Raw scanner output |

## What it covers
Headers and information leaks, exposed paths, unauthenticated access (401), CORS and CSRF, injection payloads, login and forgot-password rate limits, user enumeration, cookie flags, session replay after logout, verb tampering, hostile request bodies, burst load, IDOR between two users, ZAP baseline and active scans, Nuclei templates, Semgrep SAST, OSV and Trivy dependency scans, Gitleaks secrets, Hadolint, and `npm audit`.

## Known advisories
`npm audit` currently reports four moderate transitive items: `file-type` (mitigated by `apps/api/src/lib/safe-file-type.ts`) and `glob` / `minimatch` under `swagger-jsdoc`. Re-check after each dependency update.

## Reading dev-mode results
The in-app check-up also reports `unsafe-eval` in the CSP, plain http and missing HSTS when you run it against a dev server; these are expected locally. Findings that name `_next/static/chunks/...` development files, `unsafe-eval`, missing HSTS, or "HTTP Only Site" come from running on localhost in dev mode. Re-check against a production build (`npm run build` then start) before treating them as real.

## Automated checks in GitHub
`.github/workflows/ci.yml` (every push), `.github/workflows/weekly-security.yml` (Mondays: dependency audit, SBOM, image builds, Trivy), CodeQL, Gitleaks and Dependabot. See `SECURITY.md`.
