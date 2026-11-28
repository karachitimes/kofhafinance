/* =================================================================
   Sidebar behaviour: collapsible rail, folding menu groups, tooltips, keyboard.
   Works on the existing markup (nav.tabs with .navh headings and tab buttons as
   siblings), so core.js (billing-only headings) and overview.js (tab clicks) keep working.
   - Wide screens: full menu (248 px) or icon rail (76 px). Button "Collapse menu" or the [ key.
   - Each heading folds / unfolds its group; the group of the open page always stays open.
   - Rail: headings become thin dividers, every icon shows its name in a tooltip.
   - Phones (900 px and less): bottom bar, all pages, the open page scrolled into view.
   - Keyboard: Up/Down/Home/End move through the menu, Enter/Space open, Left/Right fold a group.
================================================================= */
(function () {
  const nav = document.querySelector("nav.tabs");
  if (!nav) return;
  const root = document.documentElement, mobile = () => window.matchMedia("(max-width: 900px)").matches;
  const KEY = "kofha.navgroups";
  let closed = {}; try { closed = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (_) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(closed)); } catch (_) {} };

  // every tab keeps its name for screen readers and tooltips when the label is hidden in the rail
  nav.querySelectorAll("button[data-t]").forEach(b => { const s = b.querySelector("span"); if (s && !b.getAttribute("aria-label")) b.setAttribute("aria-label", s.textContent.trim()); });
  document.querySelectorAll(".side-foot button").forEach(b => { const s = b.querySelector("span"); if (s && !b.getAttribute("aria-label")) b.setAttribute("aria-label", s.textContent.trim()); });

  // headings -> fold buttons (a div with role=button: overview.js treats every <button> in the menu as a page)
  const heads = [...nav.querySelectorAll(".navh")];
  const itemsOf = (h) => { const out = []; let el = h.nextElementSibling; while (el && !el.classList.contains("navh")) { if (el.matches("button[data-t]")) out.push(el); el = el.nextElementSibling; } return out; };
  heads.forEach((h, i) => {
    const name = h.textContent.trim(); h.dataset.grp = "g" + i;
    h.innerHTML = `<span>${name}</span><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;
    h.setAttribute("role", "button"); h.setAttribute("tabindex", "0"); h.setAttribute("aria-label", name + " group");
    itemsOf(h).forEach(b => b.dataset.grp = "g" + i);
  });
  function draw() {
    heads.forEach(h => {
      const g = h.dataset.grp, items = itemsOf(h), act = items.some(b => b.getAttribute("aria-selected") === "true");
      const shut = !!closed[h.textContent.trim()] && !act;          // the open page's group never folds away
      h.setAttribute("aria-expanded", String(!shut));
      items.forEach(b => b.classList.toggle("nav-shut", shut));
      h.classList.toggle("has-active", act);
    });
  }
  function toggle(h, open) {
    const name = h.textContent.trim(), act = itemsOf(h).some(b => b.getAttribute("aria-selected") === "true");
    if (act && open === false) return;                                 // keep the open page visible
    const shut = open === undefined ? h.getAttribute("aria-expanded") === "true" : !open;
    if (shut) closed[name] = 1; else delete closed[name];
    save(); draw();
  }
  nav.addEventListener("click", e => { const h = e.target.closest(".navh"); if (h && !root.classList.contains("collapsed") && !mobile()) toggle(h); });

  // page changes (aria-selected) open its group; on phones scroll it into view
  new MutationObserver(muts => {
    if (!muts.some(m => m.attributeName === "aria-selected" && m.target.getAttribute("aria-selected") === "true")) return;
    draw();
    const a = nav.querySelector('button[aria-selected="true"]');
    if (a && mobile()) a.scrollIntoView({ block: "nearest", inline: "center", behavior: root.classList.contains("still") ? "auto" : "smooth" });
  }).observe(nav, { subtree: true, attributes: true, attributeFilter: ["aria-selected"] });

  // collapse button: state for screen readers and a clear label
  const cb = document.getElementById("collapseBtn");
  function drawRail() {
    const on = root.classList.contains("collapsed");
    if (cb) { cb.setAttribute("aria-expanded", String(!on)); const t = on ? "Expand menu" : "Collapse menu";
      cb.setAttribute("aria-label", t); cb.title = t + "  ( [ )"; const s = cb.querySelector("span"); if (s) s.textContent = t; }
    hideTip();
  }
  new MutationObserver(drawRail).observe(root, { attributes: true, attributeFilter: ["class"] });

  // tooltips in the rail (one element, placed beside the icon; the menu scrolls, so it is fixed, not absolute)
  const tip = document.createElement("div"); tip.id = "navTip"; tip.setAttribute("role", "tooltip"); tip.className = "nav-tip"; document.body.appendChild(tip);
  function showTip(b) {
    if (!root.classList.contains("collapsed") || mobile()) return;
    const r = b.getBoundingClientRect();
    tip.textContent = b.getAttribute("aria-label") || ""; if (!tip.textContent) return;
    tip.style.top = (r.top + r.height / 2) + "px"; tip.style.left = (r.right + 10) + "px";
    tip.classList.add("on"); b.setAttribute("aria-describedby", "navTip");
  }
  function hideTip() { tip.classList.remove("on"); document.querySelectorAll('[aria-describedby="navTip"]').forEach(b => b.removeAttribute("aria-describedby")); }
  const side = document.querySelector("aside.side");
  side.addEventListener("mouseover", e => { const b = e.target.closest("nav.tabs button, .side-foot button"); if (b) showTip(b); });
  side.addEventListener("mouseout", e => { if (!e.relatedTarget || !e.relatedTarget.closest || !e.relatedTarget.closest("nav.tabs button, .side-foot button")) hideTip(); });
  side.addEventListener("focusin", e => { const b = e.target.closest("nav.tabs button, .side-foot button"); if (b) showTip(b); else hideTip(); });
  side.addEventListener("focusout", hideTip);
  nav.addEventListener("scroll", hideTip, { passive: true });

  // keyboard
  const focusables = () => [...nav.querySelectorAll(".navh, button[data-t]")].filter(el => el.offsetParent !== null && !el.classList.contains("hidden"));
  nav.addEventListener("keydown", e => {
    const list = focusables(), i = list.indexOf(document.activeElement); if (i < 0) return;
    const next = mobile() ? "ArrowRight" : "ArrowDown", prev = mobile() ? "ArrowLeft" : "ArrowUp";
    let go = null;
    if (e.key === next) go = list[(i + 1) % list.length];
    else if (e.key === prev) go = list[(i - 1 + list.length) % list.length];
    else if (e.key === "Home") go = list[0];
    else if (e.key === "End") go = list[list.length - 1];
    else if (e.target.classList.contains("navh") && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggle(e.target); return; }
    else if (e.target.classList.contains("navh") && e.key === "ArrowRight") { e.preventDefault(); toggle(e.target, true); return; }
    else if (e.target.classList.contains("navh") && e.key === "ArrowLeft") { e.preventDefault(); toggle(e.target, false); return; }
    if (go) { e.preventDefault(); go.focus(); }
  });
  // [ toggles the rail (not while typing)
  document.addEventListener("keydown", e => {
    if (e.key !== "[" || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (cb && !mobile()) { e.preventDefault(); cb.click(); }
  });

  draw(); drawRail();
})();
