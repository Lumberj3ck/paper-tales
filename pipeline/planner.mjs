import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
// Story planner: starter or twist → story.json (PLAN.md §5 schema), validated by hand.
// Gemini (REST, JSON mode) when GEMINI_API_KEY is set; otherwise the cached starters in ./starters/.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadEnv } from "./f13.mjs";

export const SIZES = ["tiny", "small", "medium", "large", "huge"];
export const MOODS = ["calm", "scared", "happy", "brave", "sleepy"];
export const PALETTES = ["forest"]; // what src/paperize.js knows today; anything else falls back to forest
const LIMITS = { assets: [2, 7], pages: [3, 8], cards: [1, 6], text: 400, prompt: 300, title: 80 };
const ID = /^[a-z][a-z0-9_-]{0,23}$/;

// ---------- validator ----------
/** Returns a normalised copy of the story (unknown keys dropped, x/depth clamped) or throws listing every problem. */
export function validateStory(s) {
  const errs = [], err = m => errs.push(m);
  const str = (v, max) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
  const clamp = v => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
  if (!s || typeof s !== "object" || Array.isArray(s)) throw new Error("story must be an object");
  if (!str(s.title, LIMITS.title)) err(`title: non-empty string <= ${LIMITS.title} chars`);
  const out = { title: String(s.title ?? "").trim(), palette: PALETTES.includes(s.palette) ? s.palette : "forest", cast: [], props: [], pages: [] };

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
    const page = { text: String(p.text ?? "").trim(), mood: p.mood, cards: [] };
    if (!Array.isArray(p.cards) || p.cards.length < LIMITS.cards[0] || p.cards.length > LIMITS.cards[1]) err(`${at}.cards: array of ${LIMITS.cards.join("–")} cards`);
    else p.cards.forEach((c, j) => {
      const cat = `${at}.cards[${j}]`;
      if (!c || typeof c !== "object") return err(`${cat}: must be an object`);
      if (!ids.has(c.asset)) err(`${cat}.asset: unknown asset id "${c.asset}"`);
      for (const k of ["x", "depth"]) if (typeof c[k] !== "number" || !Number.isFinite(c[k])) err(`${cat}.${k}: number 0..1`);
      page.cards.push({ asset: c.asset, x: clamp(+c.x || 0), depth: clamp(+c.depth || 0) });
    });
    out.pages.push(page);
  });
  if (errs.length) throw Object.assign(new Error(`invalid story.json:\n- ${errs.join("\n- ")}`), { errors: errs });
  return out;
}
export const assetsOf = story => [...story.cast, ...story.props];

// ---------- starters ----------
const STARTER_DIR = fileURLToPath(new URL("./starters/", import.meta.url));
let starterCache = null;
export function starters() {
  if (starterCache) return starterCache;
  starterCache = {};
  for (const f of readdirSync(STARTER_DIR).filter(f => f.endsWith(".json")).sort())
    starterCache[f.slice(0, -5)] = validateStory(JSON.parse(readFileSync(STARTER_DIR + f, "utf8")));
  return starterCache;
}
/** Best starter for a free-text twist when there is no Gemini: most shared words with title + prompts, default pip. */
const isCachedPrompt = p => existsSync(new URL(`./cache/${createHash("sha256").update(p.trim()).digest("hex")}.svg`, import.meta.url));
function closestStarter(twist = "") {
  const words = new Set(twist.toLowerCase().match(/[a-z]{3,}/g) || []);
  let best = "pip", bestScore = 0;
  for (const [id, s] of Object.entries(starters())) {
    const hay = new Set([id, s.title, ...assetsOf(s).map(a => `${a.id} ${a.prompt}`)].join(" ").toLowerCase().match(/[a-z]{3,}/g));
    const score = [...words].filter(w => hay.has(w)).length;
    if (score > bestScore) [best, bestScore] = [id, score];
  }
  return best;
}

// ---------- Gemini ----------
const RULES = `You plan a 5-page bedtime picture book for children aged 4-7 called a "Paper Tales" paper theatre.
Output ONLY JSON with exactly this shape:
{"title": string, "palette": "forest",
 "cast":  [{"id": "lowercase-id", "prompt": string, "size": "tiny|small|medium|large|huge"}],
 "props": [{"id": "lowercase-id", "prompt": string, "size": "tiny|small|medium|large|huge"}],
 "pages": [{"text": string, "mood": "calm|scared|happy|brave|sleepy", "cards": [{"asset": "<cast or prop id>", "x": 0..1, "depth": 0..1}]}]}
Story rules:
- Exactly 5 pages. Warm, gentle bedtime tone. Each page text is 2-3 short sentences a 5-year-old understands.
- A small arc: calm start, a worried or scared moment, a brave moment, a happy or sleepy ending. Use the moods.
- 4 to 7 unique assets in total (cast + props). Reuse them across pages: every asset is drawn once and reused.
- Each page has 2-4 cards. x is horizontal position (0 left, 1 right). depth 0 is far back, 1 is the front; put the hero near 0.85, big scenery (trees, buildings) at 0.1-0.3.
- Never put part names, poses or colours in the JSON other than inside prompts.
Asset prompt rules (prompts go to a vector drawing model that draws ONE picture per prompt):
- Name a SINGLE object, never a scene. No backgrounds, no "in a forest", no "by the river". Props end with "storybook style, side view, isolated object" when useful.
- Characters use short, plain cute wording, e.g. "a cute little fox wearing a scarf and a satchel" (the team's pick). Avoid "big shiny eyes / chubby kit" style wording on whiskered animals: F13 adds whisker strokes by the mouth that read as teeth.
- Known results: "a pine tree" draws a broadleaf tree; use "a tall fir tree". "a small arched wooden footbridge, storybook style, side view, isolated object" works; a rope bridge returns a whole forest scene.
- Size classes: tiny (mushroom, frog), small (fox, owl), medium (boat, bench), large (bridge, cart), huge (tree, lighthouse).`;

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
 * plan({starter, twist}) → {story, source: "starter"|"gemini"|"fallback", note?}
 * - {starter} only: the cached starter, no network.
 * - {twist} (optionally with a base starter): Gemini rewrites/plans; prompts of unchanged assets are reused
 *   verbatim so they hit the F13 cache. Without a key, or if Gemini fails twice, the closest starter is used.
 */
export async function plan({ starter, twist } = {}) {
  const all = starters();
  if (starter && !all[starter]) throw Object.assign(new Error(`unknown starter "${starter}"`), { status: 400 });
  twist = typeof twist === "string" ? twist.trim().slice(0, 500) : "";
  if (!twist) return { story: all[starter || "pip"], source: "starter" };

  const key = loadEnv().GEMINI_API_KEY;
  const fallbackId = starter || closestStarter(twist);
  if (!key) return { story: all[fallbackId], source: "fallback", note: `no GEMINI_API_KEY; using starter "${fallbackId}"` };

  let ask;
  if (starter) { // "change THIS book": adapt it, keeping its cached drawings
    ask = `Twist from the child: "${twist}"\n\nHere is the book to adapt. ` +
      `Keep any asset that still fits with its id and prompt copied EXACTLY (those drawings are already cached):\n${JSON.stringify(all[starter])}`;
  } else {      // a brand-new story: the starters are only a format example, never a source of names or characters
    const cached = [...new Map(Object.values(all).flatMap(assetsOf).map(a => [a.prompt, a])).values()]
      .filter(a => isCachedPrompt(a.prompt)).map(a => `${a.id} (${a.size}): ${a.prompt}`);
    ask = `Write a brand-new book for this idea from the child: "${twist}"\n` +
      `Invent the characters and their names from the idea itself; do not reuse names or characters from the example unless the idea asks for them.\n` +
      `Format example (structure only):\n${JSON.stringify(all.pip)}\n\n` +
      `Already-drawn props you MAY reuse when they genuinely fit (copy id and prompt EXACTLY, they appear instantly):\n${cached.join("\n")}`;
  }
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try { return { story: validateStory(await gemini(ask, key)), source: "gemini" }; }
    catch (e) { lastErr = e; ask += `\n\nYour previous answer was rejected: ${e.message.slice(0, 600)}\nReturn corrected JSON.`; }
  }
  return { story: all[fallbackId], source: "fallback", note: `Gemini failed (${lastErr.message.slice(0, 160)}); using starter "${fallbackId}"` };
}
