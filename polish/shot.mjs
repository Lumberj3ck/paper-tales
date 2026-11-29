// Headless Chromium verification & screenshots for polish/ modules.
// Tests against the real running book on http://localhost:5190/polish/ (iframe injection)
// and also verifies standalone static serving on http://127.0.0.1:5186/polish/ if running.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(new URL("../../app/package.json", import.meta.url));
const puppeteer = require("puppeteer-core");

const BASE = process.env.POLISH_URL || "http://localhost:5190/polish/";
const OUT = fileURLToPath(new URL("./out/", import.meta.url));
mkdirSync(OUT, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-gpu-rasterization", "--autoplay-policy=no-user-gesture-required"],
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
});

const page = await browser.newPage();
const errors = [];
page.on("pageerror", e => errors.push(`pageerror: ${e}`));
page.on("console", m => m.type() === "error" && errors.push(`console.error: ${m.text()}`));

try {
  await page.goto(`${BASE}?ui=0&starter=pip&tilt=0,0`, { waitUntil: "networkidle0" });
  await page.waitForFunction("window.__ready", { timeout: 20000 });
  // Wait for cover hero SVG & cover.css to finish loading inside the iframe
  await page.waitForFunction(() => {
    const doc = window.__polish?.targetDoc?.();
    if (!doc) return false;
    const art = doc.querySelector(".pt-cover-art svg");
    const link = doc.getElementById("paper-tales-cover-css");
    return Boolean(art && link && link.sheet);
  }, { timeout: 15000 });
  await sleep(350);

  // 1. Closed cloth cover
  await page.screenshot({ path: `${OUT}cover-closed.png` });
  console.log("shot cover-closed.png");

  // 2. Click the closed cover to trigger 3D spine swing, capture mid-swing frames + fully open spread
  const coverCenter = await page.evaluate(() => {
    const doc = window.__polish.targetDoc();
    const el = doc.querySelector(".pt-front-cover");
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width * 0.55, y: r.y + r.height * 0.5 };
  });
  await page.mouse.click(coverCenter.x, coverCenter.y);

  await sleep(230);
  await page.screenshot({ path: `${OUT}cover-swing-1.png` });
  console.log("shot cover-swing-1.png");

  // Re-close cleanly and trigger a fresh swing to capture the 2nd half (inner Ex Libris endpaper ~125deg)
  await page.evaluate(() => window.__polish.cover.close({ instant: true }));
  await sleep(120);
  await page.mouse.click(coverCenter.x, coverCenter.y);
  await sleep(440);
  await page.screenshot({ path: `${OUT}cover-swing-2.png` });
  console.log("shot cover-swing-2.png");

  await sleep(1800); // cover finishes + pop-up cards rise completely
  await page.screenshot({ path: `${OUT}cover-open.png` });
  const isOpen = await page.evaluate(() => window.__polish.cover.isOpen());
  console.log("shot cover-open.png | isOpen =", isOpen);

  // 3. Folding loader overlay ("the book is folding itself…" at 2/5 drawn)
  await page.evaluate(() => {
    window.__polish.showFolding([
      { id: "pip", label: "Pip", state: "done" },
      { id: "fir", label: "fir tree", state: "done" },
      { id: "owl", label: "owl", state: "drawing" },
      { id: "bridge", label: "wooden bridge", state: "pending" },
      { id: "mushrooms", label: "toadstools", state: "pending" },
    ]);
  });
  await sleep(500);
  await page.screenshot({ path: `${OUT}folding-loading.png` });
  console.log("shot folding-loading.png");

  // Test updateFolding + hideFolding
  await page.evaluate(async () => {
    window.__polish.updateFolding("owl", "done");
    window.__polish.updateFolding("bridge", "drawing");
  });
  await sleep(180);
  const captionAfterUpdate = await page.evaluate(() =>
    window.__polish.targetDoc().querySelector(".pt-fold-caption")?.textContent
  );
  console.log("folding caption after update:", captionAfterUpdate);
  await page.evaluate(() => window.__polish.hideFolding());
  await sleep(420);

  // 4. Recolour Pip's scarf red (to prove The End cameo preserves kid edits!) then show The End spread
  await page.evaluate(() => {
    const doc = window.__polish.targetDoc();
    const scarf = doc.querySelector('.part[data-part="scarf"]');
    if (scarf) {
      scarf.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      const redSw = doc.querySelector('.picker .sw[data-c="#a3412c"]');
      if (redSw) redSw.click();
    }
    window.__polish.showEnd();
  });
  await sleep(950);
  const endOpacity = await page.evaluate(() => {
    const doc = window.__polish.targetDoc();
    return doc.defaultView.getComputedStyle(doc.querySelector(".pt-end-spread")).opacity;
  });
  await page.screenshot({ path: `${OUT}the-end.png` });
  console.log("shot the-end.png | endOpacity =", endOpacity);

  // Click "✂ Take the cast home" button via real mouse click and verify callback ran
  const btnPos = await page.evaluate(() => {
    const btn = window.__polish.targetDoc().querySelector(".pt-take-home-btn");
    const r = btn.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await page.mouse.click(btnPos.x, btnPos.y);
  await sleep(150);
  const takeHomeCalls = await page.evaluate(() => window.__polish.takeHomeCalls());
  console.log("Take the cast home callback count:", takeHomeCalls);

  // 5. Sound synthesis + mute persistence verification
  const sfxCheck = await page.evaluate(() => {
    const p = window.__polish;
    const okInit = p.initSound();
    p.setMuted(false);
    p.sfx.flip();
    p.sfx.pop(0);
    p.sfx.pop(1);
    p.sfx.pop(2);
    p.sfx.tap("scarf");
    p.sfx.tap("eye");
    p.sfx.paint();
    p.sfx.night(true);
    p.sfx.night(false);
    p.sfx.twinkle();
    p.sfx.coverOpen();
    const before = p.isMuted();
    p.toggleMute();
    const after = p.isMuted();
    const stored = localStorage.getItem("paper-tales-muted");
    p.setMuted(false);
    return { okInit, before, after, stored };
  });
  console.log("sound check:", sfxCheck);

  // 6. Also check standalone mode on port 5186 if server is passed via POLISH_STATIC_URL
  if (process.env.POLISH_STATIC_URL) {
    const p2 = await browser.newPage();
    const staticErrors = [];
    p2.on("pageerror", e => staticErrors.push(String(e)));
    p2.on("console", m => m.type() === "error" && staticErrors.push(m.text()));
    await p2.goto(`${process.env.POLISH_STATIC_URL}?ui=0`, { waitUntil: "networkidle0" });
    await p2.waitForFunction("window.__ready", { timeout: 15000 });
    await sleep(300);
    console.log("standalone :5186 errors:", staticErrors.length ? staticErrors : "none");
    await p2.close();
  }

  console.log("errors:", errors.length ? errors : "none");
  if (errors.length) process.exitCode = 1;
} finally {
  await browser.close();
}
