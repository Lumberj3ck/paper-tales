// takehome.js — "Take the cast home" finale for Paper Tales.
// Converts the open book's live state (recolours + accessories) into a printable
// 1:1 A4 cut-out cast sheet + cutting-machine SVG, with a short paper-card finale.

import { castSheet, cutFile } from "../castsheet/castsheet.js";
import { harmonise, hexToLab, labToHex, grain, PALETTES } from "../src/paperize.js";

const SVGNS = "http://www.w3.org/2000/svg";
const STYLE_ID = "takehome-styles";
const OVERLAY_ID = "takehome-overlay";

const SPECIES_RE = /\b(fox|owl|hedgehog|bunny|rabbit|frog|bear|mouse|squirrel|cat|kitten|dog|puppy|duck|bird|robin|deer|fawn|badger|otter|turtle|dragon|wolf|raccoon|star|firefly|bee|butterfly|snail|toad|mole)\b/i;

const ACC_DEFAULTS = {
  crown:  { scale: 0.70, offsetX: -0.06, offsetY: 0.24, blend: 0.24 },
  hat:    { scale: 1.06, offsetX: -0.04, offsetY: 0.34, blend: 0.32 },
  flower: { scale: 0.48, offsetX: -0.26, offsetY: 0.62, blend: 0.25 },
};

const sameThing = (part, name) => {
  const p = String(part || "").trim().toLowerCase();
  const n = String(name || "").trim().toLowerCase();
  return p === n || p.startsWith(n + " ");
};

const titleCase = s =>
  String(s || "")
    .replace(/[-_]+/g, " ")
    .trim()
    .replace(/\b\w/g, ch => ch.toUpperCase());

function castDisplayName(member) {
  if (member?.name) return member.name;
  const base = titleCase(member?.id || "Character");
  const m = member?.prompt && member.prompt.match(SPECIES_RE);
  if (m && !base.toLowerCase().includes(m[1].toLowerCase())) {
    return `${base} the ${titleCase(m[1])}`;
  }
  return base;
}

function collectRecolours(recolours, assetId) {
  const map = {};
  if (Array.isArray(recolours)) {
    for (const entry of recolours) {
      if (!Array.isArray(entry) || entry.length < 3) continue;
      const [asset, part, hex] = entry;
      if (asset !== assetId || !part || !hex) continue;
      // Preserve chronological override order when a part is recoloured more than once
      delete map[part];
      map[part] = hex;
    }
  } else if (recolours && typeof recolours === "object" && recolours[assetId]) {
    Object.assign(map, recolours[assetId]);
  }
  return map;
}

function inferAccessoryKind(acc) {
  if (acc?.kind) return String(acc.kind).trim().toLowerCase();
  const s = String(acc?.svg || "").toLowerCase();
  if (/crown|tiara|diadem/.test(s)) return "crown";
  if (/hat|brim|cap|beret/.test(s)) return "hat";
  if (/flower|petal|daisy|blossom|rose/.test(s)) return "flower";
  return "crown";
}

function parseSvgDoc(svgText) {
  let text = String(svgText || "").trim();
  if (!/<svg[^>]*xmlns=/.test(text)) {
    text = text.replace("<svg", `<svg xmlns="${SVGNS}"`);
  }
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  return doc.querySelector("parsererror") ? null : doc;
}

function prepareAccessorySvg(svgText, kind, assetRecolors) {
  if (typeof DOMParser === "undefined") return svgText;
  const doc = parseSvgDoc(svgText);
  if (!doc) return svgText;

  const preset = ACC_DEFAULTS[kind] || ACC_DEFAULTS.crown;
  const palette = PALETTES.forest;
  const shapes = [...doc.querySelectorAll("path,rect,circle,ellipse,polygon,polyline")];

  // Gentle palette harmonising matching night/attach.js
  for (const el of shapes) {
    const f = el.getAttribute("fill");
    if (f && /^#[0-9a-f]{3,6}$/i.test(f)) {
      el.setAttribute("fill", harmonise(f, palette, preset.blend));
    }
  }

  // Carry over any kid recolour applied to the accessory itself (e.g. "crown" or "crown jewel")
  if (assetRecolors) {
    for (const [partKey, hex] of Object.entries(assetRecolors)) {
      if (!hex || !sameThing(partKey, kind)) continue;
      const targetShapes = shapes.filter(el => el.getAttribute("fill") !== "none");
      if (!targetShapes.length) continue;
      const tLab = hexToLab(hex);
      const origLabs = targetShapes.map(s => {
        const f = s.getAttribute("fill") || "#000000";
        return /^#[0-9a-f]{3,6}$/i.test(f) ? hexToLab(f) : tLab;
      });
      const meanL = origLabs.reduce((a, l) => a + l[0], 0) / origLabs.length;
      targetShapes.forEach((s, i) => {
        const L = Math.max(4, Math.min(96, tLab[0] + (origLabs[i][0] - meanL) * 0.75));
        s.setAttribute("fill", labToHex([L, tLab[1], tLab[2]]));
      });
    }
  }

  return new XMLSerializer().serializeToString(doc.documentElement);
}

/**
 * Measure the character's head/ear geometry off-screen so castsheet.js places crowns,
 * hats, and flowers in the same charming spot as night/attach.js on the 3D book.
 */
function computeAccessoryPlacement(charSvgText, accSvgText, anchorName, kind) {
  const fallback = ACC_DEFAULTS[kind] || ACC_DEFAULTS.crown;
  if (typeof document === "undefined" || !document.body) {
    return { scale: fallback.scale, offsetX: fallback.offsetX, offsetY: fallback.offsetY };
  }

  const charDoc = parseSvgDoc(charSvgText);
  const accDoc = parseSvgDoc(accSvgText);
  if (!charDoc || !accDoc) {
    return { scale: fallback.scale, offsetX: fallback.offsetX, offsetY: fallback.offsetY };
  }

  const host = document.createElementNS(SVGNS, "svg");
  host.setAttribute("xmlns", SVGNS);
  Object.assign(host.style, {
    position: "fixed", left: "-99999px", top: "0",
    width: "1024px", height: "1024px", visibility: "hidden", pointerEvents: "none",
  });
  document.body.appendChild(host);

  try {
    const charG = document.createElementNS(SVGNS, "g");
    const parts = [];
    for (const child of charDoc.documentElement.children) {
      if (child.tagName.toLowerCase() !== "g") continue;
      const w = charDoc.createTreeWalker(child, NodeFilter.SHOW_COMMENT);
      const name = (child.getAttribute("data-part") || w.nextNode()?.data || "part").trim().toLowerCase();
      const g = document.importNode(child, true);
      charG.appendChild(g);
      parts.push({ name, el: g });
    }
    host.appendChild(charG);

    const low = String(anchorName || "head").trim().toLowerCase();
    let anchors = parts.filter(p => p.name === low);
    if (!anchors.length) anchors = parts.filter(p => p.name.includes(low));
    if (!anchors.length) return { scale: fallback.scale, offsetX: fallback.offsetX, offsetY: fallback.offsetY };

    const union = list => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const item of list) {
        const b = item.el.getBBox();
        if (!b.width && !b.height) continue;
        x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
        x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
      }
      return Number.isFinite(x0) ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
    };

    const headBox = union(anchors);
    if (!headBox || headBox.width < 1) {
      return { scale: fallback.scale, offsetX: fallback.offsetX, offsetY: fallback.offsetY };
    }

    // Measure accessory aspect ratio
    const accG = document.createElementNS(SVGNS, "g");
    for (const child of accDoc.documentElement.children) accG.appendChild(document.importNode(child, true));
    host.appendChild(accG);
    const accBox = accG.getBBox();
    const accAspect = accBox.width > 1 ? accBox.height / accBox.width : 0.65;

    // Sample top contour of head (avoiding snout drag on side-profile animals)
    const pts = [];
    for (const a of anchors) {
      for (const s of a.el.querySelectorAll("path,circle,ellipse,rect,polygon,polyline")) {
        if (typeof s.getTotalLength !== "function") continue;
        const len = s.getTotalLength();
        if (!len) continue;
        const n = Math.min(120, Math.max(32, Math.round(len / 12)));
        for (let i = 0; i < n; i++) pts.push(s.getPointAtLength((i / n) * len));
      }
    }
    let ridgeCx = headBox.x + headBox.width * 0.5;
    let craniumW = headBox.width;
    if (pts.length) {
      const minY = Math.min(...pts.map(p => p.y));
      const band = pts.filter(p => p.y <= minY + headBox.height * 0.18);
      if (band.length) {
        const xs = band.map(p => p.x);
        ridgeCx = (Math.min(...xs) + Math.max(...xs)) / 2;
      }
      const upper = pts.filter(p => p.y <= minY + headBox.height * 0.38);
      if (upper.length) {
        const uxs = upper.map(p => p.x);
        craniumW = Math.max(...uxs) - Math.min(...uxs);
      }
    }

    // Find ear clusters near the head
    const earClusters = [];
    for (const p of parts) {
      if (!/\bear\b/i.test(p.name)) continue;
      const b = p.el.getBBox();
      if (!b.width || !b.height) continue;
      const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
      if (cx < headBox.x - headBox.width * 0.5 || cx > headBox.x + headBox.width * 1.5) continue;
      if (cy > headBox.y + headBox.height * 1.1) continue;
      const hit = earClusters.find(c =>
        b.x <= c.x1 + 8 && b.x + b.width >= c.x0 - 8 && b.y <= c.y1 + 8 && b.y + b.height >= c.y0 - 8
      );
      if (hit) {
        hit.x0 = Math.min(hit.x0, b.x); hit.y0 = Math.min(hit.y0, b.y);
        hit.x1 = Math.max(hit.x1, b.x + b.width); hit.y1 = Math.max(hit.y1, b.y + b.height);
        hit.area += b.width * b.height;
      } else {
        earClusters.push({ x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height, area: b.width * b.height });
      }
    }

    const headMidX = headBox.x + headBox.width * 0.5;
    const refRatio = Math.max(0.72, craniumW / headBox.width);

    if (kind === "flower") {
      const scale = +(refRatio * 0.56).toFixed(3);
      const scaledH = headBox.width * scale * accAspect;
      if (earClusters.length) {
        const ear = [...earClusters].sort((a, b) => b.area - a.area)[0];
        const cx = ear.x0 + (ear.x1 - ear.x0) * 0.46;
        const cy = ear.y0 + (ear.y1 - ear.y0) * 0.72;
        const offsetX = +((cx - headMidX) / headBox.width).toFixed(3);
        const offsetY = +(((cy + scaledH * 0.5) - headBox.y) / Math.max(1, scaledH)).toFixed(3);
        return { scale, offsetX, offsetY };
      }
      return { scale, offsetX: -0.26, offsetY: 0.62 };
    }

    // Crown or hat: perch on the skull ridge, centred between ears if present
    let targetCx = ridgeCx;
    if (earClusters.length >= 2) {
      const sorted = [...earClusters].sort((a, b) => (a.x0 + a.x1) - (b.x0 + b.x1));
      const earMidX = ((sorted[0].x0 + sorted[0].x1) / 2 + (sorted[sorted.length - 1].x0 + sorted[sorted.length - 1].x1) / 2) / 2;
      targetCx = ridgeCx * 0.35 + earMidX * 0.65;
    }

    const widthMult = kind === "hat" ? 1.15 : 0.82;
    const scale = +(Math.min(1.25, Math.max(0.48, refRatio * widthMult))).toFixed(3);
    const offsetX = +((targetCx - headMidX) / headBox.width).toFixed(3);
    const offsetY = kind === "hat" ? 0.36 : 0.24;
    return { scale, offsetX, offsetY };
  } finally {
    host.remove();
  }
}

/**
 * Convert the open book's live state into the `characters` array expected by castsheet.js.
 *
 * @param {object} state - `{ story, sources, recolours, accessories }` (e.g. `window.bookState()`)
 * @returns {Array<{ id: string, name: string, svg: string, recolors: object, accessories: Array }>}
 */
export function castFromBook(state = {}) {
  const { story = null, sources = {}, recolours = [], accessories = [] } = state || {};
  const castList = Array.isArray(story?.cast) && story.cast.length
    ? story.cast
    : Object.keys(sources).map(id => ({ id, prompt: "" }));

  const characters = [];
  for (const member of castList) {
    const id = member?.id;
    const svg = id && sources[id];
    if (!svg || typeof svg !== "string") continue;

    const recolors = collectRecolours(recolours, id);
    const memberAccessories = [];

    if (Array.isArray(accessories)) {
      for (const acc of accessories) {
        if (!acc || acc.asset !== id || !acc.svg) continue;
        const kind = inferAccessoryKind(acc);
        const anchor = acc.anchor || "head";
        const preparedSvg = prepareAccessorySvg(acc.svg, kind, recolors);
        const placement = computeAccessoryPlacement(svg, preparedSvg, anchor, kind);
        memberAccessories.push({
          svg: preparedSvg,
          anchor,
          kind,
          scale: acc.scale ?? placement.scale,
          offsetX: acc.offsetX ?? placement.offsetX,
          offsetY: acc.offsetY ?? placement.offsetY,
        });
      }
    }

    characters.push({
      id,
      name: castDisplayName(member),
      svg,
      recolors,
      accessories: memberAccessories,
    });
  }
  return characters;
}

// ---------- Styles (self-injected, including exact 1-page A4 print layout) ----------

function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    @page {
      size: A4 portrait;
      margin: 0;
    }

    #${OVERLAY_ID} {
      position: fixed;
      inset: 0;
      z-index: 50;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 14px 18px 20px;
      gap: 12px;
      overflow: hidden;
      font-family: "Fraunces", Georgia, serif;
      color: #f6ecd6;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    #${OVERLAY_ID} .th-backdrop {
      position: fixed;
      inset: 0;
      background: radial-gradient(120% 95% at 50% 35%, rgba(44, 62, 63, 0.84), rgba(15, 22, 21, 0.94));
      backdrop-filter: blur(6px);
      opacity: 0;
      transition: opacity 0.42s ease;
      pointer-events: auto;
    }
    #${OVERLAY_ID}.in .th-backdrop { opacity: 1; }

    #${OVERLAY_ID} .th-toolbar {
      position: relative;
      z-index: 3;
      flex: 0 0 auto;
      max-width: 96vw;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 8px 14px;
      padding: 8px 14px;
      border-radius: 99px;
      background: rgba(16, 24, 23, 0.86);
      border: 1px solid rgba(235, 218, 185, 0.22);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.42);
      opacity: 0;
      transform: translateY(-14px);
      transition: opacity 0.35s ease, transform 0.38s cubic-bezier(0.22, 1, 0.36, 1);
    }
    #${OVERLAY_ID}.ready .th-toolbar {
      opacity: 1;
      transform: translateY(0);
    }

    #${OVERLAY_ID} .th-brand {
      display: flex;
      align-items: baseline;
      gap: 8px;
      padding-left: 4px;
      white-space: nowrap;
    }
    #${OVERLAY_ID} .th-brand strong {
      font-size: 15px;
      font-weight: 600;
      color: #fbf4e2;
      letter-spacing: 0.01em;
    }
    #${OVERLAY_ID} .th-brand span {
      font-size: 12px;
      font-style: italic;
      color: #c2b092;
    }

    #${OVERLAY_ID} .th-controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 7px;
    }

    #${OVERLAY_ID} .th-seg {
      display: inline-flex;
      padding: 2px;
      border-radius: 99px;
      background: rgba(39, 53, 52, 0.85);
      border: 1px solid rgba(235, 218, 185, 0.2);
      margin-right: 4px;
    }
    #${OVERLAY_ID} .th-seg button {
      appearance: none;
      border: 0;
      background: transparent;
      color: #d8c8ae;
      font: 500 12px/1 ui-sans-serif, system-ui, -apple-system, sans-serif;
      padding: 6px 11px;
      border-radius: 99px;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease;
    }
    #${OVERLAY_ID} .th-seg button.on {
      background: #fbf4e2;
      color: #3b2a22;
      font-weight: 600;
    }

    #${OVERLAY_ID} .th-btn {
      appearance: none;
      border: 1px solid rgba(235, 218, 185, 0.28);
      background: #2b3a38;
      color: #f6ecd6;
      font: 500 12.5px/1 ui-sans-serif, system-ui, -apple-system, sans-serif;
      padding: 8px 13px;
      border-radius: 99px;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
    }
    #${OVERLAY_ID} .th-btn:hover {
      background: #384c4a;
      border-color: rgba(235, 218, 185, 0.5);
    }
    #${OVERLAY_ID} .th-btn:active { transform: translateY(1px); }
    #${OVERLAY_ID} .th-btn.primary {
      background: #c8632f;
      border-color: #df7d49;
      color: #fffdf8;
      font-weight: 600;
      box-shadow: 0 4px 14px rgba(200, 99, 47, 0.35);
    }
    #${OVERLAY_ID} .th-btn.primary:hover { background: #d9703a; }
    #${OVERLAY_ID} .th-btn.ghost {
      background: transparent;
      border-color: rgba(235, 218, 185, 0.22);
      color: #d7c7ad;
    }
    #${OVERLAY_ID} .th-btn.ghost:hover {
      background: rgba(255, 250, 236, 0.1);
      color: #fbf4e2;
    }

    #${OVERLAY_ID} .th-stage {
      position: relative;
      z-index: 2;
      flex: 1 1 0;
      min-height: 0;
      width: 100%;
      padding: 4px 0 8px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    #${OVERLAY_ID} .th-sheet-frame {
      position: relative;
      height: 100%;
      max-height: 100%;
      max-width: 94vw;
      aspect-ratio: 210 / 297;
      background: #faf2e0;
      border-radius: 3px;
      box-shadow:
        0 30px 72px rgba(0, 0, 0, 0.56),
        0 8px 20px rgba(0, 0, 0, 0.34),
        0 0 0 1px rgba(255, 250, 236, 0.24);
      overflow: hidden;
      transform: translateY(34px) scale(0.95) rotate(-1.6deg);
      opacity: 0;
      transition: transform 0.62s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.42s ease;
    }
    #${OVERLAY_ID}.sheet-in .th-sheet-frame {
      transform: translateY(0) scale(1) rotate(0deg);
      opacity: 1;
    }
    #${OVERLAY_ID} .th-sheet-frame.cut-mode {
      background: #ffffff;
    }
    #${OVERLAY_ID} .th-sheet-frame > svg {
      display: block;
      width: 100%;
      height: 100%;
    }
    /* Subtle static paper texture over the cream sheet on screen */
    #${OVERLAY_ID} .th-sheet-frame::after {
      content: "";
      position: absolute;
      inset: 0;
      background-image: var(--th-grain);
      background-size: 256px 256px;
      mix-blend-mode: multiply;
      opacity: 0.42;
      pointer-events: none;
    }
    #${OVERLAY_ID} .th-sheet-frame.cut-mode::after {
      opacity: 0;
    }

    #${OVERLAY_ID} .th-hint {
      position: fixed;
      bottom: 14px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 4;
      font: 12px/1 ui-sans-serif, system-ui, sans-serif;
      letter-spacing: 0.04em;
      color: rgba(246, 236, 214, 0.72);
      background: rgba(16, 24, 23, 0.62);
      padding: 6px 14px;
      border-radius: 99px;
      pointer-events: none;
      transition: opacity 0.25s ease;
    }
    #${OVERLAY_ID}.ready .th-hint { opacity: 0; }

    #${OVERLAY_ID} .th-fly-layer {
      position: fixed;
      inset: 0;
      z-index: 6;
      pointer-events: none;
      overflow: hidden;
    }
    #${OVERLAY_ID} .th-fly-card {
      position: fixed;
      transform-origin: center center;
      will-change: transform, filter, opacity;
      pointer-events: none;
    }
    #${OVERLAY_ID} .th-fly-card svg {
      display: block;
      width: 100%;
      height: 100%;
      overflow: visible;
    }

    #${OVERLAY_ID} .th-empty {
      position: relative;
      z-index: 2;
      background: #faf2e0;
      color: #3b2a22;
      padding: 28px 34px;
      border-radius: 8px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
      text-align: center;
      max-width: 380px;
    }
    #${OVERLAY_ID} .th-empty p { margin: 8px 0 18px; font-size: 16px; color: #6c523c; }

    /* Exact 1:1 single-page A4 print stylesheet */
    @media print {
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        width: 210mm !important;
        height: 297mm !important;
        overflow: hidden !important;
        background: #faf2e0 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }

      body.takehome-open > *:not(#${OVERLAY_ID}) {
        display: none !important;
      }

      #${OVERLAY_ID} {
        position: static !important;
        inset: auto !important;
        display: block !important;
        margin: 0 !important;
        padding: 0 !important;
        width: 210mm !important;
        height: 297mm !important;
        overflow: hidden !important;
        background: #faf2e0 !important;
      }

      #${OVERLAY_ID} .th-backdrop,
      #${OVERLAY_ID} .th-toolbar,
      #${OVERLAY_ID} .th-hint,
      #${OVERLAY_ID} .th-fly-layer {
        display: none !important;
      }

      #${OVERLAY_ID} .th-stage {
        display: block !important;
        margin: 0 !important;
        padding: 0 !important;
        width: 210mm !important;
        height: 297mm !important;
        overflow: hidden !important;
      }

      #${OVERLAY_ID} .th-sheet-frame {
        margin: 0 !important;
        padding: 0 !important;
        width: 210mm !important;
        height: 297mm !important;
        max-width: none !important;
        max-height: none !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        transform: none !important;
        opacity: 1 !important;
        overflow: hidden !important;
        page-break-after: avoid !important;
        break-after: avoid !important;
      }
      #${OVERLAY_ID} .th-sheet-frame::after { display: none !important; }

      #${OVERLAY_ID} .th-sheet-frame > svg {
        display: block !important;
        width: 210mm !important;
        height: 297mm !important;
      }

      #${OVERLAY_ID} .cast-figure,
      #${OVERLAY_ID} .cast-figure * {
        opacity: 1 !important;
        stroke-dashoffset: 0 !important;
      }
    }
  `;
  document.head.appendChild(style);
}

function downloadSvg(content, filename) {
  const blob = new Blob([content], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slugify(text) {
  return String(text || "paper-tales")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "paper-tales";
}

function escapeHtml(s) {
  return String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// ---------- Flying paper-card finale ----------

function buildFlyingCutoutSvg(figureEl) {
  const box = figureEl.getBBox();
  const pad = 2.5;
  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("xmlns", SVGNS);
  svg.setAttribute("viewBox", `${box.x - pad} ${box.y - pad} ${box.width + pad * 2} ${box.height + pad * 2}`);

  // Clone the ivory paper silhouette backing + artwork (without fold labels/cut outline yet)
  const paths = figureEl.querySelectorAll(":scope > path");
  if (paths[0]) {
    const backing = paths[0].cloneNode(true);
    backing.setAttribute("stroke", "#d9c6a2");
    backing.setAttribute("stroke-width", "0.35");
    svg.appendChild(backing);
  }
  const art = figureEl.querySelector(".figure-artwork");
  if (art) svg.appendChild(art.cloneNode(true));
  return svg;
}

let activeHandle = null;

/** Close the currently open take-home overlay (if any). */
export function closeTakeHome() {
  if (activeHandle) activeHandle.close();
}

/**
 * Open the "Take the cast home" print overlay with a short (~1.5s, skippable) paper-card
 * finale animation where the cast lifts out of the book and lands on the A4 cut-out sheet.
 *
 * @param {object} [state] - `{ story, sources, recolours, accessories, cards }` (defaults to `window.bookState?.()`)
 * @param {object} [opts]  - `{ skipAnimation?: boolean, paper?: "A4"|"Letter", title?: string, onClose?: () => void }`
 */
export function openTakeHome(state, opts = {}) {
  if (activeHandle) activeHandle.close();
  ensureStyles();

  const bookState = state || (typeof window !== "undefined" ? window.bookState?.() : null) || {};
  const paper = opts.paper || "A4";
  const storyTitle = bookState.story?.title || "Paper Tales";
  const shortTitle = storyTitle.length > 30 ? storyTitle.slice(0, 29).trimEnd() + "…" : storyTitle;
  const sheetTitle = opts.title || shortTitle;
  const sheetSubtitle = `CUT-OUT CAST · ${paper} 1:1`;
  const filePrefix = slugify(storyTitle);

  const characters = castFromBook(bookState);
  const overlay = document.createElement("div");
  overlay.id = OVERLAY_ID;
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Take the cast home — printable cut-out sheet");
  overlay.style.setProperty("--th-grain", `url(${grain()})`);

  const hiddenSlots = [];
  const restoreSlots = () => {
    while (hiddenSlots.length) {
      const s = hiddenSlots.pop();
      if (s) s.style.visibility = "";
    }
  };

  let closed = false;
  let onKeyDown = null;

  const close = () => {
    if (closed) return;
    closed = true;
    restoreSlots();
    document.body.classList.remove("takehome-open");
    if (onKeyDown) document.removeEventListener("keydown", onKeyDown);
    overlay.remove();
    if (activeHandle?.overlay === overlay) activeHandle = null;
    opts.onClose?.();
  };

  // Graceful empty state if assets haven't finished loading yet
  if (!characters.length) {
    overlay.innerHTML = `
      <div class="th-backdrop"></div>
      <div class="th-empty">
        <strong>Your cast is still drying!</strong>
        <p>Wait a moment for the characters to finish drawing, then try again.</p>
        <button class="th-btn primary" type="button" data-action="close">Back to book</button>
      </div>
    `;
    document.body.classList.add("takehome-open");
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add("in", "ready"));
    overlay.querySelector('[data-action="close"]').onclick = close;
    overlay.querySelector(".th-backdrop").onclick = close;
    onKeyDown = e => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKeyDown);
    return (activeHandle = { overlay, characters, sheetSvg: "", getCutSvg: () => "", ready: Promise.resolve(), skipAnimation: () => {}, close });
  }

  // Generate the A4 print-ready cast sheet SVG (cutFile computed lazily on demand)
  const sheetSvg = castSheet(characters, { paper, title: sheetTitle, subtitle: sheetSubtitle });
  let cachedCutSvg = null;
  const getCutSvg = () => {
    if (!cachedCutSvg) cachedCutSvg = cutFile(characters, { paper });
    return cachedCutSvg;
  };

  overlay.innerHTML = `
    <div class="th-backdrop"></div>
    <header class="th-toolbar">
      <div class="th-brand">
        <strong>✂ Take the Cast Home</strong>
        <span>${escapeHtml(storyTitle)} · ${paper} 1:1</span>
      </div>
      <div class="th-controls">
        <div class="th-seg" role="tablist" aria-label="Sheet view">
          <button type="button" class="on" data-view="sheet" role="tab" aria-selected="true">Cast Sheet</button>
          <button type="button" data-view="cut" role="tab" aria-selected="false">Cut File</button>
        </div>
        <button type="button" class="th-btn primary" data-action="print">🖨 Print ${paper}</button>
        <button type="button" class="th-btn" data-action="cut">✂ Cut file</button>
        <button type="button" class="th-btn" data-action="svg">↓ Sheet SVG</button>
        <button type="button" class="th-btn ghost" data-action="close">✕ Back</button>
      </div>
    </header>
    <main class="th-stage">
      <div class="th-sheet-frame" id="th-sheet-frame">${sheetSvg}</div>
    </main>
    <div class="th-fly-layer" aria-hidden="true"></div>
    <div class="th-hint">Lifting your cast onto paper… click to skip</div>
  `;

  // Capture live cast cards on the 3D book BEFORE mounting the overlay
  const liveByAsset = new Map();
  if (Array.isArray(bookState.cards)) {
    for (const c of bookState.cards) {
      if (!c?.asset || !c?.card?.svg || liveByAsset.has(c.asset)) continue;
      const rect = c.card.svg.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        liveByAsset.set(c.asset, { rect, slot: c.slot, flip: !!c.flip });
      }
    }
  }
  const bookEl = document.getElementById("book");
  const bookRect = bookEl ? bookEl.getBoundingClientRect() : {
    left: innerWidth * 0.2, top: innerHeight * 0.25, width: innerWidth * 0.6, height: innerHeight * 0.5,
  };

  document.body.classList.add("takehome-open");
  document.body.appendChild(overlay);

  const frame = overlay.querySelector("#th-sheet-frame");
  const flyLayer = overlay.querySelector(".th-fly-layer");
  let currentView = "sheet";

  const setView = view => {
    currentView = view === "cut" ? "cut" : "sheet";
    frame.classList.toggle("cut-mode", currentView === "cut");
    frame.innerHTML = currentView === "cut" ? getCutSvg() : sheetSvg;
    overlay.querySelectorAll(".th-seg button").forEach(btn => {
      const on = btn.dataset.view === currentView;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-selected", String(on));
    });
  };

  const print = () => {
    if (currentView !== "sheet") setView("sheet");
    window.print();
  };
  const downloadCutFile = () => downloadSvg(getCutSvg(), `${filePrefix}-cut-file-${paper}.svg`);
  const downloadSheet = () => downloadSvg(sheetSvg, `${filePrefix}-cast-sheet-${paper}.svg`);

  overlay.querySelectorAll(".th-seg button").forEach(btn => {
    btn.onclick = () => setView(btn.dataset.view);
  });
  overlay.querySelector('[data-action="print"]').onclick = print;
  overlay.querySelector('[data-action="cut"]').onclick = downloadCutFile;
  overlay.querySelector('[data-action="svg"]').onclick = downloadSheet;
  overlay.querySelector('[data-action="close"]').onclick = close;

  // ---------- Choreographed ~1.5s paper finale (skippable) ----------
  const reduceMotion = opts.skipAnimation || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const figures = [...frame.querySelectorAll(".cast-figure")];
  const anims = [];
  const timers = [];
  let finished = false;
  let resolveReady;
  const ready = new Promise(r => { resolveReady = r; });

  const finishAnimation = () => {
    if (finished) return;
    finished = true;
    timers.forEach(clearTimeout);
    timers.length = 0;
    anims.forEach(a => { try { a.cancel(); } catch {} });
    anims.length = 0;
    flyLayer.innerHTML = "";
    figures.forEach(fig => {
      fig.style.opacity = "";
      fig.style.transition = "";
      const cut = fig.querySelector("path.cut-line");
      if (cut) { cut.style.strokeDasharray = ""; cut.style.strokeDashoffset = ""; cut.style.transition = ""; }
      fig.querySelectorAll("line, text").forEach(el => { el.style.opacity = ""; el.style.transition = ""; });
    });
    restoreSlots();
    overlay.classList.add("in", "sheet-in", "ready");
    resolveReady();
  };

  if (reduceMotion || !figures.length) {
    finishAnimation();
  } else {
    // Measure exact final landing rects of each figure while frame is in its final layout geometry
    frame.style.transition = "none";
    overlay.classList.add("sheet-in");
    void frame.offsetWidth;
    const targetRects = figures.map(fig => fig.getBoundingClientRect());
    overlay.classList.remove("sheet-in");
    void frame.offsetWidth;
    frame.style.transition = "";

    // Hide real figures on the sheet until the flying cutouts land on them
    figures.forEach(fig => {
      fig.style.opacity = "0";
      const cut = fig.querySelector("path.cut-line");
      if (cut && typeof cut.getTotalLength === "function") {
        const len = cut.getTotalLength();
        cut.style.strokeDasharray = `${len}`;
        cut.style.strokeDashoffset = `${len}`;
      }
      fig.querySelectorAll("line, text").forEach(el => { el.style.opacity = "0"; });
    });

    // Spawn one flying paper cutout per cast figure using FLIP alignment
    const flyers = figures.map((fig, idx) => {
      const char = characters[idx];
      const target = targetRects[idx];
      const live = char && liveByAsset.get(char.id);

      let start;
      let startRot;
      let flipX = 1;
      if (live) {
        start = live.rect;
        startRot = idx % 2 === 0 ? -4 : 4;
        flipX = live.flip ? -1 : 1;
        if (live.slot) {
          live.slot.style.visibility = "hidden";
          hiddenSlots.push(live.slot);
        }
      } else {
        // Not on current page: emerge gracefully from the lower-right book page so flyers stay separated
        const w = target.width * 0.52;
        const h = target.height * 0.52;
        start = {
          left: bookRect.left + bookRect.width * 0.64 - w / 2 + (idx - 1) * 56,
          top: bookRect.top + bookRect.height * 0.62 - h / 2,
          width: w,
          height: h,
        };
        startRot = idx % 2 === 0 ? -12 : 12;
      }

      const card = document.createElement("div");
      card.className = "th-fly-card";
      Object.assign(card.style, {
        left: `${target.left}px`,
        top: `${target.top}px`,
        width: `${target.width}px`,
        height: `${target.height}px`,
      });
      card.appendChild(buildFlyingCutoutSvg(fig));
      flyLayer.appendChild(card);

      const dx = (start.left + start.width / 2) - (target.left + target.width / 2);
      const dy = (start.top + start.height / 2) - (target.top + target.height / 2);
      const sx = Math.max(0.25, start.width / Math.max(1, target.width));
      const sy = Math.max(0.25, start.height / Math.max(1, target.height));
      const liftScale = Math.min(1.18, Math.max(sx, sy, 0.92) * 1.10);
      const midRot = startRot * -0.7;

      const anim = card.animate([
        {
          transform: `translate(${dx}px, ${dy}px) scale(${sx * flipX}, ${sy}) rotate(${startRot}deg)`,
          filter: "drop-shadow(0 8px 10px rgba(0, 0, 0, 0.28))",
          opacity: live ? 1 : 0,
          offset: 0,
        },
        {
          transform: `translate(${dx * 0.68}px, ${dy * 0.68 - 56}px) scale(${liftScale}, ${liftScale}) rotate(${midRot}deg)`,
          filter: "drop-shadow(0 30px 26px rgba(0, 0, 0, 0.46))",
          opacity: 1,
          offset: 0.36,
        },
        {
          transform: "translate(0px, 0px) scale(1, 1) rotate(0deg)",
          filter: "drop-shadow(0 2px 3px rgba(0, 0, 0, 0.14))",
          opacity: 1,
          offset: 1,
        },
      ], {
        duration: 940,
        delay: 70 + idx * 95,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "both",
      });
      anims.push(anim);
      return { card, fig, idx };
    });

    // Kick off backdrop + rising A4 sheet
    requestAnimationFrame(() => {
      overlay.classList.add("in");
      timers.push(setTimeout(() => overlay.classList.add("sheet-in"), 80));
    });

    // Crossfade landed cutouts into the real SVG figures and draw the scissors cut-lines
    const landMs = 960 + Math.max(0, flyers.length - 1) * 95;
    timers.push(setTimeout(() => {
      if (finished) return;
      flyers.forEach(({ card, fig }) => {
        fig.style.transition = "opacity 0.2s ease";
        fig.style.opacity = "1";
        card.style.transition = "opacity 0.2s ease";
        card.style.opacity = "0";

        const cut = fig.querySelector("path.cut-line");
        if (cut) {
          cut.style.transition = "stroke-dashoffset 0.46s cubic-bezier(0.35, 0, 0.25, 1)";
          cut.style.strokeDashoffset = "0";
        }
        fig.querySelectorAll("line, text").forEach(el => {
          el.style.transition = "opacity 0.35s ease 0.14s";
          el.style.opacity = "1";
        });
      });
      overlay.classList.add("ready");
    }, landMs));

    timers.push(setTimeout(finishAnimation, landMs + 500));
  }

  // Click anywhere during animation to skip; click backdrop when ready to close
  overlay.addEventListener("click", e => {
    if (!finished) {
      e.stopPropagation();
      finishAnimation();
      return;
    }
    if (e.target.classList.contains("th-backdrop")) close();
  });

  onKeyDown = e => {
    if (!finished && (e.key === " " || e.key === "Enter")) {
      e.preventDefault();
      finishAnimation();
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };
  document.addEventListener("keydown", onKeyDown);

  return (activeHandle = {
    overlay,
    characters,
    sheetSvg,
    getCutSvg,
    ready,
    skipAnimation: finishAnimation,
    setView,
    print,
    downloadCutFile,
    downloadSheet,
    close,
  });
}
