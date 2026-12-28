import {merchantRouter} from "./merchant.js";
import express from "express";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import disputes from "../../data/disputes.json" with { type: "json" };
import {
  draftResponse,
  evaluateDisputes,
  normalizeDispute,
  scoreDispute,
  verifyEvidence,
} from "../engine/engine.js";
import { runCasePipeline } from "../engine/orchestrator.js";
import { requestModel } from "../engine/mlAdapter.js";

const cases = disputes.map(normalizeDispute);
const queue = cases.map((d) => ({ ...d, scoring: scoreDispute(d) }));
const heldOut = cases.slice(-3);
const allowed = new Set(
  (process.env.ALLOWED_ORIGINS || "").split(",").filter(Boolean),
);
const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set(
    "Content-Security-Policy",
    "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'",
  );
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Referrer-Policy", "no-referrer");
  const origin = req.get("Origin");
  if (
    origin &&
    origin !== "https://" + req.get("host") &&
    origin !== "http://" + req.get("host")
  ) {
    if (!allowed.has(origin))
      return res.status(403).json({ error: "Origin denied" });
    res.vary("Origin").set("Access-Control-Allow-Origin", origin);
    res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});
app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));
app.use((req, res, next) => {
  const started = Date.now();
  res.set("Cache-Control", "no-store");
  res.on("finish", () =>
    console.log(
      JSON.stringify({
        method: req.method,
        route: req.route?.path,
        status: res.statusCode,
        elapsedMs: Date.now() - started,
      }),
    ),
  );
  next();
});
app.get("/health", (_req, res) =>
  res.json({
    status: "ok",
    service: "chargeback-sentinel-api",
    version: "1.0.0",
    date: new Date().toISOString(),
  }),
);
app.get(["/api/ml-health", "/ready"], async (req, res) => {
  try {
    const health = await requestModel("/ready");
    if (health.modelLoaded === true) return res.json(health);
  } catch {
    /* respond with redacted state */
  }
  res
    .status(req.path === "/ready" ? 503 : 200)
    .json({ status: "offline", modelLoaded: false });
});
app.get("/api/disputes", (req, res) => {
  if (
    Object.keys(req.query).some((k) => k !== "all") ||
    ![undefined, "true", "false"].includes(req.query.all)
  )
    return res.status(400).json({ error: "Expected all=true or all=false" });
  res.json({
    queue: queue.slice(0, 3),
    disputes: req.query.all === "true" ? queue : undefined,
  });
});
app.get("/api/metrics", (_req, res) =>
  res.json({
    metrics: evaluateDisputes(heldOut),
    source: "simulation",
    baseline: {
      strategy: "contest_all",
      falsePositiveCost: heldOut
        .filter((d) => d.outcome !== "won")
        .reduce((sum, d) => sum + 150 + d.analystReviewMinutes * 8, 0),
    },
  }),
);
app.get("/api/disputes/:id", (req, res) => {
  const dispute = cases.find((d) => d.id === req.params.id);
  if (!dispute) return res.status(404).json({ error: "Dispute not found" });
  const scoring = scoreDispute(dispute);
  const verification = scoring.evidence;
  res.json({
    dispute,
    verification,
    scoring,
    draft: draftResponse(dispute, verification),
    auditTrail: [
      `Loaded ${dispute.id}`,
      `${verification.missingItems.length} missing items`,
      `Heuristic score ${scoring.winProbability}`,
      scoring.decision,
    ],
  });
});
app.get("/api/model/evaluation", async (_req, res) => {
  try {
    const data = await requestModel("/api/model/evaluation");
    if (
      data.schemaVersion?.startsWith("1.") &&
      data.evaluation?.status === "success"
    )
      return res.json(data);
  } catch {
    /* evaluation availability is independent of liveness */
  }
  res.json({
    schemaVersion: "1.0",
    evaluation: { status: "unavailable", reason: "Evaluation unavailable" },
  });
});

// One process-wide budget also protects the service behind a reverse proxy.
// No trust in user-supplied forwarding headers. Identical concurrent runs share work.
let remaining = 90;
setInterval(() => {
  remaining = 90;
}, 60000).unref();
const running = new Map();
function fixture(req, res, next) {
  if (--remaining < 0)
    return res
      .status(429)
      .set("Retry-After", "60")
      .json({ error: "Request limit reached. Try again in one minute." });
  const body = req.body ?? {};
  if (!req.is("application/json") && req.body !== undefined)
    return res.status(415).json({ error: "JSON required" });
  const id = req.params.id ?? body.id;
  if (Array.isArray(body) || typeof id !== "string" || !/^CB-\d{4}$/.test(id))
    return res.status(400).json({ error: "Provide a synthetic case ID" });
  const d = cases.find((x) => x.id === id);
  if (!d) return res.status(404).json({ error: "Dispute not found" });
  // Accept legacy full fixture objects, never arbitrary payment metadata.
  if (
    Object.entries(body).some(([k, v]) =>
      k === "mode"
        ? v !== "assistive"
        : !Object.hasOwn(d, k) || !isDeepStrictEqual(d[k], v),
    )
  )
    return res
      .status(400)
      .json({ error: "Use an unchanged synthetic case in assistive mode" });
  res.locals.dispute = d;
  next();
}
app.use((req, res, next) => {
  if (
    req.method === "POST" &&
    (req.headers["transfer-encoding"] ||
      Number(req.get("content-length")) > 0) &&
    !req.is("application/json")
  )
    return res.status(415).json({ error: "JSON required" });
  next();
});
app.use("/api/merchant/voice", express.json({limit:"32kb", inflate:false}));
app.use(express.json({ limit: "8kb", inflate: false }));
app.use("/api/merchant",merchantRouter());
for (const [path, handler] of Object.entries({
  "/score-dispute": scoreDispute,
  "/verify-evidence": verifyEvidence,
  "/draft-response": draftResponse,
}))
  app.post(path, fixture, (_, res) => res.json(handler(res.locals.dispute)));

app.post(
  ["/api/case/process", "/api/case/:id/process"],
  fixture,
  async (_, res) => {
    const d = res.locals.dispute;
    if (!running.has(d.id))
      running.set(
        d.id,
        runCasePipeline(d).finally(() => running.delete(d.id)),
      );
    const result = await running.get(d.id);
    console.log(
      JSON.stringify({
        runId: result.runId,
        caseId: d.id,
        status: result.status,
        version: result.mlScoring.version,
      }),
    );
    res.json(result);
  },
);
app.use((_req, res) => res.status(404).json({ error: "Unknown route" }));
app.use((err, _req, res, _next) => {
  const code = [400, 413, 415].includes(err.status) ? err.status : 500;
  res
    .status(code)
    .json({
      error:
        code === 500 ? "Unable to complete request" : "Invalid request body",
    });
});

const server = app.listen(
  Number(process.env.PORT || 3000),
  process.env.HOST || "127.0.0.1",
);
server.requestTimeout = 15000;
server.headersTimeout = 10000;
