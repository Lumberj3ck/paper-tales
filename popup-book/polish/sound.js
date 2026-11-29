// Paper Tales sound layer: quiet, warm WebAudio paper foley & chimes.
// Zero audio files, zero network requests. Call initSound() on first user gesture.

const STORAGE_KEY = "paper-tales-muted";

let ctx = null;
let master = null;
let noiseBuf = null;
let muted = readMuted();
const listeners = new Set();

function readMuted() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function saveMuted(val) {
  try {
    localStorage.setItem(STORAGE_KEY, val ? "1" : "0");
  } catch {}
}

function makeNoiseBuffer(audioCtx) {
  const len = audioCtx.sampleRate * 2;
  const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const data = buf.getChannelData(0);
  // Gently pink-tilted noise so paper rustles feel warm, never harsh/hissy
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + w * 0.029;
    b1 = 0.985 * b1 + w * 0.032;
    b2 = 0.950 * b2 + w * 0.048;
    data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.18) * 1.4));
  }
  return buf;
}

/** Initialize or resume WebAudio. Safe to call on every user gesture. */
export function initSound() {
  if (typeof window === "undefined") return false;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  try {
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.75;
      master.connect(ctx.destination);
      noiseBuf = makeNoiseBuffer(ctx);
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return true;
  } catch {
    return false;
  }
}

export function isMuted() {
  return muted;
}

export function setMuted(val) {
  muted = Boolean(val);
  saveMuted(muted);
  if (master && ctx) {
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(muted ? 0 : 0.75, now, 0.02);
  }
  listeners.forEach(fn => { try { fn(muted); } catch {} });
  return muted;
}

export function toggleMute() {
  initSound();
  return setMuted(!muted);
}

export function onMuteChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function ready() {
  if (muted) return false;
  if (!ctx) initSound();
  if (!ctx || !master) return false;
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx.state !== "closed";
}

function playNoise({ start = 0, dur = 0.2, filterType = "bandpass", freq = 1200, freqEnd = null, q = 1.2, gain = 0.1, attack = 0.02 }) {
  const now = ctx.currentTime + start;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  // Pick a random slice inside the 2s noise buffer so repeated sounds never phase-match
  const offset = Math.random() * Math.max(0.1, noiseBuf.duration - dur - 0.05);

  const filt = ctx.createBiquadFilter();
  filt.type = filterType;
  filt.frequency.setValueAtTime(freq, now);
  if (freqEnd != null) filt.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + dur);
  filt.Q.value = q;

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(gain, now + Math.min(attack, dur * 0.45));
  env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  src.connect(filt).connect(env).connect(master);
  src.start(now, offset, dur + 0.02);
}

function playTone({ start = 0, dur = 0.2, type = "sine", freq = 440, freqEnd = null, gain = 0.06, attack = 0.008 }) {
  const now = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (freqEnd != null) osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), now + dur);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(gain, now + Math.min(attack, dur * 0.4));
  env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  osc.connect(env).connect(master);
  osc.start(now);
  osc.stop(now + dur + 0.03);
}

function hashStr(s = "") {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) % 1000 / 1000; // 0..1
}

export const sfx = {
  /** Soft paper page-turn swish (~340ms). */
  flip() {
    if (!ready()) return;
    // Main paper sweep over the spine
    playNoise({ start: 0, dur: 0.22, filterType: "bandpass", freq: 620, freqEnd: 1750, q: 1.15, gain: 0.13, attack: 0.065 });
    playNoise({ start: 0.14, dur: 0.24, filterType: "bandpass", freq: 1600, freqEnd: 740, q: 1.35, gain: 0.095, attack: 0.03 });
    // Fine page-edge whisper
    playNoise({ start: 0.07, dur: 0.16, filterType: "highpass", freq: 2700, freqEnd: 1900, q: 0.7, gain: 0.038, attack: 0.04 });
    // Soft paper settle onto the left spread
    playTone({ start: 0.24, dur: 0.095, type: "sine", freq: 118, freqEnd: 64, gain: 0.045, attack: 0.008 });
  },

  /** Light paper-tab "thup" as card index `i` pops upright. */
  pop(i = 0) {
    if (!ready()) return;
    const step = (Number(i) || 0) % 6;
    const jitter = (Math.random() - 0.5) * 0.05;
    const mul = 1 + step * 0.065 + jitter;
    // Hollow cardstock tab thup
    playTone({ start: 0, dur: 0.085, type: "triangle", freq: 185 * mul, freqEnd: 108 * mul, gain: 0.085, attack: 0.005 });
    playTone({ start: 0.004, dur: 0.055, type: "sine", freq: 340 * mul, freqEnd: 210 * mul, gain: 0.03, attack: 0.004 });
    // Brief crease-fold rustle
    playNoise({ start: 0, dur: 0.055, filterType: "bandpass", freq: 1450 * mul, freqEnd: 2100 * mul, q: 2.1, gain: 0.055, attack: 0.006 });
  },

  /** Tiny tactile paper crinkle/tick when tapping a named SVG part. */
  tap(partName = "") {
    if (!ready()) return;
    const h = hashStr(String(partName));
    const small = /eye|nose|ear|pupil|clasp|rivet|star|flower|crown/i.test(partName);
    const baseF = (small ? 2700 : 1850) + h * 700;
    const tickF = (small ? 540 : 390) + h * 150;
    // Crisp micro-crinkle
    playNoise({ start: 0, dur: 0.038, filterType: "bandpass", freq: baseF, freqEnd: baseF * 0.72, q: 2.6, gain: 0.075, attack: 0.003 });
    // Gentle cardstock flick
    playTone({ start: 0, dur: 0.036, type: "sine", freq: tickF, freqEnd: tickF * 0.65, gain: 0.045, attack: 0.003 });
  },

  /** Soft watercolour brush swish + warm two-note pastel lift on recolour. */
  paint() {
    if (!ready()) return;
    playNoise({ start: 0, dur: 0.14, filterType: "bandpass", freq: 920, freqEnd: 2450, q: 1.4, gain: 0.075, attack: 0.025 });
    playTone({ start: 0.03, dur: 0.24, type: "sine", freq: 659.25, gain: 0.042, attack: 0.01 }); // E5
    playTone({ start: 0.085, dur: 0.30, type: "sine", freq: 987.77, gain: 0.036, attack: 0.01 }); // B5
    playTone({ start: 0.085, dur: 0.18, type: "triangle", freq: 1975.53, gain: 0.012, attack: 0.015 });
  },

  /** Gentle storybook chime when toggling night mode (true = dusk, false = dawn). */
  night(on = true) {
    if (!ready()) return;
    // Warm lullaby descent for night, sunlit rising fifths for morning
    const notes = on ? [880.0, 659.25, 587.33, 493.88] : [523.25, 659.25, 783.99, 1046.5];
    const gap = on ? 0.105 : 0.08;
    const dur = on ? 0.95 : 0.65;
    notes.forEach((f, idx) => {
      const t = idx * gap;
      playTone({ start: t, dur, type: "sine", freq: f, gain: 0.052 * (1 - idx * 0.08), attack: 0.014 });
      playTone({ start: t + 0.006, dur: dur * 0.5, type: "sine", freq: f * 2, gain: 0.014, attack: 0.018 });
    });
  },

  /** Delicate music-box twinkle for crown / hat / flower attachment. */
  twinkle() {
    if (!ready()) return;
    const notes = [987.77, 1244.51, 1479.98, 1975.53]; // B5 D#6 F#6 B6
    notes.forEach((f, idx) => {
      const t = idx * 0.054;
      playTone({ start: t, dur: 0.42, type: "sine", freq: f, gain: 0.042 * (1 - idx * 0.06), attack: 0.008 });
      playTone({ start: t, dur: 0.18, type: "triangle", freq: f * 2, gain: 0.011, attack: 0.008 });
    });
  },

  /** Warm hardcover board swing + first-page breath when opening the book cover. */
  coverOpen() {
    if (!ready()) return;
    playTone({ start: 0, dur: 0.16, type: "sine", freq: 105, freqEnd: 56, gain: 0.075, attack: 0.015 });
    playNoise({ start: 0.04, dur: 0.36, filterType: "lowpass", freq: 680, freqEnd: 1350, q: 0.9, gain: 0.095, attack: 0.09 });
    playNoise({ start: 0.28, dur: 0.26, filterType: "bandpass", freq: 1300, freqEnd: 650, q: 1.2, gain: 0.07, attack: 0.04 });
  },

  get muted() { return isMuted(); },
  set muted(v) { setMuted(v); },
};

/** Optional helper: creates a compact mute toggle button matching book's .bar style. */
export function createMuteButton() {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "pt-mute-btn";
  const sync = m => {
    btn.textContent = m ? "🔇 sfx" : "🔔 sfx";
    btn.title = m ? "Unmute paper sound effects" : "Mute paper sound effects";
    btn.classList.toggle("on", !m);
    btn.setAttribute("aria-pressed", String(!m));
  };
  sync(muted);
  onMuteChange(sync);
  btn.addEventListener("click", () => {
    const nowMuted = toggleMute();
    if (!nowMuted) sfx.tap("button");
  });
  return btn;
}
