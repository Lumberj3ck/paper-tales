// Draw and cache every asset of every starter, so the demo never waits on F13.
//   node pipeline/prefetch.mjs            draw what's missing (seeds from style-test/assets first)
//   node pipeline/prefetch.mjs --force    redraw everything
// Prints a report (parts, scene detection) and writes pipeline/prefetch-report.json.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { draw, hashPrompt, isCached, writeCache } from "./f13.mjs";
import { starters, assetsOf } from "./planner.mjs";
import { summarize } from "./parts.mjs";

const force = process.argv.includes("--force");

// Drawings already made during the style test (exact prompts from style-test/gen.mjs): reuse, don't pay twice.
const SEEDS = {
  "a small chubby fox kit with a fluffy tail and big shiny eyes, wearing a scarf and a satchel, cute and charming, side view": "fox-c",
  "a small arched wooden footbridge, storybook style, side view, isolated object": "arch-bridge",
  "a tall fir tree": "pine-2",
  "a group of three small red toadstool mushrooms": "mushrooms",
};
for (const [prompt, name] of Object.entries(SEEDS)) {
  const file = fileURLToPath(new URL(`../style-test/assets/${name}.svg`, import.meta.url));
  if (!force && !isCached(hashPrompt(prompt)) && existsSync(file)) {
    await writeCache(prompt, readFileSync(file, "utf8"), { seededFrom: `style-test/assets/${name}.svg` });
    console.log(`seeded  ${name}.svg → cache`);
  }
}

// unique prompts across all starters (shared assets like the fir are drawn once)
const todo = new Map();
for (const [sid, story] of Object.entries(starters()))
  for (const a of assetsOf(story)) {
    const t = todo.get(a.prompt) || { prompt: a.prompt, uses: [] };
    t.uses.push(`${sid}/${a.id}`); todo.set(a.prompt, t);
  }

const t0 = Date.now();
console.log(`${todo.size} unique assets, ${[...todo.keys()].filter(p => isCached(hashPrompt(p))).length} cached. Drawing the rest (max 2 in flight)…`);
const results = await Promise.all([...todo.values()].map(async t => {
  try {
    const { svg, cached, ms } = await draw(t.prompt, { force });
    const s = summarize(svg, t.prompt);
    const r = { ...t, ok: true, cached, seconds: +(ms / 1000).toFixed(1), groups: s.groups, named: s.named, unnamed: s.unnamed,
      parts: s.parts, scenery: s.scenery, isScene: s.isScene, bytes: svg.length, hash: hashPrompt(t.prompt) };
    console.log(`${cached ? "cache " : "drawn "} ${t.uses.join(",").padEnd(28)} ${String(s.named).padStart(3)} named/${String(s.unnamed).padStart(3)} fill  ${s.isScene ? "SCENE: " + s.scenery.join(", ") : "single object"}${cached ? "" : `  ${r.seconds}s`}`);
    return r;
  } catch (e) {
    console.log(`FAILED  ${t.uses.join(",")}: ${e.message}`);
    return { ...t, ok: false, error: e.message };
  }
}));

writeFileSync(new URL("./prefetch-report.json", import.meta.url), JSON.stringify({ date: new Date().toISOString(), results }, null, 1));
console.log(`\n| asset | prompt | parts (named / fill-ins) | verdict | top part names |\n|---|---|---|---|---|`);
for (const r of results) console.log(r.ok
  ? `| ${r.uses.join(", ")} | ${r.prompt} | ${r.named} / ${r.unnamed} | ${r.isScene ? `scene (${r.scenery.join(", ")})` : "single object"} | ${r.parts.slice(0, 8).map(p => p.count > 1 ? `${p.name}×${p.count}` : p.name).join(", ")} |`
  : `| ${r.uses.join(", ")} | ${r.prompt} | – | FAILED: ${r.error} | |`);
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} ok in ${((Date.now() - t0) / 1000).toFixed(0)} s${failed ? `, ${failed} failed` : ""}.`);
process.exit(failed ? 1 : 0);
