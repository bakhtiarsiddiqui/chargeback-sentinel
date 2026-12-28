# Evaluation schema 1.0

GET /api/model/evaluation returns schemaVersion (major.minor string) and evaluation. Clients check the major version, ignore additive fields and inspect status before rendering. Unavailable replies carry a reason instead of fabricated zeros. The Python process computes the report at startup from the same validated bundle used for scoring.

- dataset provides file basename, totalSamples, edgeCaseSamples and classDistribution.
- model provides type, version, pipeline, featureNames, labelOrder and fitted classes.
- summary provides weighted precision, recall, f1, f1Average, accuracy, totalSamples, correctPredictions and incorrectPredictions.
- perClassMetrics is an array of label, support, precision, recall and f1. confusionMatrix has labels and matrix in actual-row, predicted-column order. Supports, cells and correct plus incorrect counts must sum to totalSamples.
- errorAnalysis contains falsePositives, nonRefund, edgeCaseSubset and sampleMisclassifications. Unknown merchant and reason values are null.
- probabilityAnalysis describes won probabilities and score bands. calibration includes available, targetClass, the binary Brier score and predicted versus observed values in nonempty uniform bins. roc and precisionRecall are unavailable.
- governance includes the dataset notice and warnings. /api/metrics is a separate historical heuristic simulation.
