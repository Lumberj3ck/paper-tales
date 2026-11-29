// Paper Tales Red-Team QA Runner (Puppeteer headless against http://localhost:5190)
// Usage: node qa/run-qa.mjs
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";

const require = createRequire(new URL("../../app/package.json", import.meta.url));
const puppeteer = require("puppeteer-core");

const BASE = "http://localhost:5190";
const SHOTS = new URL("./shots/", import.meta.url).pathname;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const wantedSuites = new Set(process.argv.slice(2).map(s => s.toUpperCase()));
const runSuite = id => wantedSuites.size === 0 || wantedSuites.has(id);
const RESULTS_PATH = new URL("./results.json", import.meta.url);

let report = { timestamp: new Date().toISOString(), suites: {}, anomalies: [] };
try {
  const { readFile } = await import("node:fs/promises");
  if (wantedSuites.size > 0) {
    const prev = JSON.parse(await readFile(RESULTS_PATH, "utf8"));
    report = { ...prev, timestamp: new Date().toISOString() };
    report.anomalies = (report.anomalies || []).filter(a => !wantedSuites.has(a.suite));
  }
} catch {}
const saveReport = () => writeFile(RESULTS_PATH, JSON.stringify(report, null, 2));

function note(suite, msg, data = null) {
  const entry = { suite, msg, ...(data ? { data } : {}) };
  report.anomalies.push(entry);
  console.log(`  [!] ${suite}: ${msg}`, data ? JSON.stringify(data).slice(0, 220) : "");
}

function attachListeners(page) {
  const logs = { consoleErrors: [], consoleWarns: [], pageErrors: [], failedReqs: [], badStatuses: [] };
  page.on("pageerror", e => logs.pageErrors.push(String(e)));
  page.on("console", m => {
    if (m.type() === "error") logs.consoleErrors.push(m.text());
    if (m.type() === "warning") logs.consoleWarns.push(m.text());
  });
  page.on("requestfailed", req => {
    logs.failedReqs.push({ url: req.url(), method: req.method(), err: req.failure()?.errorText });
  });
  page.on("response", res => {
    if (res.status() >= 400) {
      logs.badStatuses.push({ url: res.url(), status: res.status(), method: res.request().method() });
    }
  });
  return logs;
}

async function inspectLayout(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth, vh = window.innerHeight;
    const rect = sel => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) };
    };
    const book = document.getElementById("book");
    const st = window.bookState ? window.bookState() : null;
    const bar = rect(".bar");
    const prev = rect("#prev");
    const next = rect("#next");
    const text = rect("#text");
    const plate = rect("#plate");
    const title = rect("#bookTitle");
    const folioL = rect("#folioL");
    const folioR = rect("#folioR");
    const pickerEl = document.getElementById("picker");
    const pickerOpen = pickerEl?.classList.contains("open") || false;
    const picker = pickerOpen ? rect("#picker") : null;
    const bookRect = rect("#book");
    const textEl = document.getElementById("text");
    const textOverflow = textEl ? textEl.scrollHeight > textEl.clientHeight + 2 : false;
    const cardSummary = (st?.cards || []).map(c => {
      const cardEl = c.slot.querySelector(".card");
      const cr = cardEl ? cardEl.getBoundingClientRect() : c.slot.getBoundingClientRect();
      return {
        asset: c.asset,
        flat: !!c.flat,
        pending: c.slot.classList.contains("pending"),
        parts: c.card.svg.querySelectorAll(".part").length,
        rect: { x: Math.round(cr.x), y: Math.round(cr.y), w: Math.round(cr.width), h: Math.round(cr.height) },
      };
    });
    const bookClasses = book ? [...book.classList] : [];
    const leafActive = [...document.querySelectorAll(".leaf.go")].map(l => l.id);
    return {
      viewport: { vw, vh },
      fit: getComputedStyle(book).getPropertyValue("--fit").trim(),
      page: st?.page,
      pagesTotal: st?.story?.pages?.length,
      title: st?.story?.title,
      night: st?.night,
      bookClasses,
      leafActive,
      status: document.getElementById("status")?.textContent || "",
      barOverflow: bar ? (bar.x < 0 || bar.r > vw) : false,
      bar, prev, next, bookRect, text, plate, titleRect: title, folioL, folioR,
      textOverflow,
      pickerOpen, picker,
      pickerOffscreen: picker ? (picker.x < 0 || picker.y < 0 || picker.r > vw || picker.b > vh) : false,
      cardCount: cardSummary.length,
      cards: cardSummary,
    };
  });
}

async function openBook(browser, { starter = "pip", width = 1440, height = 900, queryExtra = "" } = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  const logs = attachListeners(page);
  const t0 = Date.now();
  await page.goto(`${BASE}/book/?starter=${starter}${queryExtra}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction("window.__ready === true", { timeout: 30000 });
  const readyMs = Date.now() - t0;
  // Wait for initial rise animation
  await sleep(1400);
  return { page, logs, readyMs };
}

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

try {
  // =========================================================================
  // SUITE A: Multi-starter & Multi-viewport layout & spread audit
  // =========================================================================
  if (runSuite("A")) {
  console.log("\n=== SUITE A: Multi-starter & Multi-viewport ===");
  report.suites.A = [];

  const matrix = [
    { starter: "pip", width: 1440, height: 900, allPages: true },
    { starter: "pip", width: 1280, height: 720, allPages: true },
    { starter: "pip", width: 1024, height: 768, allPages: true },
    { starter: "bramble", width: 1440, height: 900, allPages: true },
    { starter: "bramble", width: 1024, height: 768, allPages: false },
    { starter: "lulu", width: 1440, height: 900, allPages: true },
    { starter: "lulu", width: 1024, height: 768, allPages: false },
  ];

  for (const cfg of matrix) {
    const tag = `${cfg.starter}-${cfg.width}x${cfg.height}`;
    const { page, logs, readyMs } = await openBook(browser, cfg);
    // Wait for pose (1500ms after renderPage)
    await sleep(600);
    const pages = [];
    const total = await page.evaluate(() => window.bookState().story.pages.length);
    const maxP = cfg.allPages ? total : 1;

    for (let p = 0; p < maxP; p++) {
      if (p > 0) {
        const tTurn = Date.now();
        await page.evaluate(() => window.turn(1));
        const turnMs = Date.now() - tTurn;
        await sleep(1800); // let rise + pose settle
        pages.push({ page: p + 1, turnMs, ...(await inspectLayout(page)) });
      } else {
        pages.push({ page: 1, turnMs: 0, ...(await inspectLayout(page)) });
      }
      const cur = pages[pages.length - 1];
      if (cur.barOverflow) note("A", `${tag} p${p + 1}: bottom .bar overflows viewport`, cur.bar);
      if (!cur.bookClasses.includes("up")) note("A", `${tag} p${p + 1}: .book missing .up class`, cur.bookClasses);
      if (cur.cards.some(c => c.pending)) note("A", `${tag} p${p + 1}: card stuck in .pending`, cur.cards.filter(c => c.pending));

      // Save key screenshots
      if (p === 0 || (cfg.starter === "pip" && p === 2) || (cfg.width === 1440 && p === 3) || (cfg.width === 1440 && p === total - 1)) {
        await page.screenshot({ path: `${SHOTS}A-${tag}-p${p + 1}.png` });
      }
    }

    if (logs.consoleErrors.length || logs.pageErrors.length || logs.failedReqs.length || logs.badStatuses.length) {
      note("A", `${tag}: errors/failed requests`, logs);
    }
    report.suites.A.push({ tag, readyMs, pages, logs });
    console.log(`  ${tag}: ready=${readyMs}ms, pagesChecked=${maxP}, barOverflow=${pages.some(x => x.barOverflow)}, errors=${logs.consoleErrors.length + logs.pageErrors.length + logs.badStatuses.length}`);
    await page.close();
  }
  await saveReport();
  }

  // =========================================================================
  // SUITE B: Rapid page turns, double-clicks, arrow spam, bare-paper clicks, stale pose timers
  // =========================================================================
  if (runSuite("B")) {
  console.log("\n=== SUITE B: Rapid turns & stress ===");
  {
    const { page, logs } = await openBook(browser, { starter: "pip", width: 1440, height: 900 });
    await sleep(600);
    const bRes = {};

    // Measure single clean turn
    const t0 = Date.now();
    await page.evaluate(() => window.turn(1));
    bRes.cleanTurnMs = Date.now() - t0;
    await sleep(1400);

    // Double-click #next rapidly
    await page.click("#next");
    await sleep(60);
    await page.click("#next");
    await sleep(1600);
    bRes.afterDoubleClickNext = await inspectLayout(page);

    // Spam ArrowRight 8 times at 80ms intervals
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("ArrowRight");
      await sleep(80);
    }
    await sleep(1600);
    bRes.afterArrowRightSpam = await inspectLayout(page);

    // Spam ArrowLeft 10 times at 70ms intervals (past page 0)
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press("ArrowLeft");
      await sleep(70);
    }
    await sleep(1600);
    bRes.afterArrowLeftSpam = await inspectLayout(page);

    // Click bare paper on right & left rapidly
    await page.mouse.click(1200, 750);
    await sleep(100);
    await page.mouse.click(1200, 750);
    await sleep(1600);
    bRes.afterPaperClick = await inspectLayout(page);

    // Verify busy flag is not stuck by doing one more clean turn
    const beforePage = await page.evaluate(() => window.bookState().page);
    await page.evaluate(() => window.turn(1));
    await sleep(1400);
    const afterPage = await page.evaluate(() => window.bookState().page);
    bRes.postStressTurnWorked = afterPage !== beforePage;
    if (!bRes.postStressTurnWorked) note("B", "busy flag appears STUCK after rapid turns", { beforePage, afterPage });

    // Test STALE POSE TIMER race:
    // Go to page 3 (index 2, mood="scared"), immediately turn to page 4 (index 3, mood="brave") BEFORE 1500ms,
    // and inspect whether page 3's scared pose timer fires on page 4!
    await page.evaluate(async () => {
      while (window.bookState().page > 0) await window.turn(-1);
    });
    await sleep(1600);
    await page.evaluate(() => window.turn(1)); // → page 1 (happy)
    await sleep(1300); // turn takes ~1200ms, pose timer scheduled for +1500ms after renderPage (at ~780ms into turn -> fires at ~2280ms)
    // Turn again right away to page 2 (scared) BEFORE page 1's pose timer fires!
    await page.evaluate(() => window.turn(1)); // → page 2 (scared)
    // Check pip's data-mood immediately after swap (~900ms into turn2, right when p1's pose timer fires!)
    const moodTimeline = [];
    for (let t = 0; t < 3200; t += 250) {
      const m = await page.evaluate(() => {
        const st = window.bookState();
        const pip = st.cards.find(c => c.asset === "pip");
        return { page: st.page, expectedMood: st.story.pages[st.page].mood, actualMood: pip?.card.svg.dataset.mood || "" };
      });
      moodTimeline.push({ t, ...m });
      await sleep(250);
    }
    bRes.staleTimerTimeline = moodTimeline;
    const wrongMoodHit = moodTimeline.find(x => x.actualMood && x.actualMood !== x.expectedMood);
    if (wrongMoodHit) {
      note("B", "Stale setTimeout pose timer from previous page applied WRONG mood to new page!", wrongMoodHit);
      await page.screenshot({ path: `${SHOTS}B-stale-pose.png` });
    }

    bRes.logs = logs;
    report.suites.B = bRes;
    console.log(`  cleanTurn=${bRes.cleanTurnMs}ms, postStressTurnWorked=${bRes.postStressTurnWorked}, wrongMoodHit=${!!wrongMoodHit}`);
    await page.close();
  }
  await saveReport();
  }

  // =========================================================================
  // SUITE C: Tap-to-recolour & Swatch Picker stress (1440x900 & 1024x768)
  // =========================================================================
  if (runSuite("C")) {
  console.log("\n=== SUITE C: Tap parts & Swatch Picker ===");
  {
    const cRes = { viewports: {} };
    for (const [w, h] of [[1440, 900], [1024, 768]]) {
      const tag = `${w}x${h}`;
      const { page, logs } = await openBook(browser, { starter: "pip", width: w, height: h });
      await sleep(1800);
      const taps = [];

      // Collect clickable parts across cards (pip scarf, pip tail, pip bag, mushrooms, fir, hills/sun, ground/meadow)
      const targets = await page.evaluate(() => {
        const out = [];
        for (const c of window.bookState().cards) {
          const gs = [...c.card.svg.querySelectorAll(".part")];
          const pickNames = c.asset === "pip" ? ["scarf", "tail", "bag", "head"] : [gs[0]?.dataset.part];
          for (const want of pickNames) {
            if (!want) continue;
            const g = gs.find(x => x.dataset.part === want || x.dataset.part?.includes(want));
            if (!g) continue;
            const r = g.getBoundingClientRect();
            if (r.width > 2 && r.height > 2) {
              out.push({ asset: c.asset, part: g.dataset.part, x: r.x + r.width / 2, y: r.y + r.height / 2, flat: !!c.flat });
            }
          }
        }
        return out;
      });

      for (const t of targets) {
        await page.mouse.click(t.x, t.y);
        await sleep(300);
        const lay = await inspectLayout(page);
        const heading = await page.evaluate(() => document.querySelector("#picker h4")?.textContent || "");
        const rec = { ...t, pickerOpen: lay.pickerOpen, heading, picker: lay.picker, pickerOffscreen: lay.pickerOffscreen };
        taps.push(rec);
        if (lay.pickerOffscreen) {
          note("C", `${tag}: swatch picker OFFSCREEN after tapping ${t.asset}.${t.part}`, lay.picker);
          await page.screenshot({ path: `${SHOTS}C-picker-offscreen-${tag}-${t.asset}.png` });
        }
        if (lay.pickerOpen && t.asset === "pip" && t.part.includes("scarf")) {
          // Pick red swatch
          await page.click('.sw[data-c="#a3412c"]');
          await sleep(350);
          await page.screenshot({ path: `${SHOTS}C-recolored-scarf-${tag}.png` });
        } else if (lay.pickerOpen && t.asset === "ground") {
          await page.screenshot({ path: `${SHOTS}C-picker-ground-${tag}.png` });
          // Pick a swatch on ground and see what happens
          await page.click('.sw[data-c="#9b6fb0"]');
          await sleep(300);
        } else if (lay.pickerOpen && t.asset === "hills") {
          await page.screenshot({ path: `${SHOTS}C-picker-hills-${tag}.png` });
          await page.mouse.click(20, 20); // dismiss
          await sleep(200);
        } else if (lay.pickerOpen) {
          await page.mouse.click(20, 20);
          await sleep(200);
        }
      }

      // Test: open picker on a part, then press ArrowRight to turn page WITHOUT closing picker!
      const pipHit = targets.find(t => t.asset === "pip" && t.part.includes("scarf"));
      let pickerStuckOnTurn = false;
      if (pipHit) {
        await page.mouse.click(pipHit.x, pipHit.y);
        await sleep(350);
        await page.keyboard.press("ArrowRight");
        await sleep(1600);
        const afterTurnLay = await inspectLayout(page);
        pickerStuckOnTurn = afterTurnLay.pickerOpen;
        if (pickerStuckOnTurn) {
          note("C", `${tag}: Swatch picker STAYS STUCK OPEN after turning page via ArrowRight!`, afterTurnLay.picker);
          await page.screenshot({ path: `${SHOTS}C-picker-stuck-after-turn-${tag}.png` });
          // Try clicking a swatch in the stale picker!
          await page.click('.sw[data-c="#6f9fb0"]');
          await sleep(300);
        }
      }

      // Verify scarf recolour persisted on page 2..5
      const scarfAcrossPages = [];
      for (let p = 1; p < 5; p++) {
        const fills = await page.evaluate(() => {
          const pip = window.bookState().cards.find(c => c.asset === "pip");
          if (!pip) return null;
          return [...pip.card.svg.querySelectorAll('.part[data-part^="scarf"] > *')].map(el => el.getAttribute("fill"));
        });
        scarfAcrossPages.push({ page: p + 1, fills });
        if (p < 4) {
          await page.evaluate(() => window.turn(1));
          await sleep(1500);
        }
      }

      cRes.viewports[tag] = { taps, pickerStuckOnTurn, scarfAcrossPages, logs };
      console.log(`  ${tag}: tapped=${taps.length}, pickerStuckOnTurn=${pickerStuckOnTurn}, errors=${logs.consoleErrors.length + logs.pageErrors.length}`);
      await page.close();
    }
    report.suites.C = cRes;
  }
  await saveReport();
  }

  // =========================================================================
  // SUITE D: window.voiceEdit(...) with 12 varied utterances
  // =========================================================================
  if (runSuite("D")) {
  console.log("\n=== SUITE D: window.voiceEdit (12 utterances) ===");
  {
    const { page, logs } = await openBook(browser, { starter: "pip", width: 1440, height: 900 });
    await sleep(1800);
    // Navigate to page 2 (has pip, owl, fir) so owl is also on screen
    await page.evaluate(() => window.turn(1));
    await sleep(2200);

    const utterances = [
      "make her scarf red",
      "give her a crown",
      "make it night",
      "turn it back to day",
      "make her bag blue and her tail tip purple",
      "give the owl a hat",
      "make her wings pink",
      "give her a magic lightsaber",
      "turn the whole world upside down into lava",
      "asdfghjkl 12345",
      "make the mushrooms green",
      "",
    ];

    const results = [];
    for (const u of utterances) {
      const t0 = Date.now();
      const res = await page.evaluate(async utt => {
        try {
          const ops = await window.voiceEdit(utt);
          return { ok: true, ops, status: document.getElementById("status")?.textContent || "" };
        } catch (err) {
          return { ok: false, error: String(err), status: document.getElementById("status")?.textContent || "" };
        }
      }, u);
      const ms = Date.now() - t0;
      await sleep(500);
      results.push({ utterance: u, ms, ...res });
      console.log(`  "${u}" (${ms}ms) -> ok=${res.ok} ops=${JSON.stringify(res.ops || res.error)} status="${res.status}"`);
      if (!res.ok) note("D", `voiceEdit("${u}") threw uncaught error`, res);
      if (u === "make her bag blue and her tail tip purple") {
        await page.screenshot({ path: `${SHOTS}D-voice-compound.png` });
      }
      if (u === "give the owl a hat") {
        await sleep(600);
        await page.screenshot({ path: `${SHOTS}D-voice-owl-hat.png` });
      }
    }
    report.suites.D = { results, logs };
    await page.close();
  }
  await saveReport();
  }

  // =========================================================================
  // SUITE E: Night mode toggling mid-turn, rapid toggling, night + recolour, glowing windows check
  // =========================================================================
  if (runSuite("E")) {
  console.log("\n=== SUITE E: Night mode stress & interactions ===");
  {
    const { page, logs } = await openBook(browser, { starter: "pip", width: 1440, height: 900 });
    await sleep(1800);
    const eRes = {};

    // 1. Toggle setNight(true) MID-TURN (right around card swap at 450ms)
    page.evaluate(() => window.turn(1)); // don't await
    await sleep(450);
    await page.evaluate(() => window.setNight(true));
    await sleep(2200);
    eRes.afterNightMidTurn = await page.evaluate(() => {
      const st = window.bookState();
      return {
        night: st.night,
        page: st.page,
        bookHasNight: document.getElementById("book").classList.contains("night"),
        rootHasNight: document.documentElement.classList.contains("night-theme"),
        cardNightAmounts: st.cards.map(c => ({ asset: c.asset, nightAmount: c.card.svg.dataset.nightAmount || "none" })),
      };
    });
    if (eRes.afterNightMidTurn.cardNightAmounts.some(c => c.nightAmount === "none" || parseFloat(c.nightAmount) < 0.9)) {
      note("E", "Cards stayed DAYLIGHT after setNight(true) called mid-turn!", eRes.afterNightMidTurn.cardNightAmounts);
      await page.screenshot({ path: `${SHOTS}E-night-midturn-desync.png` });
    }

    // 2. Toggle setNight(false) MID-TURN (at 450ms)
    page.evaluate(() => window.turn(1)); // don't await
    await sleep(450);
    await page.evaluate(() => window.setNight(false));
    await sleep(2200);
    eRes.afterDayMidTurn = await page.evaluate(() => {
      const st = window.bookState();
      return {
        night: st.night,
        page: st.page,
        bookHasNight: document.getElementById("book").classList.contains("night"),
        cardNightAmounts: st.cards.map(c => ({ asset: c.asset, nightAmount: c.card.svg.dataset.nightAmount || "none" })),
      };
    });
    if (eRes.afterDayMidTurn.cardNightAmounts.some(c => c.nightAmount !== "none" && parseFloat(c.nightAmount) > 0.05)) {
      note("E", "Cards stayed NIGHTIFIED after setNight(false) called mid-turn!", eRes.afterDayMidTurn.cardNightAmounts);
      await page.screenshot({ path: `${SHOTS}E-day-midturn-desync.png` });
    }

    // 3. Night + Recolour interaction test:
    // Turn night ON cleanly -> wait -> recolour Pip's scarf red -> turn night OFF -> check scarf colour!
    await page.evaluate(() => window.setNight(true));
    await sleep(1400);
    const scarfBeforeNightRecolor = await page.evaluate(() => {
      const pip = window.bookState().cards.find(c => c.asset === "pip");
      return [...pip.card.svg.querySelectorAll('.part[data-part^="scarf"] > *')].map(el => ({ fill: el.getAttribute("fill"), dayFill: el.dataset.dayFill, nightFill: el.dataset.nightFill }));
    });
    // Recolour scarf to bright red via picker while in night mode
    const scarfPt = await page.evaluate(() => {
      const g = [...document.querySelectorAll(".part")].find(x => x.dataset.part === "scarf");
      const r = g.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    });
    await page.mouse.click(...scarfPt);
    await sleep(300);
    await page.click('.sw[data-c="#a3412c"]');
    await sleep(400);
    await page.screenshot({ path: `${SHOTS}E-recolor-during-night.png` });
    const scarfDuringNight = await page.evaluate(() => {
      const pip = window.bookState().cards.find(c => c.asset === "pip");
      return [...pip.card.svg.querySelectorAll('.part[data-part^="scarf"] > *')].map(el => ({ fill: el.getAttribute("fill"), dayFill: el.dataset.dayFill, nightFill: el.dataset.nightFill }));
    });
    // Now turn night OFF!
    await page.evaluate(() => window.setNight(false));
    await sleep(1400);
    const scarfAfterDayRestore = await page.evaluate(() => {
      const pip = window.bookState().cards.find(c => c.asset === "pip");
      return [...pip.card.svg.querySelectorAll('.part[data-part^="scarf"] > *')].map(el => ({ fill: el.getAttribute("fill"), dayFill: el.dataset.dayFill, nightFill: el.dataset.nightFill }));
    });
    eRes.nightRecolorTest = { scarfBeforeNightRecolor, scarfDuringNight, scarfAfterDayRestore };
    // Check if during night the recoloured scarf was full daylight brightness (not moonlit), and what happened on day restore
    console.log("  Night+Recolour:", JSON.stringify(scarfDuringNight[0]), "-> day:", JSON.stringify(scarfAfterDayRestore[0]));

    // 4. Check glowing light parts in Pip across all 5 pages!
    await page.evaluate(() => window.setNight(true));
    await sleep(1400);
    const pipGlows = await page.evaluate(() => {
      const st = window.bookState();
      const lightRe = /\b(lamp|lantern|window|windows|star|stars|moon|firefly|fireflies|glow|candle|light|lights|beacon|flame|ember|spark|torch)\b/i;
      const byAsset = {};
      for (const [id, svg] of Object.entries(st.sources)) {
        const parts = [...svg.matchAll(/<!--(.*?)-->/g)].map(m => m[1].trim());
        byAsset[id] = parts.filter(p => lightRe.test(p));
      }
      return byAsset;
    });
    eRes.pipLightParts = pipGlows;
    const totalPipLights = Object.values(pipGlows).flat().length;
    if (totalPipLights === 0) {
      note("E", "Pip starter has ZERO lamp/window/light parts across all assets (PLAN.md §9 says 'windows glow')", pipGlows);
    }

    // 5. Check rapid setNight(true) then setNight(false) after 150ms
    await page.evaluate(() => window.setNight(false));
    await sleep(1400);
    await page.evaluate(() => {
      window.setNight(true);
      setTimeout(() => window.setNight(false), 150);
    });
    await sleep(1600);
    eRes.afterRapidNightToggle = await page.evaluate(() => ({
      night: window.bookState().night,
      bookHasNight: document.getElementById("book").classList.contains("night"),
      cardNightAmounts: window.bookState().cards.map(c => ({ asset: c.asset, amt: c.card.svg.dataset.nightAmount })),
    }));
    eRes.logs = logs;
    report.suites.E = eRes;
    await page.close();
  }
  await saveReport();
  }

  // =========================================================================
  // SUITE F: window.giveAccessory(...) twice, concurrent race, stacking, page-turn mention race, pronoun
  // =========================================================================
  if (runSuite("F")) {
  console.log("\n=== SUITE F: giveAccessory stress & edge cases ===");
  {
    const { page, logs } = await openBook(browser, { starter: "pip", width: 1440, height: 900 });
    await sleep(1800);
    const fRes = {};

    // 1. Concurrent double giveAccessory("pip", "head", "crown") without awaiting first!
    await page.evaluate(() => Promise.all([
      window.giveAccessory("pip", "head", "crown"),
      window.giveAccessory("pip", "head", "crown"),
    ]));
    await sleep(600);
    fRes.concurrentDoubleCrown = await page.evaluate(() => {
      const st = window.bookState();
      const pip = st.cards.find(c => c.asset === "pip");
      return {
        accessoriesArrayLen: st.accessories.length,
        accessoriesKinds: st.accessories.map(a => `${a.asset}:${a.kind}`),
        domCrowns: pip?.card.svg.querySelectorAll('g.accessory-pose[data-accessory="crown"]').length,
        text: document.getElementById("text").textContent,
      };
    });
    if (fRes.concurrentDoubleCrown.accessoriesArrayLen > 1) {
      note("F", "Race condition: concurrent giveAccessory('pip','head','crown') pushed DUPLICATE entries & double-rewrote text!", fRes.concurrentDoubleCrown);
    }

    // 2. Sequential duplicate giveAccessory("pip", "head", "crown") — verify deduplication works sequentially
    const textBefore = await page.evaluate(() => document.getElementById("text").textContent);
    await page.evaluate(() => window.giveAccessory("pip", "head", "crown"));
    const textAfter = await page.evaluate(() => document.getElementById("text").textContent);
    fRes.sequentialDoubleCrownNoop = textBefore === textAfter;

    // 3. Stack crown + hat + flower on Pip!
    await page.evaluate(() => window.giveAccessory("pip", "head", "hat"));
    await page.evaluate(() => window.giveAccessory("pip", "head", "flower"));
    await sleep(500);
    fRes.stackedThreeAccessories = await page.evaluate(() => ({
      accessories: window.bookState().accessories.map(a => a.kind),
      text: document.getElementById("text").textContent,
      domGroups: [...window.bookState().cards.find(c => c.asset === "pip").card.svg.querySelectorAll("g.accessory-pose")].map(g => g.dataset.accessory),
    }));
    await page.screenshot({ path: `${SHOTS}F-three-accessories-stacked.png` });

    // 4. Turn page and measure how long accessories take to appear on Pip!
    await page.evaluate(() => window.turn(1));
    const accAppearTimeline = [];
    for (let t = 0; t <= 3200; t += 200) {
      const cnt = await page.evaluate(() => {
        const pip = window.bookState().cards.find(c => c.asset === "pip");
        return pip ? pip.card.svg.querySelectorAll("g.accessory-pose").length : -1;
      });
      accAppearTimeline.push({ t, cnt });
      await sleep(200);
    }
    const firstSeen = accAppearTimeline.find(x => x.cnt > 0);
    fRes.accessoryAppearAfterTurnMs = firstSeen ? firstSeen.t : -1;
    if (!firstSeen || firstSeen.t >= 2000) {
      note("F", `Accessories take ~${firstSeen?.t}ms AFTER turn() resolves to pop onto Pip on the new page (visible naked Pip gap)!`, { firstSeen });
    }
    await page.screenshot({ path: `${SHOTS}F-accessories-after-turn.png` });

    // 5. Turn page WHILE /api/mention is in flight!
    // Use owl (doesn't have crown yet), call giveAccessory("owl", "head", "crown") then immediately turn(1)
    const p2TextBefore = await page.evaluate(() => document.getElementById("text").textContent);
    const mentionPromise = page.evaluate(() => window.giveAccessory("owl", "head", "crown"));
    await sleep(100); // giveAccessory already fetched crown.svg (local, fast) and is now awaiting /api/mention (Gemini ~500-1500ms)
    await page.evaluate(() => window.turn(1)); // turn from page 2 to page 3!
    await mentionPromise;
    await sleep(500);
    const p3TextAfter = await page.evaluate(() => ({
      page: window.bookState().page,
      displayedText: document.getElementById("text").textContent,
      expectedP3Text: window.bookState().story.pages[window.bookState().page].text,
    }));
    fRes.mentionMidTurnRace = { p2TextBefore, p3TextAfter };
    if (p3TextAfter.displayedText.includes("Old Owl") || p3TextAfter.displayedText.includes("honey cake")) {
      note("F", "CRITICAL: giveAccessory() while turning page overwrites the NEW page's text with the OLD page's text!", p3TextAfter);
      await page.screenshot({ path: `${SHOTS}F-mention-wrong-page-text.png` });
    }

    // 6. Test tapping an attached accessory (does it wiggle / open picker cleanly?)
    await page.evaluate(() => window.turn(-1)); // back to page 2
    await sleep(3000);
    const crownPt = await page.evaluate(() => {
      const g = document.querySelector('g.part[data-accessory="crown"]');
      if (!g) return null;
      const r = g.getBoundingClientRect();
      return { part: g.dataset.part, x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    if (crownPt) {
      await page.mouse.click(crownPt.x, crownPt.y);
      await sleep(350);
      await page.screenshot({ path: `${SHOTS}F-tap-crown-picker.png` });
      await page.click('.sw[data-c="#6f9fb0"]');
      await sleep(350);
      // Turn to page 3 and wait for crown to reattach — does crown keep its recolour?!
      await page.evaluate(() => window.turn(1));
      await sleep(3200);
      const crownFillsNextPage = await page.evaluate(() => {
        const pip = window.bookState().cards.find(c => c.asset === "pip");
        return [...(pip?.card.svg.querySelectorAll('g.part[data-accessory="crown"] > *') || [])].map(e => e.getAttribute("fill"));
      });
      fRes.crownRecolorPersists = crownFillsNextPage;
      console.log("  Crown fills on next page after recolour:", crownFillsNextPage);
    }

    fRes.logs = logs;
    report.suites.F = fRes;
    await page.close();
  }
  await saveReport();
  }

  // =========================================================================
  // SUITE G: Switch starter mid-way & Dynamic Window Resize
  // =========================================================================
  if (runSuite("G")) {
  console.log("\n=== SUITE G: Starter switch mid-way & Resize ===");
  {
    const { page, logs } = await openBook(browser, { starter: "pip", width: 1440, height: 900, queryExtra: "&page=3" });
    await sleep(1800);
    const gRes = {};

    // Enable night mode, attach crown, open picker, start narration, then switch starter to bramble!
    await page.evaluate(() => window.setNight(true));
    await sleep(600);
    await page.evaluate(() => window.giveAccessory("pip", "head", "crown"));
    await sleep(300);
    // Open picker
    const pipPt = await page.evaluate(() => {
      const g = [...document.querySelectorAll(".part")].find(x => x.dataset.part === "scarf");
      const r = g.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    });
    await page.mouse.click(...pipPt);
    await sleep(300);
    // Turn on read aloud
    await page.click("#read");
    await sleep(300);

    // Now switch starter dropdown to "bramble"!
    await page.select("#starter", "bramble");
    await sleep(2200);
    gRes.afterSwitchToBramble = await inspectLayout(page);
    gRes.readStillOnAfterSwitch = await page.evaluate(() => document.getElementById("read").classList.contains("on"));
    if (gRes.afterSwitchToBramble.page !== 0) {
      note("G", `Switching starter opened on page ${gRes.afterSwitchToBramble.page + 1} instead of page 1 (stale ?page=3 query param!)`, { page: gRes.afterSwitchToBramble.page });
    }
    if (gRes.afterSwitchToBramble.pickerOpen) {
      note("G", "Swatch picker stayed STUCK OPEN after switching starter!", gRes.afterSwitchToBramble.picker);
      await page.screenshot({ path: `${SHOTS}G-picker-stuck-after-starter-switch.png` });
    }

    // Now start a page turn on bramble, and mid-turn switch starter to lulu!
    page.evaluate(() => window.turn(1));
    await sleep(450);
    await page.select("#starter", "lulu");
    await sleep(2400);
    gRes.afterMidTurnSwitchToLulu = await inspectLayout(page);
    // Can we turn a page on lulu now?
    const luluPageBefore = await page.evaluate(() => window.bookState().page);
    await page.evaluate(() => window.turn(1));
    await sleep(1600);
    const luluPageAfter = await page.evaluate(() => window.bookState().page);
    gRes.luluTurnAfterMidTurnSwitch = { before: luluPageBefore, after: luluPageAfter };
    if (gRes.afterMidTurnSwitchToLulu.bookClasses.includes("folding") || gRes.afterMidTurnSwitchToLulu.bookClasses.includes("swapping") || gRes.afterMidTurnSwitchToLulu.leafActive.length) {
      note("G", "Mid-turn starter switch left .folding/.swapping/.leaf.go stuck!", gRes.afterMidTurnSwitchToLulu);
      await page.screenshot({ path: `${SHOTS}G-midturn-switch-glitch.png` });
    }

    // Dynamic window resize tests (including with picker open!)
    const resizeResults = [];
    // Open picker on lulu first
    const luluPart = await page.evaluate(() => {
      const g = [...document.querySelectorAll(".part")].find(x => x.closest(".slot:not(.flat)"));
      if (!g) return null;
      const r = g.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    });
    if (luluPart) { await page.mouse.click(...luluPart); await sleep(300); }
    for (const [rw, rh] of [[1280, 720], [1024, 768], [860, 620], [1440, 900]]) {
      await page.setViewport({ width: rw, height: rh });
      await sleep(300);
      const lay = await inspectLayout(page);
      resizeResults.push({ viewport: `${rw}x${rh}`, fit: lay.fit, barOverflow: lay.barOverflow, bar: lay.bar, pickerOpen: lay.pickerOpen, pickerOffscreen: lay.pickerOffscreen, picker: lay.picker });
      if (lay.barOverflow || lay.pickerOffscreen) {
        note("G", `Resize to ${rw}x${rh}: barOverflow=${lay.barOverflow}, pickerOffscreen=${lay.pickerOffscreen}`, { bar: lay.bar, picker: lay.picker });
        await page.screenshot({ path: `${SHOTS}G-resize-${rw}x${rh}.png` });
      }
    }
    gRes.resizeResults = resizeResults;
    gRes.logs = logs;
    report.suites.G = gRes;
    await page.close();
  }
  await saveReport();
  }

  // =========================================================================
  // SUITE H: Stage Demo Script Walk (PLAN.md §9) + Narration + Castsheet Check
  // =========================================================================
  if (runSuite("H")) {
  console.log("\n=== SUITE H: Stage Demo Script Walk (PLAN.md §9) ===");
  {
    const { page, logs, readyMs } = await openBook(browser, { starter: "pip", width: 1440, height: 900 });
    await sleep(1800);
    const hRes = { readyMs, steps: {} };

    // Step 2 (0:15): Open hero book, turn pages to bridge page (page 3, scared), check pose, tap tail
    await page.screenshot({ path: `${SHOTS}H-demo-step2-p1.png` });
    await page.evaluate(() => window.turn(1)); // p2
    await sleep(1600);
    await page.evaluate(() => window.turn(1)); // p3 (bridge, scared)
    await sleep(2200);
    await page.screenshot({ path: `${SHOTS}H-demo-step2-p3-scared.png` });

    const p3State = await page.evaluate(() => {
      const pip = window.bookState().cards.find(c => c.asset === "pip");
      const head = pip?.card.svg.querySelector('.part[data-part="head"]');
      const ear = pip?.card.svg.querySelector('.part[data-part^="ear"]');
      const tail = pip?.card.svg.querySelector('.part[data-part="tail"]');
      const tr = tail?.getBoundingClientRect();
      return {
        mood: pip?.card.svg.dataset.mood,
        headTf: head?.style.transform,
        earTf: ear?.style.transform,
        tailTf: tail?.style.transform,
        tailPt: tr ? [tr.x + tr.width / 2, tr.y + tr.height / 2] : null,
      };
    });
    hRes.steps.step2_bridge = p3State;
    // Tap tail -> swish (note: tapping tail also opens swatch picker! Check!)
    if (p3State.tailPt) {
      await page.mouse.click(...p3State.tailPt);
      await sleep(200);
      const tailAnims = await page.evaluate(() => {
        const tail = window.bookState().cards.find(c => c.asset === "pip")?.card.svg.querySelector('.part[data-part="tail"]');
        return { animCount: tail?.getAnimations().length || 0, pickerOpened: document.getElementById("picker").classList.contains("open") };
      });
      hRes.steps.step2_tailTap = tailAnims;
      await page.mouse.click(20, 20); // dismiss picker
      await sleep(200);
    }

    // Step 3 (0:50): Judge taps scarf and picks red, flips through pages, says "make it night"
    const scarfPt = await page.evaluate(() => {
      const g = [...document.querySelectorAll(".part")].find(x => x.dataset.part === "scarf");
      const r = g.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    });
    await page.mouse.click(...scarfPt);
    await sleep(300);
    await page.screenshot({ path: `${SHOTS}H-demo-step3-picker.png` });
    await page.click('.sw[data-c="#a3412c"]');
    await sleep(400);
    await page.evaluate(() => window.turn(1)); // p4 (brave)
    await sleep(2200);
    await page.screenshot({ path: `${SHOTS}H-demo-step3-p4-red-scarf.png` });

    // "Make it night" via voiceEdit
    const tNight = Date.now();
    const nightOps = await page.evaluate(() => window.voiceEdit("make it night"));
    const nightMs = Date.now() - tNight;
    await sleep(1600);
    await page.screenshot({ path: `${SHOTS}H-demo-step3-p4-night.png` });
    hRes.steps.step3_night = { nightMs, nightOps };

    // Step 4 (1:30): "give her a crown" via voiceEdit
    const tCrown = Date.now();
    const crownOps = await page.evaluate(() => window.voiceEdit("give her a crown"));
    const crownMs = Date.now() - tCrown;
    await sleep(1800);
    const p4CrownState = await page.evaluate(() => ({
      text: document.getElementById("text").textContent,
      origText: window.bookState().story.pages[window.bookState().page].text,
      hasCrownDom: !!window.bookState().cards.find(c => c.asset === "pip")?.card.svg.querySelector('g.accessory-pose[data-accessory="crown"]'),
    }));
    await page.screenshot({ path: `${SHOTS}H-demo-step4-p4-crown-night.png` });
    hRes.steps.step4_crown = { crownMs, crownOps, ...p4CrownState };

    // Flip to p5 to check crown + red scarf + night persist
    await page.evaluate(() => window.turn(1));
    await sleep(3000);
    await page.screenshot({ path: `${SHOTS}H-demo-step4-p5-night-crown.png` });

    // Check narration endpoint (#read)
    const tNar = Date.now();
    const narResp = await page.evaluate(async () => {
      const r = await fetch("/api/narrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: document.getElementById("text").textContent, mood: "sleepy" }),
      });
      return { status: r.status, type: r.headers.get("content-type"), cache: r.headers.get("x-cache"), size: (await r.arrayBuffer()).byteLength };
    });
    hRes.steps.narrationCheck = { ms: Date.now() - tNar, ...narResp };

    // Step 5 (2:00): Print / Cut-out cast sheet check
    const hasPrintButton = await page.evaluate(() => {
      return [...document.querySelectorAll("button, a")].some(el => /print|cut|cast|sheet|take/i.test(el.textContent));
    });
    hRes.steps.step5_hasPrintButtonInBook = hasPrintButton;
    if (!hasPrintButton) {
      note("H", "BLOCKER FOR DEMO §9 STEP 5: No Print / Cut-out Cast Sheet button exists in book/index.html!");
    }

    hRes.logs = logs;
    report.suites.H = hRes;
    await page.close();

    // Also check /castsheet/ standalone page to verify whether it loads cleanly
    const csPage = await browser.newPage();
    await csPage.setViewport({ width: 1440, height: 900 });
    const csLogs = attachListeners(csPage);
    await csPage.goto(`${BASE}/castsheet/`, { waitUntil: "networkidle2" });
    await sleep(1000);
    await csPage.screenshot({ path: `${SHOTS}H-castsheet-standalone.png` });
    report.suites.H.castsheetStandalone = { title: await csPage.title(), logs: csLogs };
    await csPage.close();
  }
  await saveReport();
  }

  await saveReport();
  console.log(`\nQA complete. Total anomalies noted: ${report.anomalies.length}. Saved qa/results.json`);
} finally {
  await browser.close();
}
