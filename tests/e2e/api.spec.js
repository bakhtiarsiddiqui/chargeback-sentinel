import { test, expect } from "@playwright/test";
import { toMlFeatures } from "../../src/engine/mlAdapter.js";

test("HTTP pipeline agrees with the fitted Python model", async ({
  request,
}) => {
  for (const path of [
    "/health",
    "/ready",
    "/api/ml-health",
    "/api/disputes",
    "/api/metrics",
    "/api/model/evaluation",
  ]) {
    const r = await request.get(path);
    expect(r.ok(), path).toBe(true);
    const body = await r.json();
    if (path === "/ready") expect(body.modelLoaded).toBe(true);
    if (path.endsWith("evaluation"))
      expect(body.evaluation.summary.totalSamples).toBe(7500);
    if (path.endsWith("metrics")) expect(body.metrics.totalDisputes).toBe(3);
    if (path.endsWith("disputes")) expect(body.queue.length).toBe(3);
  }
  const { disputes } = await (
    await request.get("/api/disputes?all=true")
  ).json();
  expect(disputes).toHaveLength(9);
  for (const { id } of disputes) {
    const { dispute, scoring, verification, draft } = await (
      await request.get("/api/disputes/" + id)
    ).json();
    const pipeline = await (
      await request.post("/api/case/" + id + "/process", {
        data: { mode: "assistive" },
      })
    ).json();
    expect(pipeline.auditTrail).toHaveLength(5);
    expect(pipeline.heuristicScoring).toEqual(scoring);
    expect(pipeline.evidence).toEqual(verification);
    expect(pipeline.mlScoring.source).toBe("FastAPI");
    expect(typeof pipeline.mlScoring.winProbability).toBe("number");
    if (!process.env.DEMO_URL) {
      const direct = await request.post("http://127.0.0.1:8317/score", {
        data: toMlFeatures(dispute),
      });
      expect((await direct.json()).winProbability).toBe(
        pipeline.mlScoring.winProbability,
      );
    }
    if (id === "CB-1001") {
      for (const [path, result] of [
        ["score-dispute", scoring],
        ["verify-evidence", verification],
        ["draft-response", draft],
      ]) {
        expect(
          await (await request.post("/" + path, { data: dispute })).json(),
        ).toEqual(result);
      }
      const r = await request.post("/api/case/process", { data: dispute });
      expect((await r.json()).mlScoring).toEqual(pipeline.mlScoring);
    }
  }
});

test("invalid and non-demo input is rejected", async ({ request }) => {
  for (const data of [
    {},
    { id: "CB-1001", amount: 0 },
    { id: "CB-1002", mode: "autonomous" },
    { id: "CB-1001", extra: "private" },
  ]) {
    const r = await request.post("/api/case/process", { data });
    expect(r.status()).toBe(400);
    expect(await r.text()).not.toMatch(/private|stack|\.js:/);
  }
  expect(
    (
      await request.post("/api/case/process", { data: { id: "CB-9999" } })
    ).status(),
  ).toBe(404);
  expect(
    (
      await request.post("/api/case/process", {
        data: { value: "a".repeat(9000) },
      })
    ).status(),
  ).toBe(413);
  expect(
    (
      await request.get("/api/disputes", {
        headers: { Origin: "https://untrusted.invalid" },
      })
    ).status(),
  ).toBe(403);
});
