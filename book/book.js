// Paper Tales book renderer: story.json from the pipeline → multi-world 3D pop-up theatre with page turns.
// Serve via the pipeline server (node pipeline/server.mjs → http://localhost:5190/book/).
// Query params: starter=pip | twist=…  world=forest|desert|…  page=N (1-based)  cover=0  ui=0  recolor=asset.part:#hex
import { paperize, hexToLab, labToHex, grain, PALETTES } from "../src/paperize.js";
import { WORLDS, WORLD_KEYS, getWorld, buildWorldStage, updateAtmosphere, inferWorld } from "../src/worlds.js";
import { pose, wiggle as partReact } from "../poses/poses.js";
import { setNightMode, nightify } from "../night/night.js";
import { attach } from "../night/attach.js";
import { openTakeHome } from "../take-home/takehome.js";
import { track, setBook } from "../events/track.js";
import { initSound, sfx, isMuted, toggleMute, onMuteChange } from "../polish/sound.js";
import { attachCover } from "../polish/cover.js";
import { showFolding, updateFolding, hideFolding } from "../polish/loading.js";
import { playNarration, stopNarration, startListening, requestVoiceEdit, applyOps } from "../voice/client.js";

const q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const book = $("book");
document.documentElement.style.setProperty("--grain", `url(${grain()})`);
if (q.get("ui") === "0") document.body.classList.add("hide-ui");

const SIZE = { tiny: 96, small: 235, medium: 278, large: 360, huge: 335 };
const place = (x, depth) => [100 + x * 1040, 150 + depth * 360];

// ---------- state ----------
let story = null;
let currentStarterId = q.get("starter") || null;
let requestedWorld = q.get("world") || null;
let activeWorld = WORLDS.forest;
let activePalette = PALETTES.forest;
let assetURL = {};
let page = 0;
let busy = false;
let night = false;
let userNightOverride = null; // null = auto per page.time, boolean = user manual lock
let cover = null;
let reading = false;
let dressupTarget = null;
let whisperDismissed = false;
let whisperTimer = null;
let toastTimer = null;
let startersList = [];

const sources = {};      // asset id → svg text (once drawn)
const recolours = [];    // [asset, part, hex], applied on every page
let cards = [];          // live cards on the current spread
const accessories = [];  // {asset, anchor, kind, svg}
const textOverride = {}; // page index → text that mentions an accessory
const ACC_SCALE = 1.7;

const SLOW = +q.get("slow") || 1;
if (SLOW !== 1) document.documentElement.style.setProperty("--slow", SLOW);
const wait = ms => new Promise(r => setTimeout(r, ms));
const roman = n => ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"][n - 1] || n;

async function getText(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + " " + r.status);
  return r.text();
}

// ---------- toast & onboarding whisper ----------
function showToast(msg, holdMs = 0) {
  const el = $("toast");
  if (!el) return;
  clearTimeout(toastTimer);
  if (!msg) {
    el.classList.remove("show");
    return;
  }
  el.textContent = msg;
  el.classList.add("show");
  if (holdMs > 0) {
    toastTimer = setTimeout(() => el.classList.remove("show"), holdMs);
  }
}

function dismissWhisper() {
  if (whisperDismissed) return;
  whisperDismissed = true;
  clearTimeout(whisperTimer);
  $("whisper")?.classList.remove("show");
}

function maybeShowWhisper() {
  if (whisperDismissed || page !== 0 || book.classList.contains("pt-closed") || book.classList.contains("pt-at-end") || document.body.classList.contains("hide-ui")) return;
  const el = $("whisper");
  if (!el) return;
  clearTimeout(whisperTimer);
  whisperTimer = setTimeout(() => {
    if (whisperDismissed || page !== 0 || book.classList.contains("pt-closed") || book.classList.contains("pt-at-end")) return;
    el.classList.add("show");
    whisperTimer = setTimeout(() => {
      el.classList.remove("show");
      whisperDismissed = true;
    }, 8000);
  }, 900);
}

// ---------- asset polling ----------
async function fetchAsset(id) {
  for (let i = 0; i < 200; i++) {
    const r = await fetch(assetURL[id] + "?clean=1");
    if (r.status === 200) {
      sources[id] = await r.text();
      onAssetReady(id);
      return;
    }
    await wait(1500);
  }
}

function onAssetReady(id) {
  updateStatus();
  updateFolding(id, "done");
  if (Object.keys(assetURL).every(k => sources[k])) hideFolding();
  if (story && id === story.cast[0]?.id && cover) {
    cover.setHero(sources[id], activeWorld.palette);
  }
  if (busy || !story) return;
  const want = story.pages[page].cards.filter(c => c.asset === id);
  if (want.length && !cards.some(c => c.asset === id)) {
    addCards(want.map(c => storyCard(c)), true);
  }
}

function updateStatus() {
  const ids = Object.keys(assetURL);
  const done = ids.filter(i => sources[i]).length;
  if (done < ids.length) showToast(`Folding paper illustrations ${done}/${ids.length}…`);
  else showToast("");
}

// ---------- cards & multi-world stage ----------
function storyCard(c) {
  const [x, y] = place(c.x, c.depth);
  const meta = [...story.cast, ...story.props].find(a => a.id === c.asset);
  const isCast = story.cast.some(a => a.id === c.asset);
  const baseSize = SIZE[meta?.size] || 260;
  const scaleMul = typeof c.scale === "number" && Number.isFinite(c.scale) && c.scale > 0 ? c.scale : 1;
  const flip = typeof c.flip === "boolean" ? c.flip : (isCast && c.x > 0.62);
  return {
    asset: c.asset,
    src: () => sources[c.asset],
    x,
    y,
    size: Math.round(baseSize * scaleMul),
    sizeBy: "area",
    flip,
    isCast,
  };
}

async function sceneFor(p) {
  const pg = story.pages[p];
  const stage = buildWorldStage(activeWorld.name, pg, story);
  const items = [stage.groundItem, stage.skyItem, stage.midRidgeItem, ...stage.dressingItems];
  return items.concat(pg.cards.map(storyCard));
}

function build(item, i) {
  const opts = {
    displaySize: item.size,
    sizeBy: item.sizeBy || "long",
    palette: activePalette,
    blend: item.blend ?? 0.5,
  };
  if (item.simplify !== undefined) opts.simplify = item.simplify;
  if (item.borderPx !== undefined) opts.borderPx = item.borderPx;
  if (item.fixedScale !== undefined) opts.fixedScale = item.fixedScale;

  const card = paperize(item.src(), opts);
  const slot = document.createElement("div");
  slot.className = "slot";
  if (item.flat) {
    slot.classList.add("flat");
    Object.assign(slot.style, {
      left: card.viewBox[0] * card.scale + "px",
      top: card.viewBox[1] * card.scale + "px",
      width: card.width + "px",
      height: card.height + "px",
    });
    slot.append(card.svg);
    return { ...item, card, slot };
  }

  slot.style.left = item.x + "px";
  slot.style.top = item.y + "px";
  const isCast = item.isCast ?? story?.cast.some(a => a.id === item.asset);
  if (isCast) slot.classList.add("pt-cast");

  slot.style.setProperty("--delay", `${(0.05 + (item.y / 820) * 0.44 + (isCast ? 0.12 : 0)).toFixed(3)}s`);
  slot.style.transform = `translateZ(${(10 + item.y * 0.004).toFixed(3)}px)`;

  const w = card.width, h = card.height;
  const jit = item.isBackdrop ? 0 : ((i * 37) % 7 - 3) * 0.42;
  slot.innerHTML = `<img class="shadow" src="${card.silhouetteURL}" style="width:${w}px;height:${h}px;left:${-w / 2}px">
    <div class="contact" style="width:${w * 0.7}px;left:${-w * 0.35}px"></div>
    <div class="card" style="width:${w}px;height:${h}px;left:${-w / 2}px;--jit:${jit}deg"><div class="pt-life"></div></div>`;
  slot.querySelector(".pt-life").append(card.svg);

  if (item.flip) {
    card.svg.style.transform = "scaleX(-1)";
    slot.querySelector(".shadow").style.scale = "-1 1";
  }
  return { ...item, card, slot };
}

function addCards(items, rise) {
  const start = cards.length;
  items.forEach((item, k) => {
    if (!item.src()) return;
    const c = build(item, start + k);
    if (rise) c.slot.classList.add("pending");
    cards.push(c);
    book.append(c.slot);
    for (const [a, n, hex] of recolours) if (a === c.asset) applyColour(a, n, hex, [c]);
    if (rise) attachAll(c);
    if (night) nightify(c.card, { duration: 0 });
    if (rise) requestAnimationFrame(() => requestAnimationFrame(() => c.slot.classList.remove("pending")));
  });
}

// ---------- printed spread typography & page rendering ----------
function applyStoryText(txt) {
  const el = $("text");
  const str = txt || "";
  el.textContent = str;
  el.classList.toggle("long", str.length > 165);
  el.classList.toggle("very-long", str.length > 220);
}

function setSide(side, p) {
  if (side === "left") {
    applyStoryText(textOverride[p] || story.pages[p].text);
    $("bookTitle").textContent = p === 0 ? story.title : "";
    $("folioL").textContent = 2 * p + 2;
  } else {
    $("plate").innerHTML = `<b>Plate ${roman(p + 1)}</b>${story.title}`;
    $("folioR").textContent = 2 * p + 3;
  }
}

const sideHTML = side =>
  (side === "left" ? ["bookTitle", "text", "folioL"] : ["plate", "folioR"])
    .map(id => $(id).outerHTML.replace(/ id="[^"]*"/, ""))
    .join("");

function syncPageChrome(p) {
  $("prev").disabled = p === 0;
  $("next").disabled = false;
  $("folioCounter").textContent = `${p + 1} / ${story.pages.length}`;
  const dotsEl = $("dots");
  dotsEl.innerHTML = story.pages
    .map((_, i) => `<button type="button" class="${i === p ? "on" : ""}" data-page="${i}" aria-label="Go to page ${i + 1}"></button>`)
    .join("");
}

async function applyPageAtmosphere(pg, { instant = false } = {}) {
  const pageTime = pg?.time || "day";
  const wantNight = userNightOverride !== null ? userNightOverride : (pageTime === "night");
  updateAtmosphere(book, activeWorld.name, {
    night: wantNight,
    time: pageTime,
    coverColor: story?.coverColor || null,
  });
  if (wantNight !== night) {
    await applyNight(wantNight, { silent: true, duration: instant ? 0 : 900 });
  } else {
    syncLanternButton();
  }
}

async function renderPage(p, { content = true } = {}) {
  cards.forEach(c => c.slot.remove());
  cards = [];
  const pg = story.pages[p];
  if (content) {
    setSide("left", p);
    setSide("right", p);
  }
  track("page_view", { part: pg.mood, value: String(p + 1) });
  syncPageChrome(p);

  // Sync world dusk/night atmosphere before building cards so new cards inherit the right lighting
  await applyPageAtmosphere(pg, { instant: true });
  addCards(await sceneFor(p), false);

  const mood = pg.mood;
  const castIds = new Set(story.cast.map(a => a.id));
  setTimeout(() => {
    const cast = cards.filter(c => castIds.has(c.asset));
    cast.forEach(c => pose(c.card, mood, { animate: true }));
    setTimeout(() => cast.forEach(attachAll), 1100);
  }, 1500 * SLOW);
  cards.filter(c => !castIds.has(c.asset)).forEach(attachAll);

  if (reading) track("narrate", { part: pg.mood, value: `page ${p + 1}` });
  if (reading) playNarration(textOverride[p] || pg.text, pg.mood).catch(() => {});
  if (p === 0) maybeShowWhisper();
  else dismissWhisper();
}

async function turnTo(targetPage) {
  if (busy || !story) return;
  dismissWhisper();
  if (cover?.isAtEnd()) cover.hideEnd();
  const to = Math.max(0, Math.min(story.pages.length - 1, targetPage));
  if (to === page) return;
  const dir = to > page ? 1 : -1;
  busy = true;
  picker.classList.remove("open");
  closeDressup();
  book.classList.add("folding");
  book.classList.remove("up");
  await wait(340 * SLOW);

  const leaf = dir > 0 ? $("leafNext") : $("leafPrev");
  const from = dir > 0 ? "right" : "left";
  const land = dir > 0 ? "left" : "right";
  leaf.querySelector(".front").innerHTML = sideHTML(from);
  setSide(from, to);
  setSide(land, to);
  leaf.querySelector(".back").innerHTML = sideHTML(land);
  setSide(land, page);
  leaf.classList.add("go");
  sfx.flip();
  await wait(480 * SLOW);

  page = to;
  await renderPage(page, { content: false });
  await wait(470 * SLOW);

  setSide(land, page);
  leaf.classList.remove("go");
  book.classList.remove("folding");
  requestAnimationFrame(() => requestAnimationFrame(() => {
    book.classList.add("up");
    popSounds();
  }));
  busy = false;
}

async function turn(dir) {
  if (busy || !story) return;
  dismissWhisper();
  if (cover?.isAtEnd()) {
    if (dir < 0) {
      sfx.flip();
      cover.hideEnd();
    }
    return;
  }
  if (dir > 0 && page === story.pages.length - 1 && cover) {
    sfx.flip();
    cover.showEnd({
      title: story.title,
      heroEl: cards.find(c => c.asset === story.cast[0]?.id)?.card.svg,
    });
    return;
  }
  const to = page + dir;
  if (to < 0 || to >= story.pages.length) return;
  await turnTo(to);
}

// ---------- tap a part: wiggle + world-harmonized swatch picker ----------
const sameThing = (part, name) => part === name || part.startsWith(name + " ");
function applyColour(asset, name, hex, among = cards) {
  const els = among
    .filter(c => c.asset === asset)
    .flatMap(c => [...c.card.svg.querySelectorAll(".part")].filter(g => sameThing(g.dataset.part, name)));
  const shapes = els.flatMap(g => [...g.children]);
  if (!shapes.length) return;
  const Ls = shapes.map(s => hexToLab(s.getAttribute("fill")));
  const meanL = Ls.reduce((a, l) => a + l[0], 0) / Ls.length;
  const t = hexToLab(hex);
  shapes.forEach((s, k) => s.setAttribute("fill", labToHex([t[0] + (Ls[k][0] - meanL) * 0.8, t[1], t[2]])));
}

function wiggle(g) {
  const c = cards.find(c => c.card.svg.contains(g));
  if (c) partReact(c.card, g);
}

const picker = $("picker");
book.addEventListener("click", e => {
  if (!book.classList.contains("pt-closed")) dismissWhisper();
  const g = e.target.closest(".part");
  if (!g) {
    if (!e.target.closest(".slot:not(.flat)") && !picker.classList.contains("open")) {
      turn(e.clientX < innerWidth / 2 ? -1 : 1);
    }
    return;
  }
  e.stopPropagation();
  dismissWhisper();
  closeDressup();
  const c = cards.find(c => c.card.svg.contains(g));
  if (!c) return;
  wiggle(g);
  sfx.tap(g.dataset.part);
  const swatches = activeWorld.swatches || WORLDS.forest.swatches;
  picker.innerHTML =
    `<h4><span>${g.dataset.part}</span><small>tap to paint</small></h4>` +
    swatches.map(s => `<span class="sw" data-c="${s}" style="background:${s}"></span>`).join("");
  const r = c.card.svg.getBoundingClientRect();
  const right = r.right + 270 < innerWidth;
  picker.style.left = (right ? r.right + 16 : Math.max(12, r.left - 266)) + "px";
  picker.style.top = Math.max(66, Math.min(r.top - 36, innerHeight - 220)) + "px";
  picker.classList.remove("open");
  void picker.offsetWidth;
  picker.classList.add("open");
  picker.onclick = ev => {
    const hex = ev.target.dataset.c;
    if (!hex) return;
    recolours.push([c.asset, g.dataset.part, hex]);
    applyColour(c.asset, g.dataset.part, hex);
    track("recolor", { asset: c.asset, part: g.dataset.part, value: hex });
    sfx.paint();
    cards
      .filter(x => x.asset === c.asset)
      .forEach(x => x.card.svg.querySelectorAll(".part").forEach(p => sameThing(p.dataset.part, g.dataset.part) && wiggle(p)));
    picker.classList.remove("open");
  };
});

document.addEventListener("click", e => {
  if (!picker.contains(e.target) && !e.target.closest(".part")) picker.classList.remove("open");
  if (!$("dressupPop").contains(e.target) && !$("dressup").contains(e.target)) closeDressup();
});

addEventListener("keydown", e => {
  if (e.key === "Escape") {
    closeStudio();
    closeDressup();
    picker.classList.remove("open");
    return;
  }
  if (e.target.tagName === "INPUT" || $("studioModal").classList.contains("open")) return;
  if (e.key === "ArrowRight") turn(1);
  if (e.key === "ArrowLeft") turn(-1);
});

$("next").onclick = () => turn(1);
$("prev").onclick = () => turn(-1);
$("dots").addEventListener("click", e => {
  const btn = e.target.closest("button[data-page]");
  if (!btn) return;
  turnTo(Number(btn.dataset.page));
});

// Generous viewport fit so the heirloom book fills the desk cleanly without clipping the top bar or dock
const fit = () => {
  const scale = Math.min((innerWidth - 110) / 1420, (innerHeight - 130) / 930, 1.12);
  book.style.setProperty("--fit", Math.max(0.45, scale).toFixed(4));
};
addEventListener("resize", fit);
fit();

// ---------- Night mode & Lantern toggle ----------
const MOON_SVG = `<path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z"/>`;
const SUN_SVG = `<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.3M12 19.2v2.3M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.3M19.2 12h2.3M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/>`;

function syncLanternButton() {
  const btn = $("lantern");
  const icon = $("lanternIcon");
  if (!btn || !icon) return;
  btn.classList.toggle("lantern-on", night);
  btn.title = night ? "Return to sunlit day" : "Switch to moonlit night";
  btn.setAttribute("aria-pressed", String(night));
  icon.innerHTML = night ? SUN_SVG : MOON_SVG;
}

async function applyNight(on, { silent = false, duration = 1200 } = {}) {
  if (on === night) {
    syncLanternButton();
    return;
  }
  night = on;
  syncLanternButton();
  if (!silent) {
    track("night", { value: on ? "on" : "off" });
    sfx.night(on);
  }
  updateAtmosphere(book, activeWorld.name, {
    night,
    time: story?.pages?.[page]?.time || "day",
    coverColor: story?.coverColor || null,
  });
  await setNightMode(book, cards, on, { duration });
}

async function setNight(on) {
  userNightOverride = Boolean(on);
  await applyNight(userNightOverride, { silent: false, duration: 1200 });
}

$("lantern").onclick = () => {
  dismissWhisper();
  setNight(!night);
};

// ---------- Dress-Up popover & accessories ----------
function syncDressupUI() {
  if (!story) return;
  const cast = story.cast || [];
  if (!dressupTarget || !cast.some(c => c.id === dressupTarget)) {
    dressupTarget = cast[0]?.id || null;
  }
  const whoEl = $("dressupWho");
  if (cast.length > 1) {
    whoEl.style.display = "flex";
    whoEl.innerHTML = cast
      .map(c => `<button type="button" class="pt-who-chip ${c.id === dressupTarget ? "on" : ""}" data-who="${c.id}">${c.id.replace(/-/g, " ")}</button>`)
      .join("");
  } else {
    whoEl.style.display = "none";
    whoEl.innerHTML = "";
  }
  $("dressupPop").querySelectorAll(".pt-acc-btn").forEach(btn => {
    const kind = btn.dataset.acc;
    btn.classList.toggle("worn", accessories.some(a => a.asset === dressupTarget && a.kind === kind));
  });
}

function closeDressup() {
  $("dressupPop").classList.remove("open");
  $("dressup").classList.remove("on");
}

$("dressup").onclick = e => {
  e.stopPropagation();
  dismissWhisper();
  picker.classList.remove("open");
  const pop = $("dressupPop");
  const willOpen = !pop.classList.contains("open");
  if (willOpen) {
    syncDressupUI();
    pop.classList.add("open");
    $("dressup").classList.add("on");
    sfx.tap("button");
  } else {
    closeDressup();
  }
};

$("dressupWho").addEventListener("click", e => {
  const chip = e.target.closest("[data-who]");
  if (!chip) return;
  dressupTarget = chip.dataset.who;
  syncDressupUI();
  sfx.tap("button");
});

$("dressupPop").querySelectorAll(".pt-acc-btn").forEach(btn => {
  btn.onclick = async () => {
    const kind = btn.dataset.acc;
    const target = dressupTarget || story?.cast?.[0]?.id;
    if (!target) return;
    await giveAccessory(target, "head", kind);
    syncDressupUI();
    showToast(`Gave ${target.replace(/-/g, " ")} a ${kind}!`, 2400);
    setTimeout(closeDressup, 260);
  };
});

function attachAll(c) {
  for (const acc of accessories) {
    if (acc.asset === c.asset && !c.card.svg.querySelector(`[data-accessory="${acc.kind}"]`)) {
      attach(c.card, acc.anchor, acc.svg, { kind: acc.kind, scale: ACC_SCALE });
    }
  }
}

async function giveAccessory(asset, anchor = "head", kind = "crown") {
  if (!["crown", "hat", "flower"].includes(kind) || accessories.some(a => a.asset === asset && a.kind === kind)) return;
  const svg = await getText(`../night/accessories/${kind}.svg`);
  accessories.push({ asset, anchor, kind, svg });
  track("attach", { asset, part: anchor, value: kind });
  sfx.twinkle();
  cards
    .filter(c => c.asset === asset)
    .forEach(c => {
      attach(c.card, anchor, svg, { kind, scale: ACC_SCALE });
      c.card.svg.querySelectorAll(`[data-part^="${kind}"]`).forEach(g => partReact(c.card, g));
    });
  const who = [...story.cast].find(a => a.id === asset);
  const label = who ? who.id.replace(/-/g, " ").replace(/\b\w/g, ch => ch.toUpperCase()) : "Pip";
  try {
    const r = await fetch("/api/mention", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: $("text").textContent, character: label, accessory: kind, pronoun: "her" }),
    });
    if (r.ok) {
      const { text } = await r.json();
      textOverride[page] = text;
      applyStoryText(text);
    }
  } catch { /* optional enhancement */ }
}

// ---------- Sound SFX button (crisp inline SVG synced with polish/sound.js) ----------
const BELL_ON_SVG = `<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>`;
const BELL_OFF_SVG = `<path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.9 17.9 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><path d="M2 2l20 20"/>`;

function syncSfxBtn(muted) {
  const btn = $("sfxBtn");
  const icon = $("sfxIcon");
  if (!btn || !icon) return;
  btn.title = muted ? "Unmute paper sound effects" : "Mute paper sound effects";
  btn.setAttribute("aria-pressed", String(!muted));
  btn.style.opacity = muted ? "0.58" : "1";
  icon.innerHTML = muted ? BELL_OFF_SVG : BELL_ON_SVG;
}
syncSfxBtn(isMuted());
onMuteChange(syncSfxBtn);
$("sfxBtn").onclick = () => {
  const nowMuted = toggleMute();
  if (!nowMuted) sfx.tap("button");
};

// ---------- Story Studio Modal ----------
let chosenWorld = requestedWorld || "";

function renderWorldPills() {
  const wrap = $("worldPills");
  const pills = [{ key: "", label: "Auto Match", cloth: "#8a6d4b" }].concat(
    WORLD_KEYS.map(k => ({ key: k, label: WORLDS[k].label, cloth: WORLDS[k].cloth }))
  );
  wrap.innerHTML = pills
    .map(p => `<button type="button" class="pt-world-pill ${chosenWorld === p.key ? "on" : ""}" data-world="${p.key}"><i style="background:${p.cloth}"></i><span>${p.label}</span></button>`)
    .join("");
}

const SURPRISE_IDEAS = [
  "A shy baby dragon learns to bake glowing mooncakes",
  "A tiny astronaut kitten lands on a sleepy starry asteroid",
  "A joyful mermaid discovers a sunken golden music box",
  "A brave bear cub sails a paper boat past a lighthouse",
  "A kind wizard and a white unicorn throw a rose garden tea party",
  "A curious little panda rides a striped hot air balloon over snowy peaks",
];

function renderStudioShelf() {
  const shelf = $("studioShelf");
  if (!startersList.length) {
    shelf.innerHTML = `<div style="font-style:italic;color:#8b6a4b;font-size:13.5px;padding:8px 2px">Loading heirloom library…</div>`;
    return;
  }

  const tileHTML = s => {
    const wKey = s.palette && WORLDS[s.palette]
      ? s.palette
      : inferWorld({ title: s.title, palette: s.palette, cast: (s.assets || []).map(id => ({ id, prompt: "" })), props: [] });
    const w = getWorld(wKey);
    const swatch = s.coverColor || w.cloth;
    const isCur = currentStarterId === s.id;
    return `<button type="button" class="pt-book-tile ${isCur ? "active" : ""}" data-starter="${s.id}" title="${s.title} — ${w.label}">
      <span class="pt-spine-swatch" style="background:linear-gradient(180deg, ${w.clothHighlight}, ${swatch}, ${w.cloth2})"></span>
      <span class="pt-book-tile-info">
        <div class="pt-book-tile-title">${s.title}</div>
        <div class="pt-book-tile-meta">
          <span class="pt-book-world-tag"><i style="background:${swatch}"></i>${w.label}</span>
          <span>${s.pages}p</span>
        </div>
      </span>
    </button>`;
  };

  const classics = startersList.filter(s => s.category === "classic");
  const originals = startersList.filter(s => s.category !== "classic");
  const sections = [];
  if (classics.length) {
    sections.push(
      `<div class="pt-shelf-cat-head"><span>Beloved Classics</span><span class="pt-shelf-cat-count">${classics.length}</span></div>` +
      `<div class="pt-shelf-grid">${classics.map(tileHTML).join("")}</div>`
    );
  }
  if (originals.length) {
    sections.push(
      `<div class="pt-shelf-cat-head"><span>Original Tales</span><span class="pt-shelf-cat-count">${originals.length}</span></div>` +
      `<div class="pt-shelf-grid">${originals.map(tileHTML).join("")}</div>`
    );
  }
  shelf.innerHTML = sections.join("");
}

function openStudio() {
  dismissWhisper();
  closeDressup();
  picker.classList.remove("open");
  renderWorldPills();
  renderStudioShelf();
  $("studioModal").classList.add("open");
  setTimeout(() => $("twist").focus(), 120);
}

function closeStudio() {
  $("studioModal").classList.remove("open");
}

$("openStudio").onclick = openStudio;
$("closeStudio").onclick = closeStudio;
$("studioModal").addEventListener("click", e => {
  if (e.target === $("studioModal")) closeStudio();
});

$("worldPills").addEventListener("click", e => {
  const pill = e.target.closest("[data-world]");
  if (!pill) return;
  chosenWorld = pill.dataset.world;
  renderWorldPills();
  sfx.tap("button");
});

$("ideaChips").addEventListener("click", e => {
  const chip = e.target.closest("[data-idea]");
  if (!chip) return;
  $("twist").value = chip.dataset.idea;
  $("twist").focus();
  sfx.tap("button");
});

$("studioShelf").addEventListener("click", e => {
  const tile = e.target.closest("[data-starter]");
  if (!tile) return;
  const id = tile.dataset.starter;
  closeStudio();
  requestedWorld = null;
  chosenWorld = "";
  open({ starter: id }, { reopenCover: false });
});

$("surpriseBtn").onclick = () => {
  sfx.twinkle?.();
  closeStudio();
  requestedWorld = null;
  chosenWorld = "";
  const pool = startersList.filter(s => s.id !== currentStarterId);
  const pick = (pool.length ? pool : startersList)[Math.floor(Math.random() * (pool.length || startersList.length))];
  if (pick) {
    showToast(`Surprise! Opening “${pick.title}”…`, 2600);
    open({ starter: pick.id }, { reopenCover: false });
  } else {
    const idea = SURPRISE_IDEAS[Math.floor(Math.random() * SURPRISE_IDEAS.length)];
    open({ twist: idea }, { reopenCover: false });
  }
};

$("go").onclick = () => {
  const idea = $("twist").value.trim();
  closeStudio();
  if (idea) {
    requestedWorld = chosenWorld || null;
    open({ twist: idea, ...(chosenWorld ? { world: chosenWorld } : {}) }, { reopenCover: false });
  } else {
    open({ starter: currentStarterId || "pip" }, { reopenCover: false });
  }
};
$("twist").onkeydown = e => {
  if (e.key === "Enter") $("go").click();
};

// ---------- Open a book ----------
const popSounds = () =>
  cards
    .filter(c => !c.flat)
    .slice(0, 10)
    .forEach((c, i) => setTimeout(() => sfx.pop(i), (parseFloat(c.slot.style.getPropertyValue("--delay")) || 0) * 1000 + 260));

addEventListener("pointerdown", initSound, { once: true, passive: true });
addEventListener("keydown", initSound, { once: true });

async function open(req, { reopenCover = null } = {}) {
  showToast(req.twist ? "Imagining and folding your tale…" : "Opening storybook…");
  const r = await fetch("/api/book", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
  });
  const b = await r.json();
  if (!r.ok) {
    showToast(b.error || "Could not open book", 3500);
    return;
  }

  const tOpen = performance.now();
  story = b.story;
  currentStarterId = req.starter || null;
  assetURL = b.assets;
  setBook(req.starter || story.title);

  // Resolve world theme & palette (always honour explicit valid story.palette unless a world override was requested)
  const overrideWorld = req.world || requestedWorld;
  const worldKey = (overrideWorld && WORLDS[overrideWorld])
    ? overrideWorld
    : (story?.palette && WORLDS[story.palette] ? story.palette : inferWorld(story));
  activeWorld = getWorld(worldKey);
  activePalette = PALETTES[activeWorld.palette] || PALETTES.forest;

  // Update header badge & title
  $("headerTitle").textContent = story.title;
  $("worldBadgeLabel").textContent = activeWorld.label;
  document.title = `${story.title} — Paper Tales`;

  page = Math.min(Math.max(0, (+q.get("page") || 1) - 1), story.pages.length - 1);
  if (reopenCover === false) page = 0;

  for (const k of Object.keys(sources)) delete sources[k];
  recolours.length = 0;
  accessories.length = 0;
  for (const k in textOverride) delete textOverride[k];
  userNightOverride = null;
  dressupTarget = story.cast[0]?.id || null;
  if (night) await applyNight(false, { silent: true, duration: 0 });

  for (const rec of q.getAll("recolor")) {
    const [ap, hex] = rec.split(":");
    const [a, ...n] = ap.split(".");
    recolours.push([a, n.join("."), hex]);
  }

  if (cover?.isAtEnd()) cover.hideEnd();
  book.classList.remove("up");

  // Apply reading room & cloth theme immediately
  updateAtmosphere(book, activeWorld.name, {
    night: false,
    time: story.pages[page]?.time || "day",
    coverColor: story.coverColor || null,
  });

  const fetching = Object.keys(assetURL).map(id => fetchAsset(id).catch(() => {}));
  await Promise.all(fetching.map(p => Promise.race([p, wait(800)])));
  const missing = Object.keys(assetURL).filter(id => !sources[id]);
  if (missing.length) {
    showFolding(document.body, Object.keys(assetURL));
    Object.keys(assetURL).forEach(id => sources[id] && updateFolding(id, "done"));
  }

  await renderPage(page);

  const hero = sources[story.cast[0]?.id];
  const coverTheme = {
    cloth: story.coverColor || activeWorld.cloth,
    cloth2: activeWorld.cloth2,
    clothHighlight: activeWorld.clothHighlight,
    foil: activeWorld.foil,
    palette: activeWorld.palette,
    subtitle: story.tagline || story.subtitle || activeWorld.tagline,
    category: story.category === "classic" ? `Classic Edition · ${activeWorld.label}` : (story.category ? `${story.category} · ${activeWorld.label}` : activeWorld.label),
  };

  if (!cover) {
    cover = attachCover(book, {
      title: story.title,
      ...coverTheme,
      heroSvg: hero,
      startClosed: !q.has("page") && q.get("cover") !== "0",
      onOpening: () => {
        initSound();
        sfx.coverOpen?.();
      },
      onOpen: () => {
        popSounds();
        maybeShowWhisper();
      },
      onTakeHome: () => $("takehome").click(),
      onReadAgain: () => turnTo(0),
      onLibrary: () => { location.href = "/"; },
    });
  } else {
    cover.setTheme(coverTheme);
    cover.setTitle(story.title, coverTheme.subtitle);
    if (hero) cover.setHero(hero, activeWorld.palette);
  }

  if (!book.classList.contains("pt-closed")) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      book.classList.add("up");
      popSounds();
      maybeShowWhisper();
    }));
  }

  updateStatus();
  track("book_open", { value: req.twist ? `twist:${req.twist}` : (req.starter || "starter"), ms: Math.round(performance.now() - tOpen) });
  window.__ready = true;
}

new MutationObserver(() => {
  $("next").disabled = book.classList.contains("pt-at-end");
}).observe(book, { attributes: true, attributeFilter: ["class"] });

// ---------- Voice: Read Aloud (Gradium) + Magic Voice hold-to-talk ----------
$("read").onclick = () => {
  dismissWhisper();
  reading = !reading;
  $("read").classList.toggle("on", reading);
  if (reading && story) {
    playNarration(textOverride[page] || story.pages[page].text, story.pages[page].mood).catch(() => {});
  } else {
    stopNarration();
  }
};

const partsByAsset = () =>
  Object.fromEntries(Object.entries(sources).map(([id, svg]) => [id, [...new Set([...svg.matchAll(/<!--(.*?)-->/g)].map(m => m[1].trim()))]]));

const hooks = {
  recolor: (asset, part, color) => {
    recolours.push([asset, part, color]);
    applyColour(asset, part, color);
    track("recolor", { asset, part, value: color });
    sfx.paint();
    cards
      .filter(c => c.asset === asset)
      .forEach(c => c.card.svg.querySelectorAll(".part").forEach(g => sameThing(g.dataset.part, part) && wiggle(g)));
  },
  attach: (asset, anchor, accessory) => giveAccessory(asset, anchor, accessory),
  mood: pal => setNight(pal === "night"),
};

async function voiceEdit(utterance) {
  showToast(`“${utterance}”…`);
  const t0 = performance.now();
  const ops = await requestVoiceEdit(utterance, { story, parts: partsByAsset() });
  track("voice_edit", {
    asset: ops[0]?.asset || "",
    part:
      ops
        .map(o =>
          o.op === "recolor"
            ? `recolor:${o.asset}.${o.part}=${o.color}`
            : o.op === "attach"
              ? `attach:${o.asset}.${o.accessory}`
              : `mood:${o.palette}`
        )
        .join(", ") || "none",
    value: utterance,
    ms: Math.round(performance.now() - t0),
  });
  applyOps(ops, hooks);
  showToast(
    ops.length
      ? ops
          .map(o => (o.op === "recolor" ? `Painted ${o.part}` : o.op === "attach" ? `Added ${o.accessory}` : `Switched to ${o.palette}`))
          .join(" · ")
      : "Didn't quite catch that — try again!",
    3200
  );
  return ops;
}

let mic = null;
$("mic").onpointerdown = () => {
  dismissWhisper();
  $("mic").classList.add("on");
  showToast("Listening… speak your magic spell");
  mic = startListening(t => voiceEdit(t), {
    keywords: [...Object.keys(sources), ...Object.values(partsByAsset()).flat(), "crown", "hat", "flower", "night", "day"],
    onPartial: t => showToast(`“${t}”…`),
    onState: st => st === "transcribing" && showToast("Casting spell…"),
  });
};
for (const ev of ["pointerup", "pointerleave", "pointercancel"]) {
  $("mic").addEventListener(ev, () => {
    if (!mic) return;
    $("mic").classList.remove("on");
    mic.stop?.();
    mic = null;
  });
}

// ---------- Take Home + Window Public Hooks ----------
$("takehome").onclick = () => {
  dismissWhisper();
  track("take_home", { part: "pdf", value: story.cast.map(c => c.id).join(",") });
  openTakeHome(window.bookState());
};

window.turn = turn;
window.setNight = setNight;
window.giveAccessory = giveAccessory;
window.voiceEdit = voiceEdit;
window.bookState = () => ({ story, sources, recolours, accessories, night, page, cards, world: activeWorld.name });

// ---------- Boot ----------
fetch("/api/voices").catch(() => {});
startersList = await fetch("/api/library")
  .then(r => (r.ok ? r.json() : Promise.reject()))
  .catch(() => fetch("/api/starters").then(r => r.json()).catch(() => []));

const initialReq = q.has("twist")
  ? { twist: q.get("twist"), ...(requestedWorld ? { world: requestedWorld } : {}) }
  : { starter: q.get("starter") || "pip", ...(requestedWorld ? { world: requestedWorld } : {}) };

open(initialReq);
