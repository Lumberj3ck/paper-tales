// HTTP route handler for Paper Tales voice features (mount in pipeline/server.mjs).
// Usage in server.mjs:  if (await handleVoice(req, res, url)) return;
//   GET       /api/voices                    → {default, voices, asr, tts, endpoints}
//   POST      /api/narrate                   {text, mood?, voice?, format?} → audio/wav (or audio/ogg)
//   GET|POST  /api/narrate/stream            {text, mood?, voice?, format?} → chunked audio/pcm (or audio/wav)
//   POST      /api/voice-edit                {utterance, story?, parts}     → {ops}
//   POST      /api/asr                       raw audio body                 → {text, transport}
//   GET       /api/asr/stream                ?language=en&sampleRate=24000  → SSE (ready, partial, vad, final, error)
//   POST      /api/asr/stream/:id/chunk      raw PCM16 audio chunk          → 204
//   POST      /api/asr/stream/:id/end        flush + end realtime ASR       → 200 {ok:true} (or {text} with ?wait=1)
//   POST      /api/asr/stream/:id/cancel     abort realtime ASR session     → 204
import { randomBytes } from "node:crypto";
import { narrate, narrateStream, encodeWavHeader, warmupTTS, VOICES, DEFAULT_VOICE } from "./tts.mjs";
import { voiceToOps } from "./edits.mjs";
import { transcribe, openRealtimeASR, warmupASR } from "./asr.mjs";

const EXACT_PATHS = new Set([
  "/api/narrate",
  "/api/narrate/stream",
  "/api/voice-edit",
  "/api/asr",
  "/api/asr/stream",
  "/api/voices",
]);
const ASR_SESSION_RE = /^\/api\/asr\/stream\/([0-9a-f]{16})\/(chunk|end|cancel)$/;
const asrSessions = new Map(); // id -> { session, cleanup, timer }
const SESSION_MAX_MS = 60_000;

function isVoicePath(p) {
  return EXACT_PATHS.has(p) || ASR_SESSION_RE.test(p);
}

function send(res, code, body, type = "application/json; charset=utf-8", extra = {}) {
  res.writeHead(code, { "Content-Type": type, "Access-Control-Allow-Origin": "*", ...extra });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function sseSend(res, event, data) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

async function readBody(req, limit) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limit) throw Object.assign(new Error("body too large"), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req, limit = 131_072) {
  const buf = await readBody(req, limit);
  if (!buf.length) return {};
  try { return JSON.parse(buf.toString("utf8")); }
  catch { throw Object.assign(new Error("invalid JSON body"), { status: 400 }); }
}

/**
 * Handle all Paper Tales voice endpoints.
 * Returns true if the request was handled, false otherwise.
 */
export async function handleVoice(req, res, url = new URL(req.url, "http://x")) {
  const p = url.pathname;
  if (!isVoicePath(p)) return false;

  if (req.method === "OPTIONS") {
    send(res, 204, "", "text/plain", {
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    return true;
  }

  try {
    // 1. Metadata + lazy WS pre-warm
    if (req.method === "GET" && p === "/api/voices") {
      warmupTTS();
      warmupASR();
      send(res, 200, {
        default: DEFAULT_VOICE,
        voices: VOICES,
        tts: "gradium-realtime",
        asr: "gradium-realtime",
        endpoints: {
          narrate: "/api/narrate",
          narrateStream: "/api/narrate/stream",
          asr: "/api/asr",
          asrStream: "/api/asr/stream",
          voiceEdit: "/api/voice-edit",
        },
      });
      return true;
    }

    // 2. Buffered narration (backwards-compatible; Realtime WS primary + cache + REST fallback)
    if (req.method === "POST" && p === "/api/narrate") {
      const { text, mood, voice, format, force, transport } = await readJson(req, 32_768);
      const { audio, mime, cached, transport: used } = await narrate(text, { mood, voice, format, force, transport });
      send(res, 200, audio, mime, {
        "Cache-Control": "public, max-age=86400",
        "X-Cache": cached ? "HIT" : "MISS",
        "X-Transport": used || "realtime",
        "Access-Control-Expose-Headers": "X-Cache, X-Transport",
      });
      return true;
    }

    // 3. Streaming narration (chunked raw 48kHz PCM16 or streaming WAV; caches complete WAV on finish)
    if ((req.method === "POST" || req.method === "GET") && p === "/api/narrate/stream") {
      const params = req.method === "POST"
        ? await readJson(req, 32_768)
        : {
            text: url.searchParams.get("text") || "",
            mood: url.searchParams.get("mood") || undefined,
            voice: url.searchParams.get("voice") || undefined,
            format: url.searchParams.get("format") || undefined,
            force: url.searchParams.get("force") === "1",
          };

      const ac = new AbortController();
      res.on("close", () => { if (!res.writableEnded) ac.abort(); });

      const outFmt = params.format === "wav" ? "wav" : "pcm";
      const s = await narrateStream(params.text, {
        mood: params.mood,
        voice: params.voice,
        force: Boolean(params.force),
        signal: ac.signal,
      });

      res.writeHead(200, {
        "Content-Type": outFmt === "wav" ? "audio/wav" : "audio/pcm",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Expose-Headers": "X-Sample-Rate, X-Channels, X-Bit-Depth, X-Cache, X-Transport, X-TTFA-Ms",
        "Cache-Control": s.cached ? "public, max-age=86400" : "no-store",
        "X-Sample-Rate": String(s.sampleRate),
        "X-Channels": String(s.channels),
        "X-Bit-Depth": String(s.bitDepth),
        "X-Cache": s.cached ? "HIT" : "MISS",
        "X-Transport": s.transport,
        "X-TTFA-Ms": String(s.ttfaMs),
      });
      res.flushHeaders?.();

      if (outFmt === "wav") {
        res.write(encodeWavHeader(0xffffffff, s.sampleRate, s.channels, s.bitDepth));
      }

      try {
        for await (const chunk of s.stream) {
          if (res.destroyed || ac.signal.aborted) break;
          if (!res.write(chunk)) {
            await new Promise(r => res.once("drain", r));
          }
        }
      } catch (err) {
        if (err.name !== "AbortError") {
          // Headers already sent; end stream cleanly.
        }
      }
      if (!res.writableEnded) res.end();
      return true;
    }

    // 4. Voice edit utterance → validated ops (unchanged)
    if (req.method === "POST" && p === "/api/voice-edit") {
      const { utterance, story, parts } = await readJson(req, 262_144);
      if (typeof utterance !== "string" || !utterance.trim()) {
        send(res, 400, { error: "utterance is required" });
        return true;
      }
      if (!parts || typeof parts !== "object") {
        send(res, 400, { error: "parts object ({assetId: [partNames]}) is required" });
        return true;
      }
      const ops = await voiceToOps(utterance, { story, parts });
      send(res, 200, { ops });
      return true;
    }

    // 5. Buffered ASR (backwards-compatible; Realtime WS primary + REST fallback)
    if (req.method === "POST" && p === "/api/asr") {
      const audio = await readBody(req, 10 * 1024 * 1024);
      const contentType = req.headers["content-type"] || "audio/wav";
      const language = url.searchParams.get("language") || "en";
      const transport = url.searchParams.get("transport") || "auto";
      const result = await transcribe(audio, { contentType, language, transport });
      send(res, 200, { text: result.text, transport: result.transport });
      return true;
    }

    // 6. Realtime ASR SSE stream (opens Gradium WS; browser pushes PCM16 chunks via /:id/chunk)
    if (req.method === "GET" && p === "/api/asr/stream") {
      const language = url.searchParams.get("language") || "en";
      const sampleRate = Number(url.searchParams.get("sampleRate")) || 24000;
      const delayInFrames = Number(url.searchParams.get("delay")) || 8;
      const keywords = url.searchParams.get("keywords") || undefined;

      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no",
        "Access-Control-Allow-Origin": "*",
      });
      res.flushHeaders?.();

      const id = randomBytes(8).toString("hex");
      let lastVadAt = 0;
      let cleaned = false;

      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        const entry = asrSessions.get(id);
        if (entry) {
          clearTimeout(entry.timer);
          asrSessions.delete(id);
        }
      };

      let session;
      try {
        session = await openRealtimeASR({
          language,
          sampleRate,
          delayInFrames,
          keywords,
          onReady(info) {
            sseSend(res, "ready", { sessionId: id, ...info });
          },
          onText(ev) {
            sseSend(res, "partial", ev);
          },
          onVad(ev) {
            const now = Date.now();
            if (now - lastVadAt >= 240) {
              lastVadAt = now;
              sseSend(res, "vad", { inactivityProb: ev.inactivityProb, horizonS: ev.horizonS, totalDurationS: ev.totalDurationS });
            }
          },
          onEnd(result) {
            sseSend(res, "final", result);
            cleanup();
            if (!res.writableEnded) res.end();
          },
          onError(err) {
            sseSend(res, "error", { error: err.message });
            cleanup();
            if (!res.writableEnded) res.end();
          },
        });
      } catch (err) {
        sseSend(res, "error", { error: err.message });
        if (!res.writableEnded) res.end();
        return true;
      }

      const timer = setTimeout(() => {
        session.close();
        sseSend(res, "error", { error: "ASR session timeout" });
        cleanup();
        if (!res.writableEnded) res.end();
      }, SESSION_MAX_MS);
      timer.unref?.();

      asrSessions.set(id, { session, cleanup, timer });
      res.on("close", () => {
        if (!cleaned) {
          session.close();
          cleanup();
        }
      });
      return true;
    }

    // 7. Realtime ASR session control: /:id/chunk, /:id/end, /:id/cancel
    const m = p.match(ASR_SESSION_RE);
    if (req.method === "POST" && m) {
      const [, id, action] = m;
      const entry = asrSessions.get(id);
      if (!entry) {
        send(res, 404, { error: "unknown or closed ASR session" });
        return true;
      }
      if (action === "chunk") {
        const chunk = await readBody(req, 2 * 1024 * 1024);
        entry.session.sendAudio(chunk);
        res.writeHead(204, { "Access-Control-Allow-Origin": "*" });
        res.end();
        return true;
      }
      if (action === "end") {
        entry.session.end();
        if (url.searchParams.get("wait") === "1") {
          const result = await entry.session.done;
          send(res, 200, result);
        } else {
          send(res, 200, { ok: true });
        }
        return true;
      }
      if (action === "cancel") {
        entry.session.close();
        entry.cleanup();
        res.writeHead(204, { "Access-Control-Allow-Origin": "*" });
        res.end();
        return true;
      }
    }

    send(res, 405, { error: "method not allowed" });
    return true;
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 500, { error: e.message });
    else if (!res.writableEnded) res.end();
    return true;
  }
}
