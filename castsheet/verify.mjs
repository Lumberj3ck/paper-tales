// Verification script for castsheet/ — captures screenshots, generates A4 PDF,
// and validates cut-path geometry (no self-intersections, no holes, clean offset, no overlap).
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(new URL("../../app/package.json", import.meta.url));
const puppeteer = require("puppeteer-core");

const outDir = new URL("./out/", import.meta.url).pathname;
fs.mkdirSync(outDir, { recursive: true });

const BASE = "http://127.0.0.1:5180/castsheet/";
const browser = await puppeteer.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--disable-gpu"],
  defaultViewport: { width: 1280, height: 1400, deviceScaleFactor: 2 },
});

const errors = [];
try {
  const page = await browser.newPage();
  page.on("pageerror", e => errors.push(`pageerror: ${e}`));
  page.on("console", m => {
    if (m.type() === "error") errors.push(`console.error: ${m.text()}`);
  });

  // 1. Default demo page (fox-a with blue scarf #2f6fb0 + mushrooms)
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.waitForFunction("window.__ready === true", { timeout: 20000 });
  await new Promise(r => setTimeout(r, 400));

  await page.screenshot({ path: path.join(outDir, "demo-page.png"), fullPage: true });

  // 2. Generate A4 PDF (must be exactly 1 page!)
  const pdfPath = path.join(outDir, "sheet.pdf");
  await page.pdf({
    path: pdfPath,
    format: "A4",
    printBackground: true,
    margin: { top: 0, right: 0, bottom: 0, left: 0 },
  });

  // Count PDF pages directly from PDF structure
  const pdfBuf = fs.readFileSync(pdfPath, "latin1");
  const pageMatches = pdfBuf.match(/\/Type\s*\/Page\b/g) || [];
  console.log(`PDF generated: ${pdfPath} (${pdfBuf.length} bytes, ${pageMatches.length} page(s))`);

  // 3. Close-up zoom of the hero fox on the sheet
  const foxRect = await page.evaluate(() => {
    const fig = document.querySelector(".cast-figure[data-index='0']");
    const r = fig.getBoundingClientRect();
    return { x: Math.max(0, r.x - 24), y: Math.max(0, r.y - 24), width: r.width + 48, height: r.height + 48 };
  });
  await page.screenshot({
    path: path.join(outDir, "sheet-zoom-fox.png"),
    clip: foxRect,
  });

  // 4. Close-up zoom of the mushrooms + footer legend
  const bottomRect = await page.evaluate(() => {
    const sheet = document.querySelector(".sheet-wrap").getBoundingClientRect();
    return { x: sheet.x, y: sheet.y + sheet.height * 0.48, width: sheet.width, height: sheet.height * 0.52 };
  });
  await page.screenshot({
    path: path.join(outDir, "sheet-zoom-bottom.png"),
    clip: bottomRect,
  });

  // 5. Run programmatic geometry & API validation inside the page
  const report = await page.evaluate(() => {
    const { cutPath, castSheet, cutFile, assets, CROWN_SVG } = window.__castsheetDebug;

    // Helper: check a path `d` for self-intersections by sampling along its length
    function checkPathGeometry(d) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.style.cssText = "position:fixed;left:-9999px;width:1000px;height:1000px";
      const pathEl = document.createElementNS("http://www.w3.org/2000/svg", "path");
      pathEl.setAttribute("d", d);
      svg.appendChild(pathEl);
      document.body.appendChild(svg);
      try {
        const len = pathEl.getTotalLength();
        const N = 480;
        const pts = [];
        for (let i = 0; i < N; i++) {
          const p = pathEl.getPointAtLength((i / N) * len);
          pts.push({ x: p.x, y: p.y });
        }
        const segCross = (a, b, c, d) => {
          const orient = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
          const o1 = orient(a, b, c), o2 = orient(a, b, d);
          const o3 = orient(c, d, a), o4 = orient(c, d, b);
          return (o1 * o2 < 0) && (o3 * o4 < 0);
        };
        let crossings = 0;
        for (let i = 0; i < N; i++) {
          const a = pts[i], b = pts[(i + 1) % N];
          for (let j = i + 2; j < N; j++) {
            if (i === 0 && j === N - 1) continue;
            const c = pts[j], dd = pts[(j + 1) % N];
            if (segCross(a, b, c, dd)) crossings++;
          }
        }
        const mCount = (d.match(/M/gi) || []).length;
        const zCount = (d.match(/Z/gi) || []).length;
        const box = pathEl.getBBox();
        return {
          length: +len.toFixed(1),
          mCount,
          zCount,
          crossings,
          bbox: { x: +box.x.toFixed(2), y: +box.y.toFixed(2), w: +box.width.toFixed(2), h: +box.height.toFixed(2) },
        };
      } finally {
        svg.remove();
      }
    }

    // Check standalone cutPath() on fox-a, mushrooms, and arch-bridge
    const foxCut = cutPath(assets["fox-a"], { offsetMm: 3 });
    const mushCut = cutPath(assets["mushrooms"], { offsetMm: 3 });
    const bridgeCut = cutPath(assets["arch-bridge"], { offsetMm: 3 });

    // Check placed figures on the currently rendered 2-char A4 sheet
    const sheetSvg = document.querySelector(".sheet-wrap svg");
    const figs = [...sheetSvg.querySelectorAll(".cast-figure")].map((g, i) => {
      const cutEl = g.querySelector("path.cut-line");
      const artEl = g.querySelector(".figure-artwork");
      const cBox = cutEl.getBBox();
      const aBox = artEl.getBBox();
      const tf = g.getAttribute("transform");
      const m = /translate\(([^,]+),\s*([^)]+)\)/.exec(tf);
      const tx = m ? parseFloat(m[1]) : 0, ty = m ? parseFloat(m[2]) : 0;
      const artTf = artEl.getAttribute("transform");
      const sm = /scale\(([^)]+)\)/.exec(artTf);
      const s = sm ? parseFloat(sm[1]) : 1;
      const geomCheck = checkPathGeometry(cutEl.getAttribute("d"));
      return {
        index: i,
        artWidthMm: +(aBox.width * s).toFixed(1),
        artHeightMm: +(aBox.height * s).toFixed(1),
        sheetBoxMm: {
          x0: +(tx + cBox.x).toFixed(1),
          y0: +(ty + cBox.y).toFixed(1),
          x1: +(tx + cBox.x + cBox.width).toFixed(1),
          y1: +(ty + cBox.y + cBox.height).toFixed(1),
        },
        cutCrossings: geomCheck.crossings,
        mCount: geomCheck.mCount,
        zCount: geomCheck.zCount,
      };
    });

    // Verify scarf recolour was actually applied (#2f6fb0 blue)
    const scarfFills = [...sheetSvg.querySelectorAll('[data-part="scarf"] path')].map(p => p.getAttribute("fill"));

    // Verify 4-char layout has zero overlap and stays inside 210x297
    const fourSvgStr = castSheet([
      { name: "Pip", svg: assets["fox-a"], recolors: { scarf: "#2f6fb0" } },
      { name: "Mushrooms", svg: assets["mushrooms"] },
      { name: "Bridge", svg: assets["arch-bridge"] },
      { name: "Pine", svg: assets["pine-2"] },
    ]);
    const holder = document.createElement("div");
    holder.style.cssText = "position:fixed;left:-9999px;width:210mm;height:297mm";
    holder.innerHTML = fourSvgStr;
    document.body.appendChild(holder);
    const fourBoxes = [...holder.querySelectorAll(".cast-figure")].map(g => {
      const cutEl = g.querySelector("path.cut-line");
      const cBox = cutEl.getBBox();
      const m = /translate\(([^,]+),\s*([^)]+)\)/.exec(g.getAttribute("transform"));
      const tx = parseFloat(m[1]), ty = parseFloat(m[2]);
      return { x0: tx + cBox.x, y0: ty + cBox.y, x1: tx + cBox.x + cBox.width, y1: ty + cBox.y + cBox.height };
    });
    holder.remove();
    let fourOverlaps = 0;
    for (let i = 0; i < fourBoxes.length; i++) {
      for (let j = i + 1; j < fourBoxes.length; j++) {
        const a = fourBoxes[i], b = fourBoxes[j];
        if (a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0) fourOverlaps++;
      }
    }
    const fourInBounds = fourBoxes.every(b => b.x0 >= 5 && b.x1 <= 205 && b.y0 >= 25 && b.y1 <= 275);

    // Check cutFile output
    const cutSvgStr = cutFile([
      { name: "Pip", svg: assets["fox-a"], recolors: { scarf: "#2f6fb0" } },
      { name: "Mushrooms", svg: assets["mushrooms"] },
    ]);
    const cutDoc = new DOMParser().parseFromString(cutSvgStr, "image/svg+xml").documentElement;

    return {
      standaloneCutPaths: {
        fox: checkPathGeometry(foxCut),
        mushrooms: checkPathGeometry(mushCut),
        bridge: checkPathGeometry(bridgeCut),
      },
      sheetFigures: figs,
      scarfFills,
      fourCharLayout: { count: fourBoxes.length, overlaps: fourOverlaps, inBounds: fourInBounds },
      cutFileCheck: {
        width: cutDoc.getAttribute("width"),
        height: cutDoc.getAttribute("height"),
        viewBox: cutDoc.getAttribute("viewBox"),
        pathCount: cutDoc.querySelectorAll("path").length,
        hasFillShapes: [...cutDoc.querySelectorAll("path")].some(p => p.getAttribute("fill") && p.getAttribute("fill") !== "none"),
      },
    };
  });

  console.log("VERIFICATION REPORT:\n" + JSON.stringify(report, null, 2));

  // 6. Screenshot Cut File preview
  await page.goto(`${BASE}?view=cut`, { waitUntil: "networkidle0" });
  await page.waitForFunction("window.__ready === true", { timeout: 20000 });
  await new Promise(r => setTimeout(r, 300));
  const sheetRect = await page.evaluate(() => {
    const r = document.querySelector(".sheet-wrap").getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  await page.screenshot({ path: path.join(outDir, "cut-file.png"), clip: sheetRect });

  // 7. Screenshot Fox with Crown attached
  await page.goto(`${BASE}?crown=1`, { waitUntil: "networkidle0" });
  await page.waitForFunction("window.__ready === true", { timeout: 20000 });
  await new Promise(r => setTimeout(r, 300));
  await page.screenshot({ path: path.join(outDir, "sheet-crown.png"), clip: sheetRect });

  // 8. Screenshot 4-character sheet
  await page.goto(`${BASE}?chars=4`, { waitUntil: "networkidle0" });
  await page.waitForFunction("window.__ready === true", { timeout: 20000 });
  await new Promise(r => setTimeout(r, 300));
  await page.screenshot({ path: path.join(outDir, "sheet-4chars.png"), clip: sheetRect });

  // Also save the downloaded SVGs to castsheet/out/ for inspection
  const { sheetSvg, cutSvg } = await page.evaluate(() => ({
    sheetSvg: window.__castsheetDebug.castSheet([
      { name: "Pip the Fox", svg: window.__castsheetDebug.assets["fox-a"], recolors: { scarf: "#2f6fb0" } },
      { name: "Forest Toadstools", svg: window.__castsheetDebug.assets["mushrooms"] },
    ], { paper: "A4" }),
    cutSvg: window.__castsheetDebug.cutFile([
      { name: "Pip the Fox", svg: window.__castsheetDebug.assets["fox-a"], recolors: { scarf: "#2f6fb0" } },
      { name: "Forest Toadstools", svg: window.__castsheetDebug.assets["mushrooms"] },
    ], { paper: "A4" }),
  }));
  fs.writeFileSync(path.join(outDir, "sheet.svg"), sheetSvg);
  fs.writeFileSync(path.join(outDir, "cutfile.svg"), cutSvg);

  console.log("Errors:", errors.length ? errors : "none");
} finally {
  await browser.close();
}
