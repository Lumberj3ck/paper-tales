// Loopback-only local API credential manager for self-hosted Paper Tales.
// - GET  /api/settings/keys  → returns masked status ONLY (never raw secret values)
// - POST /api/settings/keys  → validates, applies live to process.env, and saves to local .env (mode 0600)
import { existsSync, readFileSync } from "node:fs";
import { writeFile, rename, chmod } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { loadEnv } from "./f13.mjs";

const ENV_PATH = fileURLToPath(new URL("../.env", import.meta.url));
const ALLOWED_KEYS = [
  "ESPRESSO_API_KEY",
  "ESPRESSO_BASE_URL",
  "GOOGLE_AI_STUDIO",
  "GRADIUM_API_TOKEN",
];

function isLoopbackAddress(addr) {
  const ip = String(addr || "");
  return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
}

function isLocalOrigin(origin) {
  if (!origin) return true;
  try {
    const u = new URL(origin);
    return u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
  } catch {
    return false;
  }
}

function maskSecret(val) {
  const s = String(val || "").trim();
  if (!s) return "";
  if (s.length <= 6) return "••••";
  return `••••${s.slice(-4)}`;
}

function validateUrl(raw) {
  const u = new URL(raw);
  const allowCustom = process.env.ESPRESSO_ALLOW_CUSTOM_BASE === "1";
  const trustedHost =
    u.hostname === "f13.app" || u.hostname.endsWith(".f13.app") ||
    u.hostname === "f13.ai" || u.hostname.endsWith(".f13.ai") ||
    u.hostname.endsWith(".a.run.app");
  if (u.protocol !== "https:" || (!trustedHost && !allowCustom)) {
    throw new Error("ESPRESSO_BASE_URL must be an HTTPS F13 / Cloud Run endpoint");
  }
  return u.href.replace(/\/+$/, "");
}

function sanitizeEnvValue(key, raw) {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  if (/[\r\n\0]/.test(s) || s.length > 512) {
    throw new Error(`Invalid characters or length for ${key}`);
  }
  if (key === "ESPRESSO_BASE_URL") return validateUrl(s);
  return s;
}

function getStatusSnapshot() {
  loadEnv();
  const espressoKey = (process.env.ESPRESSO_API_KEY || "").trim();
  const espressoBase = (process.env.ESPRESSO_BASE_URL || "").trim();
  const geminiKey = (process.env.GOOGLE_AI_STUDIO || process.env.GEMINI_API_KEY || "").trim();
  const gradiumKey = (process.env.GRADIUM_API_TOKEN || "").trim();

  return {
    ok: true,
    localOnly: true,
    providers: {
      f13: {
        ready: Boolean(espressoKey && espressoBase),
        keyConfigured: Boolean(espressoKey),
        keyHint: maskSecret(espressoKey),
        baseUrl: espressoBase,
      },
      gemini: {
        ready: Boolean(geminiKey),
        keyConfigured: Boolean(geminiKey),
        keyHint: maskSecret(geminiKey),
      },
      gradium: {
        ready: Boolean(gradiumKey),
        keyConfigured: Boolean(gradiumKey),
        keyHint: maskSecret(gradiumKey),
      },
    },
  };
}

async function persistEnvUpdates(updates) {
  const existingLines = existsSync(ENV_PATH)
    ? readFileSync(ENV_PATH, "utf8").split(/\r?\n/)
    : [];

  const remaining = new Map(Object.entries(updates));
  const outLines = [];

  for (const line of existingLines) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (m && remaining.has(m[1])) {
      const nextVal = remaining.get(m[1]);
      remaining.delete(m[1]);
      if (nextVal !== null) {
        outLines.push(`${m[1]}=${nextVal}`);
      }
      continue;
    }
    outLines.push(line);
  }

  for (const [k, v] of remaining.entries()) {
    if (v !== null) outLines.push(`${k}=${v}`);
  }

  while (outLines.length && outLines[outLines.length - 1] === "") outLines.pop();
  const content = outLines.join("\n") + "\n";
  const tmpPath = `${ENV_PATH}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmpPath, content, { encoding: "utf8", mode: 0o600 });
  await chmod(tmpPath, 0o600).catch(() => {});
  await rename(tmpPath, ENV_PATH);
}

/**
 * Handle /api/settings/keys requests (strictly loopback-only).
 * Returns true if handled.
 */
export async function handleSettings(req, res, url, send, readJson) {
  if (url.pathname !== "/api/settings/keys") return false;

  const noStore = { "Cache-Control": "private, no-store" };

  if (!isLoopbackAddress(req.socket?.remoteAddress) || !isLocalOrigin(req.headers.origin)) {
    send(res, 403, { error: "Settings API is restricted to localhost (127.0.0.1)" }, "application/json; charset=utf-8", noStore);
    return true;
  }

  if (req.method === "GET") {
    send(res, 200, getStatusSnapshot(), "application/json; charset=utf-8", noStore);
    return true;
  }

  if (req.method === "POST") {
    let body;
    try {
      body = await readJson(req, 8_192);
    } catch (e) {
      send(res, e.status || 400, { error: e.message }, "application/json; charset=utf-8", noStore);
      return true;
    }

    const updates = {};
    try {
      for (const key of ALLOWED_KEYS) {
        if (!Object.prototype.hasOwnProperty.call(body, key)) continue;
        const raw = body[key];
        if (raw === null) {
          updates[key] = null;
        } else {
          const clean = sanitizeEnvValue(key, raw);
          if (clean) updates[key] = clean;
        }
      }
    } catch (e) {
      send(res, 400, { error: e.message }, "application/json; charset=utf-8", noStore);
      return true;
    }

    if (Object.keys(updates).length) {
      loadEnv();
      for (const [k, v] of Object.entries(updates)) {
        if (v === null) {
          delete process.env[k];
          if (k === "GOOGLE_AI_STUDIO") delete process.env.GEMINI_API_KEY;
        } else {
          process.env[k] = v;
          if (k === "GOOGLE_AI_STUDIO") process.env.GEMINI_API_KEY = v;
        }
      }
      await persistEnvUpdates(updates);
    }

    send(res, 200, getStatusSnapshot(), "application/json; charset=utf-8", noStore);
    return true;
  }

  send(res, 405, { error: "method not allowed" }, "application/json; charset=utf-8", noStore);
  return true;
}
