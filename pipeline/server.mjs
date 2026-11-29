// Paper Tales pipeline server. node pipeline/server.mjs  (PORT env, default 5190)
//   GET  /api/library               rich storybook cards for the landing page & reader drawer
//   GET  /api/catalog               cached asset catalog with hash & cached boolean
//   GET  /api/starters              list of starter books
//   GET  /api/starters/:id          one starter story.json
//   POST /api/book                  {starter:"pip"} | {twist:"...", starter?, world?} → {id, story, assets, pending, source}
//   GET  /api/book/:id/status       progress + real part lists of finished assets
//   GET  /api/asset/:hash           raw F13 svg (202 while drawing); ?clean=1 strips named scenery
//   GET  /*                         static files from popup-book/ (so the renderer is same-origin)
import { createServer } from "node:http";
import { readFile, readdir, stat } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { draw, adopt, hashPrompt, isCached, readCached, readMeta, jobStatus, queueStats, loadEnv } from "./f13.mjs";
import { plan, starters, assetsOf, loadCatalog, STARTER_ORDER } from "./planner.mjs";
import { parts, stripScenery, summarize } from "./parts.mjs";
import { mentionAccessory } from "../night/mention.mjs";
import { handleVoice } from "../voice/routes.mjs";
import { handleEvents, recordEvent } from "../events/routes.mjs"; // ClickHouse (chDB) event log + /events/ query screen // /api/narrate, /api/voice-edit, /api/asr, /api/voices

loadEnv();
const PORT = Number(process.env.PORT) || 5190;
const ROOT = fileURLToPath(new URL("../", import.meta.url)); // popup-book/
const books = new Map(); // id -> {id, story, source, assets: {assetId: hash}, created}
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

const send = (res, code, body, type = "application/json; charset=utf-8", extra = {}) => {
  res.writeHead(code, { "Content-Type": type, "Access-Control-Allow-Origin": "*", ...extra });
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
// scarf, side view"). A story must never lose its hero, so retry with simpler wordings and file the drawing under the
// original prompt's cache key: the book, which polls that key, picks it up with no client change.
function fallbackPrompts(prompt) {
  const base = prompt.split(",")[0].trim();                       // drop the style tail
  const plain = base.replace(/\s+(wearing|with|holding|in|on)\s.*$/i, "").trim(); // drop clothing / extras
  const noun = plain.split(/\s+/).pop();
  return [...new Set([base, plain, `a cute little ${noun}, side view`])].filter(p => p && p !== prompt.trim());
}
async function drawRobust(prompt) {
  try { return await draw(prompt); }
  catch (err) {
    for (const alt of fallbackPrompts(prompt)) {
      try { const r = await draw(alt); await adopt(prompt, r.svg, { fallbackFrom: alt }); return { ...r, fallback: alt }; } catch { /* next */ }
    }
    throw err;
  }
}

function startBook(story, source, note) {
  const id = randomUUID().slice(0, 8), assets = {}, pending = [];
  for (const a of assetsOf(story)) {
    const hash = hashPrompt(a.prompt);
    assets[a.id] = hash;
    if (isCached(hash)) { recordEvent({ book: story.title, kind: "f13_draw", asset: a.id, part: "cached", value: a.prompt.slice(0, 120), ms: 0 }); continue; }
    pending.push(a.id);
    const t0 = Date.now();
    drawRobust(a.prompt).then(r => recordEvent({ book: story.title, kind: "f13_draw", asset: a.id, part: r.fallback ? "fallback" : "fresh", value: (r.fallback || a.prompt).slice(0, 120), ms: Date.now() - t0 }))
      .catch(() => {}); // errors surface via /status
  }
  books.set(id, { id, story, source, assets, created: Date.now() });
  const urls = Object.fromEntries(Object.entries(assets).map(([k, h]) => [k, `/api/asset/${h}`]));
  return { id, source, ...(note && { note }), story, assets: urls, pending, status: `/api/book/${id}/status` };
}

async function bookStatus(book) {
  const prompts = Object.fromEntries(assetsOf(book.story).map(a => [a.id, a.prompt]));
  const list = await Promise.all(Object.entries(book.assets).map(([id, h]) => assetInfo(id, h, prompts[id])));
  const by = s => list.filter(a => a.state === s).map(a => a.id);
  return { id: book.id, title: book.story.title, total: list.length, ready: by("done"), pending: list.filter(a => a.state === "queued" || a.state === "drawing").map(a => a.id),
    failed: by("error"), done: list.every(a => a.state === "done"), queue: queueStats(), assets: Object.fromEntries(list.map(a => [a.id, a])) };
}

const ROOT_NO_SLASH = ROOT.endsWith(sep) ? ROOT.slice(0, -1) : ROOT;
async function serveStatic(req, res, pathname) {
  const rel = decodeURIComponent(pathname || "/");
  const file = normalize(join(ROOT, rel));
  if ((file !== ROOT_NO_SLASH && !file.startsWith(ROOT_NO_SLASH + sep)) || rel.split("/").some(p => p.startsWith("."))) return send(res, 403, { error: "forbidden" });
  let path = file;
  try { if ((await stat(path)).isDirectory()) path = join(path, "index.html"); const body = await readFile(path);
    return send(res, 200, body, MIME[extname(path).toLowerCase()] || "application/octet-stream", { "Cache-Control": "no-cache" });
  } catch {
    if (rel.endsWith("/") || rel === "") { // tiny directory index for convenience
      try { const items = (await readdir(file, { withFileTypes: true })).filter(d => !d.name.startsWith("."));
        return send(res, 200, `<pre>${items.map(d => `<a href="${encodeURIComponent(d.name)}${d.isDirectory() ? "/" : ""}">${d.name}${d.isDirectory() ? "/" : ""}</a>`).join("\n")}</pre>`, MIME[".html"]);
      } catch { /* fall through */ }
    }
    return send(res, 404, { error: "not found" });
  }
}

async function route(req, res) {
  const url = new URL(req.url, "http://x"), p = url.pathname;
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
    return send(res, 200, { text: await mentionAccessory(String(text).slice(0, 1200), { character, accessory, pronoun }) });
  }
  if (req.method === "POST" && p === "/api/book") {
    const body = await readJson(req);
    if (!body.starter && !body.twist && !body.world) return send(res, 400, { error: 'send {starter:"pip"} or {twist:"..."}' });
    const tPlan = Date.now();
    const { story, source, note } = await plan({ starter: body.starter, twist: body.twist, world: body.world });
    if (body.twist) recordEvent({ book: story.title, kind: "gemini_plan", part: source, value: String(body.twist).slice(0, 200), ms: Date.now() - tPlan });
    return send(res, 200, startBook(story, source, note));
  }
  if (req.method === "GET" && (m = p.match(/^\/api\/book\/([\w-]+)\/status$/))) {
    const book = books.get(m[1]); return book ? send(res, 200, await bookStatus(book)) : send(res, 404, { error: "unknown book" });
  }
  if (req.method === "GET" && (m = p.match(/^\/api\/asset\/([0-9a-f]{64})$/))) {
    const hash = m[1];
    if (!isCached(hash)) { const st = jobStatus(hash); return send(res, st.state === "unknown" ? 404 : st.state === "error" ? 502 : 202, st); }
    let svg = await readCached(hash);
    if (url.searchParams.has("clean")) svg = stripScenery(svg, { prompt: (await readMeta(hash))?.prompt || "" }).svg;
    return send(res, 200, svg, "image/svg+xml", { "Cache-Control": "public, max-age=31536000, immutable" });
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
})).listen(PORT, () => console.log(`Paper Tales pipeline on http://localhost:${PORT}  (static root ${ROOT})`));
