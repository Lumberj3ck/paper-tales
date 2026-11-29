// Paper Tales cloth cover (world-matched embossed cloth, closed -> 3D spine swing -> open spread) + "The End" cut-out CTA spread.
// Drop-in module: call attachCover(bookEl, opts) without editing book/index.html.
import { paperize, PALETTES } from "../src/paperize.js";

const CSS_ID = "paper-tales-cover-css";
const DEFAULT_HERO_URL = new URL("../style-test/assets/fox-a.svg", import.meta.url).href;

const CORNER_SVG = `<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round">
  <path d="M2 24 V6 Q2 2 6 2 H24"/>
  <path d="M7 18 V9 Q7 7 9 7 H18" opacity=".65"/>
  <circle cx="11.5" cy="11.5" r="1.6" fill="currentColor" stroke="none"/>
</svg>`;

function ensureCss(doc = document) {
  if (doc.getElementById(CSS_ID)) return;
  const link = doc.createElement("link");
  link.id = CSS_ID;
  link.rel = "stylesheet";
  link.href = new URL("./cover.css", import.meta.url).href;
  doc.head.append(link);
}

function resolvePalette(palette) {
  if (Array.isArray(palette)) return palette;
  if (typeof palette === "string" && PALETTES[palette]) return PALETTES[palette];
  return PALETTES.forest;
}

function renderPaperArt(svgText, displaySize = 240, palette = "forest", doc = document) {
  try {
    const card = paperize(svgText, { displaySize, palette: resolvePalette(palette), blend: 0.5, borderPx: 6 });
    return doc !== document ? doc.adoptNode(card.svg) : card.svg;
  } catch {
    const wrap = doc.createElement("div");
    wrap.innerHTML = svgText;
    return wrap.querySelector("svg") || wrap;
  }
}

/**
 * Attach a 3D cloth front cover and "The End" back spread to `.book`.
 *
 * @param {HTMLElement} bookEl - the `.book` element
 * @param {object} [opts]
 * @param {string} [opts.title="Pip and the Wobbly Bridge"] - embossed story title
 * @param {string} [opts.subtitle="A Hand-Cut Paper Theatre"] - cover subtitle
 * @param {string} [opts.imprint="Paper Tales"] - top small-caps imprint
 * @param {string} [opts.category] - optional edition label on pasted bookplate
 * @param {string|string[]} [opts.palette="forest"] - palette key or Lab swatch array for cover hero art
 * @param {string} [opts.cloth] - custom cover cloth color
 * @param {string} [opts.cloth2] - custom cover shadow cloth color
 * @param {string} [opts.clothHighlight] - custom cover highlight cloth color
 * @param {string} [opts.foil] - custom gold foil tint
 * @param {string} [opts.heroSvg] - raw SVG string for the pasted paper label
 * @param {string} [opts.heroUrl] - URL to fetch SVG if heroSvg is omitted (defaults to fox-a.svg)
 * @param {boolean} [opts.startClosed=true] - start closed on the cloth cover
 * @param {number|null} [opts.autoOpenDelay=null] - optional ms delay before auto-opening
 * @param {boolean} [opts.autoRise=true] - add `.up` to bookEl when the cover finishes swinging open
 * @param {function} [opts.onOpening] - called immediately when the cover starts swinging
 * @param {function} [opts.onOpen] - called when the cover finishes opening into spread 1
 * @param {function} [opts.onTakeHome] - default callback for the "Take the cast home" button on The End
 * @param {function} [opts.onReadAgain] - default callback for "Read again" on The End
 * @param {function} [opts.onBack] - default callback for "Last page" on The End
 * @param {function} [opts.onLibrary] - default callback for "Story Library" on The End
 */
export function attachCover(bookEl, opts = {}) {
  if (!bookEl) throw new Error("attachCover requires the .book element");
  const doc = bookEl.ownerDocument || document;
  ensureCss(doc);

  // Clean up any previous cover attached to this book
  bookEl.querySelectorAll(".pt-front-cover, .pt-fore-edge, .pt-spine-edge, .pt-cover-cast, .pt-end-spread").forEach(n => n.remove());

  const cfg = {
    title: opts.title || "Pip and the Wobbly Bridge",
    subtitle: opts.subtitle || "A Hand-Cut Paper Theatre",
    imprint: opts.imprint || "Paper Tales",
    category: opts.category || "Paper Cut-Out Edition",
    palette: opts.palette || "forest",
    startClosed: opts.startClosed ?? true,
    autoOpenDelay: opts.autoOpenDelay ?? null,
    autoRise: opts.autoRise ?? true,
    onOpening: opts.onOpening || null,
    onOpen: opts.onOpen || null,
    onTakeHome: opts.onTakeHome || null,
    onReadAgain: opts.onReadAgain || null,
    onBack: opts.onBack || null,
    onLibrary: opts.onLibrary || null,
  };

  let state = cfg.startClosed ? "closed" : "open"; // "closed" | "opening" | "open"
  let atEnd = false;
  let heroSvgCache = opts.heroSvg || null;
  let timers = [];

  const later = (fn, ms) => {
    const id = setTimeout(() => {
      timers = timers.filter(t => t !== id);
      fn();
    }, ms);
    timers.push(id);
    return id;
  };
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };

  // 3D book-block thickness pieces (fore-edge, spine cap, lifting shadow)
  const foreEdge = doc.createElement("div");
  foreEdge.className = "pt-fore-edge";
  const spineEdge = doc.createElement("div");
  spineEdge.className = "pt-spine-edge";
  const castShadow = doc.createElement("div");
  castShadow.className = "pt-cover-cast";

  // Front cover board hinged on the spine
  const frontCover = doc.createElement("div");
  frontCover.className = "pt-front-cover";
  frontCover.setAttribute("role", "button");
  frontCover.setAttribute("tabindex", "0");
  frontCover.setAttribute("aria-label", `Open ${cfg.title}`);
  frontCover.innerHTML = `
    <div class="pt-cover-face pt-cover-front">
      <div class="pt-cover-frame"></div>
      <span class="pt-cover-corner tl">${CORNER_SVG}</span>
      <span class="pt-cover-corner tr">${CORNER_SVG}</span>
      <span class="pt-cover-corner bl">${CORNER_SVG}</span>
      <span class="pt-cover-corner br">${CORNER_SVG}</span>
      <div class="pt-cover-imprint">✦ <span class="pt-imprint-txt"></span> ✦</div>
      <div class="pt-cover-label">
        <div class="pt-cover-art"></div>
        <div class="pt-cover-label-cap"></div>
      </div>
      <div class="pt-cover-title-wrap">
        <h1 class="pt-cover-title"></h1>
        <div class="pt-cover-rule"></div>
        <p class="pt-cover-subtitle"></p>
      </div>
      <div class="pt-cover-cta"><span>Open the storybook</span> <span aria-hidden="true">→</span></div>
    </div>
    <div class="pt-cover-face pt-cover-back">
      <div class="pt-exlibris">
        <div class="pt-exlibris-orn" aria-hidden="true">❦</div>
        <small>Ex Libris</small>
        <strong>Paper Tales</strong>
      </div>
    </div>`;

  frontCover.querySelector(".pt-imprint-txt").textContent = cfg.imprint;
  frontCover.querySelector(".pt-cover-label-cap").textContent = cfg.category;
  frontCover.querySelector(".pt-cover-title").textContent = cfg.title;
  frontCover.querySelector(".pt-cover-subtitle").textContent = cfg.subtitle;

  // "The End" two-page closing spread
  const endSpread = doc.createElement("div");
  endSpread.className = "pt-end-spread";
  endSpread.innerHTML = `
    <div class="pt-end-page pt-end-left">
      <div>
        <div class="pt-end-kicker">Plate Finis</div>
        <h2 class="pt-end-heading">The End</h2>
        <p class="pt-end-story-title"></p>
      </div>
      <div class="pt-end-medallion"></div>
      <p class="pt-end-note">Every paper friend is ready to step off the page and into your hands.</p>
      <div class="pt-end-links">
        <button type="button" class="pt-end-ghost pt-btn-back">← Last page</button>
        <button type="button" class="pt-end-ghost pt-btn-again">↺ Read again</button>
        <button type="button" class="pt-end-ghost pt-btn-library">✦ Story Library</button>
      </div>
    </div>
    <div class="pt-end-page pt-end-right">
      <div class="pt-cut-card">
        <span class="pt-cut-scissors" aria-hidden="true">✂</span>
        <div>
          <div class="pt-cut-eyebrow">A4 Cut-Out Cast Sheet</div>
          <h3 class="pt-cut-title">Take the Cast Home</h3>
          <p class="pt-cut-desc">Print your story’s characters with every colour &amp; accessory you chose, ready for scissors and folding.</p>
        </div>
        <div class="pt-cut-steps">
          <span class="pt-cut-step">1. Print</span>
          <span class="pt-cut-step">2. Cut</span>
          <span class="pt-cut-step">3. Fold &amp; Play</span>
        </div>
        <button type="button" class="pt-take-home-btn">
          <span aria-hidden="true">✂</span>
          <span>Take the cast home</span>
        </button>
        <div class="pt-cut-footnote">Includes die-cut outlines &amp; stand tabs</div>
      </div>
    </div>`;

  endSpread.querySelector(".pt-end-story-title").textContent = cfg.title;

  bookEl.classList.add("pt-has-cover");
  bookEl.append(foreEdge, spineEdge, castShadow, frontCover, endSpread);

  const coverArt = frontCover.querySelector(".pt-cover-art");
  const endMedallion = endSpread.querySelector(".pt-end-medallion");

  function setTheme(theme = {}) {
    if (!theme || typeof theme !== "object") return;
    if (theme.cloth) bookEl.style.setProperty("--pt-cover-cloth", theme.cloth);
    if (theme.cloth2) bookEl.style.setProperty("--pt-cover-cloth-2", theme.cloth2);
    if (theme.clothHighlight) bookEl.style.setProperty("--pt-cover-cloth-hi", theme.clothHighlight);
    if (theme.foil) bookEl.style.setProperty("--pt-cover-foil", theme.foil);
    if (theme.palette) cfg.palette = theme.palette;
    if (theme.subtitle) {
      cfg.subtitle = theme.subtitle;
      frontCover.querySelector(".pt-cover-subtitle").textContent = theme.subtitle;
    }
    if (theme.category) {
      cfg.category = theme.category;
      frontCover.querySelector(".pt-cover-label-cap").textContent = theme.category;
    }
    if (theme.imprint) {
      cfg.imprint = theme.imprint;
      frontCover.querySelector(".pt-imprint-txt").textContent = theme.imprint;
    }
    if (theme.palette && heroSvgCache) {
      coverArt.replaceChildren(renderPaperArt(heroSvgCache, 240, cfg.palette, doc));
    }
  }

  // Apply initial custom theme if passed to attachCover
  setTheme(opts);

  function setHero(svgText, palette = cfg.palette) {
    if (!svgText) return;
    if (palette) cfg.palette = palette;
    heroSvgCache = svgText;
    coverArt.replaceChildren(renderPaperArt(svgText, 240, cfg.palette, doc));
    if (!endMedallion.childElementCount) {
      endMedallion.replaceChildren(renderPaperArt(svgText, 200, cfg.palette, doc));
    }
  }

  if (opts.heroSvg) {
    setHero(opts.heroSvg, cfg.palette);
  } else {
    const url = opts.heroUrl || DEFAULT_HERO_URL;
    fetch(url).then(r => (r.ok ? r.text() : null)).then(txt => txt && setHero(txt, cfg.palette)).catch(() => {});
  }

  function applyClosedClasses() {
    bookEl.classList.remove("pt-opening", "pt-halfway", "pt-open", "up");
    bookEl.classList.add("pt-closed");
  }

  function applyOpenClasses() {
    bookEl.classList.remove("pt-closed", "pt-opening", "pt-halfway");
    bookEl.classList.add("pt-open");
  }

  if (cfg.startClosed) applyClosedClasses();
  else applyOpenClasses();

  function open({ instant = false } = {}) {
    if (state !== "closed") return Promise.resolve();
    clearTimers();
    if (instant) {
      state = "open";
      frontCover.style.transition = "none";
      bookEl.style.transition = "none";
      applyOpenClasses();
      void frontCover.offsetWidth;
      frontCover.style.transition = "";
      bookEl.style.transition = "";
      if (cfg.autoRise) bookEl.classList.add("up");
      cfg.onOpen?.();
      return Promise.resolve();
    }

    state = "opening";
    cfg.onOpening?.();
    bookEl.classList.remove("pt-closed");
    bookEl.classList.add("pt-opening");

    return new Promise(resolve => {
      // Mid-swing: as the front board passes vertical (~90deg), reveal the open left spread underneath
      later(() => {
        bookEl.classList.add("pt-halfway");
      }, 405);

      // Swing complete: settle flat, then trigger pop-up cards to rise
      later(() => {
        state = "open";
        applyOpenClasses();
        if (cfg.autoRise) {
          void bookEl.offsetWidth;
          bookEl.classList.add("up");
        }
        cfg.onOpen?.();
        resolve();
      }, 1360);
    });
  }

  function close({ instant = false } = {}) {
    clearTimers();
    hideEnd();
    state = "closed";
    if (instant) {
      frontCover.style.transition = "none";
      bookEl.style.transition = "none";
      applyClosedClasses();
      void frontCover.offsetWidth;
      frontCover.style.transition = "";
      bookEl.style.transition = "";
    } else {
      applyClosedClasses();
    }
  }

  function setTitle(title, subtitle) {
    if (title != null) {
      cfg.title = title;
      frontCover.querySelector(".pt-cover-title").textContent = title;
      frontCover.setAttribute("aria-label", `Open ${title}`);
      endSpread.querySelector(".pt-end-story-title").textContent = title;
    }
    if (subtitle != null) {
      cfg.subtitle = subtitle;
      frontCover.querySelector(".pt-cover-subtitle").textContent = subtitle;
    }
  }

  // Active callbacks for The End spread
  let activeEndOpts = {};

  function showEnd(endOpts = {}) {
    activeEndOpts = endOpts;
    if (state === "closed") open({ instant: true });
    if (endOpts.title) setTitle(endOpts.title);

    // Optional live clone of the current character (preserving kid's recolours & crown!)
    if (endOpts.heroEl) {
      const clone = endOpts.heroEl.cloneNode(true);
      clone.style.transform = "";
      endMedallion.replaceChildren(doc !== clone.ownerDocument ? doc.adoptNode(clone) : clone);
    } else if (endOpts.heroSvg) {
      endMedallion.replaceChildren(renderPaperArt(endOpts.heroSvg, 200, endOpts.palette || cfg.palette, doc));
    } else if (heroSvgCache && !endMedallion.childElementCount) {
      endMedallion.replaceChildren(renderPaperArt(heroSvgCache, 200, cfg.palette, doc));
    }

    atEnd = true;
    bookEl.classList.add("pt-at-end");
    endSpread.classList.add("visible");
    void endSpread.offsetWidth;
    endSpread.classList.add("shown");
  }

  function hideEnd() {
    if (!atEnd) return;
    atEnd = false;
    endSpread.classList.remove("shown");
    bookEl.classList.remove("pt-at-end");
    later(() => {
      if (!atEnd) endSpread.classList.remove("visible");
    }, 420);
  }

  // Interactions (stopPropagation so book.js page-turn click listener doesn't fire underneath)
  const onCoverClick = e => {
    e.stopPropagation();
    if (state === "closed") open();
  };
  const onCoverKey = e => {
    if (state === "closed" && (e.key === "Enter" || e.key === " " || e.key === "ArrowRight")) {
      e.preventDefault();
      e.stopPropagation();
      open();
    }
  };
  frontCover.addEventListener("click", onCoverClick);
  frontCover.addEventListener("keydown", onCoverKey);

  endSpread.addEventListener("click", e => e.stopPropagation());
  endSpread.querySelector(".pt-take-home-btn").addEventListener("click", e => {
    e.stopPropagation();
    const fn = activeEndOpts.onTakeHome || cfg.onTakeHome;
    fn?.();
  });
  endSpread.querySelector(".pt-btn-again").addEventListener("click", e => {
    e.stopPropagation();
    hideEnd();
    const fn = activeEndOpts.onReadAgain || cfg.onReadAgain;
    fn?.();
  });
  endSpread.querySelector(".pt-btn-back").addEventListener("click", e => {
    e.stopPropagation();
    hideEnd();
    const fn = activeEndOpts.onBack || cfg.onBack;
    fn?.();
  });
  endSpread.querySelector(".pt-btn-library").addEventListener("click", e => {
    e.stopPropagation();
    const fn = activeEndOpts.onLibrary || cfg.onLibrary;
    if (fn) fn();
    else if (typeof window !== "undefined") window.location.href = "/";
  });

  if (cfg.startClosed && typeof cfg.autoOpenDelay === "number" && cfg.autoOpenDelay > 0) {
    later(() => {
      if (state === "closed") open();
    }, cfg.autoOpenDelay);
  }

  return {
    open,
    close,
    isOpen: () => state === "open",
    isClosed: () => state === "closed",
    isAtEnd: () => atEnd,
    setTitle,
    setTheme,
    setHero,
    showEnd,
    hideEnd,
    elements: { frontCover, endSpread },
    destroy() {
      clearTimers();
      frontCover.removeEventListener("click", onCoverClick);
      frontCover.removeEventListener("keydown", onCoverKey);
      [foreEdge, spineEdge, castShadow, frontCover, endSpread].forEach(n => n.remove());
      bookEl.classList.remove("pt-has-cover", "pt-closed", "pt-opening", "pt-halfway", "pt-open", "pt-at-end");
    },
  };
}
