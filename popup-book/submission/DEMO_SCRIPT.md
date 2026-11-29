# Paper Tales — Stage Demo & 2-Minute Video Script

Lead with the physical paper cut-outs, articulated split-pin puppets, and zero-drift poses—never pitch "AI writes a story". Always highlight **what only native named-part F13 vectors make possible**.

---

## Pre-Stage Checklist (5 minutes before walking up)

- Server running locally: `node popup-book/pipeline/server.mjs` (`http://localhost:5190`).
- Chrome open at `http://localhost:5190/` (1440×900 or 16:9, sound up for Gradium Realtime narration).
- Verify all 12 heirloom starter books are cached (instant open, 0 waits) and Pip's narration WAVs are warmed in `popup-book/voice/cache/`.
- Have **pre-printed cut-and-folded Pip (red scarf + crown)** AND a **brass-brad articulated Ember the Dragon paper puppet** in hand to pass to judges.
- Keep a second tab ready on `http://localhost:5190/events/` (live ClickHouse `chDB` SQL ledger).

---

## Part 1: 3-Minute Live Stage Script

### 0:00 – 0:15 · Hook (Physical Paper First)
- **Action:** Hold up the cut-and-folded Pip the fox and wiggle Ember the Dragon's brass-brad wing & head.
- **Say:** *"These paper puppets came straight out of our app ten minutes ago. Screen stories are passive—a kid taps next, the laptop closes, and nothing stays in their hands. We built Paper Tales: a 3D paper theatre built on F13 Espresso's named-part vectors, so kids poke characters to talk, repaint them across every spread, and print articulated paper puppets they can actually hold."*

### 0:15 – 0:50 · Live Frontispiece, 12-Book Library & Zero-Drift Mood Poses
- **Action:** Show `http://localhost:5190/` briefly (live 3D open book + 12 animal-first volumes across 7 worlds), then open *Pip and the Wobbly Bridge* directly onto **Spread 3 (wobbly bridge)**. Toggle **Read** for 4 seconds of mood-paced **Gradium Realtime** narration, then pause.
- **Action:** Point to Pip's `scared` pose (ears pinned back, head lowered). Flip once to **Spread 4 (`brave`)** so judges see the exact same fox raise her head and tail, then flip back to Spread 3.
- **Say:** *"Every character is drawn once by F13 Espresso as named vector parts—head, ear, scarf, tail. We sample the SVG outlines in pure JS to find real joints and pose the exact same fox by mood across every spread. Zero regeneration, zero visual drift, 60 FPS page turns."*

### 0:50 – 1:35 · Play-First Part Dialogue, Live CIE-Lab Repainting & Night Mode
- **Action:** Tap Pip's **scarf** → she wiggles and speaks in a floating storybook bubble → click **Paint** right in the bubble → pick **crimson red**. Flip to Spread 4 and back: her scarf is red on every spread. Tap Pip's scarf again so she celebrates her new ruby red scarf.
- **Action:** Open **Dress up** → click **Crown** (golden F13 crown snaps onto Pip's forehead, tilts with her pose, and Gemini weaves one gentle line mentioning the crown into the spread prose). Toggle **Night Mode** (~560 ms per-part Lab moonlight shift with celestial starfield and selectively lit lanterns).
- **Say:** *"Tap any vector part and it reacts around its real joint and talks back. Hit Paint—CIE-Lab repainting shifts every matching scarf group across all five spreads instantaneously while keeping F13's shading. Snap on a crown, and it fits her head contour and follows her head tilt."*

### 1:35 – 2:25 · The Vector Finale: A4 Stand-Up Cast, Brass-Brad Movable Puppet & Cricut Cut File
- **Action:** Click **Cut-out** → show Pip's 1:1 A4 Stand-Up Cast Sheet carrying her **red scarf** and **golden crown**, wrapped in one smooth, hole-free outer die-cut contour with dashed L-fold stand tabs.
- **Action:** Switch to **Ember the Dragon → Movable Puppet** (4 separate pieces: Body with synthesized neck/hinge tabs, Head, Wing, Tail + Pin A/B/C crosshairs + Assembly Guide), then toggle **Cut File** for 4 seconds to show the 1:1 hairline Cricut/laser SVG cut lines. Hand the physical puppets to the judges.
- **Say:** *"And here is what flat pixels can never give you cleanly. One click exports either a 1:1 A4 stand-up sheet—carrying every color and crown the child added—or splits a character into an articulated brass-brad movable puppet with overlap tabs, pin crosshairs, and a hairline Cricut SVG cut file. Here—keep them."*

### 2:25 – 3:00 · ClickHouse Ledger & Close
- **Action:** Switch for 10 seconds to `http://localhost:5190/events/` showing live ClickHouse `chDB` SQL queries (real recolors, F13 latency, event counts).
- **Say:** *"Under the hood: F13 Espresso for named-part vectors, Gradium Realtime WebSockets for mood-paced voice narration, embedded ClickHouse chDB for live SQL telemetry, Aikido Security hygiene across a zero-dependency server, and Google Gemini for folding any child's prompt into a fresh 5-spread book. Screen stories are passive; named vectors turn them into something kids can hold. Thank you."*

---

## Part 2: 2-Minute Demo Video Shot List

Target runtime: **1:55 – 2:00** (1080p, 30 fps, crisp audio).

| # | Time | Shot |
|---|---|---|
| **1** | 0:00–0:10 | Physical shot: hand standing up the cut-and-folded red-scarf crowned Pip + wiggling Ember's brass-brad wing on a wooden desk. |
| **2** | 0:10–0:24 | Landing page (`http://localhost:5190/`): live 3D open-book hero + scroll through the 12 animal-first heirloom hardcover volumes across 7 worlds. |
| **3** | 0:24–0:44 | *Pip* Spread 3 → Spread 4: 4 seconds of Gradium Realtime narration + zero-drift geometric mood pose (`scared` ↔ `brave`). |
| **4** | 0:44–1:04 | Tap Pip's scarf → play-first speech bubble → click **Paint** → crimson red across all spreads + color-aware reaction line. |
| **5** | 1:04–1:22 | **Dress up** → golden crown snaps onto Pip's forehead & Gemini updates page text → toggle **Night Mode** (~560 ms moonlight + celestial starfield). |
| **6** | 1:22–1:46 | **Cut-out** → A4 Stand-Up Sheet (red scarf + crown) → switch to **Ember → Movable Puppet** (4-piece split-pin sheet) → flash **Cut File** (hairline Cricut SVG). |
| **7** | 1:46–2:00 | Quick flash of live **ClickHouse `/events/`** SQL ledger + close back on physical paper puppets next to the laptop. |
