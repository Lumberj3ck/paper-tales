// paperize: turns a raw F13 SVG (flat fills, one named part per <g>) into a Paper Tales card.
// Steps: parse named parts → measure → simplify (keep faces) → harmonise toward the book palette
// → crop → die-cut cotton cardstock border + bevel highlight + cut edge + static grain via one SVG filter.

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

const PROTECT = /eye|pupil|iris|nose|mouth|whisker|highlight|brow|cheek|tongue|teeth|lash/i;
const SVGNS = "http://www.w3.org/2000/svg";

// ---------- colour (sRGB ↔ CIE Lab, D65) ----------
const hexToRgb = h => { h = h.replace("#", ""); if (h.length === 3) h = [...h].map(c => c + c).join(""); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbToHex = c => "#" + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const lin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const unlin = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
const finv = t => t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27);
export function hexToLab(hex) {
  const [r, g, b] = hexToRgb(hex).map(lin);
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, y = 0.2126 * r + 0.7152 * g + 0.0722 * b, z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
export function labToHex([L, a, b]) {
  const fy = (L + 16) / 116, x = 0.95047 * finv(fy + a / 500), y = finv(fy), z = 1.08883 * finv(fy - b / 200);
  return rgbToHex([3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.2040 * y + 1.0570 * z].map(unlin));
}

const paletteLabCache = new WeakMap();
function getPaletteLabs(palette) {
  let labs = paletteLabCache.get(palette);
  if (!labs) {
    labs = palette.map(hexToLab);
    paletteLabCache.set(palette, labs);
  }
  return labs;
}

export function harmonise(hex, palette, t) {
  if (!t || !hex || hex === "none" || !hex.startsWith("#")) return hex;
  const p = hexToLab(hex);
  const labs = Array.isArray(palette) ? getPaletteLabs(palette) : getPaletteLabs(PALETTES[palette] || PALETTES.forest);
  let best = labs[0], bd = Infinity;
  for (let i = 0; i < labs.length; i++) {
    const q = labs[i];
    const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
    if (d < bd) { bd = d; best = q; }
  }
  return labToHex([p[0] + (best[0] - p[0]) * t, p[1] + (best[1] - p[1]) * t, p[2] + (best[2] - p[2]) * t]);
}

// ---------- grain: one static texture, made once ----------
let grainURL = null;
export function grain() {
  if (grainURL) return grainURL;
  const s = 256, c = document.createElement("canvas"); c.width = c.height = s;
  const x = c.getContext("2d"), img = x.createImageData(s, s);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < s * s; i++) { const v = 255 - rnd() ** 3 * 44; img.data.set([v, v - 2, v - 6, 255], i * 4); }
  x.putImageData(img, 0, 0);
  x.globalAlpha = 0.068; x.strokeStyle = "#6b5a40"; x.lineWidth = 0.6; // fine cotton paper fibres
  for (let i = 0; i < 78; i++) {
    const a = rnd() * 6.3, px = rnd() * s, py = rnd() * s, l = 4 + rnd() * 14;
    x.beginPath();
    x.moveTo(px, py);
    x.quadraticCurveTo(px + Math.cos(a + 1) * l / 2, py + Math.sin(a + 1) * l / 2, px + Math.cos(a) * l, py + Math.sin(a) * l);
    x.stroke();
  }
  return (grainURL = c.toDataURL());
}

// ---------- parse ----------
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

let uid = 0;
/**
 * @param svgText raw F13 svg
 * @param opts {displaySize: px of the card's longest side, palette, blend 0..1, simplify bool, borderPx}
 * @returns {svg: SVGSVGElement, parts:[{name, el, base}], aspect, silhouetteURL}
 */
export function paperize(svgText, opts = {}) {
  const {
    displaySize = 300,
    palette: rawPalette = PALETTES.forest,
    blend = 0.5,
    simplify = true,
    borderPx = 7.5,
    minArea = 0.0007,
    seamPx = 0,
    omit = null,
    fixedScale = null,
    sizeBy = "long",
  } = opts;
  const palette = typeof rawPalette === "string" ? (PALETTES[rawPalette] || PALETTES.forest) : (rawPalette || PALETTES.forest);
  const id = ++uid;
  const svg = document.createElementNS(SVGNS, "svg");
  svg.classList.add("paper-card");
  const art = document.createElementNS(SVGNS, "g");
  art.classList.add("art");
  svg.append(art);
  // measure off-screen
  Object.assign(svg.style, { position: "absolute", left: "-99999px", top: "0", width: "1024px", height: "1024px" });
  document.body.append(svg);

  const parts = [];
  for (const p of parseF13(svgText)) {
    if (omit && omit.test(p.name)) continue; // strip scenery F13 added around a single object
    const g = document.createElementNS(SVGNS, "g");
    g.classList.add("part");
    g.dataset.part = p.name;
    for (const s of p.shapes) {
      const el = document.importNode(s, true);
      const orig = el.getAttribute("fill") || "#000000";
      el.dataset.orig = orig;
      if (orig !== "none") el.setAttribute("fill", harmonise(orig, palette, blend));
      if (seamPx) { el.setAttribute("stroke", "#fcf5e5"); el.setAttribute("stroke-width", seamPx); el.setAttribute("paint-order", "stroke"); }
      g.append(el);
    }
    art.append(g);
    const b = g.getBBox();
    parts.push({ name: p.name, el: g, box: b, area: b.width * b.height });
  }
  const union = bs => bs.reduce((u, b) => ({ x0: Math.min(u.x0, b.x), y0: Math.min(u.y0, b.y), x1: Math.max(u.x1, b.x + b.width), y1: Math.max(u.y1, b.y + b.height) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  let all = union(parts.map(p => p.box));
  const total = (all.x1 - all.x0) * (all.y1 - all.y0);
  let dropped = 0;
  const kept = parts.filter(p => {
    const keep = !simplify || PROTECT.test(p.name) || p.area >= minArea * total;
    if (!keep) { p.el.remove(); dropped++; }
    return keep;
  });
  all = union(kept.map(p => p.box));
  const w = Math.max(1, all.x1 - all.x0), h = Math.max(1, all.y1 - all.y0), long = Math.max(w, h);
  // screen px per svg unit. sizeBy "area": displaySize is the side of a square of equal area, so a long fox and a tall owl
  // of the same size class look equally big. fixedScale keeps source coordinates (a flat ground piece).
  const scale = fixedScale || displaySize / (sizeBy === "area" ? Math.sqrt(w * h) : long);
  const r = borderPx / scale, pad = r * 1.65;
  const vb = [all.x0 - pad, all.y0 - pad, w + 2 * pad, h + 2 * pad];
  svg.setAttribute("viewBox", vb.join(" "));
  svg.removeAttribute("style");

  // silhouette (for the flat shadow on the page) before the filter is attached
  const sil = svg.cloneNode(true);
  sil.querySelectorAll("[fill]").forEach(e => e.getAttribute("fill") !== "none" && e.setAttribute("fill", "#000"));
  sil.setAttribute("xmlns", SVGNS);
  const silhouetteURL = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(sil));

  // Museum cotton cardstock filter:
  // Keeps exactly 2 <feFlood> nodes (idx 0 = die-cut border, idx 1 = cut edge rim) for night/night.js compatibility,
  // plus a subtle top-left inner cardstock highlight derived directly from the border without extra floods.
  const T = 256 / scale; // grain tile = 256 screen px whatever the card size
  const defs = document.createElementNS(SVGNS, "defs");
  defs.innerHTML = `
  <filter id="paper-${id}" filterUnits="userSpaceOnUse" x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" color-interpolation-filters="sRGB">
    <feMorphology in="SourceAlpha" operator="dilate" radius="${r}" result="dil"/>
    <feGaussianBlur in="dil" stdDeviation="${0.35 / scale}" result="dilS"/>
    <feComponentTransfer in="dilS" result="cut"><feFuncA type="discrete" tableValues="0 1"/></feComponentTransfer>
    <feFlood flood-color="#fcf5e5"/><feComposite in2="cut" operator="in" result="border"/>
    <feOffset in="cut" dx="${0.9 / scale}" dy="${1.1 / scale}" result="cutShift"/>
    <feComposite in="cut" in2="cutShift" operator="out" result="hiMask"/>
    <feComponentTransfer in="border" result="hiBright"><feFuncR type="linear" slope="1.06" intercept="0.02"/><feFuncG type="linear" slope="1.05" intercept="0.02"/><feFuncB type="linear" slope="1.03" intercept="0.01"/><feFuncA type="linear" slope="0.55"/></feComponentTransfer>
    <feComposite in="hiBright" in2="hiMask" operator="in" result="innerHi"/>
    <feMorphology in="cut" operator="erode" radius="${1.15 / scale}" result="inner"/>
    <feComposite in="cut" in2="inner" operator="out" result="rimA"/>
    <feFlood flood-color="#8c7253" flood-opacity=".54"/><feComposite in2="rimA" operator="in" result="rim"/>
    <feMerge result="paper"><feMergeNode in="border"/><feMergeNode in="SourceGraphic"/><feMergeNode in="innerHi"/><feMergeNode in="rim"/></feMerge>
    <feImage href="${grain()}" x="${vb[0]}" y="${vb[1]}" width="${T}" height="${T}" preserveAspectRatio="none" result="g1"/>
    <feTile in="g1" result="grain"/>
    <feBlend in="paper" in2="grain" mode="multiply" result="grained"/>
    <feComposite in="grained" in2="paper" operator="in"/>
  </filter>`;
  svg.prepend(defs);
  art.setAttribute("filter", `url(#paper-${id})`);

  return { svg, parts: kept, dropped, total: parts.length, viewBox: vb, scale, aspect: vb[2] / vb[3], width: vb[2] * scale, height: vb[3] * scale, silhouetteURL };
}

/** Re-apply palette blending to a live card (for the blend slider). */
export function reblend(card, palette, t) {
  const pal = typeof palette === "string" ? (PALETTES[palette] || PALETTES.forest) : palette;
  card.svg.querySelectorAll(".part > *").forEach(el => {
    if (el.dataset.orig && el.dataset.orig !== "none" && !el.closest(".part").dataset.custom) el.setAttribute("fill", harmonise(el.dataset.orig, pal, t));
  });
}
