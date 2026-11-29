# Paper Tales — Submission Form Copy

> Plain, ready-to-paste copy for the Big Berlin Hack 2026 submission form.
> **Lead check before submitting (Sun 13:30 CET):** confirm `take-home/` (in-book print button), `events/` (ClickHouse log), and the Aikido scan screenshot are wired and verified, or adjust those lines below before pasting.

---

## Title
Paper Tales

## Tagline *(56 / 60 chars)*
Stories you restyle part by part, then cut out and hold.

## Short Description *(270 / 300 chars)*
Paper Tales turns a bedtime story into a 3D paper theatre built on F13's named-part vectors. Kids tap or speak to restyle any piece across every page, watch the same character pose by mood without drift, and print an A4 cut-out cast with fold tabs to hold and play with.

---

## Long Description

Screen stories are passive. A child taps "next", the story ends, and the screen goes dark with nothing left in their hands.

**Paper Tales** turns a bedtime story into a hand-cut **paper theatre** built directly on **F13 Espresso's named-part SVGs**. Every character and prop is generated once as structured vector art (`<!--head-->`, `<!--ear rim-->`, `<!--scarf-->`, `<!--tail tip-->`), styled to look like cut paper, and reused across every spread of a 3D storybook.

Because every illustration is made of real named vector parts rather than flat pixels, children can actually play with the story and then take it off the screen:

1. **Print and hold the cast.** From the character SVGs—keeping the child's recolours and added accessories—Paper Tales generates a print-ready A4 (`1:1`) cut-out sheet with a smooth, single-loop outer cut line, an L-fold stand tab with dashed fold creases, and a matching hairline SVG cut file for cutting machines. Print, cut with scissors, fold, and keep playing on the bedroom floor.
2. **Characters act without visual drift.** Each page has a story mood (`calm`, `happy`, `scared`, `brave`, `sleepy`). Paper Tales inspects each character's SVG outlines to locate real joints (neck, ear bases, tail root, wing shoulder) and gently rotates those named parts per page. On the wobbly bridge, Pip the fox pins her ears back and lowers her head; when she crosses, her tail lifts. It is literally the same fox on every page—no regeneration, no drift.
3. **One edit, every page, right away.** Tap any part—Pip's scarf, her satchel, a toadstool cap—to open a torn-paper colour picker, or hold the microphone and say *"make her scarf red"*, *"give her a crown"*, or *"make it night"*. Recolours adjust lightness in CIE Lab across every matching part group on every page with zero redraws. Accessories snap onto the top contour of the character's head, track head tilts, and prompt one minimal line change in the story text. Night mode shifts the cards, paper spreads, and table over 1.2 seconds into a moonlit palette with stars, fireflies, and glowing lights.
4. **Parts react where you touch them.** Tap Pip's tail and it swishes around the hip joint; tap her ear and it flicks; tap Owl's wing and it flaps—layered cleanly on top of the active mood pose. A warm storyteller voice (Gradium) reads each page at a pace matched to the page's mood.

---

## How We Built It

- **Paper style engine (`src/paperize.js`, `src/paper.css`):** Plain browser ES modules, zero build step. Raw F13 SVGs are parsed by top-level `<g>` and comment name, simplified by dropping tiny clutter shapes while protecting facial parts (`eye`, `pupil`, `nose`, `mouth`, `whisker`), harmonised 50% toward a warm forest paper palette in CIE Lab so F13's shading survives, normalised by visual area (`tiny` to `huge`), and passed through one SVG `<filter>` for a cream die-cut border, soft cut rim, and a single static 256×256 paper-grain texture.
- **3D Paper Theatre Renderer (`book/book.js`, `book/index.html`):** CSS 3D book (`preserve-3d`) with inline live SVGs so every part stays clickable in the DOM. Page turns fold cards flat, flip a paper leaf across the spine, swap spreads, and raise the new cards with spring overshoot; mouse movement gently tilts the book.
- **Pipeline & Caching (`pipeline/`):** Zero-dependency Node.js (≥ 22) HTTP server (`pipeline/server.mjs`). `pipeline/f13.mjs` paces F13 Espresso requests (max 2 in flight, ≥ 700 ms spacing, `Retry-After` backoff on 429s) and caches every SVG on disk by `sha256(prompt)`. `pipeline/parts.mjs` extracts real part names and strips accidental scenery groups. `pipeline/planner.mjs` uses Gemini (`gemini-3.8-flash`, JSON mode) with a hand-written schema validator to adapt a child's spoken or typed twist into a 5-page `story.json` while reusing cached asset prompts.
- **Pose & Wiggle Engine (`poses/poses.js`):** Samples SVG path outlines to compute contact seams between `head` and `body`/`collar`, clusters left/right ears separately, detects facing direction, clamps rotations to ±15°, expands SVG filter bounds so rotated ears never clip, and layers WAAPI (`composite: "add"`) part-specific wiggles over active poses.
- **Night Mode & Accessories (`night/`):** Smooth 1.2 s Lab colour interpolation per part, blue-grey paper rims, glowing moon/lantern halos outside the thresholded paper filter, twinkling starfield, and 3D fireflies. Pre-drawn F13 accessories (`crown`, `hat`, `flower`) fit onto the head's upper contour via relative SVG CTM + `MutationObserver` so they tilt with head poses, and `/api/mention` (`night/mention.mjs`) asks Gemini to weave one short mention into the page text.
- **Voice Narration & Edits (`voice/`):** Gradium TTS (`POST /api/speech/tts`, Abigail voice, mood-tuned `padding_bonus` and `temp`, disk-cached WAV) reads pages aloud. Hold-to-talk captures 24 kHz WAV → Gradium ASR (`POST /api/speech/asr`) → Gemini (`voice/edits.mjs`) maps utterances strictly onto the **real** F13 part names of the current book (rejecting invented parts or unsupported items), then dispatches live DOM edits.
- **Printable Cut-Out Cast Sheet (`castsheet/castsheet.js`):** Browser geometry pipeline: synchronous `Path2D` silhouette rasterization → Felzenszwalb–Huttenlocher exact 2D Euclidean distance transform → exterior flood-fill (removing interior holes) → sub-pixel Marching Squares → Taubin smoothing + Ramer–Douglas–Peucker + Centripetal Catmull–Rom cubic Béziers → merged with an L-fold stand tab into a `210mm × 297mm` A4 print SVG and a 1:1 hairline cutting-machine SVG. *(Lead TODO: confirm `take-home/` button integration from `/book/` before submitting.)*
- **Event Log & Security (`events/`, Aikido):** Local embedded ClickHouse (`chDB`) event store + single honest SQL query view *(Lead TODO: confirm `events/` integration before submitting)*, and repository scan via Aikido Security *(Lead TODO: attach clean report screenshot)*.

---

## Challenges We Ran Into

- **F13 prompts can sneak in backgrounds or awkward details.** Asking for a "rope bridge" returned a full forest scene with 99 parts and 102 fill-ins; "pine tree" drew a broadleaf tree; "small pink flower" initially drew a botanical cross-section diagram; and "big shiny eyes" on a fox produced whisker strokes that read like teeth. We solved this with curated prompt rules in the planner, `pipeline/parts.mjs` scenery stripping (`?clean=1`), and a visual style check across every starter asset.
- **F13 part names repeat and vary.** Pip's scarf comes in multiple `<g>` groups, and one drawing's parts never match another's. We never let Gemini invent part names in `story.json`: poses derive joints purely from geometry + real part names after F13 draws the asset, and voice edits pass the exact real part list into Gemini and validate every op against it.
- **SVG filters inside CSS 3D.** Live `feTurbulence` per card ruined frame rates, wide `feGaussianBlur` glows clipped on 3D-composited cards in Chromium, and `feComponentTransfer` inside the paper border filter turned soft glows into hard blobs. Switching to one static 256×256 canvas grain tile, expanding filter headroom by 18%, placing glow layers outside `<g class="art">`, and moving the moonlight aura behind the book fixed all three.
- **Head-tracking accessories without double rotation.** Chromium's `getComputedStyle().transform` mirrors SVG `transform` attributes, which initially rotated Pip's crown twice when her head tilted. Computing the exact relative matrix via `art.getCTM().inverse().multiply(anchorEl.getCTM())` locked the crown cleanly to her forehead across every mood.
- **Clean cut lines with zero holes or snags.** A naive outline around multi-part SVGs leaves gaps between disconnected pieces and sharp interior pockets where scissors tear paper. Using exact 2D EDT dilation + morphological closing + exterior flood-fill + centripetal Catmull–Rom Béziers gave us one continuous, self-intersection-free cut path per figure.

---

## What We're Proud Of

- **A look of its own.** Every F13 drawing goes through `paperize` and comes out cohesive, warm, and unmistakably hand-cut—preserving F13's realistic anatomy and shading rather than flattening it.
- **Zero-drift posing from raw vectors.** Computing neck, ear, tail, and wing joints directly from F13's SVG outlines—without hand-rigging each animal—works across fox, owl, bunny, and hedgehog.
- **Strict truthfulness in voice edits.** Testing 14 varied utterances (including impossible requests like *"color Pip's wings bright pink"* or *"give Pip a giant laser spaceship"*) passed 14/14: real parts edit cleanly, impossible parts are rejected cleanly.
- **Holding the result.** Generating an exact-scale A4 sheet (`100 mm` tall hero fox, zero self-intersections, L-stand fold lines) that turns a digital story into a real paper figure on the table.

---

## What's Next

- **More paper palettes & story worlds** (ocean, snow, lantern market) alongside `forest` and night mode.
- **Full scene cut-outs** (printable foldable paper bridge, trees, and a miniature paper theatre stage box—not just the cast).
- **Live multi-page accessory continuity in text** and kid-friendly undo/redo history.
- **Real-time WebSocket voice streaming** with Gradium so kids can interrupt and chat while the narrator reads.
- **Safari 3D filter fallback** so the book runs smoothly on iPads as well as Chrome laptops.

---

## Track & Partner Technologies Used

- **Track:** F13 — Interactive Graphics
- **Partner technologies:**
  1. **F13 Espresso** — native named-part vector generation for all characters, props, and accessories (`pipeline/f13.mjs`, `pipeline/parts.mjs`, `night/accessories.mjs`)
  2. **Gradium** — mood-tuned TTS storytelling narration and ASR for spoken edits (`voice/tts.mjs`, `voice/asr.mjs`, `voice/routes.mjs`, `voice/client.js`)
  3. **ClickHouse** — local embedded ClickHouse (`chDB`) event log + SQL query view (`events/` — *lead TODO: confirm wired before submit*)
  4. **Aikido Security** — repository security scan & clean report screenshot (*lead TODO: run scan & attach screenshot*)
  5. **Google Gemini** (`gemini-3.8-flash`) — story twist planning, real-part voice-edit parsing, and minimal accessory text rewrites (`pipeline/planner.mjs`, `voice/edits.mjs`, `night/mention.mjs`)
