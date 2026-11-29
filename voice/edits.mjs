// Voice utterance → validated Paper Tales edit ops via Gemini REST JSON mode.
// Strictly validates and repairs every op against the REAL asset part lists; never invents parts.
import { loadEnv } from "../pipeline/f13.mjs";

export const ACCESSORIES = ["crown", "hat", "flower"];
export const PALETTES = ["day", "night"];

// Warm storybook colour map (aligned with book/book.js SWATCHES) for repairing named colours if Gemini emits one.
const NAMED_COLORS = {
  red: "#b83a2d", crimson: "#a32828", scarlet: "#c43428", ruby: "#a82436",
  orange: "#d97732", rust: "#b6572b", amber: "#d99230",
  yellow: "#e2b842", gold: "#dcaa45", golden: "#dcaa45",
  green: "#5c8a47", emerald: "#387a52", forest: "#2f4b3c", sage: "#7f9a5c", lime: "#8ab84b",
  teal: "#3d7a7a", turquoise: "#4a9aa0", cyan: "#5ba4b5",
  blue: "#41687a", sky: "#6f9fb0", navy: "#29415c", royal: "#355c9b", indigo: "#464b8c",
  purple: "#7d5596", violet: "#8f63a8", lavender: "#a88ec2", magenta: "#a8447a",
  pink: "#d97e8a", rose: "#c96a7a", coral: "#d96b59", peach: "#e3a49a",
  brown: "#7a5236", tan: "#c29b70", beige: "#d8c39e",
  white: "#fbf4e2", cream: "#f4e8cd", ivory: "#faf2e0",
  grey: "#8a8680", gray: "#8a8680", silver: "#b8bcc0",
  black: "#2b2420", charcoal: "#3b3532",
};

const ACCESSORY_ALIASES = {
  crown: "crown", tiara: "crown", diadem: "crown", coronet: "crown",
  hat: "hat", cap: "hat", beanie: "hat", beret: "hat", bonnet: "hat", hood: "hat",
  flower: "flower", blossom: "flower", daisy: "flower", rose: "flower", bow: "flower",
};

const PALETTE_ALIASES = {
  day: "day", daytime: "day", morning: "day", sunny: "day", sunlight: "day", bright: "day", light: "day",
  night: "night", nighttime: "night", dark: "night", evening: "night", midnight: "night", starry: "night", bedtime: "night",
};

/** Same matching semantics as book/book.js: exact name or "<prefix> " prefix. */
export const sameThing = (part, name) => part === name || part.startsWith(name + " ");

/** Normalize {assetId: string[] | {name:string}[]} → {assetId: string[]}. */
export function normalizeParts(parts = {}) {
  const out = {};
  for (const [id, list] of Object.entries(parts || {})) {
    if (!Array.isArray(list)) continue;
    const names = list.map(p => (typeof p === "string" ? p : p?.name)).filter(x => typeof x === "string" && x.trim()).map(x => x.trim());
    out[id] = [...new Set(names)];
  }
  return out;
}

function normalizeColor(c) {
  if (typeof c !== "string") return null;
  const s = c.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  if (NAMED_COLORS[s]) return NAMED_COLORS[s];
  // Handle "bright red" / "dark blue" by checking last word
  const last = s.split(/\s+/).pop();
  return NAMED_COLORS[last] || null;
}

function resolveAsset(rawAsset, partMap, story) {
  const ids = Object.keys(partMap);
  if (!ids.length) return null;
  if (typeof rawAsset === "string") {
    const a = rawAsset.trim().toLowerCase();
    const exact = ids.find(id => id.toLowerCase() === a);
    if (exact) return exact;
    // Match against cast/prop prompt nouns (e.g. "fox" → "pip", "tree" → "fir")
    const all = [...(story?.cast || []), ...(story?.props || [])];
    const byPrompt = all.filter(x => ids.includes(x.id) && new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(x.prompt || ""));
    if (byPrompt.length === 1) return byPrompt[0].id;
  }
  return null;
}

function resolvePart(rawPart, realParts) {
  if (typeof rawPart !== "string" || !realParts?.length) return null;
  const target = rawPart.trim().toLowerCase();
  if (!target) return null;

  // 1. Exact match or valid prefix match (case-insensitive)
  const lower = realParts.map(p => p.toLowerCase());
  const exactIdx = lower.indexOf(target);
  if (exactIdx !== -1) return realParts[exactIdx];
  if (lower.some(p => sameThing(p, target))) {
    // Return exact prefix with canonical casing from first matching part
    const first = realParts[lower.findIndex(p => sameThing(p, target))];
    return first.slice(0, target.length);
  }

  // 2. De-pluralize simple plurals ("caps" → "cap", "branches" → "branch", "wings" → "wing")
  const singulars = [];
  if (target.endsWith("ies") && target.length > 4) singulars.push(target.slice(0, -3) + "y");
  if (target.endsWith("es") && target.length > 3) singulars.push(target.slice(0, -2));
  if (target.endsWith("s") && target.length > 2) singulars.push(target.slice(0, -1));
  for (const s of singulars) {
    const idx = lower.indexOf(s);
    if (idx !== -1) return realParts[idx];
    if (lower.some(p => sameThing(p, s))) {
      const first = realParts[lower.findIndex(p => sameThing(p, s))];
      return first.slice(0, s.length);
    }
  }

  // 3. Unambiguous whole-word substring match (e.g. "plank" → "walkway plank", "disc" → "facial disc")
  const re = new RegExp(`\\b${target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
  const hits = realParts.filter(p => re.test(p.toLowerCase()));
  if (hits.length === 1) return hits[0];

  return null;
}

/**
 * Strictly validate and repair candidate ops against real parts & story.
 * Returns { ops: validOps[], rejected: { raw, reason }[] }.
 */
export function validateOps(rawOps, { story = null, parts = {} } = {}) {
  const partMap = normalizeParts(parts);
  const list = Array.isArray(rawOps) ? rawOps : Array.isArray(rawOps?.ops) ? rawOps.ops : [];
  const ops = [], rejected = [], seen = new Set();

  for (const item of list) {
    if (!item || typeof item !== "object") { rejected.push({ raw: item, reason: "not an object" }); continue; }
    const op = String(item.op || "").trim().toLowerCase();

    if (op === "recolor") {
      const asset = resolveAsset(item.asset, partMap, story);
      if (!asset) { rejected.push({ raw: item, reason: `unknown asset "${item.asset}"` }); continue; }
      const part = resolvePart(item.part, partMap[asset]);
      if (!part) { rejected.push({ raw: item, reason: `part "${item.part}" not in ${asset}` }); continue; }
      const color = normalizeColor(item.color);
      if (!color) { rejected.push({ raw: item, reason: `invalid color "${item.color}"` }); continue; }
      const key = `recolor|${asset}|${part}|${color}`;
      if (!seen.has(key)) { seen.add(key); ops.push({ op: "recolor", asset, part, color }); }
      continue;
    }

    if (op === "attach") {
      const asset = resolveAsset(item.asset, partMap, story);
      if (!asset) { rejected.push({ raw: item, reason: `unknown asset "${item.asset}"` }); continue; }
      const rawAcc = String(item.accessory || "").trim().toLowerCase();
      const accessory = ACCESSORY_ALIASES[rawAcc] || ACCESSORY_ALIASES[rawAcc.split(/\s+/).pop()] || null;
      if (!accessory) { rejected.push({ raw: item, reason: `unsupported accessory "${item.accessory}"` }); continue; }
      let anchor = resolvePart(item.anchor || "head", partMap[asset]);
      if (!anchor && partMap[asset].includes("head")) anchor = "head";
      if (!anchor) { rejected.push({ raw: item, reason: `anchor "${item.anchor}" not in ${asset}` }); continue; }
      const key = `attach|${asset}|${anchor}|${accessory}`;
      if (!seen.has(key)) { seen.add(key); ops.push({ op: "attach", asset, anchor, accessory }); }
      continue;
    }

    if (op === "mood") {
      const rawPal = String(item.palette || "").trim().toLowerCase();
      const palette = PALETTE_ALIASES[rawPal] || null;
      if (!palette) { rejected.push({ raw: item, reason: `invalid palette "${item.palette}"` }); continue; }
      const key = `mood|${palette}`;
      if (!seen.has(key)) { seen.add(key); ops.push({ op: "mood", palette }); }
      continue;
    }

    rejected.push({ raw: item, reason: `unknown op "${item.op}"` });
  }

  return { ops, rejected };
}

const SYSTEM_PROMPT = `You convert a child's spoken edit request for a "Paper Tales" pop-up storybook into JSON edit ops.
Output ONLY JSON with this exact shape: {"ops": [...]}

Allowed op types (NO other op types):
1. {"op": "recolor", "asset": "<assetId>", "part": "<exact part name or exact space-delimited prefix>", "color": "#rrggbb"}
   - Pick warm, rich storybook hex colours (e.g. red #c43428, blue #4678a8, purple #7d5596, gold #dcaa45, green #5c8a47, pink #d97e8a, orange #d97732, yellow #e2b842).
   - "part" MUST be taken verbatim from that asset's real part list (or be a prefix matching parts via exact match or "<prefix> ", e.g. "bag" matches "bag", "bag strap", "bag base").
   - If the child mentions a multi-part feature (e.g. "ears" -> "ear rim" and "inner ear", or "satchel"/"bag" -> "bag" and "flap"), emit a recolor op for each relevant real part.
   - NEVER invent a part name that does not exist on that asset. If the requested part does not exist on that asset (e.g. "wings" on a fox), omit that op.
2. {"op": "attach", "asset": "<assetId>", "anchor": "head", "accessory": "crown" | "hat" | "flower"}
   - Only "crown", "hat", or "flower" are supported accessories. Never emit attach for other items (like swords, wings, glasses, spaceships).
   - "anchor" must exist in that asset's real part list (normally "head").
3. {"op": "mood", "palette": "day" | "night"}
   - For requests about night, evening, dark, starry sky, bedtime → "night".
   - For requests about day, morning, sunshine, bright, daytime → "day".

Pronoun resolution:
- "her", "she", "him", "he", "the hero" refer to the main cast character (the first cast entry in the story, e.g. Pip the fox).
- If the request asks for something impossible, unsupported, or unrelated to any real asset/part/accessory/mood, return {"ops": []}.`;

async function callGemini(promptText, key) {
  const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: promptText }] }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.1,
        thinkingConfig: { thinkingBudget: 0 },
      },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const body = await res.text();
  if (!res.ok) throw Object.assign(new Error(`Gemini HTTP ${res.status}: ${body.slice(0, 200).replace(/\s+/g, " ")}`), { status: 502 });
  const parts = JSON.parse(body)?.candidates?.[0]?.content?.parts || [];
  const text = parts.filter(p => p.text && !p.thought).map(p => p.text).join("");
  return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
}

/**
 * Convert a spoken/typed utterance into strictly validated Paper Tales edit ops.
 * @param {string} utterance
 * @param {{ story?: object, parts: Record<string, string[] | {name:string}[]> }} ctx
 * @returns {Promise<Array<object>>} validated ops array
 */
export async function voiceToOps(utterance, { story = null, parts = {} } = {}) {
  utterance = String(utterance ?? "").trim();
  if (!utterance) return [];
  const partMap = normalizeParts(parts);
  if (!Object.keys(partMap).length) return [];

  const key = loadEnv().GEMINI_API_KEY;
  if (!key) throw Object.assign(new Error("GEMINI_API_KEY / GOOGLE_AI_STUDIO missing"), { status: 503 });

  const storySummary = story ? {
    title: story.title,
    cast: (story.cast || []).map(c => ({ id: c.id, prompt: c.prompt })),
    props: (story.props || []).map(p => ({ id: p.id, prompt: p.prompt })),
  } : null;

  const userPrompt = [
    storySummary ? `Story context:\n${JSON.stringify(storySummary)}` : null,
    `Real asset parts (ONLY use these exact asset IDs and part names):\n${JSON.stringify(partMap)}`,
    `Child's utterance: "${utterance}"`,
  ].filter(Boolean).join("\n\n");

  const raw = await callGemini(userPrompt, key);
  const { ops } = validateOps(raw, { story, parts: partMap });
  return ops;
}
