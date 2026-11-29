# Paper Tales — Stage Demo & 2-Minute Video Script

Aligned with `PLAN.md §9`. Lead with the physical paper fox, cut lines, and zero-drift poses—never pitch "AI writes a story". Use **"paper theatre"** in speech rather than "pop-up".

---

## Pre-Stage Checklist (5 minutes before walking up)

- Server running locally: `node pipeline/server.mjs` (`http://localhost:5190`).
- Chrome open at `http://localhost:5190/book/?starter=pip` (1440×900 or full-screen 16:9, volume up for Gradium narration, mic permission granted).
- Verify all 5 pages of `pip` are cached (instant open, 0 network waits) and narration WAVs are warmed in `voice/cache/`.
- Have **2–3 pre-printed, cut, and folded paper Pip figures** (including one with a red scarf and golden crown) + one printed A4 cut-out sheet in hand.
- Keep a second tab ready on `http://localhost:5190/castsheet/` (in case the in-book `take-home/` button is still being finalized) and `http://localhost:5190/events/` (ClickHouse SQL view, once wired).
- Fallback: pre-recorded 2-minute video open in a paused window; DevTools snippet `window.voiceEdit("give her a crown")` / `window.setNight(true)` ready if room audio is too loud for the mic.

---

## Part 1: 3-Minute Live Stage Script

### 0:00 – 0:15 · Hook (Physical Paper First)
- **Action:** Hold up a real cut-and-folded paper Pip the fox standing on her L-fold tab.
- **Say:** *"This paper fox came out of our app ten minutes ago. Screen stories are passive—a kid taps next, closes the laptop, and has nothing in their hands. We built Paper Tales: a bedtime paper theatre built on F13's named-part vectors, so kids can change the story part by part, and then cut out the cast and hold it."*

### 0:15 – 0:50 · The Paper Theatre & Poses Without Drift
- **Action:** Show the open browser (`?starter=pip`, Page 1). Gently move the mouse to tilt the 3D book. Toggle **🔊 read** for one short sentence of Gradium narration, then pause it. Click the right page edge to turn to Page 2, then **Page 3 (the wobbly bridge)**.
- **Action:** Pause on Page 3 so the cards rise and Pip settles into her `scared` pose (ears pinned back, head lowered, tail tucked). Tap Pip's tail so it swishes around its hip joint; tap her ear so it flicks. Flip once to **Page 4 (brave)** so judges see the exact same fox raise her head and tail. Flip back to Page 3.
- **Say:** *"Every character and prop is drawn once by F13 Espresso as named vector parts and styled into cut paper—cream die-cut border, static grain, warm palette. Notice Pip on the wobbly bridge: we didn't regenerate a new fox for each mood. We locate her real joints from the SVG outlines—neck, ear bases, tail root—and pose the exact same fox across every page. Zero drift. And when you tap a part, it reacts right where it attaches."*

### 0:50 – 1:30 · Direct Tap-to-Recolour Across Every Page + Night Mode
- **Action:** Invite a judge (or tap yourself if seated far) to click Pip's **scarf** → the torn-paper swatch picker opens → pick **red** (`#a3412c`). Immediately click next/prev to flip to Page 4 and back to Page 3 so the room sees the red scarf on every spread.
- **Action:** Hold **🎤 talk** and say: *"Make it night."* (1.2 s transition: moonlit palette, twinkling stars, hovering 3D fireflies, glowing moon).
- **Say:** *"No prompt needed for everyday edits—just tap Pip's scarf and pick red. Because every page shares the same named-part SVG, her scarf turns red across the entire book instantly, keeping F13's shading, for free. And when you hold talk, Gradium transcribes your voice and Gemini maps it strictly onto the real part names in the drawing. 'Make it night' shifts the whole paper theatre—paper, borders, cards, and sky—into moonlight."*

### 1:30 – 2:00 · Voice Accessory + Minimal Story Rewrite
- **Action:** Hold **🎤 talk** (or let a judge speak): *"Give her a crown."* Watch the pre-drawn F13 golden crown snap onto the contour of Pip's head (tilting with her pose) and point to the story text on the left page where one new line mentions the crown.
- **Say:** *"Say 'give her a crown'—a pre-drawn F13 crown snaps right onto the top contour of her head, tracks her head tilt across every page, and Gemini gently weaves one short line about the crown into the page text without rewriting the book."*

### 2:00 – 2:30 · Take the Cast Home (The Vector Finale)
- **Action:** Click **✂ take home** (or switch to the live A4 cast sheet view) showing the A4 sheet with Pip in her **red scarf** and **golden crown**, the single continuous outer die-cut line wrapping the crown and stand tab, and the dashed fold creases. Flash the hairline cutting-machine SVG view for 3 seconds. Walk over and **hand the pre-printed cut-out fox / A4 sheet to the judges**.
- **Say:** *"And here is the part pixels can't give you cleanly. One click turns the cast—with the child's red scarf and crown—into a 1:1 A4 cut-out sheet. We compute a smooth, hole-free outer cut path with an L-fold stand tab for scissors, plus a matching hairline SVG cut file for a cutting machine. Here—you can keep her."*

### 2:30 – 3:00 · Close
- **Action:** Leave the open moonlit crowned Pip spread (or the A4 sheet) on screen.
- **Say:** *"Under the hood we're running F13 Espresso for named-part vectors, Gradium for mood-paced narration and voice edits, Gemini for twists and strict real-part edits, ClickHouse for our event log, and Aikido on the repo. Screen stories are passive. F13 gave us named parts—so kids get a story they can change, then cut out and hold. Thank you."*

> **If selected for the 5-minute Finals:** Keep the exact 3-minute arc above, then spend 1:30 showing (1) a short typed twist in the bottom bar (*"a firefly helps Pip home"*) reusing cached assets while F13 draws only the new prop, and (2) the honest ClickHouse SQL query screen (`events/`) showing real session edits and cached vs fresh F13 draw times.

---

## Part 2: 2-Minute Demo Video Shot List (Submission Deliverable)

Target runtime: **1:55 – 2:00** (1080p, 16:9, clean Chrome window, audio clearly mixed so Gradium narration is audible).

| # | Time | Duration | What's on screen | Voice-over line |
|---|---|---|---|---|
| **1** | 0:00–0:08 | 8 s | **Phone/webcam shot on a wooden table:** hand places a real cut-and-folded paper Pip the fox (red scarf, golden crown) standing upright on her paper stand tab. | *"This little paper fox came out of our app ten minutes ago. Screen stories are passive—Paper Tales turns a bedtime story into a paper theatre kids can restyle, pose, and hold."* |
| **2** | 0:08–0:22 | 14 s | **Screen capture (`/book/?starter=pip`):** Pip Page 1 opens. Gentle mouse tilt shows 3D parallax depth, die-cut borders, paper grain, and drop shadows. Click **🔊 read**—let 4 seconds of Gradium's Abigail narrator play cleanly. | *(Brief pause for Gradium voice, then)* *"Every character and prop is generated once by F13 Espresso as named vector parts, then styled by our paper engine into warm, hand-cut cards."* |
| **3** | 0:22–0:42 | 20 s | **Page turns + Poses without drift:** Click to turn to Page 2, then **Page 3 (wobbly bridge)**. Zoom/focus on Pip: ears pin back, head drops (`scared`). Tap her tail → swishes around hip joint. Turn to **Page 4 (brave)**: head lifts, tail rises. | *"Because F13 gives us named parts, we find each character's real joints from the SVG outlines—neck, ear bases, tail root—and pose the same fox by mood across every page. No regeneration, no character drift. Tap any part and it moves where it attaches."* |
| **4** | 0:42–0:58 | 16 s | **Direct tap-to-recolour:** Click Pip's scarf → torn-paper swatch picker pops open → pick **red**. Flip to Page 4 and back to Page 3: the scarf is red everywhere with shading preserved. | *"Kids don't need prompts to play. Tap Pip's scarf, pick red, and every scarf group updates across the entire book in an instant—preserving F13's shading with zero redraws."* |
| **5** | 0:58–1:16 | 18 s | **Voice edit 1 — Night mode:** Hold **🎤 talk**, speak *"Make it night."* Status pill confirms `night`. Watch the 1.2 s transition: moonlit Lab palette, blue-grey paper rims, glowing moon, twinkling stars, and 3D fireflies rising over the meadow. | *"Hold talk and Gradium transcribes your voice while Gemini maps it strictly onto the real part names in the book. 'Make it night' shifts every card, page, and light into moonlight."* |
| **6** | 1:16–1:32 | 16 s | **Voice edit 2 — Crown + story text:** Hold **🎤 talk**, speak *"Give her a crown."* Golden F13 crown snaps onto Pip's head (tilting with her pose). Highlight the left-page story text updating with one gentle sentence mentioning the crown. | *"Say 'give her a crown'—the pre-drawn F13 crown fits onto her head contour, follows her head tilt across pages, and Gemini weaves one quiet line about it into the story."* |
| **7** | 1:32–1:48 | 16 s | **Cut-out cast sheet + cutting file:** Trigger **✂ take home** (or show `/castsheet/` with red scarf + crown). Zoom into the smooth single-loop outer cut line wrapping Pip's crown and the dashed L-fold stand tab. Toggle to the hairline **cut file** SVG view for 3 seconds. | *"At the end, one click builds a 1:1 A4 cut-out sheet carrying every edit the child made—with a smooth outer cut path, a fold-back stand tab, and a cutting-machine SVG. Pixels can't give you clean cut lines like this."* |
| **8** | 1:48–1:55 | 7 s | **Quick architecture / ClickHouse flash** *(optional if `events/` is wired; otherwise stay 4 s longer on printed sheet + quick flash of `bramble`/`lulu` starters)*: 4-second glance at `events/` live SQL queries + 3-second cut back to the real paper fox on the table. | *"Built with F13 Espresso, Gradium voice, Gemini, ClickHouse, and Aikido."* |
| **9** | 1:55–2:00 | 5 s | **Closing shot:** Real paper fox sitting next to the open laptop book. Subtle title card: **Paper Tales — Big Berlin Hack 2026**. | *"Paper Tales: a story you can change, cut out, and keep."* |

---

### Recording Tips
- Record at **1920×1080 or 1440×900**, 30 fps, cursor visible so judges can follow every click.
- Warm up `voice/cache/` before recording so Gradium narration starts with zero lag.
- Keep shot 1 (real paper fox) to 8 seconds max—just long enough to make the screen-to-paper promise concrete before showing the live app.
- Upload to Loom / YouTube (unlisted or public) and test the link in an incognito window before pasting into the submission form.
