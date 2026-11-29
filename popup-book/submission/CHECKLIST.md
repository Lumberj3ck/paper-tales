# Paper Tales — Big Berlin Hack 2026 Submission Checklist

**Deadlines (Sun 29 Nov 2026, CET):**
- **11:30** — Code freeze, Aikido dashboard screenshot & 2-min demo video recording
- **13:30** — Target submission time (30-min buffer)
- **14:00** — **HARD DEADLINE** (competition opt-in + final submission)
- **15:30** — Live finalist demos on stage (5 min finalists / 3 min track demo)

---

## 1. Competition Rules & Deliverables

| Requirement | Status | Action |
|---|---|---|
| Fresh build (28–29 Nov 2026) | **DONE** | Entire Paper Tales app freshly built in `popup-book/`. |
| Team size ≤ 5 members | **READY** | Fill member names & emails in submission form. |
| **≥ 4 Partner Technologies integrated** | **DONE (4+ Live)** | **1. F13 Espresso** (Live) · **2. Gradium Realtime Voice WS** (Live) · **3. ClickHouse `chDB`** (Live) · **4. Aikido Security** (In-repo config, CI workflow, security hardening & local pre-scan done — attach dashboard screenshot) · **5. Google Gemini** (Live). |
| **Public GitHub repository** with clear `README.md`, screenshots & API docs | **READY TO PUSH** | Clean repo root `README.md`, 9 high-DPI showcase screenshots in `docs/screenshots/`, `.env.example`, zero secrets committed. Push to public GitHub repo and verify link in incognito. |
| **Aikido Security final report screenshot** *(€1,000 Side Prize)* | **ACTION FOR LEAD** | Connect public GitHub repo at `app.aikido.dev` (2 min, Free Developer plan) OR run `aikido-local-scanner` with `AIKIDO_API_KEY`, then attach clean report screenshot to submission form. |
| **2-minute demo video** (Loom / public link) | **ACTION FOR LEAD** | Follow `popup-book/submission/DEMO_SCRIPT.md`; record after restarting `node popup-book/pipeline/server.mjs` so `:5190` serves all 12 updated animal-first books. |
| **Submission form text & track opt-in** | **READY TO PASTE** | Final copy ready in `popup-book/submission/SUBMISSION.md`. Opt into **F13 — Interactive Graphics** + **Gradium**, **ClickHouse**, and **Aikido** side challenges. |

---

## 2. Live Partner Verification Status

| Partner | Verified Status | Evidence |
|---|---|---|
| **F13 Espresso** *(Primary Track: €2,500)* | **VERIFIED LIVE** | 260+ cached named-part SVGs in `pipeline/cache/`, live parallel draw queue (`pipeline/f13.mjs`), custom prompt tales (*Ember*, *Milo*) generated end-to-end. |
| **Gradium Realtime Voice** *(Side Prize: €500)* | **VERIFIED LIVE** | `POST /api/narrate` returned `200 OK`, `Content-Type: audio/wav`, `X-Transport: realtime` via `wss://api.gradium.ai/api/speech/tts` (`voice/tts.mjs`, `voice/ws-pool.mjs`). |
| **ClickHouse (`chDB`)** *(Side Prize: €500)* | **VERIFIED LIVE** | `GET /api/events/stats` returned `200 OK` from `ClickHouse 26.11.1.1 (chDB MergeTree)` with 8,199+ live rows across 5 SQL views (`docs/screenshots/09-clickhouse-events.png`). |
| **Aikido Security** *(Side Prize: €1,000)* | **CONFIGURED & HARDENED** | `.aikido`, `.github/workflows/aikido-security.yml`, `docs/aikido.md`, loopback bind (`127.0.0.1`), 0 wildcard CORS, 0 secrets (`npm run security:check` passed). Attach Aikido cloud report screenshot once repo is pushed. |
| **Google Gemini** (`gemini-3.8-flash`) | **VERIFIED LIVE** | Plans custom 5-spread stories (~10–17 s; <0.5 s disk-cached repeats) + minimal accessory text mentions. |
