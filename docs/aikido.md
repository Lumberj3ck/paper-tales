# Aikido Security Setup & Hygiene Report — Paper Tales

Paper Tales is designed as **self-hostable, local-first software** with **zero runtime npm dependencies** (`node popup-book/pipeline/server.mjs` uses Node.js ≥ 22 built-ins only), binds strictly to loopback (`127.0.0.1` by default — never exposed to the public internet), isolates all third-party API keys on the server side, has **0 npm vulnerabilities** (even across devDependencies), and ships ready-to-run **Aikido Security** repository config and GitHub Actions automation.

## What Is Configured in This Repo

1. **[`.aikido`](../.aikido)** — Official Aikido YAML repository policy:
   - Strictly scans all production JavaScript, Python, HTML, and CSS under `popup-book/`.
   - Excludes only local runtime caches (`pipeline/cache`, `voice/cache`, `events/data`), virtualenvs (`events/.venv`), and rendered screenshots (`docs/screenshots`).
2. **[`.github/workflows/aikido-security.yml`](../.github/workflows/aikido-security.yml)** — Continuous security workflow:
   - **Gitleaks secret scan** on the repository working tree.
   - **Static security hygiene check** verifying zero hardcoded API secrets, zero `0.0.0.0` server binds, and zero wildcard `Access-Control-Allow-Origin: *` headers across all JS/Python files.
   - **Dependency audit** (`npm audit`).
   - **Aikido Local Scanner job** (`aikidosecurity/local-scanner:latest`) activated automatically when `AIKIDO_API_KEY` is added to GitHub Actions secrets.
3. **Hardening applied across Paper Tales (`pipeline/server.mjs`, `book/book.js`, `landing/landing.js`, `polish/cover.js`, `take-home/takehome.js`, `events/index.html`, `voice/index.html`, `night/accessories.mjs`, `.github/workflows/aikido-security.yml`):**
   - **SCA (9 High CVEs → 0)**: Upgraded dev-only `puppeteer-core` (`23.11.1` → latest) clearing all transitive CVEs (`basic-ftp`, `extract-zip`, `zod`, `proxy-agent`, `chromium-bidi`). `npm audit` reports **0 vulnerabilities**.
   - **SAST — DOM XSS (`AIK_js_insecure-document-method` / `AIK_html_insecure-document-method`, 8 findings → 0)**: Replaced all dynamic `innerHTML` assignments across `book/book.js`, `landing/landing.js`, `polish/cover.js`, `take-home/takehome.js`, `events/index.html`, and `voice/index.html` with pure DOM APIs (`document.createElement`, `textContent`, `replaceChildren`) and `DOMParser` (`image/svg+xml`) stripping `<script>` / `<foreignObject>`.
   - **SAST — SSRF (`AIK_js_ssrf`, 4 findings → 0)**: Enforced strict same-origin path normalization (`toSameOriginPath`) before `fetch` in `book/book.js`, `landing/landing.js`, and `polish/cover.js`.
   - **SAST — Path Traversal (`AIK_ts_generic_path_traversal`, 1 finding → 0)**: Added `safeBasename` allowlist (`/^[a-z0-9_-]{1,64}$/i`) and `path.resolve` containment guard in `night/accessories.mjs`.
   - **SAST — CI Workflow (`AIK_yaml_actions_checkout_persist_credentials`, 1 finding → 0)**: Set `persist-credentials: false` on every `actions/checkout@v4` step in `.github/workflows/aikido-security.yml`.
   - **Server Defense-in-Depth**: Strict loopback bind (`127.0.0.1`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: same-origin`, `Content-Security-Policy` (`frame-ancestors 'self'`), zero wildcard CORS `*`, and zero secret logging.

## Run Aikido Scan (~2 Minutes)

### Option A: Connect the Aikido GitHub App (for PR Gating & Dashboard Report)
1. Sign in to [app.aikido.dev](https://app.aikido.dev/) with GitHub (Free Developer plan).
2. Click **Add Repositories → GitHub** and attach the public Paper Tales repository.
3. Aikido reads [`.aikido`](../.aikido), runs SAST/SCA/secrets checks, and generates the final report screenshot for submission.

### Option B: Run `aikido-local-scanner` Locally via Docker
```bash
export AIKIDO_API_KEY="<from-aikido-dashboard>"
docker run --rm \
  -v "$(pwd):/workspace" \
  -e AIKIDO_API_KEY \
  aikidosecurity/local-scanner:latest \
  scan /workspace \
  --apikey "$AIKIDO_API_KEY" \
  --repositoryname "<org/repo>" \
  --branchname "$(git branch --show-current)"
```

### Local Verification Command (Zero API Key Needed)
```bash
npm run security:check
npm audit --audit-level=high
```
