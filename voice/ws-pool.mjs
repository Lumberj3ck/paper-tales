// Shared multiplexed WebSocket client pool for Gradium Realtime APIs (TTS & STT).
// Uses Node >=22 global WebSocket; API key stays strictly server-side in the x-api-key header.
import { loadEnv } from "../pipeline/f13.mjs";

const CONNECT_TIMEOUT_MS = 10_000;
const IDLE_CLOSE_MS = 45_000;

export function gradiumToken() {
  const env = loadEnv();
  const token = env.GRADIUM_API_TOKEN || env.GRADIUM_API_KEY;
  if (!token) throw Object.assign(new Error("GRADIUM_API_TOKEN missing"), { status: 503 });
  return token;
}

export function gradiumWsUrl(path) {
  const host = process.env.GRADIUM_HOST || "api.gradium.ai";
  return `wss://${host}${path}`;
}

export class GradiumWsPool {
  constructor(path, { idleMs = IDLE_CLOSE_MS } = {}) {
    this.path = path;
    this.idleMs = idleMs;
    this.ws = null;
    this.connecting = null;
    this.active = new Map(); // client_req_id -> { onMessage, onError }
    this.seq = 0;
    this.idleTimer = null;
  }

  _clearIdle() {
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
  }

  _scheduleIdle() {
    this._clearIdle();
    if (this.active.size > 0 || !this.ws) return;
    this.idleTimer = setTimeout(() => {
      if (this.active.size === 0) this.close();
    }, this.idleMs);
    this.idleTimer.unref?.();
  }

  async ensureOpen() {
    this._clearIdle();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return { ws: this.ws, reused: true };
    if (this.connecting) return { ws: await this.connecting, reused: false };

    const token = gradiumToken();
    const url = gradiumWsUrl(this.path);

    this.connecting = new Promise((resolve, reject) => {
      const ws = new WebSocket(url, { headers: { "x-api-key": token } });
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { ws.close(); } catch {}
        reject(Object.assign(new Error(`Gradium WS connect timeout (${this.path})`), { status: 504 }));
      }, CONNECT_TIMEOUT_MS);

      ws.addEventListener("open", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.ws = ws;
        resolve(ws);
      });

      ws.addEventListener("message", ev => {
        let msg;
        try { msg = JSON.parse(typeof ev.data === "string" ? ev.data : Buffer.from(ev.data).toString("utf8")); }
        catch { return; }

        const reqId = msg.client_req_id;
        let entry = reqId ? this.active.get(reqId) : null;
        if (!entry && !reqId && this.active.size === 1) entry = this.active.values().next().value;

        if (!entry) {
          if (msg.type === "error") this._failAll(new Error(`Gradium WS error: ${msg.message || JSON.stringify(msg)}`));
          return;
        }
        if (msg.type === "end_of_stream" || msg.type === "error") {
          this.active.delete(entry.reqId);
          this._scheduleIdle();
        }
        entry.onMessage(msg);
      });

      ws.addEventListener("error", ev => {
        const err = Object.assign(new Error(`Gradium WS error (${this.path}): ${ev?.message || "connection error"}`), { status: 502 });
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        } else if (this.ws === ws) {
          this.ws = null;
          this._failAll(err);
        }
      });

      ws.addEventListener("close", ev => {
        const err = Object.assign(new Error(`Gradium WS closed (${ev.code}${ev.reason ? `: ${ev.reason}` : ""})`), { status: 502 });
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        } else if (this.ws === ws) {
          this.ws = null;
          this._failAll(err);
        }
      });
    });

    try {
      const ws = await this.connecting;
      return { ws, reused: false };
    } finally {
      this.connecting = null;
    }
  }

  _failAll(err) {
    const entries = [...this.active.values()];
    this.active.clear();
    this._clearIdle();
    for (const e of entries) e.onError(err);
  }

  /** Pre-warm the WebSocket connection without blocking the caller. */
  warmup() {
    this.ensureOpen().then(() => this._scheduleIdle()).catch(() => {});
  }

  /**
   * Open a multiplexed logical request on the shared WebSocket.
   * Sends the setup message (stamped with client_req_id + close_ws_on_eos: false).
   */
  async openRequest(setup, { onMessage, onError }) {
    const { ws, reused } = await this.ensureOpen();
    const reqId = `r${++this.seq}-${Date.now().toString(36)}`;
    const entry = { reqId, onMessage, onError };
    this.active.set(reqId, entry);

    const send = payload => {
      if (ws.readyState !== WebSocket.OPEN) {
        throw Object.assign(new Error("Gradium WS not open"), { status: 502 });
      }
      ws.send(JSON.stringify({ ...payload, client_req_id: reqId }));
    };

    try {
      send({ ...setup, type: "setup", close_ws_on_eos: false });
    } catch (err) {
      this.active.delete(reqId);
      this._scheduleIdle();
      throw err;
    }

    return {
      reqId,
      reused,
      send,
      release: () => {
        if (this.active.delete(reqId)) this._scheduleIdle();
      },
    };
  }

  close() {
    this._clearIdle();
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      try { ws.close(); } catch {}
    }
    this._failAll(new Error("Gradium WS pool closed"));
  }
}

export const ttsPool = new GradiumWsPool("/api/speech/tts");
export const asrPool = new GradiumWsPool("/api/speech/asr");

export function closeGradiumPools() {
  ttsPool.close();
  asrPool.close();
}
