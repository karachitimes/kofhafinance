// Report maker helpers (pure, no DOM): Ledger row list from the dataset columns, filter rows, rule notes.
// Columns come from public.rpt_datasets() (Ledger = view kofha.rpt_ledger_ds), so a new COA column shows up by itself.
(function (root) {
  const SKIP = ["Date", "Description", "Voucher No"];
  const PREF = ["Function code", "Paid from", "Expense class", "Budget", "Bank", "Account", "Parent Group",
    "Sub Head1", "Sub Head2", "Sub Head3", "CA Line", "Govt Line", "Function group", "Tag (Bill No. Engg.)", "Pay to"];
  const PREF_INCOME = ["Tenant", "Revenue Group", "Revenue Heads", "Expense class", "Bank", "Account", "Parent Group",
    "Sub Head1", "Sub Head2", "Sub Head3", "CA Line", "Govt Line", "Function group", "Tag (Bill No. Engg.)", "Pay to"];
  const OPS = ["equals", "contains", "not_equals"];
  const RULE = "Budget rule: an expense counts for the budget only if its account has a Function code, and then by bank and tag. " +
    "Spent from Assignment = paid from the Assignment account (recoup reimbursements included). " +
    "Recoup balance = paid from the Revenue account, tagged Recoup, and not yet recouped (Status empty), at the amount paid. " +
    "Revenue lines tagged Recoup that already have a Status are not counted again; Non Recoup and untagged Revenue lines are not budget.";

  // [name, label] pairs for the "Rows" picker of a Ledger topic.
  function rmLedgerGroups(columns, topicId) {
    const names = (columns || []).filter(c => c && c.type === "t" && !SKIP.includes(c.name)).map(c => c.name);
    const pref = (topicId === "inc" || topicId === "rec") ? PREF_INCOME : PREF;
    const first = pref.filter(n => names.includes(n));
    const rest = names.filter(n => !first.includes(n)).sort((a, b) => a.localeCompare(b));
    return first.concat(rest).map(n => [n, n]);
  }

  // Filter rows for rpt_analyze: saved spec.filters plus the old "Only rows containing" box (spec.only).
  function rmFiltersFrom(spec) {
    spec = spec || {};
    const out = (spec.filters || [])
      .filter(f => f && f.col && OPS.includes(f.op) && String(f.value == null ? "" : f.value).trim() !== "")
      .map(f => ({ col: String(f.col), op: f.op, value: String(f.value).trim() }));
    const rows = spec.rows || [];
    if (spec.only && String(spec.only).trim() && rows.length)
      out.push({ col: rows[rows.length - 1], op: "contains", value: String(spec.only).trim() });
    return out;
  }

  // Notes printed under the report: the budget rule when the report depends on it.
  function rmRuleNotes(spec, topicId) {
    spec = spec || {};
    const used = (spec.rows || []).concat(rmFiltersFrom(spec).map(f => f.col));
    return (topicId === "bexp" || used.some(c => c === "Budget" || c === "Paid from")) ? [RULE] : [];
  }

  const api = { rmLedgerGroups, rmFiltersFrom, rmRuleNotes };
  Object.assign(root, api);
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
