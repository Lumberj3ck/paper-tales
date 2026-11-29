// Paper Tales cloth cover (3D spine swing) + "The End" editorial colophon spread.
import { paperize, PALETTES } from "../src/paperize.js";

const CSS_ID = "paper-tales-cover-css";
const DEFAULT_HERO_URL = new URL("../style-test/assets/fox-a.svg", import.meta.url).href;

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

function toSameOriginPath(rawUrl) {
  const u = new URL(String(rawUrl || ""), location.href);
  if (u.origin !== location.origin) throw new Error("Cross-origin asset blocked");
  return u.pathname.replace(/^\/+/, "") + u.search;
}

function renderPaperArt(svgText, displaySize = 240, palette = "forest", doc = document) {
  try {
    const card = paperize(svgText, { displaySize, palette: resolvePalette(palette), blend: 0.5, borderPx: 5 });
    return doc !== document ? doc.adoptNode(card.svg) : card.svg;
  } catch {
    const raw = String(svgText || "");
    let parsed = new DOMParser().parseFromString(raw, "image/svg+xml");
    let svg = parsed.querySelector("parsererror") ? null : parsed.querySelector("svg");
    if (!svg) {
      parsed = new DOMParser().parseFromString(raw, "text/html");
      svg = parsed.body?.querySelector("svg") || null;
    }
    if (svg) {
      svg.querySelectorAll("script, foreignObject").forEach(n => n.remove());
      return doc.importNode(svg, true);
    }
    return doc.createElement("div");
  }
}

export function attachCover(bookEl, opts = {}) {
  if (!bookEl) throw new Error("attachCover requires the .book element");
  const doc = bookEl.ownerDocument || document;
  ensureCss(doc);

  bookEl.querySelectorAll(".pt-front-cover, .pt-fore-edge, .pt-spine-edge, .pt-cover-cast, .pt-end-spread").forEach(n => n.remove());

  const cfg = {
    title: opts.title || "Pip and the Wobbly Bridge",
    subtitle: opts.subtitle || "A Hand-Cut Paper Theatre",
    imprint: opts.imprint || "Paper Tales",
    category: opts.category || "Paper Edition",
    palette: opts.palette || "forest",
    startClosed: opts.startClosed ?? false,
    autoOpenDelay: opts.autoOpenDelay ?? null,
    autoRise: opts.autoRise ?? true,
    onOpening: opts.onOpening || null,
    onOpen: opts.onOpen || null,
    onTakeHome: opts.onTakeHome || null,
    onReadAgain: opts.onReadAgain || null,
    onBack: opts.onBack || null,
    onLibrary: opts.onLibrary || null,
  };

  let state = cfg.startClosed ? "closed" : "open";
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

  const foreEdge = doc.createElement("div");
  foreEdge.className = "pt-fore-edge";
  const spineEdge = doc.createElement("div");
  spineEdge.className = "pt-spine-edge";
  const castShadow = doc.createElement("div");
  castShadow.className = "pt-cover-cast";

  const frontCover = doc.createElement("div");
  frontCover.className = "pt-front-cover";
  frontCover.setAttribute("role", "button");
  frontCover.setAttribute("tabindex", "0");
  frontCover.setAttribute("aria-label", `Open ${cfg.title}`);
  frontCover.innerHTML = `
    <div class="pt-cover-face pt-cover-front">
      <div class="pt-cover-frame"></div>
      <div class="pt-cover-imprint"><span class="pt-imprint-txt"></span></div>
      <div class="pt-cover-label">
        <div class="pt-cover-art"></div>
        <div class="pt-cover-label-cap"></div>
      </div>
      <div class="pt-cover-title-wrap">
        <h1 class="pt-cover-title"></h1>
        <p class="pt-cover-subtitle"></p>
      </div>
      <div class="pt-cover-cta"><span>Open book</span> <span aria-hidden="true">→</span></div>
    </div>
    <div class="pt-cover-face pt-cover-back">
      <div class="pt-exlibris">
        <small>Ex Libris</small>
        <strong>Paper Tales</strong>
      </div>
    </div>`;

  frontCover.querySelector(".pt-imprint-txt").textContent = cfg.imprint;
  frontCover.querySelector(".pt-cover-label-cap").textContent = cfg.category;
  frontCover.querySelector(".pt-cover-title").textContent = cfg.title;
  frontCover.querySelector(".pt-cover-subtitle").textContent = cfg.subtitle;

  const endSpread = doc.createElement("div");
  endSpread.className = "pt-end-spread";
  endSpread.innerHTML = `
    <div class="pt-end-page pt-end-left">
      <div>
        <div class="pt-end-kicker">Finis</div>
        <h2 class="pt-end-heading">The End</h2>
        <p class="pt-end-story-title"></p>
      </div>
      <div class="pt-end-medallion"></div>
      <p class="pt-end-note">Your custom cast is ready to print, cut out, and stand upright on real paper.</p>
      <div class="pt-end-links">
        <button type="button" class="pt-end-ghost pt-btn-back">← Last page</button>
        <button type="button" class="pt-end-ghost pt-btn-again">Read again</button>
        <button type="button" class="pt-end-ghost pt-btn-library">Library</button>
      </div>
    </div>
    <div class="pt-end-page pt-end-right">
      <div class="pt-cut-card">
        <div>
          <div class="pt-cut-eyebrow">A4 Cut-Out Cast Sheet</div>
          <h3 class="pt-cut-title">Take the Cast Home</h3>
          <p class="pt-cut-desc">Export every character with your colours and accessories, complete with smooth outer cut lines and fold-back stand tabs.</p>
        </div>
        <div class="pt-cut-steps">
          <span class="pt-cut-step">1. Print</span>
          <span class="pt-cut-step">2. Cut</span>
          <span class="pt-cut-step">3. Fold</span>
        </div>
        <button type="button" class="pt-take-home-btn">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="6" cy="7" r="2.7"/><circle cx="6" cy="17" r="2.7"/>
            <path d="M8.3 8.6L20 17"/><path d="M8.3 15.4L20 7"/>
          </svg>
          <span>Print cut-out sheet</span>
        </button>
        <div class="pt-cut-footnote">1:1 A4 vector PDF &amp; cutting-machine SVG</div>
      </div>
    </div>`;

  endSpread.querySelector(".pt-end-story-title").textContent = cfg.title;

  // Apply initial state WITHOUT transition so a closed cover never animates from open -> closed
  bookEl.classList.add("pt-instant", "pt-has-cover");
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
      coverArt.replaceChildren(renderPaperArt(heroSvgCache, 250, cfg.palette, doc));
    }
  }

  setTheme(opts);

  function setHero(svgText, palette = cfg.palette) {
    if (!svgText) return;
    if (palette) cfg.palette = palette;
    heroSvgCache = svgText;
    coverArt.replaceChildren(renderPaperArt(svgText, 250, cfg.palette, doc));
    endMedallion.replaceChildren(renderPaperArt(svgText, 200, cfg.palette, doc));
  }

  if (opts.heroSvg) {
    setHero(opts.heroSvg, cfg.palette);
  } else {
    const rel = toSameOriginPath(opts.heroUrl || DEFAULT_HERO_URL);
    fetch(`/${rel}`).then(r => (r.ok ? r.text() : null)).then(txt => txt && setHero(txt, cfg.palette)).catch(() => {});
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

  // Flush layout while pt-instant is active, then re-enable smooth transitions
  void bookEl.offsetWidth;
  bookEl.classList.remove("pt-instant");

  function open({ instant = false } = {}) {
    if (state !== "closed") return Promise.resolve();
    clearTimers();
    if (instant) {
      state = "open";
      bookEl.classList.add("pt-instant");
      applyOpenClasses();
      void bookEl.offsetWidth;
      bookEl.classList.remove("pt-instant");
      if (cfg.autoRise) bookEl.classList.add("up");
      cfg.onOpen?.();
      return Promise.resolve();
    }

    state = "opening";
    cfg.onOpening?.();
    bookEl.classList.remove("pt-closed");
    bookEl.classList.add("pt-opening");

    return new Promise(resolve => {
      later(() => {
        bookEl.classList.add("pt-halfway");
      }, 240);

      later(() => {
        state = "open";
        applyOpenClasses();
        if (cfg.autoRise) {
          void bookEl.offsetWidth;
          bookEl.classList.add("up");
        }
        cfg.onOpen?.();
        resolve();
      }, 760);
    });
  }

  function close({ instant = false } = {}) {
    clearTimers();
    hideEnd();
    state = "closed";
    if (instant) {
      bookEl.classList.add("pt-instant");
      applyClosedClasses();
      void bookEl.offsetWidth;
      bookEl.classList.remove("pt-instant");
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

  let activeEndOpts = {};

  function showEnd(endOpts = {}) {
    activeEndOpts = endOpts;
    if (state === "closed") open({ instant: true });
    if (endOpts.title) setTitle(endOpts.title);

    if (endOpts.heroEl) {
      const clone = endOpts.heroEl.cloneNode(true);
      clone.style.transform = "";
      clone.querySelectorAll(".part, g.accessory-pose").forEach(el => {
        el.style.transition = "none";
        el.style.transform = "";
        el.classList.remove("pt-part-hover");
      });
      const art = clone.querySelector("g.art[id]");
      if (art) {
        const oldId = art.id;
        const newId = `${oldId}-end`;
        art.id = newId;
        clone.querySelectorAll(`use[href="#${oldId}"]`).forEach(u => u.setAttribute("href", `#${newId}`));
      }
      endMedallion.replaceChildren(doc !== clone.ownerDocument ? doc.adoptNode(clone) : clone);
    } else if (endOpts.heroSvg) {
      endMedallion.replaceChildren(renderPaperArt(endOpts.heroSvg, 200, endOpts.palette || cfg.palette, doc));
    } else if (heroSvgCache) {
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
    }, 320);
  }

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
    (activeEndOpts.onTakeHome || cfg.onTakeHome)?.();
  });
  endSpread.querySelector(".pt-btn-again").addEventListener("click", e => {
    e.stopPropagation();
    hideEnd();
    (activeEndOpts.onReadAgain || cfg.onReadAgain)?.();
  });
  endSpread.querySelector(".pt-btn-back").addEventListener("click", e => {
    e.stopPropagation();
    hideEnd();
    (activeEndOpts.onBack || cfg.onBack)?.();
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
      bookEl.classList.remove("pt-has-cover", "pt-closed", "pt-opening", "pt-halfway", "pt-open", "pt-at-end", "pt-instant");
    },
  };
}
