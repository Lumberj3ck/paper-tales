// Night mode for Paper Tales: moonlit Lab palette shift, blue-grey paper borders,
// luminous glowing light parts (and sun → glowing moon), and reversible 1.2s transitions.
import { hexToLab, labToHex } from "../src/paperize.js";

const SVGNS = "http://www.w3.org/2000/svg";
const LIGHT_RE = /\b(lamp|lantern|window|windows|star|stars|moon|firefly|fireflies|glow|candle|light|lights|beacon|flame|ember|spark|torch)\b/i;
const SUN_RE = /\bsun\b/i;
const GROUND_RE = /\b(sand|dune|dunes|meadow|moss|lawn|ground|footpath|trail|lane|ripple|ripples|pebble|pebbles|sky|canopy|horizon|ridge|hill|hills|mesa|mesas|snowdrift|snow blanket|snow shadows|glade|mist|arch|sunset|band)\b/i;
const GROUND_KEEP_RE = /\b(river|water|lake|lagoon|wave|swell|foam|blossom|flower|rose|shell|berry|berries|star|sun|moon|firefly|lantern|cloud|bird|windmill|sailboat)\b/i;

// Curated moonlit palette anchored in rich starlit midnight indigo (#1c2b4a–#2c416b)
const NIGHT_PALETTE = [
  "#0f1a33", "#1c2b4a", "#233559", "#2c416b", "#3c5687", "#5a78ab", "#89a6cf", "#ccdcf0", // starlit midnight indigo → silver moonlight
  "#132b38", "#1d3e4d", "#295463", "#3b6e78", // moonlit pine & velvet teal
  "#68352e", "#8a4836", "#b26a43", // warm moonlit fox russet / rose / wood
  "#382e5c", "#50427a", "#72619e", // twilight plum / violet
].map(hexToLab);

const BORDER_DAY = "#fbf3df";
const BORDER_NIGHT = "#b6c5da";
const RIM_DAY = "#8c7253";
const RIM_NIGHT = "#3b4c6b";

const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);
const lerp = (a, b, t) => a + (b - a) * t;

function isHexColor(v) {
  return typeof v === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim());
}

/**
 * Compute the moonlit version of a daylight hex colour in CIE Lab.
 * Preserves warm skin, golden blond hair, roses, and foxes under moonlight,
 * while shifting cool/neutral and ground fills into rich starlit midnight indigo (#1c2b4a–#2c416b).
 */
export function moonlitColor(hex, kind = "normal") {
  if (!isHexColor(hex)) return hex;
  if (kind === "sun") return "#f8f4dc"; // daytime sun → pale luminous full moon
  if (kind === "light") {
    const [L, a, b] = hexToLab(hex);
    // Boost into warm glowing lantern gold/amber
    return labToHex([Math.max(84, L * 0.35 + 62), lerp(a, 6, 0.55), Math.max(32, lerp(b, 56, 0.65))]);
  }

  const [L, a, b] = hexToLab(hex);

  if (kind === "ground") {
    // Rich starlit midnight indigo (#1c2b4a–#2c416b) with preserved sculpting & path contrast
    const tL = Math.max(0, Math.min(1, (L - 18) / 78)) ** 1.45;
    const nL = 16 + tL * 15; // ~#1a2847 → #2c416b → #324a78 on sunlit trails
    const na = lerp(2.2, 4.2, tL);
    const nb = lerp(-21, -28, tL);
    return labToHex([nL, na, nb]);
  }

  const chroma = Math.hypot(a, b);
  const isWarmSkinGold = L > 55 && a > -4 && b > 8;              // warm peach skin, golden blond hair, amber scarves, honey gold
  const isWarmRich = (a > 12 && b > 6) || (a > 20 && b > -10);   // fox russet, crimson roses, warm terracotta
  const isGreen = a < -4 && b > 4;                               // foliage, pines, emerald coats, grass
  const isNearWhite = !isWarmSkinGold && L > 76 && chroma < 16;

  // Keep warm skin, golden blond hair & amber accents luminous and alive under moonlight
  if (isWarmSkinGold) {
    const nL = Math.max(46, L * 0.78);
    const na = a * 0.86;
    const nb = b * 0.76 - 2;
    return labToHex([nL, na, nb]);
  }

  let nL;
  if (isNearWhite) {
    nL = 65 + (L - 76) * 0.72; // creams/whites → luminous silver-blue moonlight
  } else if (isWarmRich) {
    nL = Math.max(28, 18 + (L / 100) ** 1.04 * 62); // warm reds/oranges (fox, roses, cloak) stay enchanting
  } else if (isGreen) {
    nL = 12 + (L / 100) ** 1.42 * 42; // foliage settles into rich velvet moonlit pine-teal
  } else {
    nL = 15 + (L / 100) ** 1.24 * 34; // cool/neutral fills deepen into starlit midnight indigo
  }

  let na, nb;
  if (isGreen) {
    na = a * 0.46 - 3;
    nb = b * 0.08 - 21;
  } else if (isWarmRich) {
    na = a * 0.84;
    nb = b * 0.76 - 3;
  } else if (isNearWhite) {
    na = a * 0.25 - 1.5;
    nb = b * 0.2 - 11;
  } else {
    // Pull cool/neutral fills toward starlit midnight indigo rather than flat slate grey
    na = a * 0.45 + 2.4;
    nb = Math.min(-18, b * 0.35 - 23);
  }

  // Gentle harmonic pull toward nearest midnight-indigo night swatch
  let best = NIGHT_PALETTE[0], bd = Infinity;
  for (const q of NIGHT_PALETTE) {
    const d = (nL - q[0]) ** 2 + (na - q[1]) ** 2 + (nb - q[2]) ** 2;
    if (d < bd) { bd = d; best = q; }
  }
  const pull = isWarmRich ? 0.08 : isNearWhite ? 0.16 : 0.28;
  return labToHex([lerp(nL, best[0], pull), lerp(na, best[1], pull), lerp(nb, best[2], pull)]);
}

function mixLab(hexA, hexB, t) {
  if (t <= 0) return hexA;
  if (t >= 1) return hexB;
  const a = hexToLab(hexA), b = hexToLab(hexB);
  return labToHex([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]);
}

function partKind(name = "", isFlatGround = false) {
  if (SUN_RE.test(name)) return "sun";
  if (LIGHT_RE.test(name)) return "light";
  if (!GROUND_KEEP_RE.test(name) && (isFlatGround || GROUND_RE.test(name))) return "ground";
  return "normal";
}

// Per-card night animation & glow state
const stateMap = new WeakMap();
let glowUid = 0;

function ensureGlowLayers(card) {
  const svg = card.svg;
  let defs = svg.querySelector("defs");
  if (!defs) {
    defs = document.createElementNS(SVGNS, "defs");
    svg.prepend(defs);
  }
  const art = svg.querySelector("g.art");
  if (!art) return { back: null, front: null };

  const scale = card.scale || 1;
  let back = svg.querySelector("g.night-glow-back");
  let front = svg.querySelector("g.night-glow-front");
  if (back && front) return { back, front };

  const id = ++glowUid;
  const vb = card.viewBox || [0, 0, 1000, 1000];
  const pad = Math.max(vb[2], vb[3]) * 0.45;
  const fx = vb[0] - pad, fy = vb[1] - pad, fw = vb[2] + 2 * pad, fh = vb[3] + 2 * pad;

  // Soft tight moon rim halo (kept inside card layout box so Chromium 3D compositor never clips)
  const fMoon = document.createElementNS(SVGNS, "filter");
  fMoon.setAttribute("id", `nglow-moon-${id}`);
  fMoon.setAttribute("filterUnits", "userSpaceOnUse");
  fMoon.setAttribute("x", fx); fMoon.setAttribute("y", fy);
  fMoon.setAttribute("width", fw); fMoon.setAttribute("height", fh);
  fMoon.innerHTML = `
    <feGaussianBlur in="SourceGraphic" stdDeviation="${5.5 / scale}" result="tight"/>
    <feMerge><feMergeNode in="tight"/></feMerge>`;
  defs.append(fMoon);

  // Warm golden glow for lanterns, windows, stars, fireflies (placed in front of .art)
  const fWarm = document.createElementNS(SVGNS, "filter");
  fWarm.setAttribute("id", `nglow-warm-${id}`);
  fWarm.setAttribute("filterUnits", "userSpaceOnUse");
  fWarm.setAttribute("x", fx); fWarm.setAttribute("y", fy);
  fWarm.setAttribute("width", fw); fWarm.setAttribute("height", fh);
  fWarm.innerHTML = `
    <feGaussianBlur in="SourceGraphic" stdDeviation="${13 / scale}" result="wide"/>
    <feGaussianBlur in="SourceGraphic" stdDeviation="${4.5 / scale}" result="tight"/>
    <feMerge><feMergeNode in="wide"/><feMergeNode in="tight"/></feMerge>`;
  defs.append(fWarm);

  back = document.createElementNS(SVGNS, "g");
  back.classList.add("night-glow-back");
  back.setAttribute("pointer-events", "none");
  back.setAttribute("filter", `url(#nglow-moon-${id})`);
  back.style.opacity = "0";
  art.before(back);

  front = document.createElementNS(SVGNS, "g");
  front.classList.add("night-glow-front");
  front.setAttribute("pointer-events", "none");
  front.setAttribute("filter", `url(#nglow-warm-${id})`);
  front.style.opacity = "0";
  front.style.mixBlendMode = "screen";
  art.after(front);

  return { back, front };
}

function rebuildGlows(card) {
  const svg = card.svg;
  const lightParts = [...svg.querySelectorAll(".art .part")].filter(g => {
    const k = partKind(g.dataset.part);
    return k === "sun" || k === "light";
  });
  if (!lightParts.length) return null;

  const { back, front } = ensureGlowLayers(card);
  if (!back || !front) return null;
  back.innerHTML = "";
  front.innerHTML = "";

  for (const g of lightParts) {
    const kind = partKind(g.dataset.part);
    const clone = document.createElementNS(SVGNS, "g");
    if (g.getAttribute("transform")) clone.setAttribute("transform", g.getAttribute("transform"));
    for (const s of g.children) {
      const c = s.cloneNode(true);
      c.removeAttribute("stroke");
      if (kind === "sun") {
        // Outer silver-ivory moon halo behind the hills
        c.setAttribute("fill", "#d8e6ff");
        c.setAttribute("fill-opacity", "0.82");
        clone.append(c);
      } else {
        // Warm golden lantern/window/star glow
        c.setAttribute("fill", "#ffd26a");
        c.setAttribute("fill-opacity", "0.9");
        clone.append(c);
      }
    }
    if (kind === "sun") {
      back.append(clone);
    } else {
      front.append(clone);
    }
  }
  return { back, front };
}

/** Snapshot daylight fills (respecting any custom recolours made before nightifying). */
function syncDaySnapshot(card) {
  const svg = card.svg;
  const isFlatGround = Boolean(svg.closest(".slot.flat"));
  for (const g of svg.querySelectorAll(".art .part")) {
    // accessories (crown, hat, flower) keep their day colours at night, like a light — but get no glow halo
    const kind = g.closest("[data-accessory]") ? "light" : partKind(g.dataset.part, isFlatGround);
    for (const el of g.children) {
      const cur = el.getAttribute("fill");
      if (!isHexColor(cur)) continue;
      // Refresh dayFill if never stored, or if externally recoloured since our last write
      if (!el.dataset.dayFill || (el.dataset.nightApplied && cur !== el.dataset.nightApplied)) {
        el.dataset.dayFill = cur;
        el.dataset.nightFill = moonlitColor(cur, kind);
      }
    }
  }
  // Snapshot filter feFlood colours (border & inner cut rim)
  const floods = [...svg.querySelectorAll("defs filter[id^='paper-'] feFlood")];
  floods.forEach((fl, idx) => {
    if (!fl.dataset.dayFlood) {
      fl.dataset.dayFlood = fl.getAttribute("flood-color") || (idx === 0 ? BORDER_DAY : RIM_DAY);
      fl.dataset.nightFlood = idx === 0 ? BORDER_NIGHT : RIM_NIGHT;
    }
    if (idx === 1 && !fl.dataset.dayOpacity) {
      fl.dataset.dayOpacity = fl.getAttribute("flood-opacity") || "0.55";
    }
  });
}

function applyNightAmount(card, amount) {
  const t = Math.max(0, Math.min(1, amount));
  const svg = card.svg;

  for (const g of svg.querySelectorAll(".art .part")) {
    for (const el of g.children) {
      if (!el.dataset.dayFill || !el.dataset.nightFill) continue;
      const col = mixLab(el.dataset.dayFill, el.dataset.nightFill, t);
      el.setAttribute("fill", col);
      el.dataset.nightApplied = col;
    }
  }

  const floods = [...svg.querySelectorAll("defs filter[id^='paper-'] feFlood")];
  floods.forEach((fl, idx) => {
    if (!fl.dataset.dayFlood) return;
    fl.setAttribute("flood-color", mixLab(fl.dataset.dayFlood, fl.dataset.nightFlood, t));
    if (idx === 1 && fl.dataset.dayOpacity) {
      fl.setAttribute("flood-opacity", String(lerp(+fl.dataset.dayOpacity, 0.7, t).toFixed(3)));
    }
  });

  const back = svg.querySelector("g.night-glow-back");
  const front = svg.querySelector("g.night-glow-front");
  if (back) back.style.opacity = String(t);
  if (front) front.style.opacity = String(t);

  svg.dataset.nightAmount = String(t);
}

/**
 * Shift a paperize() card toward a moonlit palette (animated over ~1.2s by default).
 * @param {object} card - returned by paperize()
 * @param {object} [opts] - { amount: 0..1 (default 1), duration: ms (default 1200) }
 * @returns {Promise<void>} resolves when transition finishes
 */
export function nightify(card, { amount = 1, duration = 1200 } = {}) {
  if (!card?.svg) return Promise.resolve();
  const svg = card.svg;
  syncDaySnapshot(card);
  if (amount > 0) rebuildGlows(card);

  let st = stateMap.get(svg);
  if (!st) { st = { current: 0, target: 0, raf: null }; stateMap.set(svg, st); }
  if (st.raf) { cancelAnimationFrame(st.raf); st.raf = null; }

  const from = st.current;
  const to = Math.max(0, Math.min(1, amount));
  st.target = to;

  if (duration <= 0 || Math.abs(to - from) < 0.001) {
    st.current = to;
    applyNightAmount(card, to);
    return Promise.resolve();
  }

  return new Promise(resolve => {
    const t0 = performance.now();
    function step(now) {
      const p = Math.min(1, (now - t0) / duration);
      st.current = lerp(from, to, ease(p));
      applyNightAmount(card, st.current);
      if (p < 1) {
        st.raf = requestAnimationFrame(step);
      } else {
        st.raf = null;
        resolve();
      }
    }
    st.raf = requestAnimationFrame(step);
  });
}

/** Restore a card smoothly to daylight. */
export function daylight(card, { duration = 1200 } = {}) {
  return nightify(card, { amount: 0, duration });
}

/** Current night amount (0..1) on a card. */
export function getNightAmount(card) {
  return stateMap.get(card?.svg)?.target ?? 0;
}

// ---------- Page / table / set-dressing night mode ----------

const STYLE_ID = "paper-tales-night-css";
const NIGHT_CSS = `
@property --table-1 { syntax: "<color>"; inherits: true; initial-value: #34494a; }
@property --table-2 { syntax: "<color>"; inherits: true; initial-value: #172120; }
@property --paper { syntax: "<color>"; inherits: true; initial-value: #faf2e0; }
@property --paper-2 { syntax: "<color>"; inherits: true; initial-value: #f4e8cd; }
@property --gutter { syntax: "<color>"; inherits: true; initial-value: #dccaa3; }
@property --paper-edge { syntax: "<color>"; inherits: true; initial-value: #efe2c6; }
@property --paper-veil { syntax: "<color>"; inherits: true; initial-value: rgba(255,251,240,0.5); }
@property --ink { syntax: "<color>"; inherits: true; initial-value: #3b2a22; }
@property --cloth { syntax: "<color>"; inherits: true; initial-value: #7b2f2b; }
@property --cloth-2 { syntax: "<color>"; inherits: true; initial-value: #5d221f; }
@property --drop-cap { syntax: "<color>"; inherits: true; initial-value: #a3412c; }
@property --meta-ink { syntax: "<color>"; inherits: true; initial-value: #8d6e50; }
@property --meta-ink-2 { syntax: "<color>"; inherits: true; initial-value: #a88c6c; }
@property --stack-col { syntax: "<color>"; inherits: true; initial-value: #dccbaa; }

:root {
  --paper-edge: #efe2c6;
  --paper-veil: rgba(255,251,240,0.5);
  --drop-cap: #a3412c;
  --meta-ink: #8d6e50;
  --meta-ink-2: #a88c6c;
  --stack-col: #dccbaa;
  transition:
    --table-1 1.2s ease-in-out, --table-2 1.2s ease-in-out,
    --paper 1.2s ease-in-out, --paper-2 1.2s ease-in-out,
    --gutter 1.2s ease-in-out, --paper-edge 1.2s ease-in-out,
    --paper-veil 1.2s ease-in-out, --ink 1.2s ease-in-out,
    --cloth 1.2s ease-in-out, --cloth-2 1.2s ease-in-out,
    --drop-cap 1.2s ease-in-out, --meta-ink 1.2s ease-in-out,
    --meta-ink-2 1.2s ease-in-out, --stack-col 1.2s ease-in-out;
}
:root.night-theme, .book.night {
  --table-1: #162442;
  --table-2: #060b16;
  --paper: #23304a;
  --paper-2: #1b263c;
  --gutter: #0f1626;
  --paper-edge: #2c3b59;
  --paper-veil: rgba(20, 30, 52, 0.28);
  --ink: #eae4d3;
  --cloth: #2a1e38;
  --cloth-2: #160f21;
  --drop-cap: #f2be63;
  --meta-ink: #9eb3d1;
  --meta-ink-2: #7b91b3;
  --stack-col: #31405c;
}

.page.left {
  background-image:
    linear-gradient(var(--paper-veil), var(--paper-veil)),
    var(--grain),
    linear-gradient(to right, var(--paper-edge) 0%, var(--paper) 8%, var(--paper-2) 82%, var(--gutter) 100%) !important;
}
.page.right {
  background-image:
    linear-gradient(var(--paper-veil), var(--paper-veil)),
    var(--grain),
    linear-gradient(to left, var(--paper-edge) 0%, var(--paper) 8%, var(--paper-2) 82%, var(--gutter) 100%) !important;
}
.leaf {
  background-image:
    linear-gradient(var(--paper-veil), var(--paper-veil)),
    var(--grain),
    linear-gradient(to left, var(--paper-edge), var(--paper) 10%, var(--paper-2) 85%, var(--gutter)) !important;
}
.stack { background: var(--stack-col) !important; }
.edge { transition: filter 1.2s ease-in-out; }
.book.night .edge { filter: brightness(0.32) hue-rotate(175deg) saturate(1.4); }
.text { color: var(--ink); transition: color 1.2s ease-in-out; }
.text::first-letter { color: var(--drop-cap) !important; transition: color 1.2s ease-in-out; }
.plate { color: var(--meta-ink) !important; }
.plate b, .folio, .title-line { color: var(--meta-ink-2) !important; }
.book.night .up .shadow, .book.night.up .shadow { opacity: 0.34; }
.book.night .contact { background: radial-gradient(closest-side, rgba(8,14,30,.58), transparent); }

/* Starry backdrop sky & moonlight wash behind the book */
.night-sky {
  position: fixed; inset: 0; pointer-events: none; z-index: 0;
  opacity: 0; transition: opacity 1.2s ease-in-out;
  background:
    radial-gradient(14% 20% at 66% 24%, rgba(255, 248, 220, 0.24), rgba(186, 214, 255, 0.12) 48%, transparent 100%),
    radial-gradient(46% 42% at 66% 24%, rgba(154, 194, 255, 0.16), rgba(95, 138, 214, 0.05) 55%, transparent 82%),
    radial-gradient(60% 50% at 28% 18%, rgba(100, 128, 200, 0.08), transparent 72%);
}
:root.night-theme .night-sky { opacity: 1; }
.night-sky svg { width: 100%; height: 100%; display: block; }
.night-star { animation: pt-twinkle var(--tw, 3.6s) ease-in-out infinite alternate var(--td, 0s); transform-box: fill-box; transform-origin: center; }
@keyframes pt-twinkle { 0% { opacity: 0.35; transform: scale(0.85); } 100% { opacity: 1; transform: scale(1.12); } }

/* Subtle golden fireflies hovering in 3D space above the pop-up meadow at night */
.night-fireflies {
  position: absolute; inset: 0; pointer-events: none; transform-style: preserve-3d;
  opacity: 0; transition: opacity 1.2s ease-in-out;
}
.book.night:not(.pt-closed):not(.pt-at-end) .night-fireflies { opacity: 1; }
.book.pt-closed .night-fireflies,
.book.pt-at-end .night-fireflies { opacity: 0 !important; visibility: hidden; pointer-events: none; }
.night-firefly-slot {
  position: absolute; width: 0; height: 0; transform-style: preserve-3d;
  transform: translateZ(var(--fz, 42px));
}
.night-firefly {
  position: absolute; left: -11px; top: -11px; width: 22px; height: 22px; border-radius: 50%;
  background: radial-gradient(circle, #fffbe0 0%, #ffd96a 26%, rgba(255, 204, 72, 0.28) 54%, rgba(255, 190, 50, 0) 76%);
  transform: rotateX(-82deg);
  animation: pt-float var(--fd, 4.5s) ease-in-out infinite alternate var(--fdel, 0s);
}
@keyframes pt-float {
  0% { transform: rotateX(-82deg) translate(0, 0) scale(0.85); opacity: 0.6; }
  50% { opacity: 1; }
  100% { transform: rotateX(-82deg) translate(var(--fx, 10px), var(--fy, -10px)) scale(1.18); opacity: 0.85; }
}
`;

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement("style");
  st.id = STYLE_ID;
  st.textContent = NIGHT_CSS;
  document.head.append(st);
}

function ensureStarfield() {
  if (document.querySelector(".night-sky")) return;
  const sky = document.createElement("div");
  sky.className = "night-sky";
  sky.setAttribute("aria-hidden", "true");
  // Deterministic storybook starfield in the upper sky behind the pop-up silhouettes
  let seed = 42;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const shapes = [];
  for (let i = 0; i < 62; i++) {
    const x = +(rnd() * 1440).toFixed(1);
    const y = +(rnd() * 440).toFixed(1);
    const r = +(0.9 + rnd() ** 2 * 2.2).toFixed(2);
    const warm = rnd() > 0.45;
    const fill = warm ? "#fff2c6" : "#dceaff";
    const tw = (2.6 + rnd() * 3.4).toFixed(2) + "s";
    const td = (-rnd() * 4).toFixed(2) + "s";
    if (i < 12) {
      // Delicate 4-point storybook paper sparkle
      const s = r * 2.8, q = s * 0.24;
      shapes.push(`<path class="night-star" style="--tw:${tw};--td:${td}" fill="${fill}" d="M${x} ${y - s} Q${x + q} ${y - q} ${x + s} ${y} Q${x + q} ${y + q} ${x} ${y + s} Q${x - q} ${y + q} ${x - s} ${y} Q${x - q} ${y - q} ${x} ${y - s}Z"/>`);
    } else {
      shapes.push(`<circle class="night-star" style="--tw:${tw};--td:${td}" cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`);
    }
  }
  sky.innerHTML = `<svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMin slice">${shapes.join("")}</svg>`;
  const scene = document.querySelector(".scene");
  if (scene) scene.before(sky);
  else document.body.prepend(sky);
}

function ensureFireflies(bookEl) {
  if (!bookEl || bookEl.querySelector(".night-fireflies")) return;
  const layer = document.createElement("div");
  layer.className = "night-fireflies";
  layer.setAttribute("aria-hidden", "true");
  // [x, y, zHeight, dx, dy, duration, delay]
  const spots = [
    [235, 365, 58, 10, -10, 4.2, -0.8],
    [495, 345, 76, -8, -12, 5.1, -2.1],
    [612, 465, 34, 10, -8,  3.8, -1.3],
    [895, 330, 68, -10, -10, 4.7, -3.0],
    [985, 485, 42, 8, -9,   4.4, -0.4],
    [300, 480, 46, -8, -8,  5.3, -2.6],
  ];
  layer.innerHTML = spots.map(([x, y, z, fx, fy, fd, fdel]) =>
    `<div class="night-firefly-slot" style="left:${x}px;top:${y}px;--fz:${z}px"><i class="night-firefly" style="--fx:${fx}px;--fy:${fy}px;--fd:${fd}s;--fdel:${fdel}s"></i></div>`
  ).join("");
  bookEl.append(layer);
}

/**
 * Switch the book's table, page paper, typography, starfield and fireflies between night and day.
 * @param {HTMLElement} bookEl - the .book element
 * @param {boolean|object} [onOrOpts=true] - true for night, false for day, or { on, stars, fireflies }
 */
export function nightPage(bookEl, onOrOpts = true, opts = {}) {
  const on = typeof onOrOpts === "boolean" ? onOrOpts : (onOrOpts?.on ?? true);
  const cfg = typeof onOrOpts === "object" && onOrOpts !== null ? onOrOpts : opts;
  const { stars = true, fireflies = true } = cfg;

  ensureStyle();
  if (stars) ensureStarfield();
  if (fireflies && bookEl) ensureFireflies(bookEl);

  document.documentElement.classList.toggle("night-theme", on);
  if (bookEl) bookEl.classList.toggle("night", on);
  return on;
}

/** Restore the book page and table to daylight. */
export function dayPage(bookEl) {
  return nightPage(bookEl, false);
}

/** Convenience: switch both the book page and an array of cards ({card} or raw paperize card) together. */
export function setNightMode(bookEl, cards = [], on = true, opts = {}) {
  nightPage(bookEl, on, opts);
  const { amount = 1, duration = 1200 } = opts;
  return Promise.all(
    cards.map(c => {
      const card = c?.card || c;
      return on ? nightify(card, { amount, duration }) : daylight(card, { duration });
    })
  );
}
