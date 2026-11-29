// Draw style-test assets with F13 Espresso. Usage: node gen.mjs  (skips files that already exist)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const env = Object.fromEntries(readFileSync(new URL("../../.env", import.meta.url), "utf8").trim().split("\n").map(l => l.split(/=(.*)/s).slice(0, 2)));
const jobs = {
  "fox-a": "a cute little fox wearing a scarf and a satchel",
  "fox-b": "a storybook fox cub with big round eyes, a cosy knitted scarf and a small satchel, children's book character",
  "fox-c": "a small chubby fox kit with a fluffy tail and big shiny eyes, wearing a scarf and a satchel, cute and charming, side view",
  "bridge": "a single small wooden footbridge with rope railings, side view, isolated object, no background",
  "pine": "a single pine tree, conifer, evergreen",
  "pine-2": "a tall fir tree",
  "arch-bridge": "a small arched wooden footbridge, storybook style, side view, isolated object",
  "grass": "a clump of wild grass with little meadow flowers",
  "mushrooms": "a group of three small red toadstool mushrooms",
};
const todo = Object.entries(jobs).filter(([k]) => !existsSync(`assets/${k}.svg`));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function one([key, prompt]) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const t = Date.now();
    const res = await fetch(`${env.ESPRESSO_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.ESPRESSO_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "espresso", messages: [{ role: "user", content: prompt }] }),
      signal: AbortSignal.timeout(300_000),
    }).catch(e => ({ status: 0, err: e }));
    if (res.status === 200) {
      const svg = (await res.json())?.choices?.[0]?.message?.content ?? "";
      writeFileSync(`assets/${key}.svg`, svg);
      const names = [...svg.matchAll(/<!--(.*?)-->/g)].map(m => m[1]);
      console.log(`${key}: ok ${((Date.now() - t) / 1000).toFixed(1)}s, ${names.length} parts: ${[...new Set(names)].join(", ")}`);
      return;
    }
    console.log(`${key}: status ${res.status}, retry ${attempt + 1}`);
    await sleep(4000 * (attempt + 1));
  }
}
// two in flight at once, starts spaced 1.5 s apart (3 parallel already returned 429)
let i = 0;
await Promise.all([0, 1].map(async w => { await sleep(w * 1500); while (i < todo.length) await one(todo[i++]); }));
