// Generate and cache every asset in pipeline/catalog.json via F13 Espresso.
// Resumable: already-cached valid SVGs (>200 bytes) are skipped unless --force is passed.
//   node pipeline/generate-library.mjs
//   node pipeline/generate-library.mjs --only=little-prince,biplane
//   node pipeline/generate-library.mjs --force
import { readFileSync, writeFileSync } from "node:fs";
import { draw, adopt, hashPrompt, isCached, readCached, readMeta } from "./f13.mjs";
import { summarize } from "./parts.mjs";

const force = process.argv.includes("--force");
const onlyArg = process.argv.find(a => a.startsWith("--only="));
const onlyIds = onlyArg ? new Set(onlyArg.slice(7).split(",").map(s => s.trim()).filter(Boolean)) : null;

const catalog = JSON.parse(readFileSync(new URL("./catalog.json", import.meta.url), "utf8"));
const assets = onlyIds ? catalog.assets.filter(a => onlyIds.has(a.id)) : catalog.assets;

const isValidSvg = svg =>
  typeof svg === "string" &&
  Buffer.byteLength(svg, "utf8") > 200 &&
  /<svg\b/i.test(svg) &&
  /<\/svg>/i.test(svg);

function fallbackPrompts(prompt, id) {
  const orig = prompt.trim();
  const base = orig.split(",")[0].trim();
  const plain = base
    .replace(/\s+(wearing|with|holding|carrying|covered|ringed|beside|resting|dusted|set|in|on)\s.*$/i, "")
    .trim();
  const label = id.replace(/-/g, " ");
  const noun = plain.split(/\s+/).pop() || label.split(/\s+/).pop();
  const candidates = [
    `${base}, storybook style, isolated object`,
    base,
    plain && `${plain}, storybook style, isolated object`,
    plain,
    `a cute ${label}, storybook style, isolated object`,
    `a ${label}, storybook style, isolated object`,
    `a ${label}, isolated object`,
    noun && `a cute ${noun}, storybook style, isolated object`,
  ];
  return [...new Set(candidates.map(c => c?.trim()).filter(Boolean))].filter(p => p !== orig);
}

async function drawRobust(asset) {
  const prompt = asset.prompt.trim();
  const hash = hashPrompt(prompt);

  if (!force && isCached(hash)) {
    const svg = await readCached(hash);
    if (isValidSvg(svg)) {
      const meta = await readMeta(hash);
      return { hash, svg, cached: true, ms: 0, fallback: meta?.fallbackFrom || null };
    }
  }

  const t0 = Date.now();
  let primaryErr = null;
  try {
    const r = await draw(prompt, { force: true });
    if (isValidSvg(r.svg)) return { ...r, cached: false, fallback: null };
    primaryErr = new Error(`invalid or tiny SVG (${Buffer.byteLength(r.svg || "", "utf8")} bytes)`);
  } catch (e) {
    primaryErr = e;
  }

  for (const alt of fallbackPrompts(prompt, asset.id)) {
    try {
      const r = await draw(alt);
      if (!isValidSvg(r.svg)) continue;
      await adopt(prompt, r.svg, { fallbackFrom: alt, ms: Date.now() - t0 });
      return { hash, svg: r.svg, cached: false, ms: Date.now() - t0, fallback: alt };
    } catch {
      /* try next fallback */
    }
  }

  throw primaryErr || new Error("all fallback prompts failed");
}

const tStart = Date.now();
const alreadyCached = assets.filter(a => !force && isCached(hashPrompt(a.prompt))).length;
console.log(`Catalog: ${assets.length} assets (${alreadyCached} cached, ${assets.length - alreadyCached} to draw).`);

let finished = 0;
const results = await Promise.all(assets.map(async asset => {
  const hash = hashPrompt(asset.prompt);
  try {
    const { svg, cached, ms, fallback } = await drawRobust(asset);
    const s = summarize(svg, asset.prompt);
    const bytes = Buffer.byteLength(svg, "utf8");
    const seconds = +(ms / 1000).toFixed(1);
    finished++;
    const tag = cached ? "cache " : fallback ? "fback " : "drawn ";
    const fbNote = fallback ? ` [fallback: "${fallback}"]` : "";
    const timeStr = cached ? "   cached" : `${String(seconds).padStart(7)}s`;
    console.log(
      `[${String(finished).padStart(2)}/${assets.length}] ${tag} ${asset.id.padEnd(18)} ${timeStr}  ${String(s.named).padStart(3)} named/${String(s.unnamed).padStart(3)} fill  ${String(bytes).padStart(6)}B${fbNote}`
    );
    return {
      id: asset.id,
      category: asset.category,
      size: asset.size,
      prompt: asset.prompt,
      hash,
      ok: true,
      cached,
      fallback,
      seconds,
      bytes,
      groups: s.groups,
      named: s.named,
      unnamed: s.unnamed,
      parts: s.parts,
      scenery: s.scenery,
      isScene: s.isScene,
    };
  } catch (e) {
    finished++;
    console.log(`[${String(finished).padStart(2)}/${assets.length}] FAILED ${asset.id.padEnd(18)} ${e.message}`);
    return {
      id: asset.id,
      category: asset.category,
      size: asset.size,
      prompt: asset.prompt,
      hash,
      ok: false,
      cached: false,
      fallback: null,
      error: e.message,
    };
  }
}));

const okCount = results.filter(r => r.ok).length;
const cachedCount = results.filter(r => r.ok && r.cached).length;
const drawnCount = results.filter(r => r.ok && !r.cached).length;
const fallbackCount = results.filter(r => r.ok && r.fallback).length;
const failedCount = results.filter(r => !r.ok).length;
const totalSeconds = +((Date.now() - tStart) / 1000).toFixed(1);

const report = {
  date: new Date().toISOString(),
  total: results.length,
  ok: okCount,
  cached: cachedCount,
  drawn: drawnCount,
  fallbacks: fallbackCount,
  failed: failedCount,
  seconds: totalSeconds,
  results,
};

writeFileSync(new URL("./catalog-report.json", import.meta.url), JSON.stringify(report, null, 2));

console.log(
  `\nDone in ${totalSeconds}s: ${okCount}/${results.length} ok (${cachedCount} cached, ${drawnCount} freshly drawn, ${fallbackCount} fallbacks, ${failedCount} failed).`
);
if (failedCount > 0) {
  console.log("Failed assets:", results.filter(r => !r.ok).map(r => `${r.id} (${r.error})`).join(", "));
}
process.exit(failedCount ? 1 : 0);
