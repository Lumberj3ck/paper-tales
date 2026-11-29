# Paper Tales: build plan (working name)

**One line:** a story becomes a hand-cut paper theatre. Kids restyle and pose every character part by part, every change runs through the whole book instantly, and at the end the cast comes out of the printer as real paper cut-outs.

**The problem, honestly:** screen stories are passive. This turns a bedtime story into paper you can hold, cut and play with.

Track: F13 (creativity 70%, real problem 30%). Code freeze is Sun 11:30, submission Sun 14:00 CET.

*Revised after a red-team review (23:50). The red team scored the first draft 6.1/10. The changes it prompted are marked ★.*

---

## 1. Why this can win

| Against | Our edge |
|---|---|
| Fingertip (accessibility, strongest real problem) | We beat it on **beauty, emotion and a physical finale**: judges get a paper fox to hold. It's a stage demo the whole room feels, with its own visual style. |
| Assemble, f13shion, dotMesh (making tools) | We're an experience, not a tool. Nobody in this field does stories. |
| "Another AI storybook" ★ | AI storybooks are a crowded genre in general, so we don't pitch "AI writes a story". We pitch **paper you can change and then hold**: the look, part-level restyling and poses, and the printed cut-out cast. |
| "A raster model could do it" ★ | We don't claim "only vectors can". We claim **instant, exact, free and zero drift** (§3), and the printed cut lines, which raster really can't match. |

**Our own style is the product.** Every F13 drawing goes through our **paperize** step and comes out looking hand-cut. Judges should recognise a Paper Tales page from across the room.

---

## 2. The experience (what the user does)

1. **Pick or tell a story.** In the demo, choose one of 3 cached starter stories, or say a short twist out loud. Full free-form generation exists, but it isn't what we show on stage. ★
2. **The book folds itself.** Cards rise page by page as the assets arrive.
3. **Read and play.** Click or use the arrows to turn pages. ★ Cards fold down, the page swaps, and the next cards rise. Tap any part and it wiggles, sways or bounces. A warm narrator voice reads each page.
4. **Restyle anything by tapping it.** Tap any part (the scarf, the bridge ropes, the sky) and a small paper swatch picker opens. Pick a colour and that part changes on every page. This is the core: direct edits on the SVG itself, no voice or AI needed.
   **Or say it** (voice goes through Gemini to edit ops):
   - "Make her scarf red": the `scarf` part, on every page.
   - "Give her a crown": an accessory snaps onto the top of the `head` part. The text mentions it (the only edit that rewrites text). ★
   - "Make it night": every set switches to the night palette.
5. **Characters act** ★. The same fox changes pose by page: ears back and head lowered on the scared page, tail up on the brave one.
6. **Take the cast home** ★. Print a cut-out sheet: each character with a die-cut line, a fold tab at the base, and the kid's recolours (red scarf, crown). Cut, fold, play.

---

## 3. The vector moments (these lead the demo)

1. **The printed cut-out cast** ★ (the strongest one). Exact cut and fold lines come from the part outlines, ready for scissors or a cutting machine. A raster image can't give you a clean cut path.
2. **Poses without drift** ★. Per-page rotations of named parts (ears, head, tail) give the *same* character different moods. Raster regeneration would redraw her differently each time.
3. **One edit, every page, instantly.** "Make her scarf red" is a fill change on one named part of the shared cast SVG: instant, exact, free, with no regeneration and no drift. On its own a judge may call it "a CSS variable", so it supports moments 1 and 2 and doesn't lead.
4. **Tap a part, it moves.** A generic wiggle around the part's own base, on any named part.

---

## 4. Art direction: the paperize style engine

Input is any F13 SVG (flat fills, named parts). Output is a "card" in our style.

| Rule | How |
|---|---|
| **Harmonise, don't flatten** ★ | Each book has one warm paper palette. Each fill is **blended 40–60% toward** its nearest palette colour (in Lab colour space), not replaced, so F13's shading survives. |
| **Simplify carefully** ★ | Merge or drop tiny parts below an area threshold, **except** parts named eye, pupil, nose, mouth, whisker or highlight. Those always stay. The bridge came back with 99 parts, and we want about 20–40 visible shapes per card. |
| **Die-cut border** ★ | A cream border using an SVG `feMorphology` dilate on the alpha channel, behind the card. Robust on any shape, no path geometry. The printed sheet uses a real offset path for the cut line. |
| **Paper grain** ★ | **One static grain texture** overlaid (multiply), not a live `feTurbulence` per card, which re-renders on every 3D move and kills the frame rate on tablets. |
| **Cut seams** | Keep F13's thin gaps between parts: they already read as paper pieces. |
| **Hand-cut feel** | A small random rotation (±1.5°) per card and a 1–2 px edge highlight. |
| **Depth** | A soft drop shadow per card, offset by its depth. A darker contact shadow at the base. |
| **Scale** ★ | Every asset has a size class (tiny, small, medium, large, huge) set by the planner. Cards are normalised to it, so the fox isn't as tall as the bridge. |
| **Type** | A storybook serif for the text and a small-caps plate label ("PLATE 02"). |
| **Motion** | Cards rise with a slight overshoot as a page opens and fold flat as it closes. A tapped part wiggles with spring easing. Nothing is linear. |

**A fairy tale, a little more real.** It must still feel like a fairy tale: warm, cute and charismatic. Our twist is that the characters are a bit more realistic and detailed than usual storybook art (F13 draws an anatomically believable fox), which gives the book its own signature. Cute comes from prompt wording (to test: "a cute little fox…", "a storybook fox…"), soft rounded silhouettes, the warm palette, and charming details and motion. Realism comes from F13's anatomy and detail.
- **Decided at the 00:30 style test** ★: where the cute/realistic balance sits, and whether palette blending helps.
- **Plan B:** border, grain and shadow only, with no palette change at all.

---

## 5. Architecture

```
starter story / short voice twist ──► [Gemini: story planner] ──► story.json (assets + pages, no part ids)
                                                   │
                                   unique assets   ▼
                          [F13 asset queue: ~1.5 req/s per key, cache by prompt]
                                                   │ raw SVG
                                                   ▼
            [paperize: harmonise, simplify (keep faces), border, scale] ──► cards + real part list
                                                   │
                       [Gemini: interactions & poses from the REAL part list] ★
                                                   │
     tap or voice edits ──► edit ops on named parts ─┤
                                                   ▼
          [book renderer: CSS 3D book, inline SVG cards, click page turns, mouse tilt]
               │                    │                         │
        [Gradium TTS]      [ClickHouse: event log]     [print: cut-out cast sheet]
```

### story.json (Gemini output, schema-validated)
```json
{
  "title": "Pip and the Wobbly Bridge",
  "palette": "forest",
  "cast":  [{"id":"pip","prompt":"a cute little fox wearing a scarf and a satchel","size":"small"}],
  "props": [{"id":"bridge","prompt":"a wooden rope bridge","size":"large"},
            {"id":"pine","prompt":"a pine tree","size":"huge"}],
  "pages": [{
    "text": "Pip had never crossed the river…",
    "mood": "scared",
    "cards": [{"asset":"pine","x":0.1,"depth":0.2},{"asset":"bridge","x":0.5,"depth":0.5},{"asset":"pip","x":0.25,"depth":0.85}]
  }]
}
```
- **No part ids in story.json** ★. Gemini plans *what* happens (the mood, which assets appear). Interactions and poses are picked in a second step, after F13 has drawn the assets, from their real part names. We never invent ids.
- **Assets are drawn once and reused on every page.** The cast stays identical, and edits apply everywhere.
- Prompts name **single objects**, not scenes: they're cleaner, and our layout places them.

### Pose ops (per page, from the real part list) ★
`rotate(asset, part, degrees)` around the part's base where it meets its neighbour, ±15° maximum. Mood presets map to the parts that exist: scared means ears back and head lowered; happy means tail up and head tilted. If a part doesn't exist, the pose is skipped. Never fail.

### Edit ops
`recolor(asset, part, colour)` · `attach(asset, anchorPart, accessoryPrompt)` · `mood(palette)`. Cut ★: `hide` and `addCast`.
- **Part matching:** F13 names can repeat or be vague ("body" ×3). A recolour applies to *every* group with that name (the scarf comes in 3 groups). Gemini maps "her scarf" to the real names.
- `attach` places the accessory at the top centre of the anchor part's bounding box, scaled to its width. Pre-draw the demo accessories (crown, hat, flower) so they arrive in about 1 s.

### Renderer
- **CSS 3D + inline SVG**, so parts are live DOM: tap, recolour and wiggle work natively. Two page planes. Each card is a `div` with an inline SVG, rotated on its base as the page opens.
- **Turns: click or arrow keys** ★. Sequence: cards fold down, the page swaps, the new cards rise. No drag-curl.
- **Tilt: mouse only** ★. Gyro is cut.
- **Night mode** on the demo set: a palette swap plus hand-placed glow on the lamps or windows of that one set. ★
- **Test early in the demo browser** (Chrome). Safari's `preserve-3d` with SVG filters is a known minefield.

### Print: the cut-out cast sheet ★
An A4 page per cast: each character as printed in the kid's colours, a cut line (offset path around the silhouette), a dashed fold line and a stand tab at the base. Export as PDF for printing, plus an SVG cut file for a cutting machine.

---

## 6. Partners (need ≥4)

| Partner | Real job |
|---|---|
| **F13 Espresso** | Every character, prop and accessory, as named parts |
| **Google Gemini** | Story planner, interactions and poses from the real parts, voice edit → ops |
| **Gradium** | Narration (cheap, emotional) and voice edits |
| **Aikido** | Repo scan, fix findings, screenshot for the submission |
| **ClickHouse** | Event log (generations, edits, page reads), shown as one honest query screen. ★ No parent dashboard: judges can tell padding. |

**To confirm tonight:** does Gemini count as a partner? If not, ClickHouse is our 4th, so keep it real but small.

---

## 7. Timeline (now ~00:00 Sun → freeze 11:30)

| By | Milestone | Gate |
|---|---|---|
| **01:00** | **Style test:** one hand-composed page (fox, bridge, pines) on an open book, paperized, mouse tilt, tap-to-recolour. Try 2–3 cute prompt wordings for the fox. | Is it beautiful? Decide the cute/realistic balance and whether palette blending stays (plan B otherwise). |
| 03:30 | End-to-end: starter prompt → Gemini story → F13 assets → paperize → 5-page book with click page turns | It works from a fresh starter |
| 05:30 | Tap-to-recolour across pages, poses per page, wiggle, narration, one voice edit | "Make her scarf red" plus the scared pose work |
| 07:30 | **Cut-out cast sheet printing**, night mode, crown with text | A paper fox in our hands |
| 09:00 | Polish: motion, the "folding" loading, plate labels, sound. Curate and cache the hero book and 3 starters. | Would we show it to a kid? |
| 10:00 | Aikido scan and fixes, README, ClickHouse query screen | — |
| 10:30 | Record the 2-minute video (also our fallback), rehearse the 3-minute demo twice | — |
| **11:30** | **Freeze** | — |

**Logistics tonight** ★: find a printer at the venue, plus scissors and thick paper. It's Sunday, so copy shops are closed. If no printer is available, pre-print at home or show the cut file on screen.

---

## 8. Workstreams (split across the team)

1. **Style and renderer:** paperize, the CSS 3D book, cards, motion, tilt. This is the heart.
2. **Pipeline:** Gemini story planner, F13 queue and cache, story.json validation, interactions and poses from the real parts.
3. **Edits and voice:** tap-to-recolour, swatches, accessories, Gradium narration and voice edits.
4. **Paper and submission:** the cut-out cast sheet, ClickHouse log, Aikido, README, video.

---

## 9. Demo script (3 min)

1. **0:00** Hold up a real paper fox: "This came out of our app 10 minutes ago."
2. **0:15** The curated hero book is already open. Turn pages, and the cards rise. On the bridge page, Pip is scared: her ears go back and her head drops. Tap her tail and it swishes.
3. **0:50** A judge taps the scarf and picks red. Flip through: it's red on every page. "Make it night": the book goes dark and the windows glow.
4. **1:30** A judge says "give her a crown". It snaps on, and the page text mentions it.
5. **2:00** Print: the cast sheet comes out with the red scarf and the crown. Hand it to the judges.
6. **2:30** Close: "Screen stories are passive. F13 gave us parts, so kids get a story they can change, then cut out and hold."

Fallback: the pre-recorded video, plus pre-printed sheets.

---

## 10. Risks

| Risk | Mitigation |
|---|---|
| Live generation stalls on stage ★ | The demo opens on a pre-generated, hand-checked hero book. Live generation is limited to one accessory (pre-drawn). Starter stories are cached. |
| Paperize makes the art worse ★ | Blend, don't snap. Never drop facial parts. Plan B is border, grain and shadow only. Decided at the 01:00 style test. |
| The style lands uncanny rather than cute | Test prompt wordings at the style test and keep a curated hero list. |
| Assets at different scales ★ | A size class per asset, normalised in paperize. |
| Part names vary ("body" ×3), and parts like `flap` may not exist ★ | Interactions and poses come only from the real part list. A recolour hits every group with that name. Generic wiggle as the fallback. |
| CSS 3D or filter performance ★ | Static grain texture. Simplify to about 20–40 shapes. Chrome only for the demo. |
| No printer on Sunday ★ | Find one tonight. Otherwise pre-print, and show the cut file. |
| Rate limit (2 req/s per key; we already hit a 429) | A queue at about 1.5 req/s per key. Team keys. Everything for the demo is cached. |
| "It's just an AI storybook" ★ | Lead with the paper fox in hand and the poses, not with "AI writes a story". |

---

## 11. Open decisions
- The final name (Paper Tales is the working name). Use "paper theatre" in the pitch rather than "pop-up". ★
- Who owns which workstream.
- Whether Gemini counts as a partner (ask at the help desk).
- Printer and paper source.
