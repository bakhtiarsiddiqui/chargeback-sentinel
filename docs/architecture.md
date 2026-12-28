# Chargeback Sentinel architecture

The static console requests an immutable case from Express. Each analysis is a read-only POST. All server-side facts come from data/disputes.json. Express calls a private FastAPI process on loopback. No browser has direct access to the artifact or the Python scoring port.

| Stage | Inputs and implementation | Output and limits |
| --- | --- | --- |
| TransactionRiskAgent | Amount, history, 3DS, device and geography. Deterministic thresholds. | Rule score, suggested action and flags. No authorization occurs. |
| EvidenceVerificationAgent | Reason-specific checklist against case flags. | Presence, missing items and completeness. Cannot authenticate actual files. Any gap triggers review even when the historic sufficiency threshold passes. |
| DisputeWinProbabilityAgent | ML adapter maps known facts to FastAPI. Python computes country match and authentication completeness. | Calibrated probability for the fitted won class. Timeout, failed validation, incompatible model or offline service yield null, partial status and mandatory review. |
| ResponseNarrativeAgent | Evidence template and observed facts. Local development can opt into Ollama via OLLAMA_URL and OLLAMA_MODEL. | Draft, citations and checklist. Local generation falls back to the labeled template on failure. No external AI in the public demo. |
| HumanReview | Amount ≥ ₹5,000, rule risk ≥ 0.30, missing required evidence, refund, unavailable ML or probability below 0.60. | Any trigger sets requiresHumanApproval. Callers cannot override this policy. No case is automatically submitted. |

OrchestratorAgent attaches case ID, run ID, component, timestamp, duration, result summary and status to each stage. Invalid input fails before analysis. Unexpected server errors return a generic failure. The browser holds the latest run per case and appends at most one review event per run. Re-analysis replaces that run. No durable records, bank integration, LLM autonomy or regulatory validation are implied.

Concurrent identical analyses share an in-flight promise. Automatic retries are disabled. The upstream deadline is six seconds, optional local drafting three seconds and browser analysis sixteen seconds. The queue allows 90 seconds for cold starts. A manual refresh rechecks health. The public interface supports a static frontend or the identical assets served from Express.
