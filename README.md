# Chargeback Sentinel

An AI-assisted decision-support platform for evaluating payment disputes.

[Open Live Demo](https://chargeback-sentinel-bakhtiar.vercel.app) · [View Architecture](docs/architecture.md) · [View Source Code](https://github.com/bakhtiarsiddiqui/chargeback-sentinel/tree/feat/razorpay-ai-builders-production) · [Model Evaluation](https://chargeback-sentinel-bakhtiar.vercel.app/#evaluation) · [Limitations](#limitations)

Choose **Strong evidence** and click **Run AI Analysis**. Even with a favorable model score, the ₹6,499 case triggers mandatory human review. Check the evidence, inspect the draft, record a demo decision and open the audit trail. The free backend may take a minute to wake up.

![Desktop dispute overview](docs/screenshots/overview.png)

## Tom for Mac

[Build the standalone desktop assistant](desktop/README.md) on an Apple Silicon Mac. Drag Tom between apps, close the browser and enable **Hey Tom** to hear weekly summaries or review the selected chargeback. The desktop agent uses local speech recognition and macOS voices. It starts muted and keeps the transcript inside chat. The default build uses the same nine synthetic stores as the web demo.

## Merchant workspace

[Open merchant payments](https://chargeback-sentinel-bakhtiar.vercel.app/merchant.html) or [ask Tom about a missing delivery record](https://chargeback-sentinel-bakhtiar.vercel.app/merchant.html?store=CB-1003#tom). Review a payment, see the reported chargeback reason, check the response window and prepare a draft for human review. Each of nine stores has a separate synthetic ledger.

Drag **Tom** to move the chat button. Select its microphone. To listen while switching tabs or minimizing Chrome, check **Keep listening in the background**. Choose **Enable Hey Tom** and grant permission. Keep the tab open and device awake. Say “Hey Tom, give me a weekly summary” or “Hey Tom, give me a monthly summary”. A closed chat stays closed during spoken replies. Open Tom to see the text. Say “Hey Tom, stop listening” between replies or select the stop button. Supported browsers may send audio to a speech service. Use a private place and keep sensitive details out of chat.

The public app uses a local intent model, deterministic ledger totals and browser speech. The [integration guide](docs/MERCHANT_WORKSPACE.md) covers date boundaries, the optional authenticated read-only Razorpay connector and the disabled paid voice path. No real merchant is connected to the demo.

![Merchant workspace](docs/screenshots/merchant.png)

## How it works

Express loads one of nine synthetic records. Deterministic checks highlight transaction risk and missing documents. A private FastAPI service scores the case with a fitted, sigmoid-calibrated XGBoost ensemble. The server generates a draft and records five stages with timestamps, outcomes and review reasons. Missing inference leaves the ML field empty and marks the run partial.

The demo uses templates for narratives. The heuristic score remains separate from ML inference. Decisions exist only in the current page and never go to a payment network.

## Local setup

Use Node 22 and Python 3.11. On macOS, XGBoost requires OpenMP (brew install libomp). Run from the repository root.

```sh
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
npm ci
npm run ml:train
npm run ml:evaluate
npm run start:ml
```

Keep that terminal open. Run **npm start** in another terminal and visit http://127.0.0.1:3000. Python listens on loopback port 8000. For an isolated Linux build use **docker build -t sentinel .** then **docker run --rm -p 127.0.0.1:3000:10000 sentinel**.

The three synthetic splits are checked in. **npm run data:generate** regenerates them deterministically. From the activated environment, train before running the tests.

```sh
npm test
npm run test:python
npx playwright install chromium
npm run test:e2e
```

## Limitations

The 50,000 rows encode synthetic rules. Refund status reveals one class. On 7,500 held-out rows, weighted F1 is 0.8878 and the win Brier score is 0.09095. No real Razorpay data was used. The UI checks evidence flags and filenames only. Use synthetic fixture IDs exclusively. The demo supplies no durable case storage, authentication, real card processing or regulated workflow.

## Reviewer resources

- [Two-minute demo](docs/RAZORPAY_DEMO_GUIDE.md) and [submission copy](docs/RAZORPAY_APPLICATION.md)
- [Readiness audit](docs/RAZORPAY_READINESS_AUDIT.md) and [verification report](docs/RAZORPAY_VERIFICATION_REPORT.md)
- [Deployment](docs/RAZORPAY_DEPLOYMENT.md), [HTTP contracts](docs/api_reference.md) and [security boundaries](SECURITY.md)
- [Training and evaluation](docs/ml_pipeline.md) and [evaluation schema](docs/evaluation-schema.md)
- [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
