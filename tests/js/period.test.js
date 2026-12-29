import { test } from "node:test";
import assert from "node:assert/strict";
import { answer } from "../../src/server/tom.js";
import { periodSummary } from "../../src/server/period.js";
import { demoLedger } from "../../src/server/ledger.js";
const asOf = Date.parse("2026-01-05T04:00:00Z") / 1000;
const monday = Date.parse("2026-01-04T18:30:00Z") / 1000;
const payment = (created, currency = "INR") => ({
  created,
  currency,
  amount: 10050,
  status: "captured",
  disputes: [],
});
const ledger = {
  name: "Shop",
  asOf,
  payments: [
    payment(monday - 1),
    payment(monday),
    payment(asOf, "USD"),
    payment(asOf + 1),
    payment(monday - 8 * 86400),
  ],
};
ledger.payments[0].disputes.push({
  ...payment(monday),
  phase: "chargeback",
  status: "open",
});
test("IST week includes Monday midnight and older orders disputed this week", () => {
  const r = periodSummary(
    ledger,
    "give me a summary of this week's transactions",
  ).text;
  assert.match(r, /2 payments created/);
  assert.match(r, /₹100.50 and (US)?\$100.50/);
  assert.match(r, /0 of these payments have chargebacks/);
  assert.match(r, /1 chargeback opened/);
});
test("monthly reports respect year rollover, as-of cutoff and empty periods", () => {
  assert.match(
    periodSummary(ledger, "month to date summary").text,
    /3 payments created/,
  );
  assert.match(
    periodSummary(ledger, "last month sales").text,
    /1 payment created/,
  );
  assert.match(
    periodSummary({ ...ledger, payments: [] }, "weekly report").text,
    /0 payments/,
  );
  assert.equal(periodSummary(ledger, "is my deadline this week"), null);
});
test("Tom's calendar summaries require no remote model or substituted data", async () => {
  const data = demoLedger("CB-1003");
  const p = data.payments[0];
  for (const question of [
    "Hey Tom give summary of this week transaction",
    "This month’s summary",
  ]) {
    const reply = await answer(
      data,
      p,
      p.disputes[0],
      question,
      "",
      async () => {
        throw Error();
      },
    );
    assert.match(reply.text, /NutriBox/);
    assert.match(reply.text, /IST/);
  }
});
test("a period follow-up retains scope and unclear speech asks for clarification", () => {
  assert.match(
    periodSummary(ledger, "this month", "overview").text,
    /3 payments created/,
  );
  assert.match(
    periodSummary(ledger, "this weeks report").text,
    /2 payments created/,
  );
  assert.match(
    periodSummary(ledger, "this much transaction summary").text,
    /missed the time period/,
  );
});
