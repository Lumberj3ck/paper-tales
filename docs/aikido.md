# Aikido Security Setup & Hygiene Report — Paper Tales

Paper Tales is designed as **self-hostable, local-first software** with **zero runtime npm dependencies** (`node pipeline/server.mjs` uses Node.js ≥ 22 built-ins only), binds strictly to loopback (`127.0.0.1` by default — never exposed to the public internet), isolates all third-party API keys on the server side, has **0 npm vulnerabilities** (even across devDependencies), and ships ready-to-run **Aikido Security** repository config and GitHub Actions automation.

## What Is Configured in This Repo

1. **[`.aikido`](../.aikido)** — Official Aikido YAML repository policy:
   - Strictly scans all production JavaScript, Python, HTML, and CSS under ``.
   - Excludes only local runtime caches (`pipeline/cache`, `voice/cache`, `events/data`), virtualenvs (`events/.venv`), and rendered screenshots (`docs/screenshots`).
2. **[`.github/workflows/aikido-security.yml`](../.github/workflows/aikido-security.yml)** — Continuous security workflow:
   - **Gitleaks secret scan** on the repository working tree.
   - **Static security hygiene check** verifying zero hardcoded API secrets, zero `0.0.0.0` server binds, and zero wildcard `Access-Control-Allow-Origin: *` headers across all JS/Python files.
   - **Dependency audit** (`npm audit`).
   - **Aikido Local Scanner job** (`aikidosecurity/local-scanner:latest`) activated automatically when `AIKIDO_API_KEY` is added to GitHub Actions secrets.
3. **Hardening applied across the Paper Tales server (`pipeline/server.mjs`, `voice/routes.mjs`, `events/routes.mjs`):**
   - Strict loopback default bind (`HOST = process.env.HOST || "127.0.0.1"`).
   - Path-traversal guard (`normalize(join(ROOT, rel))` + prefix assertion + dotfile rejection) and HTML-escaped directory listings.
   - Same-origin serving with `X-Content-Type-Options: nosniff` (zero wildcard CORS `*`).
   - Zero secret logging: `pipeline/f13.mjs` reads `.env` server-side only and never echoes keys to logs or browser responses.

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
