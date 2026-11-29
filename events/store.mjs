// Resilient ClickHouse (chDB) client: keeps one persistent worker.py process, queues writes,
// retries on failure, and never throws unhandled errors into the pipeline server.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const DIR = fileURLToPath(new URL("./", import.meta.url));
const PYTHON = process.env.EVENTS_PYTHON || `${DIR}.venv/bin/python`;
const WORKER = `${DIR}worker.py`;
const DATA_DIR = process.env.EVENTS_DATA_DIR || `${DIR}data`;

const MAX_QUEUE = 2000;
const FLUSH_DELAY_MS = 180;
const REQ_TIMEOUT_MS = 10_000;

export const VALID_KINDS = new Set([
  "book_open", "page_view", "f13_draw", "gemini_plan",
  "recolor", "attach", "night", "narrate", "part_dialogue", "voice_edit", "take_home",
]);

export const SCHEMA_SQL = `CREATE TABLE paper_tales.events (
  ts      DateTime64(3) DEFAULT now64(3),
  session String,
  book    String,
  kind    LowCardinality(String),
  asset   String,
  part    String,
  value   String,
  ms      UInt32
) ENGINE = MergeTree()
ORDER BY (kind, ts)`;

export const QUERIES = [
  {
    id: "top_recolors",
    title: "Most recoloured parts & their colours",
    note: "Every direct tap repaint across all spreads, grouped by character and named SVG part.",
    sql: `SELECT
  asset,
  part,
  count() AS edits,
  groupArray(value) AS colours
FROM paper_tales.events
WHERE kind = 'recolor' AND value != 'reset'
GROUP BY asset, part
ORDER BY edits DESC, asset, part
LIMIT 12`,
  },
  {
    id: "f13_latency",
    title: "F13 vector draw latency: fresh vs cached",
    note: "Fresh F13 Espresso generation times (from pipeline/cache metadata) alongside live cached hits.",
    sql: `SELECT
  part AS source,
  count() AS draws,
  round(avg(ms)) AS avg_ms,
  round(quantile(0.5)(ms)) AS p50_ms,
  max(ms) AS max_ms
FROM paper_tales.events
WHERE kind = 'f13_draw'
GROUP BY source
ORDER BY avg_ms DESC`,
  },
  {
    id: "book_activity",
    title: "Pages read & edits per book",
    note: "Live reading sessions, page turns, edits (recolours, accessories, night, dialogue) and take-home prints.",
    sql: `SELECT
  book,
  uniqExact(session) AS sessions,
  countIf(kind = 'page_view') AS page_views,
  round(
    countIf(kind = 'page_view') / greatest(uniqExact(session), 1),
    1
  ) AS pages_per_session,
  countIf(kind IN (
    'recolor', 'attach', 'night', 'part_dialogue', 'voice_edit'
  )) AS edits,
  countIf(kind = 'take_home') AS prints
FROM paper_tales.events
WHERE book != '' AND kind != 'f13_draw'
GROUP BY book
ORDER BY page_views DESC`,
  },
  {
    id: "voice_ops",
    title: "Voice utterances → edit ops",
    note: "Spoken requests translated by Gemini against each asset's real SVG part names.",
    sql: `SELECT
  formatDateTime(ts, '%H:%i:%S') AS time,
  book,
  value AS utterance,
  part AS ops,
  ms
FROM paper_tales.events
WHERE kind = 'voice_edit'
ORDER BY ts DESC
LIMIT 12`,
  },
  {
    id: "event_mix",
    title: "Event mix & latency by kind",
    note: "Full breakdown of every row currently stored in the MergeTree table.",
    sql: `SELECT
  kind,
  count() AS events,
  uniqExact(session) AS sessions,
  round(avgIf(ms, ms > 0)) AS avg_ms
FROM paper_tales.events
GROUP BY kind
ORDER BY events DESC`,
  },
];

const SUMMARY_SQL = `SELECT
  version() AS version,
  count() AS total_events,
  uniqExact(session) AS sessions,
  uniqExactIf(book, book != '') AS books,
  min(ts) AS first_ts,
  max(ts) AS last_ts
FROM paper_tales.events`;

const PARTS_SQL = `SELECT
  count() AS active_parts,
  coalesce(sum(rows), 0) AS rows_on_disk,
  coalesce(sum(bytes_on_disk), 0) AS bytes_on_disk
FROM system.parts
WHERE database = 'paper_tales' AND table = 'events' AND active`;

let proc = null;
let readyPromise = null;
let version = null;
let nextId = 1;
const pending = new Map(); // id -> { resolve, reject, timer }
const queue = [];
let flushTimer = null;
let flushPromise = null;
let backoffMs = 1000;
let retryAfter = 0;
let lastWarn = 0;
let lastError = null;

function warnOnce(msg) {
  const now = Date.now();
  if (now - lastWarn > 10_000) {
    lastWarn = now;
    console.warn(`[events/clickhouse] ${msg}`);
  }
}

function rejectPending(err) {
  for (const [id, p] of pending) {
    clearTimeout(p.timer);
    p.reject(err);
    pending.delete(id);
  }
}

function ensureWorker() {
  if (readyPromise) return readyPromise;
  if (Date.now() < retryAfter) {
    return Promise.reject(new Error(lastError || "ClickHouse worker cooling down after failure"));
  }
  if (!existsSync(PYTHON)) {
    lastError = `chDB Python venv not found at ${PYTHON}`;
    retryAfter = Date.now() + 15_000;
    warnOnce(lastError);
    return Promise.reject(new Error(lastError));
  }

  readyPromise = new Promise((resolve, reject) => {
    let settled = false;
    const child = spawn(PYTHON, [WORKER, DATA_DIR], { stdio: ["pipe", "pipe", "pipe"] });
    proc = child;
    child.unref();

    const rl = createInterface({ input: child.stdout });
    const startTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        lastError = "ClickHouse worker startup timeout";
        try { child.kill("SIGTERM"); } catch {}
        reject(new Error(lastError));
      }
    }, 15_000);

    rl.on("line", line => {
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      if (msg.ready && !settled) {
        settled = true;
        clearTimeout(startTimer);
        version = msg.version || "chDB";
        backoffMs = 1000;
        lastError = null;
        resolve(child);
        return;
      }
      const req = pending.get(msg.id);
      if (!req) return;
      pending.delete(msg.id);
      clearTimeout(req.timer);
      if (msg.ok) req.resolve(msg);
      else req.reject(new Error(msg.error || "ClickHouse query error"));
    });

    child.stderr.on("data", chunk => {
      const text = chunk.toString("utf8").trim();
      if (text && !/^(Warning|NOTE)/i.test(text)) warnOnce(text.slice(0, 220));
    });

    const onDown = errMsg => {
      clearTimeout(startTimer);
      if (proc === child) { proc = null; readyPromise = null; }
      lastError = errMsg;
      retryAfter = Date.now() + backoffMs;
      backoffMs = Math.min(backoffMs * 2, 30_000);
      const err = new Error(errMsg);
      if (!settled) { settled = true; reject(err); }
      rejectPending(err);
      warnOnce(errMsg);
    };

    child.on("error", e => onDown(`spawn failed: ${e.message}`));
    child.on("exit", (code, sig) => {
      if (proc === child || !settled) onDown(`worker exited (code=${code}, sig=${sig})`);
    });
  });

  return readyPromise;
}

async function rpc(payload) {
  const child = await ensureWorker();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error("ClickHouse request timed out"));
    }, REQ_TIMEOUT_MS);
    pending.set(id, { resolve, reject, timer });
    try {
      child.stdin.write(JSON.stringify({ id, ...payload }) + "\n");
    } catch (e) {
      clearTimeout(timer);
      pending.delete(id);
      reject(e);
    }
  });
}

export function normalizeEvent(ev) {
  if (!ev || typeof ev !== "object") return null;
  const kind = String(ev.kind || "").trim().slice(0, 32);
  if (!kind) return null;
  const msNum = Number(ev.ms);
  return {
    ts: ev.ts ?? Date.now(),
    session: String(ev.session || "").slice(0, 64),
    book: String(ev.book || "").slice(0, 64),
    kind,
    asset: String(ev.asset || "").slice(0, 64),
    part: String(ev.part || "").slice(0, 128),
    value: String(ev.value ?? "").slice(0, 512),
    ms: Number.isFinite(msNum) && msNum > 0 ? Math.round(msNum) : 0,
  };
}

export function enqueueEvents(list) {
  const arr = Array.isArray(list) ? list : [list];
  let accepted = 0;
  for (const raw of arr) {
    const clean = normalizeEvent(raw);
    if (!clean) continue;
    if (queue.length >= MAX_QUEUE) {
      queue.shift();
      warnOnce(`queue full (${MAX_QUEUE}), dropping oldest event`);
    }
    queue.push(clean);
    accepted++;
  }
  if (accepted && !flushTimer) {
    flushTimer = setTimeout(() => { flushTimer = null; flush().catch(() => {}); }, FLUSH_DELAY_MS);
    flushTimer.unref?.();
  }
  return accepted;
}

export async function flush() {
  if (flushPromise) {
    await flushPromise;
    if (!queue.length) return { flushed: 0, queued: 0 };
  }
  if (!queue.length) return { flushed: 0, queued: 0 };
  const batch = queue.splice(0, 500);
  const run = (async () => {
    try {
      await rpc({ op: "insert", rows: batch });
      return { flushed: batch.length, queued: queue.length };
    } catch (e) {
      // Re-queue at front (bounded) so events aren't lost during a transient blip
      const room = Math.max(0, MAX_QUEUE - queue.length);
      if (room > 0) queue.unshift(...batch.slice(-room));
      warnOnce(`insert failed (${e.message}); ${queue.length} queued`);
      return { flushed: 0, queued: queue.length, error: e.message };
    } finally {
      flushPromise = null;
      if (queue.length && !flushTimer && Date.now() >= retryAfter) {
        flushTimer = setTimeout(() => { flushTimer = null; flush().catch(() => {}); }, FLUSH_DELAY_MS);
        flushTimer.unref?.();
      }
    }
  })();
  flushPromise = run;
  return run;
}

export async function querySql(sql) {
  return rpc({ op: "query", sql });
}

export async function getStats() {
  if (flushPromise) await flushPromise;
  while (queue.length) {
    const r = await flush();
    if (r.error) break;
  }
  const [summaryRes, partsRes, ...queryRes] = await Promise.all([
    querySql(SUMMARY_SQL),
    querySql(PARTS_SQL),
    ...QUERIES.map(q => querySql(q.sql)),
  ]);
  const summary = summaryRes.rows[0] || {
    version: version || "chDB", total_events: 0, sessions: 0, books: 0, first_ts: null, last_ts: null,
  };
  const storage = partsRes.rows[0] || { active_parts: 0, rows_on_disk: 0, bytes_on_disk: 0 };
  return {
    ok: true,
    engine: `ClickHouse ${summary.version || version} (chDB MergeTree)`,
    version: summary.version || version,
    table: "paper_tales.events",
    schema: SCHEMA_SQL,
    storage,
    summary,
    queued: queue.length,
    queries: QUERIES.map((q, i) => ({
      id: q.id,
      title: q.title,
      note: q.note,
      sql: q.sql,
      columns: queryRes[i].columns,
      rows: queryRes[i].rows,
      elapsed_ms: queryRes[i].elapsed_ms,
    })),
    generated_at: new Date().toISOString(),
  };
}

export function storeStatus() {
  return { running: Boolean(proc), version, queued: queue.length, lastError };
}

export async function closeStore() {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  if (queue.length && proc) await flush().catch(() => {});
  if (proc) {
    const child = proc;
    proc = null;
    readyPromise = null;
    try { child.stdin.end(); } catch {}
    await new Promise(resolve => {
      const t = setTimeout(() => { try { child.kill("SIGTERM"); } catch {} resolve(); }, 1500);
      child.once("exit", () => { clearTimeout(t); resolve(); });
    });
  }
}

process.on("exit", () => { if (proc) try { proc.kill("SIGTERM"); } catch {} });
