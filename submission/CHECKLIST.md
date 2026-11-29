# Paper Tales — Big Berlin Hack 2026 Submission Checklist

**Deadlines (Sun 29 Nov 2026, CET):**
- **11:30** — Internal code freeze (integrate remaining modules, run Aikido final scan, record 2-min video)
- **13:30** — Target submission time (30-min buffer)
- **14:00** — **HARD DEADLINE** (competition opt-in + final submission)
- **15:30** — Live finalist demos on stage (5 min for finalists; 3 min for track demo)

---

## 1. Competition Rules & Required Deliverables

| Requirement | Status | Who | Notes / Action |
|---|---|---|---|
| Fresh build (built at Big Berlin Hack, 28–29 Nov) | **DONE** | Team | All modules in `popup-book/` built fresh during the hackathon. |
| Team size ≤ 5 members | **TODO (verify)** | Lead | Confirm exact member names & emails for the submission form and `README.md` credits. |
| **≥ 4 partner technologies integrated** (eligibility gate) | **IN PROGRESS (3/5 live, 2 TODO)** | Lead + `events/` | F13 Espresso (DONE), Gradium (DONE), Google Gemini (DONE — confirm at help desk if Gemini counts as an official partner), **ClickHouse** (`events/` in progress — MUST integrate), **Aikido** (TODO). |
| **Public GitHub repository** with clear setup `README.md` & API docs | **IN PROGRESS** | Lead | `popup-book/README.md` is written. Push clean public repo (ensure root README points to `popup-book/` or `popup-book/` is repo root), verify zero `.env` / API keys in git history, test link in incognito. |
| **2-minute demo video** (Loom or public link) | **TODO** | Lead | Shot list & voice-over ready in `submission/DEMO_SCRIPT.md`. Record after 11:30 freeze, verify audio + public incognito link before 13:30. |
| **Aikido Security final report screenshot** | **TODO** | Lead | Connect public GitHub repo to Aikido (free Developer plan), resolve all SAST/SCA/secrets findings, take screenshot of clean final report, attach in submission form. |
| **Submission form text & track opt-in** | **IN PROGRESS** | Lead | Copy drafted in `submission/SUBMISSION.md` (tagline 56/60 chars, short desc 270/300 chars). Update the `[Lead check]` lines once `take-home/`, `events/`, and Aikido are finalized, select **F13** track + side challenges, and submit by **13:30 CET**. |

---

## 2. Partner Technology Verification

| Partner | Code Status | Side-Challenge Requirement Check |
|---|---|---|
| **F13 Espresso** *(Primary Track: €2,500)* | **DONE** — `pipeline/f13.mjs`, `pipeline/parts.mjs`, `night/accessories.mjs`, 15 starter + 3 accessory SVGs cached | Lead demo with physical cut-outs, poses without drift, and per-part edits (creativity 70%, real problem 30%). |
| **Gradium** *(Side Prize: €500)* | **DONE (REST)** — `voice/tts.mjs` (`POST /api/speech/tts`), `voice/asr.mjs` (`POST /api/speech/asr`), wired in `book/book.js` | **Check:** `JUDGING.md` notes the Gradium side challenge explicitly asks for Gradium's **Realtime Voice API** (`wss://api.gradium.ai/api/speech/{tts,asr}`). Our current build uses Gradium's REST endpoints. Ask a Gradium mentor if REST qualifies for the side prize, or add a small WebSocket TTS/ASR call if targeting the €500 side prize. |
| **ClickHouse** *(Side Prize: €500)* | **IN PROGRESS** — `events/` agent installing `chDB` (`events/.venv`) and building `events/routes.mjs`, `events/track.js`, `events/index.html` | **Lead TODO:** Mount `handleEvents` in `pipeline/server.mjs`, add `track()` hooks in `book/book.js`, verify live queries on `/events/`, and update `README.md` + `SUBMISSION.md` status from TODO to Live. |
| **Aikido Security** *(Side Prize: €1,000)* | **TODO** — not yet connected | **Lead TODO:** Connect public GitHub repo to Aikido ASAP (do not wait until 13:30), fix any findings (e.g., check `Access-Control-Allow-Origin: *`, static path traversal guards, zero hardcoded keys), capture clean report screenshot, and update `README.md` status. |
| **Google Gemini** | **DONE** — `pipeline/planner.mjs`, `voice/edits.mjs`, `night/mention.mjs` (`gemini-3.8-flash`) | Ask help desk whether Gemini counts toward the 4-partner minimum (with F13 + Gradium + ClickHouse + Aikido we already meet ≥4 regardless). |

---

## 3. Code Freeze Integration Queue (Lead TODOs Before 11:30 CET)

| Module / Agent | Current Status | Lead Action Required |
|---|---|---|
| `src/`, `book/`, `pipeline/`, `poses/`, `night/`, `voice/` | **DONE & integrated** | Running on `http://localhost:5190/book/?starter=pip`. |
| `castsheet/` | **DONE (standalone)** | Works at `/castsheet/` (`sheet.pdf` verified: 1 A4 page, 0 crossings, 0 overlaps). |
| `take-home/` | **IN PROGRESS** | Wire "✂ take home" button in `book/index.html` + `book/book.js` using `window.bookState()` → `castsheet/castsheet.js`. Test red scarf + crown → 1-page A4 print. |
| `events/` | **IN PROGRESS** | Wire `events/routes.mjs` into `pipeline/server.mjs` and `events/track.js` into `book/book.js`; confirm `/events/` loads real ClickHouse rows. |
| `polish/` | **IN PROGRESS** | Review and wire WebAudio SFX (`polish/sound.js`), 3D book cover / "The End" spread (`polish/cover.js`), folding loader (`polish/loading.js`), and `polish/paper-css.patch` if clean and bug-free. |
| `starters-qa/` | **IN PROGRESS** | Review updated `pipeline/starters/*.json` (moon/hedgehog/bunny fixes) and **restart `node pipeline/server.mjs`** (starters are cached in memory at startup). |
| `qa/` | **IN PROGRESS** | Read `qa/REPORT.md` and fix any **blocker** or **major** bugs before recording the video. |
| `README.md` & `submission/SUBMISSION.md` | **DONE (drafted honestly)** | Once `take-home/`, `events/`, `polish/`, and Aikido finish, flip the remaining "In progress / TODO" lines to Done and remove the `[Lead check]` banner before submitting. |

---

## 4. Physical & Stage Demo Logistics

| Item | Status | Who | Notes |
|---|---|---|---|
| Printer + thick paper (180–250 gsm) + scissors | **TODO** | Team | Sunday morning: locate venue printer or pre-print `castsheet/out/sheet.pdf` (and a live red-scarf + crown Pip sheet). |
| 2–3 pre-cut & folded paper Pip figures | **TODO** | Team | Cut cleanly along solid outline, fold both dashed lines into L-stand so Pip stands upright on the judges' table. |
| Warm narration audio cache (`voice/cache/`) | **TODO** | Lead | Click through all 5 pages of `pip` with **🔊 read** on before stage so every page plays from local WAV cache with zero latency. |
| Rehearse 3-minute stage demo twice (timed) | **TODO** | Presenter | Follow `submission/DEMO_SCRIPT.md`; test mic vs loud room fallback (`window.voiceEdit(...)`). |
| Backup video ready offline on demo laptop | **TODO** | Presenter | Keep downloaded MP4 of the 2-min demo video ready in case Wi-Fi or projector misbehaves. |
