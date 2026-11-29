// Minimally rewrite a storybook page's text to mention a newly attached accessory.
// Uses Gemini REST (JSON mode) via loadEnv(), with a gentle storybook template fallback.
import { fileURLToPath } from "node:url";
import { loadEnv } from "../pipeline/f13.mjs";

const SYSTEM = `You are a gentle children's bedtime storybook editor.
A child just added an accessory to a character in an existing book page.
Return ONLY JSON: {"text": "..."}.
Rules:
- Keep almost the entire original page text VERBATIM.
- Make ONLY ONE minimal change: either weave a 3-6 word mention into ONE existing sentence, OR add ONE very short storybook sentence (max 9 words) mentioning the accessory.
- Keep the exact warm bedtime tone, punctuation style, and character name/pronouns.
- Do not change the plot, remove sentences, or add explanations.`;

const CAP = s => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function fallbackMention(pageText, { character = "Pip", accessory = "crown", pronoun = "her" } = {}) {
  const base = String(pageText || "").trim();
  const acc = String(accessory || "crown").trim();
  const p = String(pronoun || "her").trim().toLowerCase();
  const Poss = CAP(p);
  const low = acc.toLowerCase();

  let add;
  if (/crown/.test(low)) add = `${Poss} little golden crown glinted softly.`;
  else if (/hat/.test(low)) add = `${Poss} little straw hat sat snugly on ${p} head.`;
  else if (/flower|daisy|blossom/.test(low)) add = `A little pink flower bobbed neatly behind ${p} ear.`;
  else add = `${character} wore ${p} new ${acc} proudly.`;

  if (!base) return add;
  return /[.!?]["”’']?$/.test(base) ? `${base} ${add}` : `${base}. ${add}`;
}

async function askGemini(pageText, { character, accessory, pronoun }, key) {
  const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const prompt = `Character: ${character} (possessive pronoun: ${pronoun})
Accessory added: ${accessory}
Original page text:
${pageText}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.4 },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${body.slice(0, 160).replace(/\s+/g, " ")}`);
  const raw = JSON.parse(body)?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") ?? "";
  const parsed = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  const out = typeof parsed?.text === "string" ? parsed.text.trim() : "";
  if (!out || out.length > pageText.length + 140 || out.length < pageText.length * 0.6) {
    throw new Error("Gemini rewrite out of bounds");
  }
  return out;
}

/**
 * Minimally rewrite pageText to mention an accessory on a character.
 * @param {string} pageText
 * @param {{ character?: string, accessory?: string, pronoun?: string }} [info]
 * @returns {Promise<string>} rewritten page text (never throws; falls back to template)
 */
export async function mentionAccessory(pageText, { character = "Pip", accessory = "crown", pronoun = "her" } = {}) {
  const env = loadEnv();
  const key = env.GEMINI_API_KEY || env.GOOGLE_AI_STUDIO;
  if (!key) return fallbackMention(pageText, { character, accessory, pronoun });
  try {
    return await askGemini(pageText, { character, accessory, pronoun }, key);
  } catch {
    return fallbackMention(pageText, { character, accessory, pronoun });
  }
}

// Quick CLI test: node night/mention.mjs [crown|hat|flower]
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const acc = process.argv[2] || "crown";
  const sample = `Pip had never crossed the river before. The bridge swayed, the water whispered, and her paws would not move. "One plank," said the wind. "Then another."`;
  const env = loadEnv();
  const key = env.GEMINI_API_KEY || env.GOOGLE_AI_STUDIO;
  let source = "fallback", out;
  if (key) {
    try { out = await askGemini(sample, { character: "Pip", accessory: acc, pronoun: "her" }, key); source = "gemini"; }
    catch (e) { console.error("gemini error:", e.message); out = fallbackMention(sample, { character: "Pip", accessory: acc, pronoun: "her" }); }
  } else {
    out = fallbackMention(sample, { character: "Pip", accessory: acc, pronoun: "her" });
  }
  console.log(`[${source}] (${acc}):\n${out}`);
}
