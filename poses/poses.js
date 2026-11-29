// Paper Tales pose engine: geometric pivot derivation, hierarchical mood poses, and part-specific wiggles.
// Works on any paperize() card ({ svg, parts }) without altering DOM order, paint order, or recolour compatibility.

const MAX_DEG = 15;
const SPRING = "transform 0.52s cubic-bezier(0.28, 1.42, 0.45, 1)";
const RIGS = new WeakMap();
const RIG_GEOM_CACHE = new Map();
const IDLE_ANIMS = new WeakMap();

const RE = {
  ear: /\bear(?:s|\b)/i,
  tail: /(?:^|[\s_-]|under)tails?\b|\bplume\b/i,
  wing: /\b(?:wing|wings|underwing|wingtip|pinion)\b/i,
  head: /\b(?:head|skull|cranium|forehead|scalp|temple)\b/i,
  neck: /\bneck\b/i,
  face: /\b(?:eye|eyes|pupil|iris|brow|eyebrow|lash|highlight|reflection|nose|nostril|snout|muzzle|mouth|smile|beak|bill|cheek|blush|chin|whisker|tongue|teeth|facial|face|jaw|lip|patch|mask|glasses|spectacles)\b/i,
  headgear: /\b(?:crown|hat|hatband|cap|beanie|hood|bonnet|tiara|diadem|veil|bow|pom|brim|horn|antler|comb|crest|mane|hair|forelock|antenna|antennae|headband|feather)\b/i,
  collar: /\b(?:scarf|collar|necklace|bow\s*tie|necktie|bowtie|tie|cravat|kerchief)\b/i,
  leg: /\b(?:leg|foreleg|hindleg|arm|paw|foot|feet|hoof|talon|claw|flipper|fin)\b/i,
  body: /\b(?:body|torso|belly|chest|breast|back|shoulder|coat|shirt|vest|dress|bodice|tunic|cloak|cape|gown|robe|apron|skirt|trousers|pants|shorts|jeans|jacket|sweater|blouse|suspender|sleeve|shell|quill\s*back|bikini|waist|navel|rump)\b/i,
};
const HELD_OR_NONHEAD_RE = /\b(?:acorn|umbrella|wand|basket|pouch|bean|lantern|book|watch|flower|rose|staff|broom|cane|sword|cup|teacup|shell|egg|bag|satchel)\b/i;

// Mood presets for a RIGHT-facing character (+deg = clockwise in SVG coords, where +y is down).
// Left-facing characters automatically mirror every angle by `facing = -1`.
//   head: + = lowered/drooped, - = lifted/proud
//   ear:  + = perked forward,  - = pinned back (can be scalar or [backEar, frontEar])
//   tail: + = raised/up,       - = tucked/down
//   wing: + = lifted/open,     - = tucked/hunched
export const MOODS = {
  calm:   { head:   0, ear: [  0,   0], tail:   0, wing:   0 },
  happy:  { head:  -5, ear: [ +6, +12], tail: +15, wing: +13 },
  scared: { head:  +7, ear: [-15, -15], tail: -15, wing:  -6 },
  brave:  { head: -12, ear: [ +7,  +5], tail: +13, wing:  +7 },
  sleepy: { head: +14, ear: [ +5,  +7], tail:  -7, wing:  -2 },
};

const clamp = (v, lo = -MAX_DEG, hi = MAX_DEG) => Math.max(lo, Math.min(hi, v));

function classify(name) {
  const n = (name || "").trim();
  if (RE.ear.test(n)) return "ear";
  if (RE.collar.test(n)) return "collar";
  if (RE.wing.test(n)) return "wing";
  if (RE.tail.test(n)) return "tail";
  if (RE.face.test(n)) return "face";
  if (RE.head.test(n)) return "head";
  if (RE.body.test(n)) return "body";
  if (RE.neck.test(n)) return "neck";
  if (RE.leg.test(n)) return "leg";
  if (RE.headgear.test(n)) return "headgear";
  return "other";
}

const PATH_TOKEN_RE = /[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
const NUM_RE = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

function resamplePolyline(rawPts, targetN) {
  const m = rawPts.length;
  if (m === 0) return [];
  if (m <= targetN) return rawPts;
  // Arc-length weighted sampling in O(m + targetN) so vertices along curves are evenly spaced
  const cum = new Float64Array(m);
  let total = 0;
  for (let i = 1; i < m; i++) {
    const dx = rawPts[i][0] - rawPts[i - 1][0];
    const dy = rawPts[i][1] - rawPts[i - 1][1];
    total += Math.hypot(dx, dy);
    cum[i] = total;
  }
  if (total <= 1e-6) {
    const out = new Array(targetN);
    const scale = m / targetN;
    for (let k = 0; k < targetN; k++) out[k] = rawPts[(k * scale) | 0];
    return out;
  }
  const out = new Array(targetN);
  let seg = 1;
  for (let k = 0; k < targetN; k++) {
    const dist = (k / targetN) * total;
    while (seg < m - 1 && cum[seg] < dist) seg++;
    const prevD = cum[seg - 1];
    const span = cum[seg] - prevD;
    const t = span > 1e-6 ? (dist - prevD) / span : 0;
    const a = rawPts[seg - 1], b = rawPts[seg];
    out[k] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  return out;
}

/** Fast pure-JS SVG path outline sampler (zero Blink/Skia getTotalLength/getPointAtLength stalls!). */
function samplePathD(d, targetN) {
  if (!d) return [];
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
    if (isCmd(tokens[i])) {
      cmd = tokens[i++];
    } else if (!cmd) {
      break;
    }
    const rel = cmd >= "a";
    const op = cmd.toUpperCase();
    if (op === "M") {
      const x = num() + (rel ? cx : 0);
      const y = num() + (rel ? cy : 0);
      cx = sx = x; cy = sy = y;
      raw.push([cx, cy]);
      cmd = rel ? "l" : "L";
      prevCmd = op;
    } else if (op === "L") {
      const x = num() + (rel ? cx : 0);
      const y = num() + (rel ? cy : 0);
      if (Math.abs(x - cx) + Math.abs(y - cy) > 24) raw.push([(cx + x) * 0.5, (cy + y) * 0.5]);
      raw.push([x, y]);
      cx = x; cy = y;
      prevCmd = op;
    } else if (op === "H") {
      const x = num() + (rel ? cx : 0);
      if (Math.abs(x - cx) > 24) raw.push([(cx + x) * 0.5, cy]);
      raw.push([x, cy]);
      cx = x;
      prevCmd = op;
    } else if (op === "V") {
      const y = num() + (rel ? cy : 0);
      if (Math.abs(y - cy) > 24) raw.push([cx, (cy + y) * 0.5]);
      raw.push([cx, y]);
      cy = y;
      prevCmd = op;
    } else if (op === "C") {
      const x1 = num() + (rel ? cx : 0), y1 = num() + (rel ? cy : 0);
      const x2 = num() + (rel ? cx : 0), y2 = num() + (rel ? cy : 0);
      const x = num() + (rel ? cx : 0), y = num() + (rel ? cy : 0);
      const span = Math.abs(x - cx) + Math.abs(y - cy);
      if (span > 64) {
        raw.push(
          [(27 * cx + 27 * x1 + 9 * x2 + x) / 64, (27 * cy + 27 * y1 + 9 * y2 + y) / 64],
          [(cx + 3 * x1 + 3 * x2 + x) * 0.125, (cy + 3 * y1 + 3 * y2 + y) * 0.125],
          [(cx + 9 * x1 + 27 * x2 + 27 * x) / 64, (cy + 9 * y1 + 27 * y2 + 27 * y) / 64]
        );
      } else if (span > 18) {
        raw.push([(cx + 3 * x1 + 3 * x2 + x) * 0.125, (cy + 3 * y1 + 3 * y2 + y) * 0.125]);
      }
      raw.push([x, y]);
      lastCx = x2; lastCy = y2;
      cx = x; cy = y;
      prevCmd = "C";
    } else if (op === "S") {
      const x1 = (prevCmd === "C" || prevCmd === "S") ? 2 * cx - lastCx : cx;
      const y1 = (prevCmd === "C" || prevCmd === "S") ? 2 * cy - lastCy : cy;
      const x2 = num() + (rel ? cx : 0), y2 = num() + (rel ? cy : 0);
      const x = num() + (rel ? cx : 0), y = num() + (rel ? cy : 0);
      const span = Math.abs(x - cx) + Math.abs(y - cy);
      if (span > 64) {
        raw.push(
          [(27 * cx + 27 * x1 + 9 * x2 + x) / 64, (27 * cy + 27 * y1 + 9 * y2 + y) / 64],
          [(cx + 3 * x1 + 3 * x2 + x) * 0.125, (cy + 3 * y1 + 3 * y2 + y) * 0.125],
          [(cx + 9 * x1 + 27 * x2 + 27 * x) / 64, (cy + 9 * y1 + 27 * y2 + 27 * y) / 64]
        );
      } else if (span > 18) {
        raw.push([(cx + 3 * x1 + 3 * x2 + x) * 0.125, (cy + 3 * y1 + 3 * y2 + y) * 0.125]);
      }
      raw.push([x, y]);
      lastCx = x2; lastCy = y2;
      cx = x; cy = y;
      prevCmd = "S";
    } else if (op === "Q") {
      const x1 = num() + (rel ? cx : 0), y1 = num() + (rel ? cy : 0);
      const x = num() + (rel ? cx : 0), y = num() + (rel ? cy : 0);
      raw.push([(cx + 2 * x1 + x) * 0.25, (cy + 2 * y1 + y) * 0.25], [x, y]);
      lastQx = x1; lastQy = y1;
      cx = x; cy = y;
      prevCmd = "Q";
    } else if (op === "T") {
      const x1 = (prevCmd === "Q" || prevCmd === "T") ? 2 * cx - lastQx : cx;
      const y1 = (prevCmd === "Q" || prevCmd === "T") ? 2 * cy - lastQy : cy;
      const x = num() + (rel ? cx : 0), y = num() + (rel ? cy : 0);
      raw.push([(cx + 2 * x1 + x) * 0.25, (cy + 2 * y1 + y) * 0.25], [x, y]);
      lastQx = x1; lastQy = y1;
      cx = x; cy = y;
      prevCmd = "T";
    } else if (op === "A") {
      num(); num(); num(); num(); num(); // rx, ry, rot, largeArc, sweep
      const x = num() + (rel ? cx : 0);
      const y = num() + (rel ? cy : 0);
      raw.push([(cx + x) * 0.5, (cy + y) * 0.5], [x, y]);
      cx = x; cy = y;
      prevCmd = "A";
    } else if (op === "Z") {
      if (Math.abs(cx - sx) > 0.5 || Math.abs(cy - sy) > 0.5) {
        raw.push([(cx + sx) * 0.5, (cy + sy) * 0.5], [sx, sy]);
      }
      cx = sx; cy = sy;
      prevCmd = "Z";
      cmd = "";
    } else {
      break;
    }
  }
  return resamplePolyline(raw, targetN);
}

function sampleShapeFast(s, targetN) {
  const tag = (s.localName || s.tagName || "").toLowerCase();
  if (tag === "path") {
    return samplePathD(s.getAttribute("d") || "", targetN);
  }
  if (tag === "circle") {
    const cx = parseFloat(s.getAttribute("cx") || "0");
    const cy = parseFloat(s.getAttribute("cy") || "0");
    const r = parseFloat(s.getAttribute("r") || "0");
    if (r <= 0) return [];
    const out = new Array(targetN);
    for (let k = 0; k < targetN; k++) {
      const a = (k / targetN) * Math.PI * 2;
      out[k] = [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    }
    return out;
  }
  if (tag === "ellipse") {
    const cx = parseFloat(s.getAttribute("cx") || "0");
    const cy = parseFloat(s.getAttribute("cy") || "0");
    const rx = parseFloat(s.getAttribute("rx") || "0");
    const ry = parseFloat(s.getAttribute("ry") || "0");
    if (rx <= 0 || ry <= 0) return [];
    const out = new Array(targetN);
    for (let k = 0; k < targetN; k++) {
      const a = (k / targetN) * Math.PI * 2;
      out[k] = [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
    }
    return out;
  }
  if (tag === "rect") {
    const x = parseFloat(s.getAttribute("x") || "0");
    const y = parseFloat(s.getAttribute("y") || "0");
    const w = parseFloat(s.getAttribute("width") || "0");
    const h = parseFloat(s.getAttribute("height") || "0");
    if (w <= 0 || h <= 0) return [];
    return resamplePolyline([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], targetN);
  }
  if (tag === "polygon" || tag === "polyline") {
    const nums = (s.getAttribute("points") || "").match(NUM_RE);
    if (!nums || nums.length < 2) return [];
    const raw = [];
    for (let i = 0; i + 1 < nums.length; i += 2) raw.push([parseFloat(nums[i]), parseFloat(nums[i + 1])]);
    if (tag === "polygon" && raw.length > 2) raw.push(raw[0]);
    return resamplePolyline(raw, targetN);
  }
  return [];
}

function sampleBoxPerimeter(box) {
  const { x, y, width: w, height: h } = box;
  const mx = x + w * 0.5, my = y + h * 0.5;
  return [
    [x, y], [mx, y], [x + w, y],
    [x + w, my], [x + w, y + h],
    [mx, y + h], [x, y + h], [x, my],
  ];
}

function samplePart(el, box, totalSamples = 10, fastBBoxOnly = false) {
  if (fastBBoxOnly) return sampleBoxPerimeter(box);
  const shapes = [];
  const children = el.children;
  for (let i = 0; i < children.length; i++) {
    const ch = children[i];
    if (ch.classList?.contains("paper-backing-hole")) continue;
    const tag = (ch.localName || ch.tagName || "").toLowerCase();
    if (tag === "path" || tag === "circle" || tag === "ellipse" || tag === "rect" || tag === "polygon" || tag === "polyline") {
      shapes.push(ch);
    }
  }
  if (!shapes.length) {
    for (const s of el.querySelectorAll("path,circle,ellipse,rect,polygon,polyline")) {
      if (!s.classList?.contains("paper-backing-hole")) shapes.push(s);
    }
  }
  if (!shapes.length) return sampleBoxPerimeter(box);

  // Pick at most the 2 largest shapes (by d-length / attribute complexity) to cap point budget cleanly
  let chosen = shapes;
  if (shapes.length > 2) {
    const ranked = shapes.map(s => {
      const tag = (s.localName || s.tagName || "").toLowerCase();
      const score = tag === "path" ? (s.getAttribute("d")?.length || 0) : 64;
      return { s, score };
    });
    ranked.sort((a, b) => b.score - a.score);
    chosen = [ranked[0].s, ranked[1].s];
  }

  const pts = [];
  const perShape = chosen.length === 1 ? totalSamples : Math.max(5, Math.ceil(totalSamples / chosen.length));
  for (let i = 0; i < chosen.length; i++) {
    const sampled = sampleShapeFast(chosen[i], perShape);
    for (let k = 0; k < sampled.length; k++) pts.push(sampled[k]);
  }
  return pts.length ? pts : sampleBoxPerimeter(box);
}

const centroid = pts => {
  let sx = 0, sy = 0;
  for (let i = 0; i < pts.length; i++) { sx += pts[i][0]; sy += pts[i][1]; }
  return { x: sx / pts.length, y: sy / pts.length };
};

const boxCenter = b => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

function unionBox(items) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < items.length; i++) {
    const b = items[i].box;
    if (b.x < x0) x0 = b.x;
    if (b.y < y0) y0 = b.y;
    if (b.x + b.width > x1) x1 = b.x + b.width;
    if (b.y + b.height > y1) y1 = b.y + b.height;
  }
  return { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) };
}

function intersectArea(a, b, pad = 0) {
  const w = Math.min(a.x + a.width + pad, b.x + b.width + pad) - Math.max(a.x - pad, b.x - pad);
  const h = Math.min(a.y + a.height + pad, b.y + b.height + pad) - Math.max(a.y - pad, b.y - pad);
  return w > 0 && h > 0 ? w * h : 0;
}

function bboxGap(a, b) {
  const dx = a.x > b.x + b.width ? a.x - (b.x + b.width) : (b.x > a.x + a.width ? b.x - (a.x + a.width) : 0);
  const dy = a.y > b.y + b.height ? a.y - (b.y + b.height) : (b.y > a.y + a.height ? b.y - (a.y + a.height) : 0);
  return Math.hypot(dx, dy);
}

function downsamplePts(pts, maxN = 64) {
  const len = pts.length;
  if (len <= maxN) return pts;
  const out = new Array(maxN);
  const scale = len / maxN;
  for (let i = 0; i < maxN; i++) out[i] = pts[(i * scale) | 0];
  return out;
}

function minDistBetween(ptsA, ptsB) {
  const a = downsamplePts(ptsA, 64);
  const b = downsamplePts(ptsB, 64);
  let best = Infinity;
  for (let i = 0; i < a.length; i++) {
    const ax = a[i][0], ay = a[i][1];
    for (let j = 0; j < b.length; j++) {
      const dx = ax - b[j][0], dy = ay - b[j][1];
      const d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
  }
  return Math.sqrt(best);
}

/**
 * Find the geometric attachment pivot where outline `ptsA` meets outline `ptsB`.
 * Computes distances from every point in A to B, collects the near-minimum contact band,
 * and returns its centroid (optionally biased toward the top of the contact seam for wings/legs).
 */
function contactPivot(ptsA, ptsB, { diagA = 100, topFraction = 1 } = {}) {
  if (!ptsA.length) return { x: 0, y: 0 };
  if (!ptsB.length) return centroid(ptsA);
  const a = downsamplePts(ptsA, 96);
  const b = downsamplePts(ptsB, 96);
  const dists = new Float64Array(a.length);
  let minD2 = Infinity;
  for (let i = 0; i < a.length; i++) {
    const ax = a[i][0], ay = a[i][1];
    let best = Infinity;
    for (let j = 0; j < b.length; j++) {
      const dx = ax - b[j][0], dy = ay - b[j][1];
      const d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    dists[i] = best;
    if (best < minD2) minD2 = best;
  }
  const tol = Math.max(12, diagA * 0.14);
  const thresh = (Math.sqrt(minD2) + tol) ** 2;
  let zone = [];
  for (let i = 0; i < a.length; i++) if (dists[i] <= thresh) zone.push(a[i]);
  if (!zone.length) zone = a;
  if (topFraction < 1 && zone.length > 3) {
    zone = [...zone].sort((p, q) => p[1] - q[1]).slice(0, Math.max(3, Math.ceil(zone.length * topFraction)));
  }
  return centroid(zone);
}

function clusterByProximity(items, maxGap) {
  const visited = new Set();
  const clusters = [];
  for (const seed of items) {
    if (visited.has(seed)) continue;
    const comp = [];
    const queue = [seed];
    visited.add(seed);
    while (queue.length) {
      const cur = queue.shift();
      comp.push(cur);
      for (const other of items) {
        if (visited.has(other)) continue;
        if (intersectArea(cur.box, other.box, 0) > 0) {
          visited.add(other);
          queue.push(other);
        } else if (bboxGap(cur.box, other.box) <= maxGap && minDistBetween(cur.pts, other.pts) <= maxGap) {
          visited.add(other);
          queue.push(other);
        }
      }
    }
    clusters.push(comp);
  }
  return clusters;
}

function ensureFilterHeadroom(svg) {
  const filter = svg.querySelector("defs filter");
  if (!filter || filter.dataset.posePad) return;
  const x = parseFloat(filter.getAttribute("x"));
  const y = parseFloat(filter.getAttribute("y"));
  const w = parseFloat(filter.getAttribute("width"));
  const h = parseFloat(filter.getAttribute("height"));
  if (![x, y, w, h].every(Number.isFinite)) return;
  const pad = Math.max(w, h) * 0.18;
  const nx = (x - pad).toFixed(2);
  const ny = (y - pad).toFixed(2);
  filter.setAttribute("x", nx);
  filter.setAttribute("y", ny);
  filter.setAttribute("width", (w + 2 * pad).toFixed(2));
  filter.setAttribute("height", (h + 2 * pad).toFixed(2));
  // Shift feImage tile origin to the expanded top-left so feTile covers the entire expanded region in Chrome
  const feImg = filter.querySelector("feImage");
  if (feImg) {
    feImg.setAttribute("x", nx);
    feImg.setAttribute("y", ny);
  }
  filter.dataset.posePad = "1";
}

function collectPartShells(card) {
  const svg = card?.svg || card;
  if (!svg || typeof svg.querySelectorAll !== "function") return { svg: null, shells: [] };
  const raw = Array.isArray(card?.parts) && card.parts.length
    ? card.parts.filter(p => p.el && svg.contains(p.el) && !p.el.dataset.accessory)
    : [...svg.querySelectorAll(".part")].filter(el => !el.dataset.accessory).map(el => ({ name: el.dataset.part || "part", el }));
  const shells = raw.map(p => {
    let box = p.box;
    if (!box) { try { box = p.el.getBBox(); } catch { box = { x: 0, y: 0, width: 0, height: 0 }; } }
    return {
      name: p.name || p.el.dataset.part || "part",
      el: p.el,
      box,
      area: box.width * box.height,
    };
  });
  return { svg, shells };
}

function hydrateCachedRig(svg, shells, cached) {
  const byEl = new Map();
  const byIndex = cached.entries.map((e, idx) => {
    const sh = shells[idx];
    sh.el.style.transformBox = "fill-box";
    sh.el.style.transformOrigin = `${(e.pivot.x - sh.box.x).toFixed(2)}px ${(e.pivot.y - sh.box.y).toFixed(2)}px`;
    const info = {
      name: sh.name,
      el: sh.el,
      box: sh.box,
      role: e.role,
      pivot: e.pivot,
      parentPivot: e.parentPivot,
      groupId: e.groupId,
      cluster: e.clusterIdx.map(i => shells[i].el),
      earIndex: e.earIndex,
    };
    byEl.set(sh.el, info);
    return info;
  });
  return {
    facing: cached.facing,
    headDroopScale: cached.headDroopScale,
    headScale: cached.headScale ?? 1,
    wingScale: cached.wingScale ?? 1,
    tailScale: cached.tailScale ?? 1,
    parts: byEl,
    byIndex,
    groups: {
      head: cached.headGroup ? { pivot: cached.headGroup.pivot, items: cached.headGroup.idx.map(i => shells[i].el) } : null,
      ears: cached.earGroups.map(eg => ({ id: eg.id, pivot: eg.pivot, items: eg.idx.map(i => shells[i].el) })),
      tail: cached.tailGroup ? { pivot: cached.tailGroup.pivot, items: cached.tailGroup.idx.map(i => shells[i].el) } : null,
      wings: cached.wingGroups.map(wg => ({ id: wg.id, pivot: wg.pivot, items: wg.idx.map(i => shells[i].el) })),
      legs: cached.legIdx.map(i => shells[i].el),
      body: cached.bodyIdx.map(i => shells[i].el),
    },
    bounds: cached.bounds,
    center: cached.center,
  };
}

/**
 * Derive geometric attachment pivots and part hierarchy for a paperize() card.
 * Cached both per SVG element and by part-geometry signature across page turns!
 */
export function pivots(card) {
  const svg = card?.svg || card;
  if (!svg) return { facing: 1, parts: new Map(), byIndex: [], groups: {} };
  if (RIGS.has(svg)) return RIGS.get(svg);

  const { shells } = collectPartShells(card);
  if (!shells.length) {
    const empty = { facing: 1, parts: new Map(), byIndex: [], groups: { head: null, ears: [], tail: null, wings: [], legs: [], body: [] } };
    RIGS.set(svg, empty);
    return empty;
  }

  ensureFilterHeadroom(svg);

  const sig = shells.map(s => `${s.name}:${Math.round(s.box.x)},${Math.round(s.box.y)},${Math.round(s.box.width)},${Math.round(s.box.height)}`).join("|");
  const cachedGeom = RIG_GEOM_CACHE.get(sig);
  if (cachedGeom) {
    // Touch LRU
    RIG_GEOM_CACHE.delete(sig);
    RIG_GEOM_CACHE.set(sig, cachedGeom);
    const rig = hydrateCachedRig(svg, shells, cachedGeom);
    RIGS.set(svg, rig);
    return rig;
  }

  const allBox = unionBox(shells);
  const cardArea = Math.max(1, allBox.width * allBox.height);
  const tinyThresh = cardArea * 0.008;
  const items = shells.map((s, idx) => {
    const role = classify(s.name);
    const isStructural = role === "head" || role === "neck" || role === "body" || role === "collar" || role === "ear" || role === "tail" || role === "wing";
    const isTinyDetail = s.area < tinyThresh && !isStructural;
    const pts = samplePart(s.el, s.box, isStructural ? 18 : 10, isTinyDetail);
    return {
      ...s,
      idx,
      pts,
      center: centroid(pts),
      role,
    };
  });
  const cardDiag = Math.hypot(allBox.width, allBox.height) || 1;
  const allCenter = boxCenter(allBox);

  // 1. Identify primary body/core mass and head assembly
  const bodyItems = items.filter(it => it.role === "body");
  const collarItems = items.filter(it => it.role === "collar");
  const coreAnchors = bodyItems.length ? bodyItems : items.filter(it => !["head", "face", "ear", "tail", "wing"].includes(it.role));
  const bodyBox = coreAnchors.length ? unionBox(coreAnchors) : allBox;
  const bodyCenter = boxCenter(bodyBox);

  const headSeeds = items.filter(it => it.role === "head" || it.role === "face");
  const earItems = items.filter(it => it.role === "ear");
  const hasExplicitHead = items.some(it => it.role === "head");
  const hasHeadBase = hasExplicitHead || items.some(it => /\b(?:face|snout|muzzle|head)\b/i.test(it.name));
  // Single-silhouette / headless characters (e.g. smiling star or merged "body and neck" swan)
  // have no discrete head mass — skip independent head rotation so eyes/beak never detach.
  const canPoseHead = headSeeds.length > 0 && (hasHeadBase || bodyItems.length > 0) &&
    !(bodyItems.length === 0 && !hasExplicitHead && !items.some(it => it.role === "headgear")) &&
    !(items.some(it => /\bbody\b.*\bneck\b|\bneck\b.*\bbody\b/i.test(it.name)) && !hasExplicitHead);

  const headSet = new Set(canPoseHead ? [...headSeeds, ...earItems] : []);

  // Include `neck` in head assembly when it sits in the upper head zone (e.g. nape above collar)
  if (canPoseHead) {
    const seedBox = unionBox(headSeeds);
    const headCoreZone = unionBox([...headSeeds, ...earItems]);
    for (const it of items) {
      if (it.role === "neck" && it.center.y <= seedBox.y + seedBox.height * 1.05) {
        headSet.add(it);
      }
    }
    // Iterative geometric containment/proximity catch-all: chains hair -> hat brim -> crown -> feather/pom-pom
    let changed = true;
    const headDistLimit = cardDiag * 0.06;
    while (changed) {
      changed = false;
      const headArr = [...headSet];
      const headZone = unionBox(headArr);
      let headPts = null;
      for (const it of items) {
        if (headSet.has(it)) continue;
        if (["body", "collar", "tail", "wing", "leg"].includes(it.role)) continue;
        if (HELD_OR_NONHEAD_RE.test(it.name)) continue;
        const ov = intersectArea(it.box, headZone, 4);
        const frac = it.area > 0 ? ov / it.area : 0;
        let hitHeadgear = false;
        if (it.role === "headgear") {
          if (frac > 0.12) {
            hitHeadgear = true;
          } else if (bboxGap(it.box, headZone) < headDistLimit) {
            if (!headPts) headPts = headArr.flatMap(h => h.pts);
            hitHeadgear = minDistBetween(it.pts, headPts) < headDistLimit;
          }
        }
        // Restrict unnamed/other detail catch-all to overlap with the facial core (not waist-length hair!)
        const ovCore = intersectArea(it.box, headCoreZone, 4);
        const fracCore = it.area > 0 ? ovCore / it.area : 0;
        const hitDetail = it.role !== "headgear" && fracCore >= 0.72 && it.area < headCoreZone.width * headCoreZone.height * 0.4;
        if (hitHeadgear || hitDetail) {
          headSet.add(it);
          changed = true;
        }
      }
    }

    // Reassign small head crests/horns/ear-frills that F13 mislabeled as "wing" (e.g. dragon horns
    // or cheek frills sitting strictly above the torso and directly overlapping the head/ear core).
    const wingSeeds = items.filter(it => it.role === "wing");
    if (bodyItems.length > 0 && wingSeeds.length >= 3) {
      const primaryBody = bodyItems.reduce((best, cur) => (cur.area > best.area ? cur : best), bodyItems[0]);
      const headCoreArea = Math.max(1, headCoreZone.width * headCoreZone.height);
      for (const it of wingSeeds) {
        if (headSet.has(it)) continue;
        const bodyOv = intersectArea(it.box, primaryBody.box, 0) / Math.max(1, it.area);
        const aboveTorso = it.box.y + it.box.height <= primaryBody.box.y + 14;
        const hitsHeadCore = intersectArea(it.box, headCoreZone, 4) > 0;
        if (aboveTorso && bodyOv < 0.08 && hitsHeadCore && it.area < headCoreArea * 0.55) {
          it.role = "headgear";
          headSet.add(it);
        }
      }
    }
  }

  const headAll = [...headSet];
  const headCore = headAll.filter(it => it.role !== "ear");
  const headBox = headAll.length ? unionBox(headAll) : null;

  // 2. Detect facing direction (+1 right, -1 left) from head/face vs body/tail geometry
  let facing = 1;
  if (headBox) {
    const faceItems = items.filter(it => /\b(nose|beak|bill|snout|muzzle|mouth)\b/i.test(it.name));
    const headC = boxCenter(headBox);
    if (faceItems.length) {
      const faceC = boxCenter(unionBox(faceItems));
      if (Math.abs(faceC.x - headC.x) > headBox.width * 0.08) {
        facing = faceC.x >= headC.x ? 1 : -1;
      } else {
        facing = headC.x >= bodyCenter.x ? 1 : -1;
      }
    } else if (Math.abs(headC.x - bodyCenter.x) > allBox.width * 0.04) {
      facing = headC.x >= bodyCenter.x ? 1 : -1;
    }
  }

  // 3. Compute Head Pivot (where structural head attaches to collar + body + any bordering wing)
  // Use structural parts (head, neck, muzzle) rather than small facial details (eyes, beak, pupils) so
  // dense face-part samples don't pull the neck joint forward under the beak/eyes.
  let headPivot = null;
  let headDroopScale = 1;
  let headScale = 1;
  if (headAll.length) {
    const structHead = headCore.filter(it => it.role === "head" || it.role === "neck" || /\b(?:face|snout|muzzle)\b/i.test(it.name));
    const headCoreList = structHead.length ? structHead : (headCore.length ? headCore : headAll);
    const headCorePts = headCoreList.flatMap(it => it.pts);
    const wingBorder = items.filter(it => it.role === "wing" && intersectArea(it.box, headBox, 12) > 0);
    const spineBorder = items.filter(it => /\bspine\b/i.test(it.name) && intersectArea(it.box, headBox, 12) > 0);
    const anchorPool = [...collarItems, ...bodyItems, ...wingBorder, ...spineBorder].filter(it => !headSet.has(it));
    const fallbackPool = items.filter(it => !headSet.has(it) && it.role !== "tail");
    const anchors = anchorPool.length ? anchorPool : fallbackPool;
    const hDiag = Math.hypot(headBox.width, headBox.height);
    if (anchors.length) {
      const anchorPts = anchors.flatMap(it => it.pts);
      headPivot = contactPivot(headCorePts, anchorPts, { diagA: hDiag });
      // Neckless/round bodies whose head sits flush across a back/wing/spine (owl, songbird, bramble)
      // open scissor gaps under large ±12-14° swings; damp symmetrically so poses stay subtle & seamless.
      const backOverhang = facing > 0 ? headPivot.x - headBox.x : (headBox.x + headBox.width) - headPivot.x;
      if (!collarItems.length && (wingBorder.length || spineBorder.length)) {
        headScale = spineBorder.length ? 0.28 : (backOverhang > headBox.width * 0.16 ? 0.32 : 0.45);
        headDroopScale = 1;
      } else if (!hasExplicitHead && !collarItems.length) {
        headScale = 0.52;
      }
    } else {
      headPivot = { x: headBox.x + headBox.width / 2, y: headBox.y + headBox.height * 0.85 };
    }
  }

  // 4. Ear Sub-Clusters (only animate tall animal ears; keep small human ears locked rigidly to the head)
  const animatableEarItems = headBox
    ? earItems.filter(it => it.box.height >= headBox.height * 0.25 || /\b(?:inner\s*ear|ear\s*rim|ear\s*tuft)\b/i.test(it.name))
    : [];
  const earClustersRaw = clusterByProximity(animatableEarItems, 4);
  const earHeadPts = (headCore.length ? headCore : bodyItems).flatMap(it => it.pts);
  const earClusters = earClustersRaw.map(comp => {
    const box = unionBox(comp);
    const pts = comp.flatMap(it => it.pts);
    const pivot = earHeadPts.length
      ? contactPivot(pts, earHeadPts, { diagA: Math.hypot(box.width, box.height) })
      : { x: box.x + box.width / 2, y: box.y + box.height };
    return { items: comp, box, pivot, cx: boxCenter(box).x };
  });
  // Sort back-to-front along facing direction: index 0 = back ear, index 1 = front ear
  earClusters.sort((a, b) => (a.cx - b.cx) * facing);

  // 5. Tail Cluster (all tail parts move together around root where tail meets body/hip/satchel)
  const tailItems = items.filter(it => it.role === "tail");
  if (tailItems.length && bodyItems.length > 1) {
    const primaryBody = bodyItems.reduce((best, cur) => (cur.area > best.area ? cur : best), bodyItems[0]);
    const rawTailBox = unionBox(tailItems);
    for (const it of bodyItems) {
      if (it === primaryBody || headSet.has(it)) continue;
      const tailOv = intersectArea(it.box, rawTailBox, 8) / Math.max(1, it.area);
      const bodyOv = intersectArea(it.box, primaryBody.box, 0) / Math.max(1, it.area);
      if (tailOv >= 0.45 && bodyOv < 0.2) {
        it.role = "tail";
        tailItems.push(it);
      }
    }
  }
  const finalBodyItems = bodyItems.filter(it => it.role === "body");
  let tailGroup = null;
  let tailScale = 1;
  if (tailItems.length) {
    const tailBox = unionBox(tailItems);
    const tailPts = tailItems.flatMap(it => it.pts);
    const tailAnchors = items.filter(it => it.role !== "tail" && !headSet.has(it));
    const pivot = tailAnchors.length
      ? contactPivot(tailPts, tailAnchors.flatMap(it => it.pts), { diagA: Math.hypot(tailBox.width, tailBox.height) })
      : { x: tailBox.x + (facing > 0 ? tailBox.width : 0), y: tailBox.y + tailBox.height / 2 };
    // Wide flush waist-joined mermaid tails open a gap at ±15°; keep their sway smooth and gentle
    if (tailItems.some(it => /\bmermaid\b/i.test(it.name)) || tailBox.height > allBox.height * 0.5) {
      tailScale = 0.35;
    }
    tailGroup = { items: tailItems, box: tailBox, pivot };
  }

  // 6. Wing Cluster(s) (each wing pivots around its upper shoulder seam with body)
  const wingItems = items.filter(it => it.role === "wing");
  const wingClustersRaw = clusterByProximity(wingItems, Math.max(12, cardDiag * 0.02));
  const wingAnchors = items.filter(it => it.role === "body" || it.role === "collar" || it.role === "head");
  const wingAnchorPts = (wingAnchors.length ? wingAnchors : items.filter(it => it.role !== "wing")).flatMap(it => it.pts);
  let wingScale = 1;
  const wingClusters = wingClustersRaw.map((comp, idx) => {
    const box = unionBox(comp);
    // Pull small interior decorative dots/spots overlapping this wing (e.g. butterfly wing markings) into the wing
    const fullComp = [...comp];
    for (const it of items) {
      if (it.role !== "other" || headSet.has(it) || fullComp.includes(it)) continue;
      if (it.area > 0 && intersectArea(it.box, box, 2) / it.area >= 0.7 && it.area < box.width * box.height * 0.35) {
        fullComp.push(it);
      }
    }
    const pts = fullComp.flatMap(it => it.pts);
    const pivot = wingAnchorPts.length
      ? contactPivot(pts, wingAnchorPts, { diagA: Math.hypot(box.width, box.height), topFraction: 0.35 })
      : { x: box.x + box.width / 2, y: box.y + box.height * 0.2 };
    // Flush body-overlapping wings (owl/songbird) or merged two-wing canopies (butterfly/albatross) damp cleanly
    if (box.width > allBox.width * 0.62) {
      wingScale = Math.min(wingScale, 0.25);
    } else if (bodyItems.length && intersectArea(box, bodyBox, 4) / Math.max(1, box.width * box.height) > 0.35) {
      wingScale = Math.min(wingScale, 0.35);
    }
    return { id: `wing-${idx}`, items: fullComp, box, pivot };
  });

  // 7. Build per-part PivotInfo entries
  const byEl = new Map();
  const byIndex = [];
  const earLookup = new Map();
  earClusters.forEach((ec, idx) => ec.items.forEach(it => earLookup.set(it, { ec, idx })));
  const wingLookup = new Map();
  wingClusters.forEach((wc, idx) => wc.items.forEach(it => wingLookup.set(it, { wc, idx })));

  for (const it of items) {
    let pivot, parentPivot = null, groupId = null, cluster = [it.el], jointRole = it.role;

    if (earLookup.has(it)) {
      const { ec, idx } = earLookup.get(it);
      pivot = ec.pivot;
      parentPivot = headPivot;
      groupId = `ear-${idx}`;
      cluster = ec.items.map(x => x.el);
      jointRole = "ear";
    } else if (headSet.has(it)) {
      pivot = headPivot;
      parentPivot = null;
      groupId = "head";
      cluster = headAll.map(x => x.el);
      jointRole = it.role === "head" ? "head" : "head-child";
    } else if (tailGroup && it.role === "tail") {
      pivot = tailGroup.pivot;
      parentPivot = null;
      groupId = "tail";
      cluster = tailGroup.items.map(x => x.el);
      jointRole = "tail";
    } else if (wingLookup.has(it)) {
      const { wc } = wingLookup.get(it);
      pivot = wc.pivot;
      parentPivot = null;
      groupId = wc.id;
      cluster = wc.items.map(x => x.el);
      jointRole = "wing";
    } else if (it.role === "leg") {
      const others = items.filter(o => o !== it && o.role !== "tail" && !headSet.has(o));
      const ptsB = others.flatMap(o => o.pts);
      pivot = ptsB.length
        ? contactPivot(it.pts, ptsB, { diagA: Math.hypot(it.box.width, it.box.height), topFraction: 0.4 })
        : { x: it.box.x + it.box.width / 2, y: it.box.y + it.box.height * 0.15 };
      jointRole = "leg";
    } else if (it.role === "body") {
      pivot = { x: it.box.x + it.box.width / 2, y: it.box.y + it.box.height * 0.85 };
      jointRole = "body";
    } else {
      // Scarf, bag, flap, props: pivot at contact with body/neighbour, or base if standalone
      const neighbours = items.filter(o => o !== it && intersectArea(it.box, o.box, 12) > 0);
      pivot = neighbours.length
        ? contactPivot(it.pts, neighbours.flatMap(o => o.pts), { diagA: Math.hypot(it.box.width, it.box.height) })
        : { x: it.box.x + it.box.width / 2, y: it.box.y + it.box.height * 0.85 };
    }

    // Apply geometric transform-origin immediately so any tap wiggle uses the real joint
    it.el.style.transformBox = "fill-box";
    it.el.style.transformOrigin = `${(pivot.x - it.box.x).toFixed(2)}px ${(pivot.y - it.box.y).toFixed(2)}px`;

    const info = {
      name: it.name,
      el: it.el,
      box: it.box,
      role: jointRole,
      pivot,
      parentPivot,
      groupId,
      cluster,
      earIndex: earLookup.has(it) ? earLookup.get(it).idx : -1,
    };
    byEl.set(it.el, info);
    byIndex.push(info);
  }

  const rig = {
    facing,
    headDroopScale,
    headScale,
    wingScale,
    tailScale,
    parts: byEl,
    byIndex,
    groups: {
      head: headAll.length ? { pivot: headPivot, items: headAll.map(x => x.el) } : null,
      ears: earClusters.map((ec, idx) => ({ id: `ear-${idx}`, pivot: ec.pivot, items: ec.items.map(x => x.el) })),
      tail: tailGroup ? { pivot: tailGroup.pivot, items: tailGroup.items.map(x => x.el) } : null,
      wings: wingClusters.map(wc => ({ id: wc.id, pivot: wc.pivot, items: wc.items.map(x => x.el) })),
      legs: items.filter(x => x.role === "leg").map(x => x.el),
      body: finalBodyItems.map(x => x.el),
    },
    bounds: allBox,
    center: allCenter,
  };

  // Store element-independent rig geometry so subsequent pages reuse pivots in <0.1ms
  const elToIdx = new Map(items.map(it => [it.el, it.idx]));
  if (RIG_GEOM_CACHE.size >= 128) RIG_GEOM_CACHE.delete(RIG_GEOM_CACHE.keys().next().value);
  RIG_GEOM_CACHE.set(sig, {
    facing,
    headDroopScale,
    headScale,
    wingScale,
    tailScale,
    bounds: allBox,
    center: allCenter,
    entries: byIndex.map(info => ({
      role: info.role,
      pivot: info.pivot,
      parentPivot: info.parentPivot,
      groupId: info.groupId,
      clusterIdx: info.cluster.map(el => elToIdx.get(el) ?? 0),
      earIndex: info.earIndex,
    })),
    headGroup: headAll.length ? { pivot: headPivot, idx: headAll.map(x => x.idx) } : null,
    earGroups: earClusters.map((ec, idx) => ({ id: `ear-${idx}`, pivot: ec.pivot, idx: ec.items.map(x => x.idx) })),
    tailGroup: tailGroup ? { pivot: tailGroup.pivot, idx: tailGroup.items.map(x => x.idx) } : null,
    wingGroups: wingClusters.map(wc => ({ id: wc.id, pivot: wc.pivot, idx: wc.items.map(x => x.idx) })),
    legIdx: items.filter(x => x.role === "leg").map(x => x.idx),
    bodyIdx: finalBodyItems.map(x => x.idx),
  });

  RIGS.set(svg, rig);
  return rig;
}

/** Prewarm and cache the geometric rig for a paperize() card ahead of posing. */
export function prewarmRig(card) {
  return pivots(card);
}

function buildTransform(info, localDeg, parentDeg) {
  const local = clamp(localDeg);
  if (info.parentPivot) {
    const parent = clamp(parentDeg);
    const dx = info.parentPivot.x - info.pivot.x;
    const dy = info.parentPivot.y - info.pivot.y;
    return `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) rotate(${parent.toFixed(2)}deg) translate(${(-dx).toFixed(2)}px, ${(-dy).toFixed(2)}px) rotate(${local.toFixed(2)}deg)`;
  }
  return `rotate(${local.toFixed(2)}deg)`;
}

/**
 * Apply a mood pose ("calm" | "happy" | "scared" | "brave" | "sleepy" | null) to a paperize() card.
 * Missing parts are skipped silently; never throws. `pose(card, null)` resets smoothly to 0 deg.
 */
export function pose(card, mood, { animate = true } = {}) {
  const svg = card?.svg || card;
  if (!svg || typeof svg.querySelectorAll !== "function") return null;
  const rig = pivots(card);
  const key = mood ? String(mood).toLowerCase().trim() : null;
  const preset = key && MOODS[key] ? MOODS[key] : { head: 0, ear: [0, 0], tail: 0, wing: 0 };
  const f = rig.facing;

  const rawHead = (preset.head || 0) * (rig.headScale ?? 1);
  const scaledHead = rawHead > 0 ? rawHead * (rig.headDroopScale ?? 1) : rawHead;
  const headDeg = clamp(scaledHead * f);
  const tailDeg = clamp((preset.tail || 0) * (rig.tailScale ?? 1) * f);
  const wingDeg = clamp((preset.wing || 0) * (rig.wingScale ?? 1) * f);
  const earArr = Array.isArray(preset.ear) ? preset.ear : [preset.ear || 0, preset.ear || 0];

  for (const info of rig.byIndex) {
    let localDeg = 0;
    let parentDeg = 0;

    if (info.role === "head" || info.role === "head-child") {
      localDeg = headDeg;
    } else if (info.role === "ear") {
      parentDeg = headDeg;
      const rawEar = earArr[Math.min(info.earIndex, earArr.length - 1)] || 0;
      localDeg = clamp(rawEar * f);
    } else if (info.role === "tail") {
      localDeg = tailDeg;
    } else if (info.role === "wing") {
      localDeg = wingDeg;
    } else {
      continue;
    }

    info.localDeg = localDeg;
    info.el.style.transition = animate ? SPRING : "none";
    info.el.style.transform = buildTransform(info, localDeg, parentDeg);
  }

  svg.dataset.mood = key || "";
  return rig;
}

/**
 * Part-type-specific tap reaction returning a Web Animations API keyframe spec:
 * { kind, keyframes, options } — apply via `el.animate(spec.keyframes, spec.options)`.
 * Uses `composite: "add"` so wiggles layer cleanly on top of any active pose!
 */
export function wiggleFor(partName = "") {
  const role = classify(partName);
  if (role === "tail") {
    return {
      kind: "tail",
      keyframes: [
        { transform: "rotate(0deg)" },
        { transform: "rotate(14deg)", offset: 0.18 },
        { transform: "rotate(-11deg)", offset: 0.42 },
        { transform: "rotate(8deg)", offset: 0.66 },
        { transform: "rotate(-4deg)", offset: 0.84 },
        { transform: "rotate(0deg)" },
      ],
      options: { duration: 700, easing: "cubic-bezier(0.32, 1.3, 0.48, 1)", composite: "add" },
    };
  }
  if (role === "ear") {
    return {
      kind: "ear",
      keyframes: [
        { transform: "rotate(0deg)" },
        { transform: "rotate(-14deg)", offset: 0.2 },
        { transform: "rotate(6deg)", offset: 0.48 },
        { transform: "rotate(-8deg)", offset: 0.72 },
        { transform: "rotate(2deg)", offset: 0.88 },
        { transform: "rotate(0deg)" },
      ],
      options: { duration: 480, easing: "cubic-bezier(0.25, 1.4, 0.4, 1)", composite: "add" },
    };
  }
  if (role === "head" || role === "face" || role === "neck" || role === "headgear") {
    return {
      kind: "head",
      keyframes: [
        { transform: "rotate(0deg)" },
        { transform: "rotate(-9deg)", offset: 0.25 },
        { transform: "rotate(-7deg)", offset: 0.48 },
        { transform: "rotate(4deg)", offset: 0.75 },
        { transform: "rotate(0deg)" },
      ],
      options: { duration: 680, easing: "cubic-bezier(0.3, 1.35, 0.5, 1)", composite: "add" },
    };
  }
  if (role === "wing") {
    return {
      kind: "wing",
      keyframes: [
        { transform: "rotate(0deg)" },
        { transform: "rotate(15deg)", offset: 0.22 },
        { transform: "rotate(-3deg)", offset: 0.46 },
        { transform: "rotate(11deg)", offset: 0.7 },
        { transform: "rotate(-2deg)", offset: 0.88 },
        { transform: "rotate(0deg)" },
      ],
      options: { duration: 640, easing: "cubic-bezier(0.3, 1.4, 0.5, 1)", composite: "add" },
    };
  }
  if (role === "leg") {
    return {
      kind: "leg",
      keyframes: [
        { transform: "rotate(0deg)" },
        { transform: "rotate(-8deg)", offset: 0.25 },
        { transform: "rotate(5deg)", offset: 0.58 },
        { transform: "rotate(-2deg)", offset: 0.82 },
        { transform: "rotate(0deg)" },
      ],
      options: { duration: 500, easing: "cubic-bezier(0.3, 1.4, 0.5, 1)", composite: "add" },
    };
  }
  return {
    kind: "generic",
    keyframes: [
      { transform: "rotate(0deg) scale(1, 1)" },
      { transform: "rotate(6deg) scale(1.05, 0.96)", offset: 0.22 },
      { transform: "rotate(-4.5deg) scale(0.98, 1.03)", offset: 0.52 },
      { transform: "rotate(2deg) scale(1.01, 0.99)", offset: 0.78 },
      { transform: "rotate(0deg) scale(1, 1)" },
    ],
    options: { duration: 600, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)", composite: "add" },
  };
}

/**
 * Convenience helper: wiggle a tapped part AND its coupled cluster (e.g., tail + tail tip,
 * ear rim + inner ear, or head + eyes + nose + ears) around their geometric pivot.
 */
export function wiggle(card, partEl) {
  if (!partEl) return [];
  const rig = card ? pivots(card) : null;
  const info = rig?.parts.get(partEl);
  const spec = wiggleFor(partEl.dataset?.part || "");
  if (!info) return [partEl.animate(spec.keyframes, spec.options)];

  // Flip sign for left-facing characters so directional wiggles (tail up, wing up, ear back) match facing
  const flip = rig.facing < 0;
  const keyframes = flip
    ? spec.keyframes.map(k => ({ ...k, transform: k.transform.replace(/rotate\(([-\d.]+)deg\)/g, (_, n) => `rotate(${-parseFloat(n)}deg)`) }))
    : spec.keyframes;

  // If tapping a head part, wiggle every head-group member around the shared head pivot
  if (info.groupId === "head" && rig.groups.head) {
    const H = rig.groups.head.pivot;
    return rig.groups.head.items.map(el => {
      const m = rig.parts.get(el);
      if (!m || !m.parentPivot) return el.animate(keyframes, spec.options);
      // Child of head (ears): rotate offset by -localDeg so R(localDeg) * T(d') * R(w) * T(-d') = T(d) * R(w) * T(-d) * R(localDeg)
      const rad = -((m.localDeg || 0) * Math.PI) / 180;
      const ox = H.x - m.pivot.x, oy = H.y - m.pivot.y;
      const dx = ox * Math.cos(rad) - oy * Math.sin(rad);
      const dy = ox * Math.sin(rad) + oy * Math.cos(rad);
      const childKf = keyframes.map(k => ({
        ...k,
        transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) ${k.transform} translate(${(-dx).toFixed(2)}px, ${(-dy).toFixed(2)}px)`,
      }));
      return el.animate(childKf, spec.options);
    });
  }
  return info.cluster.map(el => el.animate(keyframes, spec.options));
}

function idleFrac(seed, salt) {
  const x = Math.sin(seed * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Stop any continuous GPU-composited idle micro-motion animations on a card.
 */
export function stopIdleLife(card) {
  const svg = card?.svg || card;
  if (!svg) return;
  const handle = IDLE_ANIMS.get(svg);
  if (handle) {
    for (let i = 0; i < handle.animations.length; i++) {
      try { handle.animations[i].cancel(); } catch {}
    }
    handle.animations.length = 0;
    IDLE_ANIMS.delete(svg);
  }
  if (typeof svg.getAnimations === "function") {
    const leftover = svg.getAnimations({ subtree: true });
    for (let i = 0; i < leftover.length; i++) {
      const a = leftover[i];
      if (a.id && a.id.startsWith("pt-idle-")) {
        try { a.cancel(); } catch {}
      }
    }
  }
  if (svg.dataset) delete svg.dataset.idleLife;
}

/**
 * Start whisper-gentle, GPU-composited continuous living micro-motion on a character's
 * geometric tail, ears, and wings using additive WAAPI animations (0 JS rAF loop, 60 FPS).
 * Composes cleanly on top of pose() and wiggle(), respects prefers-reduced-motion, and
 * deduplicates per SVG element.
 */
export function startIdleLife(card) {
  const svg = card?.svg || card;
  const noop = { animations: [], stop() {} };
  if (!svg || typeof svg.querySelectorAll !== "function" || !svg.isConnected) return noop;
  if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return noop;
  }
  const existing = IDLE_ANIMS.get(svg);
  if (existing) return existing;

  const rig = pivots(card);
  const f = rig.facing || 1;
  const seed = (rig.bounds?.width || 100) * 0.13 + (rig.bounds?.height || 100) * 0.29 + (rig.byIndex?.length || 1) * 7.3;
  const animations = [];

  const attachGroup = (items, keyframes, options, id) => {
    for (const el of items) {
      if (!el || typeof el.animate !== "function") continue;
      const anim = el.animate(keyframes, options);
      anim.id = id;
      animations.push(anim);
    }
  };

  // Tail: soft rhythmic sway (±3.5°, ~3.85–4.55 s) around geometric tail root
  if (rig.groups?.tail?.items?.length) {
    const dur = Math.round(3850 + idleFrac(seed, 1) * 700);
    const tailKf = [
      { transform: "rotate(0deg)", offset: 0, easing: "cubic-bezier(0.39, 0.575, 0.565, 1)" },
      { transform: `rotate(${(3.5 * f).toFixed(2)}deg)`, offset: 0.25, easing: "cubic-bezier(0.37, 0, 0.63, 1)" },
      { transform: `rotate(${(-3.5 * f).toFixed(2)}deg)`, offset: 0.75, easing: "cubic-bezier(0.47, 0, 0.745, 0.715)" },
      { transform: "rotate(0deg)", offset: 1 },
    ];
    attachGroup(
      rig.groups.tail.items,
      tailKf,
      { duration: dur, iterations: Infinity, composite: "add" },
      "pt-idle-tail",
    );
  }

  // Ears: gentle independent staggered perk/twitch (±2.5°, ~5.2–6.8 s) around each ear root
  if (rig.groups?.ears?.length) {
    rig.groups.ears.forEach((eg, idx) => {
      if (!eg.items?.length) return;
      const dur = Math.round(5200 + (idx % 2) * 780 + idleFrac(seed, 3 + idx) * 780);
      // Negative delay stays within the calm 0..0.46 rest window so t=0 starts seamlessly at 0deg
      const delay = idx === 0
        ? -Math.round(dur * (0.06 + idleFrac(seed, 11) * 0.14))
        : -Math.round(dur * (0.28 + idleFrac(seed, 12 + idx) * 0.15));
      const amp = 2.5 * f * (idx === 0 ? 0.92 : 1);
      const earKf = [
        { transform: "rotate(0deg)", offset: 0, easing: "ease-in-out" },
        { transform: "rotate(0deg)", offset: 0.48, easing: "cubic-bezier(0.28, 1.12, 0.44, 1)" },
        { transform: `rotate(${amp.toFixed(2)}deg)`, offset: 0.60, easing: "ease-in-out" },
        { transform: `rotate(${(-amp * 0.72).toFixed(2)}deg)`, offset: 0.74, easing: "ease-in-out" },
        { transform: `rotate(${(amp * 0.36).toFixed(2)}deg)`, offset: 0.86, easing: "ease-in-out" },
        { transform: "rotate(0deg)", offset: 1 },
      ];
      attachGroup(
        eg.items,
        earKf,
        { duration: dur, delay, iterations: Infinity, composite: "add" },
        `pt-idle-ear-${idx}`,
      );
    });
  }

  // Wings: soft breathing flutter (±2.6°, ~4.2–4.7 s) around each wing's shoulder pivot
  if (rig.groups?.wings?.length) {
    rig.groups.wings.forEach((wg, idx) => {
      if (!wg.items?.length) return;
      const dur = Math.round(4180 + (idx % 2) * 240 + idleFrac(seed, 21 + idx) * 280);
      const delay = idx === 0 ? 0 : -Math.round(dur * 0.12);
      const wingKf = [
        { transform: "rotate(0deg)", offset: 0, easing: "cubic-bezier(0.39, 0.575, 0.565, 1)" },
        { transform: `rotate(${(2.6 * f).toFixed(2)}deg)`, offset: 0.25, easing: "cubic-bezier(0.37, 0, 0.63, 1)" },
        { transform: `rotate(${(-2.4 * f).toFixed(2)}deg)`, offset: 0.75, easing: "cubic-bezier(0.47, 0, 0.745, 0.715)" },
        { transform: "rotate(0deg)", offset: 1 },
      ];
      attachGroup(
        wg.items,
        wingKf,
        { duration: dur, delay, iterations: Infinity, composite: "add" },
        `pt-idle-wing-${idx}`,
      );
    });
  }

  const handle = {
    animations,
    stop: () => stopIdleLife(svg),
  };
  IDLE_ANIMS.set(svg, handle);
  if (svg.dataset) svg.dataset.idleLife = "1";
  return handle;
}
