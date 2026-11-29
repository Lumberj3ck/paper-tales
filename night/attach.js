// Attach and detach vector accessories (crown, hat, flower, ...) onto a paperize() card.
// Inserts named <g class="part"> groups inside <g class="art"> so accessories inherit the
// die-cut paper border, grain, tap-to-wiggle, swatch recolouring, and night mode.
import { parseF13, harmonise, PALETTES } from "../src/paperize.js";
import { nightify, getNightAmount } from "./night.js";

const SVGNS = "http://www.w3.org/2000/svg";
const PATH_TOKEN_RE = /[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
const NUM_RE = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

// Per-kind placement tuning (all fractions relative to anchor/cranium dimensions)
const PRESETS = {
  crown:  { widthRatio: 0.58, overlap: 0.22, dxRatio: 0.0,   dyRatio: 0.0,  tiltScale: 0.42, blend: 0.24, mode: "top" },
  hat:    { widthRatio: 1.04, overlap: 0.31, dxRatio: -0.03, dyRatio: 0.01, tiltScale: 0.50, blend: 0.32, mode: "top" },
  flower: { widthRatio: 0.44, overlap: 0.50, dxRatio: 0.0,   dyRatio: 0.0,  tiltScale: 0.30, blend: 0.25, mode: "ear" },
};

// Single persistent layout-isolated measurement host for one-time accessory template measurement
let accMeasureHost = null;
let accMeasureSvg = null;
function getAccMeasureSvg() {
  if (accMeasureSvg && accMeasureSvg.isConnected) return accMeasureSvg;
  accMeasureHost = document.createElement("div");
  accMeasureHost.setAttribute("aria-hidden", "true");
  Object.assign(accMeasureHost.style, {
    position: "fixed",
    left: "-99999px",
    top: "0",
    width: "1024px",
    height: "1024px",
    visibility: "hidden",
    pointerEvents: "none",
    contain: "strict",
  });
  accMeasureSvg = document.createElementNS(SVGNS, "svg");
  accMeasureSvg.setAttribute("width", "1024");
  accMeasureSvg.setAttribute("height", "1024");
  accMeasureHost.append(accMeasureSvg);
  document.body.append(accMeasureHost);
  return accMeasureSvg;
}

// Cached parsed & measured accessory templates (avoids repeat DOMParser & getBBox forced layouts)
const accessoryTemplateCache = new Map();
const MAX_ACC_CACHE = 32;

// Cached per-character anchor geometry ({ headBox, contour, ears }) across page turns
const anchorGeomCache = new Map();
const MAX_ANCHOR_CACHE = 128;

function inferKind(kind, svgText) {
  if (kind) return String(kind).toLowerCase().trim();
  const s = (svgText || "").toLowerCase();
  if (/crown|tiara|diadem/.test(s)) return "crown";
  if (/hat|brim|cap|beret|beanie/.test(s)) return "hat";
  if (/flower|petal|daisy|blossom|rose/.test(s)) return "flower";
  return "accessory";
}

function buildBoxMap(card) {
  const map = new Map();
  if (Array.isArray(card?.parts)) {
    for (let i = 0; i < card.parts.length; i++) {
      const p = card.parts[i];
      if (p?.el && p.box) map.set(p.el, p.box);
    }
  }
  return map;
}

function boxForEl(el, boxMap) {
  const cached = boxMap?.get(el);
  if (cached) return cached;
  try {
    const b = el.getBBox();
    const box = { x: b.x, y: b.y, width: b.width, height: b.height };
    if (boxMap) boxMap.set(el, box);
    return box;
  } catch {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
}

function findParts(svg, name) {
  const all = [...svg.querySelectorAll(".art .part")].filter(g => !g.dataset.accessory);
  const low = String(name || "head").toLowerCase().trim();
  let hits = all.filter(g => (g.dataset.part || "").toLowerCase() === low);
  if (!hits.length) hits = all.filter(g => (g.dataset.part || "").toLowerCase().startsWith(low + " "));
  if (!hits.length) hits = all.filter(g => (g.dataset.part || "").toLowerCase().includes(low));
  if (!hits.length && low === "head") {
    hits = all.filter(g => /\b(?:hair|forehead|face|hood|cap|beanie|headband)\b/i.test(g.dataset.part || ""));
  }
  if (!hits.length && all.length) hits = [all[0]];
  return hits;
}

function unionBox(els, boxMap) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < els.length; i++) {
    const b = boxForEl(els[i], boxMap);
    if (!b.width && !b.height) continue;
    if (b.x < x0) x0 = b.x;
    if (b.y < y0) y0 = b.y;
    if (b.x + b.width > x1) x1 = b.x + b.width;
    if (b.y + b.height > y1) y1 = b.y + b.height;
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : { x: 0, y: 0, width: 100, height: 100 };
}

function resamplePolylineContour(rawPts, targetN) {
  const m = rawPts.length;
  if (m === 0) return [];
  if (m <= targetN) return rawPts;
  const cum = new Float64Array(m);
  let total = 0;
  for (let i = 1; i < m; i++) {
    total += Math.hypot(rawPts[i].x - rawPts[i - 1].x, rawPts[i].y - rawPts[i - 1].y);
    cum[i] = total;
  }
  if (total <= 1e-6) return rawPts.slice(0, targetN);
  const out = new Array(targetN);
  let seg = 1;
  for (let k = 0; k < targetN; k++) {
    const dist = (k / targetN) * total;
    while (seg < m - 1 && cum[seg] < dist) seg++;
    const prevD = cum[seg - 1];
    const span = cum[seg] - prevD;
    const t = span > 1e-6 ? (dist - prevD) / span : 0;
    const a = rawPts[seg - 1], b = rawPts[seg];
    out[k] = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }
  return out;
}

/** Fast pure-JS outline sampler for topContour (zero getTotalLength/getPointAtLength layout stalls!). */
function sampleShapeContour(s, targetN = 96) {
  const tag = (s.localName || s.tagName || "").toLowerCase();
  if (tag === "path") {
    const d = s.getAttribute("d") || "";
    const tokens = d.match(PATH_TOKEN_RE);
    if (!tokens || !tokens.length) return [];
    const raw = [];
    let i = 0, cmd = "", cx = 0, cy = 0, sx = 0, sy = 0;
    let lastCx = 0, lastCy = 0, lastQx = 0, lastQy = 0, prevCmd = "";
    const len = tokens.length;
    const isCmd = t => {
      const c = t.charCodeAt(0);
      return (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
    };
    const num = () => (i < len ? parseFloat(tokens[i++]) : 0);

    while (i < len) {
      if (isCmd(tokens[i])) cmd = tokens[i++];
      else if (!cmd) break;
      const rel = cmd >= "a";
      const op = cmd.toUpperCase();
      if (op === "M") {
        const x = num() + (rel ? cx : 0), y = num() + (rel ? cy : 0);
        cx = sx = x; cy = sy = y;
        raw.push({ x: cx, y: cy });
        cmd = rel ? "l" : "L";
        prevCmd = op;
      } else if (op === "L") {
        const x = num() + (rel ? cx : 0), y = num() + (rel ? cy : 0);
        raw.push({ x: (cx + x) * 0.5, y: (cy + y) * 0.5 }, { x, y });
        cx = x; cy = y; prevCmd = op;
      } else if (op === "H") {
        const x = num() + (rel ? cx : 0);
        raw.push({ x: (cx + x) * 0.5, y: cy }, { x, y: cy });
        cx = x; prevCmd = op;
      } else if (op === "V") {
        const y = num() + (rel ? cy : 0);
        raw.push({ x: cx, y: (cy + y) * 0.5 }, { x: cx, y });
        cy = y; prevCmd = op;
      } else if (op === "C") {
        const x1 = num() + (rel ? cx : 0), y1 = num() + (rel ? cy : 0);
        const x2 = num() + (rel ? cx : 0), y2 = num() + (rel ? cy : 0);
        const x = num() + (rel ? cx : 0), y = num() + (rel ? cy : 0);
        raw.push(
          { x: (27 * cx + 27 * x1 + 9 * x2 + x) / 64, y: (27 * cy + 27 * y1 + 9 * y2 + y) / 64 },
          { x: (cx + 3 * x1 + 3 * x2 + x) * 0.125, y: (cy + 3 * y1 + 3 * y2 + y) * 0.125 },
          { x: (cx + 9 * x1 + 27 * x2 + 27 * x) / 64, y: (cy + 9 * y1 + 27 * y2 + 27 * y) / 64 },
          { x, y }
        );
        lastCx = x2; lastCy = y2; cx = x; cy = y; prevCmd = "C";
      } else if (op === "S") {
        const x1 = (prevCmd === "C" || prevCmd === "S") ? 2 * cx - lastCx : cx;
        const y1 = (prevCmd === "C" || prevCmd === "S") ? 2 * cy - lastCy : cy;
        const x2 = num() + (rel ? cx : 0), y2 = num() + (rel ? cy : 0);
        const x = num() + (rel ? cx : 0), y = num() + (rel ? cy : 0);
        raw.push(
          { x: (27 * cx + 27 * x1 + 9 * x2 + x) / 64, y: (27 * cy + 27 * y1 + 9 * y2 + y) / 64 },
          { x: (cx + 3 * x1 + 3 * x2 + x) * 0.125, y: (cy + 3 * y1 + 3 * y2 + y) * 0.125 },
          { x: (cx + 9 * x1 + 27 * x2 + 27 * x) / 64, y: (cy + 9 * y1 + 27 * y2 + 27 * y) / 64 },
          { x, y }
        );
        lastCx = x2; lastCy = y2; cx = x; cy = y; prevCmd = "S";
      } else if (op === "Q") {
        const x1 = num() + (rel ? cx : 0), y1 = num() + (rel ? cy : 0);
        const x = num() + (rel ? cx : 0), y = num() + (rel ? cy : 0);
        raw.push({ x: (cx + 2 * x1 + x) * 0.25, y: (cy + 2 * y1 + y) * 0.25 }, { x, y });
        lastQx = x1; lastQy = y1; cx = x; cy = y; prevCmd = "Q";
      } else if (op === "T") {
        const x1 = (prevCmd === "Q" || prevCmd === "T") ? 2 * cx - lastQx : cx;
        const y1 = (prevCmd === "Q" || prevCmd === "T") ? 2 * cy - lastQy : cy;
        const x = num() + (rel ? cx : 0), y = num() + (rel ? cy : 0);
        raw.push({ x: (cx + 2 * x1 + x) * 0.25, y: (cy + 2 * y1 + y) * 0.25 }, { x, y });
        lastQx = x1; lastQy = y1; cx = x; cy = y; prevCmd = "T";
      } else if (op === "A") {
        num(); num(); num(); num(); num();
        const x = num() + (rel ? cx : 0), y = num() + (rel ? cy : 0);
        raw.push({ x: (cx + x) * 0.5, y: (cy + y) * 0.5 }, { x, y });
        cx = x; cy = y; prevCmd = "A";
      } else if (op === "Z") {
        if (Math.abs(cx - sx) > 0.5 || Math.abs(cy - sy) > 0.5) {
          raw.push({ x: (cx + sx) * 0.5, y: (cy + sy) * 0.5 }, { x: sx, y: sy });
        }
        cx = sx; cy = sy; prevCmd = "Z"; cmd = "";
      } else {
        break;
      }
    }
    return resamplePolylineContour(raw, targetN);
  }
  if (tag === "circle") {
    const cx = parseFloat(s.getAttribute("cx") || "0");
    const cy = parseFloat(s.getAttribute("cy") || "0");
    const r = parseFloat(s.getAttribute("r") || "0");
    if (r <= 0) return [];
    const out = new Array(36);
    for (let k = 0; k < 36; k++) {
      const a = (k / 36) * Math.PI * 2;
      out[k] = { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
    }
    return out;
  }
  if (tag === "ellipse") {
    const cx = parseFloat(s.getAttribute("cx") || "0");
    const cy = parseFloat(s.getAttribute("cy") || "0");
    const rx = parseFloat(s.getAttribute("rx") || "0");
    const ry = parseFloat(s.getAttribute("ry") || "0");
    if (rx <= 0 || ry <= 0) return [];
    const out = new Array(36);
    for (let k = 0; k < 36; k++) {
      const a = (k / 36) * Math.PI * 2;
      out[k] = { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry };
    }
    return out;
  }
  if (tag === "rect") {
    const x = parseFloat(s.getAttribute("x") || "0");
    const y = parseFloat(s.getAttribute("y") || "0");
    const w = parseFloat(s.getAttribute("width") || "0");
    const h = parseFloat(s.getAttribute("height") || "0");
    if (w <= 0 || h <= 0) return [];
    return resamplePolylineContour(
      [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }, { x, y }],
      36
    );
  }
  if (tag === "polygon" || tag === "polyline") {
    const nums = (s.getAttribute("points") || "").match(NUM_RE);
    if (!nums || nums.length < 2) return [];
    const raw = [];
    for (let i = 0; i + 1 < nums.length; i += 2) raw.push({ x: parseFloat(nums[i]), y: parseFloat(nums[i + 1]) });
    if (tag === "polygon" && raw.length > 2) raw.push(raw[0]);
    return resamplePolylineContour(raw, 48);
  }
  return [];
}

/**
 * Sample the actual top contour of the anchor part(s) so a long snout or asymmetric
 * cheek doesn't drag the crown off the skull, and estimate the forehead's natural slope.
 */
function topContour(anchorEls, box) {
  const pts = [];
  for (let i = 0; i < anchorEls.length; i++) {
    const g = anchorEls[i];
    const ch = g.children;
    for (let j = 0; j < ch.length; j++) {
      const s = ch[j];
      if (s.classList?.contains("paper-backing-hole")) continue;
      const sampled = sampleShapeContour(s, 96);
      for (let k = 0; k < sampled.length; k++) pts.push(sampled[k]);
    }
  }
  if (!pts.length) {
    return { cx: box.x + box.width * 0.5, topY: box.y, slopeDeg: 0, craniumW: box.width };
  }
  let minY = Infinity;
  for (let i = 0; i < pts.length; i++) if (pts[i].y < minY) minY = pts[i].y;

  // Points near the top ridge of the head (within top 16% of head height)
  const bandThresh = minY + box.height * 0.16;
  const upperThresh = minY + box.height * 0.38;
  let topMinX = Infinity, topMaxX = -Infinity;
  let uMinX = Infinity, uMaxX = -Infinity;
  const band = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.y <= upperThresh) {
      if (p.x < uMinX) uMinX = p.x;
      if (p.x > uMaxX) uMaxX = p.x;
      if (p.y <= bandThresh) {
        if (p.x < topMinX) topMinX = p.x;
        if (p.x > topMaxX) topMaxX = p.x;
        band.push(p);
      }
    }
  }
  const cx = Number.isFinite(topMinX) ? (topMinX + topMaxX) / 2 : box.x + box.width * 0.5;
  const craniumW = Number.isFinite(uMinX) ? uMaxX - uMinX : box.width;

  // Estimate gentle forehead slope via linear regression on top band
  let slopeDeg = 0;
  if (band.length >= 4) {
    let sx = 0, sy = 0;
    for (let i = 0; i < band.length; i++) { sx += band[i].x; sy += band[i].y; }
    const mx = sx / band.length, my = sy / band.length;
    let num = 0, den = 0;
    for (let i = 0; i < band.length; i++) {
      const dx = band[i].x - mx;
      num += dx * (band[i].y - my);
      den += dx * dx;
    }
    if (den > 10) {
      slopeDeg = Math.max(-18, Math.min(18, Math.atan2(num, den) * (180 / Math.PI)));
    }
  }
  return { cx, topY: minY, slopeDeg, craniumW };
}

/** Find ear parts near the anchor head, grouped into distinct left/right clusters. */
function findEarClusters(svg, headBox, boxMap) {
  const ears = [...svg.querySelectorAll(".art .part")].filter(
    g => !g.dataset.accessory && /\bear\b/i.test(g.dataset.part || "")
  );
  if (!ears.length) return [];

  const boxes = [];
  for (let i = 0; i < ears.length; i++) {
    const b = boxForEl(ears[i], boxMap);
    if (b.width > 0 && b.height > 0) boxes.push({ g: ears[i], b });
  }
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
function relativeTransformMatrix(art, anchorEl, box, boxMap) {
  const attr = anchorEl.getAttribute("transform");
  const cssTf = anchorEl.style?.transform;
  // Fast path: untouched anchor has identity transform — skip forced getCTM() layout!
  if ((!attr || !attr.trim()) && (!cssTf || cssTf === "none")) {
    return null;
  }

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
      return null;
    }
  } catch { /* singular or detached */ }

  // Fallback when detached: read SVG attribute OR inline CSS transform (never sum both)
  if (attr && attr.trim()) return attr.trim();
  if (cssTf && cssTf !== "none") {
    const r = cssTf.match(/rotate\(\s*([-\d.]+)\s*deg\s*\)/i);
    if (r) {
      const deg = parseFloat(r[1]) || 0;
      let px = box.x + box.width * 0.5, py = box.y + box.height * 0.85;
      const om = (anchorEl.style.transformOrigin || "").match(/([-\d.]+)(%|px)?\s+([-\d.]+)(%|px)?/);
      if (om) {
        // poses/ sets transform-box: fill-box, where a px origin is measured from the part's OWN bbox corner, not the art's origin
        const own = boxForEl(anchorEl, boxMap);
        const fill = (anchorEl.style.transformBox || getComputedStyle(anchorEl).transformBox) === "fill-box";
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

/** Parse & measure an accessory SVG once inside an isolated contain:strict host, then cache for instant cloning. */
function getAccessoryTemplate(accessorySvgText, kind) {
  const key = `${kind}|${accessorySvgText}`;
  const hit = accessoryTemplateCache.get(key);
  if (hit) return hit;

  const rawParts = parseF13(accessorySvgText);
  const mSvg = getAccMeasureSvg();
  const wrapG = document.createElementNS(SVGNS, "g");
  const built = [];
  for (let i = 0; i < rawParts.length; i++) {
    const p = rawParts[i];
    const g = document.createElementNS(SVGNS, "g");
    g.classList.add("part");
    const partName = cleanPartName(p.name, kind);
    g.dataset.part = partName;
    g.dataset.accessory = kind;
    const origs = [];
    for (let j = 0; j < p.shapes.length; j++) {
      const el = document.importNode(p.shapes[j], true);
      const orig = el.getAttribute("fill") || "#000000";
      el.dataset.orig = orig;
      origs.push(orig);
      g.append(el);
    }
    wrapG.append(g);
    built.push({ name: partName, g, origs });
  }

  mSvg.replaceChildren(wrapG);
  const rawAcc = wrapG.getBBox();
  const accBox = { x: rawAcc.x, y: rawAcc.y, width: rawAcc.width, height: rawAcc.height };
  const parts = built.map(item => {
    const b = item.g.getBBox();
    return {
      name: item.name,
      template: item.g,
      origs: item.origs,
      box: { x: b.x, y: b.y, width: b.width, height: b.height },
      area: b.width * b.height,
    };
  });
  mSvg.replaceChildren();

  const entry = { accBox, parts };
  if (accessoryTemplateCache.size >= MAX_ACC_CACHE) {
    accessoryTemplateCache.delete(accessoryTemplateCache.keys().next().value);
  }
  accessoryTemplateCache.set(key, entry);
  return entry;
}

function getAnchorGeometry(card, anchorPartName, anchors, boxMap) {
  // Build fast geometry signature from non-accessory card parts to reuse contour & ears across page turns
  let sig = null;
  if (Array.isArray(card?.parts) && card.parts.length) {
    const segs = [];
    for (let i = 0; i < card.parts.length; i++) {
      const p = card.parts[i];
      if (!p?.box || p.el?.dataset?.accessory) continue;
      segs.push(`${p.name}:${Math.round(p.box.x)},${Math.round(p.box.y)},${Math.round(p.box.width)},${Math.round(p.box.height)}`);
    }
    if (segs.length) sig = `${anchorPartName}|${segs.join("|")}`;
  }
  if (sig) {
    const hit = anchorGeomCache.get(sig);
    if (hit) {
      anchorGeomCache.delete(sig);
      anchorGeomCache.set(sig, hit);
      return hit;
    }
  }
  const headBox = unionBox(anchors, boxMap);
  const contour = topContour(anchors, headBox);
  const ears = findEarClusters(card.svg, headBox, boxMap);
  const entry = { headBox, contour, ears };
  if (sig) {
    if (anchorGeomCache.size >= MAX_ANCHOR_CACHE) {
      anchorGeomCache.delete(anchorGeomCache.keys().next().value);
    }
    anchorGeomCache.set(sig, entry);
  }
  return entry;
}

// Track MutationObservers so head pose changes automatically rotate attached accessories
const observers = new WeakMap();

/** Parse an anchor part's CSS transform-origin into SVG user coordinates. */
function anchorPivotInArt(anchorEl, fallbackBox, boxMap) {
  const own = boxForEl(anchorEl, boxMap);
  const om = (anchorEl.style?.transformOrigin || "").match(/([-\d.]+)(%|px)?\s+([-\d.]+)(%|px)?/);
  if (om) {
    const fill = (anchorEl.style.transformBox || getComputedStyle(anchorEl).transformBox) === "fill-box";
    const ox = fill ? own.x : 0;
    const oy = fill ? own.y : 0;
    const px = om[2] === "%" ? own.x + (parseFloat(om[1]) / 100) * own.width : ox + parseFloat(om[1]);
    const py = om[4] === "%" ? own.y + (parseFloat(om[3]) / 100) * own.height : oy + parseFloat(om[3]);
    if (Number.isFinite(px) && Number.isFinite(py)) return { x: px, y: py };
  }
  return { x: fallbackBox.x + fallbackBox.width * 0.5, y: fallbackBox.y + fallbackBox.height * 0.85 };
}

/** Re-sync all attached accessories on a card with their anchor parts' current rotation/tilt & spring transition. */
export function syncAttachments(card, { instant = false } = {}) {
  if (!card?.svg) return;
  const art = card.svg.querySelector("g.art");
  if (!art) return;
  const poseGroups = card.svg.querySelectorAll("g.accessory-pose");
  if (!poseGroups.length) return;
  const boxMap = buildBoxMap(card);

  for (let i = 0; i < poseGroups.length; i++) {
    const poseG = poseGroups[i];
    const anchorName = poseG.dataset.anchor || "head";
    const anchors = findParts(card.svg, anchorName);
    if (!anchors.length) continue;
    const anc = anchors[0];
    const cssTf = anc.style?.transform;
    if (cssTf !== undefined && cssTf !== "") {
      // Mirror the anchor's exact CSS pivot, transform, and spring transition so accessories animate in lockstep with pose()
      poseG.removeAttribute("transform");
      const box = unionBox(anchors, boxMap);
      const pivot = anchorPivotInArt(anc, box, boxMap);
      // Cache poseG's local bbox once: wrapG inside poseG never changes local geometry after placement!
      let pb = poseG.__ptBBox;
      if (!pb) {
        try {
          const rawPb = poseG.getBBox();
          pb = { x: rawPb.x, y: rawPb.y, width: rawPb.width, height: rawPb.height };
          if (pb.width > 0 || pb.height > 0) poseG.__ptBBox = pb;
        } catch {
          pb = { x: 0, y: 0, width: 0, height: 0 };
        }
      }
      poseG.style.transformBox = "fill-box";
      poseG.style.transformOrigin = `${(pivot.x - pb.x).toFixed(2)}px ${(pivot.y - pb.y).toFixed(2)}px`;
      poseG.style.transition = instant ? "none" : (anc.style.transition || "none");
      poseG.style.transform = cssTf;
    } else {
      poseG.style.transition = "none";
      poseG.style.transform = "";
      const ancAttr = anc.getAttribute("transform");
      if (!ancAttr || !ancAttr.trim()) {
        // Fast path: anchor is at identity — skip getCTM() forced reflow completely!
        poseG.removeAttribute("transform");
      } else {
        const box = unionBox(anchors, boxMap);
        const tf = relativeTransformMatrix(art, anc, box, boxMap);
        if (tf) poseG.setAttribute("transform", tf);
        else poseG.removeAttribute("transform");
      }
    }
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

  const boxMap = buildBoxMap(card);
  const anchors = findParts(card.svg, anchorPartName);
  const { headBox, contour, ears } = getAnchorGeometry(card, anchorPartName, anchors, boxMap);

  // Clone pre-parsed & pre-measured accessory template (zero DOMParser, zero getBBox forced layout!)
  const tpl = getAccessoryTemplate(accessorySvgText, kind);
  const accBox = tpl.accBox;
  if (!accBox.width || !accBox.height) return null;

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
  for (let i = 0; i < tpl.parts.length; i++) {
    const tp = tpl.parts[i];
    const g = tp.template.cloneNode(true);
    if (blend > 0) {
      const ch = g.children;
      for (let j = 0; j < ch.length; j++) {
        const orig = tp.origs[j];
        if (orig !== "none") ch[j].setAttribute("fill", harmonise(orig, palette, blend));
      }
    }
    wrapG.append(g);
    addedParts.push({ name: tp.name, el: g, box: tp.box, area: tp.area });
  }

  // Compute target width, placement anchor (tx, ty), and natural tilt BEFORE inserting into live DOM!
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

  poseG.append(wrapG);
  art.append(poseG);

  // Sync immediately with any existing head rotation/pose & watch for future animated pose changes
  syncAttachments(card, { instant: true });
  if (anchors[0] && typeof MutationObserver !== "undefined") {
    if (!observers.has(card.svg)) {
      const obs = new MutationObserver(() => syncAttachments(card, { instant: false }));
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

  // Register new parts in card.parts using cached local bboxes (zero forced reflow!)
  if (Array.isArray(card.parts)) {
    for (let i = 0; i < addedParts.length; i++) {
      const ap = addedParts[i];
      card.parts.push({ name: ap.name, el: ap.el, box: ap.box, area: ap.area });
    }
  }

  // If the card is currently in night mode, match its moonlit palette immediately
  const nightAmt = getNightAmount(card);
  if (nightAmt > 0.001) {
    nightify(card, { amount: nightAmt, duration: 0 });
  }

  return { kind, group: poseG, parts: addedParts };
}
