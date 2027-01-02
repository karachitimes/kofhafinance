/* =================================================================
   Report plus: one upgrade for every report in the Report library (all 88 run through runReport).
   - Search box: filters the rows of the table as you type.
   - Sort: click a column heading (only reports without section / total rows, so totals stay right).
   - Bars: a quiet bar behind each amount, its length against the largest amount in the column.
   - Chart: Apache ECharts (animated, tooltips, bar / line / donut); the report's own chart, or one
     worked out from its columns when it has none.
   - Excel: a real .xlsx (numbers stay numbers) made with SheetJS.
   ECharts and SheetJS load only when first used. Nothing here changes a figure or calls the database.
================================================================= */
const RP = { sortKey: null, sortDir: 1, kind: "auto", chartOn: false, bars: true, ec: null, lib: {} };
try { Object.assign(RP, JSON.parse(localStorage.getItem("kofha.rp") || "{}"), { sortKey: null, ec: null, lib: {} }); } catch (_) {}
const rpSave = () => { try { localStorage.setItem("kofha.rp", JSON.stringify({ kind: RP.kind, chartOn: RP.chartOn, bars: RP.bars })); } catch (_) {} };
function rpLoad(src, test){
  if (test()) return Promise.resolve();
  if (!RP.lib[src]) RP.lib[src] = new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => { delete RP.lib[src]; no(new Error("Could not load " + src.split("/").pop() + " (no internet?)")); }; document.head.appendChild(s); });
  return RP.lib[src];
}
const RP_EC = "https://cdn.jsdelivr.net/npm/echarts@5.5.1/dist/echarts.min.js";
const RP_XL = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
const rpNum = (t) => ["money", "auto", "number", "count", "pct"].includes(t);
const rpType = (c, x) => c.type === "auto" ? ((x && x._fmt) || "money") : c.type;

/* ---------- toolbar (built once, above the table) ---------- */
(function rpBar(){
  const tbl = $("rlTable"); if (!tbl) return;
  const bar = document.createElement("div"); bar.className = "rp-bar"; bar.id = "rpBar";
  bar.innerHTML = `<label class="rp-search"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
      <input type="search" id="rpQ" placeholder="Search this report" aria-label="Search this report"></label>
    <span class="rp-count" id="rpCount" aria-live="polite"></span><span class="grow"></span>
    <div class="seg" id="rpKind" role="group" aria-label="Chart type">
      <button type="button" data-v="auto">Auto</button><button type="button" data-v="bar">Bars</button><button type="button" data-v="line">Line</button><button type="button" data-v="donut">Donut</button></div>
    <button type="button" class="btn ghost" id="rpChart" aria-pressed="false">Chart</button>
    <button type="button" class="btn ghost" id="rpBars" aria-pressed="true">Bars in table</button>
    <button type="button" class="btn" id="rpXlsx">Excel (.xlsx)</button>`;
  tbl.parentElement.parentElement.insertBefore(bar, tbl.parentElement);
  const box = document.createElement("div"); box.className = "card detail rp-chart hidden"; box.id = "rpChartBox";
  box.innerHTML = `<div class="rp-ch-head"><h3 id="rpChartTitle">Chart</h3><p class="note" id="rpChartNote"></p></div><div id="rpEc" class="rp-ec"></div>`;
  bar.parentElement.insertBefore(box, bar);
  const sync = () => {
    $("rpChart").setAttribute("aria-pressed", String(RP.chartOn)); $("rpBars").setAttribute("aria-pressed", String(RP.bars));
    $("rpKind").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === RP.kind)));
    $("rpKind").classList.toggle("hidden", !RP.chartOn);
  };
  $("rpQ").addEventListener("input", rpFilter);
  $("rpChart").addEventListener("click", () => { RP.chartOn = !RP.chartOn; rpSave(); sync(); rpChart(); });
  $("rpKind").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; RP.kind = b.dataset.v; rpSave(); sync(); rpChart(); });
  $("rpBars").addEventListener("click", () => { RP.bars = !RP.bars; rpSave(); sync(); rpDecorate(); });
  $("rpXlsx").addEventListener("click", rpXlsx);
  sync();
})();

/* ---------- after every run ---------- */
const rpRunReport0 = runReport;
runReport = async function(){
  RP.sortKey = null;
  await rpRunReport0();
  const q = $("rpQ"); if (q) q.value = "";
  rpDecorate(); rpChart();
};

function rpPart(){ const d = RL.last; return d ? reportParts(d)[0] : null; }
// plain rows = data lines (not headings, totals or sub-totals): only they are sorted, filtered and charted
const rpPlain = (x) => !x._style;

/* table: sort arrows, number bars, count */
function rpDecorate(){
  const pt = rpPart(), tbl = $("rlTable"); if (!pt || !tbl) return;
  const cols = pt.columns || [], rows = pt.rows || [];
  const grouped = cols.some(c => c.group), styled = rows.some(x => x._style);
  // sortable headings (single header row, no section rows)
  const ths = tbl.querySelectorAll("thead tr:first-child th");
  if (!grouped && ths.length === cols.length) ths.forEach((th, j) => {
    const c = cols[j]; th.classList.toggle("rp-sort", !styled); th.removeAttribute("aria-sort");
    if (styled) { th.title = "This report has sections and totals: kept in the report's own order"; return; }
    th.tabIndex = 0; th.title = "Sort by " + String(c.label).replace(/\n/g, " ");
    if (RP.sortKey === c.key) th.setAttribute("aria-sort", RP.sortDir > 0 ? "ascending" : "descending");
    th.onclick = () => rpSort(c); th.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); rpSort(c); } };
  });
  // bars behind amounts
  tbl.querySelectorAll("td.rp-bar-cell").forEach(td => { td.classList.remove("rp-bar-cell"); td.style.removeProperty("--rp-w"); });
  if (RP.bars) cols.forEach((c, j) => {
    if (j === 0 || !["money", "auto", "number"].includes(c.type)) return;   // amounts only (not counts or %)
    const vals = rows.filter(rpPlain).map(x => Math.abs(Number(x[c.key]) || 0)), max = Math.max(0, ...vals);
    if (!max) return;
    tbl.querySelectorAll("tbody tr").forEach(tr => {
      const x = rows[+tr.dataset.i]; if (!x || !rpPlain(x)) return;
      const td = tr.children[j], v = Math.abs(Number(x[c.key]) || 0); if (!td || !v) return;
      td.classList.add("rp-bar-cell"); td.style.setProperty("--rp-w", (v / max * 100).toFixed(1) + "%");
      td.classList.toggle("rp-neg", Number(x[c.key]) < 0);
    });
  });
  rpFilter();
}
function rpSort(c){
  const pt = rpPart(); if (!pt) return;
  RP.sortDir = RP.sortKey === c.key ? -RP.sortDir : (rpNum(c.type) ? -1 : 1); RP.sortKey = c.key;
  const tbody = $("rlTable").querySelector("tbody"), trs = [...tbody.children], rows = pt.rows || [];
  const val = (tr) => { const x = rows[+tr.dataset.i] || {}, v = x[c.key]; return rpNum(rpType(c, x)) ? (Number(v) || 0) : String(v ?? "").toLowerCase(); };
  trs.sort((a, b) => { const p = val(a), q = val(b); return (p > q ? 1 : p < q ? -1 : 0) * RP.sortDir; }).forEach(tr => tbody.appendChild(tr));
  rpDecorate();
}
function rpFilter(){
  const q = ($("rpQ") && $("rpQ").value || "").trim().toLowerCase(), pt = rpPart(); if (!pt) return;
  const rows = pt.rows || [], trs = $("rlTable").querySelectorAll("tbody tr");
  let shown = 0, total = 0;
  // one document over several lines (S.No only on the first line): the search shows or hides the whole document
  const own = RL.last && RL.last.no_sno && rows.some(x => x.sno), grp = {}; let g = -1;
  if (own) trs.forEach(tr => { const i = +tr.dataset.i, x = rows[i]; if (!x || !rpPlain(x)) return; if (x.sno) g = i; tr.dataset.g = g; grp[g] = (grp[g] || "") + " " + tr.textContent.toLowerCase(); });
  trs.forEach(tr => { const x = rows[+tr.dataset.i]; if (!x) return;
    if (!rpPlain(x)) { tr.classList.toggle("hidden", !!q); return; }       // headings and totals hide while searching
    total++; const hit = !q || (own ? grp[tr.dataset.g] || "" : tr.textContent.toLowerCase()).includes(q); tr.classList.toggle("hidden", !hit); if (hit) shown++; });
  $("rpCount").textContent = q ? `${shown} of ${total} lines` : (total ? `${total} lines` : "");
}

/* ---------- chart (ECharts) ---------- */
function rpSeries(d, pt){
  const cols = pt.columns || [], rows = (pt.rows || []), ch = d.chart;
  const label = (k) => String((cols.find(c => c.key === k) || {}).label || k).replace(/\n/g, " ");
  if (ch && ch.rows_as_series) {               // month columns, one line per row
    const ks = ch.month_keys || [];
    return { cats: ks.map(k => new Date(k + "-01T00:00:00").toLocaleDateString("en-GB", { month: "short", year: "2-digit" })),
      series: ch.rows_as_series.map(l => { const r = rows.find(x => x.line === l) || {}; return { name: l, data: ks.map(k => Number(r[k] || 0)) }; }), kind: ch.type || "line" };
  }
  let lab, ser, rs = rows.filter(rpPlain);
  if (ch && (ch.series || []).length) { lab = ch.label; ser = ch.series;
    rs = rows.filter(x => (!ch.exclude_styled || !x._style) && (!ch.only_indented || x._indent)); }
  else {                                         // worked out: first text column, up to 3 amount columns
    const tcol = cols.find(c => c.type === "text" || c.type === "date") || cols[0];
    lab = tcol && tcol.key;
    const pick = (ts) => cols.filter(c => c.key !== lab && ts.includes(c.type)).slice(0, 3).map(c => c.key);
    ser = pick(["money", "auto"]); if (!ser.length) ser = pick(["number", "count"]);   // amounts first; counts only when there are no amounts
  }
  if (!lab || !ser.length || !rs.length) return null;
  const first = ser[0], monthLike = rs.every(x => /^\d{4}-\d{2}/.test(String(x[lab] ?? "")));
  if (!monthLike && rs.length > 15) rs = [...rs].sort((a, b) => Math.abs(Number(b[first] || 0)) - Math.abs(Number(a[first] || 0))).slice(0, (ch && ch.top) || 15);
  const cat = (x) => { const s = String(x[lab] ?? ""); return /^\d{4}-\d{2}(-\d{2})?$/.test(s) ? new Date(s.slice(0, 7) + "-01T00:00:00").toLocaleDateString("en-GB", { month: "short", year: "2-digit" }) : (s.length > 28 ? s.slice(0, 26) + "…" : s); };
  return { cats: rs.map(cat), series: ser.map(k => ({ name: label(k), data: rs.map(x => Number(x[k] || 0)) })),
    kind: monthLike ? "line" : (ch && ch.type) || "bar", stacked: !!(ch && ch.stacked), worked: !ch, monthLike };
}
async function rpChart(){
  const box = $("rpChartBox"), d = RL.last; if (!box) return;
  if (!RP.chartOn || !d) { box.classList.add("hidden"); if (RP.ec) { RP.ec.dispose(); RP.ec = null; } return; }
  $("rlChartWrap").classList.add("hidden");      // the old canvas chart gives way to this one
  const s = rpSeries(d, reportParts(d)[0]);
  box.classList.remove("hidden");
  if (!s) { $("rpEc").innerHTML = `<p class="note">This report has no amounts to draw.</p>`; $("rpChartNote").textContent = ""; return; }
  try { await rpLoad(RP_EC, () => window.echarts); } catch (e) { $("rpEc").innerHTML = `<p class="note">${esc(e.message)}</p>`; return; }
  if (RP.ec) RP.ec.dispose(); $("rpEc").innerHTML = "";
  let kind = RP.kind === "auto" ? s.kind : RP.kind;
  if (kind === "donut" && s.series.length > 1) kind = "bar";   // a donut shows one series
  const still = document.documentElement.classList.contains("still") || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pal = [css("--accent"), css("--spend"), css("--bal"), css("--income"), css("--gold"), css("--bad")];
  const ink = css("--ink"), mut = css("--muted"), line = css("--line");
  const fmt = (v) => money(v, { rs: true });
  const axisFmt = (v) => S.unit === "M" ? (Math.abs(v) >= 1e6 ? nfR.format(v / 1e6) + " M" : nfR.format(v)) : nfR.format(v);
  const many = s.cats.length > 8 && kind === "bar";            // long lists read better as horizontal bars
  const base = { color: pal, animation: !still, animationDuration: 700, animationEasing: "cubicOut",
    animationDelay: (i) => i * 35, textStyle: { fontFamily: getComputedStyle(document.body).fontFamily, color: ink },
    tooltip: { trigger: kind === "donut" ? "item" : "axis", backgroundColor: css("--side"), borderWidth: 0, textStyle: { color: "#fff" },
      valueFormatter: fmt, axisPointer: { type: kind === "line" ? "line" : "shadow" } },
    legend: { show: s.series.length > 1 || kind === "donut", bottom: 0, icon: "circle", textStyle: { color: ink } },
    grid: { left: 12, right: 24, top: 16, bottom: s.series.length > 1 ? 40 : 16, containLabel: true } };
  let opt;
  if (kind === "donut") {
    const one = s.series[0];
    opt = { ...base, series: [{ type: "pie", radius: ["48%", "74%"], center: ["50%", "46%"], itemStyle: { borderRadius: 8, borderColor: css("--surface"), borderWidth: 2 },
      label: { color: ink, formatter: "{b}\n{d}%" }, data: s.cats.map((c, i) => ({ name: c, value: Math.abs(one.data[i]) })) }] };
  } else {
    const cat = { type: "category", data: s.cats, axisLabel: { color: mut, interval: 0, hideOverlap: true }, axisLine: { lineStyle: { color: line } }, axisTick: { show: false } };
    const val = { type: "value", axisLabel: { color: mut, formatter: axisFmt }, splitLine: { lineStyle: { color: line } } };
    opt = { ...base, xAxis: many ? val : cat, yAxis: many ? { ...cat, inverse: true } : val,
      series: s.series.map((x, i) => kind === "line"
        ? { name: x.name, type: "line", data: x.data, smooth: true, symbolSize: 7, lineStyle: { width: 2.5 },
            areaStyle: s.series.length === 1 ? { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: pal[i] + "55" }, { offset: 1, color: pal[i] + "00" }]) } : undefined }
        : { name: x.name, type: "bar", data: x.data, stack: s.stacked ? "s" : undefined, barMaxWidth: 26, itemStyle: { borderRadius: many ? [0, 6, 6, 0] : [6, 6, 0, 0] },
            emphasis: { focus: "series" } }) };
  }
  $("rpEc").style.height = (many ? Math.max(260, s.cats.length * 30 + 60) : 320) + "px";
  RP.ec = echarts.init($("rpEc"), null, { renderer: "svg" }); RP.ec.setOption(opt);
  $("rpChartTitle").textContent = d.title || "Chart";
  $("rpChartNote").textContent = (s.worked ? "Drawn from the table's columns" : "The report's own chart") + (s.cats.length >= 15 && !s.monthLike ? " · largest 15 lines" : "") + ". Hover for amounts.";
}
window.addEventListener("resize", () => { if (RP.ec) RP.ec.resize(); });
new MutationObserver(() => { if (S.tab === "reports" && RP.chartOn) rpChart(); })
  .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-accent"] });

/* ---------- Excel (.xlsx): numbers stay numbers ---------- */
async function rpXlsx(){
  const d = RL.last; if (!d) return;
  try { await rpLoad(RP_XL, () => window.XLSX); } catch (e) { alert(e.message + "\n\nUse 'Download for Excel' (CSV) instead."); return; }
  const wb = XLSX.utils.book_new();
  reportParts(d).forEach((pt, k) => {
    const cols = pt.columns || [], aoa = [[d.title || ""], [d.subtitle || ""], []];
    (d.header || []).forEach(h => aoa.push([h.label, h.value ?? ""])); if ((d.header || []).length) aoa.push([]);
    const head = aoa.length;
    aoa.push(cols.map(c => (c.group ? c.group + " - " : "") + String(c.label).replace(/\n/g, " ")));
    (pt.rows || []).forEach(x => aoa.push(cols.map((c, j) => { const v = x[c.key], t = rpType(c, x);
      if (v === null || v === undefined || v === "") return "";
      if (j === 0 && x._indent) return "  ".repeat(x._indent) + v;
      if (rpNum(t) && !isNaN(Number(v))) return t === "pct" ? Number(v) : Math.round(Number(v) * 100) / 100;
      return String(v); })));
    (d.notes || []).length && aoa.push([], ...d.notes.map(n => [n]));
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = cols.map((c, j) => ({ wch: j === 0 ? 38 : Math.min(22, Math.max(12, String(c.label).length + 2)) }));
    // number format: thousands separator, negatives in brackets
    cols.forEach((c, j) => { if (!rpNum(c.type) || c.type === "count") return;
      for (let r = head + 1; r < head + 1 + (pt.rows || []).length; r++) { const a = XLSX.utils.encode_cell({ r, c: j }); if (ws[a] && ws[a].t === "n") ws[a].z = c.type === "pct" ? "0.0%" : "#,##0.00;(#,##0.00)"; } });
    XLSX.utils.book_append_sheet(wb, ws, String(pt.title || (k ? "Part " + (k + 1) : "Report")).replace(/[\\/?*[\]:]/g, " ").slice(0, 31));
  });
  XLSX.writeFile(wb, "KoFHA_" + (RL.current ? RL.current.id : "report") + "_" + (S.to || "") + ".xlsx");
}
