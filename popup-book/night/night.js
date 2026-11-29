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
const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

function isHexColor(v) {
  return typeof v === "string" && v.length >= 4 && v.charCodeAt(0) === 35 && HEX_COLOR_RE.test(v.trim());
}

const moonlitCache = new Map();
const MAX_MOONLIT_CACHE = 4096;

/**
 * Compute the moonlit version of a daylight hex colour in CIE Lab.
 * Preserves warm skin, golden blond hair, roses, and foxes under moonlight,
 * while shifting cool/neutral and ground fills into rich starlit midnight indigo (#1c2b4a–#2c416b).
 */
export function moonlitColor(hex, kind = "normal") {
  if (!isHexColor(hex)) return hex;
  if (kind === "sun") return "#f8f4dc"; // daytime sun → pale luminous full moon
  const cacheKey = `${kind}|${hex}`;
  const hit = moonlitCache.get(cacheKey);
  if (hit) return hit;

  let out;
  if (kind === "light") {
    const [L, a, b] = hexToLab(hex);
    // Boost into warm glowing lantern gold/amber
    out = labToHex([Math.max(84, L * 0.35 + 62), lerp(a, 6, 0.55), Math.max(32, lerp(b, 56, 0.65))]);
  } else {
    const [L, a, b] = hexToLab(hex);

    if (kind === "ground") {
      // Rich starlit midnight indigo (#1c2b4a–#2c416b) with preserved sculpting & path contrast
      const tL = Math.max(0, Math.min(1, (L - 18) / 78)) ** 1.45;
      const nL = 16 + tL * 15; // ~#1a2847 → #2c416b → #324a78 on sunlit trails
      const na = lerp(2.2, 4.2, tL);
      const nb = lerp(-21, -28, tL);
      out = labToHex([nL, na, nb]);
    } else {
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
        out = labToHex([nL, na, nb]);
      } else {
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
        for (let i = 0; i < NIGHT_PALETTE.length; i++) {
          const q = NIGHT_PALETTE[i];
          const d0 = nL - q[0], d1 = na - q[1], d2 = nb - q[2];
          const d = d0 * d0 + d1 * d1 + d2 * d2;
          if (d < bd) { bd = d; best = q; }
        }
        const pull = isWarmRich ? 0.08 : isNearWhite ? 0.16 : 0.28;
        out = labToHex([lerp(nL, best[0], pull), lerp(na, best[1], pull), lerp(nb, best[2], pull)]);
      }
    }
  }

  if (moonlitCache.size < MAX_MOONLIT_CACHE) moonlitCache.set(cacheKey, out);
  return out;
}

function mixLabTuple(dayFill, nightFill, dayLab, nightLab, t) {
  if (t <= 0) return dayFill;
  if (t >= 1) return nightFill;
  return labToHex([
    dayLab[0] + (nightLab[0] - dayLab[0]) * t,
    dayLab[1] + (nightLab[1] - dayLab[1]) * t,
    dayLab[2] + (nightLab[2] - dayLab[2]) * t,
  ]);
}

function partKind(name = "", isFlatGround = false) {
  if (SUN_RE.test(name)) return "sun";
  if (LIGHT_RE.test(name)) return "light";
  if (!GROUND_KEEP_RE.test(name) && (isFlatGround || GROUND_RE.test(name))) return "ground";
  return "normal";
}

// Per-card night animation, compiled color-pair table & glow state
const stateMap = new WeakMap();

function getCardState(svg) {
  let st = stateMap.get(svg);
  if (!st) {
    st = {
      current: 0,
      target: 0,
      appliedFinal: -1,
      colorPairs: null,
      elLastCol: new WeakMap(),
      cutBorder: null,
      cutRim: null,
      floods: null,
      back: null,
      front: null,
      glowParts: null,
      anim: null,
    };
    stateMap.set(svg, st);
  }
  return st;
}

function ensureGlowLayers(card, st) {
  if (st.back && st.front && st.back.isConnected && st.front.isConnected) {
    return { back: st.back, front: st.front };
  }
  const svg = card.svg;
  const art = svg.querySelector("g.art");
  if (!art) return { back: null, front: null };

  let back = svg.querySelector("g.night-glow-back");
  let front = svg.querySelector("g.night-glow-front");
  if (!back || !front) {
    // Pure vector soft-opacity halos (zero feGaussianBlur SVG filters for 60fps performance)
    back = document.createElementNS(SVGNS, "g");
    back.classList.add("night-glow-back");
    back.setAttribute("pointer-events", "none");
    back.style.opacity = "0";
    art.before(back);

    front = document.createElementNS(SVGNS, "g");
    front.classList.add("night-glow-front");
    front.setAttribute("pointer-events", "none");
    front.style.opacity = "0";
    art.after(front);
  }
  st.back = back;
  st.front = front;
  return { back, front };
}

function rebuildGlows(card, st) {
  const svg = card.svg;
  const parts = svg.querySelectorAll(".art .part");
  const lightParts = [];
  for (let i = 0; i < parts.length; i++) {
    const g = parts[i];
    const k = partKind(g.dataset.part);
    if (k === "sun" || k === "light") lightParts.push({ g, kind: k });
  }
  if (!lightParts.length) {
    st.glowParts = [];
    return null;
  }

  // Skip redundant cloning when glow layers are already built for the exact same light parts
  if (
    st.glowParts &&
    st.glowParts.length === lightParts.length &&
    st.back && st.front &&
    st.glowParts.every((el, idx) => el === lightParts[idx].g)
  ) {
    return { back: st.back, front: st.front };
  }

  const { back, front } = ensureGlowLayers(card, st);
  if (!back || !front) return null;
  const backFrag = document.createDocumentFragment();
  const frontFrag = document.createDocumentFragment();

  const scale = card.scale || 1;
  const sunSW = String((16 / scale).toFixed(1));
  const lightSW = String((14 / scale).toFixed(1));
  for (let i = 0; i < lightParts.length; i++) {
    const { g, kind } = lightParts[i];
    const clone = document.createElementNS(SVGNS, "g");
    const tf = g.getAttribute("transform");
    if (tf) clone.setAttribute("transform", tf);
    const ch = g.children;
    for (let j = 0; j < ch.length; j++) {
      const c = ch[j].cloneNode(true);
      if (kind === "sun") {
        c.setAttribute("fill", "#dbe8ff");
        c.setAttribute("fill-opacity", "0.28");
        c.setAttribute("stroke", "#dbe8ff");
        c.setAttribute("stroke-opacity", "0.22");
        c.setAttribute("stroke-width", sunSW);
        c.setAttribute("stroke-linejoin", "round");
      } else {
        c.setAttribute("fill", "#ffd97d");
        c.setAttribute("fill-opacity", "0.35");
        c.setAttribute("stroke", "#ffd26a");
        c.setAttribute("stroke-opacity", "0.28");
        c.setAttribute("stroke-width", lightSW);
        c.setAttribute("stroke-linejoin", "round");
      }
      clone.append(c);
    }
    if (kind === "sun") backFrag.append(clone);
    else frontFrag.append(clone);
  }
  back.replaceChildren(backFrag);
  front.replaceChildren(frontFrag);
  st.glowParts = lightParts.map(x => x.g);
  return { back, front };
}

/**
 * Snapshot daylight fills (respecting any custom recolours made before nightifying)
 * and compile a deduplicated CIE-Lab color-pair table with zero read/write interleaving.
 * Returns true if any fill snapshot changed or newly appeared.
 */
function syncDaySnapshot(card, st) {
  const svg = card.svg;
  const isFlatGround = Boolean(svg.closest?.(".slot.flat"));
  let dirty = false;

  const pairMap = new Map();
  const pendingWrites = [];

  // Pass 1: Pure DOM reads (ZERO DOM writes inside this loop!)
  const partNodes = svg.querySelectorAll(".art .part");
  for (let i = 0; i < partNodes.length; i++) {
    const g = partNodes[i];
    const isAcc = Boolean(g.dataset.accessory || g.closest?.("[data-accessory]"));
    const kind = isAcc ? "light" : partKind(g.dataset.part, isFlatGround);
    const ch = g.children;
    for (let j = 0; j < ch.length; j++) {
      const el = ch[j];
      const cur = el.getAttribute("fill");
      if (!isHexColor(cur)) continue;
      let dayFill = el.dataset.dayFill;
      let nightFill = el.dataset.nightFill;
      const expected = st.elLastCol.get(el) || el.dataset.nightApplied;
      if (!dayFill || !nightFill || (expected && cur !== expected)) {
        dayFill = cur;
        nightFill = moonlitColor(cur, kind);
        pendingWrites.push(el, dayFill, nightFill);
        dirty = true;
      }
      const pairKey = `${dayFill}|${nightFill}`;
      let pair = pairMap.get(pairKey);
      if (!pair) {
        pair = {
          dayFill,
          nightFill,
          dayLab: hexToLab(dayFill),
          nightLab: hexToLab(nightFill),
          lastCol: null,
          targets: [],
        };
        pairMap.set(pairKey, pair);
      }
      pair.targets.push({ el, hasSeam: Boolean(el.dataset.seam) });
    }
  }

  // Border / rim / legacy flood reads
  const cutBorderEl = svg.querySelector("use.cut-border");
  let borderWrite = null;
  if (cutBorderEl) {
    let dayStroke = cutBorderEl.dataset.dayStroke;
    let nightStroke = cutBorderEl.dataset.nightStroke;
    if (!dayStroke) {
      dayStroke = cutBorderEl.getAttribute("stroke") || BORDER_DAY;
      nightStroke = BORDER_NIGHT;
      borderWrite = { el: cutBorderEl, dayStroke, nightStroke };
      dirty = true;
    }
    st.cutBorder = {
      el: cutBorderEl,
      dayStroke,
      nightStroke,
      dayLab: hexToLab(dayStroke),
      nightLab: hexToLab(nightStroke),
      lastCol: st.cutBorder?.el === cutBorderEl ? st.cutBorder.lastCol : null,
    };
  } else {
    st.cutBorder = null;
  }

  const cutRimEl = svg.querySelector("use.cut-rim");
  let rimWrite = null;
  if (cutRimEl) {
    let dayStroke = cutRimEl.dataset.dayStroke;
    let nightStroke = cutRimEl.dataset.nightStroke;
    if (!dayStroke) {
      dayStroke = cutRimEl.getAttribute("stroke") || RIM_DAY;
      nightStroke = RIM_NIGHT;
      rimWrite = { el: cutRimEl, dayStroke, nightStroke };
      dirty = true;
    }
    st.cutRim = {
      el: cutRimEl,
      dayStroke,
      nightStroke,
      dayLab: hexToLab(dayStroke),
      nightLab: hexToLab(nightStroke),
      lastCol: st.cutRim?.el === cutRimEl ? st.cutRim.lastCol : null,
    };
  } else {
    st.cutRim = null;
  }

  // Legacy filter fallback (only queried if <defs> exists)
  const defs = svg.querySelector("defs");
  const floodWrites = [];
  if (defs) {
    const floods = [...defs.querySelectorAll("filter[id^='paper-'] feFlood")];
    st.floods = floods.map((fl, idx) => {
      let dayFlood = fl.dataset.dayFlood;
      let nightFlood = fl.dataset.nightFlood;
      let dayOpacity = fl.dataset.dayOpacity;
      if (!dayFlood) {
        dayFlood = fl.getAttribute("flood-color") || (idx === 0 ? BORDER_DAY : RIM_DAY);
        nightFlood = idx === 0 ? BORDER_NIGHT : RIM_NIGHT;
        floodWrites.push({ fl, dayFlood, nightFlood, idx, dayOpacity: idx === 1 ? (fl.getAttribute("flood-opacity") || "0.55") : null });
        if (idx === 1) dayOpacity = fl.getAttribute("flood-opacity") || "0.55";
        dirty = true;
      }
      return {
        el: fl,
        idx,
        dayFlood,
        nightFlood,
        dayLab: hexToLab(dayFlood),
        nightLab: hexToLab(nightFlood),
        dayOpacity: dayOpacity != null ? +dayOpacity : null,
      };
    });
  } else {
    st.floods = null;
  }

  // Pass 2: Batched dataset writes (zero interleaved reads!)
  for (let i = 0; i < pendingWrites.length; i += 3) {
    const el = pendingWrites[i];
    el.dataset.dayFill = pendingWrites[i + 1];
    el.dataset.nightFill = pendingWrites[i + 2];
  }
  if (borderWrite) {
    borderWrite.el.dataset.dayStroke = borderWrite.dayStroke;
    borderWrite.el.dataset.nightStroke = borderWrite.nightStroke;
  }
  if (rimWrite) {
    rimWrite.el.dataset.dayStroke = rimWrite.dayStroke;
    rimWrite.el.dataset.nightStroke = rimWrite.nightStroke;
  }
  for (let i = 0; i < floodWrites.length; i++) {
    const fw = floodWrites[i];
    fw.fl.dataset.dayFlood = fw.dayFlood;
    fw.fl.dataset.nightFlood = fw.nightFlood;
    if (fw.dayOpacity != null) fw.fl.dataset.dayOpacity = fw.dayOpacity;
  }

  st.colorPairs = [...pairMap.values()];
  return dirty;
}

function applyNightAmount(card, st, amount, { isFinal = false, glowOnly = false } = {}) {
  const t = amount <= 0 ? 0 : amount >= 1 ? 1 : amount;
  const svg = card.svg;

  if (st.back) st.back.style.opacity = String(t);
  if (st.front) st.front.style.opacity = String(t);

  if (!glowOnly) {
    const pairs = st.colorPairs;
    if (pairs) {
      for (let i = 0; i < pairs.length; i++) {
        const p = pairs[i];
        const col = mixLabTuple(p.dayFill, p.nightFill, p.dayLab, p.nightLab, t);
        const changed = col !== p.lastCol;
        if (!changed && !isFinal) continue;
        p.lastCol = col;
        const targets = p.targets;
        for (let j = 0; j < targets.length; j++) {
          const trg = targets[j];
          const el = trg.el;
          if (changed) {
            el.setAttribute("fill", col);
            if (trg.hasSeam) el.style.setProperty("--seam-fill", col);
            st.elLastCol.set(el, col);
          }
          if (isFinal) {
            el.dataset.nightApplied = col;
          }
        }
      }
    }

    if (st.cutBorder) {
      const cb = st.cutBorder;
      const col = mixLabTuple(cb.dayStroke, cb.nightStroke, cb.dayLab, cb.nightLab, t);
      if (col !== cb.lastCol) {
        cb.lastCol = col;
        cb.el.setAttribute("stroke", col);
      }
    }
    if (st.cutRim) {
      const cr = st.cutRim;
      const col = mixLabTuple(cr.dayStroke, cr.nightStroke, cr.dayLab, cr.nightLab, t);
      if (col !== cr.lastCol) {
        cr.lastCol = col;
        cr.el.setAttribute("stroke", col);
      }
    }
    if (st.floods) {
      for (let i = 0; i < st.floods.length; i++) {
        const fl = st.floods[i];
        fl.el.setAttribute("flood-color", mixLabTuple(fl.dayFlood, fl.nightFlood, fl.dayLab, fl.nightLab, t));
        if (fl.idx === 1 && fl.dayOpacity != null) {
          fl.el.setAttribute("flood-opacity", lerp(fl.dayOpacity, 0.7, t).toFixed(3));
        }
      }
    }
  }

  if (isFinal) {
    svg.dataset.nightAmount = String(t);
    st.appliedFinal = t;
  }
}

// ---------- Single shared rAF scheduler for smooth 60 FPS animated Day ↔ Night transitions ----------
// Throttles heavy SVG fill writes to ~10 perceptual steps (~56ms cadence) across 540ms so
// RecalcStyle & rasterization stay ultra-light while starfield, glow halos & text fade smoothly!
const FILL_STEP_MS = 56;
const activeAnims = new Map(); // svg -> { card, st, from, to, t0, duration, lastFillTick, resolve }
let sharedRafId = 0;

function tickNightAnims(now) {
  sharedRafId = 0;
  const done = [];
  for (const [svg, job] of activeAnims) {
    if (!svg.isConnected) {
      done.push(svg);
      continue;
    }
    const p = Math.min(1, (now - job.t0) / job.duration);
    const val = lerp(job.from, job.to, ease(p));
    job.st.current = val;
    const isFinal = p >= 1;
    const shouldWriteFills = isFinal || (now - job.lastFillTick >= FILL_STEP_MS);
    if (shouldWriteFills) {
      job.lastFillTick = now;
      applyNightAmount(job.card, job.st, val, { isFinal, glowOnly: false });
    }
    if (isFinal) done.push(svg);
  }
  for (let i = 0; i < done.length; i++) {
    const svg = done[i];
    const job = activeAnims.get(svg);
    activeAnims.delete(svg);
    if (job) {
      job.st.anim = null;
      job.resolve();
    }
  }
  if (activeAnims.size > 0) {
    sharedRafId = requestAnimationFrame(tickNightAnims);
  }
}

function scheduleAnim(svg, job) {
  activeAnims.set(svg, job);
  if (!sharedRafId) {
    sharedRafId = requestAnimationFrame(tickNightAnims);
  }
}

/**
 * Shift a paperize() card toward a moonlit palette (animated smoothly by default).
 * @param {object} card - returned by paperize()
 * @param {object} [opts] - { amount: 0..1 (default 1), duration: ms (default 560) }
 * @returns {Promise<void>} resolves when transition finishes
 */
export function nightify(card, { amount = 1, duration = 560 } = {}) {
  if (!card?.svg) return Promise.resolve();
  const svg = card.svg;
  const st = getCardState(svg);

  // Cancel any in-flight animation on this card cleanly
  const prevJob = activeAnims.get(svg);
  if (prevJob) {
    activeAnims.delete(svg);
    st.anim = null;
    prevJob.resolve();
  }

  const dirty = syncDaySnapshot(card, st);
  const to = Math.max(0, Math.min(1, amount));
  if (to > 0) rebuildGlows(card, st);

  const from = st.current;
  st.target = to;

  // Instant path (used on every page turn): zero rAF overhead and zero redundant DOM writes!
  if (duration <= 0 || Math.abs(to - from) < 0.001) {
    st.current = to;
    if (dirty || st.appliedFinal !== to) {
      applyNightAmount(card, st, to, { isFinal: true, glowOnly: false });
    }
    return Promise.resolve();
  }

  return new Promise(resolve => {
    const now = performance.now();
    const job = {
      card,
      st,
      from,
      to,
      t0: now,
      duration,
      lastFillTick: now, // stagger first heavy SVG fill write 1 tick after nightPage() class toggle
      resolve,
    };
    st.anim = job;
    scheduleAnim(svg, job);
  });
}

/** Restore a card smoothly to daylight. */
export function daylight(card, { duration = 560 } = {}) {
  return nightify(card, { amount: 0, duration });
}

/** Current night amount (0..1) on a card. */
export function getNightAmount(card) {
  return stateMap.get(card?.svg)?.target ?? 0;
}

// ---------- Page / table / set-dressing night mode ----------

const STYLE_ID = "paper-tales-night-css";
// Zero @property { inherits: true } transitions on :root!
// Inherited @property transitions on :root forced Blink to walk & recalc thousands of SVG paths
// on every animation frame during Day <-> Night switches and page turns.
const NIGHT_CSS = `
:root {
  --paper-edge: #efe2c6;
  --paper-veil: rgba(255,251,240,0.5);
  --drop-cap: #a3412c;
  --meta-ink: #8d6e50;
  --meta-ink-2: #a88c6c;
  --stack-col: #dccbaa;
}
:root.night-theme, .book.night {
  --table-1: #16223b;
  --table-2: #0a1020;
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
.stack { background: var(--stack-col) !important; transition: background-color 0.48s ease; }
.book.night .edge {
  background:
    linear-gradient(to right, rgba(6, 10, 22, 0.42) 0%, transparent 4%, transparent 46%, rgba(4, 8, 18, 0.56) 50%, transparent 54%, transparent 96%, rgba(6, 10, 22, 0.42) 100%),
    repeating-linear-gradient(to bottom, #415373 0 1.2px, #26334a 1.2px 2.3px);
}
.text { color: var(--ink); transition: color 0.48s ease; }
.text::first-letter { color: var(--drop-cap) !important; transition: color 0.48s ease; }
.plate { color: var(--meta-ink) !important; transition: color 0.48s ease; }
.plate b, .folio, .title-line { color: var(--meta-ink-2) !important; }
.book.night .up .shadow, .book.night.up .shadow { opacity: 0.36; }
.book.night .contact { background: radial-gradient(closest-side, rgba(8,14,30,.58), transparent); }

:root.night-instant .night-sky,
:root.night-instant .edge,
:root.night-instant .text,
:root.night-instant .text::first-letter,
:root.night-instant .plate,
:root.night-instant .stack,
:root.night-instant .cover {
  transition: none !important;
}

/* Crisp static celestial starfield behind the book (zero continuous SVG animation cost) */
.night-sky {
  position: fixed; inset: 0; pointer-events: none; z-index: 0;
  opacity: 0; transition: opacity 0.52s ease;
  will-change: opacity;
  background:
    radial-gradient(48% 42% at 64% 20%, rgba(164, 198, 255, 0.14), rgba(86, 124, 196, 0.04) 55%, transparent 80%),
    radial-gradient(60% 50% at 28% 18%, rgba(100, 128, 200, 0.07), transparent 72%);
}
:root.night-theme .night-sky { opacity: 1; }
.night-sky svg { width: 100%; height: 100%; display: block; }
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
  let seed = 42;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const shapes = [];
  for (let i = 0; i < 42; i++) {
    const x = +(rnd() * 1440).toFixed(1);
    const y = +(rnd() * 420).toFixed(1);
    const r = +(0.75 + rnd() ** 2 * 1.65).toFixed(2);
    const fill = rnd() > 0.45 ? "#fff3cc" : "#d8e7ff";
    const op = (0.35 + rnd() * 0.55).toFixed(2);
    shapes.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" opacity="${op}"/>`);
  }
  sky.innerHTML = `<svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMin slice">${shapes.join("")}</svg>`;
  const scene = document.querySelector(".scene");
  if (scene) scene.before(sky);
  else document.body.prepend(sky);
}

function ensureFireflies() {
  // Intentionally lightweight: no continuous 3D DOM animations so idle frame rate stays silky
}

/**
 * Switch the book's table, page paper, typography, starfield and fireflies between night and day.
 * @param {HTMLElement} bookEl - the .book element
 * @param {boolean|object} [onOrOpts=true] - true for night, false for day, or { on, stars, fireflies, instant, duration }
 */
export function nightPage(bookEl, onOrOpts = true, opts = {}) {
  const on = typeof onOrOpts === "boolean" ? onOrOpts : (onOrOpts?.on ?? true);
  const cfg = typeof onOrOpts === "object" && onOrOpts !== null ? onOrOpts : opts;
  const { stars = true, fireflies = true, instant = false, duration } = cfg;
  const isInstant = instant || duration === 0;

  ensureStyle();
  if (stars) ensureStarfield();
  if (fireflies && bookEl) ensureFireflies(bookEl);

  const root = document.documentElement;
  const rootChanged = root.classList.contains("night-theme") !== Boolean(on);
  const bookChanged = bookEl ? bookEl.classList.contains("night") !== Boolean(on) : false;

  if (isInstant && (rootChanged || bookChanged)) {
    root.classList.add("night-instant");
  } else if (!isInstant) {
    root.classList.remove("night-instant");
  }

  if (rootChanged) root.classList.toggle("night-theme", on);
  if (bookEl && bookChanged) bookEl.classList.toggle("night", on);
  return on;
}

/** Restore the book page and table to daylight. */
export function dayPage(bookEl) {
  return nightPage(bookEl, false);
}

/** Convenience: switch both the book page and an array of cards ({card} or raw paperize card) together. */
export function setNightMode(bookEl, cards = [], on = true, opts = {}) {
  const { amount = 1, duration = 560 } = opts;
  nightPage(bookEl, on, { ...opts, instant: duration <= 0 });
  if (!cards || !cards.length) return Promise.resolve([]);
  return Promise.all(
    cards.map(c => {
      const card = c?.card || c;
      return on ? nightify(card, { amount, duration }) : daylight(card, { duration });
    })
  );
}
