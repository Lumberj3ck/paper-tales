// Self-hosted Local API Keys modal (pure DOM APIs — zero innerHTML).
// Reads masked status from GET /api/settings/keys and saves live via POST /api/settings/keys.

const CSS_ID = "pt-keys-modal-css";
let backdropEl = null;
let statusListeners = new Set();
let lastStatus = null;

function ensureCss() {
  if (document.getElementById(CSS_ID)) return;
  const link = document.createElement("link");
  link.id = CSS_ID;
  link.rel = "stylesheet";
  link.href = new URL("./settings-modal.css", import.meta.url).href;
  document.head.append(link);
}

function mk(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

export async function fetchKeysStatus() {
  try {
    const res = await fetch("/api/settings/keys", { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    lastStatus = data;
    for (const fn of statusListeners) fn(data);
    return data;
  } catch {
    return null;
  }
}

export function onKeysStatus(fn) {
  statusListeners.add(fn);
  if (lastStatus) fn(lastStatus);
  return () => statusListeners.delete(fn);
}

export function mountKeysModal() {
  ensureCss();
  if (backdropEl) return backdropEl;

  backdropEl = mk("div", "pt-keys-backdrop");
  backdropEl.id = "ptKeysModal";
  backdropEl.setAttribute("role", "dialog");
  backdropEl.setAttribute("aria-modal", "true");
  backdropEl.setAttribute("aria-labelledby", "ptKeysTitle");

  const dialog = mk("div", "pt-keys-dialog");

  // Header
  const head = mk("div", "pt-keys-head");
  const headText = mk("div");
  headText.append(
    mk("div", "pt-keys-eyebrow", "Self-Hosted · Localhost Only"),
    (() => { const h = mk("h2", "pt-keys-title", "Local API Keys"); h.id = "ptKeysTitle"; return h; })()
  );
  const closeBtn = mk("button", "pt-keys-close", "×");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close");
  head.append(headText, closeBtn);

  // Privacy reassurance banner
  const banner = mk(
    "div",
    "pt-keys-banner",
    "Saved only to your local .env file (mode 0600) on 127.0.0.1 and applied immediately — no restart needed. Existing keys are never sent back to the browser."
  );

  // Form
  const form = mk("form", "pt-keys-form");
  form.autocomplete = "off";

  const inputs = {};
  const badges = {};
  const clearBtns = {};

  function buildProviderGroup({ id, name, desc, fields }) {
    const grp = mk("div", "pt-keys-group");
    const gHead = mk("div", "pt-keys-group-head");
    const left = mk("div");
    left.append(
      mk("div", "pt-keys-group-name", name),
      mk("div", "pt-keys-group-desc", desc)
    );
    const badge = mk("span", "pt-keys-badge", "Checking…");
    badges[id] = badge;
    gHead.append(left, badge);
    grp.append(gHead);

    for (const f of fields) {
      const wrap = mk("div", "pt-keys-field");
      const lbl = mk("label");
      lbl.htmlFor = `pt-key-${f.envKey}`;
      lbl.textContent = f.label;
      wrap.append(lbl);

      const row = mk("div", "pt-keys-row");
      const inp = mk("input", "pt-keys-input");
      inp.id = `pt-key-${f.envKey}`;
      inp.name = f.envKey;
      inp.type = f.secret ? "password" : "url";
      inp.placeholder = f.placeholder;
      inp.autocomplete = "off";
      inp.spellcheck = false;
      inputs[f.envKey] = inp;
      row.append(inp);

      if (f.secret) {
        const eye = mk("button", "pt-keys-mini-btn", "Show");
        eye.type = "button";
        eye.onclick = () => {
          const showing = inp.type === "text";
          inp.type = showing ? "password" : "text";
          eye.textContent = showing ? "Show" : "Hide";
        };
        row.append(eye);
      }

      const clr = mk("button", "pt-keys-mini-btn danger", "Clear");
      clr.type = "button";
      clr.hidden = true;
      clr.title = `Remove ${f.envKey} from local .env`;
      clr.onclick = async () => {
        await savePayload({ [f.envKey]: null }, `Cleared ${f.label}.`);
      };
      clearBtns[f.envKey] = clr;
      row.append(clr);

      wrap.append(row);
      grp.append(wrap);
    }

    return grp;
  }

  form.append(
    buildProviderGroup({
      id: "f13",
      name: "F13 Espresso",
      desc: "Draws new named-part SVG characters & props for custom stories",
      fields: [
        { envKey: "ESPRESSO_API_KEY", label: "ESPRESSO_API_KEY", placeholder: "Paste F13 Espresso API key…", secret: true },
        { envKey: "ESPRESSO_BASE_URL", label: "ESPRESSO_BASE_URL", placeholder: "https://…a.run.app/v1", secret: false },
      ],
    }),
    buildProviderGroup({
      id: "gemini",
      name: "Google Gemini",
      desc: "Plans original 5-spread stories & weaves dress-up mentions into text",
      fields: [
        { envKey: "GOOGLE_AI_STUDIO", label: "GOOGLE_AI_STUDIO", placeholder: "Paste Gemini API key…", secret: true },
      ],
    }),
    buildProviderGroup({
      id: "gradium",
      name: "Gradium Realtime Voice",
      desc: "Live WebSocket narration & talking character part reactions",
      fields: [
        { envKey: "GRADIUM_API_TOKEN", label: "GRADIUM_API_TOKEN", placeholder: "Paste Gradium API token…", secret: true },
      ],
    })
  );

  const msgEl = mk("div", "pt-keys-msg");
  msgEl.setAttribute("role", "status");
  form.append(msgEl);

  const foot = mk("div", "pt-keys-foot");
  foot.append(mk("span", "pt-keys-note", "All 12 starter books work offline without keys."));
  const actions = mk("div", "pt-keys-actions");
  const cancelBtn = mk("button", "pt-keys-btn", "Close");
  cancelBtn.type = "button";
  const saveBtn = mk("button", "pt-keys-btn primary", "Save locally");
  saveBtn.type = "submit";
  actions.append(cancelBtn, saveBtn);
  foot.append(actions);
  form.append(foot);

  dialog.append(head, banner, form);
  backdropEl.append(dialog);
  document.body.append(backdropEl);

  function applySnapshot(data) {
    if (!data?.providers) return;
    const { f13, gemini, gradium } = data.providers;
    const isDemo = Boolean(data.readOnlyDemo);

    if (isDemo) {
      banner.textContent = "Public Live Preview (0 tokens spent): explore all 12 interactive books, repaint, pose, dress up, hear cached voice & print A4 puppets right here. Clone & run node pipeline/server.mjs locally on 127.0.0.1 to add your own API keys for custom stories.";
      saveBtn.hidden = true;
      for (const inp of Object.values(inputs)) {
        inp.disabled = true;
        inp.placeholder = "Available when self-hosted on localhost (127.0.0.1)";
      }
      for (const clr of Object.values(clearBtns)) clr.hidden = true;
    }

    badges.f13.className = `pt-keys-badge${f13.ready || isDemo ? " ok" : ""}`;
    badges.f13.textContent = isDemo
      ? "Cached vectors active"
      : f13.ready
        ? `Connected · ${f13.keyHint}`
        : (f13.keyConfigured ? "Endpoint URL needed" : "Offline cache only");
    if (!isDemo) {
      clearBtns.ESPRESSO_API_KEY.hidden = !f13.keyConfigured;
      clearBtns.ESPRESSO_BASE_URL.hidden = !f13.baseUrl;
      if (f13.baseUrl && !inputs.ESPRESSO_BASE_URL.value) {
        inputs.ESPRESSO_BASE_URL.placeholder = f13.baseUrl;
      }
    }

    badges.gemini.className = `pt-keys-badge${gemini.ready || isDemo ? " ok" : ""}`;
    badges.gemini.textContent = isDemo
      ? "12 books pre-built"
      : (gemini.ready ? `Connected · ${gemini.keyHint}` : "Not set");
    if (!isDemo) clearBtns.GOOGLE_AI_STUDIO.hidden = !gemini.keyConfigured;

    badges.gradium.className = `pt-keys-badge${gradium.ready || isDemo ? " ok" : ""}`;
    badges.gradium.textContent = isDemo
      ? "Cached WAV + Web Speech"
      : (gradium.ready ? `Connected · ${gradium.keyHint}` : "Not set");
    if (!isDemo) clearBtns.GRADIUM_API_TOKEN.hidden = !gradium.keyConfigured;
  }

  async function savePayload(payload, okText) {
    saveBtn.disabled = true;
    msgEl.className = "pt-keys-msg";
    msgEl.textContent = "Saving to local .env…";
    try {
      const res = await fetch("/api/settings/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      lastStatus = data;
      applySnapshot(data);
      for (const fn of statusListeners) fn(data);
      for (const inp of Object.values(inputs)) inp.value = "";
      msgEl.className = "pt-keys-msg";
      msgEl.textContent = okText || "Saved locally and active right now.";
    } catch (e) {
      msgEl.className = "pt-keys-msg err";
      msgEl.textContent = `Could not save: ${e.message}`;
    } finally {
      saveBtn.disabled = false;
    }
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {};
    for (const [k, inp] of Object.entries(inputs)) {
      const v = inp.value.trim();
      if (v) payload[k] = v;
    }
    if (!Object.keys(payload).length) {
      msgEl.className = "pt-keys-msg";
      msgEl.textContent = "Enter one or more keys above to save, or click Clear on an existing key.";
      return;
    }
    await savePayload(payload, "Saved to local .env and activated immediately.");
  });

  function close() {
    backdropEl.classList.remove("open");
  }

  closeBtn.onclick = close;
  cancelBtn.onclick = close;
  backdropEl.addEventListener("click", (e) => {
    if (e.target === backdropEl) close();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && backdropEl.classList.contains("open")) close();
  });

  backdropEl._refresh = async () => {
    msgEl.textContent = "";
    const data = await fetchKeysStatus();
    if (data) applySnapshot(data);
  };

  return backdropEl;
}

export async function openKeysModal() {
  const el = mountKeysModal();
  el.classList.add("open");
  await el._refresh();
}
