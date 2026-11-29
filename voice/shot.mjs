// End-to-end verification + screenshots for voice/ demo on port 5182.
// Spawns voice/dev-server.mjs, tests all HTTP routes + browser UI via puppeteer-core, then shuts down cleanly.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(new URL("../../app/package.json", import.meta.url));
const puppeteer = require("puppeteer-core");

const PORT = 5182;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = fileURLToPath(new URL("./out/", import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));

const srv = spawn(process.execPath, [fileURLToPath(new URL("./dev-server.mjs", import.meta.url))], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});

try {
  // Wait for server to listen
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(`${BASE}/api/voices`); if (r.ok) break; } catch {}
    await sleep(150);
  }

  // 1. Direct HTTP route checks
  const voices = await (await fetch(`${BASE}/api/voices`)).json();
  console.log("GET /api/voices:", voices.default, "asr=" + voices.asr);

  const narr = await fetch(`${BASE}/api/narrate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "But the only way across was the wobbly bridge. It creaked and it swayed, and Pip's little paws froze.", mood: "scared" }),
  });
  const narrBuf = Buffer.from(await narr.arrayBuffer());
  console.log("POST /api/narrate:", narr.status, narr.headers.get("content-type"), narrBuf.length + "B", "cache=" + narr.headers.get("x-cache"));

  const wav = readFileSync(fileURLToPath(new URL("./out/test.wav", import.meta.url)));
  const asrRes = await fetch(`${BASE}/api/asr`, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: wav });
  const asrJson = await asrRes.json();
  console.log("POST /api/asr:", asrRes.status, JSON.stringify(asrJson));

  // 2. Browser verification + screenshots
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
    defaultViewport: { width: 1280, height: 820 },
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("console", m => m.type() === "error" && errors.push(m.text()));
  page.on("response", r => r.status() >= 400 && errors.push(`HTTP ${r.status()} ${r.url()}`));

  await page.goto(`${BASE}/voice/`, { waitUntil: "networkidle0" });
  await page.waitForFunction("window.__ready", { timeout: 15000 });

  // Trigger narration button (fetch + audio play)
  await page.click("#playBtn");
  await sleep(700);
  const ttsState = await page.$eval("#ttsStatus", el => el.textContent);
  console.log("UI ttsStatus:", ttsState);
  await page.click("#stopBtn");

  // Run default edit: "make her scarf red and give her a crown"
  await page.click("#editBtn");
  await page.waitForFunction(() => !document.getElementById("editBtn").disabled, { timeout: 20000 });
  await sleep(450);
  const ops1 = await page.$eval("#opsOut", el => el.textContent);
  console.log("UI edit #1:", ops1.replace(/\s+/g, " "));
  await page.screenshot({ path: `${OUT}demo-edit.png` });

  // Click "make it night" chip
  await page.click('.chip[data-u="make it night"]');
  await page.waitForFunction(() => !document.getElementById("editBtn").disabled, { timeout: 20000 });
  await sleep(700);
  const ops2 = await page.$eval("#opsOut", el => el.textContent);
  console.log("UI edit #2:", ops2.replace(/\s+/g, " "));
  await page.screenshot({ path: `${OUT}demo-night.png` });

  await browser.close();
  console.log("Browser errors:", errors.length ? errors : "none");
  if (errors.length) process.exitCode = 1;
} finally {
  srv.kill("SIGTERM");
}
