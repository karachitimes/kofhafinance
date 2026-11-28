/* =================================================================
   Command centre: one screen for management.
   Four questions: budget used, money coming in, money in the banks (and how much
   of it is reconciled), and the salary bill. Read only: every number comes from
   reports that already exist (rpt_dashboard, salary_trend, billing_measures,
   bank_match_status). Nothing here writes to the database.
================================================================= */
const EX = { key: "", pay: null, bill: null, bm: null, err: {} };

function exStill(){
  return document.documentElement.classList.contains("still") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
// bars grow one after another, lines draw left to right; switched off for "still" / reduced motion
function exAnim(step){
  if (exStill()) return false;
  return { duration: 650, easing: "easeOutQuart",
    delay: (c) => (c.type === "data" && c.mode === "default") ? c.dataIndex * (step || 45) + c.datasetIndex * 90 : 0 };
}
function exShort(s){
  let t = String(s || "").replace(/[:\s]*\d{4,}\s*$/, "").replace(/\s*Account$/i, "").replace(/\s*\(.*?\)\s*/g, " ").trim();
  if (t && t === t.toUpperCase() && t.length > 4) t = t.charAt(0) + t.slice(1).toLowerCase();   // "DEVELOPMENT CESS FUND" -> "Development cess fund"
  return t || String(s || "");
}
// a colour token with transparency (tokens are #RRGGBB)
function exAlpha(c, a){ return /^#[0-9a-f]{6}$/i.test(c) ? c + Math.round(a * 255).toString(16).padStart(2, "0") : c; }
function exMon(m){ const d = new Date(String(m).slice(0, 7) + "-01T00:00:00"); return isNaN(d) ? String(m) : d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }); }
function exAxisMoney(v){
  if (S.unit !== "M") return nfR.format(v);
  const m = v / 1e6; return (Math.abs(m) < 10 && m % 1 !== 0 ? m.toFixed(1) : nfR.format(m)) + " M";
}
function exTip(){
  return { backgroundColor: css("--side"), titleColor: css("--side-ink"), bodyColor: css("--side-ink"), padding: 12, cornerRadius: 10,
    boxPadding: 4, usePointStyle: true, titleFont: { weight: "700" } };
}
function exMsg(id, text){ const el = $(id); if (el) { el.textContent = text; el.classList.toggle("hidden", !text); } }

/* ---------- extra data (cached per period; the main figures come from S.data) ---------- */
// match counts per bank for the period, read from the "Bank & GL side by side" report note:
// "Bank lines in the period: 3 cleared, 5 confirmed, 90 auto, 12 proposed, 1 not matched"
function exParseRecon(r){
  const t = (r && r.notes || []).find(x => /Bank lines in the period/.test(String(x || ""))) || "";
  const n = (w) => { const m = String(t).match(new RegExp("(\\d+) " + w)); return m ? Number(m[1]) : 0; };
  return { cleared: n("cleared"), confirmed: n("confirmed"), auto: n("auto"), proposed: n("proposed"), open: n("not matched") };
}
async function exLoad(){
  const f = fyObj(); if (!f || !S.data) return;
  const key = [S.fy, S.from, S.to].join("|");
  if (key === EX.key) return;
  EX.key = key; EX.err = {}; EX.pay = EX.bill = EX.bm = null;
  const [pay, bill, st] = await Promise.allSettled([
    rpc("rpt_run_report", { p_id: "salary_trend", p_params: { from: f.start, to: S.to, fy: S.fy } }),
    rpc("rpt_run_report", { p_id: "billing_measures", p_params: { from: S.from, to: S.to, fy: S.fy } }),
    rpc("bank_match_status")
  ]);
  if (key !== EX.key) return;   // the period changed while loading
  EX.pay  = pay.status  === "fulfilled" ? (pay.value.rows || []) : null;  if (!EX.pay)  EX.err.pay  = pay.reason && pay.reason.message;
  EX.bill = bill.status === "fulfilled" ? (bill.value.rows || []) : null; if (!EX.bill) EX.err.bill = bill.reason && bill.reason.message;
  if (st.status !== "fulfilled") { EX.err.bm = st.reason && st.reason.message; return; }
  // banks that have a statement (matching has run on them)
  const accts = (st.value || []).map(x => ({ acct: String(x.account), finished: x.finished, status: x.status }));
  const res = await Promise.allSettled(accts.map(a => rpc("rpt_run_report", { p_id: "bank_gl_side", p_params: { bank: a.acct, from: S.from, to: S.to, fy: S.fy, view: "side" } })));
  if (key !== EX.key) return;
  EX.bm = accts.map((a, i) => {
    const name = ((S.data.banks || []).find(b => String(b.account).includes(a.acct)) || {}).account || a.acct;
    return res[i].status === "fulfilled" ? { ...a, name, ...exParseRecon(res[i].value) } : { ...a, name, failed: true };
  });
}
function exMeasure(name){
  const r = (EX.bill || []).find(x => String(x.measure || "").toLowerCase() === name.toLowerCase());
  return r && r.value !== null && r.value !== undefined ? Number(r.value) : null;
}
function exReconTotals(x){ const m = x.cleared + x.confirmed + x.auto; return { m, all: m + x.proposed + x.open }; }

/* ---------- render ---------- */
async function renderExec(){
  if (!S.data) return;
  const k = S.data.kpi || {}, b = S.data.balances || {}, ms = S.data.monthly || [];
  const bud = (S.data.budget || []).filter(x => Number(x.budget) || Number(x.actual));
  const tBud = bud.reduce((a, x) => a + Number(x.budget || 0), 0), tRel = bud.reduce((a, x) => a + Number(x.released || 0), 0),
        tAct = bud.reduce((a, x) => a + Number(x.actual || 0), 0);
  $("exPeriod").textContent = $("periodText").textContent || "";

  // first paint: what is already loaded, then the extra reports
  exFigures(k, b, ms, tBud, tRel, tAct);
  exBudget(bud, tBud, tRel, tAct);
  exRevenue(ms);
  exBanks();
  try { await exLoad(); } catch(e) { /* each part shows its own message */ }
  if (S.tab !== "exec") return;
  exFigures(k, b, ms, tBud, tRel, tAct);
  exPayroll();
  exRecon();
  exCollections();
}

function exFigures(k, b, ms, tBud, tRel, tAct){
  const pay = EX.pay || [], last = pay[pay.length - 1], prev = pay[pay.length - 2];
  const bm = (EX.bm || []).filter(x => !x.failed);
  const bLines = bm.reduce((a, x) => a + exReconTotals(x).all, 0), bMatched = bm.reduce((a, x) => a + exReconTotals(x).m, 0),
        bProp = bm.reduce((a, x) => a + x.proposed, 0);
  $("exFigures").innerHTML =
    figure(tBud && tAct > tBud ? "spend" : "income", "Budget used", tAct,
      tBud ? `<b>${pct(tAct / tBud)}</b> of budget ${money(tBud)} · ${tRel ? pct(tAct / tRel) + " of released" : "nothing released"}` : "No budget for this year", "target") +
    figure("income", "Own-source revenue", k.own_source, cmpLine(k.own_source, (S.data.kpi_py || {}).own_source), "up", ms.map(x => x.own_source)) +
    figure("bal", "Cash and bank at " + fmtDate(S.data.period.to), b.cash_bank,
      b.months_covered ? `Covers ${Number(b.months_covered).toFixed(1)} months of spending` : "", "bank") +
    figure("spend", last ? "Salary bill " + exMon(last.month) : "Salary bill", last ? last.gross : 0,
      last ? `${nfR.format(last.employees || 0)} employees${prev ? " · " + (Number(last.gross) >= Number(prev.gross) ? "▲ " : "▼ ") + money(Math.abs(last.gross - prev.gross)) + " on " + exMon(prev.month) : ""}` : (EX.err.pay ? "No payroll access for this login" : "Loading…"),
      "wallet", pay.map(x => x.gross)) +
    figure("bal", "Bank lines matched", bMatched,
      bLines ? `<b>${pct(bMatched / bLines)}</b> of ${nfR.format(bLines)} lines in the period · ${nfR.format(bProp)} waiting` : (EX.bm ? "No statement lines in the period" : (EX.err.bm ? "Matching status not available" : "Loading…")), "shield", null, "count");
  countUp("#exFigures");
}

function exBudget(bud, tBud, tRel, tAct){
  const top = [...bud].sort((a, c) => Number(c.budget || 0) - Number(a.budget || 0)).slice(0, 10);
  exMsg("exBudNote", bud.length > top.length ? `Largest ${top.length} of ${bud.length} functions by budget. Full list: Budget against actual.` : "");
  $("exBudSum").innerHTML = tBud ? `<span><i class="sw track"></i>Budget ${money(tBud)}</span><span><i class="sw rel"></i>Released ${money(tRel)}</span><span><i class="sw act"></i>Spent ${money(tAct)}</span>` : "";
  $("exBudWrap").style.height = Math.max(220, top.length * 38 + 40) + "px";
  drawChart("exBudget", {
    type: "bar",
    data: { labels: top.map(x => x.function_id),
      datasets: [
        { label: "Budget", data: top.map(x => x.budget), backgroundColor: css("--bg2"), borderRadius: 7, barPercentage: .92, categoryPercentage: .9, grouped: false, order: 3 },
        { label: "Released", data: top.map(x => x.released), backgroundColor: exAlpha(css("--accent"), .28), borderColor: css("--accent"), borderWidth: { right: 2 }, borderSkipped: false, borderRadius: 6, barPercentage: .62, categoryPercentage: .9, grouped: false, order: 2 },
        { label: "Spent", data: top.map(x => x.actual), backgroundColor: top.map(x => Number(x.actual) > Number(x.released || 0) ? css("--bad") : css("--income")), borderRadius: 5, barPercentage: .3, categoryPercentage: .9, grouped: false, order: 1 }
      ] },
    options: { responsive: true, maintainAspectRatio: false, indexAxis: "y", animation: exAnim(55),
      plugins: { legend: { display: false },
        tooltip: { ...exTip(), callbacks: {
          title: (c) => { const x = top[c[0].dataIndex]; return `${x.function_id}  ${x.func_name}`; },
          label: (c) => `${c.dataset.label}: ${money(c.raw, { rs: true })}`,
          afterBody: (c) => { const x = top[c[0].dataIndex]; const u = Number(x.budget) ? Number(x.actual) / Number(x.budget) : null;
            return [`Used ${u === null ? "–" : pct(u)} of budget`, Number(x.actual) > Number(x.released || 0) ? "Spent more than released" : `Left: ${money(x.available, { rs: true })}`]; } } } },
      scales: { x: { ticks: { color: css("--muted"), callback: exAxisMoney }, grid: { color: css("--line") } },
                y: { ticks: { color: css("--ink"), font: { weight: "600" } }, grid: { display: false } } } }
  });
}

function exRevenue(ms){
  drawChart("exRevenue", {
    data: { labels: ms.map(x => exMon(x.month)),
      datasets: [
        { type: "bar", label: "Own-source revenue", data: ms.map(x => x.own_source), backgroundColor: css("--income"), borderRadius: 6, maxBarThickness: 26, stack: "in", order: 2 },
        { type: "bar", label: "Federal grant", data: ms.map(x => x.grant), backgroundColor: css("--gold"), borderRadius: 6, maxBarThickness: 26, stack: "in", order: 2 },
        { type: "line", label: "Expenditure", data: ms.map(x => x.expenditure), borderColor: css("--spend"), backgroundColor: css("--spend"), borderWidth: 2.5,
          tension: .35, pointRadius: 3, pointHoverRadius: 6, order: 1 }
      ] },
    options: { responsive: true, maintainAspectRatio: false, animation: exAnim(70), interaction: { mode: "index", intersect: false },
      plugins: { legend: { position: "bottom", labels: { color: css("--ink"), boxWidth: 10, usePointStyle: true, pointStyle: "circle" } },
        tooltip: { ...exTip(), callbacks: { label: (c) => `${c.dataset.label}: ${money(c.raw, { rs: true })}`,
          footer: (c) => { const i = c[0].dataIndex, m = ms[i]; return m ? `Income ${money(m.income, { rs: true })}` : ""; } } } },
      scales: { x: { stacked: true, ticks: { color: css("--muted") }, grid: { display: false } },
                y: { stacked: true, ticks: { color: css("--muted"), callback: exAxisMoney }, grid: { color: css("--line") } } } }
  });
}

function exCollections(){
  const u = S.data.utility || [], sum = (c) => u.filter(x => x.code === c).reduce((a, x) => a + Number(x.amount || 0), 0);
  const coll = sum("POWER_COLLECTION") + sum("WATER_COLLECTION");
  const tile = (lbl, v, sub) => `<div class="ex-tile"><span>${esc(lbl)}</span><b>${v}</b><small>${esc(sub || "")}</small></div>`;
  if (!EX.bill) { $("exColl").innerHTML = tile("Power + water collected", money(coll), "into the RM account") +
    `<p class="note">${esc(EX.err.bill ? "Billing figures could not be loaded: " + EX.err.bill : "Loading billing…")}</p>`; return; }
  const billed = exMeasure("Amount Billed"), lps = exMeasure("Surcharge Billed"), n = exMeasure("Bills Issued");
  $("exColl").innerHTML =
    tile("Billed in the period", money(billed || 0), n ? nfR.format(n) + " bills" : "") +
    tile("Surcharge (LPS) billed", money(lps || 0), billed ? pct((lps || 0) / billed) + " of billed" : "") +
    tile("Power + water collected", money(coll), "into the RM account");
}

function exBanks(){
  const banks = (S.data.banks || []).filter(x => Math.round(Number(x.balance) || 0) !== 0).sort((a, c) => Number(c.balance) - Number(a.balance));
  $("exBankWrap").style.height = Math.max(200, banks.length * 34 + 40) + "px";
  drawChart("exBanks", {
    type: "bar",
    data: { labels: banks.map(x => exShort(x.account)),
      datasets: [{ label: "Balance", data: banks.map(x => x.balance), backgroundColor: banks.map(x => Number(x.balance) < 0 ? css("--bad") : css("--bal")), borderRadius: 6, maxBarThickness: 20 }] },
    options: { responsive: true, maintainAspectRatio: false, indexAxis: "y", animation: exAnim(60),
      plugins: { legend: { display: false }, tooltip: { ...exTip(), callbacks: { title: (c) => banks[c[0].dataIndex].account, label: (c) => `Balance: ${money(c.raw, { rs: true })}` } } },
      scales: { x: { ticks: { color: css("--muted"), callback: exAxisMoney }, grid: { color: css("--line") } }, y: { ticks: { color: css("--ink") }, grid: { display: false } } } }
  });
}

function exRecon(){
  if (!EX.bm) { $("exRecon").innerHTML = `<li class="note">${esc(EX.err.bm || "Loading…")}</li>`; return; }
  const list = EX.bm.filter(x => !x.failed && exReconTotals(x).all > 0);
  if (!list.length) { $("exRecon").innerHTML = `<li class="note">No bank statement lines in this period.</li>`; return; }
  $("exRecon").innerHTML = list.map(x => {
    const t = exReconTotals(x), w = (v) => (v / t.all * 100).toFixed(1);
    const when = x.finished ? new Date(x.finished).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";
    return `<li><div class="ex-rt"><b title="${esc(x.name)}">${esc(exShort(x.name))}</b><span>${pct(t.m / t.all)}</span></div>
      <div class="ex-bar" role="img" aria-label="${t.m} matched, ${x.proposed} waiting, ${x.open} not matched of ${t.all}">
        <i class="ok" data-w="${w(t.m)}"></i><i class="mid" data-w="${w(x.proposed)}"></i><i class="low" data-w="${w(x.open)}"></i></div>
      <small>${nfR.format(t.m)} matched · ${nfR.format(x.proposed)} waiting for Confirm · ${nfR.format(x.open)} not matched${when ? " · last run " + when : ""}</small></li>`;
  }).join("") + `<li class="ex-key"><span><i class="ok"></i>Matched (cleared, confirmed, auto)</span><span><i class="mid"></i>Proposed</span><span><i class="low"></i>Not matched</span></li>`;
  // segments grow after they are in the page (CSS transition on width)
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll("#exRecon .ex-bar i").forEach(i => { i.style.width = i.dataset.w + "%"; })));
}

function exPayroll(){
  const pay = EX.pay || [];
  if (!EX.pay) { exMsg("exPayNote", EX.err.pay ? "Salary figures need payroll access for this login." : "Loading…"); return; }
  exMsg("exPayNote", pay.length ? "" : "No salary register pushed for this year yet.");
  const ctx = $("exPayroll").getContext("2d"), h = $("exPayroll").parentElement.clientHeight || 260;
  const grad = ctx.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, css("--accent-soft")); grad.addColorStop(1, "rgba(0,0,0,0)");
  drawChart("exPayroll", {
    data: { labels: pay.map(x => exMon(x.month)),
      datasets: [
        { type: "line", label: "Gross pay", data: pay.map(x => x.gross), borderColor: css("--accent"), backgroundColor: grad, fill: true, tension: .35, borderWidth: 2.5, pointRadius: 3, pointHoverRadius: 6, yAxisID: "y" },
        { type: "line", label: "Net paid", data: pay.map(x => x.net), borderColor: css("--good"), borderDash: [6, 4], tension: .35, borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, yAxisID: "y" },
        { type: "bar", label: "Employees", data: pay.map(x => x.employees), backgroundColor: exAlpha(css("--muted"), .25), borderRadius: 4, maxBarThickness: 12, yAxisID: "y2", order: 3 }
      ] },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
      animation: exStill() ? false : { duration: 900, easing: "easeOutCubic" },
      plugins: { legend: { position: "bottom", labels: { color: css("--ink"), boxWidth: 10, usePointStyle: true, pointStyle: "circle" } },
        tooltip: { ...exTip(), callbacks: { label: (c) => c.dataset.yAxisID === "y2" ? `Employees: ${nfR.format(c.raw)}` : `${c.dataset.label}: ${money(c.raw, { rs: true })}`,
          footer: (c) => { const x = pay[c[0].dataIndex]; return x ? `Deductions ${money(x.deductions, { rs: true })}` : ""; } } } },
      scales: { x: { ticks: { color: css("--muted") }, grid: { display: false } },
                y: { ticks: { color: css("--muted"), callback: exAxisMoney }, grid: { color: css("--line") } },
                y2: { position: "right", beginAtZero: true, suggestedMax: Math.max(1, ...pay.map(x => Number(x.employees) || 0)) * 3,
                      title: { display: true, text: "Employees", color: css("--muted") }, ticks: { color: css("--muted"), precision: 0 }, grid: { display: false } } } }
  });
}

// charts follow theme / accent changes: redraw when the page's colours change
new MutationObserver(() => { if (S.tab === "exec" && S.data) renderExec(); })
  .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-accent"] });
