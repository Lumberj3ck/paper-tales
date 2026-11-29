// Attach and detach vector accessories (crown, hat, flower, ...) onto a paperize() card.
// Inserts named <g class="part"> groups inside <g class="art"> so accessories inherit the
// die-cut paper border, grain, tap-to-wiggle, swatch recolouring, and night mode.
import { parseF13, harmonise, PALETTES } from "../src/paperize.js";
import { nightify, getNightAmount } from "./night.js";

const SVGNS = "http://www.w3.org/2000/svg";

// Per-kind placement tuning (all fractions relative to anchor/cranium dimensions)
const PRESETS = {
  crown:  { widthRatio: 0.58, overlap: 0.22, dxRatio: 0.0,   dyRatio: 0.0,  tiltScale: 0.42, blend: 0.24, mode: "top" },
  hat:    { widthRatio: 1.04, overlap: 0.31, dxRatio: -0.03, dyRatio: 0.01, tiltScale: 0.50, blend: 0.32, mode: "top" },
  flower: { widthRatio: 0.44, overlap: 0.50, dxRatio: 0.0,   dyRatio: 0.0,  tiltScale: 0.30, blend: 0.25, mode: "ear" },
};

function inferKind(kind, svgText) {
  if (kind) return String(kind).toLowerCase().trim();
  const s = (svgText || "").toLowerCase();
  if (/crown|tiara|diadem/.test(s)) return "crown";
  if (/hat|brim|cap|beret|beanie/.test(s)) return "hat";
  if (/flower|petal|daisy|blossom|rose/.test(s)) return "flower";
  return "accessory";
}

function findParts(svg, name) {
  const all = [...svg.querySelectorAll(".art .part")].filter(g => !g.dataset.accessory);
  const low = String(name || "head").toLowerCase().trim();
  let hits = all.filter(g => (g.dataset.part || "").toLowerCase() === low);
  if (!hits.length) hits = all.filter(g => (g.dataset.part || "").toLowerCase().startsWith(low + " "));
  if (!hits.length) hits = all.filter(g => (g.dataset.part || "").toLowerCase().includes(low));
  if (!hits.length && all.length) hits = [all[0]];
  return hits;
}

function unionBox(els) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const el of els) {
    const b = el.getBBox();
    if (!b.width && !b.height) continue;
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.width);
    y1 = Math.max(y1, b.y + b.height);
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : { x: 0, y: 0, width: 100, height: 100 };
}

/**
 * Sample the actual top contour of the anchor part(s) so a long snout or asymmetric
 * cheek doesn't drag the crown off the skull, and estimate the forehead's natural slope.
 */
function topContour(anchorEls, box) {
  const pts = [];
  for (const g of anchorEls) {
    for (const s of g.querySelectorAll("path,circle,ellipse,rect,polygon,polyline")) {
      if (typeof s.getTotalLength !== "function") continue;
      const len = s.getTotalLength();
      if (!len) continue;
      const n = Math.min(180, Math.max(36, Math.round(len / 8)));
      for (let i = 0; i < n; i++) {
        const p = s.getPointAtLength((i / n) * len);
        pts.push(p);
      }
    }
  }
  if (!pts.length) {
    return { cx: box.x + box.width * 0.5, topY: box.y, slopeDeg: 0, craniumW: box.width };
  }
  let minY = Infinity;
  for (const p of pts) if (p.y < minY) minY = p.y;

  // Points near the top ridge of the head (within top 16% of head height)
  const band = pts.filter(p => p.y <= minY + box.height * 0.16);
  const xs = band.map(p => p.x);
  const topMinX = Math.min(...xs), topMaxX = Math.max(...xs);
  const cx = (topMinX + topMaxX) / 2;

  // Broader upper-head width (top 38% of head height) to gauge cranium width vs snout
  const upper = pts.filter(p => p.y <= minY + box.height * 0.38);
  const uxs = upper.map(p => p.x);
  const craniumW = uxs.length ? Math.max(...uxs) - Math.min(...uxs) : box.width;

  // Estimate gentle forehead slope via linear regression on top band
  let slopeDeg = 0;
  if (band.length >= 4) {
    const mx = band.reduce((s, p) => s + p.x, 0) / band.length;
    const my = band.reduce((s, p) => s + p.y, 0) / band.length;
    let num = 0, den = 0;
    for (const p of band) { num += (p.x - mx) * (p.y - my); den += (p.x - mx) ** 2; }
    if (den > 10) {
      slopeDeg = Math.max(-18, Math.min(18, Math.atan2(num, den) * (180 / Math.PI)));
    }
  }
  return { cx, topY: minY, slopeDeg, craniumW };
}

/** Find ear parts near the anchor head, grouped into distinct left/right clusters. */
function findEarClusters(svg, headBox) {
  const ears = [...svg.querySelectorAll(".art .part")].filter(
    g => !g.dataset.accessory && /\bear\b/i.test(g.dataset.part || "")
  );
  if (!ears.length) return [];

  const boxes = ears.map(g => ({ g, b: g.getBBox() })).filter(({ b }) => b.width > 0 && b.height > 0);
  // Keep ears reasonably near the head
  const near = boxes.filter(({ b }) => {
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    return cx >= headBox.x - headBox.width * 0.5 && cx <= headBox.x + headBox.width * 1.5 &&
           cy <= headBox.y + headBox.height * 1.1;
  });
  if (!near.length) return [];

  // Cluster overlapping/adjacent ear parts (e.g. ear rim + inner ear + tuft) into distinct ears
  const clusters = [];
  for (const item of near) {
    const match = clusters.find(c =>
      item.b.x <= c.x1 + 8 && item.b.x + item.b.width >= c.x0 - 8 &&
      item.b.y <= c.y1 + 8 && item.b.y + item.b.height >= c.y0 - 8
    );
    if (match) {
      match.x0 = Math.min(match.x0, item.b.x);
      match.y0 = Math.min(match.y0, item.b.y);
      match.x1 = Math.max(match.x1, item.b.x + item.b.width);
      match.y1 = Math.max(match.y1, item.b.y + item.b.height);
      match.area += item.b.width * item.b.height;
    } else {
      clusters.push({
        x0: item.b.x, y0: item.b.y,
        x1: item.b.x + item.b.width, y1: item.b.y + item.b.height,
        area: item.b.width * item.b.height,
      });
    }
  }
  return clusters.map(c => ({
    x: c.x0, y: c.y0, width: c.x1 - c.x0, height: c.y1 - c.y0,
    cx: (c.x0 + c.x1) / 2, cy: (c.y0 + c.y1) / 2, area: c.area,
  }));
}

/** Compute the exact 2D SVG matrix transforming anchorEl's local coords into art's coords. */
function relativeTransformMatrix(art, anchorEl, box) {
  // Primary: exact CTM ratio (handles both SVG transform attr and CSS transform/transform-origin cleanly)
  try {
    const mArt = art.getCTM?.();
    const mAnc = anchorEl.getCTM?.();
    if (mArt && mAnc) {
      const m = mArt.inverse().multiply(mAnc);
      const isId = Math.abs(m.a - 1) < 1e-4 && Math.abs(m.b) < 1e-4 &&
                   Math.abs(m.c) < 1e-4 && Math.abs(m.d - 1) < 1e-4 &&
                   Math.abs(m.e) < 1e-3 && Math.abs(m.f) < 1e-3;
      if (!isId) return `matrix(${m.a.toFixed(5)} ${m.b.toFixed(5)} ${m.c.toFixed(5)} ${m.d.toFixed(5)} ${m.e.toFixed(3)} ${m.f.toFixed(3)})`;
    }
  } catch { /* singular or detached */ }

  // Fallback when detached: read SVG attribute OR inline CSS transform (never sum both)
  const attr = anchorEl.getAttribute("transform");
  if (attr && attr.trim()) return attr.trim();
  const cssTf = anchorEl.style?.transform;
  if (cssTf && cssTf !== "none") {
    const r = cssTf.match(/rotate\(\s*([-\d.]+)\s*deg\s*\)/i);
    if (r) {
      const deg = parseFloat(r[1]) || 0;
      let px = box.x + box.width * 0.5, py = box.y + box.height * 0.85;
      const om = (anchorEl.style.transformOrigin || "").match(/([-\d.]+)(%|px)?\s+([-\d.]+)(%|px)?/);
      if (om) {
        // poses/ sets transform-box: fill-box, where a px origin is measured from the part's OWN bbox corner, not the art's origin
        const own = anchorEl.getBBox();
        const fill = getComputedStyle(anchorEl).transformBox === "fill-box";
        const ox = fill ? own.x : 0, oy = fill ? own.y : 0;
        px = om[2] === "%" ? own.x + (parseFloat(om[1]) / 100) * own.width : ox + parseFloat(om[1]);
        py = om[4] === "%" ? own.y + (parseFloat(om[3]) / 100) * own.height : oy + parseFloat(om[3]);
      }
      return `rotate(${deg.toFixed(2)} ${px.toFixed(2)} ${py.toFixed(2)})`;
    }
  }
  return null;
}

/** Expand card's paper filter region so accessories protruding near/above viewBox never clip. */
function expandPaperFilter(card, extraBox) {
  const filter = card.svg.querySelector("defs filter[id^='paper-']");
  if (!filter) return;
  const pad = (16 / (card.scale || 1));
  const fx = parseFloat(filter.getAttribute("x") ?? card.viewBox[0]);
  const fy = parseFloat(filter.getAttribute("y") ?? card.viewBox[1]);
  const fw = parseFloat(filter.getAttribute("width") ?? card.viewBox[2]);
  const fh = parseFloat(filter.getAttribute("height") ?? card.viewBox[3]);

  const x0 = Math.min(fx, extraBox.x - pad);
  const y0 = Math.min(fy, extraBox.y - pad);
  const x1 = Math.max(fx + fw, extraBox.x + extraBox.width + pad);
  const y1 = Math.max(fy + fh, extraBox.y + extraBox.height + pad);

  filter.setAttribute("x", String(x0));
  filter.setAttribute("y", String(y0));
  filter.setAttribute("width", String(x1 - x0));
  filter.setAttribute("height", String(y1 - y0));
}

/** Normalize accessory part name so `sameThing(part, kind)` matches cleanly. */
function cleanPartName(rawName, kind) {
  const n = (rawName || "").trim().toLowerCase();
  if (!n || n === "part" || n === kind || n.includes(kind)) return kind;
  // Simplify verbose F13 labels into friendly sub-part names under `kind`
  if (/jewel|gem|pearl|diamond|ornament/.test(n)) return `${kind} jewel`;
  if (/ribbon|bow|band/.test(n)) return `${kind} ribbon`;
  if (/brim/.test(n)) return `${kind} brim`;
  if (/petal/.test(n)) return `${kind} petal`;
  if (/center|centre|stamen/.test(n)) return `${kind} center`;
  if (/leaf|leaves|sepal/.test(n)) return `${kind} leaf`;
  return `${kind} ${n}`;
}

// Track MutationObservers so head pose changes automatically rotate attached accessories
const observers = new WeakMap();

/** Re-sync all attached accessories on a card with their anchor parts' current rotation/tilt. */
export function syncAttachments(card) {
  if (!card?.svg) return;
  const art = card.svg.querySelector("g.art");
  if (!art) return;
  for (const poseG of card.svg.querySelectorAll("g.accessory-pose")) {
    const anchorName = poseG.dataset.anchor || "head";
    const anchors = findParts(card.svg, anchorName);
    if (!anchors.length) continue;
    const box = unionBox(anchors);
    const tf = relativeTransformMatrix(art, anchors[0], box);
    if (tf) poseG.setAttribute("transform", tf);
    else poseG.removeAttribute("transform");
  }
}

/**
 * Remove an attached accessory (or all accessories if kind is omitted) from a card.
 * @param {object} card - paperize() card
 * @param {string} [kind] - e.g. "crown", "hat", "flower"
 */
export function detach(card, kind) {
  if (!card?.svg) return;
  const sel = kind ? `g.accessory-pose[data-accessory="${CSS.escape(kind)}"]` : "g.accessory-pose";
  const nodes = [...card.svg.querySelectorAll(sel)];
  for (const n of nodes) n.remove();
  if (Array.isArray(card.parts)) {
    card.parts = card.parts.filter(p => !p.el || card.svg.contains(p.el));
  }
  // Clean up observer if no accessories remain
  if (!card.svg.querySelector("g.accessory-pose")) {
    const obs = observers.get(card.svg);
    if (obs) { obs.disconnect(); observers.delete(card.svg); }
  }
}

/**
 * Attach an F13 accessory SVG onto a named anchor part of a paperize() card.
 *
 * @param {object} card - returned by paperize()
 * @param {string} anchorPartName - e.g. "head"
 * @param {string} accessorySvgText - raw F13 SVG text
 * @param {object} [opts] - { kind, palette, blend, scale, offsetX, offsetY, tilt }
 * @returns {{ kind: string, group: SVGGElement, parts: Array }}
 */
export function attach(card, anchorPartName, accessorySvgText, opts = {}) {
  const kind = inferKind(opts.kind, accessorySvgText);
  const preset = PRESETS[kind] || PRESETS.crown;
  const {
    palette = PALETTES.forest,
    blend = preset.blend ?? 0.30,
    scale: scaleMult = 1,
    offsetX = 0,
    offsetY = 0,
    tilt = null,
  } = opts;

  const art = card.svg.querySelector("g.art");
  if (!art) throw new Error("attach: card.svg has no g.art");

  // Replace existing accessory of the same kind
  detach(card, kind);

  const anchors = findParts(card.svg, anchorPartName);
  const headBox = unionBox(anchors);
  const contour = topContour(anchors, headBox);
  const ears = findEarClusters(card.svg, headBox);

  // Build accessory part groups off-screen first to measure exact natural bbox
  const rawParts = parseF13(accessorySvgText);
  const poseG = document.createElementNS(SVGNS, "g");
  poseG.classList.add("accessory-pose");
  poseG.dataset.accessory = kind;
  poseG.dataset.anchor = anchorPartName;
  poseG.style.transformBox = "view-box";
  poseG.style.transformOrigin = "0 0";

  const wrapG = document.createElementNS(SVGNS, "g");
  wrapG.classList.add("accessory");
  wrapG.dataset.accessory = kind;

  const addedParts = [];
  for (const p of rawParts) {
    const g = document.createElementNS(SVGNS, "g");
    g.classList.add("part");
    const partName = cleanPartName(p.name, kind);
    g.dataset.part = partName;
    g.dataset.accessory = kind;
    for (const s of p.shapes) {
      const el = document.importNode(s, true);
      const orig = el.getAttribute("fill") || "#000000";
      el.dataset.orig = orig;
      if (orig !== "none") el.setAttribute("fill", harmonise(orig, palette, blend));
      g.append(el);
    }
    wrapG.append(g);
    addedParts.push({ name: partName, el: g });
  }
  poseG.append(wrapG);
  art.append(poseG);

  const accBox = wrapG.getBBox();
  if (!accBox.width || !accBox.height) {
    poseG.remove();
    return null;
  }

  // Compute target width, placement anchor (tx, ty), and natural tilt
  const refWidth = Math.max(headBox.width * 0.72, contour.craniumW);
  const targetW = refWidth * preset.widthRatio * scaleMult;
  const s = targetW / accBox.width;
  const targetH = accBox.height * s;

  let tx, ty, naturalTilt;

  if (preset.mode === "ear" && ears.length) {
    // Tuck the flower at the lower base of the prominent (largest/foreground) ear
    const mainEar = [...ears].sort((a, b) => b.area - a.area)[0];
    tx = mainEar.x + mainEar.width * 0.46 + offsetX;
    ty = mainEar.y + mainEar.height * 0.72 + offsetY;
    naturalTilt = tilt ?? -14;
  } else if (preset.mode === "ear") {
    // No ear parts (e.g. owl): place near upper-left side of head
    tx = contour.cx - refWidth * 0.34 + offsetX;
    ty = contour.topY + headBox.height * 0.14 + offsetY;
    naturalTilt = tilt ?? -14;
  } else {
    // Crown or hat: sit on top of the head's skull ridge, nestled between/in front of any ears
    let crownX = contour.cx;
    if (ears.length >= 2) {
      const sorted = [...ears].sort((a, b) => a.cx - b.cx);
      const earMidX = (sorted[0].cx + sorted[sorted.length - 1].cx) / 2;
      // Blend contour centre with the midpoint between the two ears
      crownX = contour.cx * 0.48 + earMidX * 0.52;
    }
    tx = crownX + headBox.width * (preset.dxRatio || 0) + offsetX;
    // Bottom of the accessory sits slightly below topY (overlapping forehead naturally)
    const bottomY = contour.topY + targetH * preset.overlap + headBox.height * (preset.dyRatio || 0) + offsetY;
    ty = bottomY - targetH / 2;
    naturalTilt = tilt ?? (contour.slopeDeg * preset.tiltScale);
  }

  // Position wrapG so its centre maps to (tx, ty) with scale s and naturalTilt
  const accCx = accBox.x + accBox.width / 2;
  const accCy = accBox.y + accBox.height / 2;
  wrapG.setAttribute(
    "transform",
    `translate(${tx.toFixed(2)} ${ty.toFixed(2)}) rotate(${naturalTilt.toFixed(2)}) scale(${s.toFixed(4)}) translate(${(-accCx).toFixed(2)} ${(-accCy).toFixed(2)})`
  );

  // Sync with any existing head rotation/pose & watch for future pose changes
  syncAttachments(card);
  if (anchors[0] && typeof MutationObserver !== "undefined") {
    if (!observers.has(card.svg)) {
      const obs = new MutationObserver(() => syncAttachments(card));
      obs.observe(anchors[0], { attributes: true, attributeFilter: ["style", "transform"] });
      observers.set(card.svg, obs);
    }
  }

  // Expand the card's paper filter region so the accessory's die-cut border never clips
  expandPaperFilter(card, {
    x: tx - targetW * 0.65,
    y: ty - targetH * 0.65,
    width: targetW * 1.3,
    height: targetH * 1.3,
  });

  // Register new parts in card.parts so external code sees them
  if (Array.isArray(card.parts)) {
    for (const ap of addedParts) {
      const b = ap.el.getBBox();
      card.parts.push({ name: ap.name, el: ap.el, box: b, area: b.width * b.height });
    }
  }

  // If the card is currently in night mode, match its moonlit palette immediately
  const nightAmt = getNightAmount(card);
  if (nightAmt > 0.001) {
    nightify(card, { amount: nightAmt, duration: 0 });
  }

  return { kind, group: poseG, parts: addedParts };
}
