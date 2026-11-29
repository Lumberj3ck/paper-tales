// Paper Tales folding loader: charming "the book is folding itself" paper-craft overlay
// while F13 assets are being drawn. Zero dependencies, self-injected CSS.
// API: showFolding(container, items), updateFolding(id, state), hideFolding().

const STYLE_ID = "paper-tales-folding-css";

const CSS = `
.pt-fold-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  background: radial-gradient(85% 75% at 50% 45%, rgba(22, 33, 32, .48), rgba(12, 18, 18, .72));
  backdrop-filter: blur(4px);
  opacity: 0;
  transition: opacity .34s ease;
  pointer-events: auto;
}
.pt-fold-backdrop.contained { position: absolute; }
.pt-fold-backdrop.in { opacity: 1; }

.pt-fold-card {
  position: relative;
  width: min(490px, calc(100% - 36px));
  padding: 32px 34px 28px;
  border-radius: 8px;
  background-color: var(--paper, #faf2e0);
  background-image:
    linear-gradient(rgba(255, 251, 240, .55), rgba(255, 251, 240, .55)),
    var(--grain, none),
    radial-gradient(circle at 50% 25%, #fdf7ea 0%, #f1e3c3 100%);
  background-blend-mode: normal, multiply, normal;
  background-size: auto, 256px 256px, auto;
  color: var(--ink, #3b2a22);
  font-family: "Fraunces", Georgia, serif;
  text-align: center;
  box-shadow:
    0 28px 65px rgba(0, 0, 0, .52),
    0 0 0 6px rgba(123, 47, 43, .14),
    inset 0 0 0 1px rgba(176, 125, 82, .45);
  transform: rotate(-0.6deg) translateY(14px) scale(.94);
  transition: transform .42s cubic-bezier(.24, 1.32, .42, 1), opacity .32s ease;
}
.pt-fold-backdrop.in .pt-fold-card {
  transform: rotate(-0.6deg) translateY(0) scale(1);
}
.pt-fold-card::before {
  content: "";
  position: absolute;
  inset: 10px;
  border: 1.5px dashed rgba(163, 65, 44, .34);
  border-radius: 5px;
  pointer-events: none;
}

/* Miniature 3D pop-up folding craft stage */
.pt-fold-stage {
  position: relative;
  width: 240px;
  height: 118px;
  margin: 0 auto 14px;
  perspective: 520px;
}
.pt-fold-book {
  position: absolute;
  left: 50%;
  bottom: 10px;
  width: 184px;
  height: 76px;
  margin-left: -92px;
  transform-style: preserve-3d;
  transform: rotateX(58deg);
}
.pt-fold-cover {
  position: absolute;
  inset: -6px -8px;
  border-radius: 4px;
  background: linear-gradient(var(--cloth, #7b2f2b), var(--cloth-2, #5d221f));
  box-shadow: 0 12px 22px rgba(36, 16, 10, .28);
}
.pt-fold-page {
  position: absolute;
  top: 0;
  width: 50%;
  height: 100%;
  background: #fbf4e2;
  transform: translateZ(3px);
}
.pt-fold-page.l { left: 0; border-radius: 2px 0 0 2px; background: linear-gradient(to right, #f3e6cb, #faf2e0 75%, #dccaa3); }
.pt-fold-page.r { right: 0; border-radius: 0 2px 2px 0; background: linear-gradient(to left, #f3e6cb, #faf2e0 75%, #dccaa3); }

/* Paper pieces folding upright from the crease */
.pt-piece {
  position: absolute;
  bottom: 18px;
  transform-origin: 50% 100%;
  transform-style: preserve-3d;
  filter: drop-shadow(0 3px 2px rgba(59, 42, 34, .18));
  animation: pt-fold-rise 2.4s cubic-bezier(.34, 1.36, .48, 1) infinite;
}
.pt-piece.p1 { left: 22px; width: 44px; height: 58px; animation-delay: 0s; }
.pt-piece.p2 { left: 70px; width: 52px; height: 52px; animation-delay: .28s; }
.pt-piece.p3 { left: 124px; width: 42px; height: 60px; animation-delay: .56s; }
.pt-piece.settled {
  animation: none;
  transform: translateZ(5px) rotateX(-78deg);
  transition: transform .65s cubic-bezier(.24, 1.36, .42, 1);
}
@keyframes pt-fold-rise {
  0%, 10%   { transform: translateZ(4px) rotateX(-8deg); opacity: .75; }
  45%, 72%  { transform: translateZ(5px) rotateX(-80deg); opacity: 1; }
  92%, 100% { transform: translateZ(4px) rotateX(-14deg); opacity: .82; }
}

/* Tiny scissors gliding along a dashed cut track */
.pt-scissor-track {
  position: relative;
  width: 188px;
  height: 18px;
  margin: -2px auto 12px;
  border-bottom: 1.5px dashed rgba(163, 65, 44, .46);
}
.pt-scissor-icon {
  position: absolute;
  bottom: -9px;
  left: 0;
  font-size: 16px;
  line-height: 1;
  color: #a3412c;
  animation: pt-snip 2.6s ease-in-out infinite;
}
@keyframes pt-snip {
  0%   { left: 4%;  transform: rotate(-8deg); }
  50%  { left: 86%; transform: rotate(6deg); }
  100% { left: 4%;  transform: rotate(-8deg); }
}

.pt-fold-title {
  margin: 0 0 4px;
  font-size: 26px;
  font-weight: 600;
  color: var(--ink, #3b2a22);
  letter-spacing: .005em;
}
.pt-fold-caption {
  margin: 0 0 18px;
  font-size: 16px;
  font-style: italic;
  color: #8d6e50;
  min-height: 22px;
}

/* Per-asset cut-out paper pills */
.pt-fold-items {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-bottom: 18px;
}
.pt-fold-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 99px;
  font-size: 14px;
  letter-spacing: .02em;
  border: 1.5px dashed rgba(141, 110, 80, .38);
  background: rgba(255, 251, 240, .42);
  color: #9b8266;
  transition: background .28s ease, border-color .28s ease, color .28s ease, transform .35s cubic-bezier(.25, 1.5, .5, 1);
}
.pt-fold-chip .pt-chip-mark {
  font-style: normal;
  font-size: 12px;
  width: 14px;
  text-align: center;
}
.pt-fold-chip[data-state="drawing"] {
  border-style: dashed;
  border-color: #c8632f;
  background: rgba(224, 137, 63, .14);
  color: #7b2f2b;
  animation: pt-chip-pulse 1.5s ease-in-out infinite;
}
@keyframes pt-chip-pulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.045); }
}
.pt-fold-chip[data-state="done"] {
  border-style: solid;
  border-color: #6f8f4e;
  background: rgba(111, 143, 78, .16);
  color: #2f4b3c;
  animation: pt-chip-pop .42s cubic-bezier(.25, 1.55, .5, 1);
}
@keyframes pt-chip-pop {
  0% { transform: scale(.86); }
  60% { transform: scale(1.08); }
  100% { transform: scale(1); }
}
.pt-fold-chip[data-state="error"] {
  border-style: solid;
  border-color: rgba(163, 65, 44, .5);
  background: rgba(163, 65, 44, .1);
  color: #8a3626;
}

/* Stitched progress bar */
.pt-fold-bar-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  justify-content: center;
  font-size: 13px;
  font-variant-caps: all-small-caps;
  letter-spacing: .16em;
  color: #8d6e50;
}
.pt-fold-bar {
  width: 168px;
  height: 7px;
  border-radius: 99px;
  background: rgba(141, 110, 80, .2);
  overflow: hidden;
  box-shadow: inset 0 1px 2px rgba(59, 42, 34, .18);
}
.pt-fold-fill {
  height: 100%;
  width: 0%;
  border-radius: 99px;
  background: linear-gradient(90deg, #c8632f, #e0893f, #6f8f4e);
  transition: width .45s cubic-bezier(.25, 1.2, .45, 1);
}
`;

// Three charming miniature paper-cut silhouettes (pine, fox-ear origami, arched bridge)
const PIECE_SVGS = [
  `<svg viewBox="0 0 44 58"><path d="M22 3 L37 25 L29 25 L40 44 L25 44 L25 55 L19 55 L19 44 L4 44 L15 25 L7 25 Z" fill="#6f8f4e" stroke="#fbf4e2" stroke-width="3" stroke-linejoin="round"/></svg>`,
  `<svg viewBox="0 0 54 54"><path d="M8 46 L14 14 L25 26 L36 10 L46 46 Z" fill="#e0893f" stroke="#fbf4e2" stroke-width="3" stroke-linejoin="round"/><path d="M20 38 L27 45 L34 38 Z" fill="#fbf4e2"/><circle cx="22" cy="31" r="2" fill="#3b2a22"/><circle cx="32" cy="31" r="2" fill="#3b2a22"/></svg>`,
  `<svg viewBox="0 0 46 60"><path d="M6 54 L6 32 Q23 12 40 32 L40 54 L32 54 L32 36 Q23 26 14 36 L14 54 Z" fill="#a3412c" stroke="#fbf4e2" stroke-width="3" stroke-linejoin="round"/></svg>`,
];

let active = null;

function ensureStyle(doc = document) {
  if (doc.getElementById(STYLE_ID)) return;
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
  // Keep short proper names capitalized without "the" (e.g. Pip, Lulu, Bramble)
  const proper = /^(pip|lulu|bramble|fox|owl)$/i;
  if (proper.test(clean) && !/^(fox|owl)$/i.test(clean)) {
    return clean[0].toUpperCase() + clean.slice(1);
  }
  return clean;
}

function captionFor(item) {
  if (!item) return "Finishing the folds…";
  const label = item.label || humanize(item.id);
  const needsThe = !/^(the |a |an )/i.test(label) && /^[a-z]/.test(label);
  return `Drawing ${needsThe ? "the " : ""}${label}…`;
}

function normalizeItems(items) {
  if (!items) return [];
  if (!Array.isArray(items) && typeof items === "object") {
    return Object.entries(items).map(([id, state]) => ({
      id,
      label: humanize(id),
      state: normalizeState(state),
    }));
  }
  return items.map(it =>
    typeof it === "string"
      ? { id: it, label: humanize(it), state: "pending" }
      : { id: it.id, label: it.label || humanize(it.id), state: normalizeState(it.state) }
  );
}

function syncUI() {
  if (!active) return;
  const { items, chips, captionEl, fillEl, countEl, pieces } = active;
  const total = items.length;
  const doneCount = items.filter(i => i.state === "done").length;

  // Pick explicit "drawing" item, or automatically spotlight the first "pending" item
  let current = items.find(i => i.state === "drawing");
  const autoDrawingId = !current ? items.find(i => i.state === "pending")?.id : null;
  if (!current && autoDrawingId) current = items.find(i => i.id === autoDrawingId);

  items.forEach(item => {
    const chip = chips.get(item.id);
    if (!chip) return;
    const visualState = item.id === autoDrawingId ? "drawing" : item.state;
    chip.dataset.state = visualState;
    const mark = chip.querySelector(".pt-chip-mark");
    mark.textContent =
      visualState === "done" ? "✓" :
      visualState === "drawing" ? "✂" :
      visualState === "error" ? "×" : "○";
  });

  if (total === 0) {
    captionEl.textContent = "Planning the pages…";
    fillEl.style.width = "18%";
    countEl.textContent = "preparing";
  } else if (doneCount >= total) {
    captionEl.textContent = "Every piece is cut and folded!";
    fillEl.style.width = "100%";
    countEl.textContent = `${doneCount} / ${total} folded`;
  } else {
    captionEl.textContent = captionFor(current);
    const pct = Math.max(8, Math.round(((doneCount + 0.35) / total) * 100));
    fillEl.style.width = `${Math.min(96, pct)}%`;
    countEl.textContent = `${doneCount} / ${total} folded`;
  }

  // Settle miniature paper pieces upright as progress crosses 33%, 66%, 100%
  const ratio = total ? doneCount / total : 0;
  pieces.forEach((el, idx) => {
    el.classList.toggle("settled", ratio >= (idx + 1) / pieces.length);
  });
}

/**
 * Show the "the book is folding itself" paper-craft loading state.
 * @param {HTMLElement} [container=document.body]
 * @param {Array<string|{id:string,label?:string,state?:string}>|Record<string,string>} [items=[]]
 */
export function showFolding(container = document.body, items = []) {
  const host = container || document.body;
  const doc = host.ownerDocument || document;
  ensureStyle(doc);
  if (active?.el) {
    active.el.remove();
    active = null;
  }

  const list = normalizeItems(items);

  const backdrop = doc.createElement("div");
  backdrop.className = "pt-fold-backdrop";
  if (host !== doc.body && host !== doc.documentElement) {
    const view = doc.defaultView || window;
    const pos = view.getComputedStyle(host).position;
    if (pos === "static") host.style.position = "relative";
    backdrop.classList.add("contained");
  }
  backdrop.setAttribute("role", "status");
  backdrop.setAttribute("aria-live", "polite");

  backdrop.innerHTML = `
    <div class="pt-fold-card">
      <div class="pt-fold-stage" aria-hidden="true">
        <div class="pt-fold-book">
          <div class="pt-fold-cover"></div>
          <div class="pt-fold-page l"></div>
          <div class="pt-fold-page r"></div>
          <div class="pt-piece p1">${PIECE_SVGS[0]}</div>
          <div class="pt-piece p2">${PIECE_SVGS[1]}</div>
          <div class="pt-piece p3">${PIECE_SVGS[2]}</div>
        </div>
      </div>
      <div class="pt-scissor-track" aria-hidden="true"><span class="pt-scissor-icon">✂</span></div>
      <h2 class="pt-fold-title">The book is folding itself…</h2>
      <p class="pt-fold-caption"></p>
      <div class="pt-fold-items"></div>
      <div class="pt-fold-bar-wrap">
        <div class="pt-fold-bar"><div class="pt-fold-fill"></div></div>
        <span class="pt-fold-count"></span>
      </div>
    </div>`;

  const itemsWrap = backdrop.querySelector(".pt-fold-items");
  const chips = new Map();
  list.forEach(item => {
    const chip = doc.createElement("span");
    chip.className = "pt-fold-chip";
    chip.dataset.id = item.id;
    chip.innerHTML = `<i class="pt-chip-mark">○</i><span></span>`;
    chip.querySelector("span").textContent = item.label;
    itemsWrap.append(chip);
    chips.set(item.id, chip);
  });

  host.append(backdrop);

  active = {
    doc,
    el: backdrop,
    items: list,
    chips,
    captionEl: backdrop.querySelector(".pt-fold-caption"),
    fillEl: backdrop.querySelector(".pt-fold-fill"),
    countEl: backdrop.querySelector(".pt-fold-count"),
    pieces: [...backdrop.querySelectorAll(".pt-piece")],
  };

  syncUI();
  requestAnimationFrame(() => requestAnimationFrame(() => backdrop.classList.add("in")));

  return { update: updateFolding, hide: hideFolding, el: backdrop };
}

/**
 * Update a single asset's folding progress.
 * @param {string} id - asset id (e.g. "owl")
 * @param {"pending"|"drawing"|"done"|"error"|boolean} state
 */
export function updateFolding(id, state) {
  if (!active) return;
  let item = active.items.find(i => i.id === id);
  const norm = normalizeState(state);
  if (!item) {
    item = { id, label: humanize(id), state: norm };
    active.items.push(item);
    const chip = (active.doc || document).createElement("span");
    chip.className = "pt-fold-chip";
    chip.dataset.id = id;
    chip.innerHTML = `<i class="pt-chip-mark">○</i><span></span>`;
    chip.querySelector("span").textContent = item.label;
    active.el.querySelector(".pt-fold-items").append(chip);
    active.chips.set(id, chip);
  } else {
    item.state = norm;
  }
  syncUI();
}

/** Gracefully fold away and remove the loading overlay. */
export function hideFolding() {
  if (!active) return Promise.resolve();
  const ref = active;
  active = null;
  ref.el.classList.remove("in");
  return new Promise(resolve => {
    setTimeout(() => {
      ref.el.remove();
      resolve();
    }, 360);
  });
}
