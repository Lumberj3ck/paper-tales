// Paper Tales pipeline server. node pipeline/server.mjs  (PORT env, default 5190)
//   GET  /api/library               rich storybook cards for the landing page & reader drawer
//   GET  /api/catalog               cached asset catalog with hash & cached boolean
//   GET  /api/starters              list of starter books
//   GET  /api/starters/:id          one starter story.json
//   POST /api/book                  {starter:"pip"} | {twist:"...", starter?, world?, palette?, fresh?} → {id, story, assets, pending, source}
//   GET  /api/book/:id/status       progress + real part lists of finished assets (alias: GET /api/job/:id)
//   GET  /api/asset/:hash           raw F13 svg (202 while drawing); ?clean=1 strips named scenery
//   GET  /*                         static files from popup-book/ (so the renderer is same-origin)
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { draw, adopt, failJob, hashPrompt, isCached, readCached, readMeta, jobStatus, queueStats, loadEnv } from "./f13.mjs";
import { plan, starters, assetsOf, loadCatalog, validateStory, STARTER_ORDER } from "./planner.mjs";
import { parts, stripScenery, summarize } from "./parts.mjs";
import { mentionAccessory } from "../night/mention.mjs";
import { handleVoice } from "../voice/routes.mjs";
import { handleEvents, recordEvent } from "../events/routes.mjs"; // ClickHouse (chDB) event log + /events/ query screen // /api/narrate, /api/voice-edit, /api/asr, /api/voices
import { handleSettings } from "./settings.mjs";

loadEnv();
const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT) || 5190;
const ROOT = fileURLToPath(new URL("../", import.meta.url)); // popup-book/
const STORY_CACHE_DIR = fileURLToPath(new URL("./cache/stories/", import.meta.url));
const books = new Map(); // id -> {id, story, source, assets: {assetId: hash}, created}
const MAX_BOOKS = 200;
const POSSESSIVE_PRONOUN = { he: "his", his: "his", him: "his", she: "her", her: "her", hers: "her", they: "their", their: "their", them: "their", it: "its", its: "its" };
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".md": "text/markdown; charset=utf-8",
  ".mp3": "audio/mpeg", ".wav": "audio/wav", ".pdf": "application/pdf", ".ico": "image/x-icon" };

const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#1d3557"/>
  <path d="M12 45V24c6-3 14-3 20 2 6-5 14-5 20-2v21c-6-3-14-3-20 2-6-5-14-5-20-2z" fill="#fbf3e2" stroke="#d9a441" stroke-width="2.2" stroke-linejoin="round"/>
  <path d="M32 26v21" stroke="#c89438" stroke-width="2" stroke-linecap="round"/>
  <path d="M32 8l2.6 6.4L41 17l-6.4 2.6L32 26l-2.6-6.4L23 17l6.4-2.6z" fill="#f6c95b"/>
</svg>`;

const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' ws: wss:; frame-ancestors 'self'",
};
const send = (res, code, body, type = "application/json; charset=utf-8", extra = {}) => {
  res.writeHead(code, { "Content-Type": type, ...SECURITY_HEADERS, ...extra });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};
async function readJson(req, limit = 16_384) {
  let data = "";
  for await (const chunk of req) { data += chunk; if (data.length > limit) throw Object.assign(new Error("body too large"), { status: 413 }); }
  try { return data ? JSON.parse(data) : {}; } catch { throw Object.assign(new Error("invalid JSON body"), { status: 400 }); }
}

const partsCache = new Map(); // hash -> summarize() result (svgs are immutable per hash)
async function assetInfo(id, hash, prompt) {
  const st = jobStatus(hash);
  const info = { id, url: `/api/asset/${hash}`, state: st.state === "unknown" ? "queued" : st.state };
  if (st.error) info.error = st.error;
  if (info.state === "done") {
    if (!partsCache.has(hash)) partsCache.set(hash, summarize(await readCached(hash), prompt));
    const s = partsCache.get(hash);
    Object.assign(info, { parts: s.parts, isScene: s.isScene, scenery: s.scenery });
  }
  return info;
}

// F13 sometimes answers "generation_failed" for a detailed prompt (seen: "a shy little baby penguin wearing a soft red
// scarf, side view"). A story must never lose its hero, so retry with simpler wordings that STILL preserve
// full-body framing (for cast) and isolated storybook vector style, filing under the original prompt's cache key.
const TRAILING_MODIFIER_RE = /\b(standing|sitting|perched|flying|gliding|smiling|glowing|wearing|holding|carrying|with|in|on|under|from|full|body|head|toe|view|isolated|object|storybook|style|flat|vector)\b/gi;
function shortSubjectOf(plain) {
  const cleaned = plain.replace(TRAILING_MODIFIER_RE, " ").replace(/\s+/g, " ").trim();
  const toks = cleaned.split(/\s+/).filter(Boolean);
  if (toks.length >= 2) return toks.slice(-2).join(" ");
  if (toks.length === 1) return toks[0];
  return plain.split(/\s+/).filter(Boolean).pop() || "character";
}
export function fallbackPrompts(prompt, isCast = false) {
  const trimmed = String(prompt || "").trim();
  const base = trimmed.split(",")[0].trim(); // drop the style tail
  const plain = base.replace(/\s+(wearing|with|holding|carrying|in|on|under)\s.*$/i, "").trim();
  const shortSubj = shortSubjectOf(plain);
  const candidates = isCast
    ? [
        `${base}, full body standing, storybook style, side view, isolated object`,
        `${plain}, full body standing, storybook style, side view, isolated object`,
        `a cute little ${shortSubj}, full body standing, storybook style, side view, isolated object`,
      ]
    : [
        `${base}, storybook style, flat vector, isolated object`,
        `${plain}, storybook style, flat vector, isolated object`,
        `a ${shortSubj}, storybook style, isolated object`,
      ];
  return [...new Set(candidates.map(p => p.replace(/\s+/g, " ").trim()))].filter(p => p && p !== trimmed);
}

const robustJobs = new Map(); // hash -> Promise (dedupes concurrent fallback chains)
function drawRobust(prompt, { isCast = false } = {}) {
  const trimmed = String(prompt || "").trim();
  const hash = hashPrompt(trimmed);
  if (robustJobs.has(hash)) return robustJobs.get(hash);
  const p = (async () => {
    const t0 = Date.now();
    try {
      return await draw(trimmed, { deferError: true });
    } catch (err) {
      const tried = [];
      for (const alt of fallbackPrompts(trimmed, isCast)) {
        try {
          const r = await draw(alt);
          await adopt(trimmed, r.svg, { fallbackFrom: alt, ms: Date.now() - t0 });
          partsCache.delete(hash);
          return { ...r, fallback: alt };
        } catch (altErr) {
          tried.push(`${alt.slice(0, 48)} -> ${altErr.message}`);
        }
      }
      const summary = tried.length
        ? `${err.message} (fallbacks failed: ${tried.join("; ").slice(0, 260)})`
        : err.message;
      failJob(trimmed, summary);
      throw new Error(summary);
    } finally {
      robustJobs.delete(hash);
    }
  })();
  robustJobs.set(hash, p);
  return p;
}

// ---------- persistent story cache (pipeline/cache/stories/) ----------
function storyCacheKey(starter, twist, world) {
  const payload = JSON.stringify({
    starter: String(starter || "").trim().toLowerCase(),
    twist: String(twist || "").trim().toLowerCase().replace(/\s+/g, " "),
    world: String(world || "").trim().toLowerCase(),
  });
  return createHash("sha256").update(payload).digest("hex");
}
async function atomicJsonWrite(path, obj) {
  await mkdir(STORY_CACHE_DIR, { recursive: true });
  const tmp = `${path}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  await writeFile(tmp, JSON.stringify(obj, null, 2));
  await rename(tmp, path);
}
async function readCachedStory({ starter, twist, world }) {
  const normTwist = String(twist || "").trim();
  if (!normTwist) return null;
  const primaryPath = join(STORY_CACHE_DIR, `${storyCacheKey(starter, normTwist, world)}.json`);
  const candidates = [primaryPath];
  if (!world) {
    // Allow twist-only open (e.g. /book/?twist=...) to hit a story previously generated with a palette hint
    candidates.push(join(STORY_CACHE_DIR, `alias-${storyCacheKey(starter, normTwist, "")}.json`));
  }
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    try {
      const parsed = JSON.parse(await readFile(file, "utf8"));
      const targetRef = parsed?.targetHash || parsed?.targetKey;
      const target = targetRef ? JSON.parse(await readFile(join(STORY_CACHE_DIR, `${targetRef}.json`), "utf8")) : parsed;
      if (target?.story) {
        return { story: validateStory(target.story, { normalize: false }), source: target.source || "gemini", cachedStory: true };
      }
    } catch { /* ignore corrupt cache file */ }
  }
  return null;
}
async function writeCachedStory({ starter, twist, world }, story, source) {
  const normTwist = String(twist || "").trim();
  if (!normTwist || source !== "gemini") return;
  try {
    const key = storyCacheKey(starter, normTwist, world);
    await atomicJsonWrite(join(STORY_CACHE_DIR, `${key}.json`), {
      starter: starter || "",
      twist: normTwist,
      world: world || "",
      source,
      savedAt: new Date().toISOString(),
      story,
    });
    // Also point the twist-only alias at this story so /book/?twist=... without world param hits it cleanly
    const aliasPath = join(STORY_CACHE_DIR, `alias-${storyCacheKey(starter, normTwist, "")}.json`);
    await atomicJsonWrite(aliasPath, { targetHash: key, palette: story.palette, savedAt: new Date().toISOString() });
  } catch (e) {
    console.error("story cache write failed:", e.message);
  }
}

function startBook(story, source, note, extra = {}) {
  const id = randomUUID().slice(0, 8), assets = {}, pending = [];
  const castIds = new Set((story.cast || []).map(c => c.id));
  for (const a of assetsOf(story)) {
    const hash = hashPrompt(a.prompt);
    assets[a.id] = hash;
    if (isCached(hash)) { recordEvent({ book: story.title, kind: "f13_draw", asset: a.id, part: "cached", value: a.prompt.slice(0, 120), ms: 0 }); continue; }
    pending.push(a.id);
    const t0 = Date.now();
    drawRobust(a.prompt, { isCast: castIds.has(a.id) })
      .then(r => recordEvent({ book: story.title, kind: "f13_draw", asset: a.id, part: r.fallback ? "fallback" : "fresh", value: (r.fallback || a.prompt).slice(0, 120), ms: Date.now() - t0 }))
      .catch(err => recordEvent({ book: story.title, kind: "f13_draw", asset: a.id, part: "error", value: String(err?.message || "failed").slice(0, 120), ms: Date.now() - t0 }));
  }
  if (books.size >= MAX_BOOKS) {
    const oldest = books.keys().next().value;
    if (oldest) books.delete(oldest);
  }
  books.set(id, { id, story, source, assets, created: Date.now() });
  const urls = Object.fromEntries(Object.entries(assets).map(([k, h]) => [k, `/api/asset/${h}`]));
  return { id, source, ...(note && { note }), ...extra, story, assets: urls, pending, status: `/api/book/${id}/status` };
}

async function bookStatus(book) {
  const prompts = Object.fromEntries(assetsOf(book.story).map(a => [a.id, a.prompt]));
  const list = await Promise.all(Object.entries(book.assets).map(([id, h]) => assetInfo(id, h, prompts[id])));
  const by = s => list.filter(a => a.state === s).map(a => a.id);
  const ready = by("done");
  const pending = list.filter(a => a.state === "queued" || a.state === "drawing").map(a => a.id);
  const failed = by("error");
  const done = list.every(a => a.state === "done");
  const status = done ? "done" : (failed.length && !pending.length ? "error" : "drawing");
  return { id: book.id, status, title: book.story.title, total: list.length, ready, pending,
    failed, done, queue: queueStats(), assets: Object.fromEntries(list.map(a => [a.id, a])) };
}

const ROOT_NO_SLASH = ROOT.endsWith(sep) ? ROOT.slice(0, -1) : ROOT;
const BLOCKED_STATIC_PREFIXES = ["/pipeline/cache/", "/voice/cache/", "/events/data/", "/events/.venv/", "/node_modules/"];
async function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname || "/"); } catch { return send(res, 400, { error: "bad path" }); }
  if (rel.includes("\\") || rel.includes("\0")) return send(res, 403, { error: "forbidden" });
  const parts = rel.split("/");
  if (parts.some(p => p.startsWith("."))) return send(res, 403, { error: "forbidden" });
  const normUrl = "/" + parts.filter(Boolean).join("/") + (rel.endsWith("/") ? "/" : "");
  if (BLOCKED_STATIC_PREFIXES.some(pref => normUrl === pref.slice(0, -1) || normUrl.startsWith(pref))) {
    return send(res, 403, { error: "forbidden" });
  }
  const file = normalize(join(ROOT, rel));
  if (file !== ROOT_NO_SLASH && !file.startsWith(ROOT_NO_SLASH + sep)) return send(res, 403, { error: "forbidden" });
  let path = file;
  try { if ((await stat(path)).isDirectory()) path = join(path, "index.html"); const body = await readFile(path);
    return send(res, 200, body, MIME[extname(path).toLowerCase()] || "application/octet-stream", { "Cache-Control": "no-cache" });
  } catch {
    if (rel.endsWith("/") || rel === "") { // tiny directory index for convenience
      try { const items = (await readdir(file, { withFileTypes: true })).filter(d => !d.name.startsWith("."));
        return send(res, 200, `<pre>${items.map(d => `<a href="${encodeURIComponent(d.name)}${d.isDirectory() ? "/" : ""}">${escapeHtml(d.name)}${d.isDirectory() ? "/" : ""}</a>`).join("\n")}</pre>`, MIME[".html"]);
      } catch { /* fall through */ }
    }
    return send(res, 404, { error: "not found" });
  }
}

function isLocalOrigin(origin) {
  if (!origin) return true;
  try {
    const u = new URL(origin);
    return u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
  } catch { return false; }
}

async function route(req, res) {
  const url = new URL(req.url, "http://x"), p = url.pathname;
  if (req.method === "POST" && !isLocalOrigin(req.headers.origin)) {
    return send(res, 403, { error: "cross-origin POST blocked" });
  }
  if (await handleSettings(req, res, url, send, readJson)) return;
  if (await handleVoice(req, res, url)) return;
  if (await handleEvents(req, res, url)) return;
  if (req.method === "OPTIONS") return send(res, 204, "", "text/plain", { "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type" });
  let m;
  if ((req.method === "GET" || req.method === "HEAD") && p === "/favicon.ico") {
    return send(res, 200, req.method === "HEAD" ? "" : FAVICON_SVG, "image/svg+xml", { "Cache-Control": "public, max-age=86400" });
  }
  if (req.method === "GET" && p === "/api/library") {
    const entries = Object.entries(starters()).sort(([idA, sA], [idB, sB]) => {
      const idxA = STARTER_ORDER.indexOf(idA), idxB = STARTER_ORDER.indexOf(idB);
      if (idxA !== -1 || idxB !== -1) return (idxA === -1 ? 999 : idxA) - (idxB === -1 ? 999 : idxB);
      const catA = sA.category === "classic" ? 0 : 1, catB = sB.category === "classic" ? 0 : 1;
      if (catA !== catB) return catA - catB;
      return idA.localeCompare(idB);
    });
    return send(res, 200, entries.map(([id, s]) => {
      const as = assetsOf(s);
      const hero = s.cast[0];
      return {
        id,
        title: s.title,
        category: s.category || "original",
        tagline: s.tagline || "",
        palette: s.palette,
        coverColor: s.coverColor || "#3d4f3d",
        pages: s.pages.length,
        heroId: hero?.id || "",
        heroUrl: hero ? `/api/asset/${hashPrompt(hero.prompt)}?clean=1` : null,
        assetCount: as.length,
        cachedCount: as.filter(a => isCached(hashPrompt(a.prompt))).length,
      };
    }));
  }
  if (req.method === "GET" && p === "/api/catalog") {
    return send(res, 200, loadCatalog());
  }
  if (req.method === "GET" && p === "/api/starters") {
    return send(res, 200, Object.entries(starters()).map(([id, s]) => {
      const as = assetsOf(s);
      return { id, title: s.title, pages: s.pages.length, assets: as.map(a => a.id), cached: as.filter(a => isCached(hashPrompt(a.prompt))).length };
    }));
  }
  if (req.method === "GET" && (m = p.match(/^\/api\/starters\/([\w-]+)$/))) {
    const s = starters()[m[1]]; return s ? send(res, 200, s) : send(res, 404, { error: "unknown starter" });
  }
  if (req.method === "POST" && p === "/api/mention") { // "give her a crown" → the page text mentions it
    const { text, character, accessory, pronoun } = await readJson(req);
    if (!text || !accessory) return send(res, 400, { error: "send {text, accessory}" });
    const possPronoun = POSSESSIVE_PRONOUN[String(pronoun || "").trim().toLowerCase()] || pronoun;
    return send(res, 200, { text: await mentionAccessory(String(text).slice(0, 1200), { character, accessory, pronoun: possPronoun }) });
  }
  if ((req.method === "POST" || req.method === "GET") && p === "/api/book") {
    const body = req.method === "POST"
      ? await readJson(req)
      : {
          starter: url.searchParams.get("starter") || undefined,
          twist: url.searchParams.get("twist") || undefined,
          world: url.searchParams.get("world") || undefined,
          palette: url.searchParams.get("palette") || undefined,
          fresh: url.searchParams.get("fresh") === "1" || url.searchParams.get("fresh") === "true",
        };
    const world = (typeof body.world === "string" && body.world.trim())
      || (typeof body.palette === "string" && body.palette.trim())
      || "";
    if (!body.starter && !body.twist && !world) return send(res, 400, { error: 'send {starter:"pip"} or {twist:"..."}' });
    const tPlan = Date.now();
    let planned = null;
    if (body.twist && !body.fresh) {
      planned = await readCachedStory({ starter: body.starter, twist: body.twist, world });
    }
    if (!planned) {
      planned = await plan({ starter: body.starter, twist: body.twist, world });
      if (body.twist && planned.source === "gemini") {
        await writeCachedStory({ starter: body.starter, twist: body.twist, world }, planned.story, planned.source);
      }
    }
    const { story, source, note, cachedStory = false } = planned;
    if (body.twist) {
      recordEvent({ book: story.title, kind: "gemini_plan", part: cachedStory ? "cached" : source, value: String(body.twist).slice(0, 200), ms: Date.now() - tPlan });
    }
    return send(res, 200, startBook(story, source, note, { cachedStory }));
  }
  if (req.method === "GET" && (m = p.match(/^\/api\/(?:book\/([\w-]+)\/status|job\/([\w-]+))$/))) {
    const book = books.get(m[1] || m[2]); return book ? send(res, 200, await bookStatus(book)) : send(res, 404, { error: "unknown book" });
  }
  if (req.method === "GET" && (m = p.match(/^\/api\/asset\/([0-9a-f]{64})$/))) {
    const hash = m[1];
    if (!isCached(hash)) { const st = jobStatus(hash); return send(res, st.state === "unknown" ? 404 : st.state === "error" ? 502 : 202, st); }
    let svg = await readCached(hash);
    const cleaned = url.searchParams.has("clean");
    if (cleaned) svg = stripScenery(svg, { prompt: (await readMeta(hash))?.prompt || "" }).svg;
    return send(res, 200, svg, "image/svg+xml", { "Cache-Control": cleaned ? "public, max-age=300" : "public, max-age=31536000, immutable" });
  }
  if (req.method === "GET" && (m = p.match(/^\/api\/asset\/([0-9a-f]{64})\/parts$/))) {
    if (!isCached(m[1])) return send(res, 404, jobStatus(m[1]));
    return send(res, 200, parts(await readCached(m[1])));
  }
  if (p.startsWith("/api/")) return send(res, 404, { error: "no such endpoint" });
  if (req.method === "GET" || req.method === "HEAD") return serveStatic(req, res, p);
  return send(res, 405, { error: "method not allowed" });
}

createServer((req, res) => route(req, res).catch(e => {
  console.error(`${req.method} ${req.url}: ${e.message}`);
  if (!res.headersSent) send(res, e.status || 500, { error: e.message });
})).listen(PORT, HOST, () => console.log(`Paper Tales pipeline on http://${HOST === "127.0.0.1" ? "localhost" : HOST}:${PORT}  (static root ${ROOT})`));
