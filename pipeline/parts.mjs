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
// prompt is kept (so "a tall fir tree" keeps its "tree" parts, a grass clump keeps "grass").
export const SCENERY_WORDS = ["tree", "trees", "pine", "fir", "forest", "bush", "shrub", "hedge", "grass", "reed", "reeds",
  "flower", "flowers", "water", "river", "lake", "pond", "sea", "ocean", "wave", "waves", "ripple", "rock", "rocks", "stone", "stones",
  "boulder", "pebble", "ground", "soil", "dirt", "earth", "mud", "hill", "hills", "mountain", "mountains", "cliff", "shore", "bank",
  "riverbank", "sand", "beach", "sky", "cloud", "clouds", "sun", "moon", "star", "stars", "fence", "path", "road", "background",
  "landscape", "terrain", "field", "meadow", "snow", "bunting"];
const words = s => (s || "").toLowerCase().match(/[a-z]+/g) || [];

/** Which named parts are scenery for this prompt (names whose words hit SCENERY_WORDS but not the prompt). */
export function sceneryNames(svg, prompt = "", extra = []) {
  const keep = new Set(words(prompt).flatMap(w => [w, w.replace(/s$/, "")])), bad = new Set([...SCENERY_WORDS, ...extra.map(w => w.toLowerCase())]);
  return parts(svg).map(p => p.name).filter(n => words(n).some(w => bad.has(w) && !keep.has(w) && !keep.has(w.replace(/s$/, ""))));
}

/** Remove named scenery groups (and optionally unnamed fill-ins). Returns {svg, removed:[names]}. */
export function stripScenery(svg, { prompt = "", extra = [], names = null, dropUnnamed = false } = {}) {
  const drop = new Set(names ?? sceneryNames(svg, prompt, extra));
  let out = "", at = 0;
  for (const g of topGroups(svg)) {
    if ((g.name && drop.has(g.name)) || (!g.name && dropUnnamed)) { out += svg.slice(at, g.start); at = g.end; }
  }
  return { svg: out + svg.slice(at), removed: [...drop] };
}

/** One-line verdict used by prefetch/status: is this a usable single object or a scene? */
export function summarize(svg, prompt = "") {
  const groups = topGroups(svg), named = groups.filter(g => g.name);
  const list = parts(svg), scenery = sceneryNames(svg, prompt);
  const sceneryGroups = named.filter(g => scenery.includes(g.name)).length;
  const isScene = scenery.length >= 2 || (named.length > 0 && sceneryGroups / named.length > 0.25);
  return { parts: list, groups: groups.length, named: named.length, unnamed: groups.length - named.length, scenery, sceneryGroups, isScene };
}
