// HTTP route handler for Paper Tales ClickHouse event log (mount in pipeline/server.mjs).
// Usage in pipeline/server.mjs:
//   import { handleEvents, recordEvent } from "../events/routes.mjs";
//   if (await handleEvents(req, res, url)) return;
//
// Endpoints:
//   POST /api/event         {kind, session?, book?, asset?, part?, value?, ms?, ts?}
//                           or [{...}, ...] or {events: [{...}]} → 202 {ok, accepted, queued}
//   GET  /api/events/stats  live results + exact SQL for 5 ClickHouse MergeTree queries
import { enqueueEvents, flush, getStats, storeStatus, closeStore } from "./store.mjs";

const EVENT_POST_PATHS = new Set(["/api/event", "/api/events"]);
const EVENT_STATS_PATH = "/api/events/stats";

function send(res, code, body, type = "application/json; charset=utf-8", extra = {}) {
  res.writeHead(code, { "Content-Type": type, "X-Content-Type-Options": "nosniff", ...extra });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function readJson(req, limit = 131_072) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > limit) throw Object.assign(new Error("body too large"), { status: 413 });
  }
  if (!raw.trim()) return null;
  try { return JSON.parse(raw); }
  catch { throw Object.assign(new Error("invalid JSON body"), { status: 400 }); }
}

/** In-process helper for pipeline/server.mjs (f13_draw, gemini_plan, etc.). Never throws. */
export function recordEvent(ev) {
  try { return enqueueEvents(ev); }
  catch { return 0; }
}

export { flush as flushEvents, closeStore as closeEvents };

/**
 * Handle POST /api/event(s) and GET /api/events/stats.
 * Returns true if the request was handled, false otherwise.
 */
export async function handleEvents(req, res, url = new URL(req.url, "http://x")) {
  const p = url.pathname;
  const isPostPath = EVENT_POST_PATHS.has(p);
  const isStatsPath = p === EVENT_STATS_PATH;
  if (!isPostPath && !isStatsPath) return false;

  if (req.method === "OPTIONS") {
    send(res, 204, "", "text/plain", {
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    return true;
  }

  try {
    if (req.method === "POST" && isPostPath) {
      const body = await readJson(req);
      if (!body) {
        send(res, 400, { ok: false, error: "empty body" });
        return true;
      }
      const list = Array.isArray(body) ? body : Array.isArray(body.events) ? body.events : [body];
      const accepted = enqueueEvents(list);
      if (!accepted) {
        send(res, 400, { ok: false, error: "each event needs a non-empty 'kind'" });
        return true;
      }
      if (url.searchParams.get("sync") === "1") await flush();
      send(res, 202, { ok: true, accepted, queued: storeStatus().queued });
      return true;
    }

    if (req.method === "GET" && isStatsPath) {
      try {
        const stats = await getStats();
        send(res, 200, stats, "application/json; charset=utf-8", { "Cache-Control": "no-store" });
      } catch (e) {
        send(res, 503, {
          ok: false,
          error: `ClickHouse unavailable: ${e.message}`,
          status: storeStatus(),
        });
      }
      return true;
    }

    send(res, 405, { ok: false, error: "method not allowed" });
    return true;
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 500, { ok: false, error: e.message });
    return true;
  }
}
