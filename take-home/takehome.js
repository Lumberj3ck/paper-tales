// takehome.js — "Take the cast home" finale for Paper Tales.
// Converts the open book's live state (recolours + accessories) into a printable
// 1:1 A4 cut-out cast sheet + cutting-machine SVG, with a short paper-card finale.

import { castSheet, cutFile } from "../castsheet/castsheet.js";
import { harmonise, hexToLab, labToHex, grain, PALETTES } from "../src/paperize.js";
import { WORLDS } from "../src/worlds.js";

const SVGNS = "http://www.w3.org/2000/svg";
const STYLE_ID = "takehome-styles";
const OVERLAY_ID = "takehome-overlay";

const SPECIES_RE = /\b(fox|owl|hedgehog|bunny|rabbit|frog|bear|mouse|squirrel|cat|kitten|dog|puppy|duck|bird|robin|deer|fawn|badger|otter|turtle|dragon|wolf|raccoon|star|firefly|bee|butterfly|snail|toad|mole)\b/i;
const HEAD_ANCHOR_RE = /\b(?:head|forehead|face|hair|hood|cap|beanie|headband)\b|^crown$/i;

function resolveBookPaletteKey(state, opts = {}) {
  const direct = opts?.palette ?? state?.palette;
  if (Array.isArray(direct) && direct.length) return direct;
  if (typeof direct === "string") {
    const key = direct.trim().toLowerCase();
    if (PALETTES[key]) return key;
  }
  const worldKey = String(opts?.world || state?.world || "").trim().toLowerCase();
  const fromWorld = worldKey && WORLDS[worldKey]?.palette;
  if (fromWorld && PALETTES[fromWorld]) return fromWorld;
  const fromStory = String(state?.story?.palette || "").trim().toLowerCase();
  if (fromStory && PALETTES[fromStory]) return fromStory;
  return "forest";
}

function resolvePaletteArray(palette) {
  if (Array.isArray(palette) && palette.length) return palette;
  if (typeof palette === "string") {
    const key = palette.trim().toLowerCase();
    if (PALETTES[key]) return PALETTES[key];
  }
  return PALETTES.forest;
}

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

function prepareAccessorySvg(svgText, kind, assetRecolors, palette = PALETTES.forest) {
  if (typeof DOMParser === "undefined") return svgText;
  const doc = parseSvgDoc(svgText);
  if (!doc) return svgText;

  const preset = ACC_DEFAULTS[kind] || ACC_DEFAULTS.crown;
  const pal = resolvePaletteArray(palette);
  const shapes = [...doc.querySelectorAll("path,rect,circle,ellipse,polygon,polyline")];

  // Gentle palette harmonising matching night/attach.js
  for (const el of shapes) {
    const f = el.getAttribute("fill");
    if (f && /^#[0-9a-f]{3,6}$/i.test(f)) {
      el.setAttribute("fill", harmonise(f, pal, preset.blend));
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
    if (!anchors.length && low === "head") {
      anchors = parts.filter(p => HEAD_ANCHOR_RE.test(p.name));
    }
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

    const widthMult = kind === "hat" ? 1.24 : 0.82;
    const maxScale = kind === "hat" ? 1.32 : 1.25;
    const scale = +(Math.min(maxScale, Math.max(0.48, refRatio * widthMult))).toFixed(3);
    const offsetX = +((targetCx - headMidX) / headBox.width).toFixed(3);
    const offsetY = kind === "hat" ? 0.43 : 0.24;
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
export function castFromBook(state = {}, opts = {}) {
  const { story = null, sources = {}, recolours = [], accessories = [] } = state || {};
  const palette = resolveBookPaletteKey(state, opts);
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
        const preparedSvg = prepareAccessorySvg(acc.svg, kind, recolors, palette);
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
      palette,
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
      padding: 16px 20px 22px;
      gap: 14px;
      overflow: hidden;
      font-family: "Plus Jakarta Sans", ui-sans-serif, system-ui, -apple-system, sans-serif;
      color: var(--ui-ink, #1c1917);
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    #${OVERLAY_ID} .th-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(20, 17, 15, 0.46);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      opacity: 0;
      transition: opacity 0.34s ease;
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
      gap: 8px 12px;
      padding: 7px 10px 7px 16px;
      border-radius: 13px;
      background: var(--ui-bg, rgba(252, 250, 246, 0.97));
      border: 1px solid var(--ui-border-strong, rgba(28, 25, 23, 0.16));
      box-shadow: var(--ui-shadow, 0 12px 32px rgba(28, 25, 23, 0.14), 0 2px 6px rgba(28, 25, 23, 0.06));
      opacity: 0;
      transform: translateY(-10px);
      transition: opacity 0.32s ease, transform 0.36s cubic-bezier(0.22, 1, 0.36, 1);
    }
    #${OVERLAY_ID}.ready .th-toolbar {
      opacity: 1;
      transform: translateY(0);
    }

    #${OVERLAY_ID} .th-brand {
      display: inline-flex;
      align-items: baseline;
      gap: 9px;
      padding-right: 4px;
      white-space: nowrap;
    }
    #${OVERLAY_ID} .th-brand strong {
      font-family: "Fraunces", Georgia, serif;
      font-size: 15.5px;
      font-weight: 500;
      color: var(--ui-ink, #1c1917);
      letter-spacing: -0.015em;
    }
    #${OVERLAY_ID} .th-brand span {
      font-size: 12px;
      font-weight: 500;
      color: var(--ui-ink-muted, #8a8278);
    }

    #${OVERLAY_ID} .th-sep {
      width: 1px;
      height: 20px;
      background: var(--ui-border, rgba(28, 25, 23, 0.12));
      flex-shrink: 0;
    }

    #${OVERLAY_ID} .th-controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 7px;
    }

    #${OVERLAY_ID} .th-seg {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 3px;
      border-radius: 9px;
      background: var(--ui-bg-hover, rgba(28, 25, 23, 0.06));
      border: 1px solid var(--ui-border, rgba(28, 25, 23, 0.08));
    }
    #${OVERLAY_ID} .th-seg button {
      appearance: none;
      border: 0;
      background: transparent;
      color: var(--ui-ink-2, #57534e);
      font: 500 12px/1 "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif;
      height: 26px;
      padding: 0 10px;
      border-radius: 6px;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;
    }
    #${OVERLAY_ID} .th-seg button:hover:not(.on) {
      color: var(--ui-ink, #1c1917);
    }
    #${OVERLAY_ID} .th-seg button.on {
      background: #ffffff;
      color: #1c1917;
      font-weight: 600;
      box-shadow: 0 1px 3px rgba(28, 25, 23, 0.10);
    }
    :root.night-theme #${OVERLAY_ID} .th-seg button.on {
      background: var(--ui-active-bg, #f4efe3);
      color: var(--ui-active-ink, #141e30);
    }
    #${OVERLAY_ID} .th-seg.th-char-seg {
      background: rgba(184, 67, 46, 0.08);
      border-color: rgba(184, 67, 46, 0.22);
    }
    #${OVERLAY_ID} .th-seg.th-char-seg[hidden] {
      display: none;
    }
    #${OVERLAY_ID} .th-seg.th-char-seg button {
      height: 26px;
      padding: 0 9px;
      font-size: 11.5px;
      color: var(--ui-ink-2, #57534e);
    }
    #${OVERLAY_ID} .th-seg.th-char-seg button.on {
      background: #b8432e;
      color: #faf7f2;
      box-shadow: 0 1px 3px rgba(184, 67, 46, 0.25);
    }

    #${OVERLAY_ID} .th-btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 32px;
      padding: 0 11px;
      border-radius: 8px;
      border: 1px solid var(--ui-border-strong, rgba(28, 25, 23, 0.16));
      background: transparent;
      color: var(--ui-ink-2, #57534e);
      font: 500 12.5px/1 "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease, transform 0.12s ease;
    }
    #${OVERLAY_ID} .th-btn svg {
      width: 14px;
      height: 14px;
      flex-shrink: 0;
    }
    #${OVERLAY_ID} .th-btn:hover {
      background: var(--ui-bg-hover, rgba(28, 25, 23, 0.06));
      border-color: var(--ui-border-strong, rgba(28, 25, 23, 0.28));
      color: var(--ui-ink, #1c1917);
    }
    #${OVERLAY_ID} .th-btn:active { transform: scale(0.98); }
    #${OVERLAY_ID} .th-btn.primary {
      background: var(--ui-active-bg, #1c1917);
      border-color: var(--ui-active-bg, #1c1917);
      color: var(--ui-active-ink, #faf7f2);
      font-weight: 600;
      padding: 0 13px;
    }
    #${OVERLAY_ID} .th-btn.primary:hover {
      background: #b8432e;
      border-color: #b8432e;
      color: #faf7f2;
    }
    #${OVERLAY_ID} .th-btn.ghost {
      width: 32px;
      padding: 0;
      border-color: var(--ui-border, rgba(28, 25, 23, 0.12));
      color: var(--ui-ink-2, #57534e);
      font-size: 17px;
      line-height: 1;
    }
    #${OVERLAY_ID} .th-btn.ghost:hover {
      background: var(--ui-bg-hover, rgba(28, 25, 23, 0.06));
      color: var(--ui-ink, #1c1917);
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
      border-radius: 4px;
      box-shadow:
        0 28px 64px rgba(20, 17, 15, 0.34),
        0 6px 18px rgba(20, 17, 15, 0.16),
        0 0 0 1px rgba(28, 25, 23, 0.10);
      overflow: hidden;
      transform: translateY(28px) scale(0.96) rotate(-1.2deg);
      opacity: 0;
      transition: transform 0.56s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.38s ease;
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
      bottom: 16px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 4;
      font: 500 12px/1 "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif;
      color: var(--ui-active-ink, #faf7f2);
      background: var(--ui-active-bg, #1c1917);
      padding: 7px 14px;
      border-radius: 8px;
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.2);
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
      background: #fcfaf6;
      color: #1c1917;
      border: 1px solid rgba(28, 25, 23, 0.14);
      padding: 26px 32px;
      border-radius: 14px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.28);
      text-align: center;
      max-width: 380px;
    }
    #${OVERLAY_ID} .th-empty strong {
      font-family: "Fraunces", Georgia, serif;
      font-size: 19px;
      font-weight: 500;
    }
    #${OVERLAY_ID} .th-empty p { margin: 8px 0 18px; font-size: 14px; color: #57534e; line-height: 1.5; }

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
      #${OVERLAY_ID} .cast-figure *,
      #${OVERLAY_ID} .puppet-piece,
      #${OVERLAY_ID} .puppet-piece * {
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
 * @param {object} [opts]  - `{ skipAnimation?: boolean, paper?: "A4"|"Letter", mode?: "standup"|"puppet", characterId?: string, title?: string, onClose?: () => void }`
 */
export function openTakeHome(state, opts = {}) {
  if (activeHandle) activeHandle.close();
  ensureStyles();

  const bookState = state || (typeof window !== "undefined" ? window.bookState?.() : null) || {};
  const palette = resolveBookPaletteKey(bookState, opts);
  const paper = opts.paper || "A4";
  const storyTitle = bookState.story?.title || "Paper Tales";
  const shortTitle = storyTitle.length > 30 ? storyTitle.slice(0, 29).trimEnd() + "…" : storyTitle;
  const sheetTitle = opts.title || shortTitle;
  const sheetSubtitle = `CUT-OUT CAST · ${paper} 1:1`;
  const filePrefix = slugify(storyTitle);

  const characters = castFromBook(bookState, { palette });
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
    return (activeHandle = {
      overlay,
      characters,
      sheetSvg: "",
      getSheetSvg: () => "",
      getCutSvg: () => "",
      getMode: () => "standup",
      setMode: () => {},
      setView: () => {},
      setCharacter: () => {},
      ready: Promise.resolve(),
      skipAnimation: () => {},
      close,
    });
  }

  let currentMode = opts.mode === "puppet" ? "puppet" : "standup";
  let currentView = opts.view === "cut" ? "cut" : "sheet";
  let selectedCharIdx = 0;
  if (opts.characterId) {
    const found = characters.findIndex(c => c.id === opts.characterId);
    if (found >= 0) selectedCharIdx = found;
  } else if (typeof opts.characterIndex === "number" && opts.characterIndex >= 0 && opts.characterIndex < characters.length) {
    selectedCharIdx = opts.characterIndex;
  }

  // Cached SVG generators for both Stand-Up Cast and Movable Puppet modes
  let cachedStandupSheet = null;
  let cachedStandupCut = null;
  const puppetSheetCache = new Map();
  const puppetCutCache = new Map();

  const getStandupSheetSvg = () => {
    if (!cachedStandupSheet) {
      cachedStandupSheet = castSheet(characters, { paper, palette, title: sheetTitle, subtitle: sheetSubtitle });
    }
    return cachedStandupSheet;
  };
  const getStandupCutSvg = () => {
    if (!cachedStandupCut) {
      cachedStandupCut = cutFile(characters, { paper, palette });
    }
    return cachedStandupCut;
  };
  const getPuppetSheetSvg = (idx = selectedCharIdx) => {
    const safeIdx = Math.max(0, Math.min(characters.length - 1, idx));
    if (!puppetSheetCache.has(safeIdx)) {
      const char = characters[safeIdx];
      const puppetOpts = { paper, palette, mode: "puppet" };
      if (paper !== "A4") puppetOpts.subtitle = `${paper} · 1:1 · SPLIT-PIN PUPPET`;
      puppetSheetCache.set(safeIdx, castSheet([char], puppetOpts));
    }
    return puppetSheetCache.get(safeIdx);
  };
  const getPuppetCutSvg = (idx = selectedCharIdx) => {
    const safeIdx = Math.max(0, Math.min(characters.length - 1, idx));
    if (!puppetCutCache.has(safeIdx)) {
      const char = characters[safeIdx];
      puppetCutCache.set(safeIdx, cutFile([char], { paper, palette, mode: "puppet" }));
    }
    return puppetCutCache.get(safeIdx);
  };

  const getSheetSvg = () => (currentMode === "puppet" ? getPuppetSheetSvg() : getStandupSheetSvg());
  const getCutSvg = () => (currentMode === "puppet" ? getPuppetCutSvg() : getStandupCutSvg());

  const shortCharLabel = char => {
    const raw = (char?.name || titleCase(char?.id || "Character")).trim();
    const first = raw.split(/\s+/)[0];
    return first.length >= 3 && raw.length > 13 ? first : raw;
  };

  const parseSvgNode = (svgMarkup) => {
    const raw = String(svgMarkup || "");
    let parsed = new DOMParser().parseFromString(raw, "image/svg+xml");
    let svg = parsed.querySelector("parsererror") ? null : parsed.querySelector("svg");
    if (!svg) {
      parsed = new DOMParser().parseFromString(raw, "text/html");
      svg = parsed.body?.querySelector("svg") || null;
    }
    if (!svg) return null;
    svg.querySelectorAll("script, foreignObject").forEach(n => n.remove());
    return document.importNode(svg, true);
  };

  const makeSvgIcon = (markup) => parseSvgNode(markup);

  const initialSvg = currentView === "cut" ? getCutSvg() : getSheetSvg();
  const brandSubtitleText = () => {
    if (currentMode === "puppet") {
      const ch = characters[selectedCharIdx] || characters[0];
      return `${ch.name} · Split-Pin Puppet · ${paper} 1:1`;
    }
    return `${storyTitle} · ${paper} 1:1`;
  };

  const mk = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };

  const backdrop = mk("div", "th-backdrop");
  const toolbar = mk("header", "th-toolbar");

  const brand = mk("div", "th-brand");
  brand.append(mk("strong", "", "Cut-Out Sheet"));
  const brandSubEl = mk("span", "", brandSubtitleText());
  brandSubEl.dataset.role = "brand-sub";
  brand.append(brandSubEl);

  const sep1 = mk("span", "th-sep");
  sep1.setAttribute("aria-hidden", "true");

  const controls = mk("div", "th-controls");

  const modeSeg = mk("div", "th-seg");
  modeSeg.dataset.group = "mode";
  modeSeg.setAttribute("role", "tablist");
  modeSeg.setAttribute("aria-label", "Cut-out mode");
  for (const [m, label] of [["standup", "Stand-Up Cast"], ["puppet", "Movable Puppet"]]) {
    const b = mk("button", currentMode === m ? "on" : "", label);
    b.type = "button";
    b.dataset.mode = m;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(currentMode === m));
    modeSeg.append(b);
  }
  controls.append(modeSeg);

  if (characters.length > 1) {
    const charSegEl = mk("div", "th-seg th-char-seg");
    charSegEl.setAttribute("role", "tablist");
    charSegEl.setAttribute("aria-label", "Choose puppet character");
    charSegEl.hidden = currentMode !== "puppet";
    characters.forEach((c, idx) => {
      const b = mk("button", idx === selectedCharIdx ? "on" : "", shortCharLabel(c));
      b.type = "button";
      b.dataset.charIdx = String(idx);
      b.dataset.charId = String(c.id || "");
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(idx === selectedCharIdx));
      charSegEl.append(b);
    });
    controls.append(charSegEl);
  }

  const viewSeg = mk("div", "th-seg");
  viewSeg.dataset.group = "view";
  viewSeg.setAttribute("role", "tablist");
  viewSeg.setAttribute("aria-label", "Sheet view");
  for (const [v, label] of [["sheet", "Sheet"], ["cut", "Cut File"]]) {
    const b = mk("button", currentView === v ? "on" : "", label);
    b.type = "button";
    b.dataset.view = v;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(currentView === v));
    viewSeg.append(b);
  }
  controls.append(viewSeg);

  const sep2 = mk("span", "th-sep");
  sep2.setAttribute("aria-hidden", "true");
  controls.append(sep2);

  const makeActionBtn = (cls, action, label, iconSvg, title) => {
    const b = mk("button", cls);
    b.type = "button";
    b.dataset.action = action;
    if (title) b.title = title;
    const icon = iconSvg ? makeSvgIcon(iconSvg) : null;
    if (icon) b.append(icon);
    b.append(mk("span", "", label));
    return b;
  };

  controls.append(
    makeActionBtn(
      "th-btn primary", "print", `Print ${paper}`,
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7"/></svg>'
    ),
    makeActionBtn(
      "th-btn", "cut", "Cut file",
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="7" r="2.6"/><circle cx="6" cy="17" r="2.6"/><path d="M8.3 8.6L20 17"/><path d="M8.3 15.4L20 7"/></svg>',
      "Download cutting-machine SVG"
    ),
    makeActionBtn(
      "th-btn", "svg", "SVG",
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 20h16"/></svg>',
      "Download printable SVG"
    )
  );
  const closeBtn = mk("button", "th-btn ghost", "×");
  closeBtn.type = "button";
  closeBtn.dataset.action = "close";
  closeBtn.setAttribute("aria-label", "Close");
  controls.append(closeBtn);

  toolbar.append(brand, sep1, controls);

  const stage = mk("main", "th-stage");
  const sheetFrame = mk("div", `th-sheet-frame${currentView === "cut" ? " cut-mode" : ""}`);
  sheetFrame.id = "th-sheet-frame";
  const initNode = parseSvgNode(initialSvg);
  if (initNode) sheetFrame.append(initNode);
  stage.append(sheetFrame);

  const flyLayerEl = mk("div", "th-fly-layer");
  flyLayerEl.setAttribute("aria-hidden", "true");
  const hintEl = mk("div", "th-hint", "Lifting your cast onto paper… click to skip");

  overlay.replaceChildren(backdrop, toolbar, stage, flyLayerEl, hintEl);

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
  const brandSub = overlay.querySelector('[data-role="brand-sub"]');
  const charSeg = overlay.querySelector(".th-char-seg");

  const renderFrame = () => {
    frame.classList.toggle("cut-mode", currentView === "cut");
    const svgNode = parseSvgNode(currentView === "cut" ? getCutSvg() : getSheetSvg());
    if (svgNode) frame.replaceChildren(svgNode);
    else frame.replaceChildren();
    if (brandSub) brandSub.textContent = brandSubtitleText();
    if (charSeg) charSeg.hidden = currentMode !== "puppet";

    overlay.querySelectorAll('.th-seg[data-group="mode"] button').forEach(btn => {
      const on = btn.dataset.mode === currentMode;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-selected", String(on));
    });
    overlay.querySelectorAll('.th-seg[data-group="view"] button').forEach(btn => {
      const on = btn.dataset.view === currentView;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-selected", String(on));
    });
    overlay.querySelectorAll(".th-char-seg button").forEach(btn => {
      const on = Number(btn.dataset.charIdx) === selectedCharIdx;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-selected", String(on));
    });
  };

  const setView = view => {
    currentView = view === "cut" ? "cut" : "sheet";
    renderFrame();
  };

  const setMode = mode => {
    currentMode = mode === "puppet" ? "puppet" : "standup";
    renderFrame();
  };

  const setCharacter = indexOrId => {
    if (typeof indexOrId === "number") {
      if (indexOrId >= 0 && indexOrId < characters.length) selectedCharIdx = indexOrId;
    } else if (typeof indexOrId === "string") {
      const idx = characters.findIndex(c => c.id === indexOrId || c.name.toLowerCase() === indexOrId.toLowerCase());
      if (idx >= 0) selectedCharIdx = idx;
    }
    renderFrame();
  };

  const buildDownloadName = kind => {
    if (currentMode === "puppet") {
      const ch = characters[selectedCharIdx] || characters[0];
      const charPart = selectedCharIdx === 0 ? "" : `-${slugify(ch.id || ch.name)}`;
      return kind === "cut"
        ? `${filePrefix}${charPart}-puppet-cut-file-${paper}.svg`
        : `${filePrefix}${charPart}-puppet-sheet-${paper}.svg`;
    }
    return kind === "cut"
      ? `${filePrefix}-cut-file-${paper}.svg`
      : `${filePrefix}-cast-sheet-${paper}.svg`;
  };

  const print = () => {
    if (currentView !== "sheet") setView("sheet");
    window.print();
  };
  const downloadCutFile = () => downloadSvg(getCutSvg(), buildDownloadName("cut"));
  const downloadSheet = () => downloadSvg(getSheetSvg(), buildDownloadName("sheet"));

  overlay.querySelectorAll('.th-seg[data-group="mode"] button').forEach(btn => {
    btn.onclick = () => setMode(btn.dataset.mode);
  });
  overlay.querySelectorAll('.th-seg[data-group="view"] button').forEach(btn => {
    btn.onclick = () => setView(btn.dataset.view);
  });
  overlay.querySelectorAll(".th-char-seg button").forEach(btn => {
    btn.onclick = () => setCharacter(Number(btn.dataset.charIdx));
  });
  overlay.querySelector('[data-action="print"]').onclick = print;
  overlay.querySelector('[data-action="cut"]').onclick = downloadCutFile;
  overlay.querySelector('[data-action="svg"]').onclick = downloadSheet;
  overlay.querySelector('[data-action="close"]').onclick = close;

  // ---------- Choreographed ~1.5s paper finale (skippable) ----------
  const reduceMotion = opts.skipAnimation || currentMode === "puppet" || currentView === "cut" || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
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
        const fadeOut = card.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 200,
          easing: "ease",
          fill: "forwards",
        });
        anims.push(fadeOut);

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

  const handle = {
    overlay,
    characters,
    get sheetSvg() { return getSheetSvg(); },
    getSheetSvg,
    getCutSvg,
    getMode: () => currentMode,
    getView: () => currentView,
    getSelectedCharacter: () => characters[selectedCharIdx] || characters[0],
    ready,
    skipAnimation: finishAnimation,
    setMode,
    setView,
    setCharacter,
    print,
    downloadCutFile,
    downloadSheet,
    close,
  };
  return (activeHandle = handle);
}
