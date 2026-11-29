// Headless Chromium verification & screenshots for night/ demo.
// Expects HTTP server serving popup-book/ on port 5184 (e.g. python3 -m http.server 5184 --bind 127.0.0.1).
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(new URL("../../app/package.json", import.meta.url));
const puppeteer = require("puppeteer-core");

const BASE = "http://127.0.0.1:5184/night/";
const OUT = fileURLToPath(new URL("./out/", import.meta.url));
mkdirSync(OUT, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-gpu-rasterization"],
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
});

const page = await browser.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
page.on("console", m => m.type() === "error" && errors.push(m.text()));

async function open(qs) {
  await page.goto(`${BASE}?ui=0&${qs}`, { waitUntil: "networkidle0" });
  await page.waitForFunction("window.__ready", { timeout: 20000 });
  await sleep(1600); // let cards rise completely
}

async function foxClip() {
  return page.evaluate(() => {
    const svg = window.__demo.pipCard().svg;
    const r = svg.getBoundingClientRect();
    const padX = 80, padTop = 90, padBot = 55;
    return {
      x: Math.max(0, Math.round(r.x - padX)),
      y: Math.max(0, Math.round(r.y - padTop)),
      width: Math.min(1440, Math.round(r.width + padX * 2)),
      height: Math.min(900, Math.round(r.height + padTop + padBot)),
    };
  });
}

try {
  // 1. Day spread
  await open("mode=day");
  await page.screenshot({ path: `${OUT}day.png` });
  console.log("shot day.png");

  // 2. Night spread (animated 1.2s transition from day → night)
  await page.evaluate(() => window.__demo.setTime("night", 1200));
  await sleep(1500);
  await page.screenshot({ path: `${OUT}night.png` });
  console.log("shot night.png");

  // 3. Night spread with crown (full spread + close-up)
  await page.evaluate(() => window.__demo.setAccessory("crown"));
  await sleep(300);
  await page.screenshot({ path: `${OUT}night-crown.png` });
  console.log("shot night-crown.png");

  // 4. Reverse back to day (verify reversible transition) + crown close-up in daylight
  await page.evaluate(() => window.__demo.setTime("day", 1200));
  await sleep(1500);
  const clip = await foxClip();
  await page.screenshot({ path: `${OUT}crown-closeup.png`, clip });
  console.log("shot crown-closeup.png", clip);

  // 5. Crown with tilted head (-15 deg) — verify both head & crown rotate together
  const beforeTilt = await page.evaluate(() => {
    const pip = window.__demo.pipCard().svg;
    const h = pip.querySelector('.part[data-part="head"]').getBoundingClientRect();
    const c = pip.querySelector('.part[data-accessory="crown"]').getBoundingClientRect();
    return { headY: Math.round(h.y), crownY: Math.round(c.y), crownX: Math.round(c.x) };
  });
  await page.evaluate(() => window.__demo.setHeadTilt(-15));
  await sleep(250);
  const afterTilt = await page.evaluate(() => {
    const pip = window.__demo.pipCard().svg;
    const h = pip.querySelector('.part[data-part="head"]').getBoundingClientRect();
    const c = pip.querySelector('.part[data-accessory="crown"]').getBoundingClientRect();
    const poseTf = pip.querySelector('g.accessory-pose')?.getAttribute("transform");
    return { headY: Math.round(h.y), crownY: Math.round(c.y), crownX: Math.round(c.x), poseTf };
  });
  await page.screenshot({ path: `${OUT}crown-tilted.png`, clip });
  console.log("shot crown-tilted.png", { beforeTilt, afterTilt });

  // 6. Hat close-up (level head)
  await page.evaluate(() => { window.__demo.setHeadTilt(0); window.__demo.setAccessory("hat"); });
  await sleep(250);
  await page.screenshot({ path: `${OUT}hat-closeup.png`, clip });
  console.log("shot hat-closeup.png");

  // 7. Flower close-up
  await page.evaluate(() => window.__demo.setAccessory("flower"));
  await sleep(250);
  await page.screenshot({ path: `${OUT}flower-closeup.png`, clip });
  console.log("shot flower-closeup.png");

  // 8. Verify crown is tappable & recolourable
  await page.evaluate(() => window.__demo.setAccessory("crown"));
  await sleep(200);
  const crownTap = await page.evaluate(() => {
    const g = document.querySelector('.part[data-accessory="crown"]');
    if (!g) return null;
    const r = g.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, part: g.dataset.part };
  });
  if (crownTap) {
    await page.mouse.click(crownTap.x, crownTap.y);
    await sleep(350);
    const pickerOpen = await page.evaluate(() => document.getElementById("picker").classList.contains("open"));
    console.log("crown tap test:", crownTap.part, "pickerOpen =", pickerOpen);
  } else {
    console.log("WARN: crown part not found for tap test");
  }

  console.log("errors:", errors.length ? errors : "none");
} finally {
  await browser.close();
}
