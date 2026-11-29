// Seed ClickHouse with real pipeline/cache F13 draw timings + real headless book sessions
// driven on http://localhost:5190/book/, verify end-to-end stats, and capture screenshots to events/out/.
// Usage: node events/seed-and-verify.mjs [--reset]
import { createRequire } from "node:module";
import { readdir, readFile, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { hashPrompt } from "../pipeline/f13.mjs";

const require = createRequire(new URL("../../package.json", import.meta.url));
const puppeteer = require("puppeteer-core");

const DIR = fileURLToPath(new URL("./", import.meta.url));
const ROOT = fileURLToPath(new URL("../", import.meta.url));
const OUT_DIR = `${DIR}out/`;
const DATA_DIR = `${DIR}data`;
const BOOK_ORIGIN = "http://localhost:5190";
const EVENTS_PORT = 5187;
const EVENTS_ORIGIN = `http://127.0.0.1:${EVENTS_PORT}`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

if (process.argv.includes("--reset") && existsSync(DATA_DIR)) {
  await rm(DATA_DIR, { recursive: true, force: true });
}
await mkdir(OUT_DIR, { recursive: true });

// Import routes AFTER optional --reset so chDB starts cleanly
const { handleEvents, closeEvents } = await import("./routes.mjs");

// Spin up local events HTTP server on port 5187 for the duration of this script
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
};
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, EVENTS_ORIGIN);
    if (await handleEvents(req, res, url)) return;
    const rel = decodeURIComponent(url.pathname);
    if (rel.includes("\\") || rel.includes("\0") || rel.split("/").some(p => p.startsWith("."))) {
      res.writeHead(403); return res.end("forbidden");
    }
    let file = normalize(join(ROOT, rel));
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end("forbidden"); }
    if (file.endsWith("/")) file += "index.html";
    const body = await readFile(file);
    res.writeHead(200, {
      "Content-Type": MIME[extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(body);
  } catch (e) {
    if (!res.headersSent) { res.writeHead(404); res.end(e.message); }
  }
});
await new Promise(resolve => server.listen(EVENTS_PORT, "127.0.0.1", resolve));
console.log(`Events server listening on ${EVENTS_ORIGIN}`);

async function postEvents(events) {
  const r = await fetch(`${EVENTS_ORIGIN}/api/event?sync=1`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ events }),
  });
  if (!r.ok) throw new Error(`POST /api/event failed: ${r.status} ${await r.text()}`);
  return r.json();
}

// 1. Ingest real F13 fresh generation times from pipeline/cache/*.json metadata
async function importCacheTimings() {
  const startersDir = `${ROOT}pipeline/starters/`;
  const promptMap = new Map(); // hash -> { book, asset }
  for (const f of await readdir(startersDir)) {
    if (!f.endsWith(".json")) continue;
    const bookId = f.replace(/\.json$/, "");
    const st = JSON.parse(await readFile(`${startersDir}${f}`, "utf8"));
    for (const a of [...(st.cast || []), ...(st.props || [])]) {
      promptMap.set(hashPrompt(a.prompt), { book: bookId, asset: a.id });
    }
  }
  const cacheDir = `${ROOT}pipeline/cache/`;
  const events = [];
  for (const f of (await readdir(cacheDir)).sort()) {
    if (!f.endsWith(".json")) continue;
    const hash = f.replace(/\.json$/, "");
    const meta = JSON.parse(await readFile(`${cacheDir}${f}`, "utf8"));
    if (typeof meta.ms !== "number" || meta.ms <= 0) continue; // only real measured F13 API calls
    const known = promptMap.get(hash);
    const prompt = String(meta.prompt || "");
    const asset = known?.asset || (prompt.includes("crown") ? "crown" : prompt.includes("hat") ? "hat" : prompt.includes("firefly") ? "firefly" : prompt.includes("daisy") || prompt.includes("flower") ? "flower" : hash.slice(0, 8));
    events.push({
      ts: meta.date || Date.now(),
      session: "prefetch",
      book: known?.book || "",
      kind: "f13_draw",
      asset,
      part: "fresh",
      value: prompt.slice(0, 120),
      ms: meta.ms,
    });
  }
  const res = await postEvents(events);
  console.log(`Imported ${res.accepted} real F13 fresh draw timings from pipeline/cache/*.json`);
}

// Helper to drive one real browser book session on http://localhost:5190/book/
async function driveSession(browser, plan) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));

  const tOpen = Date.now();
  await page.goto(`${BOOK_ORIGIN}/book/?starter=${plan.starter}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction("window.__ready", { timeout: 60_000 });
  const openMs = Date.now() - tOpen;
  await sleep(1600);

  // Load our real browser tracker module inside the live book page
  const sessionInfo = await page.evaluate(async ({ eventsOrigin, book, openMs }) => {
    const mod = await import(`${eventsOrigin}/events/track.js`);
    mod.setEndpoint(`${eventsOrigin}/api/event`);
    mod.setBook(book);
    window.__track = mod;

    // Emit book_open + initial page_view
    const st = window.bookState();
    mod.track("book_open", { value: "starter", ms: openMs });
    mod.track("page_view", { part: st.story.pages[st.page].mood, value: String(st.page + 1) });

    // Record real cached asset fetch latencies measured by Resource Timing API
    const assetEntries = performance.getEntriesByType("resource")
      .filter(e => e.name.includes("/api/asset/"));
    const assetIds = Object.keys(st.sources);
    assetEntries.forEach((entry, idx) => {
      mod.track("f13_draw", {
        asset: assetIds[idx] || "asset",
        part: "cached",
        value: entry.name.split("/api/asset/")[1]?.split("?")[0]?.slice(0, 12) || "cache",
        ms: Math.max(1, Math.round(entry.duration)),
      });
    });
    return { session: mod.sessionId(), pages: st.story.pages.length, cachedFetches: assetEntries.length };
  }, { eventsOrigin: EVENTS_ORIGIN, book: plan.starter, openMs });

  // Tap-to-recolour real parts through the book's actual swatch picker UI
  for (const tap of plan.taps || []) {
    const hit = await page.evaluate(partPattern => {
      const re = new RegExp(partPattern, "i");
      const st = window.bookState();
      for (const c of st.cards) {
        const g = [...c.card.svg.querySelectorAll(".part")].find(el => re.test(el.dataset.part));
        if (g) {
          const r = g.getBoundingClientRect();
          if (r.width > 4 && r.height > 4) {
            return { x: r.x + r.width / 2, y: r.y + r.height / 2, asset: c.asset, part: g.dataset.part };
          }
        }
      }
      return null;
    }, tap.part);
    if (hit) {
      await page.mouse.click(hit.x, hit.y);
      await sleep(320);
      const sw = await page.$(`.sw[data-c="${tap.color}"]`);
      if (sw) {
        await sw.click();
        await sleep(350);
        await page.evaluate(({ asset, part, color }) => {
          window.__track.track("recolor", { asset, part, value: color });
        }, { asset: hit.asset, part: hit.part, color: tap.color });
      }
    }
  }

  // Turn pages and perform voice edits / night mode / narration / take-home on designated pages
  const totalTurns = plan.turns ?? 3;
  for (let t = 0; t < totalTurns; t++) {
    await page.evaluate(() => window.turn(1));
    await sleep(1600);
    const pg = await page.evaluate(() => {
      const st = window.bookState();
      const mood = st.story.pages[st.page].mood;
      window.__track.track("page_view", { part: mood, value: String(st.page + 1) });
      return { page: st.page + 1, mood };
    });

    // Run real voice edits via window.voiceEdit (hits real Gemini /api/voice-edit!)
    for (const utt of (plan.voiceByPage?.[pg.page] || [])) {
      const res = await page.evaluate(async utterance => {
        const t0 = performance.now();
        const ops = await window.voiceEdit(utterance);
        const ms = Math.round(performance.now() - t0);
        const opsSummary = (ops || []).map(o =>
          o.op === "recolor" ? `recolor:${o.asset}.${o.part}=${o.color}` :
          o.op === "attach" ? `attach:${o.asset}.${o.accessory}` :
          o.op === "mood" ? `mood:${o.palette}` : o.op
        ).join(", ");
        window.__track.track("voice_edit", {
          asset: ops?.[0]?.asset || "",
          part: opsSummary || "none",
          value: utterance,
          ms,
        });
        window.__track.track("gemini_plan", { part: "voice_edit", value: utterance, ms });
        for (const o of ops || []) {
          if (o.op === "recolor") window.__track.track("recolor", { asset: o.asset, part: o.part, value: o.color });
          if (o.op === "attach") window.__track.track("attach", { asset: o.asset, part: o.anchor || "head", value: o.accessory, ms });
          if (o.op === "mood") window.__track.track("night", { value: o.palette === "night" ? "on" : "off" });
        }
        return { utterance, ops: opsSummary, ms };
      }, utt);
      console.log(`  [${plan.starter} p${pg.page}] voiceEdit "${res.utterance}" -> ${res.ops} (${res.ms} ms)`);
      await sleep(500);
    }

    // Real narration call on a page if requested
    if (plan.narratePage === pg.page) {
      const nar = await page.evaluate(async () => {
        const st = window.bookState();
        const cur = st.story.pages[st.page];
        const t0 = performance.now();
        const r = await fetch("/api/narrate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: cur.text, mood: cur.mood }),
        });
        const buf = await r.arrayBuffer();
        const ms = Math.round(performance.now() - t0);
        const cache = r.headers.get("x-cache") || "MISS";
        window.__track.track("narrate", { part: cur.mood, value: `page ${st.page + 1} (${cache})`, ms });
        return { ok: r.ok, bytes: buf.byteLength, ms, cache };
      });
      console.log(`  [${plan.starter} p${pg.page}] narrate ${nar.cache} (${nar.ms} ms, ${nar.bytes} B)`);
    }
  }

  // Real cut-out cast sheet generation via castsheet/castsheet.js
  if (plan.takeHome) {
    const th = await page.evaluate(async () => {
      const { castSheet } = await import("/castsheet/castsheet.js");
      const st = window.bookState();
      const chars = st.story.cast
        .filter(c => st.sources[c.id])
        .map(c => ({
          svg: st.sources[c.id],
          name: c.id,
          recolors: st.recolours.filter(([a]) => a === c.id).map(([, part, color]) => ({ part, color })),
          accessories: st.accessories.filter(a => a.asset === c.id).map(a => ({ anchor: a.anchor, svg: a.svg, kind: a.kind })),
        }));
      const t0 = performance.now();
      const sheet = castSheet(chars);
      const ms = Math.round(performance.now() - t0);
      window.__track.track("take_home", {
        part: "pdf",
        value: chars.map(c => c.name).join(","),
        ms,
      });
      return { chars: chars.map(c => c.name), ms, ok: Boolean(sheet) };
    });
    console.log(`  [${plan.starter}] take_home castSheet(${th.chars.join(",")}) in ${th.ms} ms`);
  }

  await page.evaluate(() => window.__track.flushEvents());
  await sleep(300);
  await context.close();
  console.log(`Session ${sessionInfo.session} (${plan.starter}) done${errors.length ? ` [errors: ${errors.join("; ")}]` : ""}`);
}

await importCacheTimings();

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
  defaultViewport: { width: 1440, height: 900 },
});

try {
  // Drive 4 realistic sessions across all 3 cached starters
  await driveSession(browser, {
    starter: "pip",
    taps: [{ part: "^scarf$", color: "#6f9fb0" }],
    turns: 4,
    voiceByPage: {
      2: ["Make her scarf red"],
      3: ["Give her a crown"],
      5: ["Make it night"],
    },
    narratePage: 3,
    takeHome: true,
  });

  await driveSession(browser, {
    starter: "pip",
    taps: [{ part: "^scarf$", color: "#9b6fb0" }, { part: "tail", color: "#c8632f" }],
    turns: 3,
    voiceByPage: {
      2: ["Give her a flower"],
      4: ["Make her satchel green"],
    },
    narratePage: 2,
    takeHome: true,
  });

  await driveSession(browser, {
    starter: "lulu",
    taps: [{ part: "coat", color: "#e3a49a" }],
    turns: 4,
    voiceByPage: {
      3: ["Make the boat blue"],
      5: ["Make it night"],
    },
    narratePage: 4,
    takeHome: true,
  });

  await driveSession(browser, {
    starter: "bramble",
    taps: [{ part: "^hat$", color: "#41687a" }],
    turns: 3,
    voiceByPage: {
      2: ["Give her a hat"],
    },
    takeHome: false,
  });

  // Verify end-to-end API responses + edge cases
  const bad1 = await fetch(`${EVENTS_ORIGIN}/api/event`, { method: "POST", body: "not-json" });
  const bad2 = await fetch(`${EVENTS_ORIGIN}/api/event`, { method: "POST", body: JSON.stringify({ asset: "pip" }) });
  if (bad1.status !== 400 || bad2.status !== 400) {
    throw new Error(`Expected 400 on malformed payloads, got ${bad1.status}, ${bad2.status}`);
  }

  const statsRes = await fetch(`${EVENTS_ORIGIN}/api/events/stats`);
  const stats = await statsRes.json();
  if (!statsRes.ok || !stats.ok) throw new Error(`GET /api/events/stats failed: ${JSON.stringify(stats)}`);
  console.log("\n=== ClickHouse /api/events/stats ===");
  console.log("Engine:", stats.engine);
  console.log("Summary:", stats.summary);
  console.log("Storage:", stats.storage);
  for (const q of stats.queries) {
    console.log(`- [${q.id}] ${q.rows.length} rows in ${q.elapsed_ms} ms`);
    if (q.rows.length === 0) throw new Error(`Query ${q.id} unexpectedly returned 0 rows`);
  }

  // Screenshot events/index.html
  const shotPage = await browser.newPage();
  const pageErrors = [];
  shotPage.on("pageerror", e => pageErrors.push(String(e)));
  shotPage.on("console", m => m.type() === "error" && pageErrors.push(m.text()));
  await shotPage.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
  await shotPage.goto(`${EVENTS_ORIGIN}/events/`, { waitUntil: "networkidle0" });
  await shotPage.waitForFunction("window.__eventsReady", { timeout: 15_000 });
  await sleep(600);
  await shotPage.screenshot({ path: `${OUT_DIR}query-screen-top.png` });
  await shotPage.screenshot({ path: `${OUT_DIR}query-screen-full.png`, fullPage: true });
  console.log("\nSaved screenshots:", `${OUT_DIR}query-screen-top.png`, `${OUT_DIR}query-screen-full.png`);
  if (pageErrors.length) console.error("Page errors:", pageErrors);
} finally {
  await browser.close();
  server.close();
  await closeEvents();
}
