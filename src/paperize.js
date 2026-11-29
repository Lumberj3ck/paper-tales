// paperize: turns a raw F13 SVG (flat fills, one named part per <g>) into a Paper Tales card.
// Steps: parse named parts → measure → simplify (keep faces) → harmonise toward the book palette
// → crop → die-cut border + edge + static grain via one SVG filter. Runs in the browser (needs getBBox).

export const PALETTES = {
  forest: [
    "#fbf4e2", "#f1e2bf", "#e9c98f", // papers, cream, straw
    "#e0893f", "#c8632f", "#a3412c", "#7d2f27", // fox orange → brick
    "#dcaa45", "#b98a3a", // mustard, ochre
    "#9fb36a", "#6f8f4e", "#44694c", "#2f4b3c", // leaf → deep pine
    "#a9c8cf", "#6f9fb0", "#41687a", // sky → river slate
    "#b07d52", "#835a3c", "#5a3e2c", "#3b2a22", // woods → bark
    "#e3a49a", "#2a211d", // rose, ink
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
export function harmonise(hex, palette, t) {
  if (!t) return hex;
  const p = hexToLab(hex);
  let best = null, bd = Infinity;
  for (const q of palette.map(hexToLab)) { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (d < bd) { bd = d; best = q; } }
  return labToHex(p.map((v, i) => v + (best[i] - v) * t));
}

// ---------- grain: one static texture, made once ----------
let grainURL = null;
export function grain() {
  if (grainURL) return grainURL;
  const s = 256, c = document.createElement("canvas"); c.width = c.height = s;
  const x = c.getContext("2d"), img = x.createImageData(s, s);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < s * s; i++) { const v = 255 - rnd() ** 3 * 46; img.data.set([v, v - 2, v - 6, 255], i * 4); }
  x.putImageData(img, 0, 0);
  x.globalAlpha = 0.07; x.strokeStyle = "#6b5a40"; x.lineWidth = 0.6; // a few paper fibres
  for (let i = 0; i < 70; i++) { const a = rnd() * 6.3, px = rnd() * s, py = rnd() * s, l = 4 + rnd() * 14; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a + 1) * l / 2, py + Math.sin(a + 1) * l / 2, px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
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
  const { displaySize = 300, palette = PALETTES.forest, blend = 0.5, simplify = true, borderPx = 7, minArea = 0.0007, seamPx = 0, omit = null, fixedScale = null, sizeBy = "long" } = opts;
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
      if (seamPx) { el.setAttribute("stroke", "#fbf4e2"); el.setAttribute("stroke-width", seamPx); el.setAttribute("paint-order", "stroke"); }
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
  const w = all.x1 - all.x0, h = all.y1 - all.y0, long = Math.max(w, h);
  // screen px per svg unit. sizeBy "area": displaySize is the side of a square of equal area, so a long fox and a tall owl
  // of the same size class look equally big. fixedScale keeps source coordinates (a flat ground piece).
  const scale = fixedScale || displaySize / (sizeBy === "area" ? Math.sqrt(w * h) : long);
  const r = borderPx / scale, pad = r * 1.6;
  const vb = [all.x0 - pad, all.y0 - pad, w + 2 * pad, h + 2 * pad];
  svg.setAttribute("viewBox", vb.join(" "));
  svg.removeAttribute("style");

  // silhouette (for the flat shadow on the page) before the filter is attached
  const sil = svg.cloneNode(true);
  sil.querySelectorAll("[fill]").forEach(e => e.getAttribute("fill") !== "none" && e.setAttribute("fill", "#000"));
  sil.setAttribute("xmlns", SVGNS);
  const silhouetteURL = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(sil));

  // the paper filter: border (dilated alpha, cream) + soft cut edge + grain (static tile, multiplied)
  const T = 256 / scale; // grain tile = 256 screen px whatever the card size
  const defs = document.createElementNS(SVGNS, "defs");
  defs.innerHTML = `
  <filter id="paper-${id}" filterUnits="userSpaceOnUse" x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" color-interpolation-filters="sRGB">
    <feMorphology in="SourceAlpha" operator="dilate" radius="${r}" result="dil"/>
    <feGaussianBlur in="dil" stdDeviation="${0.35 / scale}" result="dilS"/>
    <feComponentTransfer in="dilS" result="cut"><feFuncA type="discrete" tableValues="0 1"/></feComponentTransfer>
    <feFlood flood-color="#fbf3df"/><feComposite in2="cut" operator="in" result="border"/>
    <feMorphology in="cut" operator="erode" radius="${1.1 / scale}" result="inner"/>
    <feComposite in="cut" in2="inner" operator="out" result="rimA"/>
    <feFlood flood-color="#8c7253" flood-opacity=".55"/><feComposite in2="rimA" operator="in" result="rim"/>
    <feMerge result="paper"><feMergeNode in="border"/><feMergeNode in="SourceGraphic"/><feMergeNode in="rim"/></feMerge>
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
  card.svg.querySelectorAll(".part > *").forEach(el => {
    if (el.dataset.orig && el.dataset.orig !== "none" && !el.closest(".part").dataset.custom) el.setAttribute("fill", harmonise(el.dataset.orig, palette, t));
  });
}
