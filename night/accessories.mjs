// Pre-draw storybook accessories one at a time via pipeline/f13.mjs and save to night/accessories/<name>.svg.
// Usage:
//   node night/accessories.mjs                   draw all missing (or cached) accessories & render PNG previews
//   node night/accessories.mjs --only=crown      draw/render only one
//   node night/accessories.mjs --force           bypass cache for the selected accessories
//   node night/accessories.mjs --no-render       skip PNG preview rendering
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { draw } from "../pipeline/f13.mjs";
import { summarize, stripScenery } from "../pipeline/parts.mjs";

export const ACCESSORIES = {
  crown: {
    prompt: "a small golden crown with little jewels, storybook style, front view, isolated object",
    anchor: "head",
  },
  hat: {
    prompt: "a little straw sun hat with a ribbon, storybook style, front view, isolated object",
    anchor: "head",
  },
  flower: {
    prompt: "a cute simple pink five-petal daisy flower with a yellow center and two small green leaves, children's book illustration, isolated object",
    anchor: "head",
  },
};

export const DIR = fileURLToPath(new URL("./accessories/", import.meta.url));
const OUT_DIR = fileURLToPath(new URL("./out/", import.meta.url));

function safeBasename(name) {
  const clean = path.basename(String(name || "").trim());
  if (!/^[a-z0-9_-]{1,64}$/i.test(clean)) {
    throw new Error(`Invalid accessory name: ${clean}`);
  }
  return clean;
}

function resolveContained(baseDir, filename) {
  const root = path.resolve(baseDir);
  const target = path.resolve(root, filename);
  if (!target.startsWith(root + path.sep)) {
    throw new Error(`Blocked path outside ${root}`);
  }
  return target;
}

/** Draw one accessory sequentially through the pipeline queue/cache and write night/accessories/<name>.svg. */
export async function drawAccessory(name, { prompt, force = false, clean = true } = {}) {
  const safeName = safeBasename(name);
  const spec = ACCESSORIES[safeName];
  const p = (prompt || spec?.prompt || safeName).trim();
  mkdirSync(DIR, { recursive: true });
  const { svg: raw, hash, cached, ms } = await draw(p, { force });
  const info = summarize(raw, p);
  const svg = clean && info.scenery.length ? stripScenery(raw, { prompt: p }).svg : raw;
  const outPath = resolveContained(DIR, `${safeName}.svg`);
  writeFileSync(outPath, svg, "utf8");
  return { name: safeName, prompt: p, hash, cached, ms, outPath, ...info, cleaned: clean && info.scenery.length > 0 };
}

/** Ensure all default accessories exist on disk (draws sequentially, one at a time). */
export async function ensureAccessories({ names = Object.keys(ACCESSORIES), force = false } = {}) {
  const results = [];
  for (const name of names) {
    const r = await drawAccessory(name, { force });
    results.push(r);
  }
  return results;
}

/** Render accessory SVGs to PNGs in night/out/ for visual inspection. */
export async function renderPreviews(names = Object.keys(ACCESSORIES)) {
  mkdirSync(OUT_DIR, { recursive: true });
  const require = createRequire(new URL("../package.json", import.meta.url));
  const puppeteer = require("puppeteer-core");
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox"],
    defaultViewport: { width: 420, height: 420 },
  });
  try {
    const page = await browser.newPage();
    for (const name of names) {
      const safeName = safeBasename(name);
      const svgPath = resolveContained(DIR, `${safeName}.svg`);
      if (!existsSync(svgPath)) continue;
      const svg = readFileSync(svgPath, "utf8");
      await page.setContent(`<!doctype html><html><body style="margin:0;background:#f4ead5;display:grid;place-items:center;height:100vh;overflow:hidden">
        <div style="width:360px;height:360px;display:grid;place-items:center;border:1px dashed #b9a482">${svg}</div>
        <style>svg{max-width:340px;max-height:340px;width:100%;height:100%}</style>
      </body></html>`);
      const pngPath = resolveContained(OUT_DIR, `acc-${safeName}.png`);
      await page.screenshot({ path: pngPath });
      console.log(`preview ${pngPath}`);
    }
  } finally {
    await browser.close();
  }
}

// CLI entry point
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const noRender = args.includes("--no-render");
  const onlyArg = args.find(a => a.startsWith("--only="));
  const promptArg = args.find(a => a.startsWith("--prompt="));
  const names = onlyArg ? onlyArg.slice(7).split(",") : Object.keys(ACCESSORIES);

  for (const name of names) {
    const customPrompt = promptArg ? promptArg.slice(9) : undefined;
    console.log(`drawing ${name}: "${customPrompt || ACCESSORIES[name]?.prompt}"…`);
    const r = await drawAccessory(name, { prompt: customPrompt, force });
    console.log(
      `  ${r.cached ? "cached" : `${(r.ms / 1000).toFixed(1)}s`}  ${r.named} named / ${r.unnamed} fill  ` +
      `${r.isScene ? "SCENE: " + r.scenery.join(",") : "single object"}  ` +
      `parts: ${r.parts.slice(0, 8).map(p => p.count > 1 ? `${p.name}×${p.count}` : p.name).join(", ")}`
    );
  }
  if (!noRender) await renderPreviews(names);
}
