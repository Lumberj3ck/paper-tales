// Paper Tales browser event tracker: tiny batched POST /api/event with sendBeacon flush.
// Usage in book/book.js:
//   import { track, setBook } from "../events/track.js";
//   setBook(storyId);
//   track("recolor", { asset: c.asset, part: g.dataset.part, value: hex });

const FLUSH_MS = 400;
const BATCH_SIZE = 8;

let endpoint = "/api/event";
let currentBook = "";
let queue = [];
let timer = null;

function makeSession() {
  try {
    const existing = sessionStorage.getItem("paperTales.session");
    if (existing) return existing;
    const id = (crypto.randomUUID?.() || Math.random().toString(36).slice(2)).slice(0, 8);
    sessionStorage.setItem("paperTales.session", id);
    return id;
  } catch {
    return Math.random().toString(36).slice(2, 10);
  }
}

const SESSION = makeSession();

export const sessionId = () => SESSION;
export const setBook = book => { currentBook = String(book || ""); };
export const setEndpoint = url => { endpoint = url || "/api/event"; };

export function flushEvents({ beacon = false } = {}) {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!queue.length) return Promise.resolve();
  const batch = queue;
  queue = [];
  const payload = JSON.stringify({ events: batch });
  if (beacon && typeof navigator !== "undefined" && navigator.sendBeacon) {
    try {
      const ok = navigator.sendBeacon(endpoint, new Blob([payload], { type: "application/json" }));
      if (ok) return Promise.resolve();
    } catch { /* fall through to fetch */ }
  }
  return fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: payload,
    keepalive: true,
  }).then(() => {}).catch(() => {});
}

export function track(kind, data = {}) {
  if (!kind) return;
  queue.push({
    ts: Date.now(),
    session: data.session || SESSION,
    book: data.book ?? currentBook,
    kind: String(kind),
    asset: data.asset ?? "",
    part: data.part ?? "",
    value: data.value ?? "",
    ms: Number.isFinite(data.ms) ? Math.round(data.ms) : 0,
  });
  if (queue.length >= BATCH_SIZE) {
    flushEvents();
  } else if (!timer) {
    timer = setTimeout(() => flushEvents(), FLUSH_MS);
  }
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushEvents({ beacon: true });
  });
  addEventListener("pagehide", () => flushEvents({ beacon: true }));
}
