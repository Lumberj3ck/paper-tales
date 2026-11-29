// Paper Tales folding loader: clean editorial progress overlay while F13 draws fresh assets.
// API: showFolding(container, items, options?), updateFolding(id, state, detail?), setFoldingError(msg, options?), hideFolding().

const STYLE_ID = "paper-tales-folding-css";

const CSS = `
@keyframes pt-fold-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.45; transform: scale(0.82); }
}
.pt-fold-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(246, 242, 234, 0.82);
  opacity: 0;
  transition: opacity .24s ease;
  pointer-events: auto;
}
:root.night-theme .pt-fold-backdrop {
  background: rgba(10, 16, 32, 0.84);
}
.pt-fold-backdrop.contained { position: absolute; }
.pt-fold-backdrop.in { opacity: 1; }

.pt-fold-card {
  position: relative;
  width: min(440px, calc(100% - 36px));
  padding: 28px 30px 26px;
  border-radius: 16px;
  background: var(--ui-bg, #fcfaf6);
  color: var(--ui-ink, #1c1917);
  border: 1px solid var(--ui-border-strong, rgba(28, 25, 23, 0.16));
  font-family: "Plus Jakarta Sans", system-ui, sans-serif;
  text-align: center;
  box-shadow: 0 24px 60px rgba(28, 25, 23, 0.14);
  transform: translateY(8px) scale(.97);
  transition: transform .26s cubic-bezier(.22, .9, .3, 1), opacity .24s ease;
}
.pt-fold-backdrop.in .pt-fold-card {
  transform: translateY(0) scale(1);
}

.pt-fold-title {
  margin: 0 0 6px;
  font-family: "Fraunces", Georgia, serif;
  font-size: 24px;
  font-weight: 500;
  letter-spacing: -0.02em;
}
.pt-fold-caption {
  margin: 0 0 18px;
  font-size: 13.5px;
  color: var(--ui-ink-2, #57534e);
  min-height: 20px;
}
.pt-fold-card.has-error .pt-fold-caption {
  color: #b8432e;
}
:root.night-theme .pt-fold-card.has-error .pt-fold-caption {
  color: #f39a86;
}

.pt-fold-items {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin-bottom: 18px;
}
.pt-fold-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 500;
  border: 1px solid var(--ui-border, rgba(28, 25, 23, 0.12));
  background: transparent;
  color: var(--ui-ink-muted, #8a8278);
  transition: background .2s ease, border-color .2s ease, color .2s ease;
}
.pt-fold-chip .pt-chip-mark {
  font-style: normal;
  font-size: 11px;
  display: inline-block;
}
.pt-fold-chip[data-state="drawing"] {
  border-color: #b8432e;
  background: rgba(184, 67, 46, .08);
  color: #b8432e;
}
.pt-fold-chip[data-state="drawing"] .pt-chip-mark {
  animation: pt-fold-pulse 1.15s ease-in-out infinite;
}
:root.night-theme .pt-fold-chip[data-state="drawing"] {
  border-color: rgba(240, 138, 115, .65);
  background: rgba(240, 138, 115, .14);
  color: #f4a390;
}
.pt-fold-chip[data-state="done"] {
  border-color: rgba(68, 105, 76, .4);
  background: rgba(68, 105, 76, .1);
  color: #2f5238;
}
:root.night-theme .pt-fold-chip[data-state="done"] {
  border-color: rgba(142, 208, 155, .45);
  background: rgba(142, 208, 155, .14);
  color: #9ad8a6;
}
.pt-fold-chip[data-state="error"] {
  border-color: rgba(184, 67, 46, .55);
  background: rgba(184, 67, 46, .1);
  color: #b8432e;
}
:root.night-theme .pt-fold-chip[data-state="error"] {
  border-color: rgba(243, 154, 134, .6);
  background: rgba(243, 154, 134, .14);
  color: #f39a86;
}

.pt-fold-bar-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  justify-content: center;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ui-ink-muted, #8a8278);
}
.pt-fold-bar {
  width: 180px;
  height: 5px;
  border-radius: 99px;
  background: rgba(28, 25, 23, .1);
  overflow: hidden;
}
:root.night-theme .pt-fold-bar {
  background: rgba(244, 239, 227, .16);
}
.pt-fold-fill {
  height: 100%;
  width: 0%;
  border-radius: 99px;
  background: #1c1917;
  transition: width .35s ease, background .25s ease;
}
:root.night-theme .pt-fold-fill {
  background: #f4efe3;
}
.pt-fold-card.has-error .pt-fold-fill {
  background: #b8432e;
}

.pt-fold-meta {
  margin: 12px 0 0;
  font-size: 12px;
  color: var(--ui-ink-muted, #8a8278);
  min-height: 16px;
}
.pt-fold-meta:empty {
  display: none;
}

.pt-fold-actions {
  display: none;
  justify-content: center;
  gap: 8px;
  margin-top: 16px;
}
.pt-fold-actions.show {
  display: flex;
}
.pt-fold-btn {
  appearance: none;
  border: 1px solid var(--ui-border-strong, rgba(28, 25, 23, 0.2));
  background: transparent;
  color: var(--ui-ink, #1c1917);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  padding: 7px 14px;
  border-radius: 999px;
  cursor: pointer;
  transition: background .16s ease, border-color .16s ease, opacity .16s ease;
}
.pt-fold-btn:hover {
  background: rgba(28, 25, 23, .06);
}
:root.night-theme .pt-fold-btn:hover {
  background: rgba(244, 239, 227, .1);
}
.pt-fold-btn.primary {
  background: #1c1917;
  border-color: #1c1917;
  color: #fcfaf6;
}
.pt-fold-btn.primary:hover {
  opacity: 0.9;
  background: #1c1917;
}
:root.night-theme .pt-fold-btn.primary {
  background: #f4efe3;
  border-color: #f4efe3;
  color: #161b2e;
}
`;

let active = null;

function ensureStyle(doc = document) {
  const existing = doc.getElementById(STYLE_ID);
  if (existing) {
    existing.textContent = CSS;
    return;
  }
  const st = doc.createElement("style");
  st.id = STYLE_ID;
  st.textContent = CSS;
  doc.head.append(st);
}

function normalizeState(st) {
  if (st === true || st === "ready" || st === "done" || st === "complete") return "done";
  if (st === "drawing" || st === "active" || st === "loading") return "drawing";
  if (st === "error" || st === "failed") return "error";
  return "pending";
}

function humanize(id) {
  const clean = String(id).replace(/[-_]+/g, " ").trim();
  if (!clean) return "piece";
  return clean;
}

function normalizeItems(items) {
  if (!items) return [];
  if (!Array.isArray(items) && typeof items === "object") {
    return Object.entries(items).map(([id, state]) => ({
      id,
      label: humanize(id),
      state: normalizeState(state),
      detail: "",
    }));
  }
  return items.map(it =>
    typeof it === "string"
      ? { id: it, label: humanize(it), state: "pending", detail: "" }
      : { id: it.id, label: it.label || humanize(it.id), state: normalizeState(it.state), detail: it.detail || "" }
  );
}

function renderActions(ref, { showRetry = false, dismissLabel = "" } = {}) {
  const wrap = ref.actionsEl;
  wrap.innerHTML = "";
  if (!showRetry && !dismissLabel) {
    wrap.classList.remove("show");
    return;
  }
  if (showRetry) {
    const retryBtn = ref.doc.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "pt-fold-btn primary";
    retryBtn.textContent = "Try again";
    retryBtn.onclick = () => {
      if (typeof ref.onRetry === "function") ref.onRetry();
      else (ref.doc.defaultView || window).location.reload();
    };
    wrap.append(retryBtn);
  }
  if (dismissLabel) {
    const dismissBtn = ref.doc.createElement("button");
    dismissBtn.type = "button";
    dismissBtn.className = "pt-fold-btn";
    dismissBtn.textContent = dismissLabel;
    dismissBtn.onclick = () => {
      if (ref.fatalError || ref.items.some(i => i.state === "error")) ref.onDismiss?.();
      else ref.onCancel?.();
      hideFolding();
    };
    wrap.append(dismissBtn);
  }
  wrap.classList.add("show");
}

function syncUI() {
  if (!active) return;
  const { items, chips, cardEl, titleEl, captionEl, fillEl, countEl, metaEl } = active;
  const total = items.length;
  const doneCount = items.filter(i => i.state === "done").length;
  const errorItems = items.filter(i => i.state === "error");
  const errorCount = errorItems.length;
  const activeDrawing = items.filter(i => i.state === "drawing");
  const pendingItems = items.filter(i => i.state === "pending");
  const settledCount = doneCount + errorCount;

  const autoDrawingId = activeDrawing.length === 0 ? pendingItems[0]?.id : null;
  const current = activeDrawing[0] || (autoDrawingId ? items.find(i => i.id === autoDrawingId) : null);

  items.forEach(item => {
    const chip = chips.get(item.id);
    if (!chip) return;
    const visualState = item.id === autoDrawingId ? "drawing" : item.state;
    chip.dataset.state = visualState;
    if (item.detail) chip.title = item.detail;
    const mark = chip.querySelector(".pt-chip-mark");
    mark.textContent =
      visualState === "done" ? "✓" :
      visualState === "drawing" ? "●" :
      visualState === "error" ? "×" : "";
  });

  if (active.fatalError) {
    cardEl.classList.add("has-error");
    titleEl.textContent = "Couldn’t fold this book";
    captionEl.textContent = active.fatalError;
    fillEl.style.width = "100%";
    countEl.textContent = "error";
    metaEl.textContent = "You can try again or continue to the book.";
    renderActions(active, { showRetry: true, dismissLabel: "Dismiss" });
    return;
  }

  const allSettled = total > 0 && settledCount >= total;
  if (allSettled && errorCount > 0) {
    cardEl.classList.add("has-error");
    titleEl.textContent = errorCount === total ? "Couldn’t fold these pieces" : "Almost ready";
    const errDetail = errorItems.find(i => i.detail)?.detail;
    captionEl.textContent = errDetail || `${errorCount} paper ${errorCount === 1 ? "piece" : "pieces"} couldn’t be drawn.`;
    fillEl.style.width = "100%";
    countEl.textContent = `${doneCount} / ${total}`;
    metaEl.textContent = doneCount > 0 ? "The rest of your story is ready to open." : "Please try again in a moment.";
    renderActions(active, { showRetry: true, dismissLabel: doneCount > 0 ? "Open anyway" : "Dismiss" });
    return;
  }

  cardEl.classList.remove("has-error");
  titleEl.textContent = active.title || "Folding your book…";

  if (total === 0) {
    captionEl.textContent = "Planning the pages…";
    active.maxPct = Math.max(active.maxPct, 18);
    fillEl.style.width = `${active.maxPct}%`;
    countEl.textContent = "preparing";
  } else if (doneCount >= total) {
    captionEl.textContent = "Ready to open";
    active.maxPct = 100;
    fillEl.style.width = "100%";
    countEl.textContent = `${doneCount} / ${total}`;
    metaEl.textContent = "";
    renderActions(active, {});
    return;
  } else {
    const label = current ? (current.label || humanize(current.id)) : "pages";
    const extraDrawing = activeDrawing.length > 1 ? ` (+${activeDrawing.length - 1} more)` : "";
    const errNote = errorCount > 0 ? ` · ${errorCount} failed` : "";
    captionEl.textContent = `Cutting ${label}${extraDrawing}…${errNote}`;
    const inProgressCredit = Math.min(Math.max(activeDrawing.length, current ? 1 : 0), 2) * 0.28;
    const rawPct = Math.round(((settledCount + inProgressCredit) / total) * 100);
    active.maxPct = Math.min(96, Math.max(active.maxPct, 8, rawPct));
    fillEl.style.width = `${active.maxPct}%`;
    countEl.textContent = `${doneCount} / ${total}`;
  }

  const elapsedSec = Math.floor((Date.now() - active.startedAt) / 1000);
  if (elapsedSec >= 6) {
    metaEl.textContent = `Hand-cutting fresh vector artwork… ${elapsedSec}s`;
  } else {
    metaEl.textContent = "";
  }
  if (elapsedSec >= 14 || active.allowCancel) {
    renderActions(active, {
      showRetry: false,
      dismissLabel: active.onCancel ? "Cancel" : "Continue while pieces arrive",
    });
  }
}

function teardownTimers(ref) {
  if (!ref) return;
  if (ref.tickTimer) {
    clearInterval(ref.tickTimer);
    ref.tickTimer = null;
  }
  if (ref.onKeyDown) {
    (ref.doc || document).removeEventListener("keydown", ref.onKeyDown);
    ref.onKeyDown = null;
  }
}

export function showFolding(container = document.body, items = [], options = {}) {
  const host = container || document.body;
  const doc = host.ownerDocument || document;
  ensureStyle(doc);
  if (active?.el) {
    teardownTimers(active);
    active.el.remove();
    active = null;
  }

  const list = normalizeItems(items);
  const backdrop = doc.createElement("div");
  backdrop.className = "pt-fold-backdrop";
  if (host !== doc.body && host !== doc.documentElement) {
    const view = doc.defaultView || window;
    if (view.getComputedStyle(host).position === "static") host.style.position = "relative";
    backdrop.classList.add("contained");
  }
  backdrop.setAttribute("role", "status");
  backdrop.setAttribute("aria-live", "polite");

  backdrop.innerHTML = `
    <div class="pt-fold-card">
      <h2 class="pt-fold-title">Folding your book…</h2>
      <p class="pt-fold-caption"></p>
      <div class="pt-fold-items"></div>
      <div class="pt-fold-bar-wrap">
        <div class="pt-fold-bar"><div class="pt-fold-fill"></div></div>
        <span class="pt-fold-count"></span>
      </div>
      <p class="pt-fold-meta"></p>
      <div class="pt-fold-actions"></div>
    </div>`;

  const itemsWrap = backdrop.querySelector(".pt-fold-items");
  const chips = new Map();
  list.forEach(item => {
    const chip = doc.createElement("span");
    chip.className = "pt-fold-chip";
    chip.dataset.id = item.id;
    chip.innerHTML = `<i class="pt-chip-mark"></i><span></span>`;
    chip.querySelector("span").textContent = item.label;
    itemsWrap.append(chip);
    chips.set(item.id, chip);
  });

  host.append(backdrop);

  active = {
    doc,
    el: backdrop,
    cardEl: backdrop.querySelector(".pt-fold-card"),
    titleEl: backdrop.querySelector(".pt-fold-title"),
    captionEl: backdrop.querySelector(".pt-fold-caption"),
    fillEl: backdrop.querySelector(".pt-fold-fill"),
    countEl: backdrop.querySelector(".pt-fold-count"),
    metaEl: backdrop.querySelector(".pt-fold-meta"),
    actionsEl: backdrop.querySelector(".pt-fold-actions"),
    items: list,
    chips,
    title: options.title || "Folding your book…",
    onRetry: options.onRetry || null,
    onCancel: options.onCancel || null,
    onDismiss: options.onDismiss || null,
    allowCancel: Boolean(options.allowCancel || options.onCancel),
    fatalError: null,
    maxPct: 0,
    startedAt: Date.now(),
    tickTimer: null,
    onKeyDown: null,
  };

  active.tickTimer = setInterval(() => {
    if (!active) return;
    syncUI();
  }, 1000);

  active.onKeyDown = e => {
    if (e.key === "Escape" && active && active.actionsEl.classList.contains("show")) {
      active.onCancel?.();
      hideFolding();
    }
  };
  doc.addEventListener("keydown", active.onKeyDown);

  syncUI();
  requestAnimationFrame(() => requestAnimationFrame(() => backdrop.classList.add("in")));

  return { update: updateFolding, error: setFoldingError, hide: hideFolding, el: backdrop };
}

export function updateFolding(id, state, detail = "") {
  if (!active) return;
  let item = active.items.find(i => i.id === id);
  const norm = normalizeState(state);
  if (!item) {
    item = { id, label: humanize(id), state: norm, detail: String(detail || "") };
    active.items.push(item);
    const chip = (active.doc || document).createElement("span");
    chip.className = "pt-fold-chip";
    chip.dataset.id = id;
    chip.innerHTML = `<i class="pt-chip-mark"></i><span></span>`;
    chip.querySelector("span").textContent = item.label;
    active.el.querySelector(".pt-fold-items").append(chip);
    active.chips.set(id, chip);
  } else {
    item.state = norm;
    if (detail) item.detail = String(detail);
  }
  syncUI();
}

export function setFoldingError(message, options = {}) {
  if (!active) showFolding(document.body, [], options);
  if (!active) return;
  active.fatalError = String(message || "Something went wrong while folding your book.");
  if (options.onRetry) active.onRetry = options.onRetry;
  if (options.onDismiss) active.onDismiss = options.onDismiss;
  syncUI();
}

export function hideFolding() {
  if (!active) return Promise.resolve();
  const ref = active;
  active = null;
  teardownTimers(ref);
  ref.el.classList.remove("in");
  return new Promise(resolve => {
    setTimeout(() => {
      ref.el.remove();
      resolve();
    }, 260);
  });
}
