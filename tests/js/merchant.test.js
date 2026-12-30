import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import express from "express";
import { demoLedger, razorpayLedger } from "../../src/server/ledger.js";
import { merchantRouter } from "../../src/server/merchant.js";
import { resolution, answer } from "../../src/server/tom.js";

function record(i) {
  return {
    id: "pay_" + i,
    status: "captured",
    currency: "INR",
    amount: 25500,
    created_at: 1710000000,
    card: { number: "private" },
    email: "private",
    notes: { test: "private" },
  };
}
function issue(i) {
  return {
    ...record(i),
    id: "disp_" + i,
    payment_id: "pay_0",
    reason_code: "duplicate",
    status: "open",
    phase: "chargeback",
    respond_by: 1710000001,
  };
}
const page = (items, has_more) => Response.json({ items, has_more });
test("pagination joins multiple disputes and never returns unapproved customer fields", async () => {
  const ledger = await razorpayLedger(
    { keyId: "rzp_test_1", keySecret: "abc" },
    async (url, init) => {
      const u = new URL(url);
      assert.equal(init.method, "GET");
      assert.equal(u.origin, "https://api.razorpay.com");
      if (u.pathname.endsWith("/payments"))
        return u.searchParams.get("skip") === "100"
          ? page([record(100)])
          : page(Array.from({ length: 100 }, (_, i) => record(i)));
      return u.searchParams.get("skip") === "0"
        ? page([issue(0)], true)
        : page([issue(1)], false);
    },
  );
  assert.equal(ledger.payments.length, 101);
  assert.equal(ledger.payments[0].disputes.length, 2);
  assert.equal(ledger.payments[0].amount, 25500);
  assert.doesNotMatch(JSON.stringify(ledger), /private|secret|email|card/);
});
test("partial or unstable provider snapshots cannot imply no chargebacks", async () => {
  await assert.rejects(
    razorpayLedger({ keyId: "test" }, async (url) =>
      url.includes("disputes")
        ? new Response(null, { status: 403 })
        : page([record(0)]),
    ),
  );
  await assert.rejects(razorpayLedger({}, async () => page([record(0)], true)));
});
test("expired, unknown and closed disputes do not get contest instructions", () => {
  for (const d of [
    { ...issue(1), due: 2 },
    issue(1),
    { ...issue(2), due: 99, status: "won" },
  ]) {
    const plan = resolution({ ...d, reason: d.reason_code }, 3);
    assert.equal(plan.eligible, false);
    assert.doesNotMatch(plan.next.join(" "), /Contest & upload/);
  }
});
test("scoped answers enforce selection, non-mutation and conversation continuity", async () => {
  const l = demoLedger("CB-1003"),
    p = l.payments[0],
    d = p.disputes[0];
  assert.match(
    (await answer(l, p, d, "yes", "reason")).text,
    /Proof of delivery/,
  );
  assert.match(
    (await answer(l, p, d, "submit it")).text,
    /Nothing was changed/,
  );
  assert.match(
    (await answer(l, p, d, "Why CB-1002?")).text,
    /Select that payment/,
  );
  const model = async () => ({ model: "test", intents: ["reason"] });
  assert.match(
    (await answer(l, l.payments[1], null, "why", "", model)).text,
    /No dispute/,
  );
});
test("merchant auth, snapshot isolation, read-only Razorpay and optional SDP negotiation", async (t) => {
  const keys = ["a".repeat(45), "b".repeat(45)];
  const accounts = keys.map((key, i) => ({
    name: "Store " + i,
    keyId: "rzp_test_" + i,
    keySecret: "private",
    tokenHash: createHash("sha256").update(key).digest("hex"),
  }));
  const app = express();
  app.use(express.json());
  app.use(
    merchantRouter(
      {
        RAZORPAY_MERCHANTS: JSON.stringify(accounts),
        TOM_REALTIME_ENABLED: "true",
        OPENAI_API_KEY: "test-only",
      },
      async (url, init) => {
        if (url.includes("api.openai.com")) {
          assert.equal(init.method, "POST");
          assert.equal(init.body.get("sdp"), "v=0\nm=audio");
          assert.doesNotMatch(
            init.body.get("session"),
            /pay_0|test-only|private/,
          );
          return new Response("v=0\nanswer");
        }
        assert.equal(init.method, "GET");
        const index = Buffer.from(init.headers.Authorization.slice(6), "base64")
          .toString()
          .includes("test_0:")
          ? 0
          : 1;
        return url.includes("payments") ? page([record(index)]) : page([]);
      },
    ),
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => server.close());
  const get = (path, i, data) =>
    fetch("http://127.0.0.1:" + server.address().port + path, {
      headers: {
        Authorization: "Bearer " + keys[i],
        "Content-Type": "application/json",
      },
      method: data ? "POST" : "GET",
      body: JSON.stringify(data),
    });
  assert.equal((await get("/ledger", 4)).status, 401);
  assert.equal((await get("/ledger?store=CB-1001", 0)).status, 400);
  const a = await (await get("/ledger", 0)).json(),
    b = await (await get("/ledger", 1)).json();
  assert.equal(b.payments[0].id, "pay_1");
  const req = {
    snapshot: a.snapshot,
    payment: "pay_0",
    message: "submit this",
  };
  assert.equal((await get("/tom", 1, req)).status, 409);
  assert.equal(
    (await get("/tom", 1, { ...req, snapshot: b.snapshot })).status,
    404,
  );
  assert.equal((await get("/tom", 0, req)).status, 200);
  assert.equal(
    (
      await get("/voice", 0, {
        snapshot: a.snapshot,
        payment: "pay_0",
        sdp: "v=0\nm=audio",
      })
    ).status,
    200,
  );
});
