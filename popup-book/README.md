# Paper Tales (`popup-book/`)

> See the root [`README.md`](../README.md) for showcase screenshots, full SVG-only feature breakdown, partner matrix, and API reference.

## Quickstart

Requires **Node.js ≥ 22** (zero runtime npm dependencies) and **Chrome / Chromium**.

```bash
node pipeline/server.mjs
```

Open **http://localhost:5190/** (live 3D landing frontispiece & 12-book animal-first library) or **http://localhost:5190/book/?starter=pip**.

### URL Parameters on `/book/`
- `?starter=pip|ember|barnaby-bakery|lulu|pebble-winter|mochi-wonderland|ollie-coral|fennec-dunes|willow-fawn|bramble|ugly-duckling|little-prince`
- `?page=1..5`, `?cover=1`, `?twist=<idea>`, `?world=forest|meadow|ocean|desert|winter|wonderland|starlight`, `?recolor=pip.scarf:%23a3412c`

### Included Standalone & Diagnostic Views
- **Main Landing & 12-Book Library:** http://localhost:5190/
- **3D Paper Theatre Reader:** http://localhost:5190/book/?starter=pip
- **ClickHouse (`chDB`) Live SQL Query Screen:** http://localhost:5190/events/
- **Pose & Joint Playground:** http://localhost:5190/poses/
- **Night Mode & Accessories Playground:** http://localhost:5190/night/
- **Gradium Realtime Voice Demo:** http://localhost:5190/voice/
- **Cut-Out Cast Sheet Sandbox:** http://localhost:5190/castsheet/

## Module Map

| Path | Responsibility |
|---|---|
| `index.html`, `landing/` | Live 3D open-book landing frontispiece, story composer, and 12-volume heirloom hardcover library across 7 worlds |
| `book/index.html`, `book/book.js`, `book/dialogue.js`, `book/vector-magic.js` | 60 FPS CSS 3D paper theatre reader (detached off-DOM spread pool), play-first semantic part dialogue, live CIE-Lab vector repainting, and Dress-Up popover |
| `src/paperize.js`, `src/worlds.js`, `src/paper.css` | Named-part SVG parser, face-safe simplification, CIE-Lab palette harmonizer, 7 world themes, zero-filter pure-vector styling |
| `poses/poses.js` | Pure-JS SVG outline sampler locating anatomical joints (neck, ear bases, tail root, wing shoulder), 5 mood poses, and WAAPI additive part wiggles |
| `night/night.js`, `attach.js`, `mention.mjs`, `accessories.mjs` | Reversible ~560 ms Lab moonlit palette shift, celestial starfield, CTM head-contour accessory fitting (`crown`, `hat`, `flower`), and Gemini minimal story rewrites |
| `castsheet/castsheet.js`, `castsheet/puppet.js` | Browser geometry pipeline (`Path2D` → exact 2D EDT → exterior flood-fill → Marching Squares → Taubin + RDP + Centripetal Catmull–Rom Béziers) generating 1:1 A4 stand-up sheets, hairline Cricut/laser SVGs, and multi-limb split-pin movable paper puppets |
| `take-home/takehome.js` | In-book print overlay bridging live book state (recolors + accessories) to `castsheet/castsheet.js` and `castsheet/puppet.js` |
| `pipeline/server.mjs`, `f13.mjs`, `planner.mjs`, `parts.mjs` | Loopback Node HTTP server, F13 Espresso parallel queue + `sha256` disk SVG cache (230+ assets), Gemini `gemini-3.8-flash` story planner + `normalizeStory()`, and scenery scrubber |
| `voice/tts.mjs`, `ws-pool.mjs`, `asr.mjs`, `routes.mjs`, `client.js` | Gradium Realtime WebSocket TTS (`wss://api.gradium.ai/api/speech/tts`, pooled connections + REST fallback, 4 mood-tuned storyteller voices, disk WAV cache) & Realtime ASR endpoints |
| `events/store.mjs`, `worker.py`, `routes.mjs`, `track.js`, `index.html` | Embedded ClickHouse (`chDB` MergeTree) event log & live 5-query SQL dashboard |
| `submission/` | Hackathon form copy (`SUBMISSION.md`), stage & 2-min video script (`DEMO_SCRIPT.md`), and submission checklist (`CHECKLIST.md`) |
