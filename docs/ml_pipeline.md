# Model and evaluation

Use Python 3.11 and the pinned dependencies. The generator uses seed 20260829 and stratifies by label and edge flag. It exchanges repeated transformed inputs with unique training rows of the same stratum. The release tests reject any pair of splits sharing IDs or transformed inputs. No historical UI outcome enters inference.

Only 35,000 training records are fit. The 7,500 validation records are reserved. The test split has 7,500 records. Each of five calibration folds fits its own StandardScaler, string label encoder and CPU XGBoost classifier with 120 trees, depth 4 and learning rate 0.05. CalibratedClassifierCV uses sigmoid calibration by default. The pipeline averages calibrated fold predictions. The importable estimator and schema are serialized in model.pkl at build time. Never load an externally supplied pickle. Rebuild the model when changing dependencies.

The 13 inputs are transaction amount, device transaction count, customer transaction count, previous dispute count, device match, CVV match flag, AVS match, first-time customer, delivery and billing address match, 3DS, refund, geographic match and five-check authentication completeness. The authentication feature differs from the document checklist. The model exposes three classes in fitted order. Win probability uses the index of won.

## Held-out results

| Actual / predicted | Lost | Not contested | Won | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|---:|
| Lost | 3677 | 0 | 448 | .9028 | .8914 | .8970 |
| Not contested | 0 | 1125 | 0 | 1 | 1 | 1 |
| Won | 396 | 0 | 1854 | .8054 | .8240 | .8146 |

Weighted precision 0.8881, recall 0.8875 and F1 0.8878. The one-vs-rest win Brier score is 0.09095. Some probability bins differ substantially from observed win rates. Six tagged test rows were correct, too few for meaningful edge-case conclusions. Counting only predicted wins that were lost gives 448 false positives, or ₹67,200 under an illustrative ₹150 per contest assumption.

Refund is a perfect synthetic shortcut for not contested. The generator also adjusts labels to meet quotas using authentication signals. On the 6,375 non-refund rows weighted F1 falls to 0.8679. Metrics reflect generator rules, without independent real-world validation. The nine demo records are illustrative, including values outside the typical generated range.
