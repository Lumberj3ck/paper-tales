// Drive the book headless: shoot each page, a mid-turn frame, and a recolour carried to the next page.
// Needs the pipeline server: node pipeline/server.mjs  (port 5190). Usage: node book/shot.mjs [starter] [twist]
import { createRequire } from "node:module";
const require = createRequire(new URL("../../app/package.json", import.meta.url));
const puppeteer = require("puppeteer-core");
const [, , starter = "pip", twist = ""] = process.argv;
const out = new URL("./shots/", import.meta.url).pathname;
const browser = await puppeteer.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"], defaultViewport: { width: 1440, height: 900 } });
const page = await browser.newPage();
const errors = []; page.on("pageerror", e => errors.push(String(e))); page.on("console", m => m.type() === "error" && errors.push(m.text()));
const sleep = ms => new Promise(r => setTimeout(r, ms));
await page.goto(`http://localhost:5190/book/?${twist ? "twist=" + encodeURIComponent(twist) : "starter=" + starter}`);
await page.waitForFunction("window.__ready", { timeout: 180000 });
await sleep(2200);
const n = await page.evaluate(() => document.querySelectorAll("#dots i").length);
const tag = twist ? "twist" : starter;
await page.screenshot({ path: `${out}${tag}-p1.png` });
// recolour Pip's scarf on page 1 through the real UI (tap the part, pick a swatch)
const hit = await page.evaluate(() => { const g = [...document.querySelectorAll(".part")].find(g => /scarf/.test(g.dataset.part)); if (!g) return null; const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
if (hit) { await page.mouse.click(...hit); await sleep(400); await page.click('.sw[data-c="#6f9fb0"]'); await sleep(600); }
for (let i = 2; i <= n; i++) {
  await page.evaluate(() => { window.turn(1); }); // don't await: catch the flip mid-way on the first turn
  if (i === 2) { await sleep(620); await page.screenshot({ path: `${out}${tag}-turning.png` }); }
  await sleep(2600);
  await page.screenshot({ path: `${out}${tag}-p${i}.png` });
}
console.log(tag, n, "pages", hit ? "scarf recoloured" : "no scarf found", errors.length ? errors : "no errors");
await browser.close();
