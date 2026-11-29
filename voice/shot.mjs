// End-to-end verification + screenshots against our own copy of pipeline/server.mjs on PORT=5196.
// Spawns `PORT=5196 node pipeline/server.mjs` from popup-book/, verifies all HTTP/SSE streaming routes
// plus headless Chromium on both /voice/ and /book/?starter=pip, then shuts down cleanly.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(new URL("../../app/package.json", import.meta.url));
const puppeteer = require("puppeteer-core");

const PORT = 5196;
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = fileURLToPath(new URL("../", import.meta.url)); // popup-book/
const OUT = fileURLToPath(new URL("./out/", import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));

const srv = spawn(process.execPath, ["pipeline/server.mjs"], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
srv.stderr.on("data", d => process.stderr.write(`[server:${PORT}] ${d}`));

try {
  // Wait for server to listen
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(`${BASE}/api/voices`); if (r.ok) break; } catch {}
    await sleep(150);
  }

  // 1. Direct HTTP & Streaming route checks
  const voices = await (await fetch(`${BASE}/api/voices`)).json();
  console.log("GET /api/voices:", { default: voices.default, tts: voices.tts, asr: voices.asr, endpoints: voices.endpoints });
  // Give lazy WS warmup a brief moment
  await sleep(1200);

  // 1a. POST /api/narrate/stream (uncached realtime)
  const sampleText = "Pip stepped lightly onto the creaking wooden planks and smiled.";
  const tS0 = performance.now();
  const s1 = await fetch(`${BASE}/api/narrate/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: sampleText, mood: "brave", force: true }),
  });
  const s1Reader = s1.body.getReader();
  let s1FirstMs = null, s1Bytes = 0, s1Chunks = 0;
  while (true) {
    const { value, done } = await s1Reader.read();
    if (done) break;
    if (s1FirstMs === null) s1FirstMs = Math.round(performance.now() - tS0);
    s1Bytes += value.byteLength;
    s1Chunks++;
  }
  const s1TotalMs = Math.round(performance.now() - tS0);
  console.log("POST /api/narrate/stream (MISS/realtime):", s1.status, s1.headers.get("content-type"),
    `transport=${s1.headers.get("x-transport")}`, `cache=${s1.headers.get("x-cache")}`,
    `sr=${s1.headers.get("x-sample-rate")}`, `firstChunk=${s1FirstMs}ms`, `total=${s1TotalMs}ms`, `chunks=${s1Chunks}`, `bytes=${s1Bytes}`);
  if (s1.status !== 200 || s1Bytes < 16000) throw new Error("POST /api/narrate/stream uncached failed");

  // 1b. POST /api/narrate/stream (cached HIT right after streaming)
  await sleep(80);
  const tS2 = performance.now();
  const s2 = await fetch(`${BASE}/api/narrate/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: sampleText, mood: "brave" }),
  });
  const s2Buf = Buffer.from(await s2.arrayBuffer());
  console.log("POST /api/narrate/stream (HIT/cache):", s2.status,
    `transport=${s2.headers.get("x-transport")}`, `cache=${s2.headers.get("x-cache")}`,
    `total=${Math.round(performance.now() - tS2)}ms`, `bytes=${s2Buf.length}`);
  if (s2.headers.get("x-cache") !== "HIT") throw new Error("expected cache HIT on second stream");

  // 1c. GET /api/narrate/stream?format=wav
  const sWav = await fetch(`${BASE}/api/narrate/stream?text=${encodeURIComponent(sampleText)}&mood=brave&format=wav`);
  const sWavBuf = Buffer.from(await sWav.arrayBuffer());
  console.log("GET /api/narrate/stream?format=wav:", sWav.status, sWav.headers.get("content-type"),
    `riff=${sWavBuf.toString("ascii", 0, 4)}`, `bytes=${sWavBuf.length}`);
  if (sWavBuf.toString("ascii", 0, 4) !== "RIFF") throw new Error("streaming WAV missing RIFF header");

  // 1d. Backwards-compatible POST /api/narrate
  const narr = await fetch(`${BASE}/api/narrate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "But the only way across was the wobbly bridge. It creaked and it swayed, and Pip's little paws froze.", mood: "scared" }),
  });
  const narrBuf = Buffer.from(await narr.arrayBuffer());
  console.log("POST /api/narrate:", narr.status, narr.headers.get("content-type"), narrBuf.length + "B",
    `cache=${narr.headers.get("x-cache")}`, `transport=${narr.headers.get("x-transport")}`);

  // 1e. Realtime ASR SSE + chunk + end test
  const cmdWav = readFileSync(`${OUT}command-scarf.wav`);
  const cmdPcm = cmdWav.subarray(44);
  const tAsr0 = performance.now();
  const sseRes = await fetch(`${BASE}/api/asr/stream?language=en&sampleRate=24000&delay=8&keywords=Pip,scarf,crown`);
  const sseReader = sseRes.body.getReader();
  const dec = new TextDecoder();
  let sseBuf = "", sessionId = null, ssePartials = [], sseFinal = null;
  let resolveReady, resolveFinal;
  const readyP = new Promise(r => { resolveReady = r; });
  const finalP = new Promise(r => { resolveFinal = r; });

  (async () => {
    while (true) {
      const { value, done } = await sseReader.read();
      if (done) break;
      sseBuf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = sseBuf.indexOf("\n\n")) !== -1) {
        const block = sseBuf.slice(0, idx);
        sseBuf = sseBuf.slice(idx + 2);
        let ev = "message", data = "";
        for (const line of block.split("\n")) {
          if (line.startsWith("event:")) ev = line.slice(6).trim();
          else if (line.startsWith("data:")) data += line.slice(5).trim();
        }
        if (!data) continue;
        const parsed = JSON.parse(data);
        if (ev === "ready") { sessionId = parsed.sessionId; resolveReady(parsed); }
        else if (ev === "partial") ssePartials.push(parsed.text);
        else if (ev === "final") { sseFinal = parsed; resolveFinal(parsed); }
      }
    }
  })();

  await readyP;
  for (let off = 0; off < cmdPcm.length; off += 7680) {
    const r = await fetch(`${BASE}/api/asr/stream/${sessionId}/chunk`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: cmdPcm.subarray(off, Math.min(cmdPcm.length, off + 7680)),
    });
    if (r.status !== 204) throw new Error(`chunk HTTP ${r.status}`);
    await sleep(60);
  }
  await fetch(`${BASE}/api/asr/stream/${sessionId}/end`, { method: "POST" });
  await finalP;
  console.log("GET /api/asr/stream SSE:", {
    totalMs: Math.round(performance.now() - tAsr0),
    partials: ssePartials.length,
    final: sseFinal?.text,
  });
  if (!sseFinal?.text?.toLowerCase().includes("scarf")) throw new Error("SSE realtime ASR failed");

  // 1f. Backwards-compatible POST /api/asr
  const asrRes = await fetch(`${BASE}/api/asr`, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: cmdWav });
  const asrJson = await asrRes.json();
  console.log("POST /api/asr:", asrRes.status, JSON.stringify(asrJson));

  // 2. Headless Chromium verification + screenshots against :5196
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
    defaultViewport: { width: 1280, height: 840 },
  });

  // 2a. /voice/ demo page
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(`[voice] ${e}`));
  page.on("console", m => m.type() === "error" && errors.push(`[voice] ${m.text()}`));
  page.on("response", r => r.status() >= 400 && errors.push(`[voice] HTTP ${r.status()} ${r.url()}`));

  await page.goto(`${BASE}/voice/`, { waitUntil: "networkidle0" });
  await page.waitForFunction("window.__ready", { timeout: 15000 });

  // Test streaming narration button
  await page.click("#playBtn");
  await sleep(600);
  const ttsState = await page.$eval("#ttsStatus", el => el.textContent);
  console.log("UI /voice/ ttsStatus:", ttsState);
  await page.click("#stopBtn");

  // Test live streaming ASR ("Stream Sample") → partial transcripts → Gemini edit → red scarf + crown!
  await page.click("#simMicBtn");
  await page.waitForFunction(() => document.getElementById("liveTag").textContent === "final", { timeout: 25000 });
  await page.waitForFunction(() => !document.getElementById("editBtn").disabled, { timeout: 20000 });
  await sleep(500);
  const liveText = await page.$eval("#liveText", el => el.textContent);
  const ops1 = await page.$eval("#opsOut", el => el.textContent);
  console.log("UI /voice/ realtime ASR liveText:", liveText);
  console.log("UI /voice/ edit #1:", ops1.replace(/\s+/g, " "));
  await page.screenshot({ path: `${OUT}demo-edit.png` });

  // Test night mode chip
  await page.click('.chip[data-u="make it night"]');
  await page.waitForFunction(() => !document.getElementById("editBtn").disabled, { timeout: 20000 });
  await sleep(650);
  await page.screenshot({ path: `${OUT}demo-night.png` });

  // 2b. Verify real /book/?starter=pip integration on :5196
  const bookPage = await browser.newPage();
  bookPage.on("pageerror", e => errors.push(`[book] ${e}`));
  bookPage.on("console", m => m.type() === "error" && !m.text().includes("404") && errors.push(`[book] ${m.text()}`));
  bookPage.on("response", r => r.status() >= 400 && !r.url().endsWith("/favicon.ico") && errors.push(`[book] HTTP ${r.status()} ${r.url()}`));

  await bookPage.goto(`${BASE}/book/?starter=pip`, { waitUntil: "networkidle0" });
  await bookPage.waitForFunction("window.__ready", { timeout: 15000 });
  await sleep(800);

  // Trigger Read Aloud (#read) — exercises /api/narrate/stream via book.js!
  await bookPage.click("#read");
  await sleep(800);
  const readOn = await bookPage.$eval("#read", el => el.classList.contains("on"));
  await bookPage.click("#read"); // stop narration
  const bookOps = await bookPage.evaluate(() => window.voiceEdit("make her scarf red and give her a crown"));
  await sleep(800);
  console.log("UI /book/ readOn=" + readOn, "voiceEdit ops:", JSON.stringify(bookOps));
  await bookPage.screenshot({ path: `${OUT}book-realtime-verify.png` });

  await browser.close();
  console.log("Browser errors:", errors.length ? errors : "none");
  if (errors.length) process.exitCode = 1;
} finally {
  srv.kill("SIGTERM");
}
