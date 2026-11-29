// paperize: turns a raw F13 SVG (flat fills, one named part per <g>) into a fast, crisp Paper Tales card.
// Zero-filter vector die-cut pipeline: cached parse + batched single-layout bbox measurement
// → cached Lab palette harmonisation → live GPU-composited <use> cotton cardstock border & cut rim.

export const PALETTES = {
  forest: [
    "#fcf5e5", "#f3e4c3", "#e8c88d", "#d4b072", // cream paper, parchment, warm straw
    "#e0893f", "#c8632f", "#a3412c", "#7d2f27", // fox russet → berry brick
    "#deab43", "#b98a3a", "#94682d",            // honey mustard, ochre
    "#9fb36a", "#6f8f4e", "#44694c", "#2d4939", // sage → deep pine
    "#b0ced4", "#6f9fb0", "#41687a",            // mist sky → river slate
    "#b37f53", "#835a3c", "#5a3e2c", "#3b2a22", // chestnut → bark
    "#e5a49a", "#2a211d",                       // woodland rose, warm ink
  ],
  desert: [
    "#fdf6e6", "#f5e3be", "#ebd09c", "#deb577", // warm parchment sand
    "#d99543", "#c87436", "#b65232", "#8a3625", // golden ochre → terracotta
    "#f2a96b", "#e67e55", "#c94648", "#8f2732", // apricot sunset → crimson rose
    "#e8c85e", "#cfa33e",                       // starlight gold
    "#9bb07b", "#6e8656", "#4b6142",            // sage baobab
    "#6b84b4", "#3d5587", "#233663", "#162242", // twilight cobalt → night sky
    "#9c6f4a", "#62432e", "#2b1f24",            // canyon clay, ink
  ],
  wonderland: [
    "#fdf7ee", "#f5e7d8", "#edd6c5",            // porcelain cream
    "#f4a9ba", "#e56b8b", "#e03547", "#c42238", "#8f192f", // blush rose → bright crimson red
    "#9cd4cc", "#57a8a3", "#2e7577", "#1e4f57", // tea-party teal
    "#c9b2df", "#9676ba", "#694790", "#412a63", // lavender → plum velvet
    "#f4cf65", "#dfa938",                       // buttercup gold
    "#82c75a", "#4da852", "#2f8545", "#1c5e35", // lush leaf → vibrant emerald hedge
    "#9e7154", "#5c3e30", "#291c29",            // walnut, ink
  ],
  winter: [
    "#fcfaf5", "#eef4fa", "#d9e7f4", "#b8d2ea", // frost white → glacial ice
    "#8eb4d6", "#5e89b3", "#3a608a", "#223b5e", // ice blue → winter twilight
    "#9aa9bc", "#6e7e94", "#49576b",            // silver-slate
    "#577c75", "#355854", "#1d3839", "#132629", // frosted → midnight spruce
    "#f5cf72", "#e2a642", "#c47d2a",            // warm lantern gold
    "#d45550", "#a63132", "#751f24",            // berry scarf red
    "#cbbfe0", "#9c8eb8", "#23293a",            // soft snow-lavender, ink
  ],
  ocean: [
    "#fdf7e8", "#f4e7cb", "#e5cfa4",            // sunlit cream, warm sailcloth
    "#a8dfd4", "#64c1b7", "#369492", "#20686c", // seafoam turquoise
    "#88c4e0", "#4794bf", "#296994", "#184166", // lagoon cerulean → deep navy
    "#f4a28c", "#e4725e", "#c24c3e",            // coral pink → reef red
    "#f2c95d", "#d89f34",                       // sunlit gold
    "#c69c72", "#976d49", "#654731",            // driftwood tan → ship timber
    "#7eb06e", "#497b4c", "#14273b",            // palm frond, abyss ink
  ],
  meadow: [
    "#fef8e6", "#f7ebc8", "#eed89b",            // warm buttercream
    "#f1c754", "#daa132", "#b77c24",            // honey gold
    "#b8d47b", "#89b555", "#5c8c3d", "#39612b", // spring clover → sage hill
    "#b5d7ea", "#7db4d6", "#4c86ad",            // sky powder blue
    "#e6906c", "#cb6646", "#9d452e",            // cottage terracotta
    "#c5a0d9", "#946bb5", "#654487",            // wildflower violet
    "#e9a9b3", "#a87b53", "#6d4d34", "#33251e", // blossom pink, timber, ink
  ],
  starlight: [
    "#f8f4e4", "#eae0c4", "#d4c39c",            // moonlight ivory
    "#9fb4d8", "#6d88ba", "#445d92", "#273968", // twilight indigo
    "#1a2548", "#121833",                       // velvet navy
    "#f5d272", "#e4ab45", "#c28028",            // starlight amber → firefly gold
    "#8ac2be", "#539496", "#31646c",            // misty teal
    "#d7a1b3", "#aa6d88", "#744464", "#472947", // soft rose-plum
    "#b49ed6", "#7a66a3", "#8c684b", "#20192b", // stardust violet, wood, ink
  ],
};

const PROTECT = /eye|pupil|iris|face|head|nose|mouth|lip|smile|whisker|highlight|brow|cheek|tongue|teeth|lash|nostril|beak|bill|button|clasp|buckle|jewel|gem|star|ribbon|bow|tie|shoelace|sole|cord|strap|rivet|collar|cuff|ear|hand|foot|paw|claw|toe/i;
const SEAM_SKIP = /eye|pupil|iris|highlight|brow|lash|nose|nostril|mouth|lip|teeth|tongue|cheek|whisker|rivet|clasp|button|shoelace|buckle|bead|sparkle|glint|dot|pupil/i;
const INTERIOR_STROKE_SKIP = /pupil|iris|highlight|glint|sparkle|freckle|nostril|dimple|lash|brow|blush/i;
const HOLE_SKIP = /tree|branch|foliage|leaf|canopy|bush|hedge|vine|arch|bridge|window|fence|gate|wheel|ladder|cage|basket handle|handle|frame|wreath|ring|portal|doorway/i;
const HEX_RE = /^#[0-9a-f]{3,6}$/i;
const SVGNS = "http://www.w3.org/2000/svg";

// ---------- colour (sRGB ↔ CIE Lab, D65) ----------
const hexToRgb = h => {
  const s = h.charCodeAt(0) === 35 ? h.slice(1) : h;
  if (s.length === 3) {
    const r = parseInt(s[0], 16), g = parseInt(s[1], 16), b = parseInt(s[2], 16);
    return [r * 17, g * 17, b * 17];
  }
  const n = parseInt(s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const clampByteHex = v => {
  const n = v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
  return (n < 16 ? "0" : "") + n.toString(16);
};
const rgbToHex = c => "#" + clampByteHex(c[0]) + clampByteHex(c[1]) + clampByteHex(c[2]);
const lin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const unlin = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
const finv = t => t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27);

const labCache = new Map();
export function hexToLab(hex) {
  let cached = labCache.get(hex);
  if (cached) return cached;
  const [r8, g8, b8] = hexToRgb(hex);
  const r = lin(r8), g = lin(g8), b = lin(b8);
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const fy = f(y);
  cached = [116 * fy - 16, 500 * (f(x) - fy), 200 * (fy - f(z))];
  if (labCache.size < 4096) labCache.set(hex, cached);
  return cached;
}

export function labToHex([L, a, b]) {
  const fy = (L + 16) / 116;
  const x = 0.95047 * finv(fy + a / 500);
  const y = finv(fy);
  const z = 1.08883 * finv(fy - b / 200);
  return "#" +
    clampByteHex(unlin(3.2406 * x - 1.5372 * y - 0.4986 * z)) +
    clampByteHex(unlin(-0.9689 * x + 1.8758 * y + 0.0415 * z)) +
    clampByteHex(unlin(0.0557 * x - 0.2040 * y + 1.0570 * z));
}

const paletteLabCache = new WeakMap();
const harmoniseCache = new WeakMap();
const paletteIdMap = new WeakMap();
let nextPaletteId = 1;

function getPaletteId(palArr) {
  let id = paletteIdMap.get(palArr);
  if (!id) {
    id = nextPaletteId++;
    paletteIdMap.set(palArr, id);
  }
  return id;
}

function getPaletteLabs(palette) {
  let labs = paletteLabCache.get(palette);
  if (!labs) {
    labs = palette.map(hexToLab);
    paletteLabCache.set(palette, labs);
  }
  return labs;
}

export function harmonise(hex, palette, t) {
  if (!t || !hex || hex === "none" || hex.charCodeAt(0) !== 35) return hex;
  const palArr = Array.isArray(palette) ? palette : (PALETTES[palette] || PALETTES.forest);
  let tMap = harmoniseCache.get(palArr);
  if (!tMap) { tMap = new Map(); harmoniseCache.set(palArr, tMap); }
  const key = `${t}|${hex}`;
  const hit = tMap.get(key);
  if (hit) return hit;

  const p = hexToLab(hex);
  const labs = getPaletteLabs(palArr);
  let best = labs[0], bd = Infinity;
  const p0 = p[0], p1 = p[1], p2 = p[2];
  for (let i = 0; i < labs.length; i++) {
    const q = labs[i];
    const d0 = p0 - q[0], d1 = p1 - q[1], d2 = p2 - q[2];
    const d = d0 * d0 + d1 * d1 + d2 * d2;
    if (d < bd) { bd = d; best = q; }
  }
  const out = labToHex([p0 + (best[0] - p0) * t, p1 + (best[1] - p1) * t, p2 + (best[2] - p2) * t]);
  if (tMap.size < 4096) tMap.set(key, out);
  return out;
}

// ---------- grain: subtle archival cotton texture made once ----------
let grainURL = null;
export function grain() {
  if (grainURL) return grainURL;
  const s = 256, c = document.createElement("canvas");
  c.width = c.height = s;
  const x = c.getContext("2d"), img = x.createImageData(s, s);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < s * s; i++) {
    const v = 255 - rnd() ** 3 * 28;
    const o = i * 4;
    img.data[o] = v;
    img.data[o + 1] = v - 1;
    img.data[o + 2] = v - 4;
    img.data[o + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  x.globalAlpha = 0.042;
  x.strokeStyle = "#7a6a55";
  x.lineWidth = 0.55;
  for (let i = 0; i < 48; i++) {
    const a = rnd() * 6.3, px = rnd() * s, py = rnd() * s, l = 4 + rnd() * 12;
    x.beginPath();
    x.moveTo(px, py);
    x.quadraticCurveTo(px + Math.cos(a + 1) * l / 2, py + Math.sin(a + 1) * l / 2, px + Math.cos(a) * l, py + Math.sin(a) * l);
    x.stroke();
  }
  return (grainURL = c.toDataURL());
}

// ---------- parse & batched geometry cache ----------
export function parseF13(svgText) {
  if (!/<svg[^>]*xmlns=/.test(svgText)) svgText = svgText.replace("<svg", `<svg xmlns="${SVGNS}"`);
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const parts = [];
  for (const g of doc.documentElement.children) {
    if (g.tagName !== "g") continue;
    const w = doc.createTreeWalker(g, NodeFilter.SHOW_COMMENT);
    const name = (w.nextNode()?.data || "part").trim();
    const shapes = [...g.querySelectorAll("path,rect,circle,ellipse,polygon,polyline")];
    if (shapes.length) parts.push({ name, shapes });
  }
  return parts;
}

const unionBoxes = bs => bs.reduce(
  (u, b) => ({
    x0: Math.min(u.x0, b.x),
    y0: Math.min(u.y0, b.y),
    x1: Math.max(u.x1, b.x + b.width),
    y1: Math.max(u.y1, b.y + b.height),
  }),
  { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
);

// Single persistent layout-isolated measurement host (never dirties document.body layout!)
let measureHost = null;
let measureSvg = null;
function getMeasureSvg() {
  if (measureSvg && measureSvg.isConnected) return measureSvg;
  measureHost = document.createElement("div");
  measureHost.setAttribute("aria-hidden", "true");
  Object.assign(measureHost.style, {
    position: "fixed",
    left: "-99999px",
    top: "0",
    width: "1024px",
    height: "1024px",
    visibility: "hidden",
    pointerEvents: "none",
    contain: "strict",
  });
  measureSvg = document.createElementNS(SVGNS, "svg");
  measureSvg.setAttribute("width", "1024");
  measureSvg.setAttribute("height", "1024");
  measureHost.append(measureSvg);
  document.body.append(measureHost);
  return measureSvg;
}

// Fast O(n) subpath scanner replacing expensive lookahead regex `.split(/(?=[Mm])/)`
function scanPathSubpaths(d, needFirst) {
  if (!d) return { count: 1, first: null };
  let count = 0;
  let firstStart = -1;
  let secondStart = -1;
  const len = d.length;
  for (let i = 0; i < len; i++) {
    const ch = d.charCodeAt(i);
    if (ch === 77 || ch === 109) { // 'M' or 'm'
      count++;
      if (count === 1) firstStart = i;
      else if (count === 2) secondStart = i;
      else break; // >= 3 is all we ever need to know
    }
  }
  if (count === 0) return { count: 1, first: null };
  let first = null;
  if (needFirst && count >= 2 && d.charCodeAt(firstStart) === 77) {
    first = d.slice(firstStart, secondStart);
  }
  return { count, first };
}

// Two-level LRU cache: Map<svgText, Map<optKey, GeomEntry>> avoids copying large svgText strings on every lookup
const geomCache = new Map();
let geomCacheEntries = 0;
const MAX_GEOM_CACHE = 120;

function getMeasuredGeometry(svgText, { omit, simplify, minArea }) {
  const optKey = `${omit ? omit.source : ""}|${simplify ? 1 : 0}|${minArea}`;
  let byOpt = geomCache.get(svgText);
  if (byOpt) {
    const hit = byOpt.get(optKey);
    if (hit) {
      // Touch LRU
      geomCache.delete(svgText);
      geomCache.set(svgText, byOpt);
      return hit;
    }
  }

  const rawParts = parseF13(svgText);
  const mSvg = getMeasureSvg();

  // Build all groups into a fragment off-DOM first, mount ONCE inside contain:strict host, read all getBBox() in 1 pass
  const frag = document.createDocumentFragment();
  const built = [];
  for (let i = 0; i < rawParts.length; i++) {
    const p = rawParts[i];
    if (omit && omit.test(p.name)) continue;
    const g = document.createElementNS(SVGNS, "g");
    const shapeMeta = [];
    const allowHole = !HOLE_SKIP.test(p.name);
    for (let j = 0; j < p.shapes.length; j++) {
      const el = document.importNode(p.shapes[j], true);
      const orig = el.getAttribute("fill") || "#000000";
      el.dataset.orig = orig;
      const curStroke = el.getAttribute("stroke");
      const hasStroke = Boolean(curStroke && curStroke !== "none");
      const opAttr = el.getAttribute("fill-opacity") ?? el.getAttribute("opacity");
      const op = opAttr !== null ? parseFloat(opAttr) : 1;
      const dAttr = el.tagName === "path" ? (el.getAttribute("d") || "") : "";
      const scan = dAttr ? scanPathSubpaths(dAttr, allowHole && orig !== "none") : { count: 1, first: null };
      shapeMeta.push({
        orig,
        hasStroke,
        seamCandidate: !hasStroke && op >= 0.95 && scan.count < 3,
        holeD: scan.first,
      });
      g.append(el);
    }
    frag.append(g);
    built.push({ name: p.name, g, shapeMeta, allowHole });
  }

  mSvg.replaceChildren(frag);
  const measured = new Array(built.length);
  for (let i = 0; i < built.length; i++) {
    const item = built[i];
    const b = item.g.getBBox();
    const box = { x: b.x, y: b.y, width: b.width, height: b.height };
    measured[i] = {
      name: item.name,
      template: item.g,
      shapeMeta: item.shapeMeta,
      allowHole: item.allowHole,
      skipSeamByName: SEAM_SKIP.test(item.name),
      box,
      area: box.width * box.height,
    };
  }
  mSvg.replaceChildren();

  let all = measured.length ? unionBoxes(measured.map(p => p.box)) : { x0: 0, y0: 0, x1: 100, y1: 100 };
  const totalArea = Math.max(1, (all.x1 - all.x0) * (all.y1 - all.y0));
  let dropped = 0;
  // Never drop tiny parts on characters/props (<= 140 parts) so eyes or details inside cutout paths never vanish
  const shouldSimplify = simplify && measured.length > 140;
  const kept = [];
  for (let i = 0; i < measured.length; i++) {
    const p = measured[i];
    const keep = !shouldSimplify || PROTECT.test(p.name) || p.area >= minArea * totalArea;
    if (keep) {
      // Mark strictly-interior micro-details (pupils, glints, nostrils, freckles) with stroke="none"
      // so <use class="cut-border"> skips expensive thick rounded-join stroking on them!
      if (p.area < totalArea * 0.004 && INTERIOR_STROKE_SKIP.test(p.name)) {
        const ch = p.template.children;
        for (let j = 0; j < ch.length; j++) {
          if (!p.shapeMeta[j].hasStroke) ch[j].setAttribute("stroke", "none");
        }
      }
      kept.push(p);
    } else {
      dropped++;
    }
  }
  all = kept.length ? unionBoxes(kept.map(p => p.box)) : { x0: 0, y0: 0, x1: 100, y1: 100 };

  const entry = {
    kept,
    dropped,
    total: measured.length,
    all,
    artTemplates: new Map(),
  };

  if (!byOpt) {
    byOpt = new Map();
    geomCache.set(svgText, byOpt);
  }
  byOpt.set(optKey, entry);
  geomCacheEntries++;
  while (geomCacheEntries > MAX_GEOM_CACHE && geomCache.size > 1) {
    const oldestKey = geomCache.keys().next().value;
    const oldestMap = geomCache.get(oldestKey);
    geomCacheEntries -= oldestMap.size;
    geomCache.delete(oldestKey);
  }
  return entry;
}

function buildArtTemplate(geom, palette, blend, hasBorder, seamPx, long) {
  const palId = getPaletteId(palette);
  const tplKey = `${palId}|${blend}|${hasBorder ? 1 : 0}|${seamPx}`;
  const hit = geom.artTemplates.get(tplKey);
  if (hit) return hit;

  const art = document.createElementNS(SVGNS, "g");
  art.classList.add("art");

  const kept = geom.kept;
  const minSeamDim = long * 0.022;
  for (let i = 0; i < kept.length; i++) {
    const item = kept[i];
    const g = item.template.cloneNode(true);
    g.classList.add("part");
    g.dataset.part = item.name;
    const skipSeam = item.skipSeamByName || Math.max(item.box.width, item.box.height) < minSeamDim;
    const allowHoleFill = hasBorder && item.allowHole;
    const metaList = item.shapeMeta;
    const children = [...g.children];
    for (let j = 0; j < children.length; j++) {
      const el = children[j];
      const sm = metaList[j];
      const orig = sm.orig;
      let finalFill = orig;
      if (orig !== "none" && blend > 0) {
        finalFill = harmonise(orig, palette, blend);
        el.setAttribute("fill", finalFill);
      }
      // Fill interior white-paper cutouts (eye sclera, catchlights, teeth, nose highlights)
      // behind compound paths so Chromium/Skia thick-stroke inversion never exposes background holes.
      if (allowHoleFill && sm.holeD) {
        const back = document.createElementNS(SVGNS, "path");
        back.setAttribute("class", "paper-backing-hole");
        back.setAttribute("d", sm.holeD);
        back.setAttribute("fill", "#fffdf6");
        back.setAttribute("stroke", "none");
        back.setAttribute("pointer-events", "none");
        g.insertBefore(back, el);
      }
      if (seamPx) {
        el.setAttribute("stroke", "#fcf6e8");
        el.setAttribute("stroke-width", seamPx);
        el.setAttribute("paint-order", "stroke");
      } else if (!skipSeam && sm.seamCandidate && HEX_RE.test(finalFill)) {
        el.dataset.seam = "1";
        el.style.setProperty("--seam-fill", finalFill);
      }
    }
    art.append(g);
  }

  if (geom.artTemplates.size >= 2) {
    geom.artTemplates.delete(geom.artTemplates.keys().next().value);
  }
  geom.artTemplates.set(tplKey, art);
  return art;
}

let uid = 0;
/**
 * @param svgText raw F13 svg
 * @param opts {displaySize, palette, blend, simplify, borderPx, minArea, seamPx, omit, fixedScale, sizeBy}
 * @returns {svg: SVGSVGElement, parts:[{name, el, box, area}], dropped, total, viewBox, scale, aspect, width, height, silhouetteURL}
 */
export function paperize(svgText, opts = {}) {
  const {
    displaySize = 300,
    palette: rawPalette = PALETTES.forest,
    blend = 0.5,
    simplify = true,
    borderPx = 7.0,
    minArea = 0.0007,
    seamPx = 0,
    omit = null,
    fixedScale = null,
    sizeBy = "long",
  } = opts;

  const palette = typeof rawPalette === "string"
    ? (PALETTES[rawPalette] || PALETTES.forest)
    : (rawPalette || PALETTES.forest);

  const geom = getMeasuredGeometry(svgText, { omit, simplify, minArea });
  const { kept, dropped, total, all } = geom;

  const id = ++uid;
  const artId = `pt-art-${id}`;
  const svg = document.createElementNS(SVGNS, "svg");
  svg.classList.add("paper-card");

  const w = Math.max(1, all.x1 - all.x0);
  const h = Math.max(1, all.y1 - all.y0);
  const long = Math.max(w, h);
  const rawScale = displaySize / (sizeBy === "area" ? Math.sqrt(w * h) : long);
  // Prevent ultra-tall/skinny props (streetlamp, lighthouse, grandfather-clock, beanstalk) from exploding vertically under area sizing
  const scale = fixedScale || (sizeBy === "area" ? Math.min(rawScale, (displaySize * 1.22) / long) : rawScale);
  const hasBorder = borderPx > 0;
  const r = hasBorder ? borderPx / scale : 0;
  const pad = r * 1.5;
  const vb = [all.x0 - pad, all.y0 - pad, w + 2 * pad, h + 2 * pad];
  svg.setAttribute("viewBox", vb.join(" "));

  // Single crisp GPU-composited <use class="cut-border"> cotton cardstock die-cut backing
  // (eliminating the redundant 2nd cut-rim <use> halves shadow DOM nodes, RecalcStyle & Skia stroke work!)
  if (hasBorder) {
    const borderUse = document.createElementNS(SVGNS, "use");
    borderUse.setAttribute("href", `#${artId}`);
    borderUse.setAttribute("class", "cut-border");
    borderUse.setAttribute("pointer-events", "none");
    borderUse.setAttribute("stroke", "#fcf6e8");
    borderUse.setAttribute("stroke-width", (2 * r).toFixed(2));
    borderUse.setAttribute("stroke-linejoin", "round");
    borderUse.setAttribute("stroke-linecap", "round");
    svg.append(borderUse);
  }

  const artWrap = document.createElementNS(SVGNS, "g");
  artWrap.classList.add("art-wrap");
  const seamW = Math.min(2.4, Math.max(0.85, long * 0.0042));
  artWrap.style.setProperty("--seam-w", seamW.toFixed(2));

  // Clone pre-harmonised, pre-backed <g class="art"> template in a single native DOM clone
  const art = buildArtTemplate(geom, palette, blend, hasBorder, seamPx, long).cloneNode(true);
  art.id = artId;

  const partEls = art.children;
  const parts = new Array(kept.length);
  for (let i = 0; i < kept.length; i++) {
    const item = kept[i];
    parts[i] = { name: item.name, el: partEls[i], box: item.box, area: item.area };
  }

  artWrap.append(art);
  svg.append(artWrap);

  return {
    svg,
    parts,
    dropped,
    total,
    viewBox: vb,
    scale,
    aspect: vb[2] / vb[3],
    width: vb[2] * scale,
    height: vb[3] * scale,
    silhouetteURL: "",
  };
}

/** Re-apply palette blending to a live card (for the blend slider). */
export function reblend(card, palette, t) {
  const pal = typeof palette === "string" ? (PALETTES[palette] || PALETTES.forest) : palette;
  card.svg.querySelectorAll(".part > *").forEach(el => {
    if (el.classList.contains("paper-backing-hole")) return;
    if (el.dataset.orig && el.dataset.orig !== "none" && !el.closest(".part").dataset.custom) {
      const col = harmonise(el.dataset.orig, pal, t);
      el.setAttribute("fill", col);
      if (el.dataset.seam) el.style.setProperty("--seam-fill", col);
    }
  });
}
