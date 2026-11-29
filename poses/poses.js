// Paper Tales pose engine: geometric pivot derivation, hierarchical mood poses, and part-specific wiggles.
// Works on any paperize() card ({ svg, parts }) without altering DOM order, paint order, or recolour compatibility.

const MAX_DEG = 15;
const SPRING = "transform 0.65s cubic-bezier(0.28, 1.42, 0.45, 1)";
const RIGS = new WeakMap();

const RE = {
  ear: /\bear(?:s|\b)/i,
  tail: /(?:^|[\s_-]|under)tails?\b|\bplume\b/i,
  wing: /\b(?:wing|wings|pinion)\b/i,
  head: /\b(?:head|skull|cranium)\b/i,
  neck: /\bneck\b/i,
  face: /\b(?:eye|eyes|pupil|iris|brow|eyebrow|lash|highlight|reflection|nose|snout|muzzle|mouth|beak|bill|cheek|chin|whisker|tongue|teeth|facial|face|jaw|lip|patch|mask|glasses|spectacles)\b/i,
  headgear: /\b(?:crown|hat|cap|beanie|bow|pom|brim|horn|antler|comb|crest|mane|hair|headband)\b/i,
  collar: /\b(?:scarf|collar|necklace|tie|bowtie|kerchief)\b/i,
  leg: /\b(?:leg|foreleg|hindleg|arm|paw|foot|feet|hoof|talon|claw|flipper|fin)\b/i,
  body: /\b(?:body|torso|belly|chest|back|shoulder|coat|shirt|vest|dress|shell|quill\s*back)\b/i,
};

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
  if (RE.tail.test(n)) return "tail";
  if (RE.wing.test(n)) return "wing";
  if (RE.face.test(n)) return "face";
  if (RE.head.test(n)) return "head";
  if (RE.neck.test(n)) return "neck";
  if (RE.headgear.test(n)) return "headgear";
  if (RE.collar.test(n)) return "collar";
  if (RE.leg.test(n)) return "leg";
  if (RE.body.test(n)) return "body";
  return "other";
}

function samplePart(el, box, totalSamples = 48) {
  const shapes = [...el.querySelectorAll("path,circle,ellipse,rect,polygon,polyline")];
  const lens = shapes.map(s => { try { return typeof s.getTotalLength === "function" ? s.getTotalLength() : 0; } catch { return 0; } });
  const sum = lens.reduce((a, b) => a + b, 0);
  const pts = [];
  if (sum > 0) {
    shapes.forEach((s, i) => {
      if (lens[i] <= 0) return;
      const n = Math.max(12, Math.round((lens[i] / sum) * totalSamples));
      for (let k = 0; k < n; k++) {
        try { const p = s.getPointAtLength((k / n) * lens[i]); pts.push([p.x, p.y]); } catch {}
      }
    });
  }
  if (!pts.length) {
    const { x, y, width: w, height: h } = box;
    for (let i = 0; i < 8; i++) {
      const t = i / 8;
      pts.push([x + w * t, y], [x + w, y + h * t], [x + w * (1 - t), y + h], [x, y + h * (1 - t)]);
    }
  }
  return pts;
}

const centroid = pts => {
  let sx = 0, sy = 0;
  for (const [x, y] of pts) { sx += x; sy += y; }
  return { x: sx / pts.length, y: sy / pts.length };
};

const boxCenter = b => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

function unionBox(items) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const it of items) {
    const b = it.box;
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
  }
  return { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) };
}

function intersectArea(a, b, pad = 0) {
  const w = Math.min(a.x + a.width + pad, b.x + b.width + pad) - Math.max(a.x - pad, b.x - pad);
  const h = Math.min(a.y + a.height + pad, b.y + b.height + pad) - Math.max(a.y - pad, b.y - pad);
  return w > 0 && h > 0 ? w * h : 0;
}

function minDistBetween(ptsA, ptsB) {
  let best = Infinity;
  for (let i = 0; i < ptsA.length; i++) {
    const ax = ptsA[i][0], ay = ptsA[i][1];
    for (let j = 0; j < ptsB.length; j++) {
      const dx = ax - ptsB[j][0], dy = ay - ptsB[j][1];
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
  const dists = new Float64Array(ptsA.length);
  let minD2 = Infinity;
  for (let i = 0; i < ptsA.length; i++) {
    const ax = ptsA[i][0], ay = ptsA[i][1];
    let best = Infinity;
    for (let j = 0; j < ptsB.length; j++) {
      const dx = ax - ptsB[j][0], dy = ay - ptsB[j][1];
      const d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    dists[i] = best;
    if (best < minD2) minD2 = best;
  }
  const tol = Math.max(12, diagA * 0.14);
  const thresh = (Math.sqrt(minD2) + tol) ** 2;
  let zone = [];
  for (let i = 0; i < ptsA.length; i++) if (dists[i] <= thresh) zone.push(ptsA[i]);
  if (!zone.length) zone = ptsA;
  if (topFraction < 1 && zone.length > 3) {
    zone = [...zone].sort((a, b) => a[1] - b[1]).slice(0, Math.max(3, Math.ceil(zone.length * topFraction)));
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
        if (intersectArea(cur.box, other.box, 0) > 0 || minDistBetween(cur.pts, other.pts) <= maxGap) {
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

function collectParts(card) {
  const svg = card?.svg || card;
  if (!svg || typeof svg.querySelectorAll !== "function") return { svg: null, items: [] };
  const raw = Array.isArray(card?.parts) && card.parts.length
    ? card.parts.filter(p => p.el && svg.contains(p.el))
    : [...svg.querySelectorAll(".part")].map(el => ({ name: el.dataset.part || "part", el }));
  const items = raw.map(p => {
    let box = p.box;
    if (!box) { try { box = p.el.getBBox(); } catch { box = { x: 0, y: 0, width: 0, height: 0 }; } }
    const pts = samplePart(p.el, box);
    return {
      name: p.name || p.el.dataset.part || "part",
      el: p.el,
      box,
      area: box.width * box.height,
      pts,
      center: centroid(pts),
      role: classify(p.name || p.el.dataset.part || ""),
    };
  });
  return { svg, items };
}

/**
 * Derive geometric attachment pivots and part hierarchy for a paperize() card.
 * Cached per card SVG; applies transform-box and transform-origin on each part group.
 */
export function pivots(card) {
  const svg = card?.svg || card;
  if (!svg) return { facing: 1, parts: new Map(), byIndex: [], groups: {} };
  if (RIGS.has(svg)) return RIGS.get(svg);

  const { items } = collectParts(card);
  if (!items.length) {
    const empty = { facing: 1, parts: new Map(), byIndex: [], groups: { head: null, ears: [], tail: null, wings: [], legs: [], body: [] } };
    RIGS.set(svg, empty);
    return empty;
  }

  ensureFilterHeadroom(svg);
  const allBox = unionBox(items);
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
  const headSet = new Set([...headSeeds, ...earItems]);

  // Include `neck` in head assembly when it sits in the upper head zone (e.g. nape above collar)
  if (headSeeds.length) {
    const seedBox = unionBox(headSeeds);
    for (const it of items) {
      if (it.role === "neck" && it.center.y <= seedBox.y + seedBox.height * 1.05) {
        headSet.add(it);
      }
    }
    // Geometric containment catch-all: headgear or small unnamed/other parts overlapping the head
    const headZone = unionBox([...headSet]);
    for (const it of items) {
      if (headSet.has(it)) continue;
      if (["body", "collar", "tail", "wing", "leg"].includes(it.role)) continue;
      const ov = intersectArea(it.box, headZone, 4);
      const frac = it.area > 0 ? ov / it.area : 0;
      if (it.role === "headgear" ? frac > 0.15 || minDistBetween(it.pts, headSeeds.flatMap(h => h.pts)) < cardDiag * 0.05 : frac >= 0.6 && it.area < headZone.width * headZone.height * 0.5) {
        headSet.add(it);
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
  if (headAll.length) {
    const structHead = headCore.filter(it => it.role === "head" || it.role === "neck" || /\bmuzzle\b/i.test(it.name));
    const headCoreList = structHead.length ? structHead : (headCore.length ? headCore : headAll);
    const headCorePts = headCoreList.flatMap(it => it.pts);
    const wingBorder = items.filter(it => it.role === "wing" && intersectArea(it.box, headBox, 12) > 0);
    const anchorPool = [...collarItems, ...bodyItems, ...wingBorder].filter(it => !headSet.has(it));
    const fallbackPool = items.filter(it => !headSet.has(it) && it.role !== "tail");
    const anchors = anchorPool.length ? anchorPool : fallbackPool;
    const hDiag = Math.hypot(headBox.width, headBox.height);
    if (anchors.length) {
      const anchorPts = anchors.flatMap(it => it.pts);
      headPivot = contactPivot(headCorePts, anchorPts, { diagA: hDiag });
      // Neckless/round bodies whose head sits flush across the back/wing (e.g. perched owl) have
      // a trailing back-of-head cape; damp downward droop and opposing wing tuck so no scissor gap opens.
      const backOverhang = facing > 0 ? headPivot.x - headBox.x : (headBox.x + headBox.width) - headPivot.x;
      if (!collarItems.length && wingBorder.length && backOverhang > headBox.width * 0.2) {
        headDroopScale = 0.42;
      }
    } else {
      headPivot = { x: headBox.x + headBox.width / 2, y: headBox.y + headBox.height * 0.85 };
    }
  }

  // 4. Ear Sub-Clusters (separate left/right or back/front ears, each attached to headCore)
  // Strict overlap or tiny gap (<= 4 SVG units) keeps closely spaced ears separate while grouping rim + inner + tuft.
  const earClustersRaw = clusterByProximity(earItems, 4);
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
  let tailGroup = null;
  if (tailItems.length) {
    const tailBox = unionBox(tailItems);
    const tailPts = tailItems.flatMap(it => it.pts);
    const tailAnchors = items.filter(it => it.role !== "tail" && !headSet.has(it));
    const pivot = tailAnchors.length
      ? contactPivot(tailPts, tailAnchors.flatMap(it => it.pts), { diagA: Math.hypot(tailBox.width, tailBox.height) })
      : { x: tailBox.x + (facing > 0 ? tailBox.width : 0), y: tailBox.y + tailBox.height / 2 };
    tailGroup = { items: tailItems, box: tailBox, pivot };
  }

  // 6. Wing Cluster(s) (each wing pivots around its upper shoulder seam with body)
  const wingItems = items.filter(it => it.role === "wing");
  const wingClustersRaw = clusterByProximity(wingItems, Math.max(12, cardDiag * 0.02));
  const wingAnchors = items.filter(it => it.role === "body" || it.role === "collar" || it.role === "head");
  const wingAnchorPts = (wingAnchors.length ? wingAnchors : items.filter(it => it.role !== "wing")).flatMap(it => it.pts);
  const wingClusters = wingClustersRaw.map((comp, idx) => {
    const box = unionBox(comp);
    const pts = comp.flatMap(it => it.pts);
    const pivot = wingAnchorPts.length
      ? contactPivot(pts, wingAnchorPts, { diagA: Math.hypot(box.width, box.height), topFraction: 0.35 })
      : { x: box.x + box.width / 2, y: box.y + box.height * 0.2 };
    return { id: `wing-${idx}`, items: comp, box, pivot };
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
    parts: byEl,
    byIndex,
    groups: {
      head: headAll.length ? { pivot: headPivot, items: headAll.map(x => x.el) } : null,
      ears: earClusters.map((ec, idx) => ({ id: `ear-${idx}`, pivot: ec.pivot, items: ec.items.map(x => x.el) })),
      tail: tailGroup ? { pivot: tailGroup.pivot, items: tailGroup.items.map(x => x.el) } : null,
      wings: wingClusters.map(wc => ({ id: wc.id, pivot: wc.pivot, items: wc.items.map(x => x.el) })),
      legs: items.filter(x => x.role === "leg").map(x => x.el),
      body: bodyItems.map(x => x.el),
    },
    bounds: allBox,
    center: allCenter,
  };
  RIGS.set(svg, rig);
  return rig;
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

  const rawHead = preset.head || 0;
  const scaledHead = rawHead > 0 ? rawHead * (rig.headDroopScale ?? 1) : rawHead;
  const headDeg = clamp(scaledHead * f);
  const tailDeg = clamp((preset.tail || 0) * f);
  const wingDeg = clamp((preset.wing || 0) * f);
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
