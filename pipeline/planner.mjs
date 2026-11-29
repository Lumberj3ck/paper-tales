// Story planner: starter or twist → story.json (PLAN.md §5 schema), validated by hand.
// Gemini (REST, JSON mode) when GEMINI_API_KEY is set; otherwise the cached starters in ./starters/.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadEnv, hashPrompt, isCached, CACHE_DIR } from "./f13.mjs";

export const SIZES = ["tiny", "small", "medium", "large", "huge"];
export const MOODS = ["calm", "scared", "happy", "brave", "sleepy"];
export const PALETTES = ["forest", "desert", "wonderland", "winter", "ocean", "meadow", "starlight"];
export const TIMES = ["day", "dusk", "night"];
const PRONOUN_MAP = { he: "he", his: "he", him: "he", she: "she", her: "she", hers: "she", they: "they", their: "they", them: "they" };
const LIMITS = { assets: [2, 12], pages: [3, 8], cards: [1, 10], text: 480, prompt: 320, title: 90 };
const ID = /^[a-z][a-z0-9_-]{0,23}$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

const clampNum = (v, lo = 0, hi = 1) => Math.round(Math.min(hi, Math.max(lo, v)) * 1000) / 1000;

// ---------- normalizer (deterministic post-processor for generated stories) ----------
const DAY_NIGHT_PROP_ID_RE = /(?:^|[-_])(star|stars|moon|crescent|comet)(?:$|[-_])|^shooting-star$/i;
const NIGHT_TEXT_RE = /\b(night|midnight|moon|moonlight|star|stars|starlight|twilight|dusk|evening|dark|darkness|lantern|glow|glowing|bedtime|sleep|asleep|slumber|dream)\b/i;
const DEEP_NIGHT_TEXT_RE = /\b(night|midnight|bedtime|asleep|slumber|sweet dreams)\b/i;
const SCENE_CLUTTER_RE = [
  /,?\s+(?:with\s+(?:a\s+)?)?(?:detailed\s+|scenic\s+|simple\s+)?(?:background|landscape|scenery|horizon|backdrop)\b[^,]*/gi,
  /,?\s+(?:standing\s+|sitting\s+|floating\s+)?(?:in|on|under|beneath|beside|by|against)\s+(?:a|an|the)\s+(?:dark\s+|starry\s+|night\s+|snowy\s+|grassy\s+|green\s+|enchanted\s+)?(?:forest|woods|meadow|sky|hill|ground|riverbank|beach|desert|ocean|garden|room|cave|field)\b/gi,
];
const PALE_SUBJECT_RE = /\b(?:white|snow|snowy|snowman|polar\s+bear|ghost|sheep|lamb|swan|cloud|rabbit|bunny|unicorn|dove|arctic\s+fox|snow\s+owl)\b/i;
const SHADING_CUE_RE = /\b(?:shaded|shading|warm[- ]cream|cream|powder[- ]blue|ice[- ]blue|pale\s+blue|soft\s+blue|lavender|ivory|silver|pastel|grey|gray|tan|golden|tinted|shadow)\b/i;

function isCelestialNightProp(assetId, assetMap) {
  const id = String(assetId || "").toLowerCase();
  if (/lantern|lamp|starfish|wizard|cloak|robe|castle|palace/.test(id)) return false;
  if (DAY_NIGHT_PROP_ID_RE.test(id)) return true;
  const prompt = String(assetMap.get(assetId)?.prompt || "").toLowerCase();
  if (!prompt || /lantern|lamp|wand|cloak|robe|hat|cake|fish/.test(prompt)) return false;
  return /\b(crescent\s+moon|shooting\s+star|golden\s+star|smiling\s+star|glowing\s+star|full\s+moon)\b/.test(prompt);
}

function isFloatingCard(assetId, depth) {
  const id = String(assetId || "").toLowerCase();
  if (/\bcloud\b/.test(id) && !/castle|palace/.test(id)) return true;
  if (/\bmoon\b|\bsun\b/.test(id)) return true;
  if (/\bstar\b/.test(id) && !/lantern|lamp|fish/.test(id) && depth <= 0.35) return true;
  if (/\b(rainbow|albatross|songbird|firefly|butterfly)\b/.test(id)) return true;
  if (/\bfairy\b/.test(id) && !/godmother/.test(id)) return true;
  return false;
}

function enrichCustomPrompt(rawPrompt, kind) {
  let p = String(rawPrompt || "").trim();
  for (const re of SCENE_CLUTTER_RE) p = p.replace(re, "");
  p = p.replace(/\s*,\s*,+/g, ", ").replace(/\s{2,}/g, " ").replace(/^[,\s]+|[,\s.]+$/g, "");

  // Extract trailing style clauses so we can insert framing/shading cleanly before the tail
  const hasFrontView = /\bfront\s+view\b/i.test(p);
  const hasThreeQuarter = /\bthree[- ]quarter\s+view\b/i.test(p);
  const hasSideView = /\bside\s+view\b/i.test(p);
  const hasStorybook = /\bstorybook\s+(?:style|illustration)\b/i.test(p);
  const hasIsolated = /\bisolated\s+object\b/i.test(p);
  const hasFlatVector = /\bflat\s+vector\b/i.test(p);

  const additions = [];
  if (PALE_SUBJECT_RE.test(p) && !SHADING_CUE_RE.test(p)) {
    additions.push("soft warm-cream and pale powder-blue shading");
  }

  if (kind === "cast") {
    const hasFullBody = /\bfull[- ]body\b/i.test(p) || /\bhead\s+to\s+(?:toe|boots|shoes|paws|tail|feet)\b/i.test(p);
    if (!hasFullBody) {
      const nonStanding = /\b(?:sitting|perched|flying|gliding|swimming|curled|floating|hovering)\b/i.test(p);
      additions.push(nonStanding ? "full body head to toe" : "full body standing head to toe");
    }
    if (!/\b(?:face|smile|smiling|eyes|beak|expression|cheeks)\b/i.test(p)) {
      additions.push("smiling face visible");
    }
    if (!hasStorybook) additions.push("storybook style");
    if (!hasSideView && !hasFrontView && !hasThreeQuarter) additions.push("side view");
    if (!hasIsolated) additions.push("isolated object");
  } else {
    if (!hasStorybook) additions.push("storybook style");
    if (!hasFlatVector) additions.push("flat vector");
    if (!hasIsolated) additions.push("isolated object");
  }

  if (!additions.length) return p.slice(0, LIMITS.prompt);

  // If prompt already ends with style tokens (storybook style / view / isolated object), insert framing clauses before them
  const styleTailRe = /,?\s*(?:storybook\s+(?:style|illustration)|flat\s+vector|(?:side|front|three[- ]quarter)\s+view|isolated\s+object)\b/i;
  const tailIdx = p.search(styleTailRe);
  const framingAdds = additions.filter(a => !/^(?:storybook style|flat vector|side view|isolated object)$/.test(a));
  const tailAdds = additions.filter(a => /^(?:storybook style|flat vector|side view|isolated object)$/.test(a));

  let combined = p;
  if (framingAdds.length && tailIdx > 0) {
    combined = `${p.slice(0, tailIdx).replace(/[,\s]+$/, "")}, ${framingAdds.join(", ")}, ${p.slice(tailIdx).replace(/^[,\s]+/, "")}`;
  } else if (framingAdds.length) {
    combined = `${combined}, ${framingAdds.join(", ")}`;
  }
  if (tailAdds.length) {
    combined = `${combined.replace(/[,\s]+$/, "")}, ${tailAdds.join(", ")}`;
  }

  if (combined.length > LIMITS.prompt) {
    const suffix = kind === "cast"
      ? ", full body standing, storybook style, side view, isolated object"
      : ", storybook style, flat vector, isolated object";
    const headBudget = Math.max(24, LIMITS.prompt - suffix.length);
    const base = p.slice(0, headBudget).replace(/[\s,]+[^,\s]*$/, "").replace(/[,\s]+$/, "");
    combined = `${base}${suffix}`;
  }
  return combined.slice(0, LIMITS.prompt).trim();
}

function spaceOutPlane(indices, cards, heroId) {
  if (indices.length < 2) return;
  const X_MIN = 0.12, X_MAX = 0.88, MIN_DX = 0.165, DEPTH_BAND = 0.22;

  // Keep left-to-right storytelling order (tie-break: original index)
  const ordered = [...indices].sort((ia, ib) => (cards[ia].x - cards[ib].x) || (ia - ib));

  for (let iter = 0; iter < 14; iter++) {
    let moved = false;
    for (let aPos = 0; aPos < ordered.length; aPos++) {
      for (let bPos = aPos + 1; bPos < ordered.length; bPos++) {
        const a = cards[ordered[aPos]], b = cards[ordered[bPos]];
        if (Math.abs(a.depth - b.depth) >= DEPTH_BAND) continue;
        const dx = b.x - a.x;
        if (dx >= MIN_DX) continue;

        const need = MIN_DX - dx;
        const aHero = a.asset === heroId;
        const bHero = b.asset === heroId;
        let leftShare = 0.5, rightShare = 0.5;
        if (aHero && !bHero) { leftShare = 0.15; rightShare = 0.85; }
        else if (bHero && !aHero) { leftShare = 0.85; rightShare = 0.15; }

        let nextA = a.x - need * leftShare;
        let nextB = b.x + need * rightShare;
        if (nextA < X_MIN) {
          const overflow = X_MIN - nextA;
          nextA = X_MIN;
          nextB = Math.min(X_MAX, nextB + overflow);
        }
        if (nextB > X_MAX) {
          const overflow = nextB - X_MAX;
          nextB = X_MAX;
          nextA = Math.max(X_MIN, nextA - overflow);
        }
        a.x = clampNum(nextA, X_MIN, X_MAX);
        b.x = clampNum(nextB, X_MIN, X_MAX);
        moved = true;
      }
    }
    if (!moved) break;
  }

  // Fallback if 5+ cards are crammed into the exact same depth slice: nudge non-hero card in depth cleanly
  for (let aPos = 0; aPos < ordered.length; aPos++) {
    for (let bPos = aPos + 1; bPos < ordered.length; bPos++) {
      const a = cards[ordered[aPos]], b = cards[ordered[bPos]];
      if (Math.abs(a.depth - b.depth) < DEPTH_BAND && Math.abs(b.x - a.x) < 0.16) {
        const mover = a.asset === heroId ? b : (b.asset === heroId ? a : b);
        const anchor = mover === a ? b : a;
        const candidateDepth = anchor.depth > 0.55
          ? clampNum(anchor.depth - 0.24, 0.16, 0.90)
          : clampNum(anchor.depth + 0.24, 0.16, 0.90);
        mover.depth = candidateDepth;
      }
    }
  }
}

/**
 * Deterministic, non-destructive story post-processor for generated tales:
 * 1) Eliminates awkward daytime stars/moons.
 * 2) Guarantees hero presence on all spreads + varied emotional arc + explicit time.
 * 3) Gently spreads colliding cards in similar depth bands while keeping hero prominent.
 * 4) Enriches custom (non-catalog, non-cached) prompts for full-body framing, pale-subject shading & clean isolation.
 */
export function normalizeStory(story) {
  if (!story || !Array.isArray(story.pages)) return story;

  // 1. Prompt quality guard on custom (non-catalog, non-cached) assets
  const catalogPrompts = new Set(readCatalogFile().map(a => String(a?.prompt || "").trim()).filter(Boolean));
  for (const kind of ["cast", "props"]) {
    for (const a of story[kind] || []) {
      const trimmed = String(a.prompt || "").trim();
      if (catalogPrompts.has(trimmed) || isCached(hashPrompt(trimmed))) continue;
      a.prompt = enrichCustomPrompt(trimmed, kind);
    }
  }

  const assetMap = new Map([...(story.cast || []), ...(story.props || [])].map(a => [a.id, a]));
  const hero = story.cast?.[0];
  const nPages = story.pages.length;

  // 2. Hero presence, time coherence (no daytime stars/moons), and emotional arc
  const defaultArc = ["calm", "happy", "scared", "brave", "sleepy"];
  const uniqueMoods = new Set(story.pages.map(p => p.mood));
  const shouldDiversifyMoods = nPages >= 4 && uniqueMoods.size <= 2;
  const seenMoods = new Set();

  story.pages.forEach((p, pi) => {
    // Diversify monotonous moods only when Gemini repeated <= 2 moods across 4+ pages
    if (shouldDiversifyMoods) {
      if (seenMoods.has(p.mood)) {
        const target = pi === nPages - 1 ? "sleepy" : defaultArc[Math.min(pi, defaultArc.length - 1)];
        p.mood = target;
      }
      seenMoods.add(p.mood);
    }

    // Ensure explicit time
    if (!TIMES.includes(p.time)) {
      if (story.palette === "starlight") p.time = pi === 0 ? "dusk" : "night";
      else if (p.mood === "sleepy" || pi === nPages - 1) p.time = "night";
      else if (p.mood === "scared" || pi === nPages - 2) p.time = "dusk";
      else p.time = "day";
    }

    // No daytime stars/moons
    if (p.time === "day") {
      const nightIndices = [];
      p.cards.forEach((c, idx) => {
        if (isCelestialNightProp(c.asset, assetMap)) nightIndices.push(idx);
      });
      if (nightIndices.length > 0) {
        const isLate = pi >= Math.floor(nPages / 2);
        const mentionsNight = NIGHT_TEXT_RE.test(p.text || "");
        if (isLate || story.palette === "starlight" || mentionsNight || nightIndices.length >= p.cards.length) {
          p.time = (p.mood === "sleepy" || DEEP_NIGHT_TEXT_RE.test(p.text || "")) ? "night" : "dusk";
        } else {
          const dropSet = new Set(nightIndices);
          p.cards = p.cards.filter((_, idx) => !dropSet.has(idx));
        }
      }
    }

    // Hero presence on every spread
    if (hero && !p.cards.some(c => c.asset === hero.id)) {
      const preferredX = [0.38, 0.44, 0.50, 0.36, 0.46][pi % 5];
      if (p.cards.length >= LIMITS.cards[1]) {
        const dropIdx = p.cards.findLastIndex(c => !story.cast.some(m => m.id === c.asset));
        if (dropIdx !== -1) p.cards.splice(dropIdx, 1);
      }
      if (p.cards.length < LIMITS.cards[1]) {
        p.cards.push({ asset: hero.id, x: preferredX, depth: 0.85 });
      }
    }

    // 3. Spatial anti-collision per elevation plane (grounded vs sky/floating)
    const grounded = [], floating = [];
    p.cards.forEach((c, idx) => {
      (isFloatingCard(c.asset, c.depth) ? floating : grounded).push(idx);
    });
    spaceOutPlane(grounded, p.cards, hero?.id);
    spaceOutPlane(floating, p.cards, hero?.id);
  });

  return story;
}

// ---------- validator ----------
/** Returns a normalised copy of the story (unknown keys dropped, x/depth/scale clamped) or throws listing every problem. */
export function validateStory(s, { normalize = true } = {}) {
  const errs = [], err = m => errs.push(m);
  const str = (v, max) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
  const clamp = clampNum;
  if (!s || typeof s !== "object" || Array.isArray(s)) throw new Error("story must be an object");
  if (!str(s.title, LIMITS.title)) err(`title: non-empty string <= ${LIMITS.title} chars`);
  const out = { title: String(s.title ?? "").trim(), palette: PALETTES.includes(s.palette) ? s.palette : "forest" };
  if (str(s.category, 32)) out.category = s.category.trim();
  const tagline = str(s.tagline, 160) ? s.tagline.trim() : (str(s.subtitle, 160) ? s.subtitle.trim() : "");
  if (tagline) out.tagline = tagline;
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
      const entry = { id: a.id, prompt: String(a.prompt ?? "").trim(), size: a.size };
      if (kind === "cast" && typeof a.pronoun === "string") {
        const normP = PRONOUN_MAP[a.pronoun.trim().toLowerCase()];
        if (normP) entry.pronoun = normP;
      }
      out[kind].push(entry);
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
  return normalize ? normalizeStory(out) : out;
}
export const assetsOf = story => [...story.cast, ...story.props];

// ---------- catalog (hot-reloaded by file mtime) ----------
const CATALOG_PATH = fileURLToPath(new URL("./catalog.json", import.meta.url));
let catalogRaw = null;
let catalogMtimeMs = -1;
function readCatalogFile() {
  if (!existsSync(CATALOG_PATH)) {
    catalogRaw = [];
    catalogMtimeMs = -1;
    return catalogRaw;
  }
  const mtime = statSync(CATALOG_PATH).mtimeMs;
  if (!catalogRaw || mtime !== catalogMtimeMs) {
    const parsed = JSON.parse(readFileSync(CATALOG_PATH, "utf8"));
    catalogRaw = Array.isArray(parsed?.assets) ? parsed.assets : [];
    catalogMtimeMs = mtime;
  }
  return catalogRaw;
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

// ---------- starters (hot-reloaded by file list + mtime/size signature) ----------
const STARTER_DIR = fileURLToPath(new URL("./starters/", import.meta.url));
export const STARTER_ORDER = [
  "pip", "ember", "barnaby-bakery", "lulu",
  "pebble-winter", "mochi-wonderland", "ollie-coral", "fennec-dunes",
  "willow-fawn", "bramble", "ugly-duckling",
  "little-prince",
];
let starterCache = null;
let starterSig = "";
function startersSignature() {
  if (!existsSync(STARTER_DIR)) return "";
  const files = readdirSync(STARTER_DIR).filter(f => f.endsWith(".json")).sort();
  return files.map(f => {
    const st = statSync(STARTER_DIR + f);
    return `${f}:${st.mtimeMs}:${st.size}`;
  }).join("|");
}
export function starters() {
  const sig = startersSignature();
  if (starterCache && sig === starterSig) return starterCache;
  const loaded = [];
  for (const f of readdirSync(STARTER_DIR).filter(f => f.endsWith(".json")).sort()) {
    const id = f.slice(0, -5);
    const story = validateStory(JSON.parse(readFileSync(STARTER_DIR + f, "utf8")), { normalize: false });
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
  starterSig = sig;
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
  "cast":  [{"id": "lowercase-id", "prompt": string, "size": "tiny|small|medium|large|huge", "pronoun": "he|she|they"}],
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
- Include "pronoun" ("he", "she", or "they") on EVERY entry in "cast" matching the pronouns used in the story text so Dress-Up story updates stay grammatically accurate.
- Give custom heroes fresh, fitting original names matching the child's idea — never reuse "Pip", "Bramble", or "Lulu" unless the child explicitly asks for them.
- Favor expressive storybook animals and whimsical creatures (foxes, bears, penguins, dragons, kittens, bunnies, owls, octopuses, hedgehogs) as cast members unless the child specifically asks for a human hero.
- Exactly 5 pages. Warm, vivid, gentle bedtime storytelling for ages 4–7. Keep each page's "text" to 2–3 crisp, warm sentences (~130–200 characters max) so custom books always have gorgeous book typography and zero overflow.
- Emotional arc: calm opening → joyful/curious discovery → worried or scared moment → brave turning point → cozy, sleepy bedtime ending. Use distinct moods across the 5 spreads and appropriate "time" ("day", "dusk", "night").
- NEVER place stars, crescent moons, or shooting stars on a "day" spread — only use stars and moons on "dusk" or "night" spreads!
- Keep the main hero (cast[0]) present on ALL 5 pages in the foreground (depth 0.78–0.88) so the child follows their hero on every spread.
- Plan 7 to 11 unique assets in total (cast + props, max 12). Reuse them across pages so the book feels cohesive.
- Populate EVERY page with 5 to 7 richly layered cards across three depth zones so every spread feels lush, deep, and alive:
  * Background scenery (depth 0.12–0.30): trees, castles, cottages, clouds, moon, stars, lighthouse, icebergs, rainbows.
  * Midground props & companions (depth 0.38–0.65): bridges, tables, boats, rockets, balloons, supporting friends, signposts, lanterns.
  * Foreground hero & framing touches (depth 0.74–0.92): main hero near 0.80–0.88, plus framing wildflowers, mushrooms, ferns, mossy rocks, butterflies, or lanterns.
- Spread horizontal "x" positions thoughtfully across 0.12–0.88 (keep grounded cards in the same depth band at least 0.18 apart) so characters and props frame each other cleanly without overlapping. Use optional "flip": true to face characters toward each other or mirror a repeated tree/prop, and optional "scale" (0.7–1.25) for variety.
- Never put part names, poses or colours in the JSON other than inside prompts and coverColor.

Catalog reuse & asset prompt rules (prompts go to a vector drawing model that draws ONE object per prompt):
- Reuse 75–90% of supporting scenery and secondary props verbatim from the Instant Asset Catalog (copy the exact "prompt" character-for-character and keep the matching "size"!) so spreads open fast; AND invent 1–2 bespoke brand-new prompts whenever the child's idea features a distinctive hero look or signature magical object (e.g., a shy baby dragon with tucked wings, a glowing starlight crystal lantern, a baking dragon, etc.) that deserves its own custom drawing!
- Any newly invented CAST member MUST be a complete full-body figure — NEVER a portrait, bust, headshot, or waist-up crop! Always include "full body standing head to toe, smiling face visible, storybook style, side view, isolated object" (or "front view" for symmetrical human figures), e.g. "a tiny shy emerald baby dragon with small golden wings and soft warm belly, full body standing head to toe, smiling face visible, storybook style, side view, isolated object". Avoid "big shiny eyes / chubby kit" on whiskered animals.
- Any newly invented PROP must name a SINGLE isolated object with NO background, NO sky, and NO ground plane ("in a forest", "on a hill", "under stars" are forbidden). End new props with "storybook style, flat vector, isolated object" (or "storybook style, side view, isolated object").
- For naturally pale or white subjects (snow, snowmen, clouds, sheep, ghosts, white rabbits, swans, polar bears, unicorns), NEVER describe flat pure white — always specify soft warm-cream, pale powder-blue, or silver-lavender shading (e.g. "soft warm-cream wool with gentle tan shading" or "crisp powder-blue shaded snow spheres") so vector parts stay crisp and visible against cream paper.
- Size classes: tiny (mushroom, frog, wildflowers, lantern, star, fairy, butterfly, songbird, squirrel), small (hero characters, cat, owl, snowman, sheep, treasure-chest, harp, campfire, fern-bush), medium (reindeer, cow, boat, rose-bush, cactus, coral-reef, dragon, unicorn, dinosaur, wooden-fence), large (bridge, biplane, sleigh, tea-table, rocket, hot-air-balloon, rainbow, giant-mushroom, streetlamp), huge (trees, cottage, castle, ice-palace, pirate-ship, beanstalk, lighthouse, baobab).`;

const CHARACTER_IDS = new Set([
  "little-prince", "desert-fox", "sheep-box", "alice", "white-rabbit", "cheshire-cat",
  "red-hood", "wolf", "snow-queen", "reindeer", "snowman", "peter-pan", "fairy",
  "jack", "cow", "golden-goose", "cinderella", "fairy-godmother", "pinocchio",
  "cricket", "geppetto", "whale", "grey-duckling", "white-swan", "yellow-duckling",
  "pip", "owl", "bramble", "lulu", "frog", "firefly", "penguin", "albatross",
  "ember", "chef-bear", "mouse", "bee", "kitten", "octopus", "turtle", "lion",
  "deer-fawn", "badger", "otter", "bear-cub",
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
  if (!res.ok) {
    const err = new Error(`Gemini HTTP ${res.status}: ${body.slice(0, 200).replace(/\s+/g, " ")}`);
    err.transient = res.status === 429 || res.status >= 500;
    throw err;
  }
  const text = (JSON.parse(body)?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") ?? "").trim();
  return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "").trim());
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * plan({starter, twist, world}) → {story, source: "starter"|"gemini"|"fallback", note?}
 * - {starter} only: the cached starter, no network.
 * - {twist} (optionally with a base starter and/or world palette): Gemini rewrites/plans; prompts of catalog/unchanged
 *   assets are reused verbatim so they hit the F13 cache. Without a key, or if Gemini fails, the closest starter is used.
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
    const example = all.pip || all.ember || all["little-prince"] || Object.values(all)[0];
    ask = `Write a brand-new, lush 5-page bedtime picture book for this idea from the child: "${twist}"${worldHint}\n` +
      `Pick the best matching world palette, coverColor, and tagline. Invent characters and story beats from the child's idea.\n` +
      `Reuse matching characters and scenery props from the Instant Asset Catalog below by copying their exact prompt verbatim ` +
      `(so 80–100% of drawings appear instantly, and at most 1–2 truly unique items need drawing). Stage 5–7 layered cards on every page.\n\n` +
      `Format example (structure and layering reference only):\n${JSON.stringify(example)}\n\n` +
      `Instant Asset Catalog (copy prompt EXACTLY when an asset fits):\n${catalogText}`;
  }
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return { story: validateStory(await gemini(ask, key), { normalize: true }), source: "gemini" }; }
    catch (e) {
      lastErr = e;
      if (e.transient || e.name === "TimeoutError" || /network|fetch failed/i.test(e.message || "")) {
        await sleep(1500 * (attempt + 1));
      } else if (attempt < 2) {
        ask += `\n\nYour previous answer was rejected: ${e.message.slice(0, 600)}\nReturn corrected JSON.`;
      }
    }
  }
  return { story: all[fallbackId], source: "fallback", note: `Gemini failed (${lastErr.message.slice(0, 160)}); using starter "${fallbackId}"` };
}
