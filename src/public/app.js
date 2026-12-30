const $ = (selector) => document.querySelector(selector);
const root = $("#workspace");
const repo =
  "https://github.com/bakhtiarsiddiqui/chargeback-sentinel/tree/feat/razorpay-ai-builders-production";
const pages = {
  overview: "Overview",
  queue: "Dispute Queue",
  analysis: "Case Analysis",
  evidence: "Evidence Review",
  audit: "Audit Trail",
  evaluation: "Model Evaluation",
  history: "Portfolio Analytics",
  status: "System Status",
  about: "Architecture",
};
const paths = {
  overview: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  queue: "M4 5h16v14H4zM4 10h16M4 14h16M9 10v9",
  analysis: "M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6M6 11h2l2-4 2 6 2-3",
  evidence: "M5 2h9l5 5v15H5zM14 2v6h5M9 14l2 2 4-5",
  audit: "M3 12a9 9 0 1 0 3-6L3 9M3 4v5h5M12 7v6l4 2",
  evaluation: "M3 3v18h18M8 16v-5M13 16V5M18 16V8",
  status: "M2 12h5l3-9 4 18 3-9h5",
  history: "M3 20h18M4 15l5-6 4 4 7-9M14 4h6v6",
  about: "M9 3h6v5H9zM2 16h7v5H2zM15 16h7v5h-7zM12 8v4M5 16v-4h14v4",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  next: "M9 6l6 6-6 6",
  warning: "M12 3 2 21h20zM12 9v5m0 3v.5",
  refresh: "M20 10a8 8 0 1 0-1 7M20 4v6h-6",
  check: "M4 12l5 5L20 6",
  run: "M7 4v16l13-8z",
};
const icon = (key) =>
  `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`;
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const fmt = (s) =>
  esc(s)
    .replaceAll("_", " ")
    .replace(/^./, (x) => x.toUpperCase());
const money = (x) =>
  x.toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  });
const pct = (n) =>
  Number.isFinite(n)
    ? (100 * n).toFixed(1).replace(/\.0$/, "") + "%"
    : "Unavailable";
const tag = (s, cls = "") => `<span class="tag ${cls}">${esc(s)}</span>`;
const row = (k, v) =>
  `<div class="row"><span class="muted">${esc(k)}</span><strong>${v}</strong></div>`;
const metric = (key, k, v, hint, c = "") =>
  `<article class="card"><div class="spread">${k}${icon(key)}</div><strong class="kpi ${c}">${v}</strong><small>${hint}</small></article>`;
const title = (name, sub, action = "") =>
  `<div class="spread title"><div><h1>${name}</h1><p>${sub}</p></div><div class="actions">${action}</div></div>`;
const list = (items) =>
  `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
const priority = (d) =>
  d.amount >= 5000 || d.scoring.winProbability < 0.6
    ? "High"
    : d.scoring.decision === "needs_more_evidence"
      ? "Medium"
      : "Low";
const stages = [
  "Transaction risk assessment",
  "Evidence verification",
  "ML dispute outcome scoring",
  "Response narrative generation",
  "Human review assessment",
  "Analyst decision",
];
let cases = [],
  selected,
  health,
  evaluation,
  loading = false,
  days = 14,
  failed = false;
const runs = new Map(),
  pending = new Set(),
  errors = new Map(),
  filters = {};
const page = () =>
  Object.hasOwn(pages, location.hash.slice(1))
    ? location.hash.slice(1)
    : "overview";
const byId = (id) => cases.find((d) => d.id === id);
const current = () => byId(selected);
const decision = (r) =>
  r?.decision ||
  (r?.requiresHumanApproval
    ? "Review required"
    : r
      ? "Reviewed by rules"
      : "Unprocessed");
$("#refresh").innerHTML = icon("refresh");
$("nav").innerHTML = Object.entries(pages)
  .map(([k, v]) => `<a href="#${k}">${icon(k)}${v}</a>`)
  .join("");
$("nav").insertAdjacentHTML(
  "afterbegin",
  '<a class="merchant-link" href="/merchant.html"><span aria-hidden="true">◈</span> Merchant workspace</a>',
);
async function api(path, data) {
  const res = await fetch(
    new URL(
      path,
      document.querySelector('meta[name="api-origin"]')?.content ||
        location.origin,
    ),
    {
      signal: AbortSignal.timeout(data ? 16000 : 90000),
      ...(data
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }
        : {}),
    },
  );
  if (!res.ok)
    throw new Error(
      res.status === 429
        ? "Busy. Try again in a minute."
        : "Request failed. Please retry.",
    );
  return res.json();
}
function updateHealth() {
  $("#health").innerHTML =
    `<span class="${health?.modelLoaded ? "good" : "warn"}"><span class="dot"></span>${failed ? "API offline" : health?.modelLoaded ? "Model online" : health ? "Model unavailable" : "Checking model…"}</span>`;
}
async function load() {
  if (loading) return;
  loading = $("#refresh").disabled = true;
  try {
    const data = await api("/api/disputes?all=true");
    if (!data.disputes?.length) throw new Error();
    cases = data.disputes;
    if (!current()) selected = cases[0].id;
    failed = false;
    render();
    [health, evaluation] = await Promise.all([
      api("/api/ml-health").catch(() => ({ modelLoaded: false })),
      api("/api/model/evaluation").catch(() => null),
    ]);
  } catch {
    failed = true;
  }
  loading = $("#refresh").disabled = false;
  updateHealth();
  if (failed || ["evaluation", "status"].includes(page())) render();
}

function table(rows, heading, action = "") {
  return `<article class="card tablecard"><div class="spread"><h2>${heading}</h2>${action}</div><div class="scroll"><table>
  <thead><tr><th>Merchant / Case</th><th>Amount</th><th>Dispute reason</th><th>Evidence</th><th>Priority</th><th>Review</th><th></th></tr></thead>
  <tbody>${rows
    .map((d) => {
      const missing = d.scoring.evidence.missingItems.length,
        r = runs.get(d.id);
      return `<tr data-id="${d.id}"><td><div class="merchant"><span class="avatar">${esc(d.merchantName[0])}</span><div><b>${esc(d.merchantName)}</b><small>${d.id}</small></div></div></td>
    <td>${money(d.amount)}</td><td>${fmt(d.disputeType)}</td><td>${missing ? tag(missing + " missing", "warn") : tag("Complete", "good")}</td>
    <td class="${priority(d) === "High" ? "warn" : ""}">${priority(d)}</td><td>${decision(r)}</td>
    <td><button class="link" data-open="${d.id}" aria-label="Analyze ${d.id}">Open ${icon("next")}</button></td></tr>`;
    })
    .join(
      "",
    )}</tbody></table></div>${!rows.length ? '<p class="notice">No matching disputes. Clear a filter to see more cases.</p>' : ""}</article>`;
}
const day = 86400000;
const end = () => Math.max(...cases.map((d) => Date.parse(d.disputeDate)));
function chart() {
  const dates = Array.from({ length: days }, (_, i) =>
    new Date(end() - (days - 1 - i) * day).toISOString().slice(0, 10),
  );
  const series = dates.map((date) =>
    cases
      .filter((d) => d.disputeDate === date)
      .reduce((n, d) => n + d.amount, 0),
  );
  const max = Math.max(4000, Math.ceil(Math.max(...series) / 4000) * 4000);
  const x = (i) => 56 + (i * 498) / (days - 1),
    y = (v) => 169 - (147 * v) / max;
  const points = series.map((v, i) => x(i) + "," + y(v)).join(" ");
  return `<article class="card"><div class="spread"><h2>Dispute volume</h2><select aria-label="Volume period" id="days">${[7, 14, 30].map((d) => `<option value="${d}" ${days === d ? "selected" : ""}>${d} days</option>`).join("")}</select></div>
  <small>Filed amount in INR · Synthetic history through ${dates.at(-1)}</small>
  <svg class="chart" viewBox="0 0 575 202" role="img" aria-label="Daily disputed amounts in rupees"><defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#305eff" stop-opacity=".3"/><stop offset="1" stop-color="#305eff" stop-opacity=".01"/></linearGradient></defs>
  ${[0, 1, 2, 3, 4].map((i) => `<line x1="56" x2="554" y1="${y((max * i) / 4)}" y2="${y((max * i) / 4)}"/><text x="2" y="${y((max * i) / 4) + 4}">₹${i ? (max * i) / 4000 + "k" : "0"}</text>`).join("")}
  <polygon fill="url(#fade)" points="56,169 ${points} 554,169"/><polyline fill="none" stroke="#305eff" stroke-linejoin="round" stroke-width="2.5" points="${points}"/>
  ${series.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="${v ? 4 : 2}" stroke="#305eff" stroke-width="2" fill="#ffffff"><title>${dates[i]} · ${money(v)}</title></circle>`).join("")}
  ${[0, 1, 2, 3, 4]
    .map((i) => Math.round(((days - 1) * i) / 4))
    .map(
      (i) =>
        `<text text-anchor="middle" x="${x(i)}" y="195">${dates[i].slice(-2)} ${dates[i].slice(5, 7) === "08" ? "Aug" : "Jul"}</text>`,
    )
    .join("")}</svg></article>`;
}
function overview() {
  const all = [...runs.values()];
  return (
    title(
      "Dispute overview",
      "AI-assisted decision support for payment disputes.",
      `<a class="button primary" href="#queue">Open Live Demo ${icon("arrow")}</a>`,
    ) +
    `<div class="kpis">${metric("queue", "Synthetic cases", cases.length, money(cases.reduce((a, d) => a + d.amount, 0)) + " disputed")}
  ${metric("evidence", "Missing evidence", cases.filter((d) => d.scoring.evidence.missingItems.length).length, "Cases with open items", "warn")}
  ${metric("analysis", "Analyzed", all.filter((r) => r.status === "complete").length + " / " + cases.length, "Full runs this session")}
  ${metric("audit", "Awaiting review", all.filter((r) => r.requiresHumanApproval && !r.decision).length, "Flagged after analysis")}</div>
  <div class="grid">${chart()}<article class="card"><h2>Demo scenarios</h2><small>Choose a case to run through all five stages.</small>
  ${[
    [0, "Strong evidence", "evidence", "good"],
    [2, "Missing proof", "warning", "warn"],
    [3, "Risk signals", "status", "bad"],
  ]
    .map(([i, label, key, c]) => {
      const d = cases[i];
      return `<button class="scenario" data-open="${d.id}"><span class="${c}">${icon(key)}</span><span>${label}<small>${d.id} · ${esc(d.merchantName)} · ${money(d.amount)}</small></span>${icon("next")}</button>`;
    })
    .join("")}</article></div>
  ${table(cases.slice(0, 4), "Dispute queue", '<a href="#queue">View all cases →</a>')}
  <p class="actions"><a href="#about">View Architecture</a><a href="${repo}">View Source Code</a><a href="#evaluation">Model Evaluation</a><a href="#about">Limitations</a></p>`
  );
}
function filtered() {
  return cases.filter(
    (d) =>
      (!filters.q ||
        [d.id, d.merchantName, d.customerName]
          .join(" ")
          .toLowerCase()
          .includes(filters.q.toLowerCase())) &&
      (!filters.type || d.disputeType === filters.type) &&
      (!filters.priority || priority(d) === filters.priority) &&
      (!filters.decision || d.scoring.decision === filters.decision) &&
      (!filters.outcome || d.outcome === filters.outcome) &&
      (!filters.period ||
        end() - Date.parse(d.disputeDate) < Number(filters.period) * day),
  );
}
function queueTable() {
  const rows = filtered();
  return table(
    rows,
    rows.length + " cases",
    '<button id="export" class="link">Export CSV ↓</button>',
  );
}
function queueView() {
  const select = (k, name, values) =>
    `<select aria-label="${name}" data-filter="${k}"><option value="">${name}</option>${[...new Set(values)].map((v) => `<option value="${v}" ${v === filters[k] ? "selected" : ""}>${fmt(v)}${k === "period" ? " days" : ""}</option>`).join("")}</select>`;
  return (
    title(
      "Dispute queue",
      "Open a case for analysis or select its row to preview the record.",
    ) +
    `<div class="filters"><input type="search" aria-label="Search cases" placeholder="Search merchant or ID" value="${esc(filters.q || "")}">
    ${select(
      "type",
      "All reasons",
      cases.map((d) => d.disputeType),
    )}${select("priority", "All priorities", ["High", "Medium", "Low"])}
    ${select(
      "decision",
      "Rule decisions",
      cases.map((d) => d.scoring.decision),
    )}${select(
      "outcome",
      "Past outcomes",
      cases.map((d) => d.outcome),
    )}
    ${select("period", "All dates", ["1", "7", "30"])}<button id="clear">Clear</button></div><div id="results">${queueTable()}</div>`
  );
}
function evidence(d) {
  const e = d.scoring.evidence;
  return `<article class="card"><h2>Evidence requirements</h2>${e.requiredItems.map((k) => row(k, e.missingItems.includes(k) ? tag("Missing", "warn") : tag("Present", "good"))).join("")}
    <details open><summary>Supporting records · ${d.evidenceDocs.length}</summary>${list(d.evidenceDocs)}<small>Synthetic filenames only. No attachments are stored.</small></details>
    ${e.riskFlags.length ? `<details open><summary>Risk flags</summary>${list(e.riskFlags)}</details>` : ""}</article>`;
}
function signals(d) {
  return `<article class="card"><h2>Transaction signals</h2>${row("Payment method", fmt(d.paymentMethod))}${row("Filed", d.disputeDate)}
  ${[
    ["3DS authenticated", d.threeDsAuthenticated],
    ["CVV match", d.cvvMatch],
    ["AVS match", d.avsMatch],
    ["Device recognized", d.deviceFingerprintMatch],
    ["IP country matches", d.ipCountryMatch],
    ["Refund initiated", d.refundInitiated],
  ]
    .map(([k, v]) => row(k, v ? "Yes" : "No"))
    .join("")}
  ${row("Prior transactions", d.customerTxnHistoryCount)}${row("Prior disputes", d.previousDisputesByCustomer)}</article>`;
}
function trace(r) {
  return `<article class="card"><h2>Execution trace</h2><small>${r.caseId} · Run ${esc(r.runId)}</small>
    ${r.auditTrail
      .map(
        (
          e,
          i,
        ) => `<div class="trace"><b>0${i + 1}</b><div><h3>${stages[i]} ${tag(e.status, e.status === "success" ? "good" : "warn")}</h3>
    <p>${esc(e.summary)}</p><small>${esc(e.agent)} ${e.durationMs != null ? "· " + e.durationMs + " ms" : ""}</small></div><time>${new Date(e.timestamp).toLocaleTimeString()}</time></div>`,
      )
      .join("")}</article>`;
}
function caseView(view) {
  const d = current(),
    r = runs.get(selected),
    busy = pending.has(selected);
  const buttons = `<a class="button" href="/merchant.html?store=${d.id}#tom">Ask Tom</a><select aria-label="Selected dispute" id="pick">${cases.map((x) => `<option ${x.id === selected ? "selected" : ""} value="${x.id}">${x.id} · ${esc(x.merchantName)}</option>`).join("")}</select>
  <button class="primary" id="run" ${busy ? "disabled" : ""}>${icon("run")} ${busy ? "Analyzing…" : "Run AI Analysis"}</button>`;
  const heading = title(
    esc(d.merchantName) + " · " + money(d.amount),
    d.id + " · " + fmt(d.disputeType) + " · " + d.disputeDate,
    buttons,
  );
  const message = errors.has(selected)
    ? `<div class="notice bad" role="alert">${esc(errors.get(selected))} Analysis did not complete.</div>`
    : busy
      ? '<p class="notice" role="status">Running the server pipeline. Waiting for the execution trace…</p>'
      : "";
  if (view === "evidence")
    return (
      heading +
      message +
      `<div class="grid">${evidence(d)}${signals(d)}</div><a href="#analysis">Go to case analysis →</a>`
    );
  if (view === "audit")
    return (
      heading +
      message +
      (r
        ? trace(r)
        : "<p>No events for this case yet. Run an analysis to start a trace.</p>")
    );
  const rules = `<article class="card"><h2>Deterministic rules</h2>${row("Heuristic score", Math.round(d.scoring.winProbability * 100) + " / 100")}
    ${row("Rule suggestion", fmt(d.scoring.decision))}<small>Separate from ML. No transaction or submission is executed.</small>
    <details><summary>Scoring reasons</summary>${list(d.scoring.reasonCodes)}${row("Simulated contest cost", money(d.scoring.contestCost))}${row("Rule-based net estimate", money(d.scoring.expectedRecovery))}</details></article>`;
  if (!r)
    return (
      heading +
      message +
      `<div class="grid"><div class="stack"><article class="card"><h2>Analysis stages</h2><p>Run AI Analysis to request a live prediction and prepare a draft.</p>${stages
        .slice(0, 5)
        .map((s, i) => row("0" + (i + 1) + "  " + s, busy ? "Pending" : "—"))
        .join(
          "",
        )}</article>${rules}</div><div class="stack">${evidence(d)}${signals(d)}</div></div>`
    );
  const ml = r.mlScoring;
  return (
    heading +
    message +
    `<div class="grid"><div class="stack"><article class="card">
    <div class="spread"><h2>ML win probability</h2>${tag(ml.error ? "Partial analysis" : "Model scored", ml.error ? "warn" : "good")}</div>
    <strong class="kpi ${ml.error ? "warn" : "accent"}">${pct(ml.winProbability)}</strong>
    ${ml.error ? '<p role="alert">Model unavailable. No probability was substituted. Retry after checking System Status.</p>' : `<p>${esc(ml.modelType)} · ${esc(ml.version)} · FastAPI</p><small>Probability of “won” on rule-derived synthetic data. <a href="#evaluation">Inspect model evaluation</a></small>`}
    ${row("Transaction risk · rules", Math.round(r.transactionRisk.riskScore * 100) + " / 100")}
    ${list(r.transactionRisk.flags)}${row("Evidence completeness", pct(r.evidence.completenessScore))}</article>
    <article class="card"><div class="spread"><h2>Response draft</h2>${tag(r.draft.source)}</div><p class="copy">${esc(r.draft.draftText)}</p>
    <details><summary>Citations and submission checklist</summary>${list(r.draft.citations)}${list(r.draft.submissionChecklist)}</details></article>
    <article class="card"><h2>${decision(r)}</h2>${list(r.reviewReasons)}
    <p class="notice">Demo decisions are local to this page. Reloading or rerunning clears the decision. Nothing is sent to a bank.</p>
    ${r.decision ? '<a href="#audit">View decision in audit trail →</a>' : `<div class="actions"><button class="primary" data-choice="Approved">Approve draft</button><button data-choice="Rejected">Reject</button><button data-choice="Escalated">Escalate</button></div>`}</article>
    ${trace(r)}</div><div class="stack">${evidence(d)}${rules}${signals(d)}</div></div>`
  );
}
function modelView() {
  const e = evaluation?.evaluation;
  if (e?.status !== "success" || !evaluation.schemaVersion.startsWith("1."))
    return title(
      "Model evaluation",
      loading
        ? "Loading held-out results…"
        : "Evaluation unavailable. Refresh to retry.",
    );
  const { summary: s, confusionMatrix: cm, errorAnalysis: a } = e;
  return (
    title(
      "Model evaluation",
      esc(e.model.type) +
        " · " +
        esc(e.model.version) +
        " · " +
        s.totalSamples.toLocaleString() +
        " synthetic test cases",
    ) +
    `<div class="kpis">${[
      ["Weighted precision", s.precision],
      ["Weighted recall", s.recall],
      ["Weighted F1", s.f1],
      ["Accuracy", s.accuracy],
    ]
      .map(([k, v]) => metric("evaluation", k, pct(v), "Held-out test split"))
      .join("")}</div>
    <p class="notice">The generator ties every refund to “not contested”. Weighted F1 excluding refunds is ${pct(a.nonRefund.f1)}. These results do not establish performance on real payments.</p>
    <article class="card tablecard"><div class="spread"><h2>Per-class results</h2></div><div class="scroll"><table><tr><th>Outcome</th><th>Precision</th><th>Recall</th><th>F1</th><th>Support</th></tr>
    ${e.perClassMetrics.map((m) => `<tr><td>${fmt(m.label)}</td><td>${pct(m.precision)}</td><td>${pct(m.recall)}</td><td>${pct(m.f1)}</td><td>${m.support}</td></tr>`).join("")}</table></div></article>
    <article class="card tablecard"><div class="spread"><h2>Confusion matrix</h2></div><div class="scroll"><table><tr><th>Actual / Predicted</th>${cm.labels.map((k) => `<th>${fmt(k)}</th>`).join("")}</tr>
    ${cm.matrix.map((r, i) => `<tr><th>${fmt(cm.labels[i])}</th>${r.map((n, j) => `<td class="${i === j ? "good" : ""}">${n}</td>`).join("")}</tr>`).join("")}</table></div></article>
    <article class="card"><h2>Calibration and errors</h2>${row("Win Brier score · lower is better", e.calibration.brier)}
    ${row("Tagged edge cases · weighted F1", a.edgeCaseSubset.count + " · " + pct(a.edgeCaseSubset.f1))}
    <small>Too few tagged cases to assess reliability.</small>${row("Predicted won, actually lost", a.falsePositives.count)}
    ${row("Illustrative cost at ₹150 per error", money(a.falsePositives.totalWastedContestCostINR))}
    <details><summary>Mean predicted vs observed wins by probability bin</summary>${e.calibration.curve.map((b) => row(pct(b.predicted), pct(b.observed))).join("")}</details>
    <details><summary>Example errors</summary>${a.sampleMisclassifications.map((x) => row(x.disputeId, fmt(x.actualOutcome) + " → " + fmt(x.predictedOutcome))).join("")}</details>
    <details><summary>Model inputs</summary>${list(e.model.featureNames.map((x) => x.replaceAll("_", " ")))}</details></article>`
  );
}
function historyView() {
  const rows = filtered();
  const groups = ["won", "lost", "not_contested"];
  const amount = (xs) => money(xs.reduce((n, d) => n + d.amount, 0));
  const reference = end() + day - 1;
  const age = (d) => (reference - Date.parse(d.disputeDate)) / 3600000;
  const open = rows.filter((d) => !runs.get(d.id)?.decision);
  const within = open.filter((d) => age(d) < 60).length;
  const breach = open.filter((d) => age(d) >= 72).length;
  return (
    title(
      "Portfolio analytics",
      "Synthetic historical outcomes · Current queue filters apply.",
      '<a href="#queue">Edit filters →</a>',
    ) +
    `<div class="thirds">${groups
      .map((k) => {
        const group = rows.filter((d) => d.outcome === k);
        return metric(
          "history",
          fmt(k),
          amount(group),
          group.length + " of " + rows.length + " cases",
        );
      })
      .join("")}</div><article class="card"><h2>Review SLA simulation</h2>
    <p>72 hours from filing, measured at the end of the latest fixture day. A session decision closes the simulated review.</p>
    ${row("Reviewed this session", rows.length - open.length)}${row("More than 12 hours left", within)}
    ${row("At risk", open.length - within - breach)}${row("Overdue", breach)}</article>
    <article class="card"><h2>Evidence and rule decisions</h2>
    ${row("All items present", rows.filter((d) => !d.scoring.evidence.missingItems.length).length)}
    ${["ready_to_submit", "needs_more_evidence", "do_not_contest"].map((k) => row(fmt(k), rows.filter((d) => d.scoring.decision === k).length)).join("")}</article>`
  );
}
function about() {
  return (
    title(
      "Chargeback Sentinel",
      "An AI-assisted decision-support platform for evaluating payment disputes.",
      '<a class="button primary" href="#queue">Open Live Demo</a>',
    ) +
    `<article class="card"><h2>Architecture</h2><p class="copy">The browser selects a synthetic case. Express checks the ID, applies transaction rules and verifies the evidence checklist. A private FastAPI service transforms the authentication and history signals into 13 features and returns the calibrated XGBoost probability of a win. Express drafts a response and checks whether an analyst must review it.</p>
    <p class="actions"><a href="${repo}">View Source Code</a><a href="${repo}/docs">Technical guides</a><a href="#evaluation">Model Evaluation</a></p></article>
    <article class="card"><h2>Limitations</h2><p class="copy">All nine case histories and 50,000 model records are synthetic. Refunds determine one outcome in the generated data. The model has never been validated on real Razorpay disputes. File names represent sample evidence. Responses are drafts. Decisions reset on reload and cannot initiate a payment or contest.</p></article>`
  );
}
function status() {
  return (
    title(
      "System status",
      "Last health check for the demo services.",
      '<button id="check">Check again</button>',
    ) +
    `<article class="card">${row("Express API", tag("Online", "good"))}${row("FastAPI readiness", health?.modelLoaded ? tag("Ready", "good") : tag("Unavailable", "warn"))}
    ${row("Loaded model", esc(health?.version || "Unavailable"))}${row("Evaluation", esc(evaluation?.evaluation?.status || "Unavailable"))}
    ${row("Storage", "Browser memory only")}${row("Payment network", "Disconnected")}</article>`
  );
}
function render() {
  const v = page();
  $("nav [aria-current]")?.removeAttribute("aria-current");
  $(`nav a[href="#${v}"]`).setAttribute("aria-current", "page");
  $("#crumb").innerHTML = `<span>Workspace　 /　 </span>${pages[v]}`;
  document.title = pages[v] + " · Chargeback Sentinel";
  if (failed) {
    root.innerHTML =
      '<p role="alert">The demo API is unavailable. A cold start may take a minute.</p><button id="check">Retry connection</button>';
    return;
  }
  if (!cases.length) return;
  root.innerHTML = (
    {
      overview,
      queue: queueView,
      history: historyView,
      evaluation: modelView,
      about,
      status,
    }[v] || (() => caseView(v))
  )();
}
async function run() {
  const id = selected;
  if (pending.has(id)) return;
  pending.add(id);
  runs.delete(id);
  errors.delete(id);
  render();
  try {
    const r = await api("/api/case/" + id + "/process", { mode: "assistive" });
    if (r.caseId !== id || r.auditTrail?.length !== 5)
      throw new Error("Incomplete response.");
    runs.set(id, r);
    health = { modelLoaded: !r.mlScoring.error, version: r.mlScoring.version };
    updateHealth();
  } catch (e) {
    errors.set(
      id,
      e.name === "TimeoutError"
        ? "Analysis timed out."
        : "Unable to finish analysis. Check the connection and try again.",
    );
  } finally {
    pending.delete(id);
    render();
  }
}
function preview(id) {
  const d = byId(id);
  $("#details").innerHTML =
    `<h2 id="preview">${esc(d.merchantName)} · ${d.id}</h2>${row("Amount", money(d.amount))}${row("Priority", priority(d))}
  ${row("Historical outcome", fmt(d.outcome))}${row("Heuristic score", Math.round(100 * d.scoring.winProbability) + " / 100")}<button data-open="${id}" class="primary">Open case</button>`;
  $("dialog").showModal();
}
function exportCSV() {
  const rows = [
    ["Case", "Merchant", "INR", "Reason", "Heuristic", "Review"],
    ...filtered().map((d) => [
      d.id,
      d.merchantName,
      d.amount,
      d.disputeType,
      d.scoring.decision,
      decision(runs.get(d.id)),
    ]),
  ];
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" }),
  );
  link.download = "synthetic-disputes.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("button"),
    id = e.target.closest("[data-id]")?.dataset.id;
  if (!b) {
    if (id) preview(id);
    return;
  }
  if (b.dataset.open) {
    $("dialog").close();
    selected = b.dataset.open;
    location.hash = "analysis";
  }
  if (b.id === "run") run();
  if (["refresh", "check"].includes(b.id)) load();
  if (b.id === "export") exportCSV();
  if (b.id === "clear") {
    for (const k of Object.keys(filters)) delete filters[k];
    render();
  }
  if (b.dataset.choice) {
    const r = runs.get(selected);
    if (!r || r.decision || pending.has(selected)) return;
    r.decision = b.dataset.choice;
    r.auditTrail.push({
      caseId: r.caseId,
      runId: r.runId,
      agent: "Local demo",
      status: "success",
      timestamp: new Date().toISOString(),
      summary: r.decision + " · session only",
    });
    render();
  }
});
root.addEventListener("input", (e) => {
  const k =
    e.target.dataset.filter || (e.target.type === "search" ? "q" : null);
  if (k) {
    filters[k] = e.target.value;
    $("#results").innerHTML = queueTable();
  }
});
root.addEventListener("change", (e) => {
  if (e.target.id === "days") {
    days = Number(e.target.value);
    render();
  }
  if (e.target.id === "pick") {
    selected = e.target.value;
    render();
  }
});
window.addEventListener("hashchange", () => {
  render();
  root.focus();
  window.scrollTo(0, 0);
});
load();
