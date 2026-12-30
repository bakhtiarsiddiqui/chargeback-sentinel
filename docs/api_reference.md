# HTTP reference

Public JSON responses are read-only. Use Content-Type application/json. Analyst POST bodies accept an ID such as {"id":"CB-1001"} or the unchanged fixture fields. With an ID in the path the body can be empty. Only mode "assistive" is accepted. Extra, conflicting and malformed fields are rejected.

| Method and route | Response on success |
| --- | --- |
| GET /health | API status, service, version and date |
| GET /ready | Proxied FastAPI readiness with modelLoaded, modelType, version and service. 503 when unavailable |
| GET /api/ml-health | Same health metadata or 200 with offline status and modelLoaded false |
| GET /api/disputes | queue of three fixture records with scoring. Query all=true additionally returns disputes containing all nine |
| GET /api/disputes/:id | dispute, verification, scoring, draft and rule auditTrail strings |
| GET /api/metrics | simulated metrics and baseline for final three fixture outcomes |
| POST /score-dispute | source heuristic, disputeId, legacy winProbability rule score, expectedRecovery, contestCost, decision, reasonCodes and evidence |
| POST /verify-evidence | completenessScore, sufficient, missingItems, requiredItems, riskFlags |
| POST /draft-response | draftText, citations, submissionChecklist |
| POST /api/case/process or /api/case/:id/process | caseId, runId, mode, status, requiresHumanApproval, reviewReasons, transactionRisk, evidence, mlScoring, heuristicScoring, draft and auditTrail. Partial status means mlScoring.winProbability is null and error is populated. A successful score includes modelType, version and source |
| GET /api/model/evaluation | [Versioned evaluation](evaluation-schema.md) |

The normal response is 200. Error responses use an error string for 400 invalid, 403 origin, 404 unknown case or route, 413 over 8 KiB, 415 media type, 429 budget and 500 processing failure. The readiness failure uses the health shape. There are no approval mutations.

## Private Python API

GET /health reports liveness and modelLoaded. GET /ready returns 503 until the model passes validation. GET /api/model/evaluation returns the same schema as above. POST /score returns agent, modelType, version, synthetic dataNotice and winProbability. Invalid fields return 422 with error. Missing or failed inference returns 503 with detail.

Required JSON numbers are txn_amount in (0, 10000000] and whole counts previous_txns_from_device, customer_txn_history_count, customer_disputed_before_count in [0, 100000]. Required booleans are device_id_match, cvv_match, avs_match, is_first_time_customer, delivery_address_match_billing, three_ds_authenticated and refund_issued. Provide ip_country_matches_billing_country or the two uppercase two-letter strings cardholder_ip_country and billing_country. Reject disagreement. Optional completeness_score in [0,1] is recomputed. Other fields are forbidden.

## Merchant workspace

| Route | Behavior |
| --- | --- |
| GET /api/merchant/config | Public capabilities and available synthetic stores |
| GET /api/merchant/ledger | Selected demo store via store query, or the authenticated merchant snapshot |
| POST /api/merchant/tom | Payment-scoped question, follow-up or calendar summary. Returns answer text, source and optional topic |
| POST /api/merchant/voice | Disabled by default. Private WebRTC offer negotiation requires sign-in, enabled billing integration and a matching snapshot |

See [merchant configuration and payloads](MERCHANT_WORKSPACE.md). Example demo POST body for Tom follows.

```json
{"store":"CB-1003","payment":"pay_demo1003000","dispute":"CB-1003","message":"Give me this month's transaction summary"}
```
