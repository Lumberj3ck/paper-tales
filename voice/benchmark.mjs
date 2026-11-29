// Real latency benchmarks for Gradium Realtime WebSocket vs REST (TTS & ASR).
// Also saves voice/out/realtime-test.wav (verified Realtime TTS output) and voice/out/command-scarf.wav.
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { narrateRest, narrateStream, encodeWav, parseWavPcm } from "./tts.mjs";
import { openRealtimeASR, transcribeRest } from "./asr.mjs";
import { closeGradiumPools, asrPool } from "./ws-pool.mjs";

const OUT = fileURLToPath(new URL("./out/", import.meta.url));
mkdirSync(OUT, { recursive: true });

const STORY_LINE = "But the only way across was the wobbly bridge. It creaked and it swayed, and Pip's little paws froze.";
const COMMAND_LINE = "Make her scarf red and give her a crown.";

function downsample48to24(pcm48) {
  const n24 = Math.floor(pcm48.length / 4);
  const out = Buffer.alloc(n24 * 2);
  for (let i = 0; i < n24; i++) out.writeInt16LE(pcm48.readInt16LE(i * 4), i * 2);
  return out;
}

console.log("=== 1. TTS BENCHMARK (REST vs Realtime Cold vs Realtime Warm vs Cache) ===");

// A. REST POST (uncached)
const tRest0 = performance.now();
const restRes = await narrateRest(STORY_LINE, { voice: "abigail", mood: "scared", force: true });
const restTotalMs = Math.round(performance.now() - tRest0);
console.log(`TTS REST (uncached):          TTFA=${restTotalMs}ms  total=${restTotalMs}ms  bytes=${restRes.audio.length}`);

// B. Realtime WS cold (fresh socket, uncached)
closeGradiumPools();
const tCold0 = performance.now();
const coldStream = await narrateStream(STORY_LINE, { voice: "abigail", mood: "scared", force: true });
const coldTtfaMs = Math.round(performance.now() - tCold0);
const coldChunks = [];
for await (const c of coldStream.stream) coldChunks.push(c);
const coldTotalMs = Math.round(performance.now() - tCold0);
const coldWav = encodeWav(Buffer.concat(coldChunks), coldStream.sampleRate);
writeFileSync(`${OUT}realtime-test.wav`, coldWav);
console.log(`TTS Realtime WS (cold):       TTFA=${coldTtfaMs}ms  total=${coldTotalMs}ms  chunks=${coldChunks.length}  bytes=${coldWav.length}  (saved voice/out/realtime-test.wav)`);

// C. Realtime WS warm (reused multiplexed socket, uncached)
const tWarm0 = performance.now();
const warmStream = await narrateStream(STORY_LINE, { voice: "abigail", mood: "scared", force: true });
const warmTtfaMs = Math.round(performance.now() - tWarm0);
const warmChunks = [];
for await (const c of warmStream.stream) warmChunks.push(c);
const warmTotalMs = Math.round(performance.now() - tWarm0);
console.log(`TTS Realtime WS (warm):       TTFA=${warmTtfaMs}ms  total=${warmTotalMs}ms  chunks=${warmChunks.length}  bytes=${Buffer.concat(warmChunks).length + 44}`);

// D. Cache HIT (after streaming cached it)
await new Promise(r => setTimeout(r, 50));
const tCache0 = performance.now();
const cacheStream = await narrateStream(STORY_LINE, { voice: "abigail", mood: "scared" });
const cacheTtfaMs = Math.round(performance.now() - tCache0);
const cacheChunks = [];
for await (const c of cacheStream.stream) cacheChunks.push(c);
const cacheTotalMs = Math.round(performance.now() - tCache0);
console.log(`TTS Cache HIT (post-stream):  TTFA=${cacheTtfaMs}ms  total=${cacheTotalMs}ms  transport=${cacheStream.transport}  cached=${cacheStream.cached}`);

// Generate a crisp spoken command clip for ASR testing & browser live-stream demo
const cmdStream = await narrateStream(COMMAND_LINE, { voice: "abigail", mood: "brave", force: true });
const cmdChunks = [];
for await (const c of cmdStream.stream) cmdChunks.push(c);
const cmdPcm24 = downsample48to24(Buffer.concat(cmdChunks));
const cmdWav24 = encodeWav(cmdPcm24, 24000, 1, 16);
writeFileSync(`${OUT}command-scarf.wav`, cmdWav24);
const cmdDurS = +(cmdPcm24.length / (24000 * 2)).toFixed(2);
console.log(`\nSaved spoken command clip: voice/out/command-scarf.wav (24kHz mono, ${cmdDurS}s, ${cmdWav24.length}B)`);

console.log("\n=== 2. ASR BENCHMARK (REST vs Realtime Streaming with live partials) ===");

// A. REST ASR
const tAsrRest0 = performance.now();
const asrRest = await transcribeRest(cmdWav24, { contentType: "audio/wav", language: "en" });
const asrRestMs = Math.round(performance.now() - tAsrRest0);
console.log(`ASR REST (post-recording):    latency=${asrRestMs}ms  text="${asrRest.text}"`);

// B. Warm ASR WebSocket + paced live streaming (80ms real-time frames)
await asrPool.ensureOpen();
const partials = [];
const tAsrRt0 = performance.now();
let tStopSent = 0;
const session = await openRealtimeASR({
  language: "en",
  sampleRate: 24000,
  delayInFrames: 8,
  keywords: ["Pip", "scarf", "crown", "hat", "flower", "night", "red"],
  onText(ev) {
    partials.push({ tMs: ev.tMs, segment: ev.segment, text: ev.text });
  },
});
const readyInfo = await session.ready;
const chunkBytes = 1920 * 2; // 80ms @ 24kHz 16-bit mono
for (let off = 0; off < cmdPcm24.length; off += chunkBytes) {
  session.sendAudio(cmdPcm24.subarray(off, off + chunkBytes));
  await new Promise(r => setTimeout(r, 80));
}
tStopSent = Math.round(performance.now() - tAsrRt0);
session.end();
const asrRt = await session.done;
const postStopMs = asrRt.totalMs - tStopSent;
console.log(`ASR Realtime WS (warm live):  ready=${readyInfo.tReadyMs}ms  firstPartial=${asrRt.tFirstTextMs}ms  speechEnded=${tStopSent}ms  postStop=${postStopMs}ms  total=${asrRt.totalMs}ms`);
console.log(`  final text: "${asrRt.text}"`);
console.log(`  live partials (${partials.length}):`, partials.map(p => `[${p.tMs}ms] "${p.text}"`).join(" -> "));

closeGradiumPools();
