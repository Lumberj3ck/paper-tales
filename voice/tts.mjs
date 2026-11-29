// Gradium TTS narration: Realtime WebSocket primary (wss://api.gradium.ai/api/speech/tts),
// disk cache in ./cache/, and REST POST fallback (https://api.gradium.ai/api/speech/tts).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { readFile, writeFile, rename } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { ttsPool, gradiumToken } from "./ws-pool.mjs";

export const CACHE_DIR = fileURLToPath(new URL("./cache/", import.meta.url));
const TTS_REST_URL = "https://api.gradium.ai/api/speech/tts";
const TIMEOUT_MS = 30_000;
const DEFAULT_SAMPLE_RATE = 48_000;

export const VOICES = {
  abigail: { id: "KRo-uwfno-KcEgBM", name: "Abigail", accent: "en-US", note: "warm, airy storyteller with magic and empathy" },
  lydia:   { id: "So1JQqkLvBzUhTIP", name: "Lydia",   accent: "en-GB", note: "flagship British, crisp, gently sincere, unhurried" },
  haley:   { id: "aq7ltaIQ6ZJUY0jR", name: "Haley",   accent: "en-GB", note: "warm British voice suited to storytelling" },
  austin:  { id: "-0MuXG9RcCsuSVtb", name: "Austin",  accent: "en-US", note: "warm mature gentle-grandfather storyteller" },
};
export const DEFAULT_VOICE = "abigail";

// Gradium json_config tuning per story mood: padding_bonus (-2 faster .. +4 slower), temp (0..1.4)
export const MOOD_CONFIG = {
  calm:   { padding_bonus: 0.35, temp: 0.65 },
  happy:  { padding_bonus: -0.25, temp: 0.85 },
  scared: { padding_bonus: 0.65, temp: 0.75 },
  brave:  { padding_bonus: 0.0,  temp: 0.70 },
  sleepy: { padding_bonus: 1.25, temp: 0.55 },
};

const FORMAT_MIME = { wav: "audio/wav", opus: "audio/ogg" };
const inFlight = new Map();

export function resolveVoice(voice) {
  if (!voice) return VOICES[DEFAULT_VOICE].id;
  const v = VOICES[String(voice).toLowerCase()];
  return v ? v.id : String(voice);
}

export function cacheKey(text, voiceId, mood = "", format = "wav") {
  const base = mood ? `${text.trim()}|${voiceId}|${mood}|${format}` : `${text.trim()}|${voiceId}|${format}`;
  return createHash("sha256").update(base).digest("hex");
}

export function warmupTTS() {
  ttsPool.warmup();
}

async function atomicWrite(path, buf) {
  mkdirSync(CACHE_DIR, { recursive: true });
  const tmp = `${path}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  await writeFile(tmp, buf);
  await rename(tmp, path);
}

/** Build a 44-byte RIFF/WAVE header for signed PCM. Pass dataBytes=0xffffffff for indeterminate streaming WAV. */
export function encodeWavHeader(dataBytes, sampleRate = DEFAULT_SAMPLE_RATE, channels = 1, bitDepth = 16) {
  const hdr = Buffer.alloc(44);
  const blockAlign = channels * (bitDepth / 8);
  const byteRate = sampleRate * blockAlign;
  const riffSize = dataBytes === 0xffffffff ? 0xffffffff : 36 + dataBytes;
  hdr.write("RIFF", 0, "ascii");
  hdr.writeUInt32LE(riffSize >>> 0, 4);
  hdr.write("WAVE", 8, "ascii");
  hdr.write("fmt ", 12, "ascii");
  hdr.writeUInt32LE(16, 16);
  hdr.writeUInt16LE(1, 20); // PCM
  hdr.writeUInt16LE(channels, 22);
  hdr.writeUInt32LE(sampleRate, 24);
  hdr.writeUInt32LE(byteRate, 28);
  hdr.writeUInt16LE(blockAlign, 32);
  hdr.writeUInt16LE(bitDepth, 34);
  hdr.write("data", 36, "ascii");
  hdr.writeUInt32LE(dataBytes >>> 0, 40);
  return hdr;
}

export function encodeWav(pcmBuf, sampleRate = DEFAULT_SAMPLE_RATE, channels = 1, bitDepth = 16) {
  return Buffer.concat([encodeWavHeader(pcmBuf.length, sampleRate, channels, bitDepth), pcmBuf]);
}

/** Parse a RIFF/WAVE buffer into { sampleRate, channels, bitDepth, pcm }. */
export function parseWavPcm(wavBuf) {
  if (!Buffer.isBuffer(wavBuf) || wavBuf.length < 44 || wavBuf.toString("ascii", 0, 4) !== "RIFF") {
    throw Object.assign(new Error("invalid WAV buffer"), { status: 502 });
  }
  let sampleRate = DEFAULT_SAMPLE_RATE, channels = 1, bitDepth = 16;
  let off = 12;
  while (off + 8 <= wavBuf.length) {
    const id = wavBuf.toString("ascii", off, off + 4);
    const size = wavBuf.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === "fmt " && body + 16 <= wavBuf.length) {
      channels = wavBuf.readUInt16LE(body + 2);
      sampleRate = wavBuf.readUInt32LE(body + 4);
      bitDepth = wavBuf.readUInt16LE(body + 14);
    } else if (id === "data") {
      const end = size === 0xffffffff ? wavBuf.length : Math.min(wavBuf.length, body + size);
      return { sampleRate, channels, bitDepth, pcm: wavBuf.subarray(body, end) };
    }
    off = body + size + (size & 1);
  }
  return { sampleRate, channels, bitDepth, pcm: wavBuf.subarray(44) };
}

function normalizeInput(text, { voice = DEFAULT_VOICE, mood = "calm", format = "wav" } = {}) {
  text = String(text ?? "").trim();
  if (!text) throw Object.assign(new Error("text is required"), { status: 400 });
  if (text.length > 2000) throw Object.assign(new Error("text too long (max 2000 chars)"), { status: 400 });
  const fmt = FORMAT_MIME[format] ? format : "wav";
  const mime = FORMAT_MIME[fmt];
  const voiceId = resolveVoice(voice);
  const moodKey = MOOD_CONFIG[mood] ? mood : "calm";
  const key = cacheKey(text, voiceId, moodKey, fmt);
  const ext = fmt === "opus" ? "ogg" : "wav";
  const file = `${CACHE_DIR}${key}.${ext}`;
  return { text, fmt, mime, voiceId, moodKey, key, file };
}

/**
 * Fallback: synthesize narration via Gradium REST POST endpoint.
 */
export async function narrateRest(text, { voice = DEFAULT_VOICE, mood = "calm", format = "wav", force = false } = {}) {
  const { text: clean, fmt, mime, voiceId, moodKey, key, file } = normalizeInput(text, { voice, mood, format });
  if (!force && existsSync(file)) {
    return { audio: await readFile(file), mime, cached: true, transport: "cache", voiceId, mood: moodKey, key };
  }

  const token = gradiumToken();
  const res = await fetch(TTS_REST_URL, {
    method: "POST",
    headers: { "x-api-key": token, "Content-Type": "application/json" },
    body: JSON.stringify({
      text: clean,
      voice_id: voiceId,
      output_format: fmt,
      only_audio: true,
      json_config: MOOD_CONFIG[moodKey],
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  const audio = Buffer.from(await res.arrayBuffer());
  if (!res.ok) {
    const msg = audio.toString("utf8").slice(0, 200).replace(/\s+/g, " ");
    throw Object.assign(new Error(`Gradium TTS REST HTTP ${res.status}: ${msg}`), { status: res.status === 401 ? 502 : res.status });
  }
  if (audio.length < 64) throw Object.assign(new Error("Gradium TTS REST returned empty audio"), { status: 502 });

  await atomicWrite(file, audio);
  return { audio, mime, cached: false, transport: "rest", voiceId, mood: moodKey, key };
}

/**
 * Open a low-level Gradium Realtime WebSocket TTS stream (raw chunks of outputFormat: "pcm" | "opus").
 * Returns { sampleRate, firstChunk, ttfaMs, stream: AsyncGenerator<Buffer>, cancel }.
 */
async function openRealtimeStream(text, { voiceId, moodKey, outputFormat = "pcm", signal, onWord, attempt = 0 }) {
  const t0 = performance.now();
  const queue = [];
  let waiter = null;
  let done = false;
  let errObj = null;
  let sampleRate = DEFAULT_SAMPLE_RATE;
  let gotAudio = false;
  let handle = null;
  let timer = null;

  const wake = () => { if (waiter) { const fn = waiter; waiter = null; fn(); } };
  const finish = err => {
    if (done) return;
    done = true;
    if (err) errObj = err;
    if (timer) { clearTimeout(timer); timer = null; }
    handle?.release();
    wake();
  };

  timer = setTimeout(() => finish(Object.assign(new Error("Gradium TTS realtime timeout"), { status: 504 })), TIMEOUT_MS);
  const onAbort = () => finish(Object.assign(new Error("aborted"), { name: "AbortError", status: 499 }));
  signal?.addEventListener("abort", onAbort, { once: true });

  handle = await ttsPool.openRequest(
    {
      model_name: "default",
      voice_id: voiceId,
      output_format: outputFormat,
      json_config: MOOD_CONFIG[moodKey],
    },
    {
      onMessage(msg) {
        if (msg.type === "ready") {
          if (Number.isFinite(msg.sample_rate)) sampleRate = msg.sample_rate;
        } else if (msg.type === "audio" && typeof msg.audio === "string") {
          const buf = Buffer.from(msg.audio, "base64");
          if (buf.length) {
            gotAudio = true;
            queue.push(buf);
            wake();
          }
        } else if (msg.type === "text" && onWord) {
          onWord({ text: msg.text, start_s: msg.start_s, stop_s: msg.stop_s });
        } else if (msg.type === "end_of_stream") {
          finish(null);
        } else if (msg.type === "error") {
          finish(Object.assign(new Error(`Gradium TTS WS error: ${msg.message || JSON.stringify(msg)}`), { status: 502 }));
        }
      },
      onError(err) { finish(err); },
    }
  );

  try {
    handle.send({ type: "text", text });
    handle.send({ type: "end_of_stream" });
  } catch (err) {
    finish(err);
  }

  const nextItem = async () => {
    while (!queue.length && !done) await new Promise(r => { waiter = r; });
    if (queue.length) return { value: queue.shift(), done: false };
    if (errObj) throw errObj;
    return { value: undefined, done: true };
  };

  // Await first chunk so callers know transport/sampleRate before sending HTTP headers,
  // and so stale-socket retries or REST fallback happen seamlessly before any bytes are flushed.
  let first;
  try {
    first = await nextItem();
  } catch (err) {
    signal?.removeEventListener("abort", onAbort);
    if (!gotAudio && handle.reused && attempt === 0 && err.name !== "AbortError") {
      return openRealtimeStream(text, { voiceId, moodKey, outputFormat, signal, onWord, attempt: 1 });
    }
    throw err;
  }

  if (first.done || !first.value) {
    signal?.removeEventListener("abort", onAbort);
    throw Object.assign(new Error("Gradium TTS WS returned empty audio"), { status: 502 });
  }

  const ttfaMs = Math.round(performance.now() - t0);
  async function* gen() {
    try {
      yield first.value;
      while (true) {
        const item = await nextItem();
        if (item.done) break;
        yield item.value;
      }
    } finally {
      signal?.removeEventListener("abort", onAbort);
      finish(null);
    }
  }

  return { sampleRate, ttfaMs, stream: gen() };
}

/**
 * Primary streaming narration API.
 * Yields raw 16-bit signed LE mono PCM chunks (48kHz) immediately as Gradium Realtime WS generates them,
 * and saves the full WAV to voice/cache/ when complete so subsequent plays are instant cache hits.
 * Automatically falls back to REST POST if Realtime WS fails before the first chunk.
 */
export async function narrateStream(text, { voice = DEFAULT_VOICE, mood = "calm", force = false, signal, onWord } = {}) {
  const { text: clean, voiceId, moodKey, key, file } = normalizeInput(text, { voice, mood, format: "wav" });
  const t0 = performance.now();

  if (!force && existsSync(file)) {
    const wav = await readFile(file);
    const { sampleRate, channels, bitDepth, pcm } = parseWavPcm(wav);
    const ttfaMs = Math.round(performance.now() - t0);
    async function* cachedGen() { yield pcm; }
    return { sampleRate, channels, bitDepth, cached: true, transport: "cache", voiceId, mood: moodKey, key, ttfaMs, stream: cachedGen() };
  }

  try {
    const rt = await openRealtimeStream(clean, { voiceId, moodKey, outputFormat: "pcm", signal, onWord });
    const chunks = [];
    async function* cachingGen() {
      let completed = false;
      try {
        for await (const chunk of rt.stream) {
          chunks.push(chunk);
          yield chunk;
        }
        completed = !signal?.aborted;
      } finally {
        if (completed && chunks.length) {
          const wav = encodeWav(Buffer.concat(chunks), rt.sampleRate, 1, 16);
          atomicWrite(file, wav).catch(() => {});
        }
      }
    }
    return {
      sampleRate: rt.sampleRate,
      channels: 1,
      bitDepth: 16,
      cached: false,
      transport: "realtime",
      voiceId,
      mood: moodKey,
      key,
      ttfaMs: rt.ttfaMs,
      stream: cachingGen(),
    };
  } catch (err) {
    if (err.name === "AbortError" || err.status === 400 || err.status === 503) throw err;
    // Automatic fallback to REST POST
    const rest = await narrateRest(clean, { voice: voiceId, mood: moodKey, format: "wav", force });
    const { sampleRate, channels, bitDepth, pcm } = parseWavPcm(rest.audio);
    const ttfaMs = Math.round(performance.now() - t0);
    async function* restGen() { yield pcm; }
    return {
      sampleRate,
      channels,
      bitDepth,
      cached: rest.cached,
      transport: "rest",
      voiceId,
      mood: moodKey,
      key,
      ttfaMs,
      stream: restGen(),
    };
  }
}

/**
 * Buffered narration API (backwards-compatible with POST /api/narrate).
 * Uses Gradium Realtime WebSocket as primary path (with disk cache) and falls back to REST POST.
 * Pass transport: "rest" to force REST (e.g. for benchmarking).
 */
export async function narrate(text, { voice = DEFAULT_VOICE, mood = "calm", format = "wav", force = false, transport = "auto" } = {}) {
  if (transport === "rest") return narrateRest(text, { voice, mood, format, force });

  const { text: clean, fmt, mime, voiceId, moodKey, key, file } = normalizeInput(text, { voice, mood, format });
  if (!force && existsSync(file)) {
    return { audio: await readFile(file), mime, cached: true, transport: "cache", voiceId, mood: moodKey, key };
  }
  if (!force && inFlight.has(key)) return inFlight.get(key);

  const job = (async () => {
    try {
      if (fmt === "wav") {
        const s = await narrateStream(clean, { voice: voiceId, mood: moodKey, force });
        const chunks = [];
        for await (const c of s.stream) chunks.push(c);
        const audio = encodeWav(Buffer.concat(chunks), s.sampleRate, s.channels, s.bitDepth);
        if (!existsSync(file)) await atomicWrite(file, audio);
        return { audio, mime, cached: s.cached, transport: s.transport, voiceId, mood: moodKey, key, ttfaMs: s.ttfaMs };
      }
      // Opus over Realtime WS
      const rt = await openRealtimeStream(clean, { voiceId, moodKey, outputFormat: "opus" });
      const chunks = [];
      for await (const c of rt.stream) chunks.push(c);
      const audio = Buffer.concat(chunks);
      if (audio.length < 64) throw Object.assign(new Error("Gradium TTS WS returned empty opus"), { status: 502 });
      await atomicWrite(file, audio);
      return { audio, mime, cached: false, transport: "realtime", voiceId, mood: moodKey, key, ttfaMs: rt.ttfaMs };
    } catch (err) {
      if (err.status === 400 || err.status === 503) throw err;
      return narrateRest(clean, { voice: voiceId, mood: moodKey, format: fmt, force });
    }
  })();

  inFlight.set(key, job);
  try { return await job; } finally { inFlight.delete(key); }
}
