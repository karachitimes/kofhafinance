// Budget figures of one function row from rpt_dashboard / rpt_budget_mgmt (pure, no DOM).
// actual = Spent from Assignment; recoup_balance = Revenue payments tagged Recoup, Status empty (same rule as every budget report).
(function (root) {
  function budFig(x) {
    x = x || {};
    const bdg = Number(x.budget) || 0, rel = Number(x.released) || 0, act = Number(x.actual) || 0, rb = Number(x.recoup_balance) || 0;
    return { bdg, rel, act, rb, avail: bdg - act - rb, used: bdg ? act / bdg : null, over: bdg > 0 && act + rb > bdg, overBy: act + rb - bdg };
  }
  const api = { budFig };
  Object.assign(root, api);
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
