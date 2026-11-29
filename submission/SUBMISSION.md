# Paper Tales — Submission Form Copy

> Clean, ready-to-paste copy for the **Big Berlin Hack 2026** submission form (F13 — Interactive Graphics Track + Gradium, ClickHouse & Aikido Side Challenges).

---

## Title
Paper Tales

## Live Preview URL *(Read-Only Demo)*
https://paper-tales.vercel.app *(preview only — includes all 12 pre-built interactive books, repainting, posing, cached voice, A4 puppets & Insights snapshot; live AI generation requires self-hosting locally with your own API keys)*

## Tagline *(57 / 60 chars)*
Bedtime stories you repaint, pose, and cut into puppets.

## Short Description *(289 / 300 chars)*
Paper Tales turns bedtime stories into a 3D paper theatre built on F13's named-part vectors. Kids poke limbs to hear characters react aloud via Gradium, repaint parts across all spreads in one tap, pose characters by mood with zero drift, and print A4 stand-up or split-pin puppets.

---

## Long Description

Screen stories are passive. A child taps "next", the story ends, and the screen goes dark with nothing left in their hands.

**Paper Tales** is a **self-hostable, local-first 3D paper theatre** built directly on **F13 Espresso's named-part SVGs**. Families, classrooms, and libraries can run it privately on a single laptop or home server (`127.0.0.1:5190`, zero cloud database, zero child accounts, 12 built-in offline volumes, BYO API keys). Every character and prop is generated once as structured vector art (`<!--head-->`, `<!--ear-->`, `<!--scarf-->`, `<!--wing membrane-->`, `<!--tail tip-->`), harmonized in CIE Lab into warm cut-paper stock, and reused across all five spreads of a 3D storybook across **7 worlds** (`Forest`, `Meadow`, `Sea`, `Desert`, `Snow`, `Wonderland`, `Night`) and **12 illustrated starter volumes**—plus live prompt-to-book folding for any child's original idea.

Because every illustration is real named vector geometry rather than flat pixels, children can play with the story and then carry it off the screen:

1. **Articulated Brass-Brad Movable Paper Puppets & A4 Cut-Out Sheets.** One click turns the custom cast—keeping every repainted garment and added accessory—into either a **1:1 A4 stand-up cut-out sheet** (with a smooth, hole-free outer die-cut contour and dashed L-fold stand tabs), a **multi-piece split-pin movable paper puppet** (automatically splitting `Body`, `Head`, `Wing`, and `Tail` with synthesized neck/hinge overlap tabs, 2 mm `Pin A / B / C` brad crosshairs, and an Assembly Guide), or a **1:1 hairline SVG cut file** ready for Cricut, Silhouette, or laser cutters.
2. **Characters act without visual drift.** Each spread carries a story mood (`calm`, `happy`, `scared`, `brave`, `sleepy`). Paper Tales samples each F13 character's SVG outlines in pure JS to locate real joints (neck, ear bases, tail root, wing shoulder) and rotates those named parts per page (±15°). On the wobbly bridge, Pip the fox pins her ears back and lowers her head; when she crosses bravely, her tail lifts. It is literally the same fox on every spread—zero regeneration, zero drift.
3. **Play-first voiced part dialogue & instant cross-spread vector painting.** Tap any named vector part and it wiggles additively around its real joint while speaking a part-, character-, mood-, and color-aware storybook line on-screen and aloud via **Gradium Realtime WebSocket TTS** (*"Careful, my baby dragon horns are brand new!"*). Tap **Paint** (or toggle the Paint brush) to shift lightness in CIE Lab across every matching part cluster (`scarf` + `scarf fringe`, `wing membrane` + `strut` + `spike`) across all five spreads, Dress-Up, and Print Sheets instantaneously with zero model calls—and the character immediately reacts aloud to the exact color you picked.
4. **Contour-fitted Dress-Up, ~560 ms Moonlit Night Mode & Gradium Realtime Narration.** Snap pre-drawn F13 vector accessories (`crown`, `sun hat`, `daisy`) onto the upper contour of a character's head so they tilt with every mood pose while Gemini gently weaves a mention into the page prose. Toggle Night Mode for a ~560 ms per-part CIE-Lab moonlit transition with celestial starfield and selectively lit lanterns, windows, and moons. Toggle **Read** for mood-paced **Gradium Realtime WebSocket** storytelling narration.

---

## How We Built It

- **Paper Style Engine & 7 Worlds (`src/paperize.js`, `src/worlds.js`, `src/paper.css`):** Plain browser ES modules, zero build step, zero runtime npm dependencies. Raw F13 SVGs are parsed by top-level `<g>` comment name, simplified while protecting facial features (`eye`, `pupil`, `nose`, `mouth`, `whisker`), harmonized in CIE Lab into 7 handcrafted storybook palettes, normalized by visual area (`tiny` to `huge`), and rendered as **100% pure vector DOM** with **zero SVG `<filter>` primitives** for silky 60 FPS CSS 3D rendering.
- **60 FPS 3D Paper Theatre (`book/book.js`, `book/dialogue.js`, `polish/cover.js`):** CSS 3D (`preserve-3d`) book with detached off-DOM pre-built spread pooling and idle pre-warming so page flips run entirely on the GPU compositor thread (~5–9 ms JS per turn). Play-first semantic part dialogue turns every named vector part into a responsive storybook actor.
- **Pipeline, Instant Catalog & Disk Caches (`pipeline/`):** Zero-dependency Node.js (≥ 22) HTTP server bound strictly to loopback (`127.0.0.1`). `pipeline/f13.mjs` manages a parallel F13 Espresso drawing queue (up to 12 concurrent, `Retry-After` backoff, automatic full-body fallback retries) + `sha256` disk SVG cache (260+ assets). `pipeline/planner.mjs` uses **Google Gemini (`gemini-3.8-flash`, JSON mode)** with a deterministic `normalizeStory()` post-processor that reuses 75–90% of cached catalog scenery verbatim while letting Gemini invent 1–2 custom hero/prop prompts for fresh tales (~45–60 s end-to-end, <0.5 s on cached repeat prompts).
- **Pure-JS Pose, Joint & Movable Puppet Engine (`poses/poses.js`, `castsheet/puppet.js`):** Pure-JS SVG path sampler extracts real anatomical pivot joints in 2–16 ms (replacing slow DOM `getPointAtLength` calls), drives 5 mood poses + additive WAAPI wiggles, and powers multi-limb split-pin movable puppet separation with geometric ear-frill/horn/under-tail cleanup and overlap tabs.
- **Printable A4 Cut-Out & Cricut Engine (`castsheet/castsheet.js`, `take-home/takehome.js`):** Browser geometry pipeline (`Path2D` silhouette → exact 2D Felzenszwalb–Huttenlocher Euclidean Distance Transform → exterior flood-fill → sub-pixel Marching Squares → Taubin smoothing + RDP + Centripetal Catmull–Rom cubic Béziers) generating 1:1 A4 sheets for `window.print()` / Save as PDF plus one-click SVG and hairline cutting-machine SVG downloads.
- **Gradium Realtime Voice (`voice/`):** Primary **Gradium Realtime WebSocket TTS** (`wss://api.gradium.ai/api/speech/tts` with pooled connections in `ws-pool.mjs` and REST fallback) serving 4 storyteller voices tuned per story mood (`padding_bonus`, `temp`) with local WAV caching.
- **ClickHouse (`chDB`) Event Ledger (`events/`):** Embedded local **ClickHouse 26.11 (`chDB` MergeTree)** table (`paper_tales.events`) logging book opens, part recolors, F13 cached vs. fresh draw latencies, Gemini plans, and prints—powering 5 live ~4 ms SQL queries at `/events/`.
- **Aikido Security (`.aikido`, `.github/workflows/aikido-security.yml`, `docs/aikido.md`):** Loopback-only server bind, zero wildcard CORS, path-traversal & HTML-escape guards, zero committed secrets, and automated Aikido/Gitleaks CI workflow.

---

## Challenges We Ran Into

- **CSS 3D + SVG Filter Performance:** Earlier SVG `<filter>` borders and CSS custom-property flip transitions caused 133–350 ms page-turn hitches and Blink `getPointAtLength` stalls (200–500 ms). Removing all SVG filters, replacing DOM path sampling with a pure-JS outline sampler, and pre-building spreads in an off-DOM pool cut peak turn JS from **435 ms → 5–9 ms** and Night↔Day recalculation from **559 ms → 51–76 ms**.
- **Clean Multi-Limb Articulated Puppets from Arbitrary F13 SVGs:** Automatically splitting generated animals (like a baby dragon) into printable brass-brad pieces initially leaked horns/ear-frills onto the wing group or detached under-tail strips onto the body. Adding geometric proximity clustering and synthesized neck/hinge overlap tabs produced clean 4-piece puppets with zero orphaned shapes.
- **F13 Prompt Quality & Scenery Leakage:** Unconstrained prompts occasionally drew full landscapes, bust crops, or invisible pure-white snowmen on cream paper. Our deterministic `normalizeStory()` prompt guard, `parts.mjs` scenery scrubber (`?clean=1`), and automatic full-body fallback retry pipeline keep custom prompt tales visually cohesive.
- **Smooth, Snag-Free Die-Cut Contours:** Naive SVG strokes around disconnected vector paths leave interior holes where scissors tear paper. Combining exact 2D EDT dilation, exterior flood-fill, Marching Squares, and centripetal Catmull–Rom Béziers guaranteed a single continuous, self-intersection-free outer cut loop around every character and accessory.

---

## Track & Partner Technologies Used

- **Track:** **F13 — Interactive Graphics** (€2,500)
- **Partner Technologies (4+ Official Partners):**
  1. **F13 Espresso** — Native named-part vector SVG generation (`pipeline/f13.mjs`, `pipeline/parts.mjs`, `night/accessories.mjs`, 260+ cached SVGs)
  2. **Gradium** — Realtime WebSocket storyteller TTS (`wss://api.gradium.ai/api/speech/tts`, `voice/tts.mjs`, `voice/ws-pool.mjs`, `voice/routes.mjs`)
  3. **ClickHouse (`chDB`)** — Embedded MergeTree SQL event store & live `/events/` analytics screen (`events/store.mjs`, `events/worker.py`, `events/index.html`)
  4. **Aikido Security** — Repository `.aikido` policy, GitHub Actions scanner workflow, and loopback/CORS/secret security hardening (`.aikido`, `.github/workflows/aikido-security.yml`, `docs/aikido.md`)
  5. **Google Gemini** (`gemini-3.8-flash`) — Live 5-spread story planning & minimal accessory story line rewrites (`pipeline/planner.mjs`, `night/mention.mjs`)
