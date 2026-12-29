# Chargeback Sentinel architecture

The static console requests an immutable case from Express. Each analysis is a read-only POST. Analyst case facts come from data/disputes.json. Express calls a private FastAPI process on loopback. No browser has direct access to the artifact or the Python scoring port.

| Stage | Inputs and implementation | Output and limits |
| --- | --- | --- |
| TransactionRiskAgent | Amount, history, 3DS, device and geography. Deterministic thresholds. | Rule score, suggested action and flags. No authorization occurs. |
| EvidenceVerificationAgent | Reason-specific checklist against case flags. | Presence, missing items and completeness. Cannot authenticate actual files. Any gap triggers review even when the historic sufficiency threshold passes. |
| DisputeWinProbabilityAgent | ML adapter maps known facts to FastAPI. Python computes country match and authentication completeness. | Calibrated probability for the fitted won class. Timeout, failed validation, incompatible model or offline service yield null, partial status and mandatory review. |
| ResponseNarrativeAgent | Evidence template and observed facts. Local development can opt into Ollama via OLLAMA_URL and OLLAMA_MODEL. | Draft, citations and checklist. Local generation falls back to the labeled template on failure. Public analyst drafts use templates. |
| HumanReview | Amount ≥ ₹5,000, rule risk ≥ 0.30, missing required evidence, refund, unavailable ML or probability below 0.60. | Any trigger sets requiresHumanApproval. Callers cannot override this policy. No case is automatically submitted. |

OrchestratorAgent attaches case ID, run ID, component, timestamp, duration, result summary and status to each stage. Invalid input fails before analysis. Unexpected server errors return a generic failure. The browser holds the latest run per case and appends at most one review event per run. Re-analysis replaces that run. No durable records, bank integration, LLM autonomy or regulatory validation are implied.

Concurrent identical analyses share an in-flight promise. Automatic retries are disabled. The upstream deadline is six seconds, optional local drafting three seconds and browser analysis sixteen seconds. The queue allows 90 seconds for cold starts. A manual refresh rechecks health. The public interface supports a static frontend or the identical assets served from Express.

## Merchant flow

The merchant workspace loads a store-specific ledger from Express. Synthetic fixtures drive the demo. A private installation can switch merchant routes to a paginated, read-only Razorpay connection. Each chat request resolves the account, payment and dispute on the server. The account summary and calendar windows are computed from this snapshot. A separate FastAPI classifier handles English dispute questions. Only original demo cases can trigger XGBoost analysis. The server assembles the reply from approved case fields and the selected intent.

The browser handles wake phrase matching and speech playback. Browser vendors may process audio. Chat content stays out of the closed widget. The optional paid voice connector is disabled on the public site. [Details and data boundaries](MERCHANT_WORKSPACE.md)

## Frontend theme

The visual reference was the [Razorpay India homepage](https://razorpay.com/) at 1440 and 390 pixels in Chrome. Desktop titles follow the measured 48/55 px TASA Orbiter Display heading, weight 500 with −1 px letter spacing. Compact card headings use 20/26 px semibold. Navigation uses 14/20 px medium Inter Tight, buttons use 14/20 or 16/24 px semibold Inter. The phone layout adapts sizes for wrapping and dense financial tables. The site uses different treatments across sections and device sizes.

The shared theme uses #305EFF primary actions, #2950DA links, #192839 titles, #40566D body text, #526880 secondary text, #DFE3E9 dividers, #F8FAFC backgrounds, #D0E0FF highlights, #006C3F success, #D52B1E errors and #C6F076 on the listening control. Local TASA Orbiter, Inter and Inter Tight variable fonts come from Fontsource with their [OFL licenses](../src/public/fonts). Sentinel retains its own logo, dashboard and product identity.
