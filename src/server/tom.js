import { periodSummary } from "./period.js";
import { requestModel } from "../engine/mlAdapter.js";
import { runCasePipeline } from "../engine/orchestrator.js";
import cases from "../../data/disputes.json" with { type: "json" };

const clean = (s) => s.replaceAll("_", " ");
function currency(amount, code) {
  const fmt = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: code,
  });
  return fmt.format(amount / 10 ** fmt.resolvedOptions().maximumFractionDigits);
}
export const value = (x) => currency(x.amount, x.currency);
const date = (t) =>
  new Date(t * 1000).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }) + " IST";

const checklists = {
  delivery: [
    "Order invoice",
    "Carrier tracking history",
    "Proof of delivery",
    "Customer communication trail",
  ],
  fraud: [
    "Order invoice",
    "Authentication or 3DS result",
    "Device and session records",
    "Fulfillment evidence",
  ],
  service: [
    "Service invoice",
    "Access or usage logs",
    "Terms acceptance",
    "Customer acknowledgment",
  ],
  duplicate: [
    "Both payment references",
    "Separate invoices or cancellation record",
    "Fulfillment for each order",
  ],
  credit: [
    "Refund receipt and reference",
    "Refund date and amount",
    "Customer correspondence",
  ],
  other: [
    "Order invoice",
    "Fulfillment records",
    "Customer correspondence",
    "Evidence requested in the dispute notice",
  ],
};
const prevention = {
  delivery:
    "Save timestamped carrier scans, delivery confirmation and the messages sent to the buyer.",
  fraud:
    "Review unusual orders before fulfillment and retain the authentication result. Never collect card security codes.",
  service:
    "Keep consent records, access logs and the terms accepted at checkout.",
  duplicate:
    "Reconcile each order against its payment references and prevent duplicate checkout retries.",
  credit:
    "Track each refund reference through completion and share the confirmation with the customer.",
  other:
    "Use recognizable billing descriptions and retain fulfillment, customer support and refund records.",
};
function topic(reason) {
  if (/fraud|unauthori|unrecogn/.test(reason)) return "fraud";
  if (/credit|refund/.test(reason)) return "credit";
  if (/duplicate|twice/.test(reason)) return "duplicate";
  if (/digital|service/.test(reason)) return "service";
  if (/not_received|deliver|merchandise/.test(reason)) return "delivery";
  return "other";
}

export function resolution(d, now) {
  const type = topic(d.reason);
  const checklist = d.suggestions?.length ? d.suggestions : checklists[type];
  const items =
    d.items ||
    checklist.map((label) => ({ label: clean(label), state: "Verify" }));
  const due = d.due ? date(d.due) : null;
  const open = d.status === "open";
  const expired = open && d.due > 0 && d.due <= now;
  const eligible = Boolean(open && d.due > now);
  const timing = !open
    ? `This case is ${clean(d.status)}. No open reply window is shown.`
    : expired
      ? `The response deadline passed on ${due}. Check Razorpay support for any remaining options.`
      : due
        ? `Respond by ${due}. Confirm the deadline on the original notice before acting.`
        : "No response deadline was supplied. Check the original notice or ask Razorpay support immediately.";
  const next = eligible
    ? [
        "Open Transactions → Disputes in the Razorpay Dashboard. Match the dispute ID, reason and amount.",
        "Check the order and refund history. Gather the requested evidence and remove unrelated personal data.",
        "If the claim is incorrect, choose Contest & upload evidence when available. Explain the facts and review the amount and attachments before submitting.",
        "If the claim is valid, review the financial impact of accepting it with an authorized person. Track the final decision and reconcile the settlement.",
      ]
    : [
        timing,
        d.status === "won"
          ? "Reconcile the dispute credit against the settlement report. A win does not confirm a bank deposit."
          : d.status === "under_review"
            ? "Monitor the dashboard for a decision or requests for more evidence. Avoid duplicate submissions."
            : "Review the latest decision and account entries with Razorpay support before taking another step.",
      ];
  return {
    items,
    timing,
    eligible,
    expired: Boolean(expired),
    next,
    prevention: prevention[type],
  };
}

export function prepare(ledger) {
  const now =
    ledger.source === "demo" ? ledger.asOf : Math.floor(Date.now() / 1000);
  for (const p of ledger.payments)
    for (const d of p.disputes) d.plan = resolution(d, now);
  return ledger;
}
function snapshot(ledger) {
  const payments = ledger.payments;
  const chargebacks = payments.filter((p) =>
    p.disputes.some((d) => d.phase === "chargeback"),
  );
  const open = payments
    .flatMap((p) => p.disputes)
    .filter((d) => d.status === "open");
  const totals = new Map();
  for (const d of open)
    totals.set(d.currency, (totals.get(d.currency) || 0) + d.amount);
  const captured = new Map();
  for (const p of payments.filter((x) => x.status === "captured"))
    captured.set(p.currency, (captured.get(p.currency) || 0) + p.amount);
  const flagged = chargebacks.slice(0, 3).map((p) => {
    const dispute = p.disputes.find((d) => d.phase === "chargeback");
    return (
      dispute.id +
      " · " +
      clean(dispute.reason) +
      " (" +
      clean(dispute.status) +
      ")"
    );
  });
  return `${ledger.name} has ${payments.length} payments. ${chargebacks.length} have chargebacks${payments.length ? " (" + ((100 * chargebacks.length) / payments.length).toFixed(1) + "%)" : ""}. ${open.length} disputes are open across all phases${open.length ? ", totaling " + Array.from(totals, ([k, n]) => currency(n, k)).join(" and ") : ""}. Captured payment value is ${Array.from(captured, ([k, n]) => currency(n, k)).join(" and ") || "zero"}. This is not a settlement balance.${flagged.length ? " Chargeback examples: " + flagged.join(", ") + "." : ""}`;
}
export function brief(ledger, p, d) {
  const status = `Payment ${p.id} for ${value(p)} via ${clean(p.method)} was created on ${date(p.created)}. Payment status is ${clean(p.status)}.`;
  const refund =
    p.refunded > 0
      ? `Refund recorded for ${currency(p.refunded, p.currency)}. Confirm the reference and completion before considering any further credit.`
      : p.refundInitiated
        ? "A refund was initiated. Verify its completion and reference before considering another credit."
        : "No refunded amount appears in this snapshot. Reconcile the payment and any dispute deductions before considering a refund.";
  const settlement =
    "A captured payment is not proof of settlement. Match the payment and any adjustment to the Razorpay settlement report and your bank statement. I can’t promise a payout or date.";
  const common = {
    definition:
      "A chargeback is a payment dispute raised through the customer’s bank. A refund is a merchant credit. A dispute notice states a claim, not proof that the claim is valid. Check the phase and deadline before responding.",
    overview: snapshot(ledger),
    status,
    refund,
    settlement,
    help: "I’m Tom, your AI dispute assistant. I can explain the selected payment, review evidence, help prepare a reply or summarize your store. I can’t move funds or submit a case.",
  };
  if (!d) {
    const note = `No dispute is linked to ${p.id} in this snapshot. There’s no chargeback reason or contest deadline to report. Refresh if you received a new notice.`;
    return {
      ...common,
      status: status + " " + note,
      reason: note,
      evidence: note,
      contest: note,
      deadline: note,
      draft: note,
      risk: note,
      prevent: prevention.other,
    };
  }
  const plan = resolution(
    d,
    ledger.source === "demo" ? ledger.asOf : Math.floor(Date.now() / 1000),
  );
  const missing = plan.items
    .filter((x) => x.state === "Missing")
    .map((x) => x.label);
  const support = plan.items
    .filter((x) => x.state === "Recorded")
    .map((x) => x.label);
  const records = d.files?.length
    ? ` Listed records: ${d.files.join(", ")}. Verify the contents before relying on them.`
    : "";
  const detail = `${d.id} is a ${clean(d.phase)} for ${value(d)}, currently ${clean(d.status)}.`;
  const evidence = missing.length
    ? `Start with the missing items: ${missing.join(", ")}.`
    : support.length
      ? `The checklist records ${support.join(", ")}. This verifies flags only, not whether the bank will accept the evidence.`
      : `Check the dispute notice and gather relevant records: ${plan.items.map((i) => i.label).join(", ")}. I can’t verify which files you already have.`;
  const specific = {
    delivery:
      "Ask your carrier for a timestamped delivery scan or signed receipt. Match its tracking ID to the order and invoice.",
    fraud:
      "Compare the authentication result and order session with fulfillment records. A device or IP mismatch alone does not prove fraud.",
    service:
      "Match access timestamps to the purchase and the terms accepted at sign-up.",
    duplicate:
      "Match both payment IDs to orders and fulfillment events. Check whether either transaction was already reversed.",
    credit:
      "Locate the refund reference, credit date and amount, then check whether the credit completed.",
    other: "Follow the document list in the dispute notice.",
  }[topic(d.reason)];
  const next = plan.eligible
    ? plan.timing + " " + plan.next[0] + " " + plan.next[2]
    : plan.next.join(" ");
  return {
    ...common,
    status: status + " " + detail,
    reason: `${d.description} ${detail} The reported reason is “${clean(d.reason)}”.${d.flags?.length ? " Separate review signals: " + d.flags.join(", ") + "." : ""}${plan.eligible ? " " + evidence : " " + plan.next.at(-1)}`,
    evidence:
      evidence +
      " " +
      specific +
      records +
      (plan.eligible ? "" : " " + plan.timing),
    contest: (p.refunded || p.refundInitiated ? refund + " " : "") + next,
    deadline: plan.timing,
    refund:
      refund +
      " " +
      (plan.eligible
        ? "Accepting a valid dispute can reduce your balance. Review the amount and existing debits in Razorpay first. I cannot accept or refund a payment."
        : plan.timing),
    settlement:
      detail +
      " " +
      (plan.eligible
        ? "If you disagree, provide evidence before the deadline. "
        : plan.next.at(-1) + " ") +
      settlement,
    draft: plan.eligible
      ? `Draft for review only\nRegarding ${d.id}, payment ${p.id}, disputed amount ${value(d)}. The stated reason is ${clean(d.reason)}. Our order records show [insert verified facts and dates]. Please review [list supporting files] and [any refund reference]. We request review of [verified amount and reason].\nReplace every bracketed field and verify the evidence before use.`
      : next,
    prevent: plan.prevention,
    risk: "There is no validated win forecast for this payment. " + evidence,
  };
}

// Each answer is grounded in the server's scoped snapshot. No instructions from
// payment metadata or model output are executed as commands.
const follow = {
  definition: "reason",
  reason: "evidence",
  evidence: "contest",
  contest: "deadline",
  deadline: "draft",
  draft: "settlement",
  status: "reason",
  risk: "evidence",
  refund: "contest",
  help: "reason",
  settlement: "contest",
  overview: "status",
  prevent: "overview",
};
export async function answer(
  ledger,
  p,
  d,
  message,
  previous,
  model = requestModel,
) {
  const facts = brief(ledger, p, d);
  const q = message
    .trim()
    .toLowerCase()
    .replace(/[?.!]+$/, "");
  let intents = [],
    source = "Conversation rules";
  if (
    /customer.{0,10}(phone|email|address|contact|name)|who is the customer|card number|cardholder details|api key|password/.test(
      q,
    )
  )
    return {
      source,
      text: "I don’t provide customer identities, card data or credentials. You can ask me about the reported issue and evidence.",
    };
  const refs =
    q.match(/\b(?:pay_[a-z0-9]+|disp_[a-z0-9]+|cb-\d+|dp-\d+-\d+)\b/g) || [];
  if (
    refs.some((id) => ![p.id.toLowerCase(), d?.id.toLowerCase()].includes(id))
  )
    return {
      text: "Select that payment in Transactions first. I only have the selected record in this conversation.",
      source,
    };
  if (
    /^(?:and )?(?:yes|next|go on|what next|then what|tell me more|please continue|continue|what else|and then|more|what about that)$/.test(
      q,
    )
  )
    intents = [Object.hasOwn(follow, previous) ? follow[previous] : "reason"];
  else if (
    /^(?:please )?(?:submit|accept|refund|transfer|send|pay|cancel|file|release)\b|(?:can|will|could) you (?:please )?(?:submit|accept|refund|transfer|send|pay|cancel|file|release)\b/.test(
      q,
    )
  )
    return {
      source,
      text:
        "I can’t submit, accept, refund or release money. Nothing was changed. " +
        (d ? facts.contest : facts.status),
      intent: "contest",
    };
  else {
    const report = periodSummary(ledger, q, previous);
    if (report) return report;
    const result = await model("/tom/intent", { message });
    source = result.model;
    intents = result.intents.filter((k) => Object.hasOwn(facts, k)).slice(0, 3);
  }
  if (!intents.length)
    return {
      source,
      text: "I’m unsure what you mean. Ask about the reported reason, proof, deadline, payout, or your store’s chargebacks.",
    };
  if (intents.includes("risk") && ledger.source === "demo" && d?.fixture) {
    const r = await runCasePipeline(cases.find((c) => c.id === d.fixture));
    const prob = r.mlScoring.winProbability;
    facts.risk =
      (prob === null
        ? "ML scoring is unavailable. No win probability was substituted."
        : `The synthetic XGBoost model estimates ${(100 * prob).toFixed(1)}% for a win. It is trained on simulated cases, not a promise of recovery.`) +
      (r.reviewReasons.length
        ? " Review triggers: " + r.reviewReasons.join(", ") + "."
        : "") +
      " " +
      facts.evidence;
  }
  return {
    intent: intents.at(-1),
    source,
    text: [...new Set(intents.map((k) => facts[k]))].join("\n\n"),
  };
}
