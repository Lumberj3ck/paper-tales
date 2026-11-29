// Browser voice client for Paper Tales:
// - Primary TTS: Gradium Realtime streaming (/api/narrate/stream) → Web Audio gapless playback (~200-400ms TTFA)
//   with client + server cache, REST (/api/narrate) fallback, and speechSynthesis fallback.
// - Primary ASR: Gradium Realtime streaming (/api/asr/stream SSE + PCM16 chunks) with live onPartial(text),
//   automatic REST (/api/asr) fallback, and Web Speech API fallback.
// Plain ES module; works when served from popup-book/ (no build step).

const pcmCache = new Map();   // "voice|mood|text" -> { samples: Float32Array, sampleRate: number }
const audioCache = new Map(); // "voice|mood|text" -> blob URL (for buffered fallback)
let playbackCtx = null;
let activeStop = null;
let playSeq = 0;

function getAudioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!playbackCtx || playbackCtx.state === "closed") playbackCtx = new Ctx();
  if (playbackCtx.state === "suspended") playbackCtx.resume().catch(() => {});
  return playbackCtx;
}

/** Stop any currently playing narration (streaming WebAudio, HTMLAudio, or speechSynthesis). */
export function stopNarration() {
  playSeq++;
  if (activeStop) { const fn = activeStop; activeStop = null; fn(); }
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
}

function speakFallback(text, mood, onState) {
  return new Promise((resolve, reject) => {
    if (typeof speechSynthesis === "undefined") return reject(new Error("speechSynthesis unavailable"));
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = mood === "sleepy" ? 0.85 : mood === "happy" ? 1.04 : 0.94;
    u.pitch = mood === "scared" ? 0.95 : 1.0;
    let settled = false;
    const finish = () => { if (!settled) { settled = true; onState?.("idle"); resolve(); } };
    u.onend = finish;
    u.onerror = e => { if (!settled) { settled = true; onState?.("idle"); reject(new Error(e.error || "speech error")); } };
    activeStop = () => { speechSynthesis.cancel(); finish(); };
    onState?.("playing", { source: "speechSynthesis", transport: "browser" });
    speechSynthesis.speak(u);
  });
}

function playCachedPcm(entry, seq, onState) {
  const ctx = getAudioContext();
  if (!ctx) return null;
  const buf = ctx.createBuffer(1, entry.samples.length, entry.sampleRate);
  buf.getChannelData(0).set(entry.samples);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);

  let resolveEnded;
  const ended = new Promise(r => { resolveEnded = r; });
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    try { src.stop(); } catch {}
    try { src.disconnect(); } catch {}
    if (activeStop === cleanup) activeStop = null;
    onState?.("idle");
    resolveEnded();
  };
  src.onended = cleanup;
  activeStop = cleanup;
  if (seq !== playSeq) { cleanup(); return null; }

  onState?.("playing", { source: "gradium", transport: "cache", cached: true, ttfaMs: 1 });
  src.start(0);
  return { stop: cleanup, ended, source: "gradium", transport: "cache", cached: true, ttfaMs: 1 };
}

async function playStreamNarration(text, mood, { voice, apiBase, onState, key, seq, t0 }) {
  const ctx = getAudioContext();
  if (!ctx) throw new Error("AudioContext unavailable");

  const abortCtrl = new AbortController();
  let stopped = false;
  const nodes = new Set();
  let resolveEnded;
  const ended = new Promise(r => { resolveEnded = r; });
  let endedSettled = false;
  const finishEnded = () => {
    if (endedSettled) return;
    endedSettled = true;
    if (activeStop === cleanup) activeStop = null;
    onState?.("idle");
    resolveEnded();
  };

  let reader = null;
  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    abortCtrl.abort();
    reader?.cancel().catch(() => {});
    for (const n of nodes) {
      try { n.onended = null; n.stop(); n.disconnect(); } catch {}
    }
    nodes.clear();
    finishEnded();
  };
  activeStop = cleanup;

  const res = await fetch(`${apiBase}/api/narrate/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, mood, ...(voice && { voice }) }),
    signal: abortCtrl.signal,
  });
  if (!res.ok || !res.body?.getReader) throw new Error(`stream HTTP ${res.status}`);
  if (seq !== playSeq || stopped) return { stop() {}, ended: Promise.resolve(), source: "cancelled", cached: false };

  const sampleRate = Number(res.headers.get("x-sample-rate")) || 48000;
  const cached = res.headers.get("x-cache") === "HIT";
  const transport = res.headers.get("x-transport") || (cached ? "cache" : "realtime");
  reader = res.body.getReader();

  let leftover = null; // 1 byte if an HTTP chunk split an int16 sample
  let nextTime = 0;
  let streamDone = false;
  const allSamples = [];
  let totalSamples = 0;
  let firstScheduled = false;
  let ttfaMs = null;

  const scheduleChunk = u8 => {
    let bytes = u8;
    if (leftover) {
      const merged = new Uint8Array(leftover.length + u8.length);
      merged.set(leftover, 0);
      merged.set(u8, leftover.length);
      bytes = merged;
      leftover = null;
    }
    if (bytes.length & 1) {
      leftover = bytes.subarray(bytes.length - 1);
      bytes = bytes.subarray(0, bytes.length - 1);
    }
    const count = bytes.length >> 1;
    if (!count) return false;

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const f32 = new Float32Array(count);
    for (let i = 0; i < count; i++) f32[i] = view.getInt16(i * 2, true) / 32768;
    allSamples.push(f32);
    totalSamples += count;

    const buf = ctx.createBuffer(1, count, sampleRate);
    buf.getChannelData(0).set(f32);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    nodes.add(src);
    src.onended = () => {
      nodes.delete(src);
      try { src.disconnect(); } catch {}
      if (streamDone && nodes.size === 0) finishEnded();
    };

    const startAt = nextTime === 0 ? ctx.currentTime + 0.02 : Math.max(nextTime, ctx.currentTime + 0.005);
    src.start(startAt);
    nextTime = startAt + buf.duration;
    return true;
  };

  // Pull until the very first audio chunk is scheduled, then return control while pumping the rest.
  while (!firstScheduled) {
    const { value, done } = await reader.read();
    if (stopped || seq !== playSeq) return { stop() {}, ended: Promise.resolve(), source: "cancelled", cached };
    if (done) throw new Error("empty audio stream");
    if (value?.length && scheduleChunk(value)) {
      firstScheduled = true;
      ttfaMs = Math.round(performance.now() - t0);
      onState?.("playing", { source: "gradium", transport, cached, ttfaMs });
    }
  }

  // Pump remaining chunks asynchronously
  (async () => {
    try {
      while (!stopped && seq === playSeq) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value?.length) scheduleChunk(value);
      }
      streamDone = true;
      if (!stopped && seq === playSeq && totalSamples > 0) {
        const full = new Float32Array(totalSamples);
        let off = 0;
        for (const a of allSamples) { full.set(a, off); off += a.length; }
        pcmCache.set(key, { samples: full, sampleRate });
      }
      if (nodes.size === 0) finishEnded();
    } catch {
      streamDone = true;
      if (nodes.size === 0) finishEnded();
    }
  })();

  return { stop: cleanup, ended, source: "gradium", transport, cached, ttfaMs };
}

async function playBufferedNarration(text, mood, { voice, apiBase, onState, key, seq, t0 }) {
  let url = audioCache.get(key);
  let cached = Boolean(url);
  let transport = cached ? "cache" : "rest";
  if (!url) {
    const res = await fetch(`${apiBase}/api/narrate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, mood, ...(voice && { voice }) }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    cached = res.headers.get("x-cache") === "HIT";
    transport = res.headers.get("x-transport") || "rest";
    const blob = await res.blob();
    url = URL.createObjectURL(blob);
    audioCache.set(key, url);
  }
  if (seq !== playSeq) return { stop() {}, ended: Promise.resolve(), source: "cancelled", cached };

  const audio = new Audio(url);
  let resolveEnded;
  const ended = new Promise(r => { resolveEnded = r; });
  const cleanup = () => {
    audio.pause();
    audio.currentTime = 0;
    if (activeStop === cleanup) activeStop = null;
    onState?.("idle");
    resolveEnded();
  };
  audio.addEventListener("ended", cleanup, { once: true });
  audio.addEventListener("error", cleanup, { once: true });
  activeStop = cleanup;

  const ttfaMs = Math.round(performance.now() - t0);
  onState?.("playing", { source: "gradium", transport, cached, ttfaMs });
  await audio.play();
  return { stop: cleanup, ended, source: "gradium", transport, cached, ttfaMs, audio };
}

/**
 * Narrate text via Gradium Realtime streaming (/api/narrate/stream → WebAudio),
 * with automatic fallback to buffered /api/narrate and then browser speechSynthesis.
 * Cancels any previous narration. Resolves once playback begins with { stop, ended, source, cached, transport, ttfaMs }.
 */
export async function playNarration(text, mood = "calm", { voice, apiBase = "", onState, stream = true } = {}) {
  text = String(text ?? "").trim();
  if (!text) return { stop() {}, ended: Promise.resolve(), source: "none", cached: false };

  stopNarration();
  const seq = playSeq;
  const t0 = performance.now();
  onState?.("loading");

  const key = `${voice || ""}|${mood || "calm"}|${text}`;
  const memHit = pcmCache.get(key);
  if (memHit) {
    const ctrl = playCachedPcm(memHit, seq, onState);
    if (ctrl) return ctrl;
  }

  // Unlock AudioContext synchronously during user gesture before awaiting fetch
  if (stream) getAudioContext();

  if (stream) {
    try {
      return await playStreamNarration(text, mood, { voice, apiBase, onState, key, seq, t0 });
    } catch (err) {
      if (seq !== playSeq) return { stop() {}, ended: Promise.resolve(), source: "cancelled", cached: false };
      // Fall through to buffered /api/narrate
    }
  }

  try {
    return await playBufferedNarration(text, mood, { voice, apiBase, onState, key, seq, t0 });
  } catch (err) {
    if (seq !== playSeq) return { stop() {}, ended: Promise.resolve(), source: "cancelled", cached: false };
    const ended = speakFallback(text, mood, onState).catch(() => {});
    return { stop: stopNarration, ended, source: "speechSynthesis", transport: "browser", cached: false, fallbackReason: err.message };
  }
}

// ---------- PCM / WAV utilities (24kHz mono 16-bit PCM for Gradium ASR) ----------
function downsampleFloat32(input, inRate, outRate) {
  if (inRate === outRate) return input;
  const ratio = inRate / outRate;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = input[idx] || 0;
    const b = input[Math.min(idx + 1, input.length - 1)] || a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

function float32ToPcm16Bytes(float32) {
  const buf = new ArrayBuffer(float32.length * 2);
  const v = new DataView(buf);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    v.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

function encodeWavFromPcm16Chunks(chunks, sampleRate = 24000) {
  const bytes = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const buf = new ArrayBuffer(44 + bytes);
  const v = new DataView(buf);
  const str = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + bytes, true); str(8, "WAVE");
  str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, bytes, true);
  const out = new Uint8Array(buf, 44);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return new Blob([buf], { type: "audio/wav" });
}

function parseWavHeaderBrowser(buf) {
  const v = new DataView(buf);
  if (buf.byteLength < 44) return { sampleRate: 24000, pcm: new Uint8Array(buf) };
  const sampleRate = v.getUint32(24, true);
  return { sampleRate, pcm: new Uint8Array(buf, 44) };
}

async function transcribeViaRest(wavBlob, { apiBase, language }) {
  const res = await fetch(`${apiBase}/api/asr?language=${encodeURIComponent(language)}&transport=rest`, {
    method: "POST",
    headers: { "Content-Type": "audio/wav" },
    body: wavBlob,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `ASR HTTP ${res.status}`);
  return (data.text || "").trim();
}

// Inline AudioWorklet source for low-jitter PCM capture (falls back to ScriptProcessorNode if unsupported)
const WORKLET_CODE = `
class PcmTap extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0]?.[0];
    if (ch && ch.length) this.port.postMessage(new Float32Array(ch));
    return true;
  }
}
registerProcessor("paper-tales-pcm-tap", PcmTap);
`;

function startWebSpeech(onText, { language, onPartial, onState }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new SR();
  rec.lang = language === "en" ? "en-US" : language;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  let cancelled = false, finalText = "";
  rec.onresult = e => {
    if (cancelled) return;
    let interim = "", fin = "";
    for (let i = 0; i < e.results.length; i++) {
      const t = e.results[i][0]?.transcript || "";
      if (e.results[i].isFinal) fin += t + " ";
      else interim += t;
    }
    const combined = (fin + interim).trim();
    if (combined) onPartial?.(combined, { backend: "webspeech" });
    if (fin.trim()) finalText = fin.trim();
  };
  rec.onerror = e => onState?.("error", e.error || "speech recognition error");
  rec.onend = () => {
    onState?.("idle");
    if (!cancelled && finalText) onText?.(finalText);
  };
  onState?.("listening", { backend: "webspeech" });
  rec.start();
  return {
    backend: "webspeech",
    stop() { try { rec.stop(); } catch {} return Promise.resolve(finalText); },
    cancel() { cancelled = true; try { rec.abort(); } catch {} onState?.("idle"); },
  };
}

/**
 * Push-to-talk / live microphone listener.
 * 1. Primary: streams 24kHz PCM16 mic audio through /api/asr/stream (Gradium Realtime ASR)
 *    and fires onPartial(text, info) as words are spoken, then onText(finalText) on stop.
 * 2. Fallback 1: Gradium REST ASR (POST /api/asr) using the already-captured PCM buffer.
 * 3. Fallback 2: Browser Web Speech API (SpeechRecognition with interimResults).
 * Returns { stop(), cancel(), backend } synchronously.
 */
export function startListening(onText, {
  apiBase = "",
  language = "en",
  onPartial,
  onState,
  onVad,
  keywords,
  delayInFrames = 8,
  preferBrowser = false,
} = {}) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const canCapture = !preferBrowser && Boolean(navigator.mediaDevices?.getUserMedia && Ctx);

  if (!canCapture && SR) return startWebSpeech(onText, { language, onPartial, onState });
  if (!canCapture) {
    onState?.("error", "microphone unavailable in this browser");
    return { backend: "none", stop() { return Promise.resolve(""); }, cancel() {} };
  }

  const TARGET_RATE = 24000;
  const CHUNK_BYTES = 7680; // 160ms @ 24kHz 16-bit mono
  let stream = null, ctx = null, sourceNode = null, captureNode = null, workletUrl = null;
  let es = null, sessionId = null, rtFailed = false, latestPartial = "";
  let stopped = false, cancelled = false;
  let resolveFinal, finalSettled = false;
  const finalPromise = new Promise(r => { resolveFinal = r; });
  const finishFinal = val => { if (!finalSettled) { finalSettled = true; resolveFinal(val); } };

  const recordedChunks = []; // always kept for automatic REST ASR fallback
  const pendingSend = [];
  let accBytes = [];
  let accLen = 0;
  let pumpChain = Promise.resolve();

  const enqueueChunk = u8 => {
    if (!u8.byteLength || cancelled) return;
    recordedChunks.push(u8);
    if (rtFailed) return;
    pendingSend.push(u8);
    flushQueue();
  };

  const flushQueue = () => {
    if (!sessionId || rtFailed || !pendingSend.length) return;
    while (pendingSend.length) {
      const chunk = pendingSend.shift();
      const sid = sessionId;
      pumpChain = pumpChain.then(async () => {
        if (rtFailed || cancelled) return;
        const r = await fetch(`${apiBase}/api/asr/stream/${sid}/chunk`, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: chunk,
        });
        if (!r.ok) throw new Error(`chunk HTTP ${r.status}`);
      }).catch(() => {
        rtFailed = true;
      });
    }
  };

  const pushFloatSamples = (f32, inRate) => {
    if (stopped || cancelled) return;
    const resampled = downsampleFloat32(f32, inRate, TARGET_RATE);
    const bytes = float32ToPcm16Bytes(resampled);
    accBytes.push(bytes);
    accLen += bytes.byteLength;
    if (accLen >= CHUNK_BYTES) {
      const merged = new Uint8Array(accLen);
      let off = 0;
      for (const b of accBytes) { merged.set(b, off); off += b.byteLength; }
      accBytes = [];
      accLen = 0;
      enqueueChunk(merged);
    }
  };

  const closeCapture = () => {
    try { captureNode?.disconnect(); } catch {}
    try { sourceNode?.disconnect(); } catch {}
    if (workletUrl) { URL.revokeObjectURL(workletUrl); workletUrl = null; }
    ctx?.close().catch(() => {});
    stream?.getTracks().forEach(t => t.stop());
    captureNode = sourceNode = ctx = stream = null;
  };

  const closeSse = () => {
    try { es?.close(); } catch {}
    es = null;
  };

  // Start SSE Realtime ASR stream immediately alongside mic capture
  const qs = new URLSearchParams({
    language,
    sampleRate: String(TARGET_RATE),
    delay: String(delayInFrames),
  });
  if (keywords?.length) qs.set("keywords", Array.isArray(keywords) ? keywords.join(",") : String(keywords));

  if (typeof EventSource !== "undefined") {
    es = new EventSource(`${apiBase}/api/asr/stream?${qs}`);
    es.addEventListener("ready", ev => {
      try {
        const info = JSON.parse(ev.data);
        sessionId = info.sessionId;
        flushQueue();
      } catch { rtFailed = true; }
    });
    es.addEventListener("partial", ev => {
      if (cancelled) return;
      try {
        const info = JSON.parse(ev.data);
        if (info.text) {
          latestPartial = info.text;
          onPartial?.(info.text, { ...info, backend: "gradium-realtime" });
        }
      } catch {}
    });
    es.addEventListener("vad", ev => {
      if (cancelled) return;
      try { onVad?.(JSON.parse(ev.data)); } catch {}
    });
    es.addEventListener("final", ev => {
      try {
        const info = JSON.parse(ev.data);
        finishFinal({ ok: true, text: (info.text || latestPartial || "").trim(), info });
      } catch {
        finishFinal({ ok: true, text: latestPartial.trim() });
      }
      closeSse();
    });
    es.addEventListener("error", () => {
      if (!finalSettled) {
        rtFailed = true;
        finishFinal({ ok: false, text: latestPartial.trim() });
      }
      closeSse();
    });
  } else {
    rtFailed = true;
  }

  const ready = (async () => {
    onState?.("listening", { backend: rtFailed ? "gradium-rest" : "gradium-realtime" });
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    if (cancelled || stopped) { closeCapture(); return; }
    try { ctx = new Ctx({ sampleRate: TARGET_RATE }); } catch { ctx = new Ctx(); }
    if (ctx.state === "suspended") await ctx.resume().catch(() => {});
    const inRate = ctx.sampleRate;
    sourceNode = ctx.createMediaStreamSource(stream);

    if (ctx.audioWorklet?.addModule) {
      try {
        workletUrl = URL.createObjectURL(new Blob([WORKLET_CODE], { type: "application/javascript" }));
        await ctx.audioWorklet.addModule(workletUrl);
        if (cancelled || stopped) { closeCapture(); return; }
        captureNode = new AudioWorkletNode(ctx, "paper-tales-pcm-tap");
        captureNode.port.onmessage = e => pushFloatSamples(e.data, inRate);
        sourceNode.connect(captureNode);
        return;
      } catch {
        // Fall through to ScriptProcessorNode
      }
    }
    const sp = ctx.createScriptProcessor(2048, 1, 1);
    sp.onaudioprocess = e => pushFloatSamples(e.inputBuffer.getChannelData(0), inRate);
    captureNode = sp;
    sourceNode.connect(sp);
    sp.connect(ctx.destination);
  })().catch(err => {
    closeCapture();
    closeSse();
    onState?.("error", err.message || "mic permission denied");
  });

  const stop = async () => {
    if (stopped || cancelled) return "";
    stopped = true;
    await ready;
    // Flush trailing accumulated PCM
    if (accLen > 0) {
      const merged = new Uint8Array(accLen);
      let off = 0;
      for (const b of accBytes) { merged.set(b, off); off += b.byteLength; }
      accBytes = [];
      accLen = 0;
      enqueueChunk(merged);
    }
    closeCapture();

    if (!recordedChunks.length || cancelled) {
      closeSse();
      onState?.("idle");
      return "";
    }

    onState?.("transcribing", { backend: rtFailed ? "gradium-rest" : "gradium-realtime" });

    // Primary: finish Gradium Realtime ASR session
    if (!rtFailed) {
      // Wait briefly if SSE ready hasn't arrived yet
      const waitUntil = Date.now() + 3000;
      while (!sessionId && !rtFailed && Date.now() < waitUntil) {
        await new Promise(r => setTimeout(r, 40));
      }
      if (sessionId && !rtFailed) {
        flushQueue();
        await pumpChain;
        try {
          await fetch(`${apiBase}/api/asr/stream/${sessionId}/end`, { method: "POST" });
          const res = await Promise.race([
            finalPromise,
            new Promise(r => setTimeout(() => r({ ok: false, text: latestPartial.trim() }), 12_000)),
          ]);
          closeSse();
          if (res.ok && res.text) {
            onState?.("idle");
            if (!cancelled) onText?.(res.text);
            return res.text;
          }
          if (res.ok && !res.text) {
            onState?.("idle");
            return "";
          }
        } catch {
          rtFailed = true;
        }
      }
    }

    // Fallback 1: Gradium REST ASR on the already-captured 24kHz PCM buffer
    closeSse();
    try {
      const wav = encodeWavFromPcm16Chunks(recordedChunks, TARGET_RATE);
      const text = await transcribeViaRest(wav, { apiBase, language });
      onState?.("idle");
      if (text && !cancelled) onText?.(text);
      return text;
    } catch (err) {
      onState?.("error", err.message || "transcription failed");
      return "";
    }
  };

  const cancel = () => {
    cancelled = true;
    closeCapture();
    closeSse();
    if (sessionId) fetch(`${apiBase}/api/asr/stream/${sessionId}/cancel`, { method: "POST" }).catch(() => {});
    onState?.("idle");
  };

  return { backend: "gradium-realtime", stop, cancel };
}

/**
 * Stream a pre-recorded WAV or PCM16 buffer through /api/asr/stream (useful for demos & automated tests).
 * Fires onPartial(text, info) as words arrive and resolves with { text, partials, tFirstPartialMs, totalMs }.
 */
export async function streamAudioToASR(wavOrPcmBuf, {
  apiBase = "",
  language = "en",
  onPartial,
  onState,
  onVad,
  keywords,
  delayInFrames = 8,
  pacedMs = 80,
} = {}) {
  const ab = wavOrPcmBuf instanceof ArrayBuffer ? wavOrPcmBuf : wavOrPcmBuf.buffer.slice(wavOrPcmBuf.byteOffset, wavOrPcmBuf.byteOffset + wavOrPcmBuf.byteLength);
  const { sampleRate, pcm } = parseWavHeaderBrowser(ab);
  const t0 = performance.now();
  const partials = [];
  let tFirstPartialMs = null;

  const qs = new URLSearchParams({ language, sampleRate: String(sampleRate), delay: String(delayInFrames) });
  if (keywords?.length) qs.set("keywords", Array.isArray(keywords) ? keywords.join(",") : String(keywords));

  onState?.("listening", { backend: "gradium-realtime" });
  const es = new EventSource(`${apiBase}/api/asr/stream?${qs}`);

  let resolveReady, rejectReady, resolveFinal, rejectFinal;
  const readyP = new Promise((res, rej) => { resolveReady = res; rejectReady = rej; });
  const finalP = new Promise((res, rej) => { resolveFinal = res; rejectFinal = rej; });

  es.addEventListener("ready", ev => resolveReady(JSON.parse(ev.data)));
  es.addEventListener("partial", ev => {
    const info = JSON.parse(ev.data);
    if (tFirstPartialMs === null) tFirstPartialMs = Math.round(performance.now() - t0);
    partials.push({ text: info.text, segment: info.segment, tMs: Math.round(performance.now() - t0) });
    onPartial?.(info.text, info);
  });
  es.addEventListener("vad", ev => { try { onVad?.(JSON.parse(ev.data)); } catch {} });
  es.addEventListener("final", ev => { es.close(); resolveFinal(JSON.parse(ev.data)); });
  es.addEventListener("error", () => { es.close(); rejectReady(new Error("SSE error")); rejectFinal(new Error("SSE error")); });

  const { sessionId } = await readyP;
  const chunkBytes = Math.round(sampleRate * (pacedMs / 1000)) * 2;
  for (let off = 0; off < pcm.byteLength; off += chunkBytes) {
    await fetch(`${apiBase}/api/asr/stream/${sessionId}/chunk`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: pcm.subarray(off, Math.min(pcm.byteLength, off + chunkBytes)),
    });
    if (pacedMs > 0) await new Promise(r => setTimeout(r, pacedMs));
  }
  onState?.("transcribing", { backend: "gradium-realtime" });
  await fetch(`${apiBase}/api/asr/stream/${sessionId}/end`, { method: "POST" });
  const result = await finalP;
  onState?.("idle");
  return { ...result, partials, tFirstPartialMs, totalMs: Math.round(performance.now() - t0) };
}

/** Convenience call to POST /api/voice-edit → ops[]. */
export async function requestVoiceEdit(utterance, { story, parts, apiBase = "" } = {}) {
  const res = await fetch(`${apiBase}/api/voice-edit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ utterance, story, parts }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `voice-edit HTTP ${res.status}`);
  return data.ops || [];
}

/**
 * Dispatch validated edit ops to host hooks: { recolor(asset, part, color, op), attach(asset, anchor, accessory, op), mood(palette, op) }.
 * Returns { applied: number, skipped: number }.
 */
export function applyOps(ops, hooks = {}) {
  let applied = 0, skipped = 0;
  for (const op of ops || []) {
    if (!op || typeof op !== "object") { skipped++; continue; }
    if (op.op === "recolor" && typeof hooks.recolor === "function") {
      hooks.recolor(op.asset, op.part, op.color, op);
      applied++;
    } else if (op.op === "attach" && typeof hooks.attach === "function") {
      hooks.attach(op.asset, op.anchor, op.accessory, op);
      applied++;
    } else if (op.op === "mood" && typeof hooks.mood === "function") {
      hooks.mood(op.palette, op);
      applied++;
    } else {
      skipped++;
    }
  }
  return { applied, skipped };
}
