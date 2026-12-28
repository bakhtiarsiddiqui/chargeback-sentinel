import { randomUUID } from "node:crypto";
import {
  verifyEvidence,
  scoreDispute,
  normalizeDispute,
  ResponseNarrativeAgent,
} from "./engine.js";
import { assessTransactionRisk } from "./transactionRiskAgent.js";
import { toMlFeatures, requestModel } from "./mlAdapter.js";

export async function runCasePipeline(
  rawDispute,
  { request = requestModel } = {},
) {
  const d = normalizeDispute(rawDispute);
  const runId = randomUUID();
  const auditTrail = [];
  let start = performance.now();
  function record(agent, status, summary, output) {
    auditTrail.push({
      caseId: d.id,
      runId,
      agent,
      status,
      summary,
      output,
      timestamp: new Date().toISOString(),
      durationMs: Math.round(performance.now() - start),
    });
    start = performance.now();
  }

  const transactionRisk = assessTransactionRisk(d);
  record(
    "TransactionRiskAgent",
    transactionRisk.riskScore >= 0.3 ? "warning" : "success",
    `Rule score ${transactionRisk.riskScore} · ${transactionRisk.decision.replaceAll("_", " ")}`,
    transactionRisk,
  );
  const evidence = verifyEvidence(d);
  record(
    "EvidenceVerificationAgent",
    evidence.missingItems.length ? "warning" : "success",
    `${evidence.requiredItems.length - evidence.missingItems.length} of ${evidence.requiredItems.length} requirements present`,
    evidence,
  );

  const agent = "DisputeWinProbabilityAgent";
  let mlScoring;
  try {
    const { winProbability, modelType, version } = await request(
      "/score",
      toMlFeatures(d),
    );
    if (
      !Number.isFinite(winProbability) ||
      winProbability < 0 ||
      winProbability > 1 ||
      modelType !== "Calibrated XGBoost" ||
      !/^xgb-v1-(sigmoid|isotonic)$/.test(version)
    ) {
      throw new Error("Invalid prediction");
    }
    mlScoring = {
      agent,
      source: "FastAPI",
      winProbability,
      modelType,
      version,
    };
    record(
      agent,
      "success",
      `${modelType} · ${(winProbability * 100).toFixed(1)}% win probability`,
      mlScoring,
    );
  } catch (err) {
    const error =
      err.name === "TimeoutError"
        ? "Model timed out"
        : "Model unavailable or invalid response";
    mlScoring = { agent, winProbability: null, modelType: null, error };
    record(agent, "unavailable", error, mlScoring);
  }

  const heuristicScoring = scoreDispute(d);
  const draft = await new ResponseNarrativeAgent().generateDraft(
    d,
    evidence,
    mlScoring,
  );
  record(
    "ResponseNarrativeAgent",
    "success",
    `Prepared draft · ${draft.source}`,
    draft,
  );
  const reasons = [];
  if (d.amount >= 5000) reasons.push("Amount at or above ₹5,000");
  if (transactionRisk.riskScore >= 0.3)
    reasons.push("Elevated transaction risk");
  if (evidence.missingItems.length) reasons.push("Missing required evidence");
  if (d.refundInitiated) reasons.push("Refund initiated");
  if (mlScoring.winProbability === null) reasons.push("ML unavailable");
  else if (mlScoring.winProbability < 0.6)
    reasons.push("Win probability below 60%");
  const requiresHumanApproval = reasons.length > 0;
  record(
    "HumanReview",
    requiresHumanApproval ? "warning" : "success",
    reasons.join(" · ") || "No mandatory review triggers",
    { requiresHumanApproval, reasons },
  );
  return {
    caseId: d.id,
    runId,
    mode: "assistive",
    requiresHumanApproval,
    reviewReasons: reasons,
    status: mlScoring.error ? "partial" : "complete",
    transactionRisk,
    evidence,
    mlScoring,
    heuristicScoring,
    draft,
    auditTrail,
  };
}
