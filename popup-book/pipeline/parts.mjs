// Part list from a raw F13 SVG. Each top-level <g> (child of the root <svg>) is one part and carries its
// name as the first comment inside it: <g id="component-7"><g fill=..><!--scarf--><path/></g></g>.
// Groups without a comment are background fill-ins. Works on plain strings (Node or browser, no DOM).

/** Top-level groups: [{name|null, start, end}] (offsets into the svg string). */
export function topGroups(svg) {
  const out = [], re = /<!--[\s\S]*?-->|<g\b[^>]*?(\/?)>|<\/g\s*>/g;
  let depth = 0, start = -1, m;
  while ((m = re.exec(svg))) {
    const tag = m[0];
    if (tag.startsWith("<!--")) continue;            // skip comments while scanning tags
    if (tag.startsWith("</")) { if (depth > 0 && --depth === 0) out.push({ start, end: re.lastIndex }); }
    else if (m[1]) { if (depth === 0) out.push({ start: m.index, end: re.lastIndex }); }
    else if (depth++ === 0) start = m.index;
  }
  return out.map(g => ({ ...g, name: svg.slice(g.start, g.end).match(/<!--([\s\S]*?)-->/)?.[1].trim() || null }));
}

/** Named parts in order of first appearance: [{name, count}]. Unnamed fill-ins are not listed. */
export function parts(svg) {
  const counts = new Map();
  for (const { name } of topGroups(svg)) if (name) counts.set(name, (counts.get(name) || 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count }));
}

// Names that mean "F13 drew a scene around my object". A word that also appears in the asset's own
// prompt (including compounds like snowman->snow, wildflowers->flower, treehouse->tree) is kept.
export const SCENERY_WORDS = ["tree", "trees", "pine", "fir", "forest", "bush", "shrub", "hedge", "grass", "reed", "reeds",
  "flower", "flowers", "water", "river", "lake", "pond", "sea", "ocean", "wave", "waves", "ripple", "rock", "rocks", "stone", "stones",
  "boulder", "pebble", "ground", "soil", "dirt", "earth", "mud", "hill", "hills", "mountain", "mountains", "cliff", "shore", "bank",
  "riverbank", "sand", "beach", "sky", "cloud", "clouds", "sun", "moon", "star", "stars", "fence", "path", "road", "background",
  "backdrop", "landscape", "terrain", "field", "meadow", "snow", "bunting"];

// Foreground anatomical, clothing, and structural words: a part containing any of these belongs to
// the subject itself (e.g. "snow body", "snow head", "flower disk", "rear mud flap", "star emblem")
// and must NEVER be stripped as scenery unless explicitly named by caller.
const FOREGROUND_PART_RE = /\b(body|head|face|eye|eyes|pupil|iris|brow|eyebrow|nose|snout|muzzle|mouth|smile|cheek|chin|ear|ears|neck|chest|belly|tummy|torso|back|arm|arms|hand|hands|finger|paw|paws|leg|legs|foot|feet|hoof|claw|wing|wings|tail|feather|fur|wool|mane|horn|antler|beak|bill|whisker|shell|fin|tentacle|hat|cap|hood|crown|tiara|scarf|cloak|cape|coat|dress|gown|robe|shirt|vest|apron|tunic|skirt|trousers|pants|shorts|shoe|boot|slipper|mitten|glove|ribbon|bow|tie|belt|collar|button|pocket|sleeve|flap|fender|wheel|spoke|basket|handle|lantern|lamp|flame|wick|chimney|glass|dome|wand|staff|emblem|badge|patch|pattern|print|trim|border|motif|stripe|spot|disk|petal|stem|center|seed|core|pit|frame|window|door|roof|wall|spire|tower|mast|sail|hull|deck|plinth|base|pedestal)\b/i;

// Compound & semantic prompt cues so e.g. "snowman" keeps snow, "wildflowers"/"floral"/"daisies" keep flower,
// "treehouse" keeps tree, "volcano"/"campfire"/"lighthouse" keep rock/stone.
const PROMPT_KEEP_RULES = [
  [/snow|winter|frost|arctic|polar|igloo|glacier|iceberg/, ["snow"]],
  [/flower|floral|blossom|daisy|daisies|rose|tulip|lily|buttercup|bluebell|petal|bouquet|wreath|sunflower/, ["flower", "flowers"]],
  [/tree|oak|pine|fir|willow|palm|baobab|cherry|bonsai|forest|branch|foliage/, ["tree", "trees", "pine", "fir", "forest"]],
  [/bush|shrub|hedge|fern|ivy|vine|moss|leafy|meadow|garden|grass|reed|cattail|kelp/, ["bush", "shrub", "hedge", "grass", "reed", "reeds", "meadow", "field"]],
  [/star|constellation|comet|galaxy|celestial|cosmos|astro/, ["star", "stars"]],
  [/moon|lunar|crescent/, ["moon"]],
  [/\bsun|sunny|solar/, ["sun"]],
  [/cloud|mist|fog|vapor|steam|smoke/, ["cloud", "clouds"]],
  [/rock|stone|volcan|campfire|firepit|cairn|boulder|pebble|crystal|cliff|castle|tower|bridge|fountain|lighthouse|pyramid|chimney|wall|cave/, ["rock", "rocks", "stone", "stones", "boulder", "pebble", "cliff"]],
  [/water|wave|sea|ocean|river|pond|lake|fountain|whale|mermaid|boat|ship|splash|spout|puddle|coral|reef|shell/, ["water", "wave", "waves", "ripple", "sea", "ocean", "river", "pond", "lake"]],
  [/sand|beach|desert|dune|pyramid/, ["sand", "beach"]],
  [/fence|gate|picket|corral/, ["fence"]],
  [/bunting|banner|pennant|flag|garland|tent|circus/, ["bunting"]],
];

const BG_NAME_RE = /^(?:bg|background|backdrop|canvas|paper\s+background|white\s+background|sky\s+background|frame\s+background)$/i;

const words = s => (s || "").toLowerCase().match(/[a-z]+/g) || [];

function keepSetForPrompt(prompt = "") {
  const low = String(prompt || "").toLowerCase();
  const keep = new Set(words(low).flatMap(w => [w, w.replace(/s$/, "")]));
  for (const [re, kept] of PROMPT_KEEP_RULES) {
    if (re.test(low)) for (const w of kept) keep.add(w);
  }
  return keep;
}

function parseViewBox(svg) {
  const m = svg.match(/viewBox\s*=\s*["']([^"']+)["']/i);
  if (m) {
    const nums = m[1].trim().split(/[\s,]+/).map(Number);
    if (nums.length === 4 && nums.every(Number.isFinite) && nums[2] > 0 && nums[3] > 0) {
      return { x: nums[0], y: nums[1], w: nums[2], h: nums[3] };
    }
  }
  const wm = svg.match(/\bwidth\s*=\s*["']([\d.]+)/i);
  const hm = svg.match(/\bheight\s*=\s*["']([\d.]+)/i);
  return { x: 0, y: 0, w: wm ? Number(wm[1]) || 1024 : 1024, h: hm ? Number(hm[1]) || 688 : 688 };
}

/** True ONLY if a <rect> tag spans virtually the entire SVG canvas (genuine background plane). */
function isFullCanvasRectTag(tag, vb) {
  const getAttr = name => tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, "i"))?.[1] ?? null;
  const wAttr = getAttr("width"), hAttr = getAttr("height");
  if (!wAttr || !hAttr) return false;
  const w = wAttr.endsWith("%") ? (parseFloat(wAttr) / 100) * vb.w : parseFloat(wAttr);
  const h = hAttr.endsWith("%") ? (parseFloat(hAttr) / 100) * vb.h : parseFloat(hAttr);
  if (!Number.isFinite(w) || !Number.isFinite(h)) return false;
  if (w < vb.w * 0.92 || h < vb.h * 0.92) return false;
  const x = parseFloat(getAttr("x") ?? "0") || 0;
  const y = parseFloat(getAttr("y") ?? "0") || 0;
  return x <= vb.x + vb.w * 0.05 && y <= vb.y + vb.h * 0.05;
}

/** True ONLY if a top-level <g> contains a single full-canvas rectangular background plane (never central character shapes). */
function isFullCanvasBackgroundGroup(chunk, name, vb) {
  // Never strip a named foreground / anatomical part
  if (name && FOREGROUND_PART_RE.test(name)) return false;
  if (name && !BG_NAME_RE.test(name)) return false;
  // Must not contain multiple distinct fill colors (multi-colored foreground artwork)
  const realFills = new Set(
    [...chunk.matchAll(/\bfill\s*=\s*["']([^"']+)["']/gi)]
      .map(m => m[1].trim().toLowerCase())
      .filter(f => f && f !== "none" && f !== "#000000" && f !== "#000" && f !== "black")
  );
  if (realFills.size > 1) return false;
  // Case 1: single full-canvas <rect>
  const rects = [...chunk.matchAll(/<rect\b[^>]*>/gi)];
  const otherShapes = (chunk.match(/<(?:path|circle|ellipse|polygon|polyline)\b/gi) || []).length;
  if (rects.length === 1 && otherShapes === 0 && isFullCanvasRectTag(rects[0][0], vb)) return true;
  // Case 2: single simple 4-corner full-canvas box <path> (no curves C/Q/A/S/T) touching canvas perimeter
  const paths = [...chunk.matchAll(/<path\b[^>]*\bd\s*=\s*["']([^"']+)["'][^>]*>/gi)];
  if (paths.length === 1 && rects.length === 0) {
    const d = paths[0][1];
    if (/[CQASTcqast]/.test(d)) return false;
    const nums = d.match(/-?\d+(?:\.\d+)?/g);
    if (!nums || nums.length < 8 || nums.length > 14) return false;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const px = +nums[i], py = +nums[i + 1];
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (py < minY) minY = py; if (py > maxY) maxY = py;
    }
    const coversW = (maxX - minX) >= vb.w * 0.94 && minX <= vb.x + vb.w * 0.04;
    const coversH = (maxY - minY) >= vb.h * 0.94 && minY <= vb.y + vb.h * 0.04;
    return coversW && coversH;
  }
  return false;
}

/** Which named parts are scenery for this prompt (names whose words hit SCENERY_WORDS but not the prompt or foreground anatomy). */
export function sceneryNames(svg, prompt = "", extra = []) {
  const keep = keepSetForPrompt(prompt);
  const bad = new Set([...SCENERY_WORDS, ...extra.map(w => w.toLowerCase())]);
  return parts(svg).map(p => p.name).filter(n => {
    if (BG_NAME_RE.test(n)) return !keep.has("background") && !keep.has("backdrop");
    if (FOREGROUND_PART_RE.test(n)) return false;
    const nWords = words(n);
    return nWords.some(w => bad.has(w) && !keep.has(w) && !keep.has(w.replace(/s$/, "")));
  });
}

/** Remove genuine full-canvas background rects & named scenery groups (never character body/pale shapes). Returns {svg, removed:[names]}. */
export function stripScenery(svg, { prompt = "", extra = [], names = null, dropUnnamed = false } = {}) {
  const vb = parseViewBox(svg);
  const groups = topGroups(svg);
  const drop = new Set(names ?? sceneryNames(svg, prompt, extra));
  const toDrop = [];
  const removed = new Set();

  for (const g of groups) {
    const chunk = svg.slice(g.start, g.end);
    const isNamedDrop = Boolean(g.name && drop.has(g.name));
    const isUnnamedDrop = !g.name && dropUnnamed;
    const isFullBg = isFullCanvasBackgroundGroup(chunk, g.name, vb);
    if (isNamedDrop || isUnnamedDrop || isFullBg) {
      toDrop.push(g);
      if (g.name) removed.add(g.name);
      else if (isFullBg) removed.add("background-rect");
    }
  }

  // Safety guard: never strip every single group in an SVG (would leave an invisible empty asset!)
  if (groups.length > 0 && toDrop.length >= groups.length) {
    return { svg, removed: [] };
  }

  let out = "", at = 0;
  for (const g of toDrop) {
    out += svg.slice(at, g.start);
    at = g.end;
  }
  out += svg.slice(at);

  // Also strip any bare top-level full-canvas <rect> outside <g> (e.g., <rect width="100%" height="100%" fill="#fff"/>)
  const firstG = out.search(/<g\b/i);
  if (firstG > 0) {
    const head = out.slice(0, firstG);
    const cleanedHead = head.replace(/<rect\b[^>]*\/?>(?:<\/rect>)?/gi, m => {
      if (isFullCanvasRectTag(m, vb)) { removed.add("background-rect"); return ""; }
      return m;
    });
    out = cleanedHead + out.slice(firstG);
  }

  return { svg: out, removed: [...removed] };
}

/** One-line verdict used by prefetch/status: is this a usable single object or a scene? */
export function summarize(svg, prompt = "") {
  const groups = topGroups(svg), named = groups.filter(g => g.name);
  const list = parts(svg), scenery = sceneryNames(svg, prompt);
  const sceneryGroups = named.filter(g => scenery.includes(g.name)).length;
  const isScene = scenery.length >= 2 || (named.length > 0 && sceneryGroups / named.length > 0.25);
  return { parts: list, groups: groups.length, named: named.length, unnamed: groups.length - named.length, scenery, sceneryGroups, isScene };
}
