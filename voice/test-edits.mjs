// Test suite for voice/edits.mjs: unit tests for validateOps + 14 live Gemini utterances on real Pip parts.
import { readFileSync } from "node:fs";
import { hashPrompt, readCached } from "../pipeline/f13.mjs";
import { parts as extractParts } from "../pipeline/parts.mjs";
import { voiceToOps, validateOps, sameThing } from "./edits.mjs";

const story = JSON.parse(readFileSync(new URL("../pipeline/starters/pip.json", import.meta.url), "utf8"));
const realParts = {};
for (const a of [...story.cast, ...story.props]) {
  const svg = await readCached(hashPrompt(a.prompt));
  realParts[a.id] = svg ? extractParts(svg).map(p => p.name) : [];
}

// Helper: rough RGB check for colour family (keeps test honest without forcing one magic hex)
function rgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
const colorCheck = {
  red:    h => { const [r, g, b] = rgb(h); return r > 120 && r > g + 35 && r > b + 35; },
  blue:   h => { const [r, g, b] = rgb(h); return b > 100 && b > r + 20; },
  green:  h => { const [r, g, b] = rgb(h); return g > 90 && g >= r && g >= b; },
  purple: h => { const [r, g, b] = rgb(h); return r > 70 && b > 90 && b > g && r > g; },
  gold:   h => { const [r, g, b] = rgb(h); return r > 160 && g > 120 && r > b + 40; },
  orange: h => { const [r, g, b] = rgb(h); return r > 160 && g > 60 && g < r && b < 110; },
  white:  h => { const [r, g, b] = rgb(h); return r > 200 && g > 200 && b > 200; },
};

// 1. Offline validator/repair unit tests
console.log("=== Offline validateOps unit tests ===");
const vCheck = validateOps([
  { op: "recolor", asset: "fox", part: "scarf", color: "red" },          // repair fox->pip, red->#hex
  { op: "recolor", asset: "mushrooms", part: "caps", color: "#804" },    // repair caps->cap, #804->#880044
  { op: "recolor", asset: "pip", part: "wings", color: "#ff00ff" },      // REJECT: no wings on pip
  { op: "attach", asset: "pip", anchor: "top of head", accessory: "tiara" }, // repair -> head, crown
  { op: "attach", asset: "pip", anchor: "head", accessory: "spaceship" },    // REJECT
  { op: "mood", palette: "bedtime" },                                    // repair -> night
  { op: "delete", asset: "pip" },                                        // REJECT unknown op
], { story, parts: realParts });
const vPass = vCheck.ops.length === 4 && vCheck.rejected.length === 3
  && vCheck.ops[0].asset === "pip" && vCheck.ops[0].part === "scarf" && /^#[0-9a-f]{6}$/.test(vCheck.ops[0].color)
  && vCheck.ops[1].part === "cap" && vCheck.ops[1].color === "#880044"
  && vCheck.ops[2].anchor === "head" && vCheck.ops[2].accessory === "crown"
  && vCheck.ops[3].palette === "night";
console.log(vPass ? "PASS" : "FAIL", "validateOps:", vCheck.ops.length, "kept,", vCheck.rejected.length, "rejected");
if (!vPass) console.log(JSON.stringify(vCheck, null, 2));

// 2. Live Gemini utterance tests
const CASES = [
  {
    utterance: "make her scarf red",
    check: ops => ops.some(o => o.op === "recolor" && o.asset === "pip" && o.part === "scarf" && colorCheck.red(o.color)),
  },
  {
    utterance: "give her a crown",
    check: ops => ops.some(o => o.op === "attach" && o.asset === "pip" && o.anchor === "head" && o.accessory === "crown"),
  },
  {
    utterance: "make it night",
    check: ops => ops.some(o => o.op === "mood" && o.palette === "night"),
  },
  {
    utterance: "switch it back to sunny daytime",
    check: ops => ops.some(o => o.op === "mood" && o.palette === "day"),
  },
  {
    utterance: "put a flower on the owl's head",
    check: ops => ops.some(o => o.op === "attach" && o.asset === "owl" && o.anchor === "head" && o.accessory === "flower"),
  },
  {
    utterance: "give Pip a cozy little hat",
    check: ops => ops.some(o => o.op === "attach" && o.asset === "pip" && o.anchor === "head" && o.accessory === "hat"),
  },
  {
    utterance: "paint the mushroom caps purple",
    check: ops => ops.some(o => o.op === "recolor" && o.asset === "mushrooms" && sameThing("cap", o.part) && colorCheck.purple(o.color)),
  },
  {
    utterance: "make the bridge handrail golden",
    check: ops => ops.some(o => o.op === "recolor" && o.asset === "bridge" && o.part === "handrail" && colorCheck.gold(o.color)),
  },
  {
    utterance: "color the fox's tail blue",
    check: ops => ops.some(o => o.op === "recolor" && o.asset === "pip" && o.part === "tail" && colorCheck.blue(o.color)),
  },
  {
    utterance: "make her scarf green and give her a crown",
    check: ops =>
      ops.some(o => o.op === "recolor" && o.asset === "pip" && o.part === "scarf" && colorCheck.green(o.color)) &&
      ops.some(o => o.op === "attach" && o.asset === "pip" && o.anchor === "head" && o.accessory === "crown"),
  },
  {
    utterance: "make the fir tree branches snowy white",
    check: ops => ops.some(o => o.op === "recolor" && o.asset === "fir" && o.part === "branch" && colorCheck.white(o.color)),
  },
  {
    utterance: "turn the owl's beak bright orange",
    check: ops => ops.some(o => o.op === "recolor" && o.asset === "owl" && o.part === "beak" && colorCheck.orange(o.color)),
  },
  {
    utterance: "give Pip a giant laser spaceship",
    check: ops => ops.length === 0,
  },
  {
    utterance: "color Pip's wings bright pink",
    check: ops => ops.length === 0,
  },
];

console.log(`\n=== Live Gemini voiceToOps tests (${CASES.length} utterances) ===`);
let passed = 0;
for (let i = 0; i < CASES.length; i++) {
  const c = CASES[i];
  const t0 = Date.now();
  try {
    const ops = await voiceToOps(c.utterance, { story, parts: realParts });
    // Also verify every recolor op strictly hits at least one real part via sameThing
    const validReal = ops.every(o =>
      o.op !== "recolor" || (realParts[o.asset] && realParts[o.asset].some(p => sameThing(p, o.part)))
    );
    const ok = validReal && c.check(ops);
    if (ok) passed++;
    console.log(`[${ok ? "PASS" : "FAIL"}] #${String(i + 1).padStart(2, "0")} (${Date.now() - t0}ms) "${c.utterance}" -> ${JSON.stringify(ops)}`);
  } catch (e) {
    console.log(`[ERR ] #${String(i + 1).padStart(2, "0")} "${c.utterance}" -> ${e.message}`);
  }
}
console.log(`\nResult: ${passed}/${CASES.length} passed (${Math.round(100 * passed / CASES.length)}%)`);
if (!vPass || passed < CASES.length) process.exitCode = 1;
