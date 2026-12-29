// Calendar boundaries in India Standard Time. All provider timestamps are seconds.
const offset = 19800;
const day = 86400;
function period(asOf, unit, previous) {
  const local = new Date((asOf + offset) * 1000);
  const year = local.getUTCFullYear(),
    month = local.getUTCMonth();
  const monday =
    Math.floor((asOf + offset) / day) * day -
    offset -
    ((local.getUTCDay() + 6) % 7) * day;
  const beginning =
    unit === "week" ? monday : Date.UTC(year, month, 1) / 1000 - offset;
  return previous
    ? [
        unit === "week"
          ? monday - 7 * day
          : Date.UTC(year, month - 1, 1) / 1000 - offset,
        beginning,
      ]
    : [beginning, asOf + 1];
}

function sum(rows, field = "amount") {
  const totals = new Map();
  for (const row of rows)
    totals.set(row.currency, (totals.get(row.currency) || 0) + row[field]);
  return Array.from(totals, ([currency, minor]) => {
    const fmt = new Intl.NumberFormat("en-IN", { style: "currency", currency });
    return fmt
      .format(minor / 10 ** fmt.resolvedOptions().maximumFractionDigits)
      .replace(/\.00$/, "");
  }).join(" and ");
}

const date = (s) =>
  new Date(s * 1000).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const count = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;

export function periodSummary(ledger, q, previousIntent) {
  if (/\bthis much\b/.test(q) && /\b(summary|transactions?|report)\b/.test(q)) {
    return {
      intent: "overview",
      source: "Merchant ledger",
      text: "I missed the time period. Please ask for a weekly or monthly summary.",
    };
  }
  if (
    previousIntent === "overview" &&
    /^(?:(?:and|what about|how about) )?(this|last|previous|current) (week|month)$/.test(
      q,
    )
  )
    q += " summary";
  const match = q.match(
    /\b(?:(this|current|last|previous)\s+(week|month)s?|(?:weekly|monthly)|(?:week|month) to date)\b/,
  );
  if (
    !match ||
    !/\b(?:summary|summari[sz]e|recap|report|overview|transactions?|payments?|sales|revenue|chargebacks?|disputes?|volume|business|totals?|store|performance|breakdown|how did we do|how much did i make|how am i doing)\b/.test(
      q,
    )
  )
    return null;
  if (
    /\b(deadline|reply|respond|due|contest|file|submit|why|settlement|payout|paid)\b/.test(
      q,
    )
  )
    return null;
  const unit = match[0].includes("week") ? "week" : "month";
  const previous = ["last", "previous"].includes(match[1]);
  const [from, end] = period(ledger.asOf, unit, previous);
  const within = (x) => x.created >= from && x.created < end;
  const ps = ledger.payments.filter(within);
  const captured = ps.filter((p) => p.status === "captured");
  const failed = ps.filter((p) => p.status === "failed").length;
  const refunds = ps.filter((p) => p.refunded > 0);
  const flagged = ps.filter((p) =>
    p.disputes.some((d) => d.phase === "chargeback"),
  ).length;
  const filed = ledger.payments
    .flatMap((p) => p.disputes)
    .filter((d) => within(d) && d.phase === "chargeback");
  const open = filed.filter((d) => d.status === "open");
  const range =
    date(from) === date(end - 1)
      ? date(from)
      : date(from) + " to " + date(end - 1);
  const summary = [
    `${ledger.name}, ${previous ? "last" : "this"} ${unit}${previous ? "" : " so far"}, ${range} IST.`,
    `${count(ps.length, "payment")} created.${captured.length ? " Captured value is " + sum(captured) + " across " + count(captured.length, "payment") + "." : " No payments in captured status."} ${failed} failed.`,
    refunds.length
      ? `Recorded refunds on these payments total ${sum(refunds, "refunded")}.`
      : "",
    `${flagged} of these payments have chargebacks.`,
    `Across all orders, ${count(filed.length, "chargeback")} opened in this period.${open.length ? " Still open: " + open.length + " for " + sum(open) + "." : ""}`,
    "Captured value does not confirm settlement.",
  ];
  return {
    intent: "overview",
    source: "Merchant ledger · IST",
    text: summary.filter(Boolean).join(" "),
  };
}
