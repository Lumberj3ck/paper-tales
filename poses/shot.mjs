// Serve popup-book/ on port 5183, run pose/wiggle checks, and shoot moods.png + fox-heads.png + pivots-debug.png.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(new URL("../../app/package.json", import.meta.url));
const puppeteer = require("puppeteer-core");

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = fileURLToPath(new URL("./out/", import.meta.url));
const PORT = 5183;
const URL_BASE = `http://127.0.0.1:${PORT}/poses/`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

const server = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], {
  cwd: ROOT,
  stdio: "ignore",
});

async function waitForServer(url, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url); if (r.ok) return; } catch {}
    await sleep(100);
  }
  throw new Error("HTTP server did not start on " + url);
}

let browser;
try {
  await waitForServer(URL_BASE);
  browser = await puppeteer.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox"],
    defaultViewport: { width: 1520, height: 1180, deviceScaleFactor: 2 },
  });

  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push("PAGEERROR: " + e));
  page.on("console", m => m.type() === "error" && errors.push("CONSOLE: " + m.text()));

  // 1. Main showcase screenshot (poses/out/moods.png)
  await page.goto(`${URL_BASE}?animate=0`, { waitUntil: "networkidle0" });
  await page.waitForFunction("window.__ready", { timeout: 15000 });
  await sleep(250);

  const report = await page.evaluate(async () => {
    const { liveFox, liveOwl, pivots, pose, wiggleFor } = window.__poseDemo;
    const summarizeRig = (label, rig) => ({
      label,
      facing: rig.facing,
      headPivot: rig.groups.head?.pivot,
      headParts: rig.groups.head?.items.map(e => e.dataset.part) || [],
      ears: rig.groups.ears.map(e => ({ id: e.id, pivot: e.pivot, parts: e.items.map(el => el.dataset.part) })),
      tailPivot: rig.groups.tail?.pivot,
      tailParts: rig.groups.tail?.items.map(e => e.dataset.part) || [],
      wings: rig.groups.wings.map(w => ({ id: w.id, pivot: w.pivot, parts: w.items.map(el => el.dataset.part) })),
    });

    // Edge-case test: reset & missing parts & wiggleFor kinds
    pose(liveFox.card, "scared", { animate: false });
    const scaredMood = liveFox.card.svg.dataset.mood;
    pose(liveFox.card, null, { animate: false });
    const resetMood = liveFox.card.svg.dataset.mood;

    // Missing parts test on a bare SVG (e.g., mushrooms / prop)
    const propSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    propSvg.innerHTML = `<g class="art"><g class="part" data-part="cap"><rect x="10" y="10" width="40" height="30" fill="#a3412c"/></g></g>`;
    document.body.append(propSvg);
    let propThrew = false;
    try { pose({ svg: propSvg }, "scared", { animate: false }); pose({ svg: propSvg }, null); } catch { propThrew = true; }
    propSvg.remove();

    const wiggleKinds = {
      tail: wiggleFor("tail tip").kind,
      ear: wiggleFor("ear rim").kind,
      head: wiggleFor("head").kind,
      wing: wiggleFor("wing").kind,
      leg: wiggleFor("lower foreleg").kind,
      scarf: wiggleFor("scarf").kind,
    };

    // Generalization test on bunny & hedgehog from pipeline/cache/
    const { paperize } = await import("../src/paperize.js");
    const extraChars = {};
    for (const [name, hash] of [
      ["bunny", "0b8344cb56ff3e82e9717689c200a628f13c4f69ab43c62792d173c85f306541"],
      ["hedgehog", "c5af2916ac0595178eca7eb7c606f8f740ab5a96d33c1d74b41a81198587eea1"],
    ]) {
      const txt = await fetch(`../pipeline/cache/${hash}.svg`).then(r => r.text());
      const c = paperize(txt, { displaySize: 200 });
      const r = pose(c, "scared", { animate: false });
      extraChars[name] = {
        facing: r.facing,
        headParts: r.groups.head?.items.length || 0,
        ears: r.groups.ears.length,
        hasTail: !!r.groups.tail,
      };
      c.svg.remove();
    }

    return {
      fox: summarizeRig("fox", liveFox.rig),
      owl: summarizeRig("owl", liveOwl.rig),
      scaredMood, resetMood, propThrew, wiggleKinds, extraChars,
    };
  });

  // Test interactive tap-to-wiggle on the live fox tail and owl wing
  const tapResult = await page.evaluate(() => {
    const foxTail = document.querySelector('#playFox .part[data-part="tail"]');
    const owlWing = document.querySelector('#playOwl .part[data-part="wing"]');
    if (foxTail) foxTail.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    if (owlWing) owlWing.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return {
      foxLog: document.getElementById("foxLog").textContent,
      owlLog: document.getElementById("owlLog").textContent,
      foxAnims: foxTail ? foxTail.getAnimations().length : 0,
      owlAnims: owlWing ? owlWing.getAnimations().length : 0,
    };
  });
  await sleep(800); // let wiggles settle before clean screenshot

  await page.screenshot({ path: `${OUT}moods.png`, fullPage: true });

  // 2. High-res close-up of the 5 fox heads (poses/out/fox-heads.png)
  const foxGridBox = await page.evaluate(() => {
    const plates = [...document.querySelectorAll('#foxGrid .plate')];
    const rects = plates.map(p => p.getBoundingClientRect());
    const x0 = Math.min(...rects.map(r => r.left)) - 8;
    const y0 = Math.min(...rects.map(r => r.top)) - 8;
    const x1 = Math.max(...rects.map(r => r.right)) + 8;
    const y1 = Math.max(...rects.map(r => r.bottom)) + 8;
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  });
  // Also create a dedicated zoomed head comparison strip (zoomed tight onto each fox's head/ears/neck)
  await page.evaluate(() => {
    const strip = document.createElement("div");
    strip.id = "headZoomStrip";
    Object.assign(strip.style, {
      position: "fixed", left: "0", top: "0", zIndex: "9999",
      background: "#faf2e0", padding: "18px 20px",
      display: "grid", gridTemplateColumns: "repeat(5, 250px)", gap: "14px",
      fontFamily: "Georgia, serif", color: "#3b2a22",
    });
    const plates = [...document.querySelectorAll("#foxGrid .plate")];
    for (const p of plates) {
      const mood = p.dataset.mood;
      const cell = document.createElement("div");
      Object.assign(cell.style, {
        background: "#fffaf0", border: "1px solid rgba(130,96,62,.3)", borderRadius: "8px",
        padding: "10px", textAlign: "center", overflow: "hidden",
      });
      const svgClone = p.querySelector("svg.paper-card").cloneNode(true);
      // Crop viewBox tightly onto the fox's head + ears + scarf collar (x: 560..955, y: -15..335)
      svgClone.setAttribute("viewBox", "560 -15 395 350");
      svgClone.style.width = "228px";
      svgClone.style.height = "202px";
      const lbl = document.createElement("div");
      lbl.textContent = mood.toUpperCase();
      Object.assign(lbl.style, { marginTop: "6px", fontWeight: "700", fontSize: "14px", letterSpacing: ".12em", color: "#a3412c" });
      cell.append(svgClone, lbl);
      strip.append(cell);
    }
    document.body.append(strip);
  });
  await sleep(100);
  const stripEl = await page.$("#headZoomStrip");
  await stripEl.screenshot({ path: `${OUT}fox-heads.png` });

  // 3. Pivot overlay diagnostic screenshot (poses/out/pivots-debug.png)
  await page.goto(`${URL_BASE}?animate=0&pivots=1`, { waitUntil: "networkidle0" });
  await page.waitForFunction("window.__ready", { timeout: 15000 });
  await sleep(200);
  const gridClip = await page.evaluate(() => {
    const f = document.getElementById("foxGrid").getBoundingClientRect();
    const o = document.getElementById("owlGrid").getBoundingClientRect();
    return { x: f.left - 12, y: f.top - 40, width: f.width + 24, height: (o.bottom - f.top) + 56 };
  });
  await page.screenshot({ path: `${OUT}pivots-debug.png`, clip: gridClip });

  console.log(JSON.stringify({ report, tapResult, errors }, null, 2));
  if (errors.length) process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
