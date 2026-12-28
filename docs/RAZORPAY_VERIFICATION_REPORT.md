# Verification report · 28 December 2026 UTC

Baseline b07356bf1b76c0780479ca9e6eb50ae3aa44b3d6. Runtime and tests verified at [65f4d1e](https://github.com/bakhtiarsiddiqui/chargeback-sentinel/commit/65f4d1e3eb0c60023df7d7b6746b51d09a7af87b). Subsequent delivery files include the reproducible static-site packaging script, documentation and captured screenshots. See [PR #1](https://github.com/bakhtiarsiddiqui/chargeback-sentinel/pull/1) for current CI.

Local environment used macOS, Node 22.22.2, Python 3.11, XGBoost 3.1.3, scikit-learn 1.9.1 and Playwright with Chrome. Docker used linux/amd64 and the CPU-only XGBoost wheel. CI runs on Ubuntu and Chromium.

| Check | Result |
|---|---|
| npm ci and original tests | 9 Node passes. Python ran 15 with 3 import errors. Three npm advisories |
| npm run data:generate, npm run ml:train, npm run ml:evaluate | 50,000 records. 6,656 correct out of 7,500 test cases. [Detailed results](ml_pipeline.md) |
| npm test | 11 passed |
| npm run test:python after training | 62 passed, no skips. Missing and corrupt artifact logs are intentional test inputs |
| CHROME_CHANNEL=chrome npm run test:e2e | 5 passed, no skips. All nine Express predictions matched direct Python calls. Includes an offline upstream and safe partial review |
| Docker candidate with 512 MiB cap | 4 passed, one local-only outage skipped |
| DEMO_URL=https://chargeback-sentinel-bakhtiar.onrender.com npm run test:e2e | 4 passed, one local-only outage skipped |
| DEMO_URL=https://chargeback-sentinel-bakhtiar.vercel.app npm run test:e2e -- browser.spec.js | 2 passed, one local-only outage skipped. Fresh Chrome desktop and mobile contexts |
| Dependency review | npm audit fix resolved the three findings. npm reported zero remaining. pip-audit --no-deps --disable-pip -r requirements.txt reported no known issues for direct pins on macOS. Python transitive and container packages were outside that scan |
| GitHub Actions | CI Pipeline succeeded for the runtime commit |

## Live evidence

The [API](https://chargeback-sentinel-bakhtiar.onrender.com/health), [readiness proxy](https://chargeback-sentinel-bakhtiar.onrender.com/ready) and [evaluation](https://chargeback-sentinel-bakhtiar.onrender.com/api/model/evaluation) returned 200. The model reported xgb-v1-sigmoid, weighted F1 0.8878 and win Brier score 0.09095. CB-1001 returned 0.9139 on run a58a44bd-f216-4115-bcde-ef288f394e30. Render logs showed Python POST /score returning 200 and Express completion with the model version. CB-9999 returned 404. Invalid changes and attempts to bypass review returned 400, large JSON returned 413 and unapproved browser origins returned 403.

The browser journeys covered queue search, real analysis, evidence, approval and rejection, trace visibility, refresh reset, navigation and mobile width. The desktop test checked for browser errors. [Overview](screenshots/overview.png) · [Case](screenshots/analysis.png) · [Mobile](screenshots/mobile.png)

## Boundaries

No induced outage on the public service. No independent tests of real dispute performance, persistent approvals, penetration resistance, sustained load, or availability guarantees. The hosted artifact is built from source and never exposed as a browser download. No credentials are required by the four public frontend assets. No bank submission exists. Live verification is a point-in-time observation. Free services can sleep or exhaust shared quotas.
