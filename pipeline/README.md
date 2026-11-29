# Paper Tales: pipeline

Starter story or twist → `story.json` → every asset drawn by F13 Espresso (queued, cached) → real part lists.
Node ≥ 22, ESM, zero dependencies. Run everything from `popup-book/`.

```bash
node pipeline/prefetch.mjs      # draw + cache all starter assets (run once; the demo then never waits)
node pipeline/server.mjs        # http://localhost:5190  (PORT=… to change)
```

Secrets: `ESPRESSO_API_KEY` and `ESPRESSO_BASE_URL` are read from `popup-book/../.env` (never logged).
Optional: `GEMINI_API_KEY` (env or `.env`) turns on the Gemini planner for twists, `GEMINI_MODEL` (default `gemini-2.5-flash`).

## Files

| file | what |
|---|---|
| `f13.mjs` | F13 client. One queue per process: max 2 requests in flight, starts ≥ 700 ms apart, retries 429/5xx/network with backoff (honours `Retry-After`; a 429 pauses the whole queue), 300 s timeout, 6 attempts. Cache: `cache/<sha256(prompt)>.svg` (+ `.json` meta with the prompt). Duplicate prompts share one job. `draw(prompt) → {hash, svg, cached, ms}` |
| `parts.mjs` | `parts(svg) → [{name, count}]` (top-level `<g>`, name = first `<!--comment-->`, unnamed = fill-ins, not listed). `stripScenery(svg, {prompt})` removes named scenery groups (tree/water/rock/…) unless the word is in the asset's own prompt. `summarize(svg, prompt)` adds counts and an `isScene` verdict. String-based, works in Node and the browser. |
| `planner.mjs` | `plan({starter}|{twist, starter?}) → {story, source}` and `validateStory(obj)` (hand-written: types, enums, 2–7 assets, 3–8 pages, 1–6 cards, unknown asset ids rejected, x/depth clamped to 0..1, unknown keys dropped, unknown palette → `forest`). Gemini REST in JSON mode with our prompt-writing rules; one corrective retry; otherwise falls back to the closest starter. |
| `starters/*.json` | `pip` (Pip and the Wobbly Bridge), `bramble` (Bramble and the Fallen Star), `lulu` (Lulu's Little Boat). 5 pages each, 5–6 assets, moods calm → happy → scared → brave → sleepy. |
| `server.mjs` | `node:http` API + static server for `popup-book/`. |
| `prefetch.mjs` | Seeds the cache from `style-test/assets` (same prompts), draws the rest, prints a report, writes `prefetch-report.json`. `--force` redraws. |

## API

| method | path | returns |
|---|---|---|
| GET | `/api/starters` | `[{id, title, pages, assets:[ids], cached}]` |
| GET | `/api/starters/:id` | the starter's story.json |
| POST | `/api/book` | body `{"starter":"pip"}` or `{"twist":"…", "starter"?:"pip"}` → `{id, source, story, assets:{assetId:"/api/asset/<hash>"}, pending:[assetIds], status}`. Returns at once; drawing runs in the background. |
| GET | `/api/book/:id/status` | `{total, ready, pending, failed, done, queue, assets:{id:{url, state, error?, parts?, isScene?, scenery?}}}`. `parts` is the real part list, ready for poses/edits. |
| GET | `/api/asset/:hash` | raw F13 SVG (200, immutable), 202 while queued/drawing, 502 if it failed, 404 unknown. `?clean=1` strips named scenery. |
| GET | `/api/asset/:hash/parts` | `[{name, count}]` |
| GET | `/*` | static files from `popup-book/` (e.g. `/src/paperize.js`), dotfiles and `..` refused |

```js
const book = await (await fetch("/api/book", {method: "POST", body: JSON.stringify({starter: "pip"})})).json();
// poll /api/book/<id>/status until done, or just fetch each book.assets[id] and retry on 202
```

## Prompt results

Run on 2026-11-28 by `prefetch.mjs`: all 15 unique assets came back as usable single objects (0 scenes, 0 failures). Part names are the real F13 names.

| asset | prompt | named parts / fill-ins | verdict | top part names |
|---|---|---|---|---|
| bramble/bramble | a small round hedgehog with soft brown spines, big shiny eyes and a tiny pink nose, wearing a knitted hat, cute and charming, side view | 15 / 0 | single object | quill back, body, hat, hat brim, head quill, foreleg×2, snout |
| bramble/star | a little golden star with a sweet smiling face, storybook style, isolated object | 6 / 2 | single object | star, eye×2, blush×2, mouth |
| bramble/fir, pip/fir | a tall fir tree | 60 / 3 | single object | branch×26, trunk×8, cone×26 |
| bramble/moon | a smiling crescent moon, storybook style, isolated object | 1 / 0 | single object | crescent moon |
| bramble/ladder | a tall wooden ladder, storybook style, side view, isolated object | 43 / 0 | single object | side rail×7, tread×21, riser×10, hinge×4, foot |
| bramble/mushrooms, pip/mushrooms | a group of three small red toadstool mushrooms | 14 / 0 | single object | cap×3, stem×3, ring×5, cap underside×3 |
| lulu/lulu | a small fluffy bunny with long floppy ears and big shiny eyes, wearing a yellow raincoat, cute and charming, side view | 34 / 0 | single object | coat body×2, head, body, coat sleeve, front paw, tail, coat collar×2 |
| lulu/frog | a small round green frog with big shiny eyes and a wide smile, sitting, cute and charming, side view | 23 / 0 | single object | body, hind leg, belly, foreleg×2, lower chest, upper chest, foot×3 |
| lulu/boat | a small wooden rowing boat, storybook style, side view, isolated object | 38 / 3 | single object | hull×3, interior hull×22, gunwale×2, thwart×8, rib×3 |
| lulu/lilypad | a round green lily pad with one pink water lily flower, isolated object | 59 / 1 | single object | lily pad×20, petal×36, sepal, stamen×2 |
| lulu/reeds | a clump of tall cattail reeds, storybook style, isolated object | 65 / 0 | single object | stem×35, leaf×19, cattail head×11 |
| lulu/lighthouse | a little red and white striped lighthouse, storybook style, isolated object | 45 / 0 | single object (scenery: rock) | rock, tower wall×4, red stripe, door, gallery wall×2, roof, plinth×2 |
| pip/pip | a cute little fox wearing a scarf and a satchel (style-test fox A, the team pick) | 40 | single object | body, head, tail tip, scarf×2, satchel flap×2, cheek, front paw×2 |
| pip/owl | a small round owl with fluffy feathers and big shiny eyes, perched, cute and charming, side view | 19 / 0 | single object | body, wing, head, facial disc, tail×2, foot×2, pupil×2 |
| pip/bridge | a small arched wooden footbridge, storybook style, side view, isolated object | 52 / 2 | single object | handrail×5, side beam×2, railing post×10, end beam×2, walkway plank×27, bracket×6 |

Notes:
- `pip`, `bridge`, `fir` and `mushrooms` are the hand-checked style-test drawings (seeded from `style-test/assets`). The rest were drawn by this pipeline (10–40 s each; the owl took 14 s).
- The **moon** came back as one `crescent moon` shape with no face, despite "smiling". Fine as a card, but there's nothing to pose.
- The **lighthouse** includes one `rock` part (its base). It isn't a scene, but `/api/asset/<hash>?clean=1` strips it.
- The **lily pad** has 20 pad pieces and 36 petals, and the **reeds** have 65 parts, so paperize's simplify step matters for those.

Known bad prompts (from the style test, not used):

| prompt | result |
|---|---|
| a single pine tree, conifer, evergreen | broadleaf tree (`foliage`×42) |
| a single small wooden footbridge with rope railings, side view, isolated object, no background | whole scene: tree×12, water×7, rock×4, bunting, 102 fill-ins (`stripScenery` cuts 13 part names down to 8) |
| a cute little fox wearing a scarf and a satchel | **chosen** for Pip. The "small chubby fox kit…" wording is rounder but its whiskers read as teeth |
