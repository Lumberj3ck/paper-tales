// Story planner: starter or twist → story.json (PLAN.md §5 schema), validated by hand.
// Gemini (REST, JSON mode) when GEMINI_API_KEY is set; otherwise the cached starters in ./starters/.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadEnv, hashPrompt, isCached, CACHE_DIR } from "./f13.mjs";

export const SIZES = ["tiny", "small", "medium", "large", "huge"];
export const MOODS = ["calm", "scared", "happy", "brave", "sleepy"];
export const PALETTES = ["forest", "desert", "wonderland", "winter", "ocean", "meadow", "starlight"];
export const TIMES = ["day", "dusk", "night"];
const LIMITS = { assets: [2, 12], pages: [3, 8], cards: [1, 10], text: 480, prompt: 320, title: 90 };
const ID = /^[a-z][a-z0-9_-]{0,23}$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

// ---------- validator ----------
/** Returns a normalised copy of the story (unknown keys dropped, x/depth/scale clamped) or throws listing every problem. */
export function validateStory(s) {
  const errs = [], err = m => errs.push(m);
  const str = (v, max) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
  const clamp = (v, lo = 0, hi = 1) => Math.round(Math.min(hi, Math.max(lo, v)) * 1000) / 1000;
  if (!s || typeof s !== "object" || Array.isArray(s)) throw new Error("story must be an object");
  if (!str(s.title, LIMITS.title)) err(`title: non-empty string <= ${LIMITS.title} chars`);
  const out = { title: String(s.title ?? "").trim(), palette: PALETTES.includes(s.palette) ? s.palette : "forest" };
  if (str(s.category, 32)) out.category = s.category.trim();
  if (str(s.tagline, 160)) out.tagline = s.tagline.trim();
  if (typeof s.coverColor === "string" && HEX_COLOR.test(s.coverColor.trim())) out.coverColor = s.coverColor.trim();
  out.cast = [];
  out.props = [];
  out.pages = [];

  const ids = new Set();
  for (const kind of ["cast", "props"]) {
    if (!Array.isArray(s[kind])) { err(`${kind}: must be an array`); continue; }
    s[kind].forEach((a, i) => {
      const at = `${kind}[${i}]`;
      if (!a || typeof a !== "object") return err(`${at}: must be an object`);
      if (typeof a.id !== "string" || !ID.test(a.id)) err(`${at}.id: lowercase id matching ${ID}`);
      else if (ids.has(a.id)) err(`${at}.id: duplicate "${a.id}"`);
      if (!str(a.prompt, LIMITS.prompt)) err(`${at}.prompt: non-empty string <= ${LIMITS.prompt} chars`);
      if (!SIZES.includes(a.size)) err(`${at}.size: one of ${SIZES.join("|")}`);
      ids.add(a.id);
      out[kind].push({ id: a.id, prompt: String(a.prompt ?? "").trim(), size: a.size });
    });
  }
  if (Array.isArray(s.cast) && !s.cast.length) err("cast: at least one character");
  if (ids.size < LIMITS.assets[0] || ids.size > LIMITS.assets[1]) err(`cast+props: ${LIMITS.assets.join("–")} unique assets (got ${ids.size})`);

  if (!Array.isArray(s.pages) || s.pages.length < LIMITS.pages[0] || s.pages.length > LIMITS.pages[1]) err(`pages: array of ${LIMITS.pages.join("–")} pages`);
  else s.pages.forEach((p, i) => {
    const at = `pages[${i}]`;
    if (!p || typeof p !== "object") return err(`${at}: must be an object`);
    if (!str(p.text, LIMITS.text)) err(`${at}.text: non-empty string <= ${LIMITS.text} chars`);
    if (!MOODS.includes(p.mood)) err(`${at}.mood: one of ${MOODS.join("|")}`);
    const page = { text: String(p.text ?? "").trim(), mood: p.mood };
    if (TIMES.includes(p.time)) page.time = p.time;
    page.cards = [];
    if (!Array.isArray(p.cards) || p.cards.length < LIMITS.cards[0] || p.cards.length > LIMITS.cards[1]) err(`${at}.cards: array of ${LIMITS.cards.join("–")} cards`);
    else p.cards.forEach((c, j) => {
      const cat = `${at}.cards[${j}]`;
      if (!c || typeof c !== "object") return err(`${cat}: must be an object`);
      if (!ids.has(c.asset)) err(`${cat}.asset: unknown asset id "${c.asset}"`);
      for (const k of ["x", "depth"]) if (typeof c[k] !== "number" || !Number.isFinite(c[k])) err(`${cat}.${k}: number 0..1`);
      const card = { asset: c.asset, x: clamp(+c.x || 0), depth: clamp(+c.depth || 0) };
      if (typeof c.scale === "number" && Number.isFinite(c.scale)) card.scale = clamp(c.scale, 0.4, 2.0);
      if (typeof c.flip === "boolean") card.flip = c.flip;
      page.cards.push(card);
    });
    out.pages.push(page);
  });
  if (errs.length) throw Object.assign(new Error(`invalid story.json:\n- ${errs.join("\n- ")}`), { errors: errs });
  return out;
}
export const assetsOf = story => [...story.cast, ...story.props];

// ---------- catalog ----------
const CATALOG_PATH = fileURLToPath(new URL("./catalog.json", import.meta.url));
let catalogRaw = null;
function readCatalogFile() {
  if (!catalogRaw && existsSync(CATALOG_PATH)) {
    const parsed = JSON.parse(readFileSync(CATALOG_PATH, "utf8"));
    catalogRaw = Array.isArray(parsed?.assets) ? parsed.assets : [];
  }
  return catalogRaw || [];
}

/** Loads pipeline/catalog.json + scans cached prompts so callers & Gemini see the full categorized asset library. */
export function loadCatalog() {
  const seen = new Set();
  const list = [];
  for (const a of readCatalogFile()) {
    if (!a?.prompt) continue;
    const prompt = String(a.prompt).trim();
    const hash = hashPrompt(prompt);
    if (seen.has(hash)) continue;
    seen.add(hash);
    list.push({
      id: a.id,
      category: a.category || "universal",
      tags: Array.isArray(a.tags) ? a.tags : [],
      size: SIZES.includes(a.size) ? a.size : "medium",
      prompt,
      hash,
      cached: isCached(hash),
    });
  }
  if (existsSync(CACHE_DIR)) {
    const usedIds = new Set(list.map(a => a.id));
    for (const f of readdirSync(CACHE_DIR)) {
      if (!f.endsWith(".json")) continue;
      const hash = f.slice(0, -5);
      if (seen.has(hash) || !isCached(hash)) continue;
      try {
        const meta = JSON.parse(readFileSync(`${CACHE_DIR}${f}`, "utf8"));
        const prompt = typeof meta?.prompt === "string" ? meta.prompt.trim() : "";
        if (!prompt || prompt.length > LIMITS.prompt) continue;
        seen.add(hash);
        const slug = prompt.toLowerCase().replace(/^an?\s+/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 18) || `cached-${hash.slice(0, 6)}`;
        let id = ID.test(slug) ? slug : `cached-${hash.slice(0, 6)}`;
        if (usedIds.has(id)) id = `${id.slice(0, 17)}-${hash.slice(0, 4)}`;
        usedIds.add(id);
        list.push({ id, category: "cached", tags: [], size: "medium", prompt, hash, cached: true });
      } catch { /* ignore malformed cache metadata */ }
    }
  }
  return list;
}

// ---------- starters ----------
const STARTER_DIR = fileURLToPath(new URL("./starters/", import.meta.url));
export const STARTER_ORDER = [
  "little-prince", "alice", "red-riding-hood", "cinderella", "snow-queen",
  "neverland", "pinocchio", "beanstalk", "ugly-duckling",
  "pip", "bramble", "lulu",
];
let starterCache = null;
export function starters() {
  if (starterCache) return starterCache;
  const loaded = [];
  for (const f of readdirSync(STARTER_DIR).filter(f => f.endsWith(".json")).sort()) {
    const id = f.slice(0, -5);
    const story = validateStory(JSON.parse(readFileSync(STARTER_DIR + f, "utf8")));
    loaded.push([id, story]);
  }
  loaded.sort(([idA, sA], [idB, sB]) => {
    const idxA = STARTER_ORDER.indexOf(idA), idxB = STARTER_ORDER.indexOf(idB);
    if (idxA !== -1 || idxB !== -1) return (idxA === -1 ? 999 : idxA) - (idxB === -1 ? 999 : idxB);
    const catA = sA.category === "classic" ? 0 : 1, catB = sB.category === "classic" ? 0 : 1;
    if (catA !== catB) return catA - catB;
    return idA.localeCompare(idB);
  });
  starterCache = Object.fromEntries(loaded);
  return starterCache;
}

/** Best starter for a free-text twist when there is no Gemini: most shared words with title + prompts, default pip. */
function closestStarter(twist = "", world = "") {
  const words = new Set(twist.toLowerCase().match(/[a-z]{3,}/g) || []);
  const all = starters();
  let best = all.pip ? "pip" : Object.keys(all)[0], bestScore = -1;
  for (const [id, s] of Object.entries(all)) {
    const hay = new Set([id, s.title, s.tagline || "", s.palette, ...assetsOf(s).map(a => `${a.id} ${a.prompt}`)].join(" ").toLowerCase().match(/[a-z]{3,}/g));
    let score = [...words].filter(w => hay.has(w)).length;
    if (world && s.palette === world) score += 3;
    if (score > bestScore) [best, bestScore] = [id, score];
  }
  return best;
}

// ---------- Gemini ----------
const RULES = `You plan a 5-page bedtime picture book for children aged 4-7 called a "Paper Tales" pop-up paper theatre.
Output ONLY JSON with this shape:
{
  "title": string,
  "category": "custom",
  "tagline": string,
  "palette": "forest|desert|wonderland|winter|ocean|meadow|starlight",
  "coverColor": "#RRGGBB",
  "cast":  [{"id": "lowercase-id", "prompt": string, "size": "tiny|small|medium|large|huge"}],
  "props": [{"id": "lowercase-id", "prompt": string, "size": "tiny|small|medium|large|huge"}],
  "pages": [{
    "text": string,
    "mood": "calm|scared|happy|brave|sleepy",
    "time": "day|dusk|night",
    "cards": [{"asset": "<cast or prop id>", "x": 0..1, "depth": 0..1, "scale": 0.4..2.0, "flip": false}]
  }]
}
Story & staging rules:
- Choose the most fitting "palette" from the 7 worlds: forest, desert, wonderland, winter, ocean, meadow, starlight.
- Choose a rich deep book-cloth hex "coverColor" matching the palette (e.g. #1d3557, #5c2751, #7b2f2b, #1d3b53, #184e57, #2b5239, #2c2448) and a warm poetic 1-line "tagline".
- Exactly 5 pages. Warm, vivid, gentle bedtime storytelling for ages 4–7. Keep each page's "text" to 2–3 crisp, warm sentences (~130–200 characters max) so custom books always have gorgeous book typography and zero overflow.
- Emotional arc: calm opening → joyful/curious discovery → worried or scared moment → brave turning point → cozy, sleepy bedtime ending. Use the moods and appropriate "time" ("day", "dusk", "night").
- Plan 7 to 11 unique assets in total (cast + props, max 12). Reuse them across pages so the book feels cohesive.
- Populate EVERY page with 5 to 7 richly layered cards across three depth zones so every spread feels lush, deep, and alive:
  * Background scenery (depth 0.12–0.30): trees, castles, cottages, clouds, moon, stars, lighthouse, icebergs, rainbows.
  * Midground props & companions (depth 0.38–0.65): bridges, tables, boats, rockets, balloons, supporting friends, signposts.
  * Foreground hero & framing touches (depth 0.74–0.92): main hero near 0.80–0.88, plus framing wildflowers, mushrooms, ferns, mossy rocks, butterflies, or lanterns.
- Spread horizontal "x" positions thoughtfully across 0.08–0.92 so characters and props frame each other without overlapping. Use optional "flip": true to face characters toward each other or mirror a repeated tree/prop, and optional "scale" (0.7–1.25) for variety.
- Never put part names, poses or colours in the JSON other than inside prompts and coverColor.

Catalog reuse & asset prompt rules (prompts go to a vector drawing model that draws ONE object per prompt):
- STRONGLY PREFER reusing matching characters and scenery props from the provided Instant Asset Catalog verbatim (copy the exact "prompt" character-for-character and keep the matching "size"!). Aim for 80–100% of assets to come verbatim from the catalog so the book opens INSTANTLY; invent at most 0–2 brand-new prompts only when the child's idea needs a unique hero or special prop not in the catalog.
- Any newly invented prompt must name a SINGLE isolated object, never a scene: no backgrounds, no "in a forest", no "by the river". End new props with "storybook style, side view, isolated object" (or "front view, isolated object").
- Newly invented characters should use warm, cute, plain wording, e.g. "a cute little baby dragon wearing a baker hat, storybook style, side view, isolated object". Avoid "big shiny eyes / chubby kit" on whiskered animals.
- Size classes: tiny (mushroom, frog, wildflowers, lantern, star, fairy, butterfly, songbird, squirrel), small (hero characters, cat, owl, snowman, sheep, treasure-chest, harp, campfire, fern-bush), medium (reindeer, cow, boat, rose-bush, cactus, coral-reef, dragon, unicorn, dinosaur, wooden-fence), large (bridge, biplane, sleigh, tea-table, rocket, hot-air-balloon, rainbow, giant-mushroom, streetlamp), huge (trees, cottage, castle, ice-palace, pirate-ship, beanstalk, lighthouse, baobab).`;

const CHARACTER_IDS = new Set([
  "little-prince", "desert-fox", "sheep-box", "alice", "white-rabbit", "cheshire-cat",
  "red-hood", "wolf", "snow-queen", "reindeer", "snowman", "peter-pan", "fairy",
  "jack", "cow", "golden-goose", "cinderella", "fairy-godmother", "pinocchio",
  "cricket", "geppetto", "whale", "grey-duckling", "white-swan", "yellow-duckling",
  "pip", "owl", "bramble", "lulu", "frog", "firefly", "penguin", "albatross",
]);

function isCharacterAsset(a) {
  if (a.category === "universal") return true;
  if (a.category === "scenery") return false;
  return CHARACTER_IDS.has(a.id);
}

/** Compactly summarizes cached catalog assets for Gemini, grouped by Characters vs Scenery & Props. */
export function formatCatalogForPrompt() {
  const characters = [], scenery = [];
  const seenIds = new Set(), seenPrompts = new Set();
  for (const a of loadCatalog()) {
    if (!a.cached || a.category === "cached") continue;
    const key = a.prompt.toLowerCase();
    if (seenIds.has(a.id) || seenPrompts.has(key)) continue;
    seenIds.add(a.id);
    seenPrompts.add(key);
    const line = `- ${a.id} (${a.size}): ${a.prompt}`;
    (isCharacterAsset(a) ? characters : scenery).push(line);
  }
  const sections = [];
  if (characters.length) sections.push(`## Characters (${characters.length})\n${characters.join("\n")}`);
  if (scenery.length) sections.push(`## Scenery & Props (${scenery.length})\n${scenery.join("\n")}`);
  return sections.join("\n\n");
}

async function gemini(userText, key) {
  const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: RULES }] },
      contents: [{ role: "user", parts: [{ text: userText }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.9, thinkingConfig: { thinkingBudget: 0 } },
    }),
    signal: AbortSignal.timeout(90_000),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${body.slice(0, 200).replace(/\s+/g, " ")}`);
  const text = JSON.parse(body)?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") ?? "";
  return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
}

/**
 * plan({starter, twist, world}) → {story, source: "starter"|"gemini"|"fallback", note?}
 * - {starter} only: the cached starter, no network.
 * - {twist} (optionally with a base starter and/or world palette): Gemini rewrites/plans; prompts of catalog/unchanged
 *   assets are reused verbatim so they hit the F13 cache. Without a key, or if Gemini fails twice, the closest starter is used.
 */
export async function plan({ starter, twist, world } = {}) {
  const all = starters();
  if (starter && !all[starter]) throw Object.assign(new Error(`unknown starter "${starter}"`), { status: 400 });
  twist = typeof twist === "string" ? twist.trim().slice(0, 500) : "";
  world = typeof world === "string" && PALETTES.includes(world.trim()) ? world.trim() : "";
  if (!twist) return { story: all[starter || (world ? closestStarter("", world) : "pip")], source: "starter" };

  const key = loadEnv().GEMINI_API_KEY;
  const fallbackId = starter || closestStarter(twist, world);
  if (!key) return { story: all[fallbackId], source: "fallback", note: `no GEMINI_API_KEY; using starter "${fallbackId}"` };

  const catalogText = formatCatalogForPrompt();
  const worldHint = world ? `\nRequested world / palette: "${world}" (use palette: "${world}" and matching scenery!).` : "";
  let ask;
  if (starter) { // "change THIS book": adapt it, keeping its cached drawings + offering full catalog
    ask = `Twist from the child: "${twist}"${worldHint}\n\n` +
      `Here is the book to adapt. Keep every asset that still fits with its id and prompt copied EXACTLY (already cached), ` +
      `and pull any additional scenery or characters from the Instant Asset Catalog below:\n${JSON.stringify(all[starter])}\n\n` +
      `Instant Asset Catalog (copy prompt EXACTLY to appear instantly):\n${catalogText}`;
  } else {      // a brand-new story: use full catalog for instant lush spreads
    const example = all["little-prince"] || all.pip || Object.values(all)[0];
    ask = `Write a brand-new, lush 5-page bedtime picture book for this idea from the child: "${twist}"${worldHint}\n` +
      `Pick the best matching world palette, coverColor, and tagline. Invent characters and story beats from the child's idea.\n` +
      `Reuse matching characters and scenery props from the Instant Asset Catalog below by copying their exact prompt verbatim ` +
      `(so 80–100% of drawings appear instantly, and at most 0–2 truly unique items need drawing). Stage 5–7 layered cards on every page.\n\n` +
      `Format example (structure and layering reference only):\n${JSON.stringify(example)}\n\n` +
      `Instant Asset Catalog (copy prompt EXACTLY when an asset fits):\n${catalogText}`;
  }
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try { return { story: validateStory(await gemini(ask, key)), source: "gemini" }; }
    catch (e) { lastErr = e; ask += `\n\nYour previous answer was rejected: ${e.message.slice(0, 600)}\nReturn corrected JSON.`; }
  }
  return { story: all[fallbackId], source: "fallback", note: `Gemini failed (${lastErr.message.slice(0, 160)}); using starter "${fallbackId}"` };
}
