# Paper Tales

**Bedtime stories you can repaint, pose, hear react, and cut out into real paper puppets.**

Built for **Big Berlin Hack 2026** (**F13 — Interactive Graphics** track) on top of **F13 Espresso**'s native named-part vector graphics, **Gradium Realtime Voice API**, **ClickHouse (`chDB`)**, **Aikido Security**, and **Google Gemini**.

![Paper Tales — Live 3D Paper Theatre Frontispiece](docs/screenshots/01-landing-hero.png)

> **The problem:** Screen stories are passive. A child taps "next", the story ends, and the screen goes dark with nothing left in their hands.
> **Our answer:** Every illustration in Paper Tales is generated as a structured, named-part **F13 Espresso SVG** (`<!--head-->`, `<!--ear-->`, `<!--scarf-->`, `<!--wing membrane-->`, `<!--tail tip-->`). Because every character is real vector geometry rather than flat pixels, kids can poke any limb to hear it speak aloud via Gradium Realtime, repaint any garment across all five spreads in one tap, watch the exact same character pose by mood with zero visual drift, and print either a **1:1 A4 stand-up cast sheet**, an **articulated brass-brad movable paper puppet**, or a **hairline Cricut / laser SVG cut file** to hold and play with off-screen.

---

## Why Only Native Vectors (F13 Espresso) Can Do This

Flat raster image generators (PNG/WebP) cannot cleanly do **any** of these seven features without regenerating pixels, breaking character consistency, or producing jagged cut masks:

| Vector-Only Feature | How Paper Tales Uses F13 Named-Part SVGs | Code |
|---|---|---|
| **1. Articulated Brass-Brad Movable Paper Puppets** | Automatically decomposes an F13 character's named `<g>` groups into separate printable limb pieces (`Body`, `Head`, `Wing`, `Tail`), synthesizes hidden neck/hinge overlap tabs so pieces never gap when rotated, stamps 2 mm `Pin A / B / C` brass-brad crosshairs, and prints a miniature Assembly Guide at exact **A4 1:1** millimeter scale. | [`castsheet/puppet.js`](popup-book/castsheet/puppet.js), [`poses/poses.js`](popup-book/poses/poses.js) |
| **2. 1:1 A4 Die-Cut Sheets & Cricut / Laser Cut Files** | Runs a browser geometry pipeline (`Path2D` silhouette → Felzenszwalb–Huttenlocher exact 2D Euclidean Distance Transform → exterior flood-fill removing interior scissor snags → sub-pixel Marching Squares → Taubin smoothing + Ramer–Douglas–Peucker + Centripetal Catmull–Rom cubic Béziers) merged with dashed L-fold stand tabs. Print or save as A4 PDF via browser print dialog, or download the 1:1 SVG / hairline cutting-machine SVG directly. | [`castsheet/castsheet.js`](popup-book/castsheet/castsheet.js), [`take-home/takehome.js`](popup-book/take-home/takehome.js) |
| **3. Zero-Drift Geometric Mood Posing** | Pure-JS outline sampler (2–16 ms per card) locates real contact seams (`head↔body`, `ear↔head`, `tail↔body`, `wing↔shoulder`) directly from F13 path coordinates—no hand-rigging—and rotates parts (±15°) per spread mood (`calm`, `happy`, `scared`, `brave`, `sleepy`). It is literally the exact same fox or dragon across all five spreads, never regenerated. | [`poses/poses.js`](popup-book/poses/poses.js) |
| **4. Play-First Voiced Part Dialogue & Joint Wiggles** | Tap any named `.part` and it wiggles additively (`WAAPI composite: "add"`) around its real joint while speaking a part-, character-, mood-, and color-aware line both on-screen and aloud via **Gradium Realtime WebSocket TTS** (*"Careful, my baby dragon horns are brand new!"*, *"Ooh! My new ruby red scarf — I love it!"*). | [`book/dialogue.js`](popup-book/book/dialogue.js), [`book/book.js`](popup-book/book/book.js), [`voice/tts.mjs`](popup-book/voice/tts.mjs) |
| **5. Instant Cross-Spread CIE-Lab Vector Repainting** | Recoloring Pip's scarf or Ember's wing shifts lightness in **CIE Lab** across every matching part cluster (`scarf` + `scarf fringe`, `wing membrane` + `strut` + `spike`), preserving F13's multi-tone shading across all 5 spreads, Dress-Up, and Print Sheets instantaneously with **zero model calls**. | [`src/paperize.js`](popup-book/src/paperize.js), [`book/book.js`](popup-book/book/book.js) |
| **6. Contour-Fitted Vector Dress-Up & Head-Tilt Sync** | Pre-drawn F13 vector accessories (`crown`, `sun hat`, `daisy`) snap onto the upper contour of a character's head using relative SVG CTM transforms (`art.getCTM().inverse().multiply(anchor.getCTM())`), tilt with every mood pose, weave a gentle mention into the spread prose via Gemini, and get wrapped inside the final A4 outer die-cut line. | [`night/attach.js`](popup-book/night/attach.js), [`night/mention.mjs`](popup-book/night/mention.mjs) |
| **7. Reversible ~560 ms Moonlit Night Mode (Zero SVG Filters)** | Interpolates every vector part's Lab fill into a moonlit palette (~560 ms) while selectively lighting lanterns, windows, cake candles, and moons, paired with a celestial starfield and night-faded birds—with **zero SVG `<filter>` primitives** and a detached off-DOM pre-built spread pool (~5–9 ms peak turn JS, ~51–76 ms Night↔Day recalc). | [`night/night.js`](popup-book/night/night.js), [`src/paper.css`](popup-book/src/paper.css) |

---

## Visual Showcase

### 1. Twelve Illustrated Starter Books Across 7 Worlds
Eleven animal/creature originals plus *The Little Prince*, each with live pure-vector cover dioramas across 7 storybook palettes (`Forest`, `Meadow`, `Sea`, `Desert`, `Snow`, `Wonderland`, `Night`), plus a live prompt bar that folds any child's story idea into a fresh 5-spread pop-up book.

![Paper Tales — 12-Book Library](docs/screenshots/02-library-shelf.png)

### 2. Zero-Drift Geometric Mood Posing (Same F13 Vector Across Spreads)
Side-by-side comparison of the **exact same F13 Pip SVG** across three spreads: `Calm` (Spread 1, upright head & ears) → `Scared` (Spread 3, head lowered, ears pinned back, tail tucked) → `Brave` (Spread 4, head lifted & tail raised). Computed geometrically from raw SVG outlines with zero regeneration.

![Zero-Drift Geometric Mood Posing: Calm vs Scared vs Brave](docs/screenshots/03-popup-spread-day.png)

### 3. Play-First Voiced Part Dialogue & Live CIE-Lab Repainting
Tap Pip's scarf to hear her react aloud via Gradium Realtime, tap **Paint** to pick crimson red, and every scarf group repaints instantaneously across all 5 spreads with preserved F13 shading and an immediate spoken color-aware reaction.

![Semantic Part Dialogue & Live Vector Repainting](docs/screenshots/04-semantic-dialogue-paint.png)

### 4. Reversible ~560 ms Moonlit Night Mode & Head-Contour Dress-Up
Snap an F13 golden crown onto Pip's forehead (tracking her head tilt across spreads) and toggle Night Mode for a ~560 ms per-part Lab moonlight shift with celestial starfield and selectively lit lanterns.

![Moonlit Night Mode with Contour-Fitted Crown](docs/screenshots/05-night-mode-dressup.png)

### 5. Printable 1:1 A4 Stand-Up Cast Sheet (Carrying Every Edit)
One click turns the entire cast—preserving Pip's repainted red scarf and golden crown—into a 1:1 A4 sheet with a smooth, hole-free single-loop outer cut line and dashed L-fold stand tabs ready for `window.print()` or direct SVG download.

![1:1 A4 Printable Cut-Out Cast Sheet](docs/screenshots/06-cutout-standup-sheet.png)

### 6. Articulated Brass-Brad Movable Paper Puppets & Hairline Cricut Cut File
Switch to **Movable Puppet** to split a multi-part F13 character (*Ember the Dragon*) into articulated limbs (`Body`, `Head`, `Wing`, `Tail`) with extended neck/hinge overlap tabs, 2 mm `Pin A / B / C` brad crosshairs, an Assembly Guide, and a 1:1 hairline SVG cut file for Cricut / Silhouette / laser cutters.

| Articulated 4-Piece Split-Pin Puppet (A4 1:1) | Hairline Cutting-Machine SVG Cut File |
|---|---|
| ![Ember 4-Piece Movable Paper Puppet](docs/screenshots/07-movable-puppet-sheet.png) | ![1:1 Hairline Vector Cut File](docs/screenshots/08-cricut-cutfile.png) |

### 7. Embedded ClickHouse (`chDB`) Live SQL Event Ledger
Every book open, vector part recolor, part-tap dialogue event, F13 draw latency (cached vs. fresh), narration, and cut-out print logs to local embedded **ClickHouse 26.11 (`chDB` MergeTree)** and powers a real-time SQL inspection screen at `/events/`.

![ClickHouse chDB Live Query Screen](docs/screenshots/09-clickhouse-events.png)

---

## Partner Technologies Used

| Partner | Track / Side Challenge | Role in Paper Tales | Key Code & Endpoints |
|---|---|---|---|
| **F13 Espresso** | **Primary Track (€2,500)** | Native named-part SVG vector generator for all characters, scenery props, and dress-up accessories (`POST /chat/completions`, `model: "espresso"`). Parallel drawing queue, fallback retries, scenery stripping (`?clean=1`), and 260+ disk-cached SVGs. | [`popup-book/pipeline/f13.mjs`](popup-book/pipeline/f13.mjs), [`parts.mjs`](popup-book/pipeline/parts.mjs), [`night/accessories.mjs`](popup-book/night/accessories.mjs) |
| **Gradium** | **Best Use of Voice (€500)** | **Gradium Realtime Voice API** primary WebSocket transport (`wss://api.gradium.ai/api/speech/tts`, pooled via `ws-pool.mjs`) with REST fallback, 4 storyteller voices (Abigail, Lydia, Haley, Austin), mood-tuned `padding_bonus` & `temp`, powering both full-page narration and **spoken part-tap character dialogue** (plus Realtime ASR & voice-edit demo at `/voice/`). | [`popup-book/voice/tts.mjs`](popup-book/voice/tts.mjs), [`ws-pool.mjs`](popup-book/voice/ws-pool.mjs), [`asr.mjs`](popup-book/voice/asr.mjs), [`routes.mjs`](popup-book/voice/routes.mjs) |
| **ClickHouse (`chDB`)** | **Best Build (€500)** | Embedded in-process **ClickHouse `chDB` (`MergeTree`)** event store (`paper_tales.events`) tracking book opens, named-part recolors, part dialogue, F13 cached vs. fresh latency, Gemini plans, and prints—queried live on `/events/` across 5 SQL views (~4 ms per query). | [`popup-book/events/store.mjs`](popup-book/events/store.mjs), [`worker.py`](popup-book/events/worker.py), [`routes.mjs`](popup-book/events/routes.mjs), [`index.html`](popup-book/events/index.html) |
| **Aikido Security** | **Most Secure Build (€1,000)** | Repository-level [`.aikido`](.aikido) policy, continuous GitHub Actions security workflow ([`aikido-security.yml`](.github/workflows/aikido-security.yml)), zero runtime npm dependencies, strict loopback server bind (`127.0.0.1`), path-traversal & HTML-escape hardening, zero wildcard CORS, and zero committed secrets. | [`.aikido`](.aikido), [`.github/workflows/aikido-security.yml`](.github/workflows/aikido-security.yml), [`docs/aikido.md`](docs/aikido.md) |
| **Google Gemini** | Story Planning & Rewrites | `gemini-3.8-flash` (JSON mode) plans original 5-spread stories from any child's prompt (~10–17 s, reusing 75–90% of cached catalog scenery verbatim; <0.5 s on disk-cached repeats) and minimally weaves added dress-up accessories into spread prose. | [`popup-book/pipeline/planner.mjs`](popup-book/pipeline/planner.mjs), [`night/mention.mjs`](popup-book/night/mention.mjs) |

---

## Quickstart (Zero Runtime Dependencies)

Requires **Node.js ≥ 22** (zero `npm install` needed to run the app!) and **Chrome / Chromium** for CSS 3D `preserve-3d` rendering.

```bash
node popup-book/pipeline/server.mjs
```

Open **http://localhost:5190/** (Library & live 3D frontispiece) or jump straight into:
- **Pip and the Wobbly Bridge:** http://localhost:5190/book/?starter=pip
- **Ember and the Night Lanterns:** http://localhost:5190/book/?starter=ember
- **ClickHouse Live Event Ledger:** http://localhost:5190/events/
- **Gradium Realtime Voice Sandbox:** http://localhost:5190/voice/

All **12 starter books** and all **3 dress-up accessories** (`crown`, `hat`, `flower`) are pre-cached on disk in `popup-book/pipeline/cache/` and `popup-book/night/accessories/`, so every starter book opens immediately with **no API keys required**.

### Optional Setup: ClickHouse (`chDB`) Event Ledger on a Fresh Clone

To enable the local embedded ClickHouse SQL query screen (`/events/`) on a fresh checkout:

```bash
python3 -m venv popup-book/events/.venv
popup-book/events/.venv/bin/pip install chdb
```

Without `.venv`, the app runs normally and simply skips event persistence.

### Optional Setup: Live Generation & Voice (`.env`)

Copy [`.env.example`](.env.example) to `.env` (or `popup-book/.env`) to unlock live custom prompt folding and Gradium Realtime voice:

| Variable | File | Unlocks |
|---|---|---|
| `ESPRESSO_API_KEY`, `ESPRESSO_BASE_URL` | `.env` | Live F13 Espresso SVG drawing for unseen prompt heroes & props (~15–40 s parallel draw; typical custom book ~45–60 s end-to-end) |
| `GOOGLE_AI_STUDIO` (or `GEMINI_API_KEY`) | `popup-book/.env` | Live Gemini 5-spread story planning (~10–17 s; cached repeats <0.5 s) & accessory text mentions |
| `GRADIUM_API_TOKEN` | `popup-book/.env` | Live Gradium Realtime WebSocket narration & spoken part dialogue (`wss://api.gradium.ai/api/speech/tts`) |

### Verification & Security Scripts

```bash
npm run security:check   # Static secret, loopback-bind, and wildcard-CORS audit
npm install              # Installs dev-only puppeteer-core for headless verify
npm run verify           # Headless end-to-end check against running :5190 server (set CHROME_PATH if needed)
```

---

## Architecture

```
  Prompt / 12 Starter Editions
              │
              ▼
  [pipeline/planner.mjs] ──► Gemini (gemini-3.8-flash JSON mode) + normalizeStory()
              │               5-spread story.json reusing 75–90% cached Instant Asset Catalog
              ▼
  [pipeline/f13.mjs]     ──► F13 Espresso parallel queue (max 12 in-flight, fallback retries)
              │               + sha256 disk SVG cache + parts.mjs semantic scrubber
              ▼
  [src/paperize.js]      ──► Named <g> parsing → face-safe simplification → CIE-Lab harmonise
              │               → area normalisation → crisp pure-vector paper styling (0 SVG filters)
              ▼
  [book/book.js]         ──► CSS 3D Paper Theatre (detached off-DOM pre-built spread pool)
     ├── [poses/poses.js]         pure-JS outline joint finder (2–16 ms), 5 mood poses, WAAPI wiggles
     ├── [book/dialogue.js]       play-first part-, character-, mood-, and color-aware speech bubbles
     ├── [voice/tts.mjs]          Gradium Realtime WS narration + spoken part-tap reactions
     ├── [night/night.js]         ~560 ms reversible Lab moonlight shift & celestial starfield
     ├── [night/attach.js]        CTM contour-fitted F13 crown/hat/daisy + Gemini text mention
     ├── [castsheet/castsheet.js] 2D EDT + Marching Squares + Catmull–Rom A4 cut-out & Cricut SVG
     ├── [castsheet/puppet.js]    automatic multi-limb split-pin movable paper puppet composer
     └── [events/store.mjs]       embedded ClickHouse (chDB MergeTree) telemetry & /events/ SQL UI
```

---

## API Reference (`popup-book/pipeline/server.mjs`)

| Method & Endpoint | Description |
|---|---|
| `GET /api/library` | Ordered 12-book catalog with cover colors, palettes, cached asset counts, and hero SVG URLs |
| `GET /api/catalog` | Full Instant Asset Catalog (cached F13 prompts, tags, sizes, hashes) |
| `POST /api/book` | Open `{ starter }` or fold `{ twist, world?, fresh? }` into a 5-spread `story.json` + background F13 draw queue |
| `GET /api/book/:id/status` | Live drawing status & real extracted F13 part lists for every asset in a book |
| `GET /api/asset/:hash[?clean=1]` | Serve cached F13 SVG (`202` while drawing; `?clean=1` strips accidental scenery groups) |
| `POST /api/mention` | Weave a newly attached dress-up accessory gently into a spread's prose via Gemini |
| `GET /api/voices`, `POST /api/narrate`, `POST /api/narrate/stream` | Gradium Realtime WebSocket TTS narration & spoken part dialogue (Abigail/Lydia/Haley/Austin, mood-tuned, WAV/PCM) |
| `POST /api/event`, `GET /api/events/stats` | Ingest telemetry into embedded ClickHouse (`chDB`) and run 5 live MergeTree SQL queries |

---

## Repository Structure

```
.
├── README.md                              # Project showcase, vector rationale, screenshots & API docs
├── track.md                               # Big Berlin Hack 2026 F13 Track brief
├── .aikido                                # Aikido Security repository scan configuration
├── .github/workflows/aikido-security.yml  # CI secret scan, loopback/CORS guard & Aikido scanner
├── .env.example                           # Environment variable template (zero secrets committed)
├── docs/
│   ├── aikido.md                          # Aikido Security setup & local pre-scan runbook
│   └── screenshots/                       # Compressed showcase captures (01..09)
└── popup-book/                            # Zero-dependency Paper Tales web app & Node server
    ├── index.html & landing/              # Live 3D open-book landing frontispiece & 12-book library
    ├── book/                              # 3D paper theatre reader, semantic dialogue & vector magic
    ├── src/                               # Paper style engine (CIE-Lab harmonise) & 7 world themes
    ├── poses/                             # Pure-JS SVG outline joint finder, mood poses & wiggles
    ├── night/                             # Reversible Lab moonlight engine & contour-fitted dress-up
    ├── polish/                            # 3D cloth hardcover, "The End" spread, WebAudio paper SFX
    ├── castsheet/                         # 2D EDT + Marching Squares A4 cut-out, Cricut SVG & puppet engine
    ├── take-home/                         # In-book print overlay & puppet/stand-up export bridge
    ├── pipeline/                          # Loopback Node server, F13 Espresso client, Gemini planner, 12 starters & SVG cache
    ├── voice/                             # Gradium Realtime WS TTS/ASR & mood-tuned storyteller client
    ├── events/                            # Embedded ClickHouse (chDB) MergeTree store & /events/ SQL view
    └── submission/                        # Hackathon form copy, stage demo script & submission checklist
```

---

## Credits

Built at **Big Berlin Hack 2026** (28–29 Nov 2026, The Delta Campus, Berlin) for the **F13 — Interactive Graphics** track.
- **F13 Espresso** — Native named-part vector SVG generation
- **Gradium** — Realtime WebSocket storyteller narration & spoken character dialogue (`wss://api.gradium.ai/api/speech/tts`)
- **ClickHouse (`chDB`)** — Embedded MergeTree event store & live SQL query screen
- **Aikido Security** — SAST / SCA / secret-hygiene configuration & CI guardrails
- **Google Gemini** — Live 5-spread story planning & minimal accessory story rewrites
- Typography: [Fraunces](https://fonts.google.com/specimen/Fraunces) & [Plus Jakarta Sans](https://fonts.google.com/specimen/Plus+Jakarta+Sans)
