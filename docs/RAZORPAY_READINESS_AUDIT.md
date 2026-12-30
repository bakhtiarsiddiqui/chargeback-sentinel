# Readiness audit before implementation

Baseline b07356bf1b76c0780479ca9e6eb50ae3aa44b3d6. Fetched main was the only remote branch. The clone and full Git integrity check were clean. Work started on feat/razorpay-ai-builders-production.

## Blocking findings

- Node 22.22.2 ran all 9 tests successfully. One assertion accepts null through JavaScript numeric coercion. It cannot establish inference. The npm install audit reported one moderate, one high and one critical issue.
- Python 3.11 in a fresh environment ran 15 tests including 3 import errors. Requirements omit xgboost, so service, trainer and evaluator imports fail. No model is tracked. CI ran tests before training, allowing real evaluation tests to skip. The custom estimator inherits mixins in reverse order. Script serialization relies on patching the main module, absent in the evaluator.
- Training specifies scaler and sigmoid-calibrated XGBoost. README, evaluation metadata, API/architecture guides and Makefile describe logistic regression. No working live model could be established at baseline.
- The orchestration catch path produces null, despite fallback claims. Unbounded fetches, raw exception details, unchecked model responses, optimistic defaults in the adapter and a caller-controlled review bypass undermine reliability. The web app mixes heuristic likelihoods and model outputs. Actions change browser state without an audit event.
- Express has working static assets, nine fixtures, evidence rules, draft, case and metrics routes. Free-form POSTs lack schema checks. ML permits wildcard origins and discloses local paths. No deployment configuration or evidence of PCI assessment was present. The vanilla UI supports filters, analytics, inspection and session decisions. Retain this stack and separate workflow states.
- Missing tests include real HTTP integration, model outages, browser journeys, request validation and duplicate review actions.

## Dataset audit

Generator and tracked CSVs have 50,000 synthetic rows. Train, validation and test have 35,000 / 7,500 / 7,500 rows, with 34 / 8 / 6 tagged edge cases. Each has 55% lost, 15% not contested and 30% won. IDs are disjoint. Three test and four validation feature vectors occur in training. The generator enforces class targets globally and refund status perfectly encodes not contested. Treat predictions as a demonstration of rule-derived data, never as evidence of real merchant outcomes. Separate repeated inputs and report results on non-refunds too.
