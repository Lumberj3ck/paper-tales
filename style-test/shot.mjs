// Screenshot the style test in headless Chromium. Usage: node shot.mjs <name> "<query string>" [mouseX,mouseY,clickPart]
import { createRequire } from "node:module";
const require = createRequire(new URL("../../app/package.json", import.meta.url));
const puppeteer = require("puppeteer-core");
const [, , name = "page", query = "", click] = process.argv;
const browser = await puppeteer.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--enable-gpu-rasterization"], defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 } });
const page = await browser.newPage();
const errors = []; page.on("pageerror", e => errors.push(String(e))); page.on("console", m => m.type() === "error" && errors.push(m.text()));
await page.goto(`http://localhost:5180/style-test/?${query}`, { waitUntil: "networkidle0" });
await page.waitForFunction("window.__ready", { timeout: 20000 }).catch(e => { console.log("not ready", errors); });
await new Promise(r => setTimeout(r, 2200));
if (click) { // click the visual centre of the first part with this name on the fox, then pick the first swatch
  const pt = await page.evaluate(n => { const r = document.querySelector(`.part[data-part="${n}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, click);
  await page.mouse.click(...pt); await new Promise(r => setTimeout(r, 500));
}
await page.screenshot({ path: `shots/${name}.png` });
console.log(name, errors.length ? errors : "no errors");
await browser.close();
