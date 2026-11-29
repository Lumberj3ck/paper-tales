// Gradium ASR: Realtime WebSocket primary (wss://api.gradium.ai/api/speech/asr)
// with live partial transcripts, semantic VAD, flush, and REST POST fallback.
import { asrPool, gradiumToken } from "./ws-pool.mjs";
import { parseWavPcm } from "./tts.mjs";

const ASR_REST_URL = "https://api.gradium.ai/api/speech/asr";
const TIMEOUT_MS = 30_000;
const ALLOWED_TYPES = new Set(["audio/wav", "audio/pcm", "audio/ogg", "audio/opus"]);
const SUPPORTED_PCM_RATES = new Set([8000, 16000, 22050, 24000, 44100, 48000]);

export function warmupASR() {
  asrPool.warmup();
}

function normalizeContentType(ct) {
  const base = String(ct || "audio/wav").split(";")[0].trim().toLowerCase();
  if (base === "audio/x-wav" || base === "audio/wave") return "audio/wav";
  return ALLOWED_TYPES.has(base) ? base : "audio/wav";
}

export function pcmFormatForRate(sampleRate) {
  const sr = Number(sampleRate) || 24000;
  if (sr === 24000) return "pcm";
  return SUPPORTED_PCM_RATES.has(sr) ? `pcm_${sr}` : "pcm";
}

function joinSegments(segments) {
  return segments.map(s => s.text).join(" ").replace(/\s+([.,!?;:])/g, "$1").trim();
}

function sanitizeKeywords(keywords) {
  if (!keywords) return null;
  const list = Array.isArray(keywords) ? keywords : String(keywords).split(/[,\s]+/);
  const words = [...new Set(list.flatMap(w => String(w || "").trim().split(/\s+/)).filter(Boolean))].slice(0, 500);
  return words.length ? { words, boost: 3 } : null;
}

/**
 * Open a live Gradium Realtime ASR session over the multiplexed WebSocket.
 * Streams PCM audio frames in, emits partial `text` segments + VAD steps live, and flushes cleanly on end().
 */
export async function openRealtimeASR({
  language = "en",
  sampleRate = 24000,
  inputFormat,
  delayInFrames = 8,
  keywords,
  onReady,
  onText,
  onEndText,
  onVad,
  onFlushed,
  onEnd,
  onError,
} = {}) {
  const fmt = inputFormat || pcmFormatForRate(sampleRate);
  const delay = Math.max(7, Math.min(55, Number(delayInFrames) || 8));
  const jsonConfig = { language: language || "en", delay_in_frames: delay };
  const kw = sanitizeKeywords(keywords);
  if (kw) jsonConfig.keywords = kw;

  const t0 = performance.now();
  const segments = [];
  let tReadyMs = null, tFirstTextMs = null;
  let closed = false, ended = false;
  let resolveReady, rejectReady, resolveDone, rejectDone;
  const ready = new Promise((res, rej) => { resolveReady = res; rejectReady = rej; });
  const done = new Promise((res, rej) => { resolveDone = res; rejectDone = rej; });
  // Prevent unhandled rejection if caller uses callbacks instead of awaiting promises
  ready.catch(() => {});
  done.catch(() => {});

  const fail = err => {
    if (closed) return;
    closed = true;
    handle?.release();
    rejectReady(err);
    rejectDone(err);
    onError?.(err);
  };

  let handle = null;
  const connect = async (attempt = 0) => {
    try {
      handle = await asrPool.openRequest(
        {
          model_name: "default",
          input_format: fmt,
          json_config: jsonConfig,
        },
        {
          onMessage(msg) {
            if (closed) return;
            if (msg.type === "ready") {
              tReadyMs = Math.round(performance.now() - t0);
              const info = {
                requestId: msg.request_id,
                sampleRate: msg.sample_rate || sampleRate,
                frameSize: msg.frame_size || 1920,
                delayInFrames: msg.delay_in_frames ?? delay,
                tReadyMs,
              };
              resolveReady(info);
              onReady?.(info);
            } else if (msg.type === "text" && typeof msg.text === "string" && msg.text.trim()) {
              const seg = msg.text.trim();
              const tMs = Math.round(performance.now() - t0);
              if (tFirstTextMs === null) tFirstTextMs = tMs;
              segments.push({ text: seg, start_s: msg.start_s });
              const full = joinSegments(segments);
              onText?.({ segment: seg, text: full, start_s: msg.start_s, tMs });
            } else if (msg.type === "end_text") {
              onEndText?.({ stop_s: msg.stop_s });
            } else if (msg.type === "step" && Array.isArray(msg.vad) && msg.vad.length) {
              const last = msg.vad[msg.vad.length - 1];
              onVad?.({
                vad: msg.vad,
                horizonS: last.horizon_s,
                inactivityProb: last.inactivity_prob,
                totalDurationS: msg.total_duration_s,
              });
            } else if (msg.type === "flushed") {
              onFlushed?.({ flushId: msg.flush_id });
            } else if (msg.type === "end_of_stream") {
              closed = true;
              const result = {
                text: joinSegments(segments),
                segments: segments.slice(),
                tReadyMs,
                tFirstTextMs,
                totalMs: Math.round(performance.now() - t0),
                transport: "realtime",
              };
              resolveDone(result);
              onEnd?.(result);
            } else if (msg.type === "error") {
              fail(Object.assign(new Error(`Gradium ASR WS error: ${msg.message || JSON.stringify(msg)}`), { status: 502 }));
            }
          },
          onError(err) {
            if (tReadyMs === null && handle?.reused && attempt === 0 && !closed) {
              connect(1).catch(fail);
              return;
            }
            fail(err);
          },
        }
      );
    } catch (err) {
      fail(err);
    }
  };

  await connect(0);

  return {
    reqId: handle?.reqId,
    ready,
    done,
    sendAudio(pcmBuf) {
      if (closed || ended || !handle) return;
      const buf = Buffer.isBuffer(pcmBuf) ? pcmBuf : Buffer.from(pcmBuf || []);
      if (!buf.length) return;
      try {
        handle.send({ type: "audio", audio: buf.toString("base64") });
      } catch (err) {
        fail(err);
      }
    },
    flush(flushId = 1) {
      if (closed || !handle) return;
      try { handle.send({ type: "flush", flush_id: flushId }); } catch {}
    },
    end() {
      if (closed || ended || !handle) return;
      ended = true;
      try {
        handle.send({ type: "flush", flush_id: 1 });
        handle.send({ type: "end_of_stream" });
      } catch (err) {
        fail(err);
      }
    },
    close() {
      if (closed) return;
      closed = true;
      if (!ended && handle) {
        try { handle.send({ type: "end_of_stream" }); } catch {}
      }
      handle?.release();
      resolveDone({
        text: joinSegments(segments),
        segments: segments.slice(),
        tReadyMs,
        tFirstTextMs,
        totalMs: Math.round(performance.now() - t0),
        transport: "realtime",
      });
    },
  };
}

/**
 * Fallback: transcribe a complete audio buffer via Gradium REST POST ASR.
 */
export async function transcribeRest(audio, { contentType = "audio/wav", language = "en" } = {}) {
  const buf = Buffer.isBuffer(audio) ? audio : Buffer.from(audio || []);
  if (buf.length < 44) throw Object.assign(new Error("audio body too small"), { status: 400 });

  const token = gradiumToken();
  const mime = normalizeContentType(contentType);
  const url = `${ASR_REST_URL}?json_config=${encodeURIComponent(JSON.stringify({ language }))}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "x-api-key": token, "Content-Type": mime },
    body: buf,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  const body = await res.text();
  if (!res.ok) {
    throw Object.assign(new Error(`Gradium ASR REST HTTP ${res.status}: ${body.slice(0, 200).replace(/\s+/g, " ")}`), {
      status: res.status === 401 ? 502 : res.status,
    });
  }

  const segments = [];
  for (const line of body.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; }
    if (msg.type === "error") {
      throw Object.assign(new Error(`Gradium ASR error: ${msg.message || JSON.stringify(msg)}`), { status: 502 });
    }
    if (msg.type === "text" && typeof msg.text === "string" && msg.text.trim()) {
      segments.push({ text: msg.text.trim(), start_s: msg.start_s });
    }
  }

  return { text: joinSegments(segments), segments, transport: "rest" };
}

/**
 * Transcribe a complete audio buffer.
 * Primary: Gradium Realtime WebSocket (for WAV/PCM). Fallback: Gradium REST POST ASR.
 */
export async function transcribe(audio, { contentType = "audio/wav", language = "en", transport = "auto", keywords, delayInFrames = 10 } = {}) {
  const buf = Buffer.isBuffer(audio) ? audio : Buffer.from(audio || []);
  if (buf.length < 44) throw Object.assign(new Error("audio body too small"), { status: 400 });

  if (transport === "rest") return transcribeRest(buf, { contentType, language });

  const mime = normalizeContentType(contentType);
  if (mime === "audio/wav" || mime === "audio/pcm") {
    try {
      let pcm = buf, sampleRate = 24000;
      if (mime === "audio/wav" && buf.toString("ascii", 0, 4) === "RIFF") {
        const parsed = parseWavPcm(buf);
        pcm = parsed.pcm;
        sampleRate = parsed.sampleRate;
      }
      if (SUPPORTED_PCM_RATES.has(sampleRate)) {
        const session = await openRealtimeASR({ language, sampleRate, delayInFrames, keywords });
        const chunkBytes = Math.round(sampleRate * 0.08) * 2; // 80ms mono 16-bit
        for (let off = 0; off < pcm.length; off += chunkBytes) {
          session.sendAudio(pcm.subarray(off, off + chunkBytes));
        }
        session.end();
        const timer = new Promise((_, rej) => setTimeout(() => rej(new Error("ASR WS timeout")), TIMEOUT_MS));
        return await Promise.race([session.done, timer]);
      }
    } catch (err) {
      if (err.status === 400 || err.status === 503) throw err;
      // Fall through to REST fallback
    }
  }

  return transcribeRest(buf, { contentType, language });
}
