/* ==========================================================================
   Shared mobile UX helpers for the guide pages. Source of truth:
   assets/guide-enhance.js (tools/build-inline.cjs copies it inline).
   - "回導覽目錄" link in the hero
   - collapsible route map on phones (the safety tips stay visible)
   - floating station list (bottom sheet) + back-to-top button
   It only reads the page's own STOPS_DATA / state and calls its selectStop().
   Safe to run again inside the page's offline single-file export.
   ========================================================================== */
(function () {
  "use strict";
  if (window.__gxEnhanced) return;
  window.__gxEnhanced = true;
  // In the offline export, nodes this script once added sit after this <script>:
  // wait for the whole document so they can be found and replaced.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  function init() {

  // Nodes this script added end up in the offline export's HTML; drop them first.
  document.querySelectorAll("[data-gx]").forEach(n => n.remove());
  document.body.classList.remove("gx-sheet-open");
  const oldMap = document.querySelector(".map-card");
  if (oldMap) oldMap.classList.remove("gx-map-collapsed");

  const phone = window.matchMedia("(max-width: 640px)");
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };
  const pageKey = "gx:" + (location.pathname.split("/").pop() || "index");

  function el(tag, attrs, html) {
    const n = document.createElement(tag);
    n.setAttribute("data-gx", "");
    Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v));
    if (html != null) n.innerHTML = html;
    return n;
  }

  const getStops = () => { try { return STOPS_DATA; } catch (e) { return []; } };   // eslint-disable-line no-undef
  const getState = () => { try { return state; } catch (e) { return null; } };      // eslint-disable-line no-undef

  /* ---------- 1. Back to the index (not inside a downloaded offline file) ---------- */
  const heroInner = document.querySelector(".hero-inner") || document.querySelector(".hero");
  if (heroInner && /^https?:$/.test(location.protocol)) {
    heroInner.insertBefore(el("a", { class: "gx-home", href: "./index.html" }, "‹ 導覽目錄"), heroInner.firstChild);
  }

  /* ---------- 2. Collapsible map on phones ---------- */
  const mapCard = document.querySelector(".map-card");
  const mapHead = mapCard && mapCard.querySelector(".map-head");
  if (mapCard && mapHead) {
    const btn = el("button", { type: "button", class: "gx-map-toggle", "aria-expanded": "false" });
    mapHead.appendChild(btn);
    const saved = store.get(pageKey + ":map");
    const apply = open => {
      mapCard.classList.toggle("gx-map-collapsed", !open);
      btn.textContent = open ? "收起動線圖 ▴" : "展開動線圖 ▾";
      btn.setAttribute("aria-expanded", String(open));
    };
    apply(saved ? saved === "open" : !phone.matches);
    btn.addEventListener("click", e => {
      e.stopPropagation();
      const open = mapCard.classList.contains("gx-map-collapsed");
      apply(open);
      store.set(pageKey + ":map", open ? "open" : "closed");
    });
  }

  /* ---------- 3. Floating station list + back to top ---------- */
  if (!getStops().length || typeof window.selectStop !== "function") return;

  const fab = el("div", { class: "gx-fab" });
  const topBtn = el("button", { type: "button", class: "gx-fab-top", "aria-label": "回到頁首" }, "↑");
  const stopsBtn = el("button", { type: "button", class: "gx-fab-stops", "aria-haspopup": "dialog" });
  fab.append(topBtn, stopsBtn);

  const backdrop = el("div", { class: "gx-sheet-backdrop" });
  const sheet = el("div", { class: "gx-sheet", role: "dialog", "aria-modal": "true", "aria-label": "站點列表" },
    `<div class="gx-sheet-head">
       <div><strong>站點列表</strong> <span class="gx-sheet-sub"></span></div>
       <button type="button" class="gx-sheet-close" aria-label="關閉">✕</button>
     </div>
     <ul class="gx-sheet-list"></ul>`);
  document.body.append(fab, backdrop, sheet);

  const list = sheet.querySelector(".gx-sheet-list");
  const sub = sheet.querySelector(".gx-sheet-sub");

  function stopInfo(stop) {
    const st = getState() || {};
    const visited = !!(st.visitedStops && st.visitedStops[stop.id]);
    const inRoute = !stop.routes || !st.route || stop.routes.includes(st.route);
    const active = st.activeStop === stop.id;
    return { visited, inRoute, active };
  }

  function updateFabLabel() {
    const stops = getStops();
    const st = getState() || {};
    const cur = stops.find(s => s.id === st.activeStop);
    const done = stops.filter(s => stopInfo(s).visited).length;
    stopsBtn.innerHTML = `☰ 站點 <small>${done}/${stops.length}</small>`;
  }

  function renderList() {
    const stops = getStops();
    const done = stops.filter(s => stopInfo(s).visited).length;
    sub.textContent = `已走完 ${done} / ${stops.length}`;
    list.innerHTML = "";
    stops.forEach(stop => {
      const info = stopInfo(stop);
      const tag = info.active ? "目前" : info.visited ? "已走過" : !info.inRoute ? "路線略過" : "";
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.className = "gx-sheet-item" + (info.active ? " is-active" : "") + (info.visited ? " is-visited" : "") + (!info.inRoute ? " is-skipped" : "");
      b.innerHTML = `<span class="gx-sheet-num">${info.visited ? "✓" : stop.num}</span>
        <span class="gx-sheet-title"></span>${tag ? `<span class="gx-sheet-tag">${tag}</span>` : ""}`;
      b.querySelector(".gx-sheet-title").textContent = stop.title;
      b.addEventListener("click", () => {
        closeSheet();
        // Let the sheet start closing before the page re-renders and scrolls.
        setTimeout(() => { window.selectStop(stop.id); updateFabLabel(); }, 60);
      });
      li.appendChild(b);
      list.appendChild(li);
    });
  }

  let lastFocus = null;
  function openSheet() {
    renderList();
    lastFocus = document.activeElement;
    document.body.classList.add("gx-sheet-open");
    const active = list.querySelector(".is-active");
    if (active) active.scrollIntoView({ block: "center" });
    sheet.querySelector(".gx-sheet-close").focus({ preventScroll: true });
  }
  function closeSheet() {
    document.body.classList.remove("gx-sheet-open");
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  stopsBtn.addEventListener("click", openSheet);
  backdrop.addEventListener("click", closeSheet);
  sheet.querySelector(".gx-sheet-close").addEventListener("click", closeSheet);
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && document.body.classList.contains("gx-sheet-open")) closeSheet();
  });
  topBtn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));

  let ticking = false;
  window.addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      topBtn.classList.toggle("show", window.scrollY > 900);
      stopsBtn.classList.toggle("show", window.scrollY > 420);
      ticking = false;
    });
  }, { passive: true });

  // Keep the FAB label in step with the page (visited marks, active stop).
  const guide = document.getElementById("panel-guide");
  if (guide && "MutationObserver" in window) {
    let pending = false;
    new MutationObserver(() => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => { pending = false; updateFabLabel(); });
    }).observe(guide, { childList: true });
  }
  updateFabLabel();
  stopsBtn.classList.toggle("show", window.scrollY > 420);
  }
})();
