# Chargeback Sentinel · Razorpay AI Builders

[Live application](https://chargeback-sentinel-bakhtiar.vercel.app) · [Source](https://github.com/bakhtiarsiddiqui/chargeback-sentinel/tree/feat/razorpay-ai-builders-production) · [Pull request](https://github.com/bakhtiarsiddiqui/chargeback-sentinel/pull/1)

Chargeback Sentinel helps a dispute analyst answer three questions. Which evidence is missing? How does a calibrated model score the case? Which facts require a person to intervene?

The best example is CB-1001. The evidence checklist is complete and the model estimates a 91.39% chance of a win, yet the amount still requires review. The analyst can inspect the supporting facts, review a draft and see their decision in a timestamped trace.

I built the workflow around Express, FastAPI and a five-fold calibrated XGBoost classifier. The API keeps deterministic risk rules separate from predictions, fails safely if scoring is unavailable and restricts the public demo to synthetic cases. The evaluation makes a dataset shortcut visible by reporting weighted F1 both with and without refunded cases.

[The merchant workspace](https://chargeback-sentinel-bakhtiar.vercel.app/merchant.html) connects individual payments to dispute reasons and evidence. Tom answers questions using an English intent model and selected case facts. Merchants can request a weekly or monthly summary by voice, then open chat to inspect the same figures.

All results describe synthetic data. The system has no live payment connection. [Verification details](RAZORPAY_VERIFICATION_REPORT.md) · [Demo guide](RAZORPAY_DEMO_GUIDE.md)
