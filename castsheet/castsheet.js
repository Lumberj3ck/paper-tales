import { harmonise, PALETTES } from "../src/paperize.js";
import { createPuppetEngine } from "./puppet.js";
// castsheet.js — Paper Tales cut-out cast sheet, articulated puppet & cutting-machine generator.
// Zero-dependency browser ES module.
//
// Exports:
//   cutPath(svgElementOrText, { offsetMm, ... })   -> single closed SVG path `d`
//   castSheet(characters, { paper, mode, ... })    -> A4 (210x297 mm) print-ready SVG string
//   cutFile(characters, { paper, mode, ... })      -> A4 (210x297 mm) cutting-machine SVG string
//   decomposePuppet(svgElementOrText, opts)        -> articulated piece & pivot decomposition
//   puppetSheet(character, opts)                   -> A4 (210x297 mm) movable split-pin puppet SVG
//   puppetCutFile(character, opts)                 -> A4 (210x297 mm) puppet cutting-machine SVG

const SVGNS = "http://www.w3.org/2000/svg";

const PAPER_SIZES = {
  A4: { widthMm: 210, heightMm: 297 },
  Letter: { widthMm: 215.9, heightMm: 279.4 },
};

// ---------- Colour helpers (sRGB <-> CIE Lab, matching src/paperize.js) ----------

function parseHex(h) {
  if (!h || typeof h !== "string") return null;
  const s = h.trim();
  if (!s.startsWith("#")) return null;
  let hex = s.slice(1);
  if (hex.length === 3) hex = [...hex].map(c => c + c).join("");
  if (hex.length !== 6) return null;
  const n = parseInt(hex, 16);
  if (Number.isNaN(n)) return null;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(c) {
  return "#" + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}

const srgbLin = v => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const srgbUnlin = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055);
const labF = t => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
const labFinv = t => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));

function hexToLab(hex) {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb.map(srgbLin);
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  return [116 * labF(y) - 16, 500 * (labF(x) - labF(y)), 200 * (labF(y) - labF(z))];
}

function labToHex([L, a, b]) {
  const fy = (L + 16) / 116;
  const x = 0.95047 * labFinv(fy + a / 500);
  const y = labFinv(fy);
  const z = 1.08883 * labFinv(fy - b / 200);
  return rgbToHex([
    3.2406 * x - 1.5372 * y - 0.4986 * z,
    -0.9689 * x + 1.8758 * y + 0.0415 * z,
    0.0557 * x - 0.2040 * y + 1.0570 * z,
  ].map(srgbUnlin));
}

// ---------- SVG parsing, recolouring, accessory attachment & measurement ----------

const SHAPE_SELECTOR = "path,rect,circle,ellipse,polygon,polyline";
const HEAD_ANCHOR_RE = /\b(?:head|forehead|face|hair|hood|cap|beanie|headband)\b|^crown$/i;
const SOLID_HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const SEAM_SKIP_RE = /\b(?:eye|eyes|pupil|iris|highlight|lash|eyelash|eyebrow|brow|nostril|nose|mouth|lip|smile|tooth|teeth|tongue|cheek|whisker|rivet|clasp|buckle|shoelace|lace|freckle|glint|sparkle|marking|button|bead|dot)\b/i;

function resolvePalette(palette) {
  if (Array.isArray(palette) && palette.length) return palette;
  if (typeof palette === "string") {
    const key = palette.trim().toLowerCase();
    if (PALETTES[key]) return PALETTES[key];
  }
  return PALETTES.forest;
}

function subpathCount(shape) {
  if (shape.tagName.toLowerCase() !== "path") return 1;
  const d = shape.getAttribute("d") || "";
  const m = d.match(/[Mm]/g);
  return m ? m.length : 1;
}

/**
 * Seal hairline white anti-aliasing cracks between adjacent F13 vector shapes
 * using a subtle matching-color bleed stroke behind each solid non-detail shape.
 * Must run AFTER palette harmonising and user recolouring so stroke matches final fill.
 */
function sealArtSeams(builtParts, refBox) {
  const maxDim = refBox ? Math.max(refBox.width || 0, refBox.height || 0) : 0;
  if (maxDim < 8) return;
  const bleed = Math.max(0.9, Math.min(2.4, maxDim * 0.0040)).toFixed(2);
  const minPartSize = maxDim * 0.022;

  for (const part of builtParts) {
    if (part.name && SEAM_SKIP_RE.test(part.name)) continue;
    for (const shape of part.shapes) {
      const fill = (shape.getAttribute("fill") || "").trim();
      if (!SOLID_HEX_RE.test(fill)) continue;

      const existingStroke = (shape.getAttribute("stroke") || "").trim().toLowerCase();
      if (existingStroke && existingStroke !== "none") continue;

      const opacity = parseFloat(shape.getAttribute("opacity") ?? "1");
      const fillOpacity = parseFloat(shape.getAttribute("fill-opacity") ?? "1");
      if (opacity < 0.99 || fillOpacity < 0.99) continue;

      // Skip compound cutout paths (3+ subpaths often carve eye whites/noses/smiles as holes)
      if (subpathCount(shape) >= 3) continue;

      try {
        const sb = shape.getBBox();
        if (Math.max(sb.width, sb.height) < minPartSize) continue;
      } catch { /* proceed if getBBox unavailable */ }

      shape.setAttribute("stroke", fill);
      shape.setAttribute("stroke-width", bleed);
      shape.setAttribute("stroke-linejoin", "round");
      shape.setAttribute("stroke-linecap", "round");
      shape.setAttribute("paint-order", "stroke");
    }
  }
}

function toSvgRoot(svgElementOrText) {
  if (typeof svgElementOrText === "string") {
    let text = svgElementOrText.trim();
    if (!/<svg[^>]*xmlns=/.test(text)) {
      text = text.replace("<svg", `<svg xmlns="${SVGNS}"`);
    }
    const doc = new DOMParser().parseFromString(text, "image/svg+xml");
    const err = doc.querySelector("parsererror");
    if (err) throw new Error(`Invalid SVG: ${err.textContent}`);
    return doc.documentElement;
  }
  if (svgElementOrText && svgElementOrText.nodeType === 1) {
    return svgElementOrText.cloneNode(true);
  }
  throw new Error("Expected an SVG string or SVGElement");
}

function extractParts(root) {
  const parts = [];
  // Case 1: already paperized SVG with .part[data-part]
  const paperParts = root.querySelectorAll("g.part[data-part]");
  if (paperParts.length > 0) {
    for (const g of paperParts) {
      const shapes = [...g.querySelectorAll(SHAPE_SELECTOR)];
      if (shapes.length) {
        parts.push({ name: (g.dataset.part || "part").trim(), group: g, shapes });
      }
    }
    return parts;
  }

  // Case 2: standard F13 SVG — top-level <g> per part, each with <!--name--> comment
  const doc = root.ownerDocument || document;
  for (const child of root.children) {
    const tag = child.tagName.toLowerCase();
    if (tag === "g") {
      const walker = doc.createTreeWalker(child, NodeFilter.SHOW_COMMENT);
      const comment = walker.nextNode();
      const name = (child.getAttribute("data-part") || comment?.data || "part").trim();
      const shapes = [...child.querySelectorAll(SHAPE_SELECTOR)];
      if (shapes.length) parts.push({ name, group: child, shapes });
    } else if (/^(path|rect|circle|ellipse|polygon|polyline)$/.test(tag)) {
      parts.push({ name: "part", group: null, shapes: [child] });
    }
  }
  return parts;
}

function parseLengthMm(attr) {
  if (!attr) return null;
  const m = String(attr).trim().match(/^([0-9.]+)\s*(mm|cm|in|pt)$/i);
  if (!m) return null;
  const val = parseFloat(m[1]);
  const unit = m[2].toLowerCase();
  if (unit === "mm") return val;
  if (unit === "cm") return val * 10;
  if (unit === "in") return val * 25.4;
  if (unit === "pt") return (val * 25.4) / 72;
  return null;
}

function inferMmPerUnit(root, contentBBox) {
  const vbAttr = root.getAttribute("viewBox");
  const wMm = parseLengthMm(root.getAttribute("width"));
  const hMm = parseLengthMm(root.getAttribute("height"));
  if (vbAttr && (wMm || hMm)) {
    const vb = vbAttr.trim().split(/[\s,]+/).map(Number);
    if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
      if (wMm && hMm) return Math.min(wMm / vb[2], hMm / vb[3]);
      if (wMm) return wMm / vb[2];
      if (hMm) return hMm / vb[3];
    }
  }
  // Fallback: assume hero character height of 100 mm
  const h = contentBBox && contentBBox.height > 1e-3 ? contentBBox.height : 600;
  return 100 / h;
}

function unionBoxes(boxes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of boxes) {
    if (!b || (b.width === 0 && b.height === 0)) continue;
    if (b.x < x0) x0 = b.x;
    if (b.y < y0) y0 = b.y;
    if (b.x + b.width > x1) x1 = b.x + b.width;
    if (b.y + b.height > y1) y1 = b.y + b.height;
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * Build a clean vector <g> for a character, applying optional recolours and accessories,
 * and measure its exact bounding box (synchronously via a temporary off-screen SVG).
 */
function buildCharacterArt(svgElementOrText, { recolors, recolours, accessories, accessory, palette = PALETTES.forest, blend = 0.5, onMeasured = null } = {}) {
  const root = toSvgRoot(svgElementOrText);
  const parts = extractParts(root);
  const pal = resolvePalette(palette);

  const measureSvg = document.createElementNS(SVGNS, "svg");
  measureSvg.setAttribute("xmlns", SVGNS);
  Object.assign(measureSvg.style, {
    position: "fixed",
    left: "-99999px",
    top: "0",
    width: "1024px",
    height: "1024px",
    visibility: "hidden",
    pointerEvents: "none",
  });

  const artGroup = document.createElementNS(SVGNS, "g");
  artGroup.setAttribute("class", "character-art");
  measureSvg.appendChild(artGroup);
  document.body.appendChild(measureSvg);

  try {
    const builtParts = [];
    for (const p of parts) {
      const g = document.createElementNS(SVGNS, "g");
      g.setAttribute("data-part", p.name);
      if (p.group && p.group.getAttribute("transform")) {
        g.setAttribute("transform", p.group.getAttribute("transform"));
      }
      const importedShapes = [];
      for (const s of p.shapes) {
        const el = document.importNode(s, true);
        // Carry over fill from ancestor <g> if shape doesn't specify one
        if (!el.getAttribute("fill") && p.group) {
          let cur = s.parentElement;
          while (cur && cur !== root) {
            const f = cur.getAttribute("fill");
            if (f) { el.setAttribute("fill", f); break; }
            cur = cur.parentElement;
          }
        }
        el.removeAttribute("filter");
        // same palette harmonising as the book (paperize), so the print matches the screen
        const f0 = el.getAttribute("fill");
        if (blend && f0 && /^#[0-9a-f]{3,6}$/i.test(f0)) el.setAttribute("fill", harmonise(f0, pal, blend));
        g.appendChild(el);
        importedShapes.push(el);
      }
      artGroup.appendChild(g);
      builtParts.push({ name: p.name, nameLower: p.name.toLowerCase(), el: g, shapes: importedShapes });
    }

    // Apply recolours (map partName -> hex, applied to every group with that name)
    const colorMap = recolors || recolours;
    if (colorMap && typeof colorMap === "object") {
      for (const [rawKey, hex] of Object.entries(colorMap)) {
        if (!hex) continue;
        const key = rawKey.trim().toLowerCase();
        const matching = builtParts.filter(p => p.nameLower === key || p.nameLower.startsWith(key + " ")); // "scarf" also hits "scarf fringe"
        const shapes = matching.flatMap(p => p.shapes).filter(el => el.getAttribute("fill") !== "none");
        if (!shapes.length) continue;
        const targetLab = hexToLab(hex);
        if (targetLab) {
          const origLabs = shapes.map(s => hexToLab(s.getAttribute("fill") || "#000000"));
          const validLabs = origLabs.filter(Boolean);
          const meanL = validLabs.length
            ? validLabs.reduce((acc, l) => acc + l[0], 0) / validLabs.length
            : targetLab[0];
          shapes.forEach((s, i) => {
            const orig = origLabs[i];
            if (orig && validLabs.length > 1) {
              const L = Math.max(4, Math.min(96, targetLab[0] + (orig[0] - meanL) * 0.75));
              s.setAttribute("fill", labToHex([L, targetLab[1], targetLab[2]]));
            } else {
              s.setAttribute("fill", hex);
            }
          });
        } else {
          shapes.forEach(s => s.setAttribute("fill", hex));
        }
      }
    }

    // Seal anti-aliasing seams AFTER harmonising & recolouring so bleed strokes match final fills
    const charBoxBeforeAcc = artGroup.getBBox();
    sealArtSeams(builtParts, charBoxBeforeAcc);

    // Measure per-part bounding boxes for accessory anchoring
    const partBoxesByName = new Map();
    for (const p of builtParts) {
      const b = p.el.getBBox();
      if (!partBoxesByName.has(p.nameLower)) partBoxesByName.set(p.nameLower, []);
      partBoxesByName.get(p.nameLower).push(b);
    }

    // Attach optional accessories
    const accList = [];
    if (Array.isArray(accessories)) accList.push(...accessories);
    if (accessory) accList.push(typeof accessory === "string" ? { svg: accessory } : accessory);
    const accessoryGroups = [];

    for (const acc of accList) {
      if (!acc || !acc.svg) continue;
      const anchorName = (acc.anchor || "head").trim().toLowerCase();
      let anchorBoxes = partBoxesByName.get(anchorName);
      // For "head", union all head/hair/face/headgear parts when no literal "head" exists
      // so human characters (Alice, Red Riding Hood, Little Prince, Cinderella, etc.)
      // anchor on their full head+hair silhouette instead of shrinking onto a small forehead.
      if ((!anchorBoxes || !anchorBoxes.length) && anchorName === "head") {
        const matched = [];
        for (const [k, v] of partBoxesByName.entries()) {
          if (HEAD_ANCHOR_RE.test(k)) matched.push(...v);
        }
        if (matched.length) anchorBoxes = matched;
      }
      // Fallback: match partial name (e.g., "head" inside "fox head") if exact doesn't exist
      if (!anchorBoxes || !anchorBoxes.length) {
        const matched = [];
        for (const [k, v] of partBoxesByName.entries()) {
          if (k.includes(anchorName)) matched.push(...v);
        }
        if (matched.length) anchorBoxes = matched;
      }
      const anchorBox = anchorBoxes && anchorBoxes.length
        ? unionBoxes(anchorBoxes)
        : artGroup.getBBox();

      const accRoot = toSvgRoot(acc.svg);
      const accParts = extractParts(accRoot);
      const accMeasure = document.createElementNS(SVGNS, "g");
      accMeasure.setAttribute("data-accessory", anchorName);
      const builtAccParts = [];
      for (const ap of accParts) {
        const ag = document.createElementNS(SVGNS, "g");
        ag.setAttribute("data-part", ap.name);
        const importedAccShapes = [];
        for (const s of ap.shapes) {
          const el = document.importNode(s, true);
          el.removeAttribute("filter");
          ag.appendChild(el);
          importedAccShapes.push(el);
        }
        accMeasure.appendChild(ag);
        builtAccParts.push({ name: ap.name, shapes: importedAccShapes });
      }
      artGroup.appendChild(accMeasure);
      accessoryGroups.push(accMeasure);
      const accBBox = accMeasure.getBBox();
      sealArtSeams(builtAccParts, accBBox);
      if (accBBox.width > 1e-3 && accBBox.height > 1e-3) {
        // Scale accessory to anchor width (default 0.56 so a crown perches cleanly atop a side-profile head)
        const widthFactor = acc.scale ?? 0.56;
        const targetW = anchorBox.width * widthFactor;
        const s = targetW / accBBox.width;
        const scaledH = accBBox.height * s;
        const overlapFrac = acc.offsetY ?? 0.16;
        const offsetXFrac = acc.offsetX ?? 0;
        const destCx = anchorBox.x + anchorBox.width * (0.5 + offsetXFrac);
        const destBottomY = anchorBox.y + scaledH * overlapFrac;
        const tx = destCx - (accBBox.x + accBBox.width / 2) * s;
        const ty = destBottomY - (accBBox.y + accBBox.height) * s;
        accMeasure.setAttribute(
          "transform",
          `translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) scale(${s.toFixed(5)})`
        );
      }
    }

    const bbox = artGroup.getBBox();
    const mmPerUnitHint = inferMmPerUnit(root, bbox);
    if (typeof onMeasured === "function") {
      onMeasured({
        measureSvg,
        artGroup,
        builtParts,
        accessoryGroups,
        bbox: { x: bbox.x, y: bbox.y, width: bbox.width, height: bbox.height },
        mmPerUnitHint,
      });
    }
    return {
      root,
      artGroup: artGroup.cloneNode(true),
      bbox: { x: bbox.x, y: bbox.y, width: bbox.width, height: bbox.height },
      mmPerUnitHint,
    };
  } finally {
    measureSvg.remove();
  }
}

// ---------- Synchronous SVG-to-Canvas rasterizer ----------

function applySvgTransform(ctx, transformStr) {
  if (!transformStr) return;
  const re = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  let m;
  while ((m = re.exec(transformStr)) !== null) {
    const fn = m[1].toLowerCase();
    const args = m[2].trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (fn === "translate") {
      ctx.translate(args[0] || 0, args[1] || 0);
    } else if (fn === "scale") {
      ctx.scale(args[0] ?? 1, args[1] ?? args[0] ?? 1);
    } else if (fn === "rotate") {
      const rad = ((args[0] || 0) * Math.PI) / 180;
      if (args.length >= 3) {
        ctx.translate(args[1], args[2]);
        ctx.rotate(rad);
        ctx.translate(-args[1], -args[2]);
      } else {
        ctx.rotate(rad);
      }
    } else if (fn === "matrix" && args.length >= 6) {
      ctx.transform(args[0], args[1], args[2], args[3], args[4], args[5]);
    } else if (fn === "skewx") {
      ctx.transform(1, 0, Math.tan(((args[0] || 0) * Math.PI) / 180), 1, 0, 0);
    } else if (fn === "skewy") {
      ctx.transform(1, Math.tan(((args[0] || 0) * Math.PI) / 180), 0, 1, 0, 0);
    }
  }
}

function drawSvgTreeToCanvas(ctx, node) {
  const tf = node.getAttribute && node.getAttribute("transform");
  if (tf) {
    ctx.save();
    applySvgTransform(ctx, tf);
  }
  const tag = node.tagName ? node.tagName.toLowerCase() : "";
  if (tag === "g" || tag === "svg") {
    for (const child of node.children) drawSvgTreeToCanvas(ctx, child);
  } else {
    const fill = node.getAttribute("fill");
    const stroke = node.getAttribute("stroke");
    const hasFill = fill !== "none";
    const hasStroke = stroke && stroke !== "none";
    const fillRule = node.getAttribute("fill-rule") === "evenodd" ? "evenodd" : "nonzero";

    if (tag === "path") {
      const d = node.getAttribute("d");
      if (d) {
        const p2d = new Path2D(d);
        if (hasFill) ctx.fill(p2d, fillRule);
        if (hasStroke) {
          ctx.lineWidth = parseFloat(node.getAttribute("stroke-width") || "1") || 1;
          ctx.lineJoin = "round";
          ctx.lineCap = "round";
          ctx.stroke(p2d);
        }
      }
    } else if (tag === "rect") {
      const x = parseFloat(node.getAttribute("x") || "0");
      const y = parseFloat(node.getAttribute("y") || "0");
      const w = parseFloat(node.getAttribute("width") || "0");
      const h = parseFloat(node.getAttribute("height") || "0");
      if (w > 0 && h > 0) {
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        if (hasFill) ctx.fill();
        if (hasStroke) ctx.stroke();
      }
    } else if (tag === "circle") {
      const cx = parseFloat(node.getAttribute("cx") || "0");
      const cy = parseFloat(node.getAttribute("cy") || "0");
      const r = parseFloat(node.getAttribute("r") || "0");
      if (r > 0) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        if (hasFill) ctx.fill();
        if (hasStroke) ctx.stroke();
      }
    } else if (tag === "ellipse") {
      const cx = parseFloat(node.getAttribute("cx") || "0");
      const cy = parseFloat(node.getAttribute("cy") || "0");
      const rx = parseFloat(node.getAttribute("rx") || "0");
      const ry = parseFloat(node.getAttribute("ry") || "0");
      if (rx > 0 && ry > 0) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        if (hasFill) ctx.fill();
        if (hasStroke) ctx.stroke();
      }
    } else if (tag === "polygon" || tag === "polyline") {
      const nums = (node.getAttribute("points") || "").trim().split(/[\s,]+/).filter(Boolean).map(Number);
      if (nums.length >= 4) {
        ctx.beginPath();
        ctx.moveTo(nums[0], nums[1]);
        for (let i = 2; i + 1 < nums.length; i += 2) ctx.lineTo(nums[i], nums[i + 1]);
        if (tag === "polygon") ctx.closePath();
        if (hasFill) ctx.fill(fillRule);
        if (hasStroke) ctx.stroke();
      }
    }
  }
  if (tf) ctx.restore();
}

// ---------- Exact 2D Euclidean Distance Transform (Felzenszwalb & Huttenlocher) ----------

const EDT_INF = 1e12;

function edt1d(f, d, v, z, n) {
  let k = 0;
  v[0] = 0;
  z[0] = -EDT_INF;
  z[1] = EDT_INF;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = EDT_INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const diff = q - v[k];
    d[q] = diff * diff + f[v[k]];
  }
}

/**
 * Exact 2D Euclidean distance from every pixel to the nearest pixel where mask[i] === featureVal.
 */
function edt2d(mask, W, H, featureVal) {
  const N = W * H;
  const maxDim = Math.max(W, H);
  const f = new Float64Array(maxDim);
  const d = new Float64Array(maxDim);
  const v = new Int32Array(maxDim);
  const z = new Float64Array(maxDim + 1);
  const tmp = new Float64Array(N);
  const out = new Float32Array(N);

  // Pass 1: along columns
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      f[y] = mask[y * W + x] === featureVal ? 0 : EDT_INF;
    }
    edt1d(f, d, v, z, H);
    for (let y = 0; y < H; y++) {
      tmp[y * W + x] = d[y];
    }
  }

  // Pass 2: along rows
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      f[x] = tmp[row + x];
    }
    edt1d(f, d, v, z, W);
    for (let x = 0; x < W; x++) {
      out[row + x] = Math.sqrt(d[x]);
    }
  }
  return out;
}

// ---------- Exterior flood-fill (hole elimination) & island bridging ----------

function floodFillExterior(mask, W, H) {
  const N = W * H;
  const ext = new Uint8Array(N);
  const queue = new Int32Array(N);
  let head = 0, tail = 0;

  const push = idx => {
    if (mask[idx] === 0 && ext[idx] === 0) {
      ext[idx] = 1;
      queue[tail++] = idx;
    }
  };
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { push(y * W); push(y * W + (W - 1)); }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % W;
    const y = (idx - x) / W;
    if (x > 0) push(idx - 1);
    if (x + 1 < W) push(idx + 1);
    if (y > 0) push(idx - W);
    if (y + 1 < H) push(idx + W);
  }
  return ext;
}

/**
 * If a drawing still has >1 disconnected solid component after dilation,
 * bridge significant secondary islands to the main component so cutPath
 * always yields one single unified paper piece.
 */
function ensureSingleComponent(mask, W, H, bridgeRadius) {
  const N = W * H;
  const labels = new Int32Array(N);
  const queue = new Int32Array(N);
  const comps = []; // { id, size, boundary: [idx, ...] }

  let curLabel = 0;
  for (let i = 0; i < N; i++) {
    if (mask[i] === 0 || labels[i] !== 0) continue;
    curLabel++;
    let head = 0, tail = 0;
    labels[i] = curLabel;
    queue[tail++] = i;
    const boundary = [];
    while (head < tail) {
      const idx = queue[head++];
      const x = idx % W;
      const y = (idx - x) / W;
      let isBorder = false;
      const nbs = [
        x > 0 ? idx - 1 : -1,
        x + 1 < W ? idx + 1 : -1,
        y > 0 ? idx - W : -1,
        y + 1 < H ? idx + W : -1,
      ];
      for (const nb of nbs) {
        if (nb < 0 || mask[nb] === 0) {
          isBorder = true;
        } else if (labels[nb] === 0) {
          labels[nb] = curLabel;
          queue[tail++] = nb;
        }
      }
      if (isBorder) boundary.push(idx);
    }
    comps.push({ id: curLabel, size: tail, boundary });
  }

  if (comps.length <= 1) return;
  comps.sort((a, b) => b.size - a.size);
  const main = comps[0];
  const r = Math.max(2, Math.ceil(bridgeRadius));
  const r2 = r * r;

  // Subsample boundary points for fast closest-pair lookup
  const sample = arr => {
    const step = Math.max(1, Math.floor(arr.length / 240));
    const out = [];
    for (let i = 0; i < arr.length; i += step) out.push(arr[i]);
    return out;
  };
  const mainB = sample(main.boundary);

  for (let c = 1; c < comps.length; c++) {
    // Drop tiny specks (< 0.15% of main area)
    if (comps[c].size < main.size * 0.0015) {
      for (let i = 0; i < N; i++) if (labels[i] === comps[c].id) mask[i] = 0;
      continue;
    }
    const secB = sample(comps[c].boundary);
    let bestD2 = Infinity, pA = mainB[0], pB = secB[0];
    for (const a of mainB) {
      const ax = a % W, ay = (a - ax) / W;
      for (const b of secB) {
        const bx = b % W, by = (b - bx) / W;
        const d2 = (ax - bx) ** 2 + (ay - by) ** 2;
        if (d2 < bestD2) { bestD2 = d2; pA = a; pB = b; }
      }
    }
    // Paint a thick capsule between pA and pB
    const ax = pA % W, ay = (pA - ax) / W;
    const bx = pB % W, by = (pB - bx) / W;
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
    for (let s = 0; s <= steps; s++) {
      const cx = Math.round(ax + ((bx - ax) * s) / steps);
      const cy = Math.round(ay + ((by - ay) * s) / steps);
      for (let dy = -r; dy <= r; dy++) {
        const yy = cy + dy;
        if (yy < 1 || yy >= H - 1) continue;
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy > r2) continue;
          const xx = cx + dx;
          if (xx < 1 || xx >= W - 1) continue;
          mask[yy * W + xx] = 1;
        }
      }
    }
    mainB.push(...secB);
  }
}

// ---------- Sub-pixel Marching Squares (integer edge IDs, clockwise outer contour) ----------

function traceOuterContour(field, W, H, iso) {
  const edgeCount = 2 * W * H;
  const nextEdge = new Int32Array(edgeCount).fill(-1);
  const edgeX = new Float32Array(edgeCount);
  const edgeY = new Float32Array(edgeCount);

  const clampT = t => (t < 0.001 ? 0.001 : t > 0.999 ? 0.999 : t);
  const hEdge = (x, y) => 2 * (y * W + x);
  const vEdge = (x, y) => 2 * (y * W + x) + 1;

  for (let y = 0; y < H - 1; y++) {
    const row0 = y * W;
    const row1 = row0 + W;
    for (let x = 0; x < W - 1; x++) {
      const v0 = field[row0 + x];
      const v1 = field[row0 + x + 1];
      const v2 = field[row1 + x + 1];
      const v3 = field[row1 + x];
      const code =
        (v0 >= iso ? 8 : 0) |
        (v1 >= iso ? 4 : 0) |
        (v2 >= iso ? 2 : 0) |
        (v3 >= iso ? 1 : 0);
      if (code === 0 || code === 15) continue;

      const ids = [
        hEdge(x, y),     // 0: top
        vEdge(x + 1, y), // 1: right
        hEdge(x, y + 1), // 2: bottom
        vEdge(x, y),     // 3: left
      ];

      // Interpolate edge crossing points lazily
      const ensurePt = e => {
        const id = ids[e];
        if (edgeX[id] !== 0 || edgeY[id] !== 0) return id;
        if (e === 0) {
          edgeX[id] = x + clampT((iso - v0) / (v1 - v0));
          edgeY[id] = y;
        } else if (e === 1) {
          edgeX[id] = x + 1;
          edgeY[id] = y + clampT((iso - v1) / (v2 - v1));
        } else if (e === 2) {
          edgeX[id] = x + clampT((iso - v3) / (v2 - v3));
          edgeY[id] = y + 1;
        } else {
          edgeX[id] = x;
          edgeY[id] = y + clampT((iso - v0) / (v3 - v0));
        }
        return id;
      };

      const addSeg = (eFrom, eTo) => {
        const a = ensurePt(eFrom);
        const b = ensurePt(eTo);
        nextEdge[a] = b;
      };

      // Oriented segments: interior (>= iso) on RIGHT => clockwise outer loop (+x right, +y down)
      switch (code) {
        case 1: addSeg(3, 2); break;
        case 2: addSeg(2, 1); break;
        case 3: addSeg(3, 1); break;
        case 4: addSeg(1, 0); break;
        case 5: {
          const avg = 0.25 * (v0 + v1 + v2 + v3);
          if (avg >= iso) { addSeg(3, 0); addSeg(1, 2); }
          else { addSeg(3, 2); addSeg(1, 0); }
          break;
        }
        case 6: addSeg(2, 0); break;
        case 7: addSeg(3, 0); break;
        case 8: addSeg(0, 3); break;
        case 9: addSeg(0, 2); break;
        case 10: {
          const avg = 0.25 * (v0 + v1 + v2 + v3);
          if (avg >= iso) { addSeg(0, 1); addSeg(2, 3); }
          else { addSeg(0, 3); addSeg(2, 1); }
          break;
        }
        case 11: addSeg(0, 1); break;
        case 12: addSeg(1, 3); break;
        case 13: addSeg(1, 2); break;
        case 14: addSeg(2, 3); break;
      }
    }
  }

  // Extract all closed loops, keep the one with largest positive signed area (outermost boundary)
  const visited = new Uint8Array(edgeCount);
  let bestLoop = null;
  let bestArea = -Infinity;

  for (let start = 0; start < edgeCount; start++) {
    if (nextEdge[start] === -1 || visited[start]) continue;
    const pts = [];
    let cur = start;
    while (cur !== -1 && !visited[cur]) {
      visited[cur] = 1;
      pts.push({ x: edgeX[cur], y: edgeY[cur] });
      cur = nextEdge[cur];
    }
    if (pts.length < 3) continue;
    // Signed area in screen coordinates (positive = clockwise)
    let area2 = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      area2 += p.x * q.y - q.x * p.y;
    }
    // Note: in +x right, +y down, clockwise has NEGATIVE shoelace sum (x*y' - x'*y) or POSITIVE?
    // Check square (0,0)->(1,0)->(1,1)->(0,1): (0*0-1*0)+(1*1-1*0)+(1*1-0*1)+(0*0-0*1) = +2!
    // So clockwise in screen coords has POSITIVE area2!
    if (area2 > bestArea) {
      bestArea = area2;
      bestLoop = pts;
    }
  }
  return bestLoop || [];
}

// ---------- Polyline smoothing, RDP simplification & Centripetal Catmull-Rom -> Cubic Béziers ----------

function taubinSmooth(pts, closed, passes = 2) {
  let cur = pts.map(p => ({ x: p.x, y: p.y }));
  const n = cur.length;
  if (n < 4) return cur;

  const step = (arr, lambda) => {
    const next = new Array(n);
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) {
        next[i] = { x: arr[i].x, y: arr[i].y };
        continue;
      }
      const prev = arr[(i - 1 + n) % n];
      const curr = arr[i];
      const succ = arr[(i + 1) % n];
      const avgX = 0.5 * (prev.x + succ.x);
      const avgY = 0.5 * (prev.y + succ.y);
      next[i] = {
        x: curr.x + lambda * (avgX - curr.x),
        y: curr.y + lambda * (avgY - curr.y),
      };
    }
    return next;
  };

  for (let p = 0; p < passes; p++) {
    cur = step(cur, 0.5);
    cur = step(cur, -0.53);
  }
  return cur;
}

function pointSegDistSq(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const px = a.x + t * dx;
  const py = a.y + t * dy;
  return (p.x - px) ** 2 + (p.y - py) ** 2;
}

function rdpOpen(pts, eps) {
  if (pts.length <= 2) return pts.slice();
  const epsSq = eps * eps;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let maxD = -1, maxIdx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = pointSegDistSq(pts[i], pts[a], pts[b]);
      if (d > maxD) { maxD = d; maxIdx = i; }
    }
    if (maxD > epsSq && maxIdx !== -1) {
      keep[maxIdx] = 1;
      stack.push([a, maxIdx], [maxIdx, b]);
    }
  }
  const out = [];
  for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(pts[i]);
  return out;
}

function rdpClosed(pts, eps) {
  if (pts.length <= 4) return pts.slice();
  // Split at antipodal pair for symmetric simplification
  let farIdx = 1, farD2 = -1;
  for (let i = 1; i < pts.length; i++) {
    const d2 = (pts[i].x - pts[0].x) ** 2 + (pts[i].y - pts[0].y) ** 2;
    if (d2 > farD2) { farD2 = d2; farIdx = i; }
  }
  const firstHalf = pts.slice(0, farIdx + 1);
  const secondHalf = [...pts.slice(farIdx), pts[0]];
  const s1 = rdpOpen(firstHalf, eps);
  const s2 = rdpOpen(secondHalf, eps);
  return [...s1.slice(0, -1), ...s2.slice(0, -1)];
}

function pruneShortSegments(pts, minDist, closed) {
  if (pts.length <= 3) return pts;
  const minD2 = minDist * minDist;
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = out[out.length - 1];
    const p = pts[i];
    const isLastOpen = !closed && i === pts.length - 1;
    if (isLastOpen) {
      // If penultimate is too close to last, replace penultimate with last
      if (out.length > 1 && (p.x - prev.x) ** 2 + (p.y - prev.y) ** 2 < minD2) {
        out[out.length - 1] = p;
      } else {
        out.push(p);
      }
    } else if ((p.x - prev.x) ** 2 + (p.y - prev.y) ** 2 >= minD2) {
      out.push(p);
    }
  }
  if (closed && out.length > 3) {
    const first = out[0], last = out[out.length - 1];
    if ((last.x - first.x) ** 2 + (last.y - first.y) ** 2 < minD2) out.pop();
  }
  return out;
}

/**
 * Convert a polyline to smooth Centripetal Catmull-Rom cubic Bézier segments.
 * Returns array of { c1, c2, end } starting from pts[0].
 */
function catmullRomToBeziers(pts, closed) {
  const n = pts.length;
  if (n < 2) return [];
  const segCount = closed ? n : n - 1;
  const alpha = 0.5; // centripetal — guaranteed cusp-free & loop-free

  const getPt = idx => {
    if (closed) return pts[((idx % n) + n) % n];
    if (idx < 0) return { x: 2 * pts[0].x - pts[1].x, y: 2 * pts[0].y - pts[1].y };
    if (idx >= n) return { x: 2 * pts[n - 1].x - pts[n - 2].x, y: 2 * pts[n - 1].y - pts[n - 2].y };
    return pts[idx];
  };

  const segs = [];
  for (let i = 0; i < segCount; i++) {
    const p0 = getPt(i - 1);
    const p1 = getPt(i);
    const p2 = getPt(i + 1);
    const p3 = getPt(i + 2);

    const d01 = Math.max(1e-4, Math.hypot(p1.x - p0.x, p1.y - p0.y));
    const d12 = Math.max(1e-4, Math.hypot(p2.x - p1.x, p2.y - p1.y));
    const d23 = Math.max(1e-4, Math.hypot(p3.x - p2.x, p3.y - p2.y));

    const t0 = 0;
    const t1 = d01 ** alpha;
    const t2 = t1 + d12 ** alpha;
    const t3 = t2 + d23 ** alpha;

    const dt10 = t1 - t0;
    const dt21 = t2 - t1;
    const dt32 = t3 - t2;
    const dt20 = t2 - t0;
    const dt31 = t3 - t1;

    // Barry-Goldman centripetal tangents
    let m1x = dt21 * ((p1.x - p0.x) / dt10 - (p2.x - p0.x) / dt20 + (p2.x - p1.x) / dt21);
    let m1y = dt21 * ((p1.y - p0.y) / dt10 - (p2.y - p0.y) / dt20 + (p2.y - p1.y) / dt21);
    let m2x = dt21 * ((p2.x - p1.x) / dt21 - (p3.x - p1.x) / dt31 + (p3.x - p2.x) / dt32);
    let m2y = dt21 * ((p2.y - p1.y) / dt21 - (p3.y - p1.y) / dt31 + (p3.y - p2.y) / dt32);

    // Clamp handle lengths to prevent any overshoot/self-intersection
    const maxH = d12 * 0.42;
    let h1x = m1x / 3, h1y = m1y / 3;
    const h1Len = Math.hypot(h1x, h1y);
    if (h1Len > maxH) { const s = maxH / h1Len; h1x *= s; h1y *= s; }

    let h2x = -m2x / 3, h2y = -m2y / 3;
    const h2Len = Math.hypot(h2x, h2y);
    if (h2Len > maxH) { const s = maxH / h2Len; h2x *= s; h2y *= s; }

    segs.push({
      c1: { x: p1.x + h1x, y: p1.y + h1y },
      c2: { x: p2.x + h2x, y: p2.y + h2y },
      end: { x: p2.x, y: p2.y },
    });
  }
  return segs;
}

// ---------- Core silhouette + contour pipeline ----------

function computeSilhouetteContour(artGroup, bbox, {
  mmPerUnit,
  offsetMm = 3,
  closeMm = null,
  pxPerMm = 5,
  rdpMm = 0.35,
  onDrawMask = null,
}) {
  if (bbox.width <= 1e-3 || bbox.height <= 1e-3) {
    return null;
  }
  const effCloseMm = closeMm ?? Math.min(Math.max(offsetMm * 1.05, 2.5), 3.6);
  // Dynamically cap canvas dimension to ~1050px for instant responsiveness
  const estW = (bbox.width * mmPerUnit + 2 * (offsetMm + effCloseMm) + 6) * pxPerMm;
  const estH = (bbox.height * mmPerUnit + 2 * (offsetMm + effCloseMm) + 6) * pxPerMm;
  const maxDim = Math.max(estW, estH);
  const actualPxPerMm = maxDim > 1050 ? (pxPerMm * 1050) / maxDim : pxPerMm;

  const pxPerUnit = mmPerUnit * actualPxPerMm;
  const offsetPx = Math.max(0.5, offsetMm * actualPxPerMm);
  const closePx = Math.max(0.5, effCloseMm * actualPxPerMm);
  const padPx = Math.ceil(offsetPx + closePx) + 8;

  const W = Math.ceil(bbox.width * pxPerUnit) + 2 * padPx;
  const H = Math.ceil(bbox.height * pxPerUnit) + 2 * padPx;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#000000";
  ctx.strokeStyle = "#000000";
  ctx.save();
  ctx.translate(padPx, padPx);
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(-bbox.x, -bbox.y);
  drawSvgTreeToCanvas(ctx, artGroup);
  if (typeof onDrawMask === "function") {
    onDrawMask(ctx, { mmPerUnit, pxPerUnit, pxPerMm: actualPxPerMm, padPx, bbox });
  }
  ctx.restore();

  const rgba = ctx.getImageData(0, 0, W, H).data;
  const N = W * H;
  const binary = new Uint8Array(N);
  let hasPixels = false;
  for (let i = 0; i < N; i++) {
    if (rgba[i * 4 + 3] > 32) {
      binary[i] = 1;
      hasPixels = true;
    }
  }
  if (!hasPixels) return null;

  // 1. Exact EDT from silhouette foreground
  const dist1 = edt2d(binary, W, H, 1);

  // 2. Dilate by (offsetPx + closePx)
  const dilR = offsetPx + closePx;
  const dilated = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (dist1[i] <= dilR) dilated[i] = 1;
  }

  // 3. Ensure single connected component & fill all interior holes
  ensureSingleComponent(dilated, W, H, offsetPx);
  const exterior = floodFillExterior(dilated, W, H);

  // 4. Exact EDT from exterior -> iso-level at closePx is exact morphological closing of offsetPx dilation!
  const dist2 = edt2d(exterior, W, H, 1);

  // 5. Sub-pixel Marching Squares (clockwise outer contour)
  const rawPts = traceOuterContour(dist2, W, H, closePx);
  if (rawPts.length < 3) return null;

  const toWorld = p => ({
    x: (p.x - padPx) / pxPerUnit + bbox.x,
    y: (p.y - padPx) / pxPerUnit + bbox.y,
  });

  return {
    rawPts,
    W,
    H,
    padPx,
    pxPerMm: actualPxPerMm,
    pxPerUnit,
    offsetPx,
    rdpPx: Math.max(0.6, rdpMm * actualPxPerMm),
    toWorld,
  };
}

/**
 * Find the lowest (largest y) intersection of vertical line x = targetX
 * with closed polygon pts. Returns { idx, x, y } where idx is the starting vertex
 * of the intersected edge pts[idx] -> pts[(idx+1)%n].
 */
function findLowestVerticalIntersection(pts, targetX) {
  const n = pts.length;
  let best = null;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    if ((a.x <= targetX && b.x >= targetX) || (b.x <= targetX && a.x >= targetX)) {
      const dx = b.x - a.x;
      let y;
      if (Math.abs(dx) < 1e-9) {
        y = Math.max(a.y, b.y);
      } else {
        const t = (targetX - a.x) / dx;
        if (t < -1e-6 || t > 1 + 1e-6) continue;
        y = a.y + Math.max(0, Math.min(1, t)) * (b.y - a.y);
      }
      if (!best || y > best.y) {
        best = { idx: i, x: targetX, y };
      }
    }
  }
  return best;
}

/**
 * Compute both the pure silhouette cut path AND the stand-tab-integrated cut path + fold lines
 * in local millimeter coordinates (origin at artwork bbox top-left = (0, 0)).
 */
function buildCharacterCutGeometry(artGroup, bbox, {
  mmPerUnit,
  offsetMm = 3,
  tabFootDepthMm = 13,
  tabLipDepthMm = 9,
  cornerRadiusMm = 2.0,
  includeStandTab = true,
  onDrawMask = null,
}) {
  const sil = computeSilhouetteContour(artGroup, bbox, { mmPerUnit, offsetMm, onDrawMask });
  if (!sil) return null;

  const { rawPts, pxPerMm, rdpPx, padPx } = sil;
  const toLocalMm = p => ({
    x: (p.x - padPx) / pxPerMm,
    y: (p.y - padPx) / pxPerMm,
  });

  // Measure silhouette vertical bounds & bottom foot contact band in canvas pixels
  let silMinX = Infinity, silMaxX = -Infinity, silMinY = Infinity, silMaxY = -Infinity;
  let topIdx = 0;
  for (let i = 0; i < rawPts.length; i++) {
    const p = rawPts[i];
    if (p.x < silMinX) silMinX = p.x;
    if (p.x > silMaxX) silMaxX = p.x;
    if (p.y < silMinY) { silMinY = p.y; topIdx = i; }
    if (p.y > silMaxY) silMaxY = p.y;
  }

  const fmt = v => v.toFixed(2);

  if (!includeStandTab) {
    const smoothed = taubinSmooth(rawPts, true, 2);
    const simplified = pruneShortSegments(rdpClosed(smoothed, rdpPx), 0.75 * pxPerMm, true);
    const beziers = catmullRomToBeziers(simplified, true);
    const pStart = toLocalMm(simplified[0]);
    const parts = [`M${fmt(pStart.x)} ${fmt(pStart.y)}`];
    for (const seg of beziers) {
      const c1 = toLocalMm(seg.c1);
      const c2 = toLocalMm(seg.c2);
      const end = toLocalMm(seg.end);
      parts.push(`C${fmt(c1.x)} ${fmt(c1.y)} ${fmt(c2.x)} ${fmt(c2.y)} ${fmt(end.x)} ${fmt(end.y)}`);
    }
    parts.push("Z");
    const minXMm = (silMinX - padPx) / pxPerMm;
    const maxXMm = (silMaxX - padPx) / pxPerMm;
    const minYMm = (silMinY - padPx) / pxPerMm;
    const maxYMm = (silMaxY - padPx) / pxPerMm;
    return {
      cutWithTabD: parts.join(" "),
      tabFillD: "",
      fold1: null,
      fold2: null,
      tabBox: null,
      boundsMm: {
        x: minXMm,
        y: minYMm,
        width: maxXMm - minXMm,
        height: maxYMm - minYMm,
      },
    };
  }

  const silH = silMaxY - silMinY;
  const silW = silMaxX - silMinX;
  const footBand = Math.max(4.5 * pxPerMm, silH * 0.045);

  // Collect x-range of pixels near the bottom of the silhouette (feet / base)
  const footXs = [];
  for (const p of rawPts) {
    if (p.y >= silMaxY - footBand) footXs.push(p.x);
  }
  footXs.sort((a, b) => a - b);
  let footMinX = footXs.length ? footXs[0] : silMinX + silW * 0.25;
  let footMaxX = footXs.length ? footXs[footXs.length - 1] : silMaxX - silW * 0.25;

  // Inset tab slightly from the rounded outer edges of the feet so junctions are crisp
  const footSpan = footMaxX - footMinX;
  const inset = Math.min(3.5 * pxPerMm, footSpan * 0.12);
  let tabLeft = footMinX + inset;
  let tabRight = footMaxX - inset;

  // Ensure a reasonable minimum tab width (staying inside silhouette x bounds)
  const minTabPx = Math.min(silW * 0.55, 32 * pxPerMm);
  if (tabRight - tabLeft < minTabPx) {
    const mid = 0.5 * (tabLeft + tabRight);
    tabLeft = Math.max(silMinX + 2 * pxPerMm, mid - minTabPx / 2);
    tabRight = Math.min(silMaxX - 2 * pxPerMm, mid + minTabPx / 2);
  }

  // Locate exact lowest intersections L and R on rawPts
  const hitL = findLowestVerticalIntersection(rawPts, tabLeft);
  const hitR = findLowestVerticalIntersection(rawPts, tabRight);

  const tabFootPx = tabFootDepthMm * pxPerMm;
  const tabLipPx = tabLipDepthMm * pxPerMm;
  const yFold1Px = Math.max(silMaxY, hitL ? hitL.y : silMaxY, hitR ? hitR.y : silMaxY);
  const yFold2Px = yFold1Px + tabFootPx;
  const yTabBottomPx = yFold2Px + tabLipPx;
  const crPx = Math.min(cornerRadiusMm * pxPerMm, (tabRight - tabLeft) * 0.18, tabLipPx * 0.45);

  // Extract the upper silhouette arc going clockwise from L -> (over top) -> R
  let cutWithTabD = "";
  if (hitL && hitR && hitL.idx !== hitR.idx) {
    const n = rawPts.length;
    // Walk forward (clockwise) from hitL.idx + 1 to hitR.idx
    const fwdArc = [{ x: hitL.x, y: hitL.y }];
    let hasTop = false;
    let cur = (hitL.idx + 1) % n;
    let guard = 0;
    while (guard++ <= n) {
      if (cur === topIdx) hasTop = true;
      fwdArc.push(rawPts[cur]);
      if (cur === hitR.idx) break;
      cur = (cur + 1) % n;
    }
    fwdArc.push({ x: hitR.x, y: hitR.y });

    let upperArc = fwdArc;
    if (!hasTop) {
      // Fallback: walk the opposite direction if orientation ever differed
      upperArc = [{ x: hitL.x, y: hitL.y }];
      cur = hitL.idx;
      guard = 0;
      while (guard++ <= n) {
        upperArc.push(rawPts[cur]);
        if (cur === (hitR.idx + 1) % n) break;
        cur = (cur - 1 + n) % n;
      }
      upperArc.push({ x: hitR.x, y: hitR.y });
    }

    const smoothed = taubinSmooth(upperArc, false, 2);
    const simplified = pruneShortSegments(rdpOpen(smoothed, rdpPx), 0.75 * pxPerMm, false);
    const beziers = catmullRomToBeziers(simplified, false);

    const pStart = toLocalMm(simplified[0]);
    const parts = [`M${fmt(pStart.x)} ${fmt(pStart.y)}`];
    for (const seg of beziers) {
      const c1 = toLocalMm(seg.c1);
      const c2 = toLocalMm(seg.c2);
      const end = toLocalMm(seg.end);
      parts.push(`C${fmt(c1.x)} ${fmt(c1.y)} ${fmt(c2.x)} ${fmt(c2.y)} ${fmt(end.x)} ${fmt(end.y)}`);
    }

    // Append razor-clean straight stand tab with gently rounded bottom corners
    const tl = toLocalMm({ x: tabLeft, y: yFold1Px });
    const tr = toLocalMm({ x: tabRight, y: yFold1Px });
    const botY = (yTabBottomPx - padPx) / pxPerMm;
    const cr = crPx / pxPerMm;
    parts.push(`L${fmt(tr.x)} ${fmt(botY - cr)}`);
    parts.push(`Q${fmt(tr.x)} ${fmt(botY)} ${fmt(tr.x - cr)} ${fmt(botY)}`);
    parts.push(`L${fmt(tl.x + cr)} ${fmt(botY)}`);
    parts.push(`Q${fmt(tl.x)} ${fmt(botY)} ${fmt(tl.x)} ${fmt(botY - cr)}`);
    parts.push("Z");
    cutWithTabD = parts.join(" ");
  } else {
    // Degenerate fallback: pure closed silhouette
    const smoothed = taubinSmooth(rawPts, true, 2);
    const simplified = pruneShortSegments(rdpClosed(smoothed, rdpPx), 0.75 * pxPerMm, true);
    const beziers = catmullRomToBeziers(simplified, true);
    const pStart = toLocalMm(simplified[0]);
    const parts = [`M${fmt(pStart.x)} ${fmt(pStart.y)}`];
    for (const seg of beziers) {
      const c1 = toLocalMm(seg.c1);
      const c2 = toLocalMm(seg.c2);
      const end = toLocalMm(seg.end);
      parts.push(`C${fmt(c1.x)} ${fmt(c1.y)} ${fmt(c2.x)} ${fmt(c2.y)} ${fmt(end.x)} ${fmt(end.y)}`);
    }
    parts.push("Z");
    cutWithTabD = parts.join(" ");
  }

  const tabLeftMm = (tabLeft - padPx) / pxPerMm;
  const tabRightMm = (tabRight - padPx) / pxPerMm;
  const yFold1Mm = (yFold1Px - padPx) / pxPerMm;
  const yFold2Mm = (yFold2Px - padPx) / pxPerMm;
  const yTabBottomMm = (yTabBottomPx - padPx) / pxPerMm;
  const crMm = crPx / pxPerMm;

  const tabFillD = [
    `M${fmt(tabLeftMm)} ${fmt(yFold1Mm)}`,
    `L${fmt(tabRightMm)} ${fmt(yFold1Mm)}`,
    `L${fmt(tabRightMm)} ${fmt(yTabBottomMm - crMm)}`,
    `Q${fmt(tabRightMm)} ${fmt(yTabBottomMm)} ${fmt(tabRightMm - crMm)} ${fmt(yTabBottomMm)}`,
    `L${fmt(tabLeftMm + crMm)} ${fmt(yTabBottomMm)}`,
    `Q${fmt(tabLeftMm)} ${fmt(yTabBottomMm)} ${fmt(tabLeftMm)} ${fmt(yTabBottomMm - crMm)}`,
    "Z",
  ].join(" ");

  const minXMm = (silMinX - padPx) / pxPerMm;
  const maxXMm = (silMaxX - padPx) / pxPerMm;
  const minYMm = (silMinY - padPx) / pxPerMm;
  const maxYMm = yTabBottomMm;

  return {
    cutWithTabD,
    tabFillD,
    fold1: { x1: tabLeftMm, y1: yFold1Mm, x2: tabRightMm, y2: yFold1Mm },
    fold2: { x1: tabLeftMm, y1: yFold2Mm, x2: tabRightMm, y2: yFold2Mm },
    tabBox: {
      x: tabLeftMm,
      y: yFold1Mm,
      width: tabRightMm - tabLeftMm,
      height: yTabBottomMm - yFold1Mm,
      footDepth: yFold2Mm - yFold1Mm,
      lipDepth: yTabBottomMm - yFold2Mm,
    },
    boundsMm: {
      x: minXMm,
      y: minYMm,
      width: maxXMm - minXMm,
      height: maxYMm - minYMm,
    },
  };
}

// ---------- Public Export 1: cutPath ----------

/**
 * Compute a single smooth, closed SVG path `d` representing the outer silhouette
 * of `svgElementOrText` offset outward by `offsetMm` (no holes, no jaggies).
 * Coordinates are returned in the input SVG's own user coordinate system.
 *
 * @param {string|SVGElement} svgElementOrText
 * @param {object} [opts]
 * @param {number} [opts.offsetMm=3]          Outward offset in mm
 * @param {number} [opts.mmPerUnit]           Explicit scale (mm per SVG unit)
 * @param {number} [opts.heightMm]            Target printed height in mm (derives mmPerUnit)
 * @param {number} [opts.widthMm]             Target printed width in mm (derives mmPerUnit)
 * @param {number} [opts.closeMm]             Concave fillet smoothing radius in mm
 * @param {object} [opts.recolors]            Optional partName -> hex map
 * @param {object|Array} [opts.accessory]     Optional accessory to include in silhouette
 * @returns {string} SVG path `d` attribute string
 */
export function cutPath(svgElementOrText, opts = {}) {
  const {
    offsetMm = 3,
    mmPerUnit = null,
    heightMm = null,
    widthMm = null,
    closeMm = null,
    pxPerMm = 5,
    rdpMm = 0.35,
    recolors = null,
    recolours = null,
    accessory = null,
    accessories = null,
    palette = null,
  } = opts;

  const built = buildCharacterArt(svgElementOrText, { recolors, recolours, accessory, accessories, palette });
  const { artGroup, bbox, mmPerUnitHint } = built;
  if (bbox.width <= 1e-3 || bbox.height <= 1e-3) return "";

  let scale = mmPerUnit;
  if (!scale && heightMm) scale = heightMm / bbox.height;
  if (!scale && widthMm) scale = widthMm / bbox.width;
  if (!scale) scale = mmPerUnitHint;

  const sil = computeSilhouetteContour(artGroup, bbox, {
    mmPerUnit: scale,
    offsetMm,
    closeMm,
    pxPerMm,
    rdpMm,
  });
  if (!sil) return "";

  const smoothed = taubinSmooth(sil.rawPts, true, 2);
  const simplified = pruneShortSegments(rdpClosed(smoothed, sil.rdpPx), 0.75 * sil.pxPerMm, true);
  if (simplified.length < 3) return "";

  const beziers = catmullRomToBeziers(simplified, true);
  const fmt = v => v.toFixed(2);
  const p0 = sil.toWorld(simplified[0]);
  const cmds = [`M${fmt(p0.x)} ${fmt(p0.y)}`];
  for (const seg of beziers) {
    const c1 = sil.toWorld(seg.c1);
    const c2 = sil.toWorld(seg.c2);
    const end = sil.toWorld(seg.end);
    cmds.push(`C${fmt(c1.x)} ${fmt(c1.y)} ${fmt(c2.x)} ${fmt(c2.y)} ${fmt(end.x)} ${fmt(end.y)}`);
  }
  cmds.push("Z");
  return cmds.join(" ");
}

// ---------- A4 Sheet Layout Engine (1-4+ characters, zero overlap) ----------

function normalizeCharacterInput(entry, idx) {
  if (typeof entry === "string" || (entry && entry.nodeType === 1)) {
    return { svg: entry, name: "" };
  }
  return {
    svg: entry.svg,
    name: entry.name || "",
    palette: entry.palette ?? null,
    recolors: entry.recolors || entry.recolours || null,
    accessory: entry.accessory || null,
    accessories: entry.accessories || null,
    heightMm: entry.heightMm || null,
    offsetMm: entry.offsetMm ?? null,
    index: idx,
  };
}

/**
 * Lay out 1-4 (or more) characters cleanly inside the A4 usable frame without overlap.
 * Guarantees hero character (first) prints at ~9-11 cm tall when 1-3 characters are on the sheet.
 */
function layoutCharacters(characters, { paper = "A4", offsetMm = 3, palette = null } = {}) {
  const sheet = PAPER_SIZES[paper] || PAPER_SIZES.A4;
  const pageW = sheet.widthMm;
  const pageH = sheet.heightMm;

  // Frame layout in mm
  const marginX = 13;
  const headerBottomY = 30;
  const footerTopY = pageH - 25;
  const areaX = marginX;
  const areaY = headerBottomY + 3;
  const areaW = pageW - 2 * marginX;
  const areaH = footerTopY - areaY - 3;
  const gap = 5;

  const items = characters.map((c, i) => {
    const norm = normalizeCharacterInput(c, i);
    const built = buildCharacterArt(norm.svg, { ...norm, palette: norm.palette ?? palette });
    const aspect = built.bbox.width / Math.max(1e-3, built.bbox.height);
    return { ...norm, ...built, aspect };
  });

  const n = items.length;
  const cells = [];

  if (n === 1) {
    cells.push({ x: areaX, y: areaY, w: areaW, h: areaH, prefH: 105 });
  } else if (n === 2) {
    // Row 1 gets 58% of height so hero fox prints cleanly at ~9.5-10.2 cm tall
    const h1 = (areaH - gap) * 0.58;
    const h2 = areaH - gap - h1;
    cells.push({ x: areaX, y: areaY, w: areaW, h: h1, prefH: 100 });
    cells.push({ x: areaX, y: areaY + h1 + gap, w: areaW, h: h2, prefH: 72 });
  } else if (n === 3) {
    // Hero on top full-width row (~9.5 cm), two supporting characters side-by-side below
    const h1 = (areaH - gap) * 0.56;
    const h2 = areaH - gap - h1;
    const wHalf = (areaW - gap) / 2;
    cells.push({ x: areaX, y: areaY, w: areaW, h: h1, prefH: 98 });
    cells.push({ x: areaX, y: areaY + h1 + gap, w: wHalf, h: h2, prefH: 68 });
    cells.push({ x: areaX + wHalf + gap, y: areaY + h1 + gap, w: wHalf, h: h2, prefH: 68 });
  } else {
    // 4+ characters: clean 2-column grid
    const cols = 2;
    const rows = Math.ceil(n / cols);
    const cellW = (areaW - gap * (cols - 1)) / cols;
    const cellH = (areaH - gap * (rows - 1)) / rows;
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / cols);
      const col = i % cols;
      cells.push({
        x: areaX + col * (cellW + gap),
        y: areaY + r * (cellH + gap),
        w: cellW,
        h: cellH,
        prefH: i === 0 ? 86 : 76,
      });
    }
  }

  const placed = [];
  for (let i = 0; i < n; i++) {
    const item = items[i];
    const cell = cells[i];
    const charOffset = item.offsetMm ?? offsetMm;
    const labelReserve = item.name ? 5.5 : 0;

    // Estimate stand tab height proportionally to character size
    const estH = item.heightMm || cell.prefH;
    const tabFootDepthMm = Math.max(9.0, Math.min(12.0, estH * 0.12));
    const tabLipDepthMm = Math.max(6.5, Math.min(8.5, estH * 0.085));
    const tabTotalMm = tabFootDepthMm + tabLipDepthMm;

    // Max artwork dimensions that fit inside the cell with offset + stand tab + optional label
    const maxArtW = Math.max(20, cell.w - 2 * charOffset - 2);
    const maxArtH = Math.max(20, cell.h - 2 * charOffset - tabTotalMm - labelReserve - 2);

    const desiredH = item.heightMm || cell.prefH;
    let artH = Math.min(desiredH, maxArtH);
    let artW = artH * item.aspect;
    if (artW > maxArtW) {
      artW = maxArtW;
      artH = artW / item.aspect;
    }

    const mmPerUnit = artH / item.bbox.height;
    const geom = buildCharacterCutGeometry(item.artGroup, item.bbox, {
      mmPerUnit,
      offsetMm: charOffset,
      tabFootDepthMm,
      tabLipDepthMm,
    });
    if (!geom) continue;

    // Center the full cut-out figure (silhouette + tab) cleanly within its cell
    const totalW = geom.boundsMm.width;
    const totalH = geom.boundsMm.height + labelReserve;
    const originX = cell.x + (cell.w - totalW) / 2 - geom.boundsMm.x;
    const originY = cell.y + (cell.h - totalH) / 2 - geom.boundsMm.y;

    placed.push({
      item,
      cell,
      geom,
      artW,
      artH,
      mmPerUnit,
      originX,
      originY,
    });
  }

  return { sheet, placed, pageW, pageH, marginX, headerBottomY, footerTopY };
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function serializeInnerArt(artGroup) {
  const ser = new XMLSerializer();
  return [...artGroup.children].map(ch => ser.serializeToString(ch)).join("");
}

// ---------- Public Export 2: castSheet ----------

/**
 * Generate a complete print-ready A4 (210x297 mm) Paper Tales cut-out cast sheet SVG.
 *
 * @param {Array} characters
 * @param {object} [opts]
 * @param {string} [opts.paper="A4"]
 * @param {number} [opts.offsetMm=3]
 * @param {string} [opts.title="Paper Tales · cut-out cast"]
 * @param {string} [opts.subtitle="Print at 100% (A4) · Cut · Fold · Play"]
 * @returns {string} Standalone SVG string sized in mm
 */
export function castSheet(characters, opts = {}) {
  if (opts && opts.mode === "puppet") {
    const first = Array.isArray(characters) ? characters[0] : characters;
    return puppetSheet(first, opts);
  }
  const {
    paper = "A4",
    offsetMm = 3,
    palette = null,
    title = "Paper Tales · cut-out cast",
    subtitle = "A4 · 1:1 SCALE",
  } = opts;

  const list = Array.isArray(characters) ? characters : [characters];
  const { placed, pageW, pageH, marginX, headerBottomY, footerTopY } = layoutCharacters(list, { paper, offsetMm, palette });
  const fmt = v => v.toFixed(2);

  const serif = `'Fraunces', 'Iowan Old Style', 'Palatino Linotype', Georgia, serif`;

  // Subtle decorative corner marks for the storybook plate frame
  const fx0 = marginX - 3, fy0 = 10, fx1 = pageW - marginX + 3, fy1 = pageH - 10;

  const charMarkup = placed.map((p, idx) => {
    const { item, geom, mmPerUnit, originX, originY } = p;
    const artTx = -item.bbox.x * mmPerUnit;
    const artTy = -item.bbox.y * mmPerUnit;
    const innerSvg = serializeInnerArt(item.artGroup);

    const { fold1, fold2, tabBox } = geom;
    const tabMidX = tabBox.x + tabBox.width / 2;
    const showTabHint = tabBox.width >= 26;
    const footLabelY = fold1.y1 + tabBox.footDepth * 0.58;
    const lipLabelY = fold2.y1 + tabBox.lipDepth * 0.62;

    const captionY = geom.boundsMm.y + geom.boundsMm.height + 5.0;
    const captionX = geom.boundsMm.x + geom.boundsMm.width / 2;

    return `
    <g class="cast-figure" data-index="${idx}" transform="translate(${fmt(originX)}, ${fmt(originY)})">
      <!-- Crisp ivory paper backing inside the cut silhouette -->
      <path d="${geom.cutWithTabD}" fill="#fffdf6" stroke="none"/>
      <!-- Softly tinted stand tab below first fold -->
      <path d="${geom.tabFillD}" fill="#f3e6cb" stroke="none"/>
      <!-- Character artwork (colours as given, with recolours & accessories) -->
      <g class="figure-artwork" transform="translate(${fmt(artTx)}, ${fmt(artTy)}) scale(${mmPerUnit.toFixed(6)})">
        ${innerSvg}
      </g>
      <!-- Fold line 1: where stand tab meets the base of the feet -->
      <line x1="${fmt(fold1.x1)}" y1="${fmt(fold1.y1)}" x2="${fmt(fold1.x2)}" y2="${fmt(fold1.y2)}"
            stroke="#8a5a36" stroke-width="0.45" stroke-dasharray="2.4 1.6" stroke-linecap="round"/>
      <!-- Fold line 2: folds tab back into an L-stand -->
      <line x1="${fmt(fold2.x1)}" y1="${fmt(fold2.y1)}" x2="${fmt(fold2.x2)}" y2="${fmt(fold2.y2)}"
            stroke="#8a5a36" stroke-width="0.45" stroke-dasharray="2.4 1.6" stroke-linecap="round"/>
      ${showTabHint ? `
      <text x="${fmt(tabMidX)}" y="${fmt(footLabelY)}" text-anchor="middle"
            font-family="${serif}" font-style="italic" font-size="2.6" fill="#947454" letter-spacing="0.15">fold back 90°</text>
      <text x="${fmt(tabMidX)}" y="${fmt(lipLabelY)}" text-anchor="middle"
            font-family="${serif}" font-style="italic" font-size="2.3" fill="#a28363" letter-spacing="0.12">fold back to brace</text>
      ` : ""}
      <!-- Solid outer cut line (character + stand tab, single continuous contour) -->
      <path class="cut-line" d="${geom.cutWithTabD}" fill="none" stroke="#2a211d"
            stroke-width="0.48" stroke-linejoin="round" stroke-linecap="round"/>
      ${item.name ? `
      <text x="${fmt(captionX)}" y="${fmt(captionY)}" text-anchor="middle"
            font-family="${serif}" font-size="3.4" fill="#7a5c42" letter-spacing="0.5">${escapeXml(item.name)}</text>
      ` : ""}
    </g>`;
  }).join("\n");

  // Legend positioned cleanly in the footer band
  const legY = footerTopY + 7.2;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="${SVGNS}" width="${pageW}mm" height="${pageH}mm" viewBox="0 0 ${pageW} ${pageH}">
  <defs>
    <!-- Subtle warm paper stipple pattern for authentic storybook sheet feel -->
    <pattern id="paper-dots" width="12" height="12" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="3" r="0.22" fill="#d9c6a2" opacity="0.45"/>
      <circle cx="8" cy="1.5" r="0.18" fill="#cbb58e" opacity="0.35"/>
      <circle cx="5.5" cy="8.5" r="0.2" fill="#d9c6a2" opacity="0.4"/>
      <circle cx="10.5" cy="10" r="0.16" fill="#cbb58e" opacity="0.35"/>
    </pattern>
  </defs>

  <!-- Cream paper sheet background -->
  <rect x="0" y="0" width="${pageW}" height="${pageH}" fill="#faf2e0"/>
  <rect x="0" y="0" width="${pageW}" height="${pageH}" fill="url(#paper-dots)"/>

  <!-- Storybook double border frame -->
  <rect x="${fx0}" y="${fy0}" width="${fx1 - fx0}" height="${fy1 - fy0}" rx="1.8"
        fill="none" stroke="#d5c19c" stroke-width="0.45"/>
  <rect x="${fx0 + 1.5}" y="${fy0 + 1.5}" width="${fx1 - fx0 - 3}" height="${fy1 - fy0 - 3}" rx="1.1"
        fill="none" stroke="#e4d4b5" stroke-width="0.25"/>

  <!-- Header: Title & plate subtitle -->
  <g class="sheet-header">
    <text x="${marginX + 3}" y="22.5" font-family="${serif}" font-size="7.4" font-weight="600"
          fill="#3b2a22" letter-spacing="0.15">${escapeXml(title)}</text>
    <text x="${pageW - marginX - 3}" y="22.2" text-anchor="end" font-family="${serif}"
          font-size="3.1" fill="#8d6e50" letter-spacing="0.9">${escapeXml(subtitle)}</text>
    <line x1="${marginX + 2}" y1="${headerBottomY - 2.5}" x2="${pageW - marginX - 2}" y2="${headerBottomY - 2.5}"
          stroke="#d5c19c" stroke-width="0.35"/>
  </g>

  <!-- Cut-out cast characters -->
  <g class="sheet-cast">
    ${charMarkup}
  </g>

  <!-- Footer: Cut & Fold Legend with Scissors and Fold Icons -->
  <g class="sheet-legend">
    <line x1="${marginX + 2}" y1="${footerTopY}" x2="${pageW - marginX - 2}" y2="${footerTopY}"
          stroke="#d5c19c" stroke-width="0.35"/>

    <!-- Item 1: Scissors icon + solid cut line sample -->
    <g transform="translate(${marginX + 4}, ${legY})">
      <!-- Vector scissors icon -->
      <g transform="translate(0, -4.4) scale(0.42)" fill="none" stroke="#3b2a22" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="4.5" cy="5.5" r="3.2"/>
        <circle cx="4.5" cy="14.5" r="3.2"/>
        <line x1="7.2" y1="7.3" x2="21" y2="15"/>
        <line x1="7.2" y1="12.7" x2="21" y2="5"/>
        <circle cx="11.8" cy="10" r="0.8" fill="#3b2a22"/>
      </g>
      <line x1="11.5" y1="-0.2" x2="22.5" y2="-0.2" stroke="#2a211d" stroke-width="0.55" stroke-linecap="round"/>
      <text x="25" y="0.9" font-family="${serif}" font-size="3.3" fill="#3b2a22">Cut along solid line</text>
    </g>

    <!-- Item 2: Fold icon + dashed fold line sample -->
    <g transform="translate(${marginX + 74}, ${legY})">
      <!-- Vector L-fold stand icon -->
      <g transform="translate(0, -4.8)">
        <!-- Upright paper card -->
        <path d="M1 0.8 L5.2 0 L5.2 6.8 L1 7.6 Z" fill="#fffdf6" stroke="#3b2a22" stroke-width="0.4"/>
        <!-- Folded base foot forming L + back brace -->
        <path d="M5.2 6.8 L10.2 6.8 L11.4 4.8 L7.4 4.8" fill="#f3e6cb" stroke="#3b2a22" stroke-width="0.4" stroke-linejoin="round"/>
        <!-- Dashed fold crease -->
        <line x1="5.2" y1="6.8" x2="7.4" y2="4.8" stroke="#8a5a36" stroke-width="0.45" stroke-dasharray="0.9 0.7"/>
        <!-- Curved fold arrow -->
        <path d="M7.6 1.6 Q9.8 2.2 9.4 4.1" fill="none" stroke="#a3412c" stroke-width="0.42" stroke-linecap="round"/>
        <path d="M8.6 3.5 L9.4 4.3 L10.1 3.4" fill="none" stroke="#a3412c" stroke-width="0.42" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <line x1="14" y1="-0.2" x2="25" y2="-0.2" stroke="#8a5a36" stroke-width="0.55" stroke-dasharray="2.4 1.6" stroke-linecap="round"/>
      <text x="27.5" y="0.9" font-family="${serif}" font-size="3.3" fill="#3b2a22">Fold back along dashed lines to stand</text>
    </g>

    <!-- Right subtle tip -->
    <text x="${pageW - marginX - 3}" y="${legY + 4.8}" text-anchor="end" font-family="${serif}"
          font-style="italic" font-size="2.55" fill="#9a7e60">Tip: print on 180–250 gsm card for sturdy paper theatre figures</text>
  </g>
</svg>`;
}

// ---------- Public Export 3: cutFile ----------

/**
 * Generate a cutting-machine SVG (exact mm units, matching castSheet layout 1:1)
 * containing only the cut paths.
 *
 * @param {Array} characters
 * @param {object} [opts]
 * @param {string} [opts.paper="A4"]
 * @param {number} [opts.offsetMm=3]
 * @param {boolean} [opts.includeFoldLines=false] Optional score/fold layer
 * @returns {string} Standalone SVG string in mm
 */
export function cutFile(characters, opts = {}) {
  if (opts && opts.mode === "puppet") {
    const first = Array.isArray(characters) ? characters[0] : characters;
    return puppetCutFile(first, opts);
  }
  const { paper = "A4", offsetMm = 3, palette = null, includeFoldLines = false } = opts;
  const list = Array.isArray(characters) ? characters : [characters];
  const { placed, pageW, pageH } = layoutCharacters(list, { paper, offsetMm, palette });
  const fmt = v => v.toFixed(2);

  const cutPaths = placed.map((p, idx) => {
    const label = p.item.name ? ` data-name="${escapeXml(p.item.name)}"` : "";
    return `    <path id="cut-${idx + 1}"${label} transform="translate(${fmt(p.originX)}, ${fmt(p.originY)})" d="${p.geom.cutWithTabD}"/>`;
  }).join("\n");

  const foldLines = includeFoldLines
    ? `\n  <g id="fold-lines" fill="none" stroke="#0066cc" stroke-width="0.2" stroke-dasharray="2 1.5">\n` +
      placed.map((p, idx) => {
        const { fold1, fold2 } = p.geom;
        const tx = p.originX, ty = p.originY;
        return [
          `    <line id="fold-${idx + 1}-a" x1="${fmt(tx + fold1.x1)}" y1="${fmt(ty + fold1.y1)}" x2="${fmt(tx + fold1.x2)}" y2="${fmt(ty + fold1.y2)}"/>`,
          `    <line id="fold-${idx + 1}-b" x1="${fmt(tx + fold2.x1)}" y1="${fmt(ty + fold2.y1)}" x2="${fmt(tx + fold2.x2)}" y2="${fmt(ty + fold2.y2)}"/>`,
        ].join("\n");
      }).join("\n") +
      `\n  </g>`
    : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="${SVGNS}" width="${pageW}mm" height="${pageH}mm" viewBox="0 0 ${pageW} ${pageH}">
  <g id="cut-lines" fill="none" stroke="#000000" stroke-width="0.25" stroke-linejoin="round" stroke-linecap="round">
${cutPaths}
  </g>${foldLines}
</svg>`;
}

// ---------- Public Exports 4-6: Articulated Split-Pin Paper Puppet Mode ----------

let _scopedPuppetPalette = null;

const _puppetEngine = createPuppetEngine({
  PAPER_SIZES,
  buildCharacterArt: (svgElementOrText, artOpts = {}) =>
    buildCharacterArt(svgElementOrText, {
      ...artOpts,
      palette: artOpts.palette ?? _scopedPuppetPalette,
    }),
  buildCharacterCutGeometry,
  drawSvgTreeToCanvas,
  normalizeCharacterInput,
  unionBoxes,
  escapeXml,
  serializeInnerArt,
});

function withScopedPuppetPalette(character, opts, fn) {
  const prev = _scopedPuppetPalette;
  const first = Array.isArray(character) ? character[0] : character;
  _scopedPuppetPalette = opts?.palette ?? first?.palette ?? prev;
  try {
    return fn();
  } finally {
    _scopedPuppetPalette = prev;
  }
}

export function decomposePuppet(svgElementOrText, opts = {}) {
  return withScopedPuppetPalette(svgElementOrText, opts, () =>
    _puppetEngine.decomposePuppet(svgElementOrText, opts));
}

export function puppetSheet(character, opts = {}) {
  return withScopedPuppetPalette(character, opts, () =>
    _puppetEngine.puppetSheet(character, opts));
}

export function puppetCutFile(character, opts = {}) {
  return withScopedPuppetPalette(character, opts, () =>
    _puppetEngine.puppetCutFile(character, opts));
}
