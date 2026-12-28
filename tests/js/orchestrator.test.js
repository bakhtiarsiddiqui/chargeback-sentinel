import test from "node:test";
import assert from "node:assert/strict";
import disputes from "../../data/disputes.json" with { type: "json" };
import { assessTransactionRisk } from "../../src/engine/transactionRiskAgent.js";
import { toMlFeatures } from "../../src/engine/mlAdapter.js";
import { runCasePipeline } from "../../src/engine/orchestrator.js";

test("TransactionRiskAgent assesses pre-transaction risk flags correctly", () => {
  const highRiskTxn = {
    amount: 6000,
    threeDsAuthenticated: false,
    ipCountryMatch: false,
    deviceFingerprintMatch: false,
    isFirstTimeCustomer: true,
  };

  const assessment = assessTransactionRisk(highRiskTxn);
  assert.equal(assessment.agent, "TransactionRiskAgent");
  assert.ok(assessment.riskScore >= 0.6);
  assert.equal(assessment.decision, "block_or_challenge");
  assert.ok(assessment.flags.length >= 3);
});

test("mlAdapter transforms dispute record into valid snake_case ML feature payload", () => {
  const sampleDispute = disputes[0];
  const enhancedDispute = {
    ...sampleDispute,
    _evidenceCompletenessScore: 0.95,
  };
  const features = toMlFeatures(enhancedDispute);

  assert.equal(features.txn_amount, sampleDispute.amount);
  assert.equal(
    features.device_id_match,
    Boolean(sampleDispute.deviceFingerprintMatch),
  );
  assert.equal(
    features.three_ds_authenticated,
    Boolean(sampleDispute.threeDsAuthenticated),
  );
  assert.equal(features.completeness_score, undefined);
});

test("OrchestratorAgent executes 4-agent pipeline and review if ML service offline", async () => {
  const result = await runCasePipeline(disputes[0], {
    request: async () => {
      throw new Error("private details");
    },
  });

  assert.equal(result.caseId, disputes[0].id);
  assert.equal(result.auditTrail.length, 5);
  assert.equal(result.transactionRisk.agent, "TransactionRiskAgent");
  assert.equal(result.evidence.sufficient, true);
  assert.equal(result.mlScoring.agent, "DisputeWinProbabilityAgent");
  assert.equal(result.mlScoring.winProbability, null);
  assert.ok(!JSON.stringify(result).includes("private details"));
  assert.equal(result.status, "partial");
  assert.ok(result.draft.draftText.includes("We respectfully contest dispute"));
});

test("OrchestratorAgent sets requiresHumanApproval for high value disputes in assistive mode", async () => {
  const highValueDispute = { ...disputes[0], amount: 7500 };
  const result = await runCasePipeline(highValueDispute, { mode: "assistive" });

  assert.equal(result.requiresHumanApproval, true);
});

test("mode cannot bypass review, and malformed predictions fail closed", async () => {
  for (const winProbability of [null, "0.75", NaN, 1.1, -1, 0.9]) {
    const result = await runCasePipeline(disputes[1], {
      mode: "auto",
      request: async () => ({
        modelType: "Calibrated XGBoost",
        version: "xgb-v1-sigmoid",
        winProbability,
      }),
    });
    assert.equal(result.requiresHumanApproval, true);
    assert.equal(
      result.mlScoring.winProbability,
      winProbability === 0.9 ? 0.9 : null,
    );
    assert.ok(
      result.auditTrail.every(
        (e) =>
          e.caseId === result.caseId && e.runId === result.runId && e.timestamp,
      ),
    );
  }
});

test("review thresholds are inclusive for amount and exclusive for probability", async () => {
  for (const [amount, probability, expected] of [
    [4999, 0.6, false],
    [5000, 0.6, true],
    [4999, 0.59, true],
  ]) {
    const r = await runCasePipeline(
      { ...disputes[0], amount },
      {
        request: async () => ({
          winProbability: probability,
          modelType: "Calibrated XGBoost",
          version: "xgb-v1-sigmoid",
        }),
      },
    );
    assert.equal(r.requiresHumanApproval, expected);
  }
});
