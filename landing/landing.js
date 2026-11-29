// Paper Tales — Landing Page, 3D Cloth-Bound Library & Instant Tale Studio

const WORLD_META = {
  forest:     { label: "Forest",     color: "#4f794d" },
  starlight:  { label: "Starlight",  color: "#5369a8" },
  desert:     { label: "Desert",     color: "#d18b47" },
  wonderland: { label: "Wonderland", color: "#b14e6b" },
  winter:     { label: "Winter",     color: "#79a7be" },
  ocean:      { label: "Ocean",      color: "#2e7688" },
  meadow:     { label: "Meadow",     color: "#8fa64a" },
  night:      { label: "Starlight",  color: "#5369a8" },
};

// Curated fallback metadata used ONLY if /api/library isn't available yet
// or if an entry omits optional display fields.
const FALLBACK_CATALOG = [
  {
    id: "little-prince",
    title: "The Little Prince",
    category: "classic",
    tagline: "A tiny asteroid, one proud rose, and a desert fox.",
    palette: "desert",
    coverColor: "#2e4866",
    pages: 5,
    heroId: "prince",
    heroUrl: null,
    assetCount: 5,
    cachedCount: 0,
  },
  {
    id: "alice-wonderland",
    title: "Alice in Wonderland",
    category: "classic",
    tagline: "Down the rabbit hole to an unbirthday tea party.",
    palette: "wonderland",
    coverColor: "#7c2c44",
    pages: 5,
    heroId: "alice",
    heroUrl: null,
    assetCount: 5,
    cachedCount: 0,
  },
  {
    id: "red-riding-hood",
    title: "Little Red Riding Hood",
    category: "classic",
    tagline: "A bright crimson cloak along the woodland path.",
    palette: "forest",
    coverColor: "#8a312b",
    pages: 5,
    heroId: "red",
    heroUrl: null,
    assetCount: 5,
    cachedCount: 0,
  },
  {
    id: "snow-queen",
    title: "The Snow Queen",
    category: "classic",
    tagline: "Lantern light and reindeer across frosted northern skies.",
    palette: "winter",
    coverColor: "#2f576d",
    pages: 5,
    heroId: "gerda",
    heroUrl: null,
    assetCount: 5,
    cachedCount: 0,
  },
  {
    id: "peter-pan",
    title: "Peter Pan & Neverland",
    category: "classic",
    tagline: "Second star to the right and straight on till morning.",
    palette: "starlight",
    coverColor: "#2c5443",
    pages: 5,
    heroId: "peter",
    heroUrl: null,
    assetCount: 5,
    cachedCount: 0,
  },
  {
    id: "jack-beanstalk",
    title: "Jack and the Beanstalk",
    category: "classic",
    tagline: "Five magic beans reaching high above the clouds.",
    palette: "meadow",
    coverColor: "#4f5c2d",
    pages: 5,
    heroId: "jack",
    heroUrl: null,
    assetCount: 5,
    cachedCount: 0,
  },
  {
    id: "pip",
    title: "Pip and the Wobbly Bridge",
    category: "original",
    tagline: "A little fox finds her courage over the Whispering Wood.",
    palette: "forest",
    coverColor: "#7b2f2b",
    pages: 5,
    heroId: "pip",
    heroUrl: "/style-test/assets/fox-a.svg",
    assetCount: 5,
    cachedCount: 5,
  },
  {
    id: "bramble",
    title: "Bramble and the Fallen Star",
    category: "original",
    tagline: "A gentle hedgehog carries a lost star back to the night sky.",
    palette: "starlight",
    coverColor: "#33465c",
    pages: 5,
    heroId: "bramble",
    heroUrl: null,
    assetCount: 5,
    cachedCount: 5,
  },
  {
    id: "lulu",
    title: "Lulu's Little Boat",
    category: "original",
    tagline: "A folded paper boat drifts past sleepy reeds and lanterns.",
    palette: "ocean",
    coverColor: "#2e5a5c",
    pages: 5,
    heroId: "lulu",
    heroUrl: null,
    assetCount: 5,
    cachedCount: 5,
  },
];

const FALLBACK_BY_ID = new Map(FALLBACK_CATALOG.map((b) => [b.id, b]));

// 16 evocative children's story ideas for the "✦ Surprise Me" wish jar
const SURPRISE_WISHES = [
  { twist: "A shy little dragon who bakes starlight cookies for sleepy clouds", world: "starlight" },
  { twist: "A tiny clockwork owl searching for the missing midnight chime", world: "starlight" },
  { twist: "A grumpy badger who accidentally opens a woodland pancake café", world: "forest" },
  { twist: "A pocket-sized fox who collects fallen autumn leaves as capes", world: "forest" },
  { twist: "An octopus librarian shelving glowing pearls on a coral reef", world: "ocean" },
  { twist: "A little paper lighthouse keeper guiding lost firefly boats home", world: "ocean" },
  { twist: "A polar bear cub knitting a rainbow scarf for the northern lights", world: "winter" },
  { twist: "Two snow hares building an ice-cream castle before spring arrives", world: "winter" },
  { twist: "A desert fennec fox who discovers an oasis of singing dunes", world: "desert" },
  { twist: "A caravan of sleepy camels carrying jars of bottled sunset", world: "desert" },
  { twist: "A teacup elephant hosting a floating hat parade in the clouds", world: "wonderland" },
  { twist: "A curious dormouse painting stripes onto invisible butterflies", world: "wonderland" },
  { twist: "A bumblebee postman delivering daisy-petal letters across the valley", world: "meadow" },
  { twist: "A miniature knight riding a gentle snail to rescue a lost crown", world: "meadow" },
  { twist: "A musical frog conducting a twilight orchestra of glowing crickets", world: "forest" },
  { twist: "A stargazing kitten sailing a crescent moon across a milky-way sea", world: "starlight" },
];

const svgTextCache = new Map();

function prefersReducedMotion() {
  return Boolean(
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

// ---------- 1. Procedural Paper Grain Texture ----------
function initPaperGrain() {
  try {
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const img = ctx.createImageData(size, size);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

    for (let i = 0; i < size * size; i++) {
      const v = 255 - rnd() ** 3 * 44;
      const idx = i * 4;
      img.data[idx] = v;
      img.data[idx + 1] = v - 2;
      img.data[idx + 2] = v - 6;
      img.data[idx + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);

    // Delicate organic paper fibres
    ctx.globalAlpha = 0.068;
    ctx.strokeStyle = "#6b5a40";
    ctx.lineWidth = 0.6;
    for (let i = 0; i < 72; i++) {
      const a = rnd() * Math.PI * 2;
      const px = rnd() * size;
      const py = rnd() * size;
      const len = 4 + rnd() * 14;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.quadraticCurveTo(
        px + (Math.cos(a + 1) * len) / 2,
        py + (Math.sin(a + 1) * len) / 2,
        px + Math.cos(a) * len,
        py + Math.sin(a) * len
      );
      ctx.stroke();
    }

    document.documentElement.style.setProperty("--grain", `url("${canvas.toDataURL()}")`);
  } catch {
    // Gracefully skip if canvas is unavailable
  }
}

// ---------- 2. Subtle Floating Golden Stardust ----------
function initStardust() {
  const layer = document.getElementById("stardust");
  if (!layer) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const frag = document.createDocumentFragment();
  let seed = 42;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

  const count = 24;
  for (let i = 0; i < count; i++) {
    const mote = document.createElement("span");
    mote.className = "stardust-mote";
    const size = 2.5 + rnd() * 4.5;
    mote.style.width = `${size.toFixed(1)}px`;
    mote.style.height = `${size.toFixed(1)}px`;
    mote.style.left = `${(4 + rnd() * 92).toFixed(2)}%`;
    mote.style.top = `${(6 + rnd() * 76).toFixed(2)}%`;
    mote.style.setProperty("--dur", `${(11 + rnd() * 11).toFixed(1)}s`);
    mote.style.setProperty("--delay", `${(-rnd() * 14).toFixed(1)}s`);
    mote.style.setProperty("--drift", `${((rnd() - 0.5) * 34).toFixed(1)}px`);
    mote.style.setProperty("--alpha", (0.28 + rnd() * 0.42).toFixed(2));
    frag.appendChild(mote);
  }
  layer.appendChild(frag);
}

// ---------- 3. Instant Tale Studio Composer ----------
function initComposer() {
  const form = document.getElementById("composerForm");
  const input = document.getElementById("taleInput");
  const inputWrap = document.getElementById("inputWrap");
  const foldBtn = document.getElementById("foldBtn");
  const surpriseBtn = document.getElementById("surpriseBtn");
  const studioCard = form ? form.closest(".studio-card") : null;
  const feedback = document.getElementById("composerFeedback");
  const worldPills = document.getElementById("worldPills");
  const chipsContainer = document.getElementById("inspirationChips");

  if (!form || !input || !foldBtn) return;

  let selectedWorld = "auto";
  let userPickedWorld = false;
  let surpriseIdx = Math.floor(Math.random() * SURPRISE_WISHES.length);
  let launchTimer = null;

  function setWorld(world, explicit = true) {
    selectedWorld = world || "auto";
    if (explicit) userPickedWorld = selectedWorld !== "auto";
    if (!worldPills) return;
    for (const btn of worldPills.querySelectorAll(".world-pill")) {
      const isMatch = btn.dataset.world === selectedWorld;
      btn.classList.toggle("is-active", isMatch);
      btn.setAttribute("aria-checked", isMatch ? "true" : "false");
    }
  }

  function pulseInputGlow() {
    if (!inputWrap) return;
    inputWrap.classList.remove("is-glow-pulse");
    void inputWrap.offsetWidth;
    inputWrap.classList.add("is-glow-pulse");
  }

  function pulseFoldButton() {
    foldBtn.classList.remove("is-ready-pulse");
    void foldBtn.offsetWidth;
    foldBtn.classList.add("is-ready-pulse");
  }

  function resetLaunchState() {
    if (launchTimer) {
      clearTimeout(launchTimer);
      launchTimer = null;
    }
    const label = foldBtn.querySelector(".wax-cta__label");
    if (label) label.textContent = "Fold My Tale";
    foldBtn.disabled = false;
    foldBtn.classList.remove("is-launching");
    if (studioCard) studioCard.classList.remove("is-launching");
  }

  function launchStory(twistText) {
    const clean = (twistText || "").trim();
    if (!clean) {
      if (feedback) {
        feedback.textContent = "Whisper a story idea above — or tap “✦ Surprise Me” for a bedtime wish.";
      }
      if (inputWrap) {
        inputWrap.classList.remove("is-shaking");
        void inputWrap.offsetWidth;
        inputWrap.classList.add("is-shaking");
      }
      input.focus();
      return;
    }

    const params = new URLSearchParams();
    params.set("twist", clean);
    if (selectedWorld && selectedWorld !== "auto") {
      params.set("world", selectedWorld);
    }

    const label = foldBtn.querySelector(".wax-cta__label");
    if (label) label.textContent = "Folding Your Tale…";
    foldBtn.disabled = true;
    foldBtn.classList.add("is-launching");
    if (studioCard) studioCard.classList.add("is-launching");

    const targetUrl = `/book/?${params.toString()}`;
    const delay = prefersReducedMotion() ? 0 : 160;
    if (delay === 0) {
      window.location.href = targetUrl;
    } else {
      launchTimer = window.setTimeout(() => {
        window.location.href = targetUrl;
      }, delay);
    }
  }

  if (surpriseBtn) {
    surpriseBtn.addEventListener("click", () => {
      const current = input.value.trim().toLowerCase();
      let idea = SURPRISE_WISHES[surpriseIdx % SURPRISE_WISHES.length];
      surpriseIdx = (surpriseIdx + 1) % SURPRISE_WISHES.length;
      if (idea.twist.toLowerCase() === current) {
        idea = SURPRISE_WISHES[surpriseIdx % SURPRISE_WISHES.length];
        surpriseIdx = (surpriseIdx + 1) % SURPRISE_WISHES.length;
      }

      input.value = idea.twist;
      setWorld(idea.world, false);

      surpriseBtn.classList.remove("is-sparking");
      void surpriseBtn.offsetWidth;
      surpriseBtn.classList.add("is-sparking");

      pulseInputGlow();
      pulseFoldButton();

      const worldName = worldInfo(idea.world).label;
      if (feedback) {
        feedback.textContent = `A ${worldName} tale drawn from the wish jar — edit freely or click “Fold My Tale →”`;
      }

      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    });
  }

  if (worldPills) {
    worldPills.addEventListener("click", (e) => {
      const pill = e.target.closest(".world-pill");
      if (!pill) return;
      setWorld(pill.dataset.world, true);
    });
  }

  if (chipsContainer) {
    chipsContainer.addEventListener("click", (e) => {
      const chip = e.target.closest(".wish-chip");
      if (!chip) return;
      const wish = chip.dataset.twist || chip.textContent.replace(/^✦\s*/, "").trim();
      input.value = wish;
      if (!userPickedWorld && chip.dataset.world) {
        setWorld(chip.dataset.world, false);
      }
      if (feedback) {
        feedback.textContent = "Ready to fold — adjust the words or click “Fold My Tale →”";
      }
      pulseInputGlow();
      pulseFoldButton();
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    });

    chipsContainer.addEventListener("dblclick", (e) => {
      const chip = e.target.closest(".wish-chip");
      if (!chip) return;
      const wish = chip.dataset.twist || chip.textContent.replace(/^✦\s*/, "").trim();
      launchStory(wish);
    });
  }

  input.addEventListener("input", () => {
    if (feedback && feedback.textContent) feedback.textContent = "";
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    launchStory(input.value);
  });

  window.addEventListener("pageshow", () => {
    resetLaunchState();
  });
}

// ---------- 4. Colour Helpers for Dynamic Cloth Hardcovers ----------
function parseHexColor(hex) {
  if (typeof hex !== "string") return null;
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(clean)) return null;
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shadeHex(hex, delta) {
  const rgb = parseHexColor(hex);
  if (!rgb) return null;
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const shaded = rgb.map((ch) => (delta >= 0 ? clamp(ch + (255 - ch) * delta) : clamp(ch * (1 + delta))));
  return "#" + shaded.map((v) => v.toString(16).padStart(2, "0")).join("");
}

function worldInfo(palette) {
  const key = String(palette || "forest").toLowerCase().trim();
  if (WORLD_META[key]) return WORLD_META[key];
  const label = key ? key.charAt(0).toUpperCase() + key.slice(1) : "Storybook";
  return { label, color: "#dfc07b" };
}

// ---------- 5. SVG Corner Flourish & Fallback Bookplate Emblem ----------
function makeCornerSvg(positionClass) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", `book-corner book-corner--${positionClass}`);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML =
    '<path d="M2 20V8C2 4.7 4.7 2 8 2H20" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>' +
    '<circle cx="7.5" cy="7.5" r="1.6" fill="currentColor"/>';
  return svg;
}

function makeFallbackEmblem(palette) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "bookplate-fallback");
  svg.setAttribute("viewBox", "0 0 80 80");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");

  const key = String(palette || "forest").toLowerCase();
  let motif =
    '<path d="M40 16L43.5 29L56.5 32.5L43.5 36L40 49L36.5 36L23.5 32.5L36.5 29L40 16Z" fill="currentColor" opacity="0.72"/>' +
    '<path d="M18 56C25 46 33 44 40 49C47 44 55 46 62 56" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';

  if (key === "desert") {
    motif =
      '<circle cx="40" cy="27" r="9" stroke="currentColor" stroke-width="2"/>' +
      '<path d="M40 12V15M40 39V42M25 27H28M52 27H55M29 17L31.5 19.5M48.5 34.5L51 37M51 17L48.5 19.5M31.5 34.5L29 37" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M14 57C25 48 35 49 44 54C52 50 59 50 66 57" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
  } else if (key === "winter") {
    motif =
      '<path d="M40 16V64M16 40H64M23 23L57 57M57 23L23 57" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<circle cx="40" cy="40" r="6" fill="#faf2e0" stroke="currentColor" stroke-width="1.8"/>';
  } else if (key === "ocean") {
    motif =
      '<path d="M24 44L40 22L54 44H24Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' +
      '<path d="M18 50H62L55 59H25L18 50Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' +
      '<path d="M16 64C22 60 28 60 34 64C40 60 46 60 52 64C58 60 64 60 66 63" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>';
  } else if (key === "wonderland") {
    motif =
      '<path d="M26 30H54V42C54 49 48 55 40 55C32 55 26 49 26 42V30Z" stroke="currentColor" stroke-width="2"/>' +
      '<path d="M54 34H58C61 34 63 36.5 63 39.5C63 42.5 61 45 58 45H53.5" stroke="currentColor" stroke-width="2"/>' +
      '<path d="M22 59H58" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M35 23C35 19 38 19 38 15M44 23C44 19 47 19 47 15" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>';
  } else if (key === "starlight") {
    motif =
      '<path d="M46 20C36 22 29 31 30 42C31 53 40 60 51 59C43 56 39 48 40 39C41 31 45 25 51 22C49.5 20.8 47.8 20.2 46 20Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' +
      '<path d="M55 28L56.8 33L62 34.8L56.8 36.6L55 42L53.2 36.6L48 34.8L53.2 33L55 28Z" fill="currentColor"/>';
  }

  svg.innerHTML =
    '<circle cx="40" cy="40" r="34" stroke="currentColor" stroke-width="1" stroke-dasharray="3 3" opacity="0.5"/>' +
    motif;
  return svg;
}

// ---------- 6. Safe Dynamic F13 Hero SVG Loader ----------
function sanitizeAndScopeSvg(svgText, scopeId) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, "image/svg+xml");
  if (doc.querySelector("parsererror")) return null;

  const svg = doc.documentElement;
  if (!svg || svg.tagName.toLowerCase() !== "svg") return null;

  // Strip scripts and inline event handlers
  for (const script of svg.querySelectorAll("script")) script.remove();
  for (const el of svg.querySelectorAll("*")) {
    for (const attr of [...el.attributes]) {
      if (attr.name.toLowerCase().startsWith("on")) el.removeAttribute(attr.name);
    }
  }

  // Ensure a valid viewBox so CSS cleanly scales & centers the illustration
  let vb = svg.getAttribute("viewBox");
  if (!vb || vb.trim().split(/[\s,]+/).length !== 4) {
    const w = parseFloat(svg.getAttribute("width")) || 512;
    const h = parseFloat(svg.getAttribute("height")) || 512;
    vb = `0 0 ${w} ${h}`;
    svg.setAttribute("viewBox", vb);
  }
  // Remove fixed width/height attributes so viewBox-only & fixed-size SVGs alike
  // scale symmetrically inside .bookplate-art (max-width/height: 82%)
  svg.removeAttribute("width");
  svg.removeAttribute("height");
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");

  // Namespace internal IDs so multiple inline hero SVGs never collide
  const safePrefix = `pt-${String(scopeId).replace(/[^a-zA-Z0-9_-]/g, "")}-`;
  const idMap = new Map();
  for (const el of svg.querySelectorAll("[id]")) {
    const oldId = el.getAttribute("id");
    if (!oldId) continue;
    const newId = safePrefix + oldId;
    idMap.set(oldId, newId);
    el.setAttribute("id", newId);
  }
  if (idMap.size > 0) {
    const urlRefRe = /url\(#([^)]+)\)/g;
    for (const el of svg.querySelectorAll("*")) {
      for (const attr of [...el.attributes]) {
        let val = attr.value;
        if (val.includes("url(#")) {
          val = val.replace(urlRefRe, (m, id) => (idMap.has(id) ? `url(#${idMap.get(id)})` : m));
          el.setAttribute(attr.name, val);
        } else if ((attr.name === "href" || attr.name === "xlink:href") && val.startsWith("#")) {
          const refId = val.slice(1);
          if (idMap.has(refId)) el.setAttribute(attr.name, `#${idMap.get(refId)}`);
        }
      }
    }
  }

  return document.importNode(svg, true);
}

function fitSvgViewBox(svgEl) {
  try {
    const vbAttr = svgEl.getAttribute("viewBox");
    const parts = vbAttr ? vbAttr.trim().split(/[\s,]+/).map(Number) : [];
    const origW = parts.length === 4 && parts[2] > 0 ? parts[2] : 0;
    const origH = parts.length === 4 && parts[3] > 0 ? parts[3] : 0;

    const bb = svgEl.getBBox();
    if (
      !bb ||
      !Number.isFinite(bb.x) ||
      !Number.isFinite(bb.y) ||
      bb.width < 8 ||
      bb.height < 8
    ) {
      return;
    }
    if (origW > 0 && origH > 0 && (bb.width > origW * 1.25 || bb.height > origH * 1.25)) {
      return;
    }

    const pad = Math.max(bb.width, bb.height) * 0.04;
    const x = +(bb.x - pad).toFixed(2);
    const y = +(bb.y - pad).toFixed(2);
    const w = +(bb.width + pad * 2).toFixed(2);
    const h = +(bb.height + pad * 2).toFixed(2);
    if (w > 0 && h > 0) {
      svgEl.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
    }
  } catch {
    // Keep original viewBox if getBBox isn't supported or element is offscreen
  }
}

async function fetchSvgText(url) {
  if (svgTextCache.has(url)) return svgTextCache.get(url);
  const res = await fetch(url, { headers: { Accept: "image/svg+xml, text/plain, */*" } });
  if (res.status !== 200) {
    svgTextCache.set(url, null);
    return null;
  }
  const text = await res.text();
  if (!text.includes("<svg")) {
    svgTextCache.set(url, null);
    return null;
  }
  svgTextCache.set(url, text);
  return text;
}

async function hydrateHeroSvg(artEl, book) {
  if (!book.heroUrl) {
    artEl.replaceChildren(makeFallbackEmblem(book.palette));
    return;
  }

  try {
    const text = await fetchSvgText(book.heroUrl);
    if (!text) {
      artEl.replaceChildren(makeFallbackEmblem(book.palette));
      return;
    }
    const svgEl = sanitizeAndScopeSvg(text, book.id || book.heroId || "book");
    if (!svgEl) {
      artEl.replaceChildren(makeFallbackEmblem(book.palette));
      return;
    }
    artEl.replaceChildren(svgEl);
    fitSvgViewBox(svgEl);
  } catch {
    artEl.replaceChildren(makeFallbackEmblem(book.palette));
  }
}

// ---------- 7. Build 3D Cloth-Bound Hardcover Volume & Multi-Row Oak Ledges ----------
function makeOakShelfLedge() {
  const ledge = document.createElement("div");
  ledge.className = "oak-shelf-ledge";
  ledge.setAttribute("aria-hidden", "true");
  ledge.innerHTML =
    '<div class="oak-shelf-ledge__top"></div>' +
    '<div class="oak-shelf-ledge__front"></div>' +
    '<div class="oak-shelf-ledge__shadow"></div>';
  return ledge;
}

function buildBookCell(book, index) {
  const cell = document.createElement("div");
  cell.className = "book-cell";

  const link = document.createElement("a");
  link.className = "book-card";
  link.href = `/book/?starter=${encodeURIComponent(book.id)}`;
  link.setAttribute("aria-label", `Open ${book.title} — ${book.tagline || "Paper Tales pop-up storybook"}`);

  const baseColor = parseHexColor(book.coverColor) ? book.coverColor : "#7b2f2b";
  link.style.setProperty("--book-cloth", baseColor);
  link.style.setProperty("--book-cloth-light", shadeHex(baseColor, 0.16) || "#943d37");
  link.style.setProperty("--book-cloth-dark", shadeHex(baseColor, -0.3) || "#541d1a");

  // Slight organic alternating bookplate tilt
  const tilts = [-1.6, 1.1, -1.2, 1.3, -1.5, 0.9];
  const tilt = tilts[index % tilts.length];

  // Realistic cream page-block fore-edge on the right
  const foreEdge = document.createElement("span");
  foreEdge.className = "book-fore-edge";
  foreEdge.setAttribute("aria-hidden", "true");
  link.appendChild(foreEdge);

  // Cloth-bound front cover board
  const cover = document.createElement("div");
  cover.className = "book-cover";

  const spineGroove = document.createElement("span");
  spineGroove.className = "book-spine-groove";
  spineGroove.setAttribute("aria-hidden", "true");
  cover.appendChild(spineGroove);

  const goldFrame = document.createElement("span");
  goldFrame.className = "book-gold-frame";
  goldFrame.setAttribute("aria-hidden", "true");
  cover.appendChild(goldFrame);

  for (const corner of ["tl", "tr", "bl", "br"]) {
    cover.appendChild(makeCornerSvg(corner));
  }

  // Top bar: imprint + Instant Open pill when cached
  const topBar = document.createElement("div");
  topBar.className = "book-top-bar";

  const imprint = document.createElement("span");
  imprint.className = "book-imprint";
  imprint.textContent = book.category === "classic" ? "Classic Edition" : "Paper Tales";
  topBar.appendChild(imprint);

  const isCached =
    Number(book.assetCount) > 0 && Number(book.cachedCount) >= Number(book.assetCount);
  if (isCached) {
    const pill = document.createElement("span");
    pill.className = "book-instant-pill";
    pill.textContent = "Instant Open";
    topBar.appendChild(pill);
  }
  cover.appendChild(topBar);

  // Tilted pasted cream paper bookplate
  const plate = document.createElement("div");
  plate.className = "bookplate";
  plate.style.setProperty("--plate-tilt", `${tilt}deg`);

  const art = document.createElement("div");
  art.className = "bookplate-art book-plate-art";
  const shimmer = document.createElement("div");
  shimmer.className = "bookplate-shimmer";
  shimmer.setAttribute("aria-hidden", "true");
  shimmer.textContent = "✦";
  art.appendChild(shimmer);
  plate.appendChild(art);
  cover.appendChild(plate);

  // Title, divider, tagline, world badge
  const meta = document.createElement("div");
  meta.className = "book-meta";

  const title = document.createElement("h4");
  title.className = "book-title";
  title.textContent = book.title || "Untitled Tale";
  meta.appendChild(title);

  const rule = document.createElement("span");
  rule.className = "book-rule";
  rule.setAttribute("aria-hidden", "true");
  meta.appendChild(rule);

  if (book.tagline) {
    const tagline = document.createElement("p");
    tagline.className = "book-tagline";
    tagline.textContent = book.tagline;
    meta.appendChild(tagline);
  }

  const world = worldInfo(book.palette);
  const spreadCount = Number(book.pages) || 5;
  const badge = document.createElement("span");
  badge.className = "book-world-badge";

  const dot = document.createElement("span");
  dot.className = "book-world-dot";
  dot.style.setProperty("--world-color", world.color);
  dot.setAttribute("aria-hidden", "true");
  badge.appendChild(dot);

  const badgeText = document.createElement("span");
  badgeText.textContent = `${world.label} · ${spreadCount} spreads`;
  badge.appendChild(badgeText);
  meta.appendChild(badge);

  cover.appendChild(meta);

  // Hover ribbon
  const ribbon = document.createElement("span");
  ribbon.className = "book-ribbon";
  ribbon.setAttribute("aria-hidden", "true");
  ribbon.textContent = "Open Storybook →";
  cover.appendChild(ribbon);

  // Smooth tactile press feedback before opening the storybook
  link.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (prefersReducedMotion()) return;
    e.preventDefault();
    link.classList.add("is-opening");
    ribbon.textContent = "Opening Storybook…";
    const href = link.href;
    window.setTimeout(() => {
      window.location.href = href;
    }, 150);
  });

  link.appendChild(cover);
  cell.appendChild(link);

  // Cast contact shadow right where the volume rests on the oak shelf ledge
  const shadow = document.createElement("div");
  shadow.className = "book-shelf-shadow";
  shadow.setAttribute("aria-hidden", "true");
  cell.appendChild(shadow);

  // Kick off async SVG fetch without blocking shelf paint
  hydrateHeroSvg(art, book);

  return cell;
}

function getBooksPerRow() {
  if (window.matchMedia && window.matchMedia("(max-width: 640px)").matches) return 1;
  if (window.matchMedia && window.matchMedia("(max-width: 1080px)").matches) return 2;
  return 3;
}

function buildShelfRowsFromNodes(nodes, perRow) {
  const frag = document.createDocumentFragment();
  const step = Math.max(1, perRow);
  for (let i = 0; i < nodes.length; i += step) {
    const row = document.createElement("div");
    row.className = "shelf-row";

    const bay = document.createElement("div");
    bay.className = "shelf-row__bay";

    const booksRow = document.createElement("div");
    booksRow.className = "shelf-row__books";

    const slice = nodes.slice(i, i + step);
    for (const node of slice) booksRow.appendChild(node);

    bay.appendChild(booksRow);
    row.appendChild(bay);
    row.appendChild(makeOakShelfLedge());
    frag.appendChild(row);
  }
  return frag;
}

function buildSkeletonRows(count, perRow) {
  const cells = [];
  for (let i = 0; i < count; i++) {
    const cell = document.createElement("div");
    cell.className = "book-cell";
    cell.innerHTML =
      '<div class="book-card book-card--skeleton" aria-hidden="true">' +
      '<span class="book-fore-edge"></span>' +
      '<div class="book-cover">' +
      '<span class="book-spine-groove"></span>' +
      '<span class="book-gold-frame"></span>' +
      '<div class="book-top-bar"><span class="book-imprint">Paper Tales</span></div>' +
      '<div class="bookplate"><div class="bookplate-art book-plate-art"><div class="bookplate-shimmer">✦</div></div></div>' +
      '<div class="book-meta"><span class="book-rule"></span></div>' +
      "</div></div>" +
      '<div class="book-shelf-shadow" aria-hidden="true"></div>';
    cells.push(cell);
  }
  return buildShelfRowsFromNodes(cells, perRow);
}

// ---------- 8. Fetch Library with Graceful /api/starters Fallback ----------
function normalizeBook(raw) {
  const fb = FALLBACK_BY_ID.get(raw.id) || {};
  return {
    id: raw.id,
    title: raw.title || fb.title || raw.id,
    category: raw.category || fb.category || "original",
    tagline: raw.tagline || fb.tagline || "",
    palette: raw.palette || fb.palette || "forest",
    coverColor: raw.coverColor || fb.coverColor || "#7b2f2b",
    pages: Number(raw.pages) || fb.pages || 5,
    heroId: raw.heroId || fb.heroId || null,
    heroUrl: raw.heroUrl !== undefined ? raw.heroUrl : (fb.heroUrl || null),
    assetCount:
      raw.assetCount !== undefined
        ? Number(raw.assetCount)
        : Array.isArray(raw.assets)
          ? raw.assets.length
          : fb.assetCount || 0,
    cachedCount:
      raw.cachedCount !== undefined
        ? Number(raw.cachedCount)
        : raw.cached !== undefined
          ? Number(raw.cached)
          : fb.cachedCount || 0,
  };
}

async function fetchLibraryBooks() {
  // Primary: GET /api/library
  try {
    const res = await fetch("/api/library");
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        return data.map(normalizeBook);
      }
    }
  } catch {
    // Fall through to /api/starters
  }

  // Graceful fallback: GET /api/starters
  try {
    const res = await fetch("/api/starters");
    if (res.ok) {
      const starters = await res.json();
      if (Array.isArray(starters) && starters.length > 0) {
        const merged = new Map();
        // Preserve curated flagship order first, then overlay live starter metadata
        for (const fb of FALLBACK_CATALOG) {
          merged.set(fb.id, { ...fb });
        }
        for (const s of starters) {
          merged.set(s.id, normalizeBook(s));
        }
        return [...merged.values()];
      }
    }
  } catch {
    // Fall through to local catalog
  }

  return FALLBACK_CATALOG;
}

async function fetchCatalogPieceCount() {
  try {
    const res = await fetch("/api/catalog");
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        const cached = data.filter((item) => item && item.cached).length;
        return cached > 0 ? cached : data.length;
      }
    }
  } catch {
    // Graceful fallback below
  }
  return null;
}

function updateCraftCounter(volumeCount, pieceCount) {
  const volumesEl = document.getElementById("counterVolumes");
  const volumesLabelEl = document.getElementById("counterVolumesLabel");
  const piecesEl = document.getElementById("counterPieces");

  if (volumesEl && volumeCount > 0) {
    volumesEl.textContent = String(volumeCount);
  }
  if (volumesLabelEl && volumeCount > 0) {
    volumesLabelEl.textContent = volumeCount === 1 ? "Cloth-Bound Volume" : "Cloth-Bound Volumes";
  }
  if (piecesEl && pieceCount > 0) {
    piecesEl.textContent = String(pieceCount);
  }
}

function renderShelf(gridEl, countEl, books, perRow) {
  if (!gridEl) return;
  const cells = books.map((book, i) => buildBookCell(book, i));
  gridEl.replaceChildren(buildShelfRowsFromNodes(cells, perRow));
  if (countEl) {
    countEl.textContent = `${books.length} ${books.length === 1 ? "volume" : "volumes"}`;
  }
}

async function initLibrary() {
  const classicsGrid = document.getElementById("classicsGrid");
  const originalsGrid = document.getElementById("originalsGrid");
  const classicsCount = document.getElementById("classicsCount");
  const originalsCount = document.getElementById("originalsCount");
  const classicsSection = document.getElementById("classics");
  const originalsSection = document.getElementById("originals");

  if (!classicsGrid || !originalsGrid) return;

  let currentPerRow = getBooksPerRow();

  // Immediate cloth-bound shimmer placeholders while loading
  classicsGrid.replaceChildren(buildSkeletonRows(9, currentPerRow));
  originalsGrid.replaceChildren(buildSkeletonRows(3, currentPerRow));

  const [books, catalogPieces] = await Promise.all([
    fetchLibraryBooks(),
    fetchCatalogPieceCount(),
  ]);

  const classics = books.filter((b) => b.category === "classic");
  const originals = books.filter((b) => b.category !== "classic");

  const fallbackPieces = books.reduce(
    (sum, b) => sum + (Number(b.cachedCount) || Number(b.assetCount) || 0),
    0
  );
  updateCraftCounter(books.length, catalogPieces || Math.max(142, fallbackPieces));

  function renderAllShelves(perRow) {
    if (classics.length > 0) {
      if (classicsSection) classicsSection.hidden = false;
      renderShelf(classicsGrid, classicsCount, classics, perRow);
    } else if (classicsSection) {
      classicsSection.hidden = true;
    }

    if (originals.length > 0) {
      if (originalsSection) originalsSection.hidden = false;
      renderShelf(originalsGrid, originalsCount, originals, perRow);
    } else if (originalsSection) {
      originalsSection.hidden = true;
    }
  }

  renderAllShelves(currentPerRow);

  // Re-chunk oak shelf tiers cleanly across desktop (3) / tablet (2) / mobile (1)
  if (window.matchMedia) {
    const mqTablet = window.matchMedia("(max-width: 1080px)");
    const mqMobile = window.matchMedia("(max-width: 640px)");
    const handleBreakpoint = () => {
      const nextPerRow = getBooksPerRow();
      if (nextPerRow !== currentPerRow) {
        currentPerRow = nextPerRow;
        renderAllShelves(currentPerRow);
      }
    };
    mqTablet.addEventListener("change", handleBreakpoint);
    mqMobile.addEventListener("change", handleBreakpoint);
  }

  // Restore book-card press state when returning via browser Back button
  window.addEventListener("pageshow", () => {
    for (const card of document.querySelectorAll(".book-card.is-opening")) {
      card.classList.remove("is-opening");
      const ribbon = card.querySelector(".book-ribbon");
      if (ribbon) ribbon.textContent = "Open Storybook →";
    }
  });
}

// ---------- Boot ----------
initPaperGrain();
initStardust();
initComposer();
initLibrary();
