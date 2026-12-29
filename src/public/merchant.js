import { mountDock } from "./dock.js";
import { startConversation } from "./voice.js";
const $ = (s) => document.querySelector(s);
const esc = (x) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const fmt = (x) =>
  x === "upi"
    ? "UPI"
    : x === "netbanking"
      ? "Net banking"
      : x === "upi_collect"
        ? "UPI collect"
        : esc(x)
            .replaceAll("_", " ")
            .replace(/^./, (ch) => ch.toUpperCase());
const money = (amount, currency) => {
  const f = new Intl.NumberFormat("en-IN", { currency, style: "currency" });
  const digits = f.resolvedOptions().maximumFractionDigits;
  return f.format(amount / 10 ** digits).replace(/\.00$/, "");
};
const value = (x) => money(x.amount, x.currency);
const date = (seconds, full = false) =>
  new Date(seconds * 1000).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
    ...(full ? { hour: "numeric", minute: "2-digit" } : {}),
  }) + (full ? " IST" : "");
const badge = (s) =>
  `<span class="tag ${["won", "captured", "recorded"].includes(s) ? "good" : ["open", "missing"].includes(s) ? "warn" : ["lost", "failed"].includes(s) ? "bad" : ""}">${fmt(s)}</span>`;
const row = (label, html) =>
  `<div class="row"><span class="muted">${esc(label)}</span><strong>${html}</strong></div>`;
const title = (name, sub, action = "") =>
  `<div class="spread title"><div><h1>${esc(name)}</h1><p>${esc(sub)}</p></div>${action}</div>`;
const stat = (label, n, sub) =>
  `<article class="card"><span class="muted">${label}</span><strong class="kpi">${n}</strong><small>${sub}</small></article>`;
const iconPaths = [
  "M4 3h6v7H4zM14 3h6v7h-6zM4 14h6v7H4zM14 14h6v7h-6z",
  "M2 5h20v14H2zM2 10h20M6 15h3",
  "M12 3 2 21h20zM12 9v5m0 3v.5",
  "M5 2h9l5 5v15H5zM14 2v6h5M9 14l2 2 4-5",
  "M4 3h16v14H9l-5 4zM8 9v2m4-5v8m4-5v2",
];
const nav = [...document.querySelectorAll("nav a")];
nav.forEach((a, i) =>
  a.insertAdjacentHTML(
    "afterbegin",
    `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${iconPaths[i]}"/></svg>`,
  ),
);
const apiOrigin =
  document.querySelector('meta[name="api-origin"]')?.content || location.origin;
let config,
  ledger,
  selected,
  issue,
  access = "",
  timer,
  call,
  busy = false,
  controller,
  generation = 0,
  loading = false;
let search = "",
  filter = "",
  offset = 0;
const content = $("#content"),
  threads = new Map(),
  reviewed = new Map();
const view = () =>
  nav.find((a) => a.hash === location.hash)?.hash.slice(1) || "overview";
const contextId = () => selected.id + "|" + (issue?.id || "");
const isCB = (d) => d.phase === "chargeback";
const flagged = (p) => p.disputes.some(isCB);
const open = (p) => p.disputes.some((d) => d.status === "open");
const currentBody = () => ({
  ...(config.connected
    ? { snapshot: ledger.snapshot }
    : { store: ledger.store }),
  payment: selected.id,
  ...(issue ? { dispute: issue.id } : {}),
});
async function api(path, data, signal) {
  const headers = {};
  if (access) headers.Authorization = "Bearer " + access;
  if (data) headers["Content-Type"] = "application/json";
  const res = await fetch(apiOrigin + "/api/merchant/" + path, {
    method: data ? "POST" : "GET",
    headers,
    body: data ? JSON.stringify(data) : undefined,
    cache: "no-store",
    signal: signal || AbortSignal.timeout(data ? 25000 : 90000),
    redirect: "error",
  });
  if (!res.ok) {
    const messages = {
      400: "Use a short question without credentials or card details.",
      401: "Invalid workspace access token.",
      403: "This feature isn’t enabled here.",
      404: "Payment or dispute unavailable. Refresh the workspace.",
      409: "Snapshot expired. Refresh the workspace.",
      429: "Request limit reached. Please try later.",
      502: "Razorpay sync failed. No partial data was loaded.",
      503: "Tom is unavailable. The resolution checklist is still available.",
    };
    throw new Error(messages[res.status] || "Unable to complete this request.");
  }
  return res.json();
}
let floating = false,
  handsFree = false,
  backgroundMic = false;
const workspaceTitle = document.title;
const dock = mountDock(toggleChat);
function toggleChat() {
  if (!selected) return;
  if (view() === "tom") {
    location.hash = "overview";
    return;
  }
  floating = !floating;
  drawChat();
  if (floating) $("#hideTom").focus({ preventScroll: true });
  else $("#tomToggle").focus({ preventScroll: true });
}
$("#hideTom").onclick = toggleChat;
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("#consent").open && !$("#tom").hidden)
    toggleChat();
});
function cancel() {
  generation++;
  controller?.abort();
  call?.stop();
  busy = false;
  if ($("#consent").open) $("#consent").close();
}
function reset() {
  cancel();
  clearTimeout(timer);
  threads.clear();
  reviewed.clear();
  ledger = selected = issue = null;
  floating = false;
  dock.show(false, false, false);
  dock.state("Tom", false);
  $("#boundary").textContent = "Read-only workspace";
  $("#messages").replaceChildren();
  $("#message").value = "";
  $("#context").replaceChildren();
  $("#questions").replaceChildren();
  $("#source").textContent = "";
  content.replaceChildren();
  $("#identity").replaceChildren();
  $("#refresh").hidden = true;
  search = filter = "";
  offset = 0;
}
function login(note = "") {
  access = "";
  reset();
  $("#return").hidden = $("#logout").hidden = true;
  $("#crumb").textContent = "Private workspace";
  content.innerHTML = `<form id="login" class="card"><h2>Sign in to your store</h2><p>Use the workspace access token from your administrator. Never enter a Razorpay API key.</p><input aria-label="Workspace access token" type="password" autocomplete="off" required pattern="[A-Za-z0-9_-]{32,128}" placeholder="Workspace access token"><button class="primary">Load transactions</button><p class="bad" role="alert">${esc(note)}</p></form>`;
  $("#login").onsubmit = (e) => {
    e.preventDefault();
    access = $("#login input").value;
    if (/^rzp_|^sk-/.test(access)) {
      login("Use only a workspace token.");
      return;
    }
    sync();
  };
}
async function sync(store) {
  if (loading) return;
  loading = true;
  reset();
  $("#logout").hidden = true;
  const token = generation;
  content.innerHTML =
    '<p role="status">Loading payments and matching disputes… This may take a minute.</p>';
  try {
    config ??= await api("config");
    if (token !== generation) return;
    $(".back").hidden = config.connected;
    if (config.connected && !access) {
      login();
      return;
    }
    if (!config.connected && !config.stores.some((x) => x.store === store))
      store = config.stores[0].store;
    const result = await api(
      "ledger" +
        (config.connected ? "" : "?store=" + encodeURIComponent(store)),
    );
    if (token !== generation) return;
    ledger = result;
    $("#logout").hidden = !config.connected;
    $("#refresh").hidden = false;
    if (config.connected) {
      $("#identity").innerHTML = `<strong>${esc(ledger.name)}</strong>`;
      timer = setTimeout(
        () => login("Session expired. Sign in again."),
        15 * 60000,
      );
    } else {
      $("#identity").innerHTML =
        `<select aria-label="Demo store" id="store">${config.stores.map((x) => `<option value="${x.store}" ${ledger.store === x.store ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>`;
      $("#store").onchange = (e) => {
        const next = e.target.value;
        history.replaceState(
          null,
          "",
          "?store=" + encodeURIComponent(next) + "#overview",
        );
        sync(next);
      };
    }
    $("#source").innerHTML = badge(
      { demo: "Synthetic demo", test: "Razorpay test", live: "Razorpay live" }[
        ledger.source
      ],
    );
    $("#boundary").textContent = "Snapshot · " + date(ledger.asOf, true);
    $("#rtc").hidden = !config.enhanced;
    selected =
      ledger.payments.find((p) => flagged(p) && open(p)) ||
      ledger.payments.find(flagged) ||
      ledger.payments[0];
    issue =
      selected?.disputes.find((d) => d.status === "open" && isCB(d)) ||
      selected?.disputes[0];
    render();
    drawChat();
  } catch (e) {
    if (token !== generation) return;
    if (config?.connected) login(e.message);
    else {
      content.innerHTML =
        '<p class="notice bad" role="alert">Could not load the workspace. Check your connection and retry.</p><button id="retry">Retry</button>';
      $("#retry").onclick = () => sync(store);
    }
  } finally {
    loading = false;
  }
}
const askLink = '<a class="button primary" href="#tom">Ask Tom →</a>';
function pick(p, d) {
  const resume = handsFree,
    background = backgroundMic;
  cancel();
  floating = false;
  selected = p;
  issue = d || p.disputes.find((x) => x.status === "open") || p.disputes[0];
  $("#message").value = "";
  drawChat();
  if (view() === "case") {
    render();
    window.scrollTo(0, 0);
  } else location.hash = "case";
  if (resume) start(false, true, background);
}
function caseHeader() {
  return title(
    value(selected),
    selected.id + " · " + date(selected.created, true),
    askLink,
  );
}
function details() {
  const p = selected,
    d = issue;
  const fields = `<article class="card"><h2>Payment details</h2>${row("Order", esc(p.order || "Unavailable"))}${row("Payment status", badge(p.status))}${row("Method", fmt(p.method))}${row("Refunded", money(p.refunded, p.currency))}
 ${p.refundInitiated ? '<p class="warn">Refund initiated. Confirm completion before taking further action.</p>' : ""}</article>`;
  if (!d)
    return (
      fields +
      '<article class="card"><h2>No linked dispute</h2><p>There is no dispute to contest in this snapshot. Refresh to check for new notices.</p></article>'
    );
  const plan = d.plan;
  const checks = reviewed.get(contextId()) || new Set();
  return `${p.disputes.length > 1 ? `<select id="choose" aria-label="Select dispute">${p.disputes.map((x, i) => `<option value="${i}" ${x === d ? "selected" : ""}>${esc(x.id)} · ${fmt(x.phase)}</option>`).join("")}</select>` : ""}
 <article class="card focus"><div class="spread"><h2>${fmt(d.phase)} · ${value(d)}</h2>${badge(d.status)}</div>
 <small>${esc(d.id)} · Opened ${date(d.created)}</small>
 <p class="copy">${esc(d.description)}</p>${row("Reported reason", fmt(d.reason))}
 <p class="${plan.expired ? "bad" : "warn"}">${esc(plan.timing)}</p>
 ${d.flags?.length ? `<details><summary>Additional review signals</summary><p>These do not establish the reason for the complaint.</p><ul>${d.flags.map((f) => `<li>${esc(f)}</li>`).join("")}</ul></details>` : ""}
 </article>
 <article class="card" id="items"><div class="spread"><h2>Evidence checklist</h2><small id="count">${checks.size} / ${plan.items.length} reviewed</small></div>
 <p>Mark items you have reviewed. Checks last only in this tab and don’t change the dispute.</p>
 ${plan.items.map((item, i) => `<label class="row"><span class="checkrow"><input type="checkbox" data-check="${i}" ${checks.has(i) ? "checked" : ""}>${esc(item.label)}</span>${badge(item.state.toLowerCase())}</label>`).join("")}
 ${d.files?.length ? `<p>Sample records · ${d.files.map(esc).join(", ")}</p>` : ""}</article>
 <article class="card"><h2>${plan.eligible ? "How to respond" : "What happens next"}</h2>
 <ol class="plan">${plan.next.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>
 <div class="actions">${plan.eligible ? '<button data-prompt="Draft a reply" class="primary">Draft with Tom</button>' : ""}
 <a href="https://razorpay.com/docs/payments/disputes/dashboard/" target="_blank" rel="noopener noreferrer">Razorpay’s guide ↗</a>
 ${config.connected ? '<a class="button" target="_blank" rel="noopener noreferrer" href="https://dashboard.razorpay.com/">Razorpay Dashboard ↗</a>' : ""}</div>
 <p>Only an authorized person can respond in Razorpay. This workspace cannot submit claims, issue refunds or release funds.</p></article>${fields}`;
}

function rows() {
  const cb = view() === "chargebacks";
  return ledger.payments
    .flatMap((p, index) => {
      const disputes = cb
        ? p.disputes.filter(isCB)
        : [p.disputes.find((d) => d.status === "open") || p.disputes[0]];
      return disputes.map((d) => ({ p, d, index }));
    })
    .filter(({ p, d }) => {
      const term = search.toLowerCase().trim();
      const matches = [
        p.id,
        p.order,
        p.method,
        p.status,
        ...p.disputes.flatMap((x) => [x.id, x.reason, x.description, x.phase]),
      ]
        .join(" ")
        .replaceAll("_", " ");
      return (
        (matches.toLowerCase().includes(term) ||
          [p.id, p.order, d?.id, d?.reason]
            .join(" ")
            .toLowerCase()
            .includes(term)) &&
        (!filter ||
          (cb
            ? d.status === filter
            : filter === "chargebacks"
              ? flagged(p)
              : filter === "other"
                ? p.disputes.length && !flagged(p)
                : filter === "clear"
                  ? !p.disputes.length
                  : p.status === filter))
      );
    })
    .sort((a, b) =>
      cb ? b.d.created - a.d.created : b.p.created - a.p.created,
    );
}
function table(overview = false) {
  const cb = view() === "chargebacks",
    all = rows();
  const visible = overview ? all.slice(0, 5) : all.slice(offset, offset + 10);
  return `<article class="card tablecard"><div class="spread"><h2>${overview ? "Recent transactions" : all.length + (cb ? " chargebacks" : " payments")}</h2>${overview ? '<a href="#transactions">View all →</a>' : "<small>Choose a row to review</small>"}</div>
 <div class="scroll"><table><thead><tr><th>${cb ? "Dispute" : "Payment"}</th><th>Amount</th><th>${cb ? "Reason" : "Method"}</th><th>Status</th><th>${cb ? "Respond by" : "Dispute"}</th></tr></thead><tbody>
 ${visible
   .map(
     ({
       p,
       d,
       index,
     }) => `<tr class="${p === selected && (!cb || d === issue) ? "selected" : ""}" data-pick="${index}" data-issue="${p.disputes.indexOf(d)}"><td><button class="link" aria-label="Review ${esc(cb ? d.id : p.id)}">${esc(cb ? d.id : p.id)}</button><small>${cb ? esc(p.id) : date(p.created)}</small></td><td>${value(cb ? d : p)}</td><td>${fmt(cb ? d.reason : p.method)}</td><td>${badge(cb ? d.status : p.status)}</td>
 <td>${cb ? (d.status === "open" ? (d.due ? date(d.due) : "Check notice") : "—") : d ? `<span class="warn">${fmt(flagged(p) ? "chargeback" : d.phase)}${p.disputes.length > 1 ? " +" + (p.disputes.length - 1) : ""}</span><small>${fmt(d.reason)}</small>` : '<span class="muted">None</span>'}</td></tr>`,
   )
   .join("")}</tbody></table></div>
 ${all.length ? "" : '<p class="notice">No matching records. Try another search or filter.</p>'}
 ${!overview && all.length > 10 ? `<div class="pager"><button id="prev" ${!offset ? "disabled" : ""}>← Previous</button><small>${offset + 1}–${offset + visible.length} of ${all.length}</small><button id="next" ${offset + 10 >= all.length ? "disabled" : ""}>Next →</button></div>` : ""}</article>`;
}
function listing(cb) {
  const filters = cb
    ? [
        ...new Set(
          ledger.payments.flatMap((p) =>
            p.disputes.filter(isCB).map((d) => d.status),
          ),
        ),
      ]
    : [
        "chargebacks",
        "other",
        "clear",
        ...new Set(ledger.payments.map((p) => p.status)),
      ];
  return (
    title(
      cb ? "Chargebacks" : "Transactions",
      cb
        ? "Only disputes in the chargeback phase. Other inquiries appear under Transactions."
        : "Payment status and dispute status are tracked separately.",
    ) +
    `<div class="filters"><input id="find" type="search" aria-label="Search records" placeholder="Search payment, order or reason"><select id="filter" aria-label="Filter records"><option value="">${cb ? "All states" : "All payments"}</option>${filters.map((k) => `<option value="${esc(k)}">${k === "other" ? "Other disputes" : k === "clear" ? "No dispute" : fmt(k)}</option>`).join("")}</select></div><div id="records">${table()}</div>`
  );
}
function overview() {
  const data = ledger.payments,
    flag = data.filter(flagged),
    pending = data
      .flatMap((p) => p.disputes)
      .filter((d) => d.status === "open");
  const d = pending.sort(
    (a, b) =>
      Number(isCB(b)) - Number(isCB(a)) ||
      (a.due || Infinity) - (b.due || Infinity),
  )[0];
  const first = d && data.find((p) => p.disputes.includes(d));
  const totals = new Map();
  for (const x of pending)
    totals.set(x.currency, (totals.get(x.currency) || 0) + x.amount);
  const total =
    Array.from(totals, ([code, n]) => money(n, code)).join(" · ") || "—";
  return (
    title(
      ledger.name,
      `${config.connected ? "Razorpay payments" : "Simulated Razorpay payments"} · ${date(ledger.asOf, true)}`,
      askLink,
    ) +
    `<div class="thirds">${stat("Payments", data.length, "All payment states")}${stat("Flagged", flag.length, "With chargebacks")}${stat("Open amount", total, pending.length + " open disputes")}</div>
 ${
   d
     ? `<article class="card focus"><div class="spread"><h2>${fmt(d.reason)}</h2>${badge(d.status)}</div>
 <small>${esc(d.id)} · ${value(d)} · ${fmt(d.phase)}</small><p>${esc(d.description)}</p>
 <div class="spread"><span class="warn">${d.due ? (d.plan.expired ? "Deadline passed · " : "Respond by ") + date(d.due, true) : "Check response window"}</span>
 <button class="primary" data-pick="${data.indexOf(first)}" data-issue="${first.disputes.indexOf(d)}">Review payment →</button></div></article>`
     : '<p class="notice">No open disputes in this snapshot.</p>'
 }
 ${table(true)}
 <p><small>${config.connected ? "Refresh for updated decisions and deadlines." : "Synthetic replay before the historical outcome. Dates are measured at the snapshot. No real payments are connected."}</small></p>`
  );
}
function render() {
  if (!ledger) return;
  const v = view();
  nav.forEach((a) =>
    a.hash === "#" + v
      ? a.setAttribute("aria-current", "page")
      : a.removeAttribute("aria-current"),
  );
  $("#crumb").textContent = nav.find((a) => a.hash === "#" + v).textContent;
  $(".layout").classList.toggle("chatwide", v === "tom");
  if (!selected) {
    content.innerHTML = title(
      ledger.name,
      "No payments were returned for this account.",
    );
    return;
  }
  content.innerHTML =
    v === "overview"
      ? overview()
      : v === "case"
        ? caseHeader() + details()
        : v === "tom"
          ? title(
              "Ask Tom",
              "Switch payments to start a separate conversation.",
            ) +
            `<article class="card"><h2>Payment in focus</h2><select id="pickPayment" aria-label="Select payment">${ledger.payments.map((p, i) => `<option value="${i}" ${p === selected ? "selected" : ""}>${esc(p.id)} · ${value(p)}</option>`).join("")}</select>
   ${row("Status", badge(selected.status))}${issue ? row("Reason", fmt(issue.reason)) + `<p>${esc(issue.description)}</p>` : "<p>No linked dispute.</p>"}
   <p><a href="#case">View full details →</a></p></article>
   <article class="card"><h2>What Tom can do</h2><p>Ask about the reported reason, evidence, response deadline, refund history or settlement checks. Try “What next?” for a follow-up. Enable hands-free mode and say “Hey Tom, summarize this week’s transactions.”</p><p>Tom uses a trained intent classifier and payment records. Verify guidance against your dispute notice. No money moves here.</p></article>`
          : listing(v === "chargebacks");
}

function thread() {
  const key = contextId();
  if (!threads.has(key)) {
    const introduction = issue
      ? `${issue.description} The ${value(issue)} ${issue.phase.replaceAll("_", " ")} is ${issue.status.replaceAll("_", " ")}. ${issue.plan.timing}`
      : `This ${value(selected)} payment is ${selected.status}. No dispute is linked in this snapshot.`;
    threads.set(key, {
      history: [
        {
          text: "I’m Tom, your AI assistant. " + introduction,
          source: "Payment summary",
        },
      ],
    });
  }
  return threads.get(key);
}
function add(text, source, type) {
  const t = thread();
  t.history.push({ text, source, type });
  if (t.history.length > 40) t.history.splice(1, 1);
  drawChat();
}
function drawChat() {
  if (!selected) return;
  const t = thread();
  dock.show(true, floating || view() === "tom", floating);
  $("#context").innerHTML =
    `${esc(selected.id)} · ${value(selected)}<small>${issue ? esc(issue.id) + " · " + fmt(issue.reason) : "No linked dispute"}</small>`;
  const log = $("#messages");
  log.innerHTML = $("#tom").hidden
    ? ""
    : t.history
        .map(
          (m) =>
            `<div class="bubble ${m.type || ""}">${m.source ? `<small>${esc(m.source)}</small>` : ""}${esc(m.text)}</div>`,
        )
        .join("") +
      (busy ? '<small role="status">Tom is checking the payment…</small>' : "");
  log.scrollTop = log.scrollHeight;
  const prompts = issue
    ? t.previous === "reason"
      ? ["What proof do I need?", "How do I contest this?", "When is it due?"]
      : t.previous === "evidence"
        ? ["How do I contest this?", "Draft a reply", "What if I refunded it?"]
        : t.previous === "contest"
          ? ["Draft a reply", "Will I get paid?", "What’s the deadline?"]
          : [
              "Why was it flagged?",
              "What is missing?",
              "How do I resolve this?",
            ]
    : ["Payment details", "How many chargebacks?", "When will I get paid?"];
  if (!t.previous) prompts.push("This week’s summary", "This month’s summary");
  $("#questions").innerHTML = prompts
    .map((q) => `<button data-prompt="${esc(q)}">${esc(q)}</button>`)
    .join("");
  const locked = !!call && !handsFree;
  $("#questions").hidden = !!call;
  document
    .querySelectorAll("[data-prompt]")
    .forEach((b) => (b.disabled = busy || locked));
  $("#ask button").disabled = busy || locked;
  $("#message").disabled = locked;
  $("#voice").disabled = busy;
  $("#wake").disabled = busy && !call;
}
async function ask(text, active = () => true) {
  if (!selected || busy || !text.trim()) return;
  if (
    text.length > 500 ||
    /(?:\d[ -]?){12,}|(?:cvv|otp|pin|password|secret)\s*[:=]?\s*\d+|rzp_(?:live|test)_|sk-[\w-]{15,}/i.test(
      text,
    )
  ) {
    add(
      "Please leave out sensitive details and keep questions under 500 characters.",
      "Privacy reminder",
      "error",
    );
    return;
  }
  const token = generation;
  const t = thread();
  busy = true;
  add(text, null, "me");
  controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    backgroundMic ? 90000 : 20000,
  );
  try {
    const reply = await api(
      "tom",
      { ...currentBody(), message: text, previous: t.previous || "" },
      controller.signal,
    );
    if (token !== generation || !active()) return;
    busy = false;
    t.previous = reply.intent || "";
    add(reply.text, "Tom · " + reply.source);
    return reply.text;
  } catch (e) {
    if (token === generation && active()) {
      busy = false;
      add(
        e.name === "AbortError"
          ? "Tom timed out. Please try again."
          : e.message,
        "Connection",
        "error",
      );
    }
  } finally {
    clearTimeout(timeout);
  }
}
function start(realtime, wake = false, background = false) {
  $("#consent").close();
  if (call || busy || !selected) return;
  handsFree = wake;
  backgroundMic = wake && background;
  $("#backgroundMic").checked = false;
  const ctx = currentBody();
  $("#voicebar").hidden = false;
  $("#tom").classList.add("calling");
  $("#voice").hidden = true;
  call = startConversation(
    {
      state: (label, text = "", speaking = false) => {
        if (backgroundMic)
          document.title = "● Tom · Background mic · Chargeback Sentinel";
        dock.state(label.startsWith("Starting") ? "Mic on" : label, true);
        $("#voiceState").textContent = label;
        $("#heard").textContent = text;
        $("#interrupt").hidden = !speaking;
      },
      ask,
      idle: () => !busy,
      transcript: (text) => add(text, "Tom · OpenAI Realtime"),
      exchange: (sdp) => api("voice", { ...ctx, sdp }),
      error: (note) => {
        call = null;
        handsFree = false;
        backgroundMic = false;
        document.title = workspaceTitle;
        dock.state(
          note && !note.startsWith("Call ended") ? "Mic off" : "Tom",
          false,
        );
        controller?.abort();
        busy = false;
        $("#voicebar").hidden = true;
        $("#tom").classList.remove("calling");
        $("#heard").textContent = "";
        $("#voice").hidden = false;
        if (note && selected) add(note, "Voice");
        drawChat();
      },
    },
    { realtime, handsFree: wake, background: backgroundMic },
  );
  drawChat();
}
function voiceOptions() {
  $("#backgroundMic").checked = false;
  $("#consent").showModal();
}
$("#voice").onclick = voiceOptions;
$("#wake").onclick = () => {
  if (call) call.stop("Call ended.");
  else if (!busy) voiceOptions();
};
$("#startWake").onclick = () => start(false, true, $("#backgroundMic").checked);
$("#startBrowser").onclick = () => start(false);
$("#startRtc").onclick = () => start(true);
$("#cancelVoice").onclick = () => $("#consent").close();
$("#end").onclick = () => call?.stop("Call ended.");
$("#interrupt").onclick = () => call?.interrupt();
$("#clearChat").onclick = () => {
  cancel();
  threads.delete(contextId());
  $("#message").value = "";
  drawChat();
};
$("#context").onclick = () => {
  location.hash = "case";
};
$("#ask").onsubmit = (e) => {
  e.preventDefault();
  const input = $("#message");
  if ((call && !handsFree) || busy || !input.value.trim()) return;
  const text = input.value.trim();
  input.value = "";
  ask(text);
  input.focus();
};
$("#message").onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $("#ask").requestSubmit();
  }
};
$("#refresh").onclick = () => sync(ledger?.store);
$("#logout").onclick = () => login();
document.addEventListener("click", (e) => {
  const record = e.target.closest("[data-pick]");
  if (record) {
    const p = ledger.payments[Number(record.dataset.pick)];
    pick(p, p.disputes[Number(record.dataset.issue)]);
  }
  const q = e.target.closest("[data-prompt]")?.dataset.prompt;
  if (q && (!call || handsFree) && !busy) {
    if (e.target.closest("#content")) location.hash = "tom";
    ask(q);
  }
  if (["prev", "next"].includes(e.target.id)) {
    offset += e.target.id === "next" ? 10 : -10;
    $("#records").innerHTML = table();
    $("#records").scrollIntoView({ block: "start" });
  }
});
content.addEventListener("input", (e) => {
  if (e.target.id === "find" || e.target.id === "filter") {
    search = $("#find").value;
    filter = $("#filter").value;
    offset = 0;
    $("#records").innerHTML = table();
  }
});
content.addEventListener("change", (e) => {
  if (e.target.id === "choose")
    pick(selected, selected.disputes[Number(e.target.value)]);
  if (e.target.id === "pickPayment") {
    const resume = handsFree,
      background = backgroundMic;
    cancel();
    selected = ledger.payments[Number(e.target.value)];
    issue = selected.disputes[0];
    $("#message").value = "";
    drawChat();
    render();
    if (resume) start(false, true, background);
  }
  if (e.target.hasAttribute("data-check")) {
    const set = reviewed.get(contextId()) || new Set();
    const k = Number(e.target.dataset.check);
    if (e.target.checked) set.add(k);
    else set.delete(k);
    reviewed.set(contextId(), set);
    $("#count").textContent =
      `${set.size} / ${issue.plan.items.length} reviewed`;
  }
});
window.addEventListener("hashchange", () => {
  floating = false;
  drawChat();
  search = filter = "";
  offset = 0;
  render();
  window.scrollTo(0, 0);
  if (view() === "tom" && !call) $("#message").focus({ preventScroll: true });
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && !backgroundMic)
    call?.stop("Call ended while the page was hidden.");
});
// A browser can report a capturing page as visible even after a tab switch.
window.addEventListener("blur", () => {
  if (!backgroundMic && call) {
    const currentCall = call;
    setTimeout(() => {
      if (currentCall === call && !document.hasFocus())
        call.stop("Call ended when the workspace lost focus.");
    }, 400);
  }
});
document.addEventListener("freeze", () =>
  call?.stop("Call ended while the browser suspended this tab."),
);
window.addEventListener("pagehide", () => {
  cancel();
  if (config?.connected) login();
});
sync(new URLSearchParams(location.search).get("store"));
