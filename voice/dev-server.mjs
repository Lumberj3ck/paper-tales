// Standalone dev server for voice/ on port 5182: mounts routes.mjs + serves popup-book/ statically.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "../pipeline/f13.mjs";
import { handleVoice } from "./routes.mjs";

loadEnv();
const PORT = Number(process.env.PORT) || 5182;
const ROOT = fileURLToPath(new URL("../", import.meta.url)); // popup-book/
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    if (await handleVoice(req, res, url)) return;

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "method not allowed" }));
    }

    const rel = decodeURIComponent(url.pathname);
    let file = normalize(join(ROOT, rel));
    if (!file.startsWith(ROOT) || rel.split("/").some(s => s.startsWith("."))) {
      res.writeHead(403, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "forbidden" }));
    }
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": MIME[extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(body);
  } catch (e) {
    if (!res.headersSent) {
      res.writeHead(e.code === "ENOENT" ? 404 : (e.status || 500), { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: e.code === "ENOENT" ? "not found" : e.message }));
    }
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Paper Tales voice demo on http://127.0.0.1:${PORT}/voice/`);
});
