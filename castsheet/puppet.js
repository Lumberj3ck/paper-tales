// puppet.js — Articulated Split-Pin Paper Puppet ("Movable Puppet") engine.
// Decomposes an F13 character SVG into die-cut articulated pieces (body, head, tail, wing(s))
// using poses.js geometric pivots, adds anti-gap color-matched under-layer cardstock joint tabs,
// 2 mm punch-hole crosshairs, A4 print layout with Assembly Guide, and 1:1 cutting-machine SVG.

import { pivots } from "../poses/poses.js";

const SVGNS = "http://www.w3.org/2000/svg";
const JOINT_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function fmt(v) {
  return Number(v).toFixed(2);
}

function parseRgbOrHex(color) {
  if (!color || typeof color !== "string") return null;
  const s = color.trim().toLowerCase();
  if (s === "none" || s === "transparent" || s.startsWith("url(")) return null;
  if (s.startsWith("#")) {
    let hex = s.slice(1);
    if (hex.length === 3) hex = [...hex].map(c => c + c).join("");
    if (hex.length !== 6) return null;
    const n = parseInt(hex, 16);
    if (Number.isNaN(n)) return null;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/);
  if (m) return [+m[1], +m[2], +m[3]];
  return null;
}

function rgbLuminance([r, g, b]) {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function sampleShapePoints(shape, maxSamples = 20) {
  const pts = [];
  try {
    if (typeof shape.getTotalLength === "function") {
      const len = shape.getTotalLength();
      if (len > 0) {
        const n = Math.min(maxSamples, Math.max(8, Math.round(len / 24)));
        for (let i = 0; i < n; i++) {
          const p = shape.getPointAtLength((i / n) * len);
          pts.push([p.x, p.y]);
        }
        return pts;
      }
    }
  } catch {
    // Fallback to bbox below
  }
  try {
    const b = shape.getBBox();
    if (b.width > 0 || b.height > 0) {
      pts.push(
        [b.x, b.y],
        [b.x + b.width, b.y],
        [b.x + b.width, b.y + b.height],
        [b.x, b.y + b.height],
        [b.x + b.width / 2, b.y + b.height / 2],
      );
    }
  } catch {
    // ignore
  }
  return pts;
}

function collectGroupSamples(els) {
  const allPts = [];
  const shapeRecs = [];
  for (const el of els) {
    const partName = (el.getAttribute("data-part") || "").toLowerCase();
    const shapes = el.matches("path,rect,circle,ellipse,polygon,polyline")
      ? [el]
      : [...el.querySelectorAll("path,rect,circle,ellipse,polygon,polyline")];
    for (const sh of shapes) {
      const pts = sampleShapePoints(sh, 20);
      if (!pts.length) continue;
      for (const p of pts) allPts.push(p);
      let box = { x: 0, y: 0, width: 0, height: 0 };
      try { box = sh.getBBox(); } catch {}
      const fill = sh.getAttribute("fill") || "";
      const rgb = parseRgbOrHex(fill);
      shapeRecs.push({
        partName,
        fill,
        rgb,
        area: box.width * box.height,
        box,
        pts,
      });
    }
  }
  return { allPts, shapeRecs };
}

/**
 * Sample the best matching fill color on `shapeRecs` nearest to `pt`
 * for seamless under-layer joint tabs (preferring real fur/feather/garment fills
 * over tiny rivets, outlines, or pure white highlights).
 */
function sampleSeamColor(shapeRecs, pt, fallback = "#d9c29e") {
  const candidates = shapeRecs.filter(r => r.rgb && r.area > 4);
  if (!candidates.length) return fallback;

  const maxArea = Math.max(...candidates.map(c => c.area), 1);
  const accentRe = /\b(eye|pupil|highlight|reflection|rivet|clasp|nostril|whisker|tooth|teeth|claw|talon|toe|outline)\b/i;

  let bestColor = fallback;
  let bestScore = Infinity;

  for (const rec of candidates) {
    let minD2 = Infinity;
    for (const [x, y] of rec.pts) {
      const dx = x - pt.x;
      const dy = y - pt.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < minD2) minD2 = d2;
    }
    const dist = Math.sqrt(minD2);
    const insideBox =
      pt.x >= rec.box.x - 6 && pt.x <= rec.box.x + rec.box.width + 6 &&
      pt.y >= rec.box.y - 6 && pt.y <= rec.box.y + rec.box.height + 6;

    const lum = rgbLuminance(rec.rgb);
    const isNearWhite = lum > 0.94;
    const isNearBlack = lum < 0.14;
    const isTiny = rec.area < maxArea * 0.015;
    const isAccent = accentRe.test(rec.partName);

    let score = dist - (insideBox ? 18 : 0);
    if (isAccent) score += 160;
    if (isTiny) score += 65;
    if (isNearWhite) score += 55;
    if (isNearBlack) score += 45;

    if (score < bestScore) {
      bestScore = score;
      bestColor = rec.fill;
    }
  }
  return bestColor;
}

/**
 * Rasterize a piece's artwork onto a tiny fast Canvas mask (<= 140 px) to test
 * whether a candidate under-layer tab disc stays strictly hidden inside `overPiece` at 0°.
 */
function makePieceMaskTester(artGroup, bbox, drawSvgTreeToCanvas) {
  if (!bbox || bbox.width <= 1e-3 || bbox.height <= 1e-3) {
    return () => false;
  }
  const maxDim = 136;
  const pad = 6;
  const scale = (maxDim - 2 * pad) / Math.max(bbox.width, bbox.height);
  const W = Math.max(16, Math.ceil(bbox.width * scale) + 2 * pad);
  const H = Math.max(16, Math.ceil(bbox.height * scale) + 2 * pad);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#000000";
  ctx.strokeStyle = "#000000";
  ctx.save();
  ctx.translate(pad, pad);
  ctx.scale(scale, scale);
  ctx.translate(-bbox.x, -bbox.y);
  drawSvgTreeToCanvas(ctx, artGroup);
  ctx.restore();

  const rgba = ctx.getImageData(0, 0, W, H).data;
  const isSolidPx = (px, py) => {
    const ix = Math.round(px);
    const iy = Math.round(py);
    if (ix < 0 || ix >= W || iy < 0 || iy >= H) return false;
    return rgba[(iy * W + ix) * 4 + 3] > 32;
  };

  // Returns true iff the entire disc centered at (x, y) with radius `insetSvg` lies inside `overPiece`.
  return (x, y, insetSvg = 0) => {
    const cx = (x - bbox.x) * scale + pad;
    const cy = (y - bbox.y) * scale + pad;
    if (!isSolidPx(cx, cy)) return false;
    const rPx = insetSvg * scale;
    if (rPx < 0.75) return true;
    const rings = rPx > 3.5 ? [0.55, 1.0] : [1.0];
    for (const frac of rings) {
      const rr = rPx * frac;
      for (let k = 0; k < 8; k++) {
        const ang = (k * Math.PI) / 4;
        if (!isSolidPx(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr)) return false;
      }
    }
    return true;
  };
}

/**
 * Collect ordered contact seam points on `underPts` that sit within `maxBandDist` of `overPts`.
 */
function collectSeamPoints(underPts, overPts, pivot, dir, maxBandDist) {
  if (!underPts.length || !overPts.length) return [];
  const perp = { x: -dir.y, y: dir.x };
  const band2 = maxBandDist * maxBandDist;
  const hits = [];

  for (let i = 0; i < underPts.length; i++) {
    const ax = underPts[i][0], ay = underPts[i][1];
    let bestD2 = Infinity;
    for (let j = 0; j < overPts.length; j++) {
      const dx = ax - overPts[j][0], dy = ay - overPts[j][1];
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) bestD2 = d2;
    }
    if (bestD2 <= band2) {
      const t = (ax - pivot.x) * perp.x + (ay - pivot.y) * perp.y;
      hits.push({ x: ax, y: ay, t });
    }
  }
  hits.sort((a, b) => a.t - b.t);
  return hits;
}

/**
 * Build a plump, convex rounded stadium/capsule SVG path from A to B with radius `r`.
 * Uses sweep-flag = 0 in SVG (+x right, +y down) so semicircle endcaps bulge strictly OUTWARD!
 */
function capsulePathD(ax, ay, bx, by, r) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) {
    return `M${fmt(ax - r)} ${fmt(ay)} A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(ax + r)} ${fmt(ay)} A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(ax - r)} ${fmt(ay)} Z`;
  }
  const nx = (-dy / len) * r;
  const ny = (dx / len) * r;
  const p1x = ax + nx, p1y = ay + ny;
  const p2x = bx + nx, p2y = by + ny;
  const p3x = bx - nx, p3y = by - ny;
  const p4x = ax - nx, p4y = ay - ny;
  return [
    `M${fmt(p1x)} ${fmt(p1y)}`,
    `L${fmt(p2x)} ${fmt(p2y)}`,
    `A${fmt(r)} ${fmt(r)} 0 0 0 ${fmt(p3x)} ${fmt(p3y)}`,
    `L${fmt(p4x)} ${fmt(p4y)}`,
    `A${fmt(r)} ${fmt(r)} 0 0 0 ${fmt(p1x)} ${fmt(p1y)}`,
    "Z",
  ].join(" ");
}

/**
 * Draw a filled rounded capsule onto a 2D Canvas context (in SVG user coordinates).
 */
function drawCapsuleCanvas(ctx, ax, ay, bx, by, r) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  ctx.beginPath();
  if (len < 1e-3) {
    ctx.arc(ax, ay, r, 0, Math.PI * 2);
  } else {
    const ang = Math.atan2(dy, dx);
    ctx.arc(ax, ay, r, ang + Math.PI / 2, ang - Math.PI / 2, false);
    ctx.arc(bx, by, r, ang - Math.PI / 2, ang + Math.PI / 2, false);
    ctx.closePath();
  }
  ctx.fill();
}

/**
 * Compute exact joint tab primitives (in SVG user coordinates) for a joint attached to a piece,
 * given the final scale `mmPerUnit` and cut border `offsetMm`.
 *
 * - Under-layer pieces get:
 *   1. A generous rounded cardstock brad tab (radius >= 4.8 mm) extending from the pivot
 *      into the over-layer piece.
 *   2. A silhouette-verified wide-seam backing collar along the contact seam (tested against
 *      `overPiece`'s actual rasterized interior so it stays 100% hidden at 0° while eliminating
 *      gaps even on wide-seam neckless birds like Barnaby Owl at ±20°!).
 * - Over-layer pieces get a minimum >= 4.3 mm structural brad margin around the 2 mm punch hole
 *   so brass brads never tear the paper edge!
 */
function computeJointTabPrimitives(jointEntry, mmPerUnit, offsetMm) {
  const u = 1 / Math.max(1e-6, mmPerUnit); // SVG units per mm
  const P = jointEntry.pivot;
  const dir = jointEntry.dir;

  const maskCapsules = []; // { ax, ay, bx, by, r } in SVG units (drawn into Canvas BEFORE EDT)
  const fillCapsules = []; // { ax, ay, bx, by, r, color } in SVG units (drawn behind piece artwork)

  if (jointEntry.role === "under") {
    const overBox = jointEntry.partnerBBox;
    const overWmm = overBox.width * mmPerUnit;
    const overHmm = overBox.height * mmPerUnit;
    const overMinMm = Math.min(overWmm, overHmm);
    const overCx = overBox.x + overBox.width / 2;
    const overCy = overBox.y + overBox.height / 2;

    // Compute safe forward limit along `dir` inside `overBox`
    const corners = [
      [overBox.x, overBox.y],
      [overBox.x + overBox.width, overBox.y],
      [overBox.x + overBox.width, overBox.y + overBox.height],
      [overBox.x, overBox.y + overBox.height],
    ];
    let maxFwdSvg = 0;
    for (const [cx, cy] of corners) {
      const f = (cx - P.x) * dir.x + (cy - P.y) * dir.y;
      if (f > maxFwdSvg) maxFwdSvg = f;
    }
    const maxFwdMm = maxFwdSvg * mmPerUnit;
    const distToOverCenterMm = jointEntry.distToPartnerCenter * mmPerUnit;

    // 1. Primary rounded brad tab capsule centered at/extending from P into over-layer (radius >= 4.8 mm)
    const tabRadiusMm = clamp(overMinMm * 0.16, 4.8, 6.8);
    const safeFwdCap = Math.max(2.5, maxFwdMm - tabRadiusMm - 2.2);
    const fwdReachMm = clamp(distToOverCenterMm * 0.36, 4.5, Math.min(8.2, safeFwdCap));
    const backReachMm = 3.5;

    // Mask radius + EDT dilation (offsetMm) yields final cut radius >= 6.0 mm around pivot!
    const rMaskMm = Math.max(3.6, tabRadiusMm - offsetMm * 0.35);
    // Colored fill covers full tab + rim (clipped to cutD) so zero white crescent peeks out!
    const rFillMm = tabRadiusMm + Math.min(1.8, offsetMm * 0.78);

    const ax = P.x - dir.x * backReachMm * u;
    const ay = P.y - dir.y * backReachMm * u;
    const bx = P.x + dir.x * fwdReachMm * u;
    const by = P.y + dir.y * fwdReachMm * u;

    maskCapsules.push({ ax, ay, bx, by, r: rMaskMm * u });
    fillCapsules.push({ ax, ay, bx, by, r: rFillMm * u, color: jointEntry.tabColor });

    // 2. Silhouette-verified wide-seam backing flaps (closes gaps on wide seams like Owl's head & wing!)
    const seamPts = jointEntry.seamPoints || [];
    const isInsideOver = jointEntry.partnerMaskTest;
    if (seamPts.length >= 2 && typeof isInsideOver === "function") {
      // Subsample seam points spaced ~4.5 mm apart
      const stepSvg = 4.5 * u;
      const sampled = [];
      for (const sp of seamPts) {
        if (!sampled.length) {
          sampled.push(sp);
        } else {
          const prev = sampled[sampled.length - 1];
          if (Math.hypot(sp.x - prev.x, sp.y - prev.y) >= stepSvg) {
            sampled.push(sp);
          }
        }
      }

      // For each seam point, push inward into overPiece while verifying the resulting tab disc
      // stays strictly inside overPiece's silhouette (by monotonicity of Minkowski dilation,
      // mask subset => cut contour stays 100% hidden behind overPiece at 0°!).
      const backingNodes = [];
      const lobeRadiusMm = 4.2;
      const lobeMaskR = Math.max(2.5, lobeRadiusMm - offsetMm * 0.45);
      const lobeFillR = lobeMaskR + Math.min(1.5, offsetMm * 0.6);
      const hideCheckSvg = Math.max(1.8, lobeMaskR * 0.72) * u;

      for (const sp of sampled) {
        // Compute inward push vector toward overPiece interior (blending joint dir & local direction to overCenter)
        let vx = overCx - sp.x;
        let vy = overCy - sp.y;
        const vl = Math.hypot(vx, vy) || 1;
        vx /= vl;
        vy /= vl;
        let px = dir.x * 0.52 + vx * 0.48;
        let py = dir.y * 0.52 + vy * 0.48;
        const pl = Math.hypot(px, py) || 1;
        px /= pl;
        py /= pl;

        // Also try pure direction to overCenter in case joint dir points sideways across a curved seam
        const dirsToTry = [
          [px, py],
          [vx, vy],
          [dir.x, dir.y],
        ];
        // Push deeper further away from pivot where ±20° swing arc (d * sin 20°) is wider!
        const distFromPivotMm = Math.hypot(sp.x - P.x, sp.y - P.y) * mmPerUnit;
        const desiredPushMm = clamp(3.8 + distFromPivotMm * 0.24, 4.5, 11.5);
        const pushCandidates = [desiredPushMm, desiredPushMm * 0.75, desiredPushMm * 0.5, 3.2];

        let placed = null;
        for (const pushMm of pushCandidates) {
          for (const [dx2, dy2] of dirsToTry) {
            const cx = sp.x + dx2 * pushMm * u;
            const cy = sp.y + dy2 * pushMm * u;
            if (isInsideOver(cx, cy, hideCheckSvg)) {
              placed = { sx: sp.x, sy: sp.y, cx, cy };
              break;
            }
          }
          if (placed) break;
        }
        if (placed) backingNodes.push(placed);
      }

      // Connect each seam point to its pushed-in backing node (anchoring cleanly to underPiece)
      // AND bridge adjacent backing nodes for one continuous, smooth organic collar!
      for (let i = 0; i < backingNodes.length; i++) {
        const n = backingNodes[i];
        maskCapsules.push({ ax: n.sx, ay: n.sy, bx: n.cx, by: n.cy, r: lobeMaskR * u });
        fillCapsules.push({ ax: n.sx, ay: n.sy, bx: n.cx, by: n.cy, r: lobeFillR * u, color: jointEntry.tabColor });
        if (i > 0) {
          const prev = backingNodes[i - 1];
          if (Math.hypot(n.cx - prev.cx, n.cy - prev.cy) <= 24 * u) {
            maskCapsules.push({ ax: prev.cx, ay: prev.cy, bx: n.cx, by: n.cy, r: lobeMaskR * u });
            fillCapsules.push({ ax: prev.cx, ay: prev.cy, bx: n.cx, by: n.cy, r: lobeFillR * u, color: jointEntry.tabColor });
            const msx = 0.5 * (prev.sx + n.sx), msy = 0.5 * (prev.sy + n.sy);
            const mcx = 0.5 * (prev.cx + n.cx), mcy = 0.5 * (prev.cy + n.cy);
            maskCapsules.push({ ax: msx, ay: msy, bx: mcx, by: mcy, r: lobeMaskR * u });
            fillCapsules.push({ ax: msx, ay: msy, bx: mcx, by: mcy, r: lobeFillR * u, color: jointEntry.tabColor });
          }
        }
      }
    }
  } else {
    // Over-layer structural brad margin:
    // Ensure final cut contour is >= 4.3 mm from pivot P (>= 3.3 mm solid cardstock ring around 2 mm hole)
    const targetOuterMm = 4.3;
    const rMaskMm = Math.max(1.8, targetOuterMm - offsetMm);
    maskCapsules.push({ ax: P.x, ay: P.y, bx: P.x, by: P.y, r: rMaskMm * u });

    // Subtle color-matched seam collar behind over-layer artwork around brad hole
    const rFillMm = 2.6;
    fillCapsules.push({ ax: P.x, ay: P.y, bx: P.x, by: P.y, r: rFillMm * u, color: jointEntry.tabColor });
  }

  return { maskCapsules, fillCapsules };
}

/**
 * Clean 2D MaxRects (Best-Short-Side-Fit) bin packer.
 * Packs items of size `{ id, w, h }` into a bin of size `(binW, binH)` with `gap` clearance
 * between every pair of items. Returns `Map(id -> { x, y })` or `null` if any item doesn't fit.
 */
function packRects2D(items, binW, binH, gap) {
  const sorted = [...items].sort((a, b) => (b.w * b.h) - (a.w * a.h) || b.h - a.h);
  let freeRects = [{ x: 0, y: 0, w: binW + gap, h: binH + gap }];
  const placements = new Map();

  for (const item of sorted) {
    const rw = item.w + gap;
    const rh = item.h + gap;
    let bestRect = null;
    let bestShort = Infinity;
    let bestLong = Infinity;

    for (const fr of freeRects) {
      if (rw <= fr.w + 1e-6 && rh <= fr.h + 1e-6) {
        const leftX = fr.w - rw;
        const leftY = fr.h - rh;
        const shortSide = Math.min(leftX, leftY);
        const longSide = Math.max(leftX, leftY);
        const score = shortSide + fr.y * 0.015;
        if (score < bestShort || (Math.abs(score - bestShort) < 1e-4 && longSide < bestLong)) {
          bestShort = score;
          bestLong = longSide;
          bestRect = { x: fr.x, y: fr.y, w: rw, h: rh };
        }
      }
    }
    if (!bestRect) return null;

    placements.set(item.id, { x: bestRect.x, y: bestRect.y });

    const nextFree = [];
    for (const fr of freeRects) {
      if (
        bestRect.x >= fr.x + fr.w - 1e-6 ||
        bestRect.x + bestRect.w <= fr.x + 1e-6 ||
        bestRect.y >= fr.y + fr.h - 1e-6 ||
        bestRect.y + bestRect.h <= fr.y + 1e-6
      ) {
        nextFree.push(fr);
        continue;
      }
      if (bestRect.x > fr.x + 1e-4) {
        nextFree.push({ x: fr.x, y: fr.y, w: bestRect.x - fr.x, h: fr.h });
      }
      if (bestRect.x + bestRect.w < fr.x + fr.w - 1e-4) {
        nextFree.push({
          x: bestRect.x + bestRect.w,
          y: fr.y,
          w: (fr.x + fr.w) - (bestRect.x + bestRect.w),
          h: fr.h,
        });
      }
      if (bestRect.y > fr.y + 1e-4) {
        nextFree.push({ x: fr.x, y: fr.y, w: fr.w, h: bestRect.y - fr.y });
      }
      if (bestRect.y + bestRect.h < fr.y + fr.h - 1e-4) {
        nextFree.push({
          x: fr.x,
          y: bestRect.y + bestRect.h,
          w: fr.w,
          h: (fr.y + fr.h) - (bestRect.y + bestRect.h),
        });
      }
    }

    freeRects = [];
    for (let i = 0; i < nextFree.length; i++) {
      const a = nextFree[i];
      if (a.w < 1 || a.h < 1) continue;
      let contained = false;
      for (let j = 0; j < nextFree.length; j++) {
        if (i === j) continue;
        const b = nextFree[j];
        if (
          a.x >= b.x - 1e-5 &&
          a.y >= b.y - 1e-5 &&
          a.x + a.w <= b.x + b.w + 1e-5 &&
          a.y + a.h <= b.y + b.h + 1e-5
        ) {
          contained = true;
          break;
        }
      }
      if (!contained) freeRects.push(a);
    }
  }

  return placements;
}

/**
 * Factory creating the articulated puppet engine wired to castsheet.js core geometry helpers.
 */
export function createPuppetEngine({
  PAPER_SIZES,
  buildCharacterArt,
  buildCharacterCutGeometry,
  drawSvgTreeToCanvas,
  normalizeCharacterInput,
  unionBoxes,
  escapeXml,
  serializeInnerArt,
}) {
  /**
   * Decompose a character SVG into articulated paper-puppet pieces (`body`, `head`, `tail`, `wing`(s))
   * using poses.js's exact geometric pivots, preserving recolours, palette harmonisation, and accessories.
   *
   * @param {string|SVGElement|object} svgElementOrText
   * @param {object} [opts]
   * @returns {object} Articulated puppet decomposition descriptor
   */
  function decomposePuppet(svgElementOrText, opts = {}) {
    const entry = normalizeCharacterInput(svgElementOrText, 0);

    const artOpts = {
      recolors: opts.recolors ?? opts.recolours ?? entry.recolors ?? null,
      accessories: opts.accessories ?? entry.accessories ?? null,
      accessory: opts.accessory ?? entry.accessory ?? null,
      blend: opts.blend ?? 0.5,
    };

    let rig = null;
    let pieceMeasureData = null;

    const built = buildCharacterArt(entry.svg, {
      ...artOpts,
      onMeasured: ({ measureSvg, builtParts, accessoryGroups, bbox }) => {
        rig = pivots({
          svg: measureSvg,
          parts: builtParts.map(p => ({ name: p.name, el: p.el })),
        });

        const headEls = new Set(rig?.groups?.head?.items || []);
        const tailEls = new Set(rig?.groups?.tail?.items || []);
        const wingSets = (rig?.groups?.wings || []).map(w => ({
          id: w.id,
          pivot: w.pivot,
          elSet: new Set(w.items || []),
        }));

        const headParts = [];
        const tailParts = [];
        const wingPartLists = wingSets.map(() => []);
        const bodyParts = [];

        // Partition builtParts while preserving exact original DOM paint order
        for (const bp of builtParts) {
          if (headEls.has(bp.el)) {
            headParts.push(bp);
          } else if (tailEls.has(bp.el)) {
            tailParts.push(bp);
          } else {
            let matchedWing = false;
            for (let wi = 0; wi < wingSets.length; wi++) {
              if (wingSets[wi].elSet.has(bp.el)) {
                wingPartLists[wi].push(bp);
                matchedWing = true;
                break;
              }
            }
            if (!matchedWing) {
              bodyParts.push(bp);
            }
          }
        }

        // Clean any inline transform styles written by poses.js pivots()
        for (const bp of builtParts) {
          bp.el.style.removeProperty("transform-box");
          bp.el.style.removeProperty("transform-origin");
          if (!bp.el.getAttribute("style")) bp.el.removeAttribute("style");
        }

        // Partition attached accessories ([data-accessory="head"], etc.)
        const accBuckets = { body: [], head: [], tail: [], wing0: [] };
        for (const accEl of accessoryGroups) {
          const anchor = (accEl.getAttribute("data-accessory") || "head").toLowerCase();
          if (headParts.length && (anchor === "head" || /head|ear|face|crown|hat/.test(anchor))) {
            accBuckets.head.push(accEl);
          } else if (tailParts.length && anchor === "tail") {
            accBuckets.tail.push(accEl);
          } else if (wingPartLists.length && wingPartLists[0].length && anchor.includes("wing")) {
            accBuckets.wing0.push(accEl);
          } else {
            accBuckets.body.push(accEl);
          }
        }

        const measureGroup = (partList, accList = []) => {
          const boxes = [];
          const els = [];
          for (const p of partList) {
            try { boxes.push(p.el.getBBox()); } catch {}
            els.push(p.el);
          }
          for (const a of accList) {
            try {
              const b = a.getBBox();
              const tf = a.getAttribute("transform") || "";
              const tm = /translate\(\s*([-\d.]+)[,\s]+([-\d.]+)\s*\)/.exec(tf);
              const sm = /scale\(\s*([-\d.]+)(?:[,\s]+([-\d.]+))?\s*\)/.exec(tf);
              const tx = tm ? parseFloat(tm[1]) : 0;
              const ty = tm ? parseFloat(tm[2]) : 0;
              const sx = sm ? parseFloat(sm[1]) : 1;
              const sy = sm && sm[2] !== undefined ? parseFloat(sm[2]) : sx;
              boxes.push({
                x: tx + b.x * sx,
                y: ty + b.y * sy,
                width: Math.abs(b.width * sx),
                height: Math.abs(b.height * sy),
              });
            } catch {}
            els.push(a);
          }
          const artBBox = unionBoxes(boxes);
          const samples = collectGroupSamples(partList.map(p => p.el));
          return { artBBox, els, samples };
        };

        const nonEmptyWings = wingPartLists
          .map((list, idx) => ({ list, meta: wingSets[idx], idx }))
          .filter(w => w.list.length > 0);
        const hasMovables = headParts.length > 0 || tailParts.length > 0 || nonEmptyWings.length > 0;
        const canArticulate = hasMovables && bodyParts.length > 0;

        if (!canArticulate) {
          // Graceful single-piece static fallback (e.g., mushrooms, bridge, props)
          const allEls = [...builtParts.map(p => p.el), ...accessoryGroups];
          const group = document.createElementNS(SVGNS, "g");
          group.setAttribute("class", "piece-art-root");
          for (const el of allEls) group.appendChild(el.cloneNode(true));
          pieceMeasureData = {
            isArticulated: false,
            pieces: [{
              id: "body",
              role: "body",
              label: entry.name ? `${entry.name} (Base)` : "Base Piece",
              shortLabel: entry.name || "Base",
              zIndex: 0,
              hasStandTab: true,
              partNames: builtParts.map(p => p.name),
              artGroup: group,
              artBBox: { x: bbox.x, y: bbox.y, width: bbox.width, height: bbox.height },
              joints: [],
            }],
            joints: [],
            stackOrder: [{ id: "body", label: `${entry.name || "Figure"} (static stand-up)`, zIndex: 0 }],
          };
          return;
        }

        // Physical stacking order (back -> front):
        //   z=0: tail (under body)
        //   z=1: body (base, with stand tab)
        //   z=2: wing(s) (front of body)
        //   z=3: head (front of body, with attached head accessories!)
        const pieceList = [];

        const makePiece = ({ id, role, label, shortLabel, zIndex, hasStandTab, parts, accs }) => {
          const m = measureGroup(parts, accs);
          if (m.artBBox.width <= 1e-3 || m.artBBox.height <= 1e-3) return null;
          const group = document.createElementNS(SVGNS, "g");
          group.setAttribute("class", "piece-art-root");
          for (const el of m.els) group.appendChild(el.cloneNode(true));
          const p = {
            id,
            role,
            label,
            shortLabel,
            zIndex,
            hasStandTab,
            partNames: parts.map(x => x.name),
            artGroup: group,
            artBBox: m.artBBox,
            _samples: m.samples,
            _maskTest: makePieceMaskTester(group, m.artBBox, drawSvgTreeToCanvas),
            joints: [],
          };
          pieceList.push(p);
          return p;
        };

        const bodyPiece = makePiece({
          id: "body",
          role: "body",
          label: "Body (Base)",
          shortLabel: "Body (base)",
          zIndex: 1,
          hasStandTab: true,
          parts: bodyParts,
          accs: accBuckets.body,
        });

        let headPiece = null;
        if (headParts.length) {
          headPiece = makePiece({
            id: "head",
            role: "head",
            label: "Head",
            shortLabel: "Head (front)",
            zIndex: 3,
            hasStandTab: false,
            parts: headParts,
            accs: accBuckets.head,
          });
        }

        let tailPiece = null;
        if (tailParts.length) {
          tailPiece = makePiece({
            id: "tail",
            role: "tail",
            label: "Tail",
            shortLabel: "Tail (back)",
            zIndex: 0,
            hasStandTab: false,
            parts: tailParts,
            accs: accBuckets.tail,
          });
        }

        const wingPieces = [];
        if (nonEmptyWings.length === 1) {
          const wp = makePiece({
            id: "wing",
            role: "wing",
            label: "Wing",
            shortLabel: "Wing (front)",
            zIndex: 2,
            hasStandTab: false,
            parts: nonEmptyWings[0].list,
            accs: accBuckets.wing0,
          });
          if (wp) wingPieces.push({ piece: wp, pivot: nonEmptyWings[0].meta.pivot });
        } else if (nonEmptyWings.length > 1) {
          const measuredWings = nonEmptyWings.map((w, i) => {
            const wp = makePiece({
              id: `wing-${i + 1}`,
              role: "wing",
              label: `Wing ${i + 1}`,
              shortLabel: `Wing ${i + 1} (front)`,
              zIndex: 2,
              hasStandTab: false,
              parts: w.list,
              accs: i === 0 ? accBuckets.wing0 : [],
            });
            return wp ? { piece: wp, pivot: w.meta.pivot } : null;
          }).filter(Boolean);
          if (measuredWings.length === 2) {
            measuredWings.sort((a, b) => a.piece.artBBox.x - b.piece.artBBox.x);
            measuredWings[0].piece.label = "Left Wing";
            measuredWings[0].piece.shortLabel = "Left Wing (front)";
            measuredWings[1].piece.label = "Right Wing";
            measuredWings[1].piece.shortLabel = "Right Wing (front)";
          }
          wingPieces.push(...measuredWings);
        }

        // Build mechanical joints connecting mating pieces at exact geometric pivots!
        const joints = [];
        let jointIdx = 0;

        const addJoint = (underPiece, overPiece, rawPivot, fallbackDir) => {
          if (!underPiece || !overPiece || !rawPivot) return;
          const id = JOINT_LETTERS[jointIdx % JOINT_LETTERS.length];
          jointIdx++;

          const pivot = { x: rawPivot.x, y: rawPivot.y };
          const overCx = overPiece.artBBox.x + overPiece.artBBox.width / 2;
          const overCy = overPiece.artBBox.y + overPiece.artBBox.height / 2;
          let dx = overCx - pivot.x;
          let dy = overCy - pivot.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 1e-3) {
            dx /= dist;
            dy /= dist;
          } else {
            dx = fallbackDir.x;
            dy = fallbackDir.y;
          }
          const dir = { x: dx, y: dy };

          const cardDiag = Math.hypot(bbox.width, bbox.height) || 100;
          const seamPoints = collectSeamPoints(
            underPiece._samples.allPts,
            overPiece._samples.allPts,
            pivot,
            dir,
            Math.max(18, cardDiag * 0.055),
          );

          const underColor = sampleSeamColor(underPiece._samples.shapeRecs, pivot);
          const overColor = sampleSeamColor(overPiece._samples.shapeRecs, pivot);

          underPiece.joints.push({
            id,
            partnerId: overPiece.id,
            partnerBBox: overPiece.artBBox,
            partnerMaskTest: overPiece._maskTest,
            distToPartnerCenter: dist,
            role: "under",
            pivot,
            dir,
            seamPoints,
            tabColor: underColor,
          });
          overPiece.joints.push({
            id,
            partnerId: underPiece.id,
            partnerBBox: underPiece.artBBox,
            partnerMaskTest: null,
            distToPartnerCenter: Math.hypot(
              underPiece.artBBox.x + underPiece.artBBox.width / 2 - pivot.x,
              underPiece.artBBox.y + underPiece.artBBox.height / 2 - pivot.y,
            ),
            role: "over",
            pivot,
            dir: { x: -dir.x, y: -dir.y },
            seamPoints: [],
            tabColor: overColor,
          });

          joints.push({
            id,
            underId: underPiece.id,
            overId: overPiece.id,
            pivot,
            label: `${underPiece.label.replace(/\s*\(.*?\)/g, "")} + ${overPiece.label.replace(/\s*\(.*?\)/g, "")}`,
          });
        };

        // Joint A: Body (under) <-> Head (over)
        if (headPiece && rig?.groups?.head?.pivot) {
          addJoint(bodyPiece, headPiece, rig.groups.head.pivot, { x: 0, y: -1 });
        }
        // Joint B: Tail (under) <-> Body (over)
        if (tailPiece && rig?.groups?.tail?.pivot) {
          addJoint(tailPiece, bodyPiece, rig.groups.tail.pivot, { x: rig.facing || 1, y: 0 });
        }
        // Joint C+: Body (under) <-> Wing(s) (over)
        for (const wp of wingPieces) {
          addJoint(bodyPiece, wp.piece, wp.pivot, { x: -(rig.facing || 1), y: 0.3 });
        }

        // Strip temporary sample arrays
        for (const p of pieceList) {
          delete p._samples;
          delete p._maskTest;
        }

        const stackOrder = [...pieceList]
          .sort((a, b) => a.zIndex - b.zIndex)
          .map(p => ({ id: p.id, label: p.shortLabel, zIndex: p.zIndex }));

        pieceMeasureData = {
          isArticulated: pieceList.length > 1,
          pieces: pieceList,
          joints,
          stackOrder,
        };
      },
    });

    return {
      name: entry.name || "",
      isArticulated: pieceMeasureData.isArticulated,
      facing: rig?.facing ?? 1,
      fullBBox: built.bbox,
      fullArtGroup: built.artGroup,
      mmPerUnitHint: built.mmPerUnitHint,
      pieces: pieceMeasureData.pieces,
      joints: pieceMeasureData.joints,
      stackOrder: pieceMeasureData.stackOrder,
    };
  }

  /**
   * Build exact cut geometries & 2D A4 layout for all pieces + Assembly Guide card.
   * Shared 1:1 by both `puppetSheet()` and `puppetCutFile()`.
   */
  function layoutPuppet(character, opts = {}) {
    const entry = Array.isArray(character) ? character[0] : character;
    const norm = normalizeCharacterInput(entry, 0);
    const paper = opts.paper || "A4";
    const sheet = PAPER_SIZES[paper] || PAPER_SIZES.A4;
    const pageW = sheet.widthMm;
    const pageH = sheet.heightMm;

    const offsetMm = opts.offsetMm ?? norm.offsetMm ?? 2.6;
    const desiredHeightMm = opts.heightMm ?? norm.heightMm ?? 132;

    const marginX = 13;
    const headerBottomY = 30;
    const footerTopY = pageH - 29;
    const areaX = marginX;
    const areaY = headerBottomY + 3.5;
    const areaW = pageW - 2 * marginX;
    const areaH = footerTopY - areaY - 3.5;
    const gapMm = Math.max(7.5, opts.gapMm ?? 8.2); // Guaranteed >= 7 mm clearance!
    const labelReserveMm = 6.2;

    const decomp = decomposePuppet(norm, opts);
    const fullH = Math.max(1e-3, decomp.fullBBox.height);

    const nPieces = decomp.pieces.length;
    const guideW = nPieces >= 4 ? 72 : 76;
    const guideH = decomp.isArticulated
      ? (nPieces >= 4 ? 52 : 55)
      : 40;

    // Helper: estimate piece boxes & attempt 2D bin packing at candidate scale
    const estimatePack = candidateHeightMm => {
      const mmPerUnit = candidateHeightMm / fullH;
      const tabFoot = clamp(candidateHeightMm * 0.105, 9.5, 13.0);
      const tabLip = clamp(candidateHeightMm * 0.078, 7.0, 9.2);
      const standExtra = tabFoot + tabLip;

      const items = decomp.pieces.map(p => {
        const boxes = [p.artBBox];
        for (const j of p.joints) {
          const { maskCapsules } = computeJointTabPrimitives(j, mmPerUnit, offsetMm);
          for (const c of maskCapsules) {
            boxes.push({
              x: Math.min(c.ax, c.bx) - c.r,
              y: Math.min(c.ay, c.by) - c.r,
              width: Math.abs(c.bx - c.ax) + 2 * c.r,
              height: Math.abs(c.by - c.ay) + 2 * c.r,
            });
          }
        }
        const wb = unionBoxes(boxes);
        const w = wb.width * mmPerUnit + 2 * offsetMm + 1.5;
        const h = wb.height * mmPerUnit + 2 * offsetMm + (p.hasStandTab ? standExtra : 0) + labelReserveMm + 1.5;
        return { id: p.id, w, h };
      });
      items.push({ id: "__guide__", w: guideW, h: guideH });
      return packRects2D(items, areaW, areaH, gapMm);
    };

    // Fine 4% step search so hero characters stay generously scaled (~115–132 mm)!
    let chosenHeightMm = desiredHeightMm;
    for (let step = 0; step < 24; step++) {
      if (estimatePack(chosenHeightMm)) break;
      chosenHeightMm *= 0.96;
    }

    const buildAllAtScale = targetH => {
      const mmPerUnit = targetH / fullH;
      const tabFootDepthMm = clamp(targetH * 0.105, 9.5, 13.0);
      const tabLipDepthMm = clamp(targetH * 0.078, 7.0, 9.2);

      const builtPieces = [];
      for (const p of decomp.pieces) {
        const allMaskCaps = [];
        const allFillCaps = [];
        for (const j of p.joints) {
          const { maskCapsules, fillCapsules } = computeJointTabPrimitives(j, mmPerUnit, offsetMm);
          allMaskCaps.push(...maskCapsules);
          allFillCaps.push(...fillCapsules);
        }

        const boxes = [p.artBBox];
        for (const c of allMaskCaps) {
          boxes.push({
            x: Math.min(c.ax, c.bx) - c.r,
            y: Math.min(c.ay, c.by) - c.r,
            width: Math.abs(c.bx - c.ax) + 2 * c.r,
            height: Math.abs(c.by - c.ay) + 2 * c.r,
          });
        }
        const workBBox = unionBoxes(boxes);

        const geom = buildCharacterCutGeometry(p.artGroup, workBBox, {
          mmPerUnit,
          offsetMm,
          includeStandTab: p.hasStandTab,
          tabFootDepthMm,
          tabLipDepthMm,
          onDrawMask: ctx => {
            for (const c of allMaskCaps) {
              drawCapsuleCanvas(ctx, c.ax, c.ay, c.bx, c.by, c.r);
            }
          },
        });
        if (!geom) continue;

        const localJoints = p.joints.map(j => {
          const localX = (j.pivot.x - workBBox.x) * mmPerUnit;
          const localY = (j.pivot.y - workBBox.y) * mmPerUnit;
          const artCx = (p.artBBox.x + p.artBBox.width / 2 - workBBox.x) * mmPerUnit;
          const artCy = (p.artBBox.y + p.artBBox.height / 2 - workBBox.y) * mmPerUnit;
          let bx, by;
          if (j.role === "under") {
            // Sit neatly on the under-layer rounded tab (toward tab tip)
            bx = j.dir.x;
            by = j.dir.y;
          } else {
            // Nudge inward toward piece interior so badge never hangs off the outer cut rim!
            bx = artCx - localX;
            by = artCy - localY;
          }
          const bl = Math.hypot(bx, by);
          if (bl > 1e-3) { bx /= bl; by /= bl; }
          else { bx = 0.7; by = -0.7; }
          const badgeDist = 2.85;
          return {
            ...j,
            localX,
            localY,
            badgeX: localX + bx * badgeDist,
            badgeY: localY + by * badgeDist,
          };
        });

        builtPieces.push({
          piece: p,
          workBBox,
          geom,
          fillCapsules: allFillCaps,
          localJoints,
          packW: geom.boundsMm.width,
          packH: geom.boundsMm.height + labelReserveMm,
        });
      }

      const packItems = builtPieces.map(bp => ({
        id: bp.piece.id,
        w: bp.packW,
        h: bp.packH,
      }));
      packItems.push({ id: "__guide__", w: guideW, h: guideH });

      const placements = packRects2D(packItems, areaW, areaH, gapMm);
      return { mmPerUnit, builtPieces, placements };
    };

    let result = buildAllAtScale(chosenHeightMm);
    for (let retry = 0; retry < 8 && !result.placements; retry++) {
      chosenHeightMm *= 0.94;
      result = buildAllAtScale(chosenHeightMm);
    }

    if (!result.placements) {
      const fallbackPlacements = new Map();
      let curX = 0, curY = 0, rowH = 0;
      for (const bp of result.builtPieces) {
        if (curX > 0 && curX + bp.packW > areaW) { curX = 0; curY += rowH + gapMm; rowH = 0; }
        fallbackPlacements.set(bp.piece.id, { x: curX, y: curY });
        curX += bp.packW + gapMm;
        rowH = Math.max(rowH, bp.packH);
      }
      fallbackPlacements.set("__guide__", { x: Math.max(0, areaW - guideW), y: Math.max(0, areaH - guideH) });
      result.placements = fallbackPlacements;
    }

    // Optically center packed composition within printable frame
    let usedMaxX = 0;
    let usedMaxY = 0;
    for (const bp of result.builtPieces) {
      const pos = result.placements.get(bp.piece.id);
      if (!pos) continue;
      usedMaxX = Math.max(usedMaxX, pos.x + bp.packW);
      usedMaxY = Math.max(usedMaxY, pos.y + bp.packH);
    }
    const gPos = result.placements.get("__guide__");
    if (gPos) {
      usedMaxX = Math.max(usedMaxX, gPos.x + guideW);
      usedMaxY = Math.max(usedMaxY, gPos.y + guideH);
    }
    const shiftX = areaX + Math.max(0, (areaW - usedMaxX) / 2);
    const shiftY = areaY + Math.max(0, (areaH - usedMaxY) / 2);

    const placedPieces = result.builtPieces.map(bp => {
      const pos = result.placements.get(bp.piece.id) || { x: 0, y: 0 };
      const originX = shiftX + pos.x - bp.geom.boundsMm.x;
      const originY = shiftY + pos.y - bp.geom.boundsMm.y;
      return {
        ...bp,
        originX,
        originY,
        sheetBoxMm: {
          x0: originX + bp.geom.boundsMm.x,
          y0: originY + bp.geom.boundsMm.y,
          x1: originX + bp.geom.boundsMm.x + bp.geom.boundsMm.width,
          y1: originY + bp.geom.boundsMm.y + bp.geom.boundsMm.height,
        },
      };
    });

    const guideBox = {
      x: shiftX + (gPos ? gPos.x : Math.max(0, areaW - guideW)),
      y: shiftY + (gPos ? gPos.y : Math.max(0, areaH - guideH)),
      width: guideW,
      height: guideH,
    };

    return {
      sheet,
      pageW,
      pageH,
      marginX,
      headerBottomY,
      footerTopY,
      mmPerUnit: result.mmPerUnit,
      assembledHeightMm: decomp.fullBBox.height * result.mmPerUnit,
      decomp,
      placedPieces,
      guideBox,
    };
  }

  function formatPieceCaption(piece) {
    if (!piece.joints.length) return piece.label;
    const ids = piece.joints.map(j => j.id);
    if (piece.role === "body") {
      return `${piece.label} · ${ids.length > 1 ? "Pins" : "Pin"} ${ids.join(", ")}`;
    }
    const posTag = piece.joints[0].role === "under" ? "under" : "top";
    return `${piece.label} · Pin ${ids.join(", ")} (${posTag})`;
  }

  function renderPunchCrosshair(j, serif) {
    const px = j.localX;
    const py = j.localY;
    const arm = 1.85;
    return `
      <g class="joint-marker" data-joint="${escapeXml(j.id)}" data-role="${j.role}" data-px="${fmt(px)}" data-py="${fmt(py)}">
        <circle cx="${fmt(px)}" cy="${fmt(py)}" r="1.22" fill="#fffdf6" fill-opacity="0.72" stroke="none"/>
        <line x1="${fmt(px - arm)}" y1="${fmt(py)}" x2="${fmt(px + arm)}" y2="${fmt(py)}"
              stroke="#fffdf6" stroke-width="0.65" stroke-opacity="0.82" stroke-linecap="round"/>
        <line x1="${fmt(px)}" y1="${fmt(py - arm)}" x2="${fmt(px)}" y2="${fmt(py + arm)}"
              stroke="#fffdf6" stroke-width="0.65" stroke-opacity="0.82" stroke-linecap="round"/>
        <circle class="punch-hole" data-joint="${escapeXml(j.id)}" cx="${fmt(px)}" cy="${fmt(py)}" r="1.00"
                fill="none" stroke="#2a211d" stroke-width="0.32"/>
        <line x1="${fmt(px - arm)}" y1="${fmt(py)}" x2="${fmt(px + arm)}" y2="${fmt(py)}"
              stroke="#2a211d" stroke-width="0.22" stroke-linecap="round"/>
        <line x1="${fmt(px)}" y1="${fmt(py - arm)}" x2="${fmt(px)}" y2="${fmt(py + arm)}"
              stroke="#2a211d" stroke-width="0.22" stroke-linecap="round"/>
        <circle cx="${fmt(px)}" cy="${fmt(py)}" r="0.22" fill="#2a211d"/>
        <g class="joint-badge" transform="translate(${fmt(j.badgeX)}, ${fmt(j.badgeY)})">
          <circle cx="0" cy="0" r="1.45" fill="#fffdf6" stroke="#8a5a36" stroke-width="0.26"/>
          <text x="0" y="0.1" text-anchor="middle" dominant-baseline="central"
                font-family="${serif}" font-size="2.0" font-weight="700" fill="#3b2a22">${escapeXml(j.id)}</text>
        </g>
      </g>`;
  }

  function renderAssemblyGuide(guideBox, decomp, serif) {
    const { x, y, width: w, height: h } = guideBox;
    const pad = 3.0;
    const headerH = 5.6;

    const previewBoxW = decomp.isArticulated ? w * 0.44 : w * 0.40;
    const previewBoxH = h - headerH - pad * 2;
    const fb = decomp.fullBBox;
    const scale = Math.min(
      (previewBoxW - 3) / Math.max(1e-3, fb.width),
      (previewBoxH - 3) / Math.max(1e-3, fb.height),
    );
    const drawW = fb.width * scale;
    const drawH = fb.height * scale;
    const px0 = pad + (previewBoxW - drawW) / 2;
    const py0 = headerH + pad + (previewBoxH - drawH) / 2;
    const artTx = px0 - fb.x * scale;
    const artTy = py0 - fb.y * scale;
    const innerArt = serializeInnerArt(decomp.fullArtGroup);

    const pinMarkers = decomp.joints.map(j => {
      const mx = artTx + j.pivot.x * scale;
      const my = artTy + j.pivot.y * scale;
      return `
        <g transform="translate(${fmt(mx)}, ${fmt(my)})">
          <circle cx="0" cy="0" r="1.7" fill="#fffdf6" stroke="#a3412c" stroke-width="0.34"/>
          <text x="0" y="0.1" text-anchor="middle" dominant-baseline="central"
                font-family="${serif}" font-size="2.05" font-weight="700" fill="#a3412c">${escapeXml(j.id)}</text>
        </g>`;
    }).join("");

    const textX = pad + previewBoxW + 2.2;
    const stackLines = decomp.isArticulated
      ? decomp.stackOrder.map((st, idx) => `
        <text x="${fmt(textX)}" y="${fmt(headerH + pad + 7.4 + idx * 4.2)}"
              font-family="${serif}" font-size="2.55" fill="#3b2a22">${idx + 1}. ${escapeXml(st.label)}</text>`).join("")
      : `
        <text x="${fmt(textX)}" y="${fmt(headerH + pad + 8.5)}"
              font-family="${serif}" font-size="2.55" fill="#3b2a22">Single stand-up piece</text>
        <text x="${fmt(textX)}" y="${fmt(headerH + pad + 13.0)}"
              font-family="${serif}" font-size="2.35" fill="#7a5c42">Cut outline &amp; fold tab</text>`;

    const pinSummaryY = headerH + pad + 7.4 + decomp.stackOrder.length * 4.2 + 2.8;
    const pinSummaryLines = decomp.joints.slice(0, 3).map((j, idx) => `
      <text x="${fmt(textX)}" y="${fmt(pinSummaryY + idx * 3.6)}"
            font-family="${serif}" font-size="2.25" fill="#7a5c42">Pin ${escapeXml(j.id)}: ${escapeXml(j.label)}</text>`).join("");

    return `
    <g class="assembly-guide" transform="translate(${fmt(x)}, ${fmt(y)})">
      <rect x="0" y="0" width="${fmt(w)}" height="${fmt(h)}" rx="2.4"
            fill="#f5ead3" stroke="#cbb58e" stroke-width="0.42"/>
      <rect x="1.2" y="1.2" width="${fmt(w - 2.4)}" height="${fmt(h - 2.4)}" rx="1.6"
            fill="none" stroke="#e2d1b0" stroke-width="0.22"/>
      <text x="${fmt(w / 2)}" y="4.9" text-anchor="middle"
            font-family="${serif}" font-size="2.6" font-weight="600" fill="#6b4e35" letter-spacing="0.85">ASSEMBLY GUIDE</text>
      <line x1="${fmt(pad)}" y1="${fmt(headerH + 0.9)}" x2="${fmt(w - pad)}" y2="${fmt(headerH + 0.9)}"
            stroke="#d9c6a2" stroke-width="0.28"/>

      <rect x="${fmt(pad)}" y="${fmt(headerH + pad - 0.5)}" width="${fmt(previewBoxW)}" height="${fmt(previewBoxH + 1)}" rx="1.6"
            fill="#fffdf6" stroke="#e0cfa9" stroke-width="0.28"/>
      <g opacity="0.94" transform="translate(${fmt(artTx)}, ${fmt(artTy)}) scale(${scale.toFixed(6)})">
        ${innerArt}
      </g>
      ${pinMarkers}

      ${decomp.isArticulated ? `
      <text x="${fmt(textX)}" y="${fmt(headerH + pad + 2.8)}"
            font-family="${serif}" font-size="2.35" font-weight="600" font-style="italic" fill="#8a5a36">Stack (back → front):</text>
      ` : ""}
      ${stackLines}
      ${decomp.isArticulated ? pinSummaryLines : ""}
    </g>`;
  }

  /**
   * Generate a complete print-ready A4 (210x297 mm) Articulated Movable Paper Puppet SVG.
   *
   * @param {string|SVGElement|object|Array} character
   * @param {object} [opts]
   * @returns {string} Standalone SVG string in mm
   */
  function puppetSheet(character, opts = {}) {
    const layout = layoutPuppet(character, opts);
    const { pageW, pageH, marginX, headerBottomY, footerTopY, mmPerUnit, decomp, placedPieces, guideBox } = layout;

    const charTitle = decomp.name
      ? (decomp.isArticulated ? `Paper Tales · ${decomp.name} puppet` : `Paper Tales · ${decomp.name}`)
      : "Paper Tales · movable puppet";
    const title = opts.title || charTitle;
    const subtitle = opts.subtitle || (decomp.isArticulated ? "A4 · 1:1 · SPLIT-PIN PUPPET" : "A4 · 1:1 SCALE");
    const titleFontSize = title.length > 34 ? 5.4 : title.length > 27 ? 6.2 : 7.0;
    const serif = `'Fraunces', 'Iowan Old Style', 'Palatino Linotype', Georgia, serif`;

    const fx0 = marginX - 3, fy0 = 10, fx1 = pageW - marginX + 3, fy1 = pageH - 10;

    const clipDefs = placedPieces.map(bp => `
      <clipPath id="clip-piece-${escapeXml(bp.piece.id)}">
        <path d="${bp.geom.cutWithTabD}"/>
      </clipPath>`).join("");

    const pieceMarkup = placedPieces.map((bp, idx) => {
      const { piece, workBBox, geom, fillCapsules, localJoints, originX, originY } = bp;
      const artTx = -workBBox.x * mmPerUnit;
      const artTy = -workBBox.y * mmPerUnit;
      const innerSvg = serializeInnerArt(piece.artGroup);

      const tabFillsMarkup = fillCapsules.length
        ? `<g class="joint-tab-fills" clip-path="url(#clip-piece-${escapeXml(piece.id)})">
            <g transform="translate(${fmt(artTx)}, ${fmt(artTy)}) scale(${mmPerUnit.toFixed(6)})">
              ${fillCapsules.map(c => `<path d="${capsulePathD(c.ax, c.ay, c.bx, c.by, c.r)}" fill="${escapeXml(c.color)}" stroke="none"/>`).join("\n              ")}
            </g>
          </g>`
        : "";

      let standTabMarkup = "";
      if (piece.hasStandTab && geom.fold1 && geom.fold2 && geom.tabBox) {
        const { fold1, fold2, tabBox } = geom;
        const tabMidX = tabBox.x + tabBox.width / 2;
        const showTabHint = tabBox.width >= 24;
        const footLabelY = fold1.y1 + tabBox.footDepth * 0.58;
        const lipLabelY = fold2.y1 + tabBox.lipDepth * 0.62;
        standTabMarkup = `
          <line class="fold-line" x1="${fmt(fold1.x1)}" y1="${fmt(fold1.y1)}" x2="${fmt(fold1.x2)}" y2="${fmt(fold1.y2)}"
                stroke="#8a5a36" stroke-width="0.45" stroke-dasharray="2.4 1.6" stroke-linecap="round"/>
          <line class="fold-line" x1="${fmt(fold2.x1)}" y1="${fmt(fold2.y1)}" x2="${fmt(fold2.x2)}" y2="${fmt(fold2.y2)}"
                stroke="#8a5a36" stroke-width="0.45" stroke-dasharray="2.4 1.6" stroke-linecap="round"/>
          ${showTabHint ? `
          <text x="${fmt(tabMidX)}" y="${fmt(footLabelY)}" text-anchor="middle"
                font-family="${serif}" font-style="italic" font-size="2.5" fill="#947454" letter-spacing="0.12">fold back 90°</text>
          <text x="${fmt(tabMidX)}" y="${fmt(lipLabelY)}" text-anchor="middle"
                font-family="${serif}" font-style="italic" font-size="2.2" fill="#a28363" letter-spacing="0.1">fold back to brace</text>` : ""}`;
      }

      const punchMarkup = localJoints.map(j => renderPunchCrosshair(j, serif)).join("");

      const caption = formatPieceCaption(piece);
      const captionX = geom.boundsMm.x + geom.boundsMm.width / 2;
      const captionY = geom.boundsMm.y + geom.boundsMm.height + 4.7;
      const jointIdsAttr = localJoints.map(j => j.id).join(",");

      return `
      <g class="puppet-piece" data-piece="${escapeXml(piece.id)}" data-role="${escapeXml(piece.role)}"
         data-z="${piece.zIndex}" data-index="${idx}" data-joints="${escapeXml(jointIdsAttr)}"
         transform="translate(${fmt(originX)}, ${fmt(originY)})">
        <path class="piece-backing" d="${geom.cutWithTabD}" fill="#fffdf6" stroke="none"/>
        ${piece.hasStandTab && geom.tabFillD ? `<path d="${geom.tabFillD}" fill="#f3e6cb" stroke="none"/>` : ""}
        ${tabFillsMarkup}
        <g class="piece-artwork" transform="translate(${fmt(artTx)}, ${fmt(artTy)}) scale(${mmPerUnit.toFixed(6)})">
          ${innerSvg}
        </g>
        ${standTabMarkup}
        <path class="cut-line" d="${geom.cutWithTabD}" fill="none" stroke="#2a211d"
              stroke-width="0.48" stroke-linejoin="round" stroke-linecap="round"/>
        ${punchMarkup}
        <text class="piece-label" x="${fmt(captionX)}" y="${fmt(captionY)}" text-anchor="middle"
              font-family="${serif}" font-size="3.1" fill="#6b4e35" letter-spacing="0.25">${escapeXml(caption)}</text>
      </g>`;
    }).join("\n");

    const guideMarkup = renderAssemblyGuide(guideBox, decomp, serif);
    const legY = footerTopY + 7.4;

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="${SVGNS}" width="${pageW}mm" height="${pageH}mm" viewBox="0 0 ${pageW} ${pageH}"
     data-mode="puppet" data-scale-mm-per-unit="${mmPerUnit.toFixed(6)}">
  <defs>
    <pattern id="paper-dots" width="12" height="12" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="3" r="0.22" fill="#d9c6a2" opacity="0.45"/>
      <circle cx="8" cy="1.5" r="0.18" fill="#cbb58e" opacity="0.35"/>
      <circle cx="5.5" cy="8.5" r="0.2" fill="#d9c6a2" opacity="0.4"/>
      <circle cx="10.5" cy="10" r="0.16" fill="#cbb58e" opacity="0.35"/>
    </pattern>${clipDefs}
  </defs>

  <rect x="0" y="0" width="${pageW}" height="${pageH}" fill="#faf2e0"/>
  <rect x="0" y="0" width="${pageW}" height="${pageH}" fill="url(#paper-dots)"/>

  <rect x="${fx0}" y="${fy0}" width="${fx1 - fx0}" height="${fy1 - fy0}" rx="1.8"
        fill="none" stroke="#d5c19c" stroke-width="0.45"/>
  <rect x="${fx0 + 1.5}" y="${fy0 + 1.5}" width="${fx1 - fx0 - 3}" height="${fy1 - fy0 - 3}" rx="1.1"
        fill="none" stroke="#e4d4b5" stroke-width="0.25"/>

  <g class="sheet-header">
    <text x="${marginX + 3}" y="22.5" font-family="${serif}" font-size="${titleFontSize}" font-weight="600"
          fill="#3b2a22" letter-spacing="0.15">${escapeXml(title)}</text>
    <text x="${pageW - marginX - 3}" y="22.2" text-anchor="end" font-family="${serif}"
          font-size="2.9" fill="#8d6e50" letter-spacing="0.8">${escapeXml(subtitle)}</text>
    <line x1="${marginX + 2}" y1="${headerBottomY - 2.5}" x2="${pageW - marginX - 2}" y2="${headerBottomY - 2.5}"
          stroke="#d5c19c" stroke-width="0.35"/>
  </g>

  <g class="sheet-puppet">
    ${pieceMarkup}
    ${guideMarkup}
  </g>

  <g class="sheet-legend">
    <line x1="${marginX + 2}" y1="${footerTopY}" x2="${pageW - marginX - 2}" y2="${footerTopY}"
          stroke="#d5c19c" stroke-width="0.35"/>

    <g transform="translate(${marginX + 3}, ${legY})">
      <g transform="translate(0, -4.1) scale(0.39)" fill="none" stroke="#3b2a22" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="4.5" cy="5.5" r="3.2"/>
        <circle cx="4.5" cy="14.5" r="3.2"/>
        <line x1="7.2" y1="7.3" x2="21" y2="15"/>
        <line x1="7.2" y1="12.7" x2="21" y2="5"/>
        <circle cx="11.8" cy="10" r="0.8" fill="#3b2a22"/>
      </g>
      <line x1="10.2" y1="-0.2" x2="18.2" y2="-0.2" stroke="#2a211d" stroke-width="0.52" stroke-linecap="round"/>
      <text x="20.2" y="0.9" font-family="${serif}" font-size="3.0" fill="#3b2a22">Cut out each piece</text>
    </g>

    <g transform="translate(${marginX + 54}, ${legY})">
      <g transform="translate(0, -4.4) scale(0.9)">
        <path d="M1 0.8 L5.2 0 L5.2 6.8 L1 7.6 Z" fill="#fffdf6" stroke="#3b2a22" stroke-width="0.42"/>
        <path d="M5.2 6.8 L10.2 6.8 L11.4 4.8 L7.4 4.8" fill="#f3e6cb" stroke="#3b2a22" stroke-width="0.42" stroke-linejoin="round"/>
        <line x1="5.2" y1="6.8" x2="7.4" y2="4.8" stroke="#8a5a36" stroke-width="0.45" stroke-dasharray="0.9 0.7"/>
      </g>
      <line x1="12.0" y1="-0.2" x2="20.2" y2="-0.2" stroke="#8a5a36" stroke-width="0.52" stroke-dasharray="2.2 1.5" stroke-linecap="round"/>
      <text x="22.2" y="0.9" font-family="${serif}" font-size="3.0" fill="#3b2a22">Fold stand tab back</text>
    </g>

    <g transform="translate(${marginX + 111}, ${legY})">
      <g transform="translate(2.4, -0.3)">
        <circle cx="0" cy="0" r="1.45" fill="#fffdf6" stroke="#2a211d" stroke-width="0.35"/>
        <line x1="-2.4" y1="0" x2="2.4" y2="0" stroke="#2a211d" stroke-width="0.25"/>
        <line x1="0" y1="-2.4" x2="0" y2="2.4" stroke="#2a211d" stroke-width="0.25"/>
        <circle cx="0" cy="0" r="0.26" fill="#2a211d"/>
      </g>
      <text x="7.0" y="0.9" font-family="${serif}" font-size="3.0" fill="#3b2a22">Punch 2 mm &amp; join A→A with brads</text>
    </g>

    <text x="${pageW - marginX - 3}" y="${legY + 6.4}" text-anchor="end" font-family="${serif}"
          font-style="italic" font-size="2.45" fill="#9a7e60">Tip: print on 200–250 gsm card · fasten matching letters (A→A, B→B) with mini brass brads or knotted thread</text>
  </g>
</svg>`;
  }

  /**
   * Generate a 1:1 cutting-machine SVG (exact mm coordinates matching `puppetSheet`)
   * with `#cut-lines`, `#punch-holes` (2.0 mm diameter circles), and optional `#fold-lines`.
   *
   * @param {string|SVGElement|object|Array} character
   * @param {object} [opts]
   * @param {boolean} [opts.includeFoldLines=false]
   * @returns {string} Standalone SVG string in mm
   */
  function puppetCutFile(character, opts = {}) {
    const includeFoldLines = Boolean(opts.includeFoldLines);
    const layout = layoutPuppet(character, opts);
    const { pageW, pageH, mmPerUnit, placedPieces } = layout;

    const cutPaths = placedPieces.map(bp => {
      const id = escapeXml(bp.piece.id);
      const label = escapeXml(bp.piece.label);
      return `    <path id="cut-piece-${id}" data-piece="${id}" data-name="${label}" transform="translate(${fmt(bp.originX)}, ${fmt(bp.originY)})" d="${bp.geom.cutWithTabD}"/>`;
    }).join("\n");

    const punchCircles = placedPieces.flatMap(bp =>
      bp.localJoints.map(j => {
        const cx = bp.originX + j.localX;
        const cy = bp.originY + j.localY;
        const pid = escapeXml(bp.piece.id);
        const jid = escapeXml(j.id);
        return `    <circle id="punch-${pid}-${jid}" data-piece="${pid}" data-joint="${jid}" cx="${fmt(cx)}" cy="${fmt(cy)}" r="1.00"/>`;
      }),
    ).join("\n");

    const foldLines = includeFoldLines
      ? `\n  <g id="fold-lines" fill="none" stroke="#0066cc" stroke-width="0.2" stroke-dasharray="2 1.5">\n` +
        placedPieces
          .filter(bp => bp.piece.hasStandTab && bp.geom.fold1 && bp.geom.fold2)
          .map(bp => {
            const { fold1, fold2 } = bp.geom;
            const tx = bp.originX, ty = bp.originY;
            const pid = escapeXml(bp.piece.id);
            return [
              `    <line id="fold-${pid}-a" x1="${fmt(tx + fold1.x1)}" y1="${fmt(ty + fold1.y1)}" x2="${fmt(tx + fold1.x2)}" y2="${fmt(ty + fold1.y2)}"/>`,
              `    <line id="fold-${pid}-b" x1="${fmt(tx + fold2.x1)}" y1="${fmt(ty + fold2.y1)}" x2="${fmt(tx + fold2.x2)}" y2="${fmt(ty + fold2.y2)}"/>`,
            ].join("\n");
          }).join("\n") +
        `\n  </g>`
      : "";

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="${SVGNS}" width="${pageW}mm" height="${pageH}mm" viewBox="0 0 ${pageW} ${pageH}"
     data-mode="puppet" data-scale-mm-per-unit="${mmPerUnit.toFixed(6)}">
  <g id="cut-lines" fill="none" stroke="#000000" stroke-width="0.25" stroke-linejoin="round" stroke-linecap="round">
${cutPaths}
  </g>
  <g id="punch-holes" fill="none" stroke="#cc0000" stroke-width="0.2">
${punchCircles}
  </g>${foldLines}
</svg>`;
  }

  return {
    decomposePuppet,
    layoutPuppet,
    puppetSheet,
    puppetCutFile,
  };
}
