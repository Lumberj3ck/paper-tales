// F13 Espresso client: one shared high-throughput queue (up to 12 in flight), retries on 429/5xx,
// and a disk cache keyed by sha256(prompt) in ./cache/<hash>.svg. The API key is never printed or logged.
import { createHash } from "node:crypto";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { readFile, writeFile, rename } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export const CACHE_DIR = fileURLToPath(new URL("./cache/", import.meta.url));
const ENV_FILES = ["../../.env", "../.env"].map(p => fileURLToPath(new URL(p, import.meta.url))); // f13-vector-game/.env (F13), popup-book/.env (Google)
const MAX_IN_FLIGHT = 12, GAP_MS = 80, TIMEOUT_MS = 300_000, MAX_ATTEMPTS = 6;

// ---------- env: ../.env merged into process.env (never overrides, never logged) ----------
let envLoaded = false;
export function loadEnv() {
  if (envLoaded) return process.env;
  envLoaded = true;
  for (const file of ENV_FILES) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
    }
  }
  process.env.GEMINI_API_KEY ??= process.env.GOOGLE_AI_STUDIO; // the team's AI Studio key name
  return process.env;
}

// ---------- cache ----------
export const hashPrompt = prompt => createHash("sha256").update(prompt.trim()).digest("hex");
export const cachePath = hash => `${CACHE_DIR}${hash}.svg`;
export const isCached = hash => /^[0-9a-f]{64}$/.test(hash) && existsSync(cachePath(hash));
export async function readCached(hash) { return isCached(hash) ? readFile(cachePath(hash), "utf8") : null; }
export async function readMeta(hash) { try { return JSON.parse(await readFile(`${CACHE_DIR}${hash}.json`, "utf8")); } catch { return null; } }
async function atomicWrite(path, data) {
  const tmp = `${path}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  await writeFile(tmp, data);
  await rename(tmp, path);
}
export async function writeCache(prompt, svg, meta = {}) {
  mkdirSync(CACHE_DIR, { recursive: true });
  const hash = hashPrompt(prompt);
  await atomicWrite(cachePath(hash), svg);
  await atomicWrite(`${CACHE_DIR}${hash}.json`, JSON.stringify({ prompt: prompt.trim(), date: new Date().toISOString(), ...meta }, null, 1));
  return hash;
}

// ---------- queue: a slot = permission to start one HTTP request ----------
const waiters = [];
let active = 0, lastStart = 0, pauseUntil = 0, timer = null;
const acquire = () => new Promise(resolve => { waiters.push(resolve); pump(); });
const release = () => { active--; pump(); };
function pump() {
  if (timer) return;
  while (waiters.length && active < MAX_IN_FLIGHT) {
    const wait = Math.max(lastStart + GAP_MS, pauseUntil) - Date.now();
    if (wait > 0) { timer = setTimeout(() => { timer = null; pump(); }, wait); return; }
    active++; lastStart = Date.now(); waiters.shift()();
  }
}
export const queueStats = () => ({ inFlight: active, waiting: waiters.length });

const sleep = ms => new Promise(r => setTimeout(r, ms));
function retryAfterMs(res) {
  const h = res?.headers?.get("retry-after");
  if (!h) return null;
  const s = Number(h);
  return Number.isFinite(s) ? s * 1000 : Math.max(0, Date.parse(h) - Date.now()) || null;
}
const HAS_SHAPES_RE = /<(?:path|rect|circle|ellipse|polygon|polyline)\b/i;
function sanitizeSvg(svg) {
  return String(svg || "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\b(?:xlink:)?href\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, "");
}
const extractSvg = text => {
  const svg = text?.match(/<svg[\s\S]*<\/svg>/i)?.[0] ?? null;
  if (!svg || !HAS_SHAPES_RE.test(svg)) return null;
  return sanitizeSvg(svg);
};

function validateEspressoBase(rawBase) {
  const u = new URL(String(rawBase || "").trim());
  const allowCustom = process.env.ESPRESSO_ALLOW_CUSTOM_BASE === "1";
  const trustedHost =
    u.hostname === "f13.app" || u.hostname.endsWith(".f13.app") ||
    u.hostname === "f13.ai" || u.hostname.endsWith(".f13.ai") ||
    u.hostname.endsWith(".a.run.app");
  if (u.protocol !== "https:" || (!trustedHost && !allowCustom)) {
    throw new Error(`Untrusted ESPRESSO_BASE_URL host: ${u.hostname}`);
  }
  return u.href.replace(/\/+$/, "");
}

// ---------- jobs: one per prompt hash, deduped ----------
const jobs = new Map(); // hash -> {prompt, state: queued|drawing|done|error, attempts, error, ms, promise}
export function jobStatus(hash) {
  const j = jobs.get(hash);
  if (j) return { state: j.state, attempts: j.attempts, error: j.error, ms: j.ms };
  return { state: isCached(hash) ? "done" : "unknown" };
}

async function request(job) {
  const { ESPRESSO_API_KEY: key, ESPRESSO_BASE_URL: rawBase } = loadEnv();
  if (!key || !rawBase) throw new Error("ESPRESSO_API_KEY / ESPRESSO_BASE_URL missing (expected in popup-book/../.env)");
  const base = validateEspressoBase(rawBase);
  for (job.attempts = 1; ; job.attempts++) {
    await acquire();
    job.state = "drawing";
    const t0 = Date.now();
    let res = null, body = null, err = null;
    try {
      res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: "espresso", messages: [{ role: "user", content: job.prompt }] }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      body = await res.text();
    } catch (e) { err = e.name === "TimeoutError" ? "timeout after 300 s" : `network: ${e.message}`; }
    finally { release(); }

    if (res?.ok) {
      let svg = null;
      try { svg = extractSvg(JSON.parse(body)?.choices?.[0]?.message?.content); } catch { /* bad json */ }
      if (svg) return { svg, ms: Date.now() - t0 };
      err = "response had no valid <svg>";
    }
    const status = res?.status ?? 0;
    const retryable = !res || status === 408 || status === 429 || status >= 500 || err === "response had no valid <svg>";
    const msg = err || `HTTP ${status}: ${String(body).slice(0, 160).replace(/\s+/g, " ")}`;
    if (!retryable || job.attempts >= MAX_ATTEMPTS) throw new Error(msg);
    const delay = retryAfterMs(res) ?? Math.min(60_000, 3000 * 2 ** (job.attempts - 1)) + Math.random() * 1000;
    if (status === 429) pauseUntil = Math.max(pauseUntil, Date.now() + delay); // back off the whole queue
    job.state = "queued";
    job.error = `${msg} (retry ${job.attempts}/${MAX_ATTEMPTS - 1} in ${(delay / 1000).toFixed(1)} s)`;
    await sleep(delay);
  }
}

/** Store a drawing made from a simpler fallback prompt under the ORIGINAL prompt's cache key, and mark its job done. */
export async function adopt(prompt, svg, meta = {}) {
  await writeCache(prompt, svg, meta);
  const j = jobs.get(hashPrompt(prompt.trim()));
  if (j) Object.assign(j, { state: "done", error: null, ...(typeof meta.ms === "number" ? { ms: meta.ms } : {}) });
}

/** Mark a deferred job as permanently failed after all fallback prompts have been exhausted. */
export function failJob(prompt, error) {
  const hash = hashPrompt(prompt.trim());
  const msg = error instanceof Error ? error.message : String(error || "generation failed");
  const j = jobs.get(hash);
  if (j) Object.assign(j, { state: "error", error: msg });
  else jobs.set(hash, { prompt: prompt.trim(), state: "error", attempts: 1, error: msg, ms: null });
}

/** Draw a prompt (or return it from cache). Resolves to {hash, svg, cached, ms}. Concurrent calls share one job. */
export function draw(prompt, { force = false, deferError = false } = {}) {
  prompt = prompt.trim();
  const hash = hashPrompt(prompt);
  const existing = jobs.get(hash);
  if (existing?.promise && existing.state !== "error" && !force) return existing.promise;
  if (!force && isCached(hash)) return readCached(hash).then(svg => ({ hash, svg, cached: true, ms: 0 }));
  const job = { prompt, state: "queued", attempts: 0, error: null, ms: null };
  jobs.set(hash, job);
  job.promise = request(job).then(
    async ({ svg, ms }) => { await writeCache(prompt, svg, { ms }); Object.assign(job, { state: "done", error: null, ms }); return { hash, svg, cached: false, ms }; },
    e => {
      if (deferError) {
        // Keep job in drawing state while caller attempts fallback prompts so polling clients don't abort with 502
        Object.assign(job, { state: "drawing", error: null, promise: null });
      } else {
        Object.assign(job, { state: "error", error: e.message });
      }
      throw e;
    });
  return job.promise;
}
