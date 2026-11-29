# Paper Tales

A story becomes a hand-cut paper theatre. Kids restyle and pose every character part by part, every change runs through the whole book at once, and at the end the cast comes out of the printer as real paper cut-outs.

**The problem:** screen stories are passive. Children watch them and tap "next", then close the tab with nothing left in their hands. Paper Tales turns a bedtime story into paper you can change, play with, cut out, fold, and keep.

---

## Run it in 30 seconds

Requires **Node.js ≥ 22** (zero npm dependencies for the app and server) and **Chrome/Chromium** (CSS 3D `preserve-3d` + SVG filters are tested in Chrome).

```bash
cd popup-book
node pipeline/server.mjs
```

Open **http://localhost:5190/book/?starter=pip**

All 15 unique vector assets for the three starter books (`pip`, `bramble`, `lulu`) and all three pre-drawn accessories (`crown`, `hat`, `flower`) are already cached on disk in `pipeline/cache/` and `night/accessories/`, so the starter books open right away with no API calls required.

### Optional API keys (for live twists, voice, and new drawings)

`pipeline/f13.mjs` loads environment variables from `../.env` and `./.env` without ever logging them or sending them to the browser:

- `ESPRESSO_API_KEY` + `ESPRESSO_BASE_URL` (`../.env`) — draws new objects via F13 Espresso when a child enters a new story twist. Run `node pipeline/prefetch.mjs` if you ever want to redraw starter assets.
- `GOOGLE_AI_STUDIO` (or `GEMINI_API_KEY`, in `./.env`) — enables Gemini story twists (`POST /api/book`), voice-edit parsing (`POST /api/voice-edit`), and accessory text rewrites (`POST /api/mention`). Without it, twists fall back to the closest cached starter and mentions use a gentle template.
- `GRADIUM_API_TOKEN` (in `./.env`) — enables Gradium storyteller narration (`POST /api/narrate`) and speech recognition (`POST /api/asr`). Without it, the browser falls back to `speechSynthesis` and the Web Speech API.

Useful URL parameters on `/book/`: `?starter=pip|bramble|lulu`, `?page=1..5`, `?twist=...`, `?recolor=pip.scarf:%23a3412c`, `?ui=0`.

Standalone module demos served by the same server:
- Cut-out cast sheet demo: **http://localhost:5190/castsheet/**
- Pose & pivot playground: **http://localhost:5190/poses/**
- Night mode & accessories demo: **http://localhost:5190/night/**
- Voice narration & edit demo: **http://localhost:5190/voice/**

---

## The experience

1. **Open a paper theatre.** Pick one of three 5-page starter stories (*Pip and the Wobbly Bridge*, *Bramble and the Fallen Star*, *Lulu's Little Boat*), or type a short twist (e.g. *"a firefly helps Pip home"*). Every F13 SVG passes through `src/paperize.js`: fills blend halfway toward a warm paper palette in CIE Lab (keeping F13's shading), tiny clutter shapes drop while facial features stay protected, and one SVG filter adds a cream die-cut border, soft cut rim, and a static paper-grain tile.
2. **Read, tilt, and tap.** Click the page edges or press `←` / `→` to fold the cards flat, flip the paper leaf across the spine, and raise the next spread. Move the mouse to tilt the 3D book. Toggle **read** for mood-paced Gradium narration. Tap any part of a character—Pip's tail, ear, head, or Owl's wing—and that part cluster reacts around its real joint.
3. **Restyle part by part—by hand or by voice.** Tapping any named part opens a torn-paper swatch picker. Pick a colour and every matching group (e.g. `scarf` and `scarf fringe`) recolours with preserved shading across every page of the book. Or hold **talk** and say:
   - *"Make her scarf red"* → recolours Pip's `scarf` on every page.
   - *"Give her a crown"* (or hat, or flower) → snaps the pre-drawn F13 accessory onto the top contour of Pip's `head`, tracks head tilt across pages, and rewrites one line of the current page so the story mentions it.
   - *"Make it night"* → transitions the cards, paper spreads, and table over 1.2 s into a moonlit palette with twinkling stars, hovering 3D fireflies, a glowing moon, and lit lamps/windows.
4. **Characters act on every page.** Each page carries a mood (`calm`, `happy`, `scared`, `brave`, `sleepy`). `poses/poses.js` derives attachment joints from the SVG outlines and rotates head, ears, tail, and wings (up to ±15°) so the same fox lowers her head and pins her ears back on the wobbly bridge, then raises her tail when she crosses.
5. **Cut-out cast sheet.** `castsheet/castsheet.js` turns characters—complete with the child's recolours and attached accessories—into a print-ready A4 (`210mm × 297mm`) sheet with a single continuous outer die-cut line, an integrated L-fold stand tab with dashed fold lines, and a matching hairline SVG cut file for cutting machines. *(One-button launch directly from the `/book/` bottom bar is currently in progress in `take-home/` — see Repo map.)*

---

## Why vectors matter here

Raster image models can draw a fox, but they give you flat pixels. F13 Espresso returns structured SVGs where each top-level `<g>` is a named part (`<!--scarf-->`, `<!--head-->`, `<!--ear rim-->`, `<!--tail tip-->`). That unlocks four things flat pixels cannot match cleanly:

1. **Real cut and fold lines for physical paper.** `castsheet/castsheet.js` computes an exact 2D Euclidean distance transform, floods out interior holes, traces a smooth sub-pixel outer contour, simplifies it into centripetal Catmull-Rom cubic Béziers, and merges it with an L-stand tab at exact millimetre scale (`A4 1:1`). You get both a printable sheet for scissors and a clean vector cut file for a plotter or Cricut.
2. **Poses without character drift.** `poses/poses.js` finds the geometric contact seam between `head` and `body`/`collar`, `ear` and `head`, and `tail` and `body`, then rotates those exact parts per page mood. Regenerating a raster image per mood would subtly redraw the fox every time; here it is literally the same fox acting across all five spreads.
3. **One edit, every page, instantly and for free.** Recolouring Pip's scarf updates the Lab-shaded fills of every matching `.part` group on the shared cast SVG. Zero model calls, zero latency, zero visual drift, and the exact same colour map feeds the printed cast sheet.
4. **Parts that react where they attach.** Tapping Pip's tail swishes `tail` + `tail tip` around the hip joint; tapping her ear flicks that ear cluster around its base, composed additively (`composite: "add"`) on top of the active mood pose.

---

## Architecture

```
  starter story / short twist
              │
              ▼
  [pipeline/planner.mjs] ──► Gemini (gemini-3.8-flash, JSON mode) + hand-written schema validator
              │               story.json (cast, props, 5 pages, moods — NO invented part ids)
              ▼
  [pipeline/f13.mjs]     ──► F13 Espresso queue (max 2 in flight, >=700ms gap, 429 backoff)
              │               + sha256 disk cache (pipeline/cache/*.svg) + parts.mjs scenery strip
              ▼
  [src/paperize.js]      ──► parse named <g> parts → simplify (keep faces) → CIE Lab harmonise
              │               → area-normalise → die-cut border + static grain SVG filter
              ▼
  [book/book.js]         ──► CSS 3D book renderer (inline live SVG cards, leaf turns, mouse tilt)
     ├── [poses/poses.js]         geometric joint pivots, per-page mood poses, tap wiggles
     ├── [night/night.js]         1.2s reversible moonlit Lab shift, glows, stars, 3D fireflies
     ├── [night/attach.js]        contour-fitted crown/hat/flower + head-tilt sync
     │    └── [night/mention.mjs] Gemini minimal page-text rewrite (/api/mention)
     ├── [voice/client.js]        Gradium TTS (/api/narrate) & ASR (/api/asr)
     │    └── [voice/edits.mjs]   Gemini utterance → ops validated against REAL part names
     ├── [castsheet/castsheet.js] A4 cut-out sheet + cutting-machine SVG (TODO: book button via take-home/)
     └── [events/]                ClickHouse (chDB) event log + SQL view (TODO: in progress)
```

---

## Partner technologies

| Partner | What it does in Paper Tales | Where in the code | Status |
|---|---|---|---|
| **F13 Espresso** | Generates every character, prop, and accessory as a flat-filled SVG with named `<g>` parts (`POST /chat/completions`, `model: "espresso"`). | `pipeline/f13.mjs`, `pipeline/parts.mjs`, `pipeline/prefetch.mjs`, `night/accessories.mjs`, cached SVGs in `pipeline/cache/` & `night/accessories/` | **Live & integrated** |
| **Google Gemini** | (1) Plans 5-page story JSON from a child's twist while reusing cached asset prompts; (2) converts spoken edit requests into strictly validated ops over the real F13 part names; (3) minimally rewrites one line of page text when an accessory is added. (`gemini-3.8-flash`, REST JSON mode, `thinkingBudget: 0`). | `pipeline/planner.mjs`, `voice/edits.mjs`, `night/mention.mjs` | **Live & integrated** |
| **Gradium** | (1) Mood-paced storyteller TTS (`POST /api/speech/tts`, default voice Abigail, per-mood `padding_bonus` & `temp`, disk-cached WAV); (2) speech-to-text ASR (`POST /api/speech/asr`) for hold-to-talk voice edits. | `voice/tts.mjs`, `voice/asr.mjs`, `voice/routes.mjs`, `voice/client.js` | **Live & integrated** |
| **ClickHouse** | Embedded local ClickHouse (`chDB`, MergeTree `events` table) logging book opens, page views, F13 latencies, edits, and narration, paired with one honest SQL query screen. | `events/` (`events/.venv` chDB setup started; `routes.mjs`, `track.js`, `index.html` in progress) | **In progress — TODO for lead to integrate into `pipeline/server.mjs` & `book/book.js`** |
| **Aikido Security** | Automated SAST / SCA / secrets scan of the public GitHub repo; findings resolved and final report screenshot attached to submission. | Repository-level scan via Aikido dashboard | **TODO before freeze** |

---

## Repo map (`popup-book/`)

### Integrated & running today

| Path | Role |
|---|---|
| `src/paperize.js`, `src/paper.css` | Paper style engine (Lab palette harmonising, face-safe simplification, die-cut border + static grain filter) and shared 3D book CSS. |
| `book/index.html`, `book/book.js` | Main 3D paper theatre app. Integrates `pipeline/`, `poses/`, `night/`, and `voice/`. |
| `pipeline/server.mjs` | Zero-dependency Node HTTP server (`:5190`) serving static files and all `/api/*` endpoints. |
| `pipeline/f13.mjs`, `parts.mjs`, `planner.mjs`, `prefetch.mjs` | F13 queue + disk cache, SVG part parser & scenery stripper, Gemini twist planner + schema validator, starter prefetcher. |
| `pipeline/starters/{pip,bramble,lulu}.json` | Three 5-page starter stories (15 cached assets in `pipeline/cache/`). |
| `poses/poses.js`, `poses/index.html` | Geometric joint finder, 5 mood poses, and WAAPI additive part wiggles. |
| `night/night.js`, `attach.js`, `mention.mjs`, `accessories.mjs` | Reversible 1.2 s night mode, head-contour accessory attachment (`crown`, `hat`, `flower`), and Gemini text mention rewriter. |
| `voice/tts.mjs`, `asr.mjs`, `edits.mjs`, `routes.mjs`, `client.js` | Gradium TTS (disk-cached in `voice/cache/`) & ASR, Gemini voice-to-ops with strict real-part validation, browser playback/mic client. |
| `castsheet/castsheet.js`, `castsheet/index.html` | Print-ready A4 cut-out cast sheet (`castSheet`) and cutting-machine SVG (`cutFile`) generator. Verified as 1-page A4 PDF (`castsheet/out/sheet.pdf`). |
| `style-test/` | Initial style benchmark assets (including hero fox `style-test/assets/fox-a.svg`) and visual tests. |
| `submission/` | Hackathon submission copy (`SUBMISSION.md`), stage & video scripts (`DEMO_SCRIPT.md`), and requirement checklist (`CHECKLIST.md`). |

### In progress (parallel workstreams — TODO for lead integration)

| Path | Role & Status |
|---|---|
| `take-home/` | **TODO (in progress):** "Take the cast home" button + fly-to-sheet finale connecting `window.bookState()` directly to `castsheet/castsheet.js` from `/book/`. |
| `events/` | **TODO (in progress):** ClickHouse (`chDB`) event store, `events/routes.mjs`, `events/track.js`, and honest SQL query page (`events/index.html`). |
| `polish/` | **TODO (in progress):** WebAudio paper sound effects, 3D opening book cover & "The End" spread, "folding" asset loader, and CSS motion patch. |
| `starters-qa/` | **TODO (in progress):** Art-direction audit & re-prompting of weak starter assets across `pip`, `bramble`, and `lulu` (requires restarting `pipeline/server.mjs` after JSON updates). |
| `qa/` | **TODO (in progress):** Headless Puppeteer stress test, FPS profiling, and bug report (`qa/REPORT.md`). |

---

## Limitations

- **Chrome-first 3D rendering:** CSS `preserve-3d` combined with SVG `<filter>` primitives behaves inconsistently in Safari; the app is built and verified on Chrome/Chromium.
- **Fresh F13 generation takes 10–40 s per new asset:** Starter books and demo accessories are pre-cached and open immediately, while a brand-new story twist draws unseen objects in the background (paced at max 2 in flight, ≥ 700 ms apart to respect F13 rate limits) and pops each card up as it arrives.
- **One day palette + night mode:** `src/paperize.js` currently defines one daylight palette (`PALETTES.forest`); unknown palette names in generated stories fall back to `forest`, and `night/night.js` shifts any active card into the moonlit palette.
- **Starter asset quirks under review:** In `bramble.json`, F13 returned the crescent moon as a single unnamed-face shape (1 part, so it does not pose), and `starters-qa/` is auditing the hedgehog and bunny faces at 2× zoom.
- **Browser-only geometry steps:** `src/paperize.js` and `castsheet/castsheet.js` use browser DOM APIs (`DOMParser`, `getBBox()`, `<canvas>`, `Path2D`) and run client-side rather than in plain Node.js.
- **Starter JSON reloads on server restart:** `pipeline/planner.mjs` caches `pipeline/starters/*.json` on first read; editing starter JSON requires restarting `node pipeline/server.mjs`.
- **Unintegrated modules at time of writing:** `castsheet/` runs standalone at `/castsheet/` while the in-book `take-home/` button, ClickHouse `events/`, and `polish/` layers are still being finished for lead integration before code freeze.

---

## Credits

Built at **Big Berlin Hack 2026** (28–29 Nov 2026, The Delta Campus, Berlin) for the **F13** track.

- Vector artwork: **F13 Espresso**
- Story twists, edit parsing, and accessory mentions: **Google Gemini** (`gemini-3.8-flash`)
- Storytelling narration & speech recognition: **Gradium**
- Event analytics: **ClickHouse** (`chDB`, integration in progress)
- Security scanning: **Aikido Security** (scan pending before submission)
- Typography: [Fraunces](https://fonts.google.com/specimen/Fraunces)
