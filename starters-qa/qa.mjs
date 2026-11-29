// QA tool for Paper Tales starter books: audit, screenshot pages + contact sheets, 2x asset inspector, and single-asset F13 draw.
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { draw, hashPrompt, isCached, readCached } from "../pipeline/f13.mjs";
import { summarize } from "../pipeline/parts.mjs";

const require = createRequire(new URL("../../app/package.json", import.meta.url));
const puppeteer = require("puppeteer-core");

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const OUT = fileURLToPath(new URL("./out/", import.meta.url));
mkdirSync(OUT, { recursive: true });

const STARTERS = ["pip", "lulu", "bramble"];
const loadStarter = id => JSON.parse(readFileSync(`${ROOT}pipeline/starters/${id}.json`, "utf8"));

function parseArgs(argv) {
  const opts = { port: 5190, only: null, pos: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--port") opts.port = Number(argv[++i]);
    else if (argv[i] === "--only") opts.only = argv[++i].split(",");
    else opts.pos.push(argv[i]);
  }
  return opts;
}

async function launch() {
  return puppeteer.launch({
    executablePath: "/usr/bin/chromium",
    headless: "new",
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-gpu-sandbox"],
  });
}

async function audit() {
  for (const id of STARTERS) {
    const s = loadStarter(id);
    console.log(`\n=== ${id}: "${s.title}" (${s.pages.length} pages) ===`);
    for (const kind of ["cast", "props"]) {
      for (const a of s[kind]) {
        const h = hashPrompt(a.prompt);
        const cached = isCached(h);
        const info = cached ? summarize(await readCached(h), a.prompt) : null;
        console.log(`  [${kind}] ${a.id} (${a.size}) ${h.slice(0, 8)} cached=${cached} parts=${info?.named ?? 0} isScene=${info?.isScene} scenery=[${info?.scenery?.join(", ") || ""}]`);
        console.log(`     prompt: "${a.prompt}"`);
        if (info) console.log(`     parts: ${info.parts.map(p => p.count > 1 ? `${p.name}×${p.count}` : p.name).join(", ")}`);
      }
    }
  }
}

async function makeContactSheet(browser, title, pages, outPath) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1180, deviceScaleFactor: 1 });
  const cardsHtml = pages.map(p => {
    const b64 = readFileSync(p.file).toString("base64");
    return `<div class="tile">
      <div class="lbl"><b>Page ${p.num}</b> · mood: <code>${p.mood}</code> · cards: ${p.cards}</div>
      <img src="data:image/png;base64,${b64}">
      <div class="txt">${p.text}</div>
    </div>`;
  }).join("");
  await page.setContent(`<!doctype html><style>
    body{margin:0;padding:18px;background:#231c17;color:#fbf4e2;font:13px/1.35 system-ui,sans-serif}
    h1{margin:0 0 12px;font-size:20px;font-weight:600}
    .g{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
    .tile{background:#312720;border:1px solid #4e3f34;border-radius:8px;padding:8px;display:flex;flex-direction:column;gap:6px}
    .lbl{font-size:12px;color:#e9c98f}
    code{background:#47382d;padding:1px 5px;border-radius:4px;color:#fbf4e2}
    img{width:100%;border-radius:5px;display:block}
    .txt{font-size:11.5px;color:#dfd2be}
  </style><h1>${title}</h1><div class="g">${cardsHtml}</div>`, { waitUntil: "load" });
  const el = await page.$("body");
  await el.screenshot({ path: outPath });
  await page.close();
}

async function shoot(prefix, port, only) {
  const browser = await launch();
  try {
    const ids = only || STARTERS;
    for (const id of ids) {
      const s = loadStarter(id);
      const shotList = [];
      for (let p = 1; p <= s.pages.length; p++) {
        const pg = await browser.newPage();
        await pg.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
        const url = `http://127.0.0.1:${port}/book/?starter=${id}&page=${p}&ui=0`;
        await pg.goto(url, { waitUntil: "domcontentloaded" });
        await pg.waitForFunction(() => window.__ready === true, { timeout: 20000 });
        await new Promise(r => setTimeout(r, 3200));
        const file = `${OUT}${prefix}-${id}-p${p}.png`;
        await pg.screenshot({ path: file });
        await pg.close();
        const pageData = s.pages[p - 1];
        shotList.push({
          num: p,
          mood: pageData.mood,
          cards: pageData.cards.map(c => `${c.asset}(${c.x},${c.depth})`).join(" "),
          text: pageData.text,
          file,
        });
        console.log(`shot ${file}`);
      }
      const sheet = `${OUT}${prefix}-${id}-sheet.png`;
      await makeContactSheet(browser, `${prefix.toUpperCase()} — ${s.title} (${id})`, shotList, sheet);
      console.log(`sheet ${sheet}`);
    }
  } finally {
    await browser.close();
  }
}

async function shootAssets(prefix, port) {
  const seen = new Map();
  for (const id of STARTERS) {
    const s = loadStarter(id);
    for (const kind of ["cast", "props"]) {
      for (const a of s[kind]) {
        const hash = hashPrompt(a.prompt);
        if (!seen.has(hash)) {
          seen.set(hash, { label: `${id}/${a.id}`, size: a.size, prompt: a.prompt, hash, isCast: kind === "cast" });
        } else {
          seen.get(hash).label += `, ${id}/${a.id}`;
        }
      }
    }
  }
  const items = [...seen.values()];
  const browser = await launch();
  try {
    const pg = await browser.newPage();
    await pg.setViewport({ width: 1680, height: 1000, deviceScaleFactor: 1 });
    await pg.goto(`http://127.0.0.1:${port}/starters-qa/inspect.html`, { waitUntil: "networkidle0" });
    await pg.evaluate(list => window.renderAssets(list), items);
    const outPath = `${OUT}${prefix}-assets.png`;
    await pg.screenshot({ path: outPath, fullPage: true });
    console.log(`assets sheet ${outPath}`);
    await pg.close();
  } finally {
    await browser.close();
  }
}

async function drawOne(prompt, label, isCast, port) {
  console.log(`Drawing via F13: "${prompt}"`);
  const res = await draw(prompt);
  const info = summarize(res.svg, prompt);
  console.log(`Result: hash=${res.hash} cached=${res.cached} ms=${res.ms} parts=${info.named} isScene=${info.isScene} scenery=[${info.scenery.join(", ")}]`);
  console.log(`Parts: ${info.parts.map(p => p.count > 1 ? `${p.name}×${p.count}` : p.name).join(", ")}`);
  const browser = await launch();
  try {
    const pg = await browser.newPage();
    await pg.setViewport({ width: 900, height: 500, deviceScaleFactor: 1 });
    await pg.goto(`http://127.0.0.1:${port}/starters-qa/inspect.html`, { waitUntil: "networkidle0" });
    await pg.evaluate(list => window.renderAssets(list), [{ label: label || res.hash.slice(0, 8), size: "preview", prompt, hash: res.hash, isCast }]);
    const outPath = `${OUT}cand-${(label || "asset").replace(/[^a-z0-9_-]/gi, "_")}-${res.hash.slice(0, 8)}.png`;
    await pg.screenshot({ path: outPath, fullPage: true });
    console.log(`preview ${outPath}`);
    await pg.close();
  } finally {
    await browser.close();
  }
}

async function buildSheets(prefix, only) {
  const browser = await launch();
  try {
    for (const id of (only || STARTERS)) {
      const s = loadStarter(id);
      const shotList = s.pages.map((pageData, idx) => ({
        num: idx + 1,
        mood: pageData.mood,
        cards: pageData.cards.map(c => `${c.asset}(${c.x},${c.depth})`).join(" "),
        text: pageData.text,
        file: `${OUT}${prefix}-${id}-p${idx + 1}.png`,
      }));
      const sheet = `${OUT}${prefix}-${id}-sheet.png`;
      await makeContactSheet(browser, `${prefix.toUpperCase()} — ${s.title} (${id})`, shotList, sheet);
      console.log(`sheet ${sheet}`);
    }
  } finally {
    await browser.close();
  }
}

async function previewHashes(specs, outName, port) {
  const items = specs.map(s => {
    const [label, isCastStr, prompt] = s;
    return { label, size: "cand", prompt, hash: hashPrompt(prompt), isCast: isCastStr === "cast" };
  });
  const browser = await launch();
  try {
    const pg = await browser.newPage();
    await pg.setViewport({ width: 1680, height: 1000, deviceScaleFactor: 1 });
    await pg.goto(`http://127.0.0.1:${port}/starters-qa/inspect.html`, { waitUntil: "networkidle0" });
    await pg.evaluate(list => window.renderAssets(list), items);
    const outPath = `${OUT}${outName}.png`;
    await pg.screenshot({ path: outPath, fullPage: true });
    console.log(`preview ${outPath}`);
    await pg.close();
  } finally {
    await browser.close();
  }
}

const opts = parseArgs(process.argv.slice(2));
const cmd = opts.pos[0];
if (cmd === "audit") await audit();
else if (cmd === "shoot") await shoot(opts.pos[1] || "before", opts.port, opts.only);
else if (cmd === "sheets") await buildSheets(opts.pos[1] || "before", opts.only);
else if (cmd === "assets") await shootAssets(opts.pos[1] || "before", opts.port);
else if (cmd === "draw") await drawOne(opts.pos[1], opts.pos[2], opts.pos[3] !== "prop", opts.port);
else if (cmd === "preview") {
  const specs = JSON.parse(readFileSync(opts.pos[1], "utf8"));
  await previewHashes(specs, opts.pos[2] || "candidates", opts.port);
}
else console.log("Usage: node starters-qa/qa.mjs [audit | shoot before|after | sheets before|after | assets before|after | draw <prompt> <label> [cast|prop]] [--port 5190]");
