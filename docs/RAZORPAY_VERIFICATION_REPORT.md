# Verification report · 29 December 2026 UTC

## Background microphone update

The [workspace](https://chargeback-sentinel-bakhtiar.vercel.app/merchant.html) now offers separate, per-session background listening. The new local run passed 20 Node tests, 65 Python tests and 15 Playwright tests. These cover explicit opt-in, ignoring ambient transcripts, the wake-only spoken cue, stopping by voice, microphone loss, a late permission response, page exit and browser suspension. The original hands-free results below describe the prior release.

In a separate desktop Chrome check, another tab gained focus and the window was minimized. The speech recognizer took two synthetic audio tracks and real speech synthesis started both the weekly and monthly replies. The closed chat contained zero transcript characters. Opening chat brought back both responses. Chrome reported the page as visible despite loss of focus and a minimized window, so the browser checks also simulated a hidden page. A separate virtual-mic recording missed the first wake phrase. Physical microphone quality, locked or sleeping devices and mobile background operation remain unverified. See the [background voice guide](MERCHANT_WORKSPACE.md#use-tom-with-the-browser-minimized).

## Earlier merchant workspace and hands-free Tom

The [public site](https://chargeback-sentinel-bakhtiar.vercel.app/merchant.html) and the [Render application](https://chargeback-sentinel-bakhtiar.onrender.com/merchant.html) were checked against [0196210](https://github.com/bakhtiarsiddiqui/chargeback-sentinel/commit/01962108137291ba2902608b40abe1b6208c84dc). All 15 Vercel assets, including the three fonts and licenses, matched the local static build byte for byte. The Docker web service reported live on this exact commit. Both [branch CI](https://github.com/bakhtiarsiddiqui/chargeback-sentinel/actions/runs/52635579056) and [pull request CI](https://github.com/bakhtiarsiddiqui/chargeback-sentinel/actions/runs/52635586164) passed.

| Command or target | Observed result |
| --- | --- |
| `npm test` | 20 passed, no skips. Includes gateway pagination, token isolation, calendar cutoffs and clarification |
| `npm run test:python` | 65 passed, no skips. Includes intent classification, model behavior and corrupt or missing artifact handling |
| `CHROME_CHANNEL=chrome npm run test:e2e` | 12 passed, no skips, including private workspace sign-in and sign-out against an isolated simulated provider |
| Render with `DEMO_URL` and `npm run test:e2e` | 10 passed. Two local-only tests skipped, for an induced upstream outage and a simulated private account |
| Vercel with `STATIC_SITE=1`, `DEMO_URL` and `npm run test:e2e -- browser.spec.js merchant.spec.js` | 7 passed. Skipped the local outage and the API-only test covered on Render |

**Live checks.** Liveness, proxied FastAPI readiness, evaluation, all nine merchant ledgers, both period questions and the case workflow returned 200. Each store returned 22 synthetic payments including three with chargebacks. CB-1001 run `f1a146a3-7010-4107-ad12-0bd76ab84a6d` completed all five stages with a 0.9139 estimate and mandatory amount review. Weighted F1 was 0.8878 across 7,500 held-out synthetic examples. The demo does not establish real-world recovery rates.

**Voice.** The automated suite simulated microphone events including denial, dismissal, interruption, phrase gating, split wake phrase, closed transcript, resizing and drag. In a separate test on the live Vercel site, Chrome recognized two synthetic speech tracks through its speech recognition engine. A weekly command followed by a monthly one started speech synthesis with chat closed. The hidden message log contained zero characters until reopened. The stop control ended listening. NutriBox showed one payment this week and 22 this month, including 20 captured for ₹42,073 at the simulated August snapshot. This is a replay.

Earlier test recordings dropped the opening phrase or confused “month’s” with “much”. Use clear wording such as “Hey Tom give me a monthly summary”. Browser recognition can still fail. We did not test a physical microphone, speaker quality, a real Razorpay account or a billed OpenAI session. The optional gateway and WebRTC transports were tested with simulated provider responses. No transaction was changed.

[Merchant overview](screenshots/merchant.png) · [Tom chat](screenshots/tom-merchant.png) · [Mobile widget](screenshots/tom-floating-mobile.png) · [Setup and limits](MERCHANT_WORKSPACE.md)

## Earlier analyst release · 28 December 2026 UTC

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

### Live evidence

The [API](https://chargeback-sentinel-bakhtiar.onrender.com/health), [readiness proxy](https://chargeback-sentinel-bakhtiar.onrender.com/ready) and [evaluation](https://chargeback-sentinel-bakhtiar.onrender.com/api/model/evaluation) returned 200. The model reported xgb-v1-sigmoid, weighted F1 0.8878 and win Brier score 0.09095. CB-1001 returned 0.9139 on run a58a44bd-f216-4115-bcde-ef288f394e30. Render logs showed Python POST /score returning 200 and Express completion with the model version. CB-9999 returned 404. Invalid changes and attempts to bypass review returned 400, large JSON returned 413 and unapproved browser origins returned 403.

The browser journeys covered queue search, real analysis, evidence, approval and rejection, trace visibility, refresh reset, navigation and mobile width. The desktop test checked for browser errors. [Overview](screenshots/overview.png) · [Case](screenshots/analysis.png) · [Mobile](screenshots/mobile.png)

### Boundaries

No induced outage on the public service. No independent tests of real dispute performance, persistent approvals, penetration resistance, sustained load, or availability guarantees. The hosted artifact is built from source and never exposed as a browser download. The earlier four-file public frontend required no credentials. No bank submission exists. Live verification is a point-in-time observation. Free services can sleep or exhaust shared quotas.
