import { createHash } from "node:crypto";
import disputes from "../../data/disputes.json" with { type: "json" };
import { verifyEvidence } from "../engine/engine.js";

export const merchants = disputes.map((d) => ({
  store: d.id,
  name: d.merchantName,
}));
const descriptions = {
  product_not_received: "The buyer says the order did not arrive.",
  fraudulent_transaction:
    "The cardholder reports that they did not authorize this payment.",
  digital_service: "The buyer disputes access to the digital service.",
  duplicate: "The buyer reports being charged twice for one order.",
  credit_not_processed:
    "The buyer reports that an expected credit did not arrive.",
};
const day = 86400;
const asOf = Date.parse("2026-08-24T04:00:00Z") / 1000;

// A replay before the historical outcome. Companion payments are synthetic.
export function demoLedger(store) {
  const d = disputes.find((x) => x.id === store);
  if (!d) return null;
  const evidence = verifyEvidence(d);
  const id = (n) => `pay_demo${store.slice(3)}${String(n).padStart(3, "0")}`;
  const purchases = Array.from({ length: 21 }, (_, i) => ({
    id: id(i + 1),
    order: `order_${store.slice(3)}${2400 - i}`,
    currency: "INR",
    amount:
      [2499, 799, 1799, 5499, 999, 3499, 4200, 1399, 695, 1299, 3899][i % 11] *
      100,
    method: ["upi", "card", "netbanking", "card"][i % 4],
    status: i === 6 ? "failed" : i === 10 ? "refunded" : "captured",
    refunded: i === 10 ? 389900 : 0,
    created: asOf - 3600 - i * 92300,
    disputes: [],
  }));
  const primary = {
    id: id(0),
    order: `order_${store.slice(3)}2378`,
    currency: d.currency,
    amount: d.amount * 100,
    method: d.paymentMethod,
    status: "captured",
    created: Date.parse(d.orderDate) / 1000,
    refunded: 0,
    refundInitiated: d.refundInitiated,
    disputes: [
      {
        id: d.id,
        phase: "chargeback",
        status: "open",
        amount: d.amount * 100,
        currency: d.currency,
        reason: d.disputeType,
        description: descriptions[d.disputeType],
        created: Date.parse(d.disputeDate) / 1000,
        due: asOf + day + 12600,
        files: d.evidenceDocs,
        items: evidence.requiredItems.map((label) => ({
          label,
          state: evidence.missingItems.includes(label) ? "Missing" : "Recorded",
        })),
        flags: evidence.riskFlags,
        fixture: d.id,
      },
    ],
  };
  purchases[7].disputes.push({
    id: `DP-${store.slice(3)}-2`,
    phase: "chargeback",
    amount: purchases[7].amount,
    currency: "INR",
    status: "under_review",
    created: asOf - day * 5,
    reason: "duplicate",
    description: descriptions.duplicate,
    files: ["order_receipt.pdf", "payment_log.csv"],
  });
  purchases[17].disputes.push({
    id: `DP-${store.slice(3)}-3`,
    phase: "chargeback",
    amount: purchases[17].amount,
    currency: "INR",
    status: "won",
    created: asOf - day * 13,
    reason: "product_not_received",
    description: descriptions.product_not_received,
    files: ["delivery_acknowledgement.pdf"],
  });
  purchases[10].disputes.push({
    id: `DP-${store.slice(3)}-4`,
    phase: "retrieval",
    amount: purchases[10].amount,
    currency: "INR",
    status: "open",
    created: asOf - day * 3,
    due: asOf + day * 4,
    reason: "credit_not_processed",
    description: descriptions.credit_not_processed,
  });
  return {
    source: "demo",
    asOf,
    store,
    name: d.merchantName,
    payments: [primary, ...purchases],
  };
}

export function readAccounts(config) {
  if (!config) return new Map();
  const accounts = new Map();
  try {
    const list = JSON.parse(config);
    if (!Array.isArray(list) || !list.length) throw Error();
    for (const a of list) {
      if (
        !/^[a-f0-9]{64}$/.test(a.tokenHash) ||
        accounts.has(a.tokenHash) ||
        typeof a.name !== "string" ||
        !a.name.trim() ||
        !/^rzp_(live|test)_[A-Za-z0-9]+$/.test(a.keyId) ||
        typeof a.keySecret !== "string" ||
        !a.keySecret
      )
        throw Error();
      accounts.set(a.tokenHash, {
        name: a.name,
        keyId: a.keyId,
        keySecret: a.keySecret,
      });
    }
  } catch {
    throw new Error("Invalid merchant configuration");
  }
  return accounts;
}

export function authenticate(accounts, header) {
  const match = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(header || "");
  return match
    ? accounts.get(createHash("sha256").update(match[1]).digest("hex"))
    : undefined;
}

function checkRecord(x) {
  if (
    typeof x?.id !== "string" ||
    !x.id ||
    !Number.isSafeInteger(x.amount) ||
    x.amount < 0 ||
    !/^[A-Z]{3}$/.test(x.currency) ||
    typeof x.status !== "string" ||
    !Number.isSafeInteger(x.created_at) ||
    x.created_at <= 0
  )
    throw Error("Invalid provider record");
}
function cleanPayment(x) {
  checkRecord(x);
  return {
    id: x.id,
    order: x.order_id || null,
    created: x.created_at,
    amount: x.amount,
    currency: x.currency,
    refunded: x.amount_refunded ?? 0,
    method: x.method || "Unknown",
    status: x.status,
    disputes: [],
  };
}
function cleanDispute(x) {
  checkRecord(x);
  if (!x.payment_id || typeof x.phase !== "string")
    throw Error("Missing dispute link");
  const reason = x.reason_code || x.reason?.code || "unspecified";
  const suggestions = x.reason?.suggested_evidence_documents;
  return {
    id: x.id,
    payment: x.payment_id,
    created: x.created_at,
    amount: x.amount,
    currency: x.currency,
    reason,
    description:
      x.reason_description ||
      x.reason?.description ||
      "No explanation supplied. Check the dispute notice.",
    phase: x.phase,
    status: x.status,
    due: Number(x.respond_by) || null,
    suggestions: Array.isArray(suggestions)
      ? suggestions.filter((v) => typeof v === "string")
      : [],
  };
}

// Fix the upper time bound for both lists. Do not return partial or ambiguous joins.
export async function razorpayLedger(account, request = fetch) {
  const asOf = Math.floor(Date.now() / 1000);
  const auth =
    "Basic " +
    Buffer.from(account.keyId + ":" + account.keySecret).toString("base64");
  const signal = AbortSignal.timeout(65000);
  async function get(path) {
    const r = await request("https://api.razorpay.com/v1/" + path, {
      headers: { Authorization: auth },
      method: "GET",
      signal,
      redirect: "error",
    });
    if (!r.ok) throw new Error("Razorpay request failed");
    return r.json();
  }
  async function all(resource, clean) {
    const rows = new Map();
    for (;;) {
      const page = await get(
        `${resource}?count=100&skip=${rows.size}&from=0&to=${asOf}`,
      );
      if (
        !Array.isArray(page.items) ||
        page.items.length > 100 ||
        (page.has_more === true && !page.items.length)
      )
        throw Error("Invalid page");
      for (const x of page.items) {
        if (rows.has(x.id)) throw Error("Unstable pagination");
        rows.set(x.id, clean(x));
      }
      if (
        page.has_more === false ||
        (page.has_more !== true && page.items.length < 100)
      )
        return rows;
    }
  }
  const payments = await all("payments", cleanPayment);
  const issues = await all("disputes", cleanDispute);
  for (const issue of issues.values()) {
    let payment = payments.get(issue.payment);
    if (!payment) {
      if (!/^pay_[a-zA-Z0-9]+$/.test(issue.payment))
        throw Error("Invalid payment ID");
      payment = cleanPayment(await get("payments/" + issue.payment));
      if (payment.id !== issue.payment) throw Error("Unmatched payment");
      payments.set(payment.id, payment);
    }
    payment.disputes.push(issue);
  }
  return {
    source: account.keyId.startsWith("rzp_test_") ? "test" : "live",
    asOf,
    name: account.name,
    payments: [...payments.values()],
  };
}
