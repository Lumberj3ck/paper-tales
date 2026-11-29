// End-to-end verification of take-home/ against the live book at http://localhost:5190/book/?starter=pip
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(new URL("../../package.json", import.meta.url));
const puppeteer = require("puppeteer-core");

const outDir = new URL("./out/", import.meta.url).pathname;
fs.mkdirSync(outDir, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [];

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
].filter(Boolean);
const executablePath = CHROME_CANDIDATES.find(p => fs.existsSync(p));
if (!executablePath) {
  throw new Error("Chrome/Chromium not found; set CHROME_PATH=/path/to/chrome");
}

const browser = await puppeteer.launch({
  executablePath,
  args: ["--no-sandbox", "--disable-gpu"],
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 2 },
});

try {
  const page = await browser.newPage();
  page.on("pageerror", e => errors.push(`pageerror: ${e.message || e}`));
  page.on("response", r => {
    if (r.status() >= 400 && !/^https:\/\/fonts\.(googleapis|gstatic)\.com\//i.test(r.url())) {
      errors.push(`HTTP ${r.status()}: ${r.url()}`);
    }
  });
  page.on("console", m => {
    if (m.type() === "error" && !m.text().includes("404 (Not Found)") && !m.text().includes("ERR_ADDRESS_UNREACHABLE")) {
      errors.push(`console.error: ${m.text()}`);
    }
  });

  // 1. Open the real running book on :5190
  await page.goto("http://localhost:5190/book/?starter=pip", { waitUntil: "domcontentloaded" });
  await page.waitForFunction("window.__ready === true", { timeout: 30000 });
  await sleep(2200); // wait for cards to rise and pose

  // Wire handle capture onto the live #takehome button (without modifying book/ files)
  await page.addScriptTag({
    type: "module",
    content: `
      import { openTakeHome, castFromBook } from "../take-home/takehome.js";
      window.__takeHome = { openTakeHome, castFromBook };
      let btn = document.getElementById("takehome");
      if (!btn) {
        const bar = document.querySelector(".bar");
        btn = document.createElement("button");
        btn.id = "takehome";
        btn.title = "Print cut-out cast sheet";
        btn.textContent = "✂ take home";
        const dots = document.getElementById("dots");
        bar.insertBefore(btn, dots);
      }
      btn.onclick = () => { window.__thHandle = openTakeHome(window.bookState()); };
    `,
  });
  await page.waitForFunction("!!window.__takeHome && !!document.getElementById('takehome')");
  await page.screenshot({ path: path.join(outDir, "01-book-initial.png") });

  // 2. Apply kid's edits via real scarf tap + swatch picker & crown accessory
  const editCheck = await page.evaluate(async () => {
    const st = window.bookState();
    const hasScarf = st.recolours.some(([a, p]) => a === "pip" && /scarf/i.test(p));
    const hasCrown = st.accessories.some(a => a.asset === "pip" && a.kind === "crown");
    if (!hasScarf) {
      // Tap scarf in real UI (Play-first bubble -> Paint button) and apply crimson swatch
      const g = [...document.querySelectorAll(".part")].find(el => /scarf/i.test(el.dataset.part));
      if (g) {
        g.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await new Promise(r => setTimeout(r, 120));
        document.querySelector('[data-speech-paint]')?.click();
        await new Promise(r => setTimeout(r, 120));
        document.querySelector('.sw[data-c="#a3412c"]')?.click();
      }
    }
    if (!hasCrown) {
      await window.giveAccessory("pip", "head", "crown");
    }
    const st2 = window.bookState();
    return {
      recolours: st2.recolours,
      accessories: st2.accessories.map(a => ({ asset: a.asset, anchor: a.anchor, kind: a.kind, svgLen: a.svg?.length })),
      castIds: st2.story?.cast?.map(c => c.id),
      loadedSources: Object.keys(st2.sources),
    };
  });
  console.log("Book state after edits:", JSON.stringify(editCheck, null, 2));
  await sleep(1200);
  await page.screenshot({ path: path.join(outDir, "02-book-edited.png") });

  // 3. Click "✂ take home" and capture mid-flight finale frame
  await page.click("#takehome");
  await sleep(520);
  await page.screenshot({ path: path.join(outDir, "03-finale-midflight.png") });

  // 4. Wait for finale to complete (~1.5s) and inspect the finished A4 overlay
  await page.evaluate(() => window.__thHandle.ready);
  await sleep(220);
  await page.screenshot({ path: path.join(outDir, "04-takehome-sheet.png") });

  // 5. Close-up zoom of Pip (red scarf + crown + cut line)
  const pipClip = await page.evaluate(() => {
    const fig = document.querySelector("#th-sheet-frame .cast-figure[data-index='0']");
    const r = fig.getBoundingClientRect();
    return { x: Math.max(0, r.x - 18), y: Math.max(0, r.y - 18), width: r.width + 36, height: r.height + 36 };
  });
  await page.screenshot({ path: path.join(outDir, "05-zoom-pip-crown.png"), clip: pipClip });

  // 6. Inspect SVG structure: red scarf fill, crown present, cut line wraps crown!
  const inspection = await page.evaluate(() => {
    const svg = document.querySelector("#th-sheet-frame svg");
    const figs = [...svg.querySelectorAll(".cast-figure")];
    const pipFig = figs[0];
    const scarfFills = [...pipFig.querySelectorAll('[data-part="scarf"] path')].map(p => p.getAttribute("fill"));
    const accEl = pipFig.querySelector('[data-accessory]');
    const cutEl = pipFig.querySelector("path.cut-line");
    const artEl = pipFig.querySelector(".figure-artwork");

    // Measure cut path bbox vs crown bbox in local figure mm coords
    const cutBox = cutEl.getBBox();
    const artTf = artEl.getAttribute("transform");
    const sm = /scale\(([^)]+)\)/.exec(artTf);
    const tm = /translate\(([^,]+),\s*([^)]+)\)/.exec(artTf);
    const s = sm ? parseFloat(sm[1]) : 1;
    const tx = tm ? parseFloat(tm[1]) : 0;
    const ty = tm ? parseFloat(tm[2]) : 0;

    let crownMm = null;
    if (accEl) {
      const ab = accEl.getBBox();
      // accEl has its own transform="translate(ax, ay) scale(as)"
      const atf = accEl.getAttribute("transform") || "";
      const atm = /translate\(([^,]+),\s*([^)]+)\)/.exec(atf);
      const asm = /scale\(([^)]+)\)/.exec(atf);
      const ax = atm ? parseFloat(atm[1]) : 0;
      const ay = atm ? parseFloat(atm[2]) : 0;
      const as = asm ? parseFloat(asm[1]) : 1;
      const x0 = tx + (ax + ab.x * as) * s;
      const y0 = ty + (ay + ab.y * as) * s;
      const x1 = tx + (ax + (ab.x + ab.width) * as) * s;
      const y1 = ty + (ay + (ab.y + ab.height) * as) * s;
      crownMm = { x0: +x0.toFixed(2), y0: +y0.toFixed(2), x1: +x1.toFixed(2), y1: +y1.toFixed(2) };
    }

    const cutMm = {
      x0: +cutBox.x.toFixed(2),
      y0: +cutBox.y.toFixed(2),
      x1: +(cutBox.x + cutBox.width).toFixed(2),
      y1: +(cutBox.y + cutBox.height).toFixed(2),
    };
    const cutWrapsCrown = crownMm
      ? cutMm.y0 < crownMm.y0 && cutMm.x0 < crownMm.x0 && cutMm.x1 > crownMm.x1
      : false;

    const headerTexts = [...svg.querySelectorAll(".sheet-header text")].map(t => {
      const b = t.getBBox();
      return { text: t.textContent, x0: +b.x.toFixed(1), x1: +(b.x + b.width).toFixed(1) };
    });
    const headerGapMm = headerTexts.length >= 2 ? +(headerTexts[1].x0 - headerTexts[0].x1).toFixed(1) : null;
    const tbRect = document.querySelector("#takehome-overlay .th-toolbar").getBoundingClientRect();
    const frameRect = document.querySelector("#th-sheet-frame").getBoundingClientRect();

    return {
      figureCount: figs.length,
      names: figs.map(f => f.querySelector("text:last-of-type")?.textContent),
      scarfFills,
      hasCrown: !!accEl,
      crownMm,
      cutMm,
      cutWrapsCrown,
      headerTexts,
      headerGapMm,
      toolbarToSheetGapPx: +(frameRect.top - tbRect.bottom).toFixed(1),
      sheetBottomMarginPx: +(window.innerHeight - frameRect.bottom).toFixed(1),
      castFromBookOutput: window.__thHandle.characters.map(c => ({
        id: c.id,
        name: c.name,
        svgLen: c.svg.length,
        recolors: c.recolors,
        accessories: c.accessories.map(a => ({ anchor: a.anchor, kind: a.kind, scale: a.scale, offsetX: a.offsetX, offsetY: a.offsetY })),
      })),
    };
  });
  console.log("SHEET INSPECTION:\n" + JSON.stringify(inspection, null, 2));

  // 7. Toggle Cut File view and screenshot
  await page.click('#takehome-overlay button[data-view="cut"]');
  await sleep(250);
  await page.screenshot({ path: path.join(outDir, "06-cut-file-view.png") });

  // Save the cut file SVG and sheet SVG for inspection
  const { sheetSvg, cutSvg } = await page.evaluate(() => ({
    sheetSvg: window.__thHandle.sheetSvg,
    cutSvg: window.__thHandle.getCutSvg(),
  }));
  fs.writeFileSync(path.join(outDir, "cast-sheet.svg"), sheetSvg);
  fs.writeFileSync(path.join(outDir, "cut-file.svg"), cutSvg);

  // 8. Switch back to Cast Sheet view and verify 1-page A4 PDF!
  await page.click('#takehome-overlay button[data-view="sheet"]');
  await sleep(200);
  const pdfPath = path.join(outDir, "cast-sheet.pdf");
  await page.pdf({
    path: pdfPath,
    format: "A4",
    printBackground: true,
  });

  const pdfText = fs.readFileSync(pdfPath, "latin1");
  const pdfPages = (pdfText.match(/\/Type\s*\/Page\b/g) || []).length;
  console.log(`PDF generated: ${pdfPath} (${pdfText.length} bytes, ${pdfPages} page(s))`);

  // 9. Test skip-animation & close back to book
  await page.click('#takehome-overlay button[data-action="close"]');
  await sleep(200);
  const closedOk = await page.evaluate(() => !document.getElementById("takehome-overlay") && !document.body.classList.contains("takehome-open"));
  console.log("Clean close back to book:", closedOk);

  // Quick check: test skip on click during animation
  await page.click("#takehome");
  await sleep(180);
  await page.mouse.click(200, 200);
  await sleep(80);
  const skippedOk = await page.evaluate(() => document.getElementById("takehome-overlay")?.classList.contains("ready"));
  console.log("Skippable mid-animation:", skippedOk);

  console.log("Errors:", errors.length ? errors : "none");
} finally {
  await browser.close();
}
