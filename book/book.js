// Paper Tales book renderer: story.json → fast, zero-filter 3D pop-up theatre with snappy page turns.
// Query params: starter=pip | twist=…  world=forest|desert|…  page=N (1-based)  cover=1  ui=0  recolor=asset.part:#hex
import { paperize, harmonise, hexToLab, labToHex, grain, PALETTES } from "../src/paperize.js";
import { WORLDS, WORLD_KEYS, getWorld, buildWorldStage, updateAtmosphere, inferWorld } from "../src/worlds.js";
import { pose, wiggle as partReact, startIdleLife, stopIdleLife } from "../poses/poses.js";
import { setNightMode, nightify } from "../night/night.js";
import { attach, detach } from "../night/attach.js";
import { openTakeHome } from "../take-home/takehome.js";
import { track, setBook } from "../events/track.js";
import { initSound, sfx, isMuted, toggleMute, onMuteChange } from "../polish/sound.js";
import { attachCover } from "../polish/cover.js";
import { showFolding, updateFolding, hideFolding } from "../polish/loading.js";
import { playNarration, stopNarration } from "../voice/client.js";
import { initVectorMagic, formatAssetName, formatPartName, getPartDisplayColor } from "./vector-magic.js";
import { initPartDialogue, getPartLine, getRecolorLine } from "./dialogue.js";
import { openKeysModal } from "../src/settings-modal.js";

const q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const book = $("book");
document.documentElement.style.setProperty("--grain", `url(${grain()})`);
if (q.get("ui") === "0") document.body.classList.add("hide-ui");
// embed=1: transparent desk so the live book sits directly on the landing page (iframe)
if (q.get("embed") === "1") document.documentElement.classList.add("embed");

const SIZE = { tiny: 96, small: 235, medium: 278, large: 360, huge: 335 };
const place = (x, depth) => [100 + x * 1040, 150 + depth * 360];

// ---------- state ----------
let story = null;
let currentStarterId = q.get("starter") || null;
let requestedWorld = q.get("world") || q.get("palette") || null;
let activeWorld = WORLDS.forest;
let activePalette = PALETTES.forest;
let assetURL = {};
let page = 0;
let busy = false;
let night = false;
let userNightOverride = null;
let cover = null;
let reading = false;
let paintMode = false;
let dressupTarget = null;
let toastTimer = null;
let startersList = [];
let renderSeq = 0; // monotonic token to prevent stale pose/attach timers on rapid page turns
let bookGen = 0;   // monotonic token incremented per open() to cancel stale fetches & pre-warmers
let themeTransSeq = 0;
let lastAtmoKey = "";
let dotButtons = [];

const spreadCache = new Map(); // pageIndex -> SpreadEntry (detached off-DOM when inactive)
let activeSpread = null;
let recolourGen = 0;
let accGen = 0;
let idleLifeTimer = null;
let prewarmTimer = null;
let prewarmIdleId = null;

const sources = {};
const recolours = [];
let cards = [];
const accessories = [];
const textOverride = {};
const ACC_SCALE = 1.7;

const SLOW = +q.get("slow") || 1;
if (SLOW !== 1) document.documentElement.style.setProperty("--slow", SLOW);
const wait = ms => new Promise(r => setTimeout(r, ms));
const roman = n => ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"][n - 1] || n;
const escHtml = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function toSameOriginPath(rawUrl) {
  const u = new URL(String(rawUrl || ""), location.href);
  if (u.origin !== location.origin) throw new Error("Cross-origin fetch blocked");
  return u.pathname.replace(/^\/+/, "") + u.search;
}

async function getText(url) {
  const rel = toSameOriginPath(url);
  const r = await fetch(`/${rel}`);
  if (!r.ok) throw new Error(url + " " + r.status);
  return r.text();
}

// ---------- status toast ----------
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

// ---------- asset polling ----------
const failedAssets = new Set();
async function fetchAsset(id, gen = bookGen) {
  for (let i = 0; i < 160; i++) {
    if (gen !== bookGen) return;
    const rel = toSameOriginPath(`${assetURL[id]}?clean=1`);
    const r = await fetch(`/${rel}`);
    if (gen !== bookGen) return;
    if (r.status === 200) {
      sources[id] = await r.text();
      if (gen !== bookGen) return;
      onAssetReady(id);
      return;
    }
    if (r.status >= 400 && r.status !== 404 && r.status !== 429) {
      failedAssets.add(id);
      updateFolding(id, "error");
      updateStatus();
      if (Object.keys(assetURL).every(k => sources[k] || failedAssets.has(k))) hideFolding();
      return;
    }
    await wait(1200);
  }
  if (gen !== bookGen) return;
  failedAssets.add(id);
  updateFolding(id, "error");
  updateStatus();
  if (Object.keys(assetURL).every(k => sources[k] || failedAssets.has(k))) hideFolding();
}

function onAssetReady(id) {
  updateStatus();
  updateFolding(id, "done");
  if (Object.keys(assetURL).every(k => sources[k] || failedAssets.has(k))) hideFolding();
  if (story && id === story.cast[0]?.id && cover) {
    cover.setHero(sources[id], activeWorld.palette);
  }
  if (!story) return;

  // Invalidate any inactive cached spreads that need this freshly arrived asset
  for (const [pIdx, entry] of spreadCache) {
    if (entry === activeSpread) continue;
    const needs = story.pages[pIdx]?.cards.some(c => c.asset === id);
    if (needs && !entry.assetsPresent.has(id)) {
      destroySpreadEntry(pIdx);
    }
  }

  if (busy) return;
  const want = story.pages[page].cards.filter(c => c.asset === id);
  if (want.length && activeSpread && !cards.some(c => c.asset === id)) {
    const before = cards.length;
    addCardsToSpread(activeSpread, want.map(c => storyCard(c)), true);
    activeSpread.assetsPresent.add(id);
    const added = cards.slice(before);
    const seqAtAdd = renderSeq;
    const mood = story.pages[page].mood;
    const addedCast = added.filter(c => c.isCast);
    if (addedCast.length) {
      addedCast.forEach(c => pose(c.card, mood, { animate: false }));
      setTimeout(() => {
        if (seqAtAdd !== renderSeq || busy) return;
        addedCast.forEach(c => startIdleLife(c.card));
        if (activeSpread) activeSpread.idleRunning = true;
      }, 460 * SLOW);
    }
  }
  schedulePrewarm(260);
}

function updateStatus() {
  const ids = Object.keys(assetURL);
  const done = ids.filter(i => sources[i] || failedAssets.has(i)).length;
  if (done < ids.length) showToast(`Cutting paper pieces ${done}/${ids.length}…`);
  else showToast("");
}

// ---------- cards & multi-world stage ----------
function skyLift(assetId, depth, x) {
  const id = String(assetId || "").toLowerCase();
  if (/\bcloud\b/.test(id) && !/castle|palace/.test(id)) return depth <= 0.28 ? 195 : 135;
  if (/\bmoon\b|\bsun\b/.test(id)) return 195;
  if (/\bshooting-star\b/.test(id)) return 190;
  if (/\bstar\b/.test(id) && !/lantern|lamp/.test(id) && depth <= 0.35) return 200 + Math.round((x * 137) % 50);
  if (/\bhot-air-balloon\b|\bballoon\b/.test(id)) return 135;
  if (/\brainbow\b/.test(id)) return 88;
  if (/\balbatross\b/.test(id)) return 150;
  if (/\bsongbird\b/.test(id)) return 112;
  if (/\bfirefly\b/.test(id)) return 92;
  if (/\bbutterfly\b|\bbee\b/.test(id)) return 96;
  if (/\bfairy\b/.test(id) && !/godmother/.test(id)) return 88;
  return 0;
}

function storyCard(c) {
  const [x, y] = place(c.x, c.depth);
  const meta = [...story.cast, ...story.props].find(a => a.id === c.asset);
  const isCast = story.cast.some(a => a.id === c.asset);
  const baseSize = SIZE[meta?.size] || 260;
  const lift = skyLift(c.asset, c.depth, c.x);
  const id = String(c.asset || "").toLowerCase();
  const isSkyCloud = /\bcloud\b/.test(id) && !/castle|palace/.test(id);
  const skyScale = isSkyCloud ? 0.58 : /\bmoon\b/.test(id) ? 0.78 : /\bfirefly\b/.test(id) ? 0.78 : 1;
  const scaleMul = (typeof c.scale === "number" && Number.isFinite(c.scale) && c.scale > 0 ? c.scale : 1) * skyScale;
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
    lift,
    isFloating: lift > 0,
  };
}

function sceneFor(p) {
  const pg = story.pages[p];
  const stage = buildWorldStage(activeWorld.name, pg, story);
  // Avoid double moons when the spread already places its own smiling moon card
  if (pg.cards.some(c => /\bmoon\b/i.test(c.asset))) {
    stage.skyItem = { ...stage.skyItem, omit: /\b(sun|moon|crescent)\b/i };
  }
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
  if (item.omit !== undefined) opts.omit = item.omit;

  const card = paperize(item.src(), opts);
  card.svg.style.setProperty("--pt-px", (1 / (card.scale || 1)).toFixed(3));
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

  slot.style.setProperty("--delay", `${(0.03 + (item.y / 820) * 0.22 + (isCast ? 0.05 : 0)).toFixed(3)}s`);
  slot.style.transform = `translateZ(${(10 + item.y * 0.004).toFixed(3)}px)`;

  const w = card.width, h = card.height;
  const lift = item.lift || 0;
  const jit = item.isBackdrop ? 0 : ((i * 37) % 7 - 3) * 0.35;
  const shadowW = Math.min(w * 0.85, 420);
  const children = [];
  if (!(item.isBackdrop || item.isFloating)) {
    const sh = document.createElement("div");
    sh.className = "shadow";
    sh.style.width = `${shadowW}px`;
    sh.style.left = `${-shadowW / 2}px`;
    const ct = document.createElement("div");
    ct.className = "contact";
    ct.style.width = `${w * 0.68}px`;
    ct.style.left = `${-w * 0.34}px`;
    children.push(sh, ct);
  }
  const cardEl = document.createElement("div");
  cardEl.className = "card";
  cardEl.style.width = `${w}px`;
  cardEl.style.height = `${h + lift}px`;
  cardEl.style.left = `${-w / 2}px`;
  cardEl.style.setProperty("--jit", `${jit}deg`);

  const lifeEl = document.createElement("div");
  lifeEl.className = item.isFloating ? "pt-life pt-float" : "pt-life";
  if (lift) lifeEl.style.height = `${h}px`;
  if (item.isFloating) {
    const floatDur = (5.2 + ((i * 19) % 18) * 0.1).toFixed(1);
    const floatDelay = (-((i * 1.37) % 4.5)).toFixed(2);
    lifeEl.style.setProperty("--float-dur", `${floatDur}s`);
    lifeEl.style.setProperty("--float-delay", `${floatDelay}s`);
  }
  lifeEl.append(card.svg);
  cardEl.append(lifeEl);
  children.push(cardEl);
  slot.replaceChildren(...children);

  if (item.flip) {
    card.svg.style.transform = "scaleX(-1)";
  }
  return { ...item, isCast, card, slot };
}

function addCardsToSpread(entry, items, rise) {
  const start = entry.cards.length;
  const frag = document.createDocumentFragment();
  const pendingSlots = [];
  items.forEach((item, k) => {
    if (!item.src()) return;
    const c = build(item, start + k);
    if (rise) {
      c.slot.classList.add("pending");
      pendingSlots.push(c.slot);
    }
    entry.cards.push(c);
    if (c.isCast) entry.castCards.push(c);
    frag.append(c.slot);
    for (const [a, n, hex] of recolours) if (a === c.asset) applyColour(a, n, hex, [c]);
    if (entry.nightApplied) nightify(c.card, { amount: 1, duration: 0 });
  });
  entry.layerEl.append(frag);
  if (rise) {
    for (let i = start; i < entry.cards.length; i++) attachAll(entry.cards[i]);
  }
  if (pendingSlots.length) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      for (const s of pendingSlots) s.classList.remove("pending");
    }));
  }
}

// ---------- pre-built spread pool & idle pre-warmer ----------
function wantNightForPage(p) {
  const pageTime = story?.pages?.[p]?.time || "day";
  return userNightOverride !== null ? userNightOverride : (pageTime === "night");
}

function stopActiveIdleLife() {
  if (idleLifeTimer) {
    clearTimeout(idleLifeTimer);
    idleLifeTimer = null;
  }
  if (activeSpread && activeSpread.idleRunning) {
    for (const c of activeSpread.castCards) stopIdleLife(c.card);
    activeSpread.idleRunning = false;
  }
}

function scheduleIdleLife(seq, delayMs = 840 * SLOW) {
  if (idleLifeTimer) {
    clearTimeout(idleLifeTimer);
    idleLifeTimer = null;
  }
  idleLifeTimer = setTimeout(() => {
    idleLifeTimer = null;
    if (seq !== renderSeq || busy || !activeSpread || cover?.isAtEnd() || book.classList.contains("pt-closed")) return;
    for (const c of activeSpread.castCards) startIdleLife(c.card);
    activeSpread.idleRunning = true;
  }, delayMs);
}

function parkInactiveEntry(entry) {
  if (!entry || entry === activeSpread) return;
  entry.layerEl.classList.remove("is-active");
  if (entry.layerEl.isConnected) entry.layerEl.remove();
}

function cancelPrewarm() {
  if (prewarmTimer) {
    clearTimeout(prewarmTimer);
    prewarmTimer = null;
  }
  if (prewarmIdleId !== null && typeof cancelIdleCallback === "function") {
    cancelIdleCallback(prewarmIdleId);
    prewarmIdleId = null;
  }
}

function destroySpreadEntry(p) {
  const entry = spreadCache.get(p);
  if (!entry) return;
  for (const c of entry.cards) stopIdleLife(c.card);
  entry.layerEl.remove();
  spreadCache.delete(p);
  if (activeSpread === entry) {
    activeSpread = null;
    cards = [];
  }
}

function clearSpreadCache() {
  cancelPrewarm();
  stopActiveIdleLife();
  for (const entry of spreadCache.values()) {
    for (const c of entry.cards) stopIdleLife(c.card);
    entry.layerEl.remove();
  }
  spreadCache.clear();
  activeSpread = null;
  cards = [];
  recolourGen = 0;
  accGen = 0;
  lastAtmoKey = "";
}

function buildSpreadEntry(p) {
  const pg = story.pages[p];
  const layerEl = document.createElement("div");
  layerEl.className = "pt-spread-layer";
  layerEl.dataset.page = String(p);

  const items = sceneFor(p);
  const spreadCards = [];
  const castCards = [];
  const assetsPresent = new Set();
  const frag = document.createDocumentFragment();
  const wantNight = wantNightForPage(p);

  for (let k = 0; k < items.length; k++) {
    const item = items[k];
    if (!item.src()) continue;
    const c = build(item, k);
    spreadCards.push(c);
    if (c.isCast) castCards.push(c);
    if (item.asset && !item.flat && item.asset !== "hills" && item.asset !== "midridge") {
      assetsPresent.add(item.asset);
    }
    for (const [a, n, hex] of recolours) if (a === c.asset) applyColour(a, n, hex, [c]);
    if (wantNight) nightify(c.card, { amount: 1, duration: 0 });
    frag.append(c.slot);
  }
  layerEl.append(frag);

  const entry = {
    page: p,
    layerEl,
    cards: spreadCards,
    castCards,
    nightApplied: wantNight,
    mood: pg.mood,
    posedIdx: 0,
    posed: castCards.length === 0,
    idleRunning: false,
    recolourGen,
    accGen: -1, // accessories synced once attached so getBBox() is valid
    assetsPresent,
    builtBookGen: bookGen,
  };
  spreadCache.set(p, entry);
  return entry;
}

function poseRemainingCast(entry) {
  if (entry.posed) return;
  for (let i = entry.posedIdx; i < entry.castCards.length; i++) {
    pose(entry.castCards[i].card, entry.mood, { animate: false });
  }
  entry.posedIdx = entry.castCards.length;
  entry.posed = true;
}

function syncSpreadNight(entry, wantNight) {
  if (!entry || entry.nightApplied === wantNight) return;
  const amount = wantNight ? 1 : 0;
  for (const c of entry.cards) {
    nightify(c.card, { amount, duration: 0 });
  }
  entry.nightApplied = wantNight;
}

function syncSpreadAccessories(entry) {
  if (!entry || entry.accGen === accGen) return;
  if (accessories.length === 0 && entry.accGen === -1) {
    entry.accGen = accGen;
    return;
  }
  for (const c of entry.cards) {
    const wanted = accessories.filter(a => a.asset === c.asset);
    const wantedKinds = new Set(wanted.map(a => a.kind));
    const existing = [...c.card.svg.querySelectorAll("g.accessory-pose")];
    const existingKinds = new Set();
    for (const g of existing) {
      const k = g.dataset.accessory;
      if (!wantedKinds.has(k)) detach(c.card, k);
      else existingKinds.add(k);
    }
    let attachedNew = false;
    for (const acc of wanted) {
      if (!existingKinds.has(acc.kind)) {
        attach(c.card, acc.anchor, acc.svg, { kind: acc.kind, scale: ACC_SCALE });
        attachedNew = true;
      }
    }
    if (attachedNew) {
      for (const [a, n, hex] of recolours) {
        if (a === c.asset) applyColour(a, n, hex, [c]);
      }
      if (entry.nightApplied) nightify(c.card, { amount: 1, duration: 0 });
    }
  }
  entry.accGen = accGen;
}

function syncSpreadRecolours(entry) {
  if (!entry || entry.recolourGen === recolourGen) return;
  for (const c of entry.cards) {
    const customParts = c.card.svg.querySelectorAll('.part[data-custom="1"]');
    let cardTouched = false;
    if (customParts.length) {
      const blend = c.blend ?? 0.5;
      for (const g of customParts) {
        delete g.dataset.custom;
        for (const s of g.children) {
          if (s.classList.contains("paper-backing-hole")) continue;
          const orig = s.dataset.orig;
          if (!orig || orig === "none" || !HEX_RE.test(orig)) continue;
          const col = blend > 0 ? harmonise(orig, activePalette, blend) : orig;
          s.setAttribute("fill", col);
          if (s.dataset.seam) s.style.setProperty("--seam-fill", col);
          delete s.dataset.dayFill;
          delete s.dataset.nightFill;
          delete s.dataset.nightApplied;
        }
      }
      cardTouched = true;
    }
    for (const [a, n, hex] of recolours) {
      if (a === c.asset) {
        applyColour(a, n, hex, [c]);
        cardTouched = true;
      }
    }
    if (cardTouched && entry.nightApplied) {
      nightify(c.card, { amount: 1, duration: 0 });
    }
  }
  entry.recolourGen = recolourGen;
}

function ensureSpread(p) {
  let entry = spreadCache.get(p);
  if (entry) {
    const hasNewlyReady = story.pages[p].cards.some(c => sources[c.asset] && !entry.assetsPresent.has(c.asset));
    if (hasNewlyReady) {
      destroySpreadEntry(p);
      entry = null;
    }
  }
  if (!entry) {
    entry = buildSpreadEntry(p);
  }
  return entry;
}

function pageAssetsReady(p) {
  const pg = story?.pages?.[p];
  if (!pg) return false;
  return pg.cards.every(c => Boolean(sources[c.asset]) || failedAssets.has(c.asset));
}

function nextPrewarmTarget() {
  if (!story) return null;
  const n = story.pages.length;
  // Priority: next page forward first, then remaining forward, then backward
  const order = [];
  for (let p = page + 1; p < n; p++) order.push(p);
  for (let p = page - 1; p >= 0; p--) order.push(p);
  for (const p of order) {
    const entry = spreadCache.get(p);
    if (!entry) {
      if (pageAssetsReady(p)) return { kind: "build", p };
    } else if (!entry.posed) {
      return { kind: "pose", entry };
    }
  }
  return null;
}

function schedulePrewarm(delayMs = 150) {
  if (!story || busy) return;
  if (prewarmTimer || prewarmIdleId !== null) return;
  const myGen = bookGen;
  prewarmTimer = setTimeout(() => {
    prewarmTimer = null;
    if (myGen !== bookGen || busy || !story) return;
    const runSlice = () => {
      prewarmIdleId = null;
      if (myGen !== bookGen || busy || !story) return;
      const job = nextPrewarmTarget();
      if (!job) return;
      if (job.kind === "build") {
        // Build spread 100% off-DOM so live Page 1 never sees DOM churn during pre-warming
        const entry = buildSpreadEntry(job.p);
        schedulePrewarm(entry.posed ? 120 : 35);
      } else if (job.kind === "pose") {
        const entry = job.entry;
        if (entry !== activeSpread && spreadCache.get(entry.page) === entry) {
          const c = entry.castCards[entry.posedIdx];
          if (c) pose(c.card, entry.mood, { animate: false });
          entry.posedIdx++;
          if (entry.posedIdx >= entry.castCards.length) {
            entry.posed = true;
            schedulePrewarm(120);
          } else {
            schedulePrewarm(25);
          }
        } else {
          schedulePrewarm(50);
        }
      }
    };
    if (typeof requestIdleCallback === "function") {
      prewarmIdleId = requestIdleCallback(runSlice, { timeout: 220 });
    } else {
      runSlice();
    }
  }, delayMs);
}

// ---------- typography & page rendering ----------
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
    const b = document.createElement("b");
    b.textContent = `Plate ${roman(p + 1)}`;
    $("plate").replaceChildren(b, document.createTextNode(story.title || ""));
    $("folioR").textContent = 2 * p + 3;
  }
}

function populateSide(container, side, p) {
  if (side === "left") {
    const str = textOverride[p] || story.pages[p].text || "";
    const titleEl = document.createElement("div");
    titleEl.className = "title-line";
    titleEl.textContent = p === 0 ? (story.title || "") : "";
    const textEl = document.createElement("p");
    textEl.className = `text${str.length > 165 ? " long" : ""}${str.length > 220 ? " very-long" : ""}`;
    textEl.textContent = str;
    const folioEl = document.createElement("div");
    folioEl.className = "folio";
    folioEl.style.left = "68px";
    folioEl.textContent = String(2 * p + 2);
    container.replaceChildren(titleEl, textEl, folioEl);
    return;
  }
  const plateEl = document.createElement("div");
  plateEl.className = "plate";
  const b = document.createElement("b");
  b.textContent = `Plate ${roman(p + 1)}`;
  plateEl.append(b, document.createTextNode(story.title || ""));
  const folioEl = document.createElement("div");
  folioEl.className = "folio";
  folioEl.style.right = "68px";
  folioEl.textContent = String(2 * p + 3);
  container.replaceChildren(plateEl, folioEl);
}

function buildPageDots() {
  const dotsEl = $("dots");
  const btns = story.pages.map((_, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.page = String(i);
    b.setAttribute("aria-label", `Go to page ${i + 1}`);
    return b;
  });
  dotsEl.replaceChildren(...btns);
  dotButtons = btns;
}

function syncPageChrome(p) {
  $("prev").disabled = p === 0;
  $("next").disabled = false;
  $("folioCounter").textContent = `${p + 1} / ${story.pages.length}`;
  for (let i = 0; i < dotButtons.length; i++) {
    dotButtons[i].classList.toggle("on", i === p);
  }
}

function snapThemeWithoutTransition(fn) {
  ++themeTransSeq;
  // Keep pt-no-theme-trans active across page turns so removing it never causes a mid-flip :root recalc;
  // manual Lantern clicks (duration > 0) explicitly remove it to keep smooth 540ms crossfades.
  document.documentElement.classList.add("pt-no-theme-trans");
  return fn();
}

function syncAtmosphere(pg, wantNight) {
  const pageTime = pg?.time || "day";
  const coverColor = story?.coverColor || "";
  const key = `${activeWorld.name}|${wantNight ? 1 : 0}|${pageTime}|${coverColor}`;
  if (key === lastAtmoKey) return false;
  lastAtmoKey = key;
  updateAtmosphere(book, activeWorld.name, {
    night: wantNight,
    time: pageTime,
    coverColor: coverColor || null,
  });
  return true;
}

async function applyPageAtmosphere(pg, { instant = false, skipCards = false } = {}) {
  const pageTime = pg?.time || "day";
  const wantNight = userNightOverride !== null ? userNightOverride : (pageTime === "night");
  const nightChanged = wantNight !== night;
  const coverColor = story?.coverColor || "";
  const key = `${activeWorld.name}|${wantNight ? 1 : 0}|${pageTime}|${coverColor}`;
  const atmoChanged = key !== lastAtmoKey;

  if (!atmoChanged && !nightChanged) {
    syncLanternButton();
    return;
  }

  const run = () => {
    if (atmoChanged) {
      lastAtmoKey = key;
      updateAtmosphere(book, activeWorld.name, {
        night: wantNight,
        time: pageTime,
        coverColor: coverColor || null,
      });
    }
    if (nightChanged) {
      night = wantNight;
      syncLanternButton();
      return setNightMode(book, skipCards ? [] : cards, wantNight, { duration: instant ? 0 : 520 });
    }
    syncLanternButton();
    return null;
  };

  if (instant) {
    const p = snapThemeWithoutTransition(run);
    if (p) await p;
  } else {
    ++themeTransSeq;
    document.documentElement.classList.remove("pt-no-theme-trans");
    const p = run();
    if (p) await p;
  }
}

async function activateSpread(p, { content = true, startIdle = true, seq = null } = {}) {
  const activeSeq = seq ?? ++renderSeq;
  vectorMagic?.hideInspector();
  partDialogue?.hide();
  stopActiveIdleLife();

  const pg = story.pages[p];
  const wantNight = wantNightForPage(p);
  const prevSpread = activeSpread;
  const entry = ensureSpread(p);

  // Park previous spread before activating the new spread
  if (prevSpread && prevSpread !== entry) {
    activeSpread = null;
    parkInactiveEntry(prevSpread);
  }

  // Attach & reveal active spread layer (cards remain flat/opacity:0 until .up is added)
  if (!entry.layerEl.isConnected) {
    book.append(entry.layerEl);
  }
  entry.layerEl.classList.add("is-active");
  activeSpread = entry;
  cards = entry.cards;

  // Ensure initial static mood pose, night state, accessories, and recolours are 100% synced BEFORE rise
  poseRemainingCast(entry);
  syncSpreadNight(entry, wantNight);
  syncSpreadAccessories(entry);
  syncSpreadRecolours(entry);

  if (content) {
    setSide("left", p);
    setSide("right", p);
  }
  track("page_view", { part: pg.mood, value: String(p + 1) });
  syncPageChrome(p);

  await applyPageAtmosphere(pg, { instant: true, skipCards: true });

  if (startIdle) {
    scheduleIdleLife(activeSeq, 840 * SLOW);
  }

  if (reading) {
    track("narrate", { part: pg.mood, value: `page ${p + 1}` });
    playNarration(textOverride[p] || pg.text, pg.mood).catch(() => {});
  }
}

async function renderPage(p, opts = {}) {
  return activateSpread(p, opts);
}

async function turnTo(targetPage) {
  if (busy || !story) return;
  if (cover?.isAtEnd()) cover.hideEnd();
  const to = Math.max(0, Math.min(story.pages.length - 1, targetPage));
  if (to === page) return;
  const dir = to > page ? 1 : -1;
  busy = true;
  const seq = ++renderSeq;
  cancelPrewarm();
  stopActiveIdleLife();
  vectorMagic?.hideInspector();
  partDialogue?.hide();
  if (!reading) stopNarration();
  picker.classList.remove("open");
  closeDressup();
  book.classList.add("folding");
  book.classList.remove("up");
  await wait(175 * SLOW);
  if (seq !== renderSeq) return;

  const leaf = dir > 0 ? $("leafNext") : $("leafPrev");
  const from = dir > 0 ? "right" : "left";
  const land = dir > 0 ? "left" : "right";
  const prevPage = page;
  populateSide(leaf.querySelector(".front"), from, prevPage);
  populateSide(leaf.querySelector(".back"), land, to);
  setSide(from, to);

  // Swap pre-built spread BEFORE the leaf starts turning so the entire 460ms flip is 100% GPU-only
  page = to;
  await activateSpread(page, { content: false, startIdle: false, seq });
  if (seq !== renderSeq) return;

  leaf.classList.add("go");
  sfx.flip();
  await wait(460 * SLOW);
  if (seq !== renderSeq) return;

  setSide(land, page);
  leaf.classList.remove("go");
  book.classList.remove("folding");
  requestAnimationFrame(() => {
    if (seq !== renderSeq) return;
    book.classList.add("up");
    popSounds();
  });
  busy = false;
  scheduleIdleLife(seq, 840 * SLOW);
  schedulePrewarm(920);
}

async function turn(dir) {
  if (busy || !story) return;
  if (cover?.isAtEnd()) {
    if (dir < 0) {
      sfx.flip();
      cover.hideEnd();
      scheduleIdleLife(renderSeq, 350 * SLOW);
    }
    return;
  }
  if (dir > 0 && page === story.pages.length - 1 && cover) {
    sfx.flip();
    partDialogue?.hide();
    stopActiveIdleLife();
    const endHero =
      cards.find(c => c.asset === story.cast[0]?.id)?.card.svg ||
      cards.find(c => story.cast.some(a => a.id === c.asset))?.card.svg;
    cover.showEnd({
      title: story.title,
      heroEl: endHero,
    });
    return;
  }
  const to = page + dir;
  if (to < 0 || to >= story.pages.length) return;
  await turnTo(to);
}

// ---------- tap a part: wiggle + live spectrum CIE-Lab painter ----------
const sameThing = (part, name) => part === name || part.startsWith(name + " ");
const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

function recordRecolour(asset, name, hex) {
  for (let i = recolours.length - 1; i >= 0; i--) {
    if (recolours[i][0] === asset && recolours[i][1] === name) {
      recolours.splice(i, 1);
    }
  }
  recolours.push([asset, name, hex]);
  recolourGen++;
  if (activeSpread) activeSpread.recolourGen = recolourGen;
}

function hasCustomRecolour(asset, name) {
  return recolours.some(([a, p]) => a === asset && (p === name || sameThing(p, name) || sameThing(name, p)));
}

function getCustomRecolourHex(asset, name) {
  for (let i = recolours.length - 1; i >= 0; i--) {
    const [a, p, hex] = recolours[i];
    if (a === asset && (p === name || sameThing(p, name) || sameThing(name, p))) return hex;
  }
  return null;
}

function applyColour(asset, name, hex, among = cards) {
  const els = among
    .filter(c => c.asset === asset)
    .flatMap(c => [...c.card.svg.querySelectorAll(".part")].filter(g => sameThing(g.dataset.part, name)));
  const shapes = els.flatMap(g =>
    [...g.children].filter(ch => {
      if (ch.classList.contains("paper-backing-hole")) return false;
      const ref = ch.dataset.orig || ch.getAttribute("fill");
      return ref && ref !== "none" && HEX_RE.test(ref);
    })
  );
  if (!shapes.length) return;
  // Derive lightness offsets from original fills so continuous 60 FPS spectrum dragging
  // never flattens or compresses highlights and shadows.
  const Ls = shapes.map(s => {
    if (!s.dataset.orig) s.dataset.orig = s.getAttribute("fill");
    return hexToLab(s.dataset.orig);
  });
  const meanL = Ls.reduce((a, l) => a + l[0], 0) / Ls.length;
  const t = hexToLab(hex);
  shapes.forEach((s, k) => {
    const L = Math.max(4, Math.min(96, t[0] + (Ls[k][0] - meanL) * 0.8));
    const col = labToHex([L, t[1], t[2]]);
    s.setAttribute("fill", col);
    if (s.dataset.seam) s.style.setProperty("--seam-fill", col);
    delete s.dataset.dayFill;
    delete s.dataset.nightFill;
    delete s.dataset.nightApplied;
  });
  els.forEach(g => { g.dataset.custom = "1"; });
}

function resetPartColour(asset, name) {
  let removed = false;
  let resetScope = name;
  for (let i = recolours.length - 1; i >= 0; i--) {
    if (recolours[i][0] === asset && (recolours[i][1] === name || sameThing(recolours[i][1], name))) {
      recolours.splice(i, 1);
      removed = true;
    }
  }
  if (!removed) {
    for (let i = recolours.length - 1; i >= 0; i--) {
      if (recolours[i][0] === asset && sameThing(name, recolours[i][1])) {
        resetScope = recolours[i][1];
        recolours.splice(i, 1);
        removed = true;
      }
    }
  }
  const matchedCards = cards.filter(c => c.asset === asset);
  for (const c of matchedCards) {
    const blend = c.blend ?? 0.5;
    const els = [...c.card.svg.querySelectorAll(".part")].filter(g => sameThing(g.dataset.part, resetScope));
    for (const g of els) {
      delete g.dataset.custom;
      for (const s of g.children) {
        if (s.classList.contains("paper-backing-hole")) continue;
        const orig = s.dataset.orig;
        if (!orig || orig === "none" || !HEX_RE.test(orig)) continue;
        const col = blend > 0 ? harmonise(orig, activePalette, blend) : orig;
        s.setAttribute("fill", col);
        if (s.dataset.seam) s.style.setProperty("--seam-fill", col);
        delete s.dataset.dayFill;
        delete s.dataset.nightFill;
        delete s.dataset.nightApplied;
      }
    }
    for (const [a, n, hex] of recolours) {
      if (a === asset) applyColour(a, n, hex, [c]);
    }
    if (night) nightify(c.card, { duration: 0 });
  }
  recolourGen++;
  if (activeSpread) activeSpread.recolourGen = recolourGen;
  return removed;
}

function wiggle(g) {
  const c = cards.find(c => c.card.svg.contains(g));
  if (c) partReact(c.card, g);
}

function wigglePartGroup(asset, partName) {
  cards
    .filter(x => x.asset === asset)
    .forEach(x => x.card.svg.querySelectorAll(".part").forEach(p => sameThing(p.dataset.part, partName) && wiggle(p)));
}

const picker = $("picker");
const vectorMagic = initVectorMagic({
  book,
  getCards: () => cards,
  getStory: () => story,
  isModalOpen: () =>
    picker.classList.contains("open") ||
    $("dressupPop").classList.contains("open") ||
    $("studioModal").classList.contains("open"),
  isBusy: () => busy,
  getTipHint: () => (paintMode ? "Tap to paint" : "Tap to poke"),
});

function setPaintMode(on, { announce = true } = {}) {
  paintMode = Boolean(on);
  const btn = $("paintMode");
  if (btn) {
    btn.classList.toggle("on", paintMode);
    btn.setAttribute("aria-pressed", String(paintMode));
  }
  if (paintMode) {
    partDialogue?.hide();
    closeDressup();
    if (announce) showToast("Paint mode — tap any part to repaint", 2000);
  } else {
    picker.classList.remove("open");
    if (announce) showToast("Story play mode — tap parts to make characters react", 2000);
  }
}

$("paintMode")?.addEventListener("click", e => {
  e.stopPropagation();
  sfx.tap("button");
  setPaintMode(!paintMode);
});

const partDialogue = initPartDialogue({
  getStory: () => story,
  onRequestPaint: ({ cardItem, partEl, partName }) => {
    openColorPicker(cardItem, partEl, partName);
  },
});

function openColorPicker(c, g, partName) {
  partDialogue.hide();
  const assetLabel = formatAssetName(c.asset, story);
  const partLabel = formatPartName(partName);
  const curHex = getPartDisplayColor(g);
  const hasReset = hasCustomRecolour(c.asset, partName);
  const swatches = activeWorld.swatches || WORLDS.forest.swatches;

  const h4 = document.createElement("h4");
  const titleSpan = document.createElement("span");
  titleSpan.className = "picker-title";
  const strong = document.createElement("strong");
  strong.textContent = assetLabel;
  const sep = document.createElement("span");
  sep.className = "picker-sep";
  sep.textContent = " · ";
  titleSpan.append(strong, sep, document.createTextNode(partLabel));

  const hintSmall = document.createElement("small");
  hintSmall.className = "picker-hint";
  hintSmall.hidden = hasReset;
  hintSmall.textContent = "Repaint";

  const resetEl = document.createElement("button");
  resetEl.type = "button";
  resetEl.className = "picker-reset";
  resetEl.id = "pickerReset";
  resetEl.hidden = !hasReset;
  resetEl.textContent = "Reset";
  h4.append(titleSpan, hintSmall, resetEl);

  const swWrap = document.createElement("div");
  swWrap.className = "picker-swatches";
  for (const s of swatches) {
    const sw = document.createElement("span");
    sw.className = s.toLowerCase() === curHex ? "sw active" : "sw";
    sw.dataset.c = s;
    sw.style.background = s;
    sw.title = s;
    swWrap.append(sw);
  }

  const customRow = document.createElement("div");
  customRow.className = "picker-custom-row";
  const customLabel = document.createElement("label");
  customLabel.className = "sw sw-custom";
  customLabel.style.setProperty("--custom-col", curHex);
  customLabel.title = "Pick any colour";
  const colorInput = document.createElement("input");
  colorInput.type = "color";
  colorInput.id = "pickerCustom";
  colorInput.value = curHex;
  colorInput.setAttribute("aria-label", `Custom colour for ${assetLabel} ${partLabel}`);
  customLabel.append(colorInput);

  const metaLabel = document.createElement("label");
  metaLabel.className = "picker-custom-meta";
  metaLabel.htmlFor = "pickerCustom";
  const bSpec = document.createElement("b");
  bSpec.textContent = "Spectrum";
  const smPres = document.createElement("small");
  smPres.textContent = "Preserves shading";
  metaLabel.append(bSpec, smPres);

  const hexCode = document.createElement("code");
  hexCode.className = "picker-hex";
  hexCode.id = "pickerHex";
  hexCode.textContent = curHex;

  customRow.append(customLabel, metaLabel, hexCode);
  picker.replaceChildren(h4, swWrap, customRow);

  const r = c.card.svg.getBoundingClientRect();
  const right = r.right + 266 < innerWidth;
  picker.style.left = (right ? r.right + 14 : Math.max(12, r.left - 262)) + "px";
  picker.style.top = Math.max(66, Math.min(r.top - 20, innerHeight - 252)) + "px";
  picker.classList.remove("open");
  void picker.offsetWidth;
  picker.classList.add("open");

  const resetBtn = picker.querySelector("#pickerReset");
  const hintEl = picker.querySelector(".picker-hint");
  const customInput = picker.querySelector("#pickerCustom");
  const customWrap = picker.querySelector(".sw-custom");
  const hexOut = picker.querySelector("#pickerHex");

  const syncPickerUI = (hex, showReset) => {
    const low = String(hex || "").toLowerCase();
    if (customWrap) customWrap.style.setProperty("--custom-col", low);
    if (hexOut) hexOut.textContent = low;
    if (customInput && customInput.value.toLowerCase() !== low && HEX_RE.test(low)) {
      customInput.value = low;
    }
    if (resetBtn) resetBtn.hidden = !showReset;
    if (hintEl) hintEl.hidden = showReset;
    picker.querySelectorAll(".sw[data-c]").forEach(sw => {
      sw.classList.toggle("active", sw.dataset.c.toLowerCase() === low);
    });
  };

  const speakPartLine = (line, mood = "calm") => {
    if (!line || reading || isMuted()) return;
    playNarration(line, mood).catch(() => {});
  };

  const reactToRecolor = hex => {
    const reaction = getRecolorLine({ assetId: c.asset, partName, hex, isCast: c.isCast });
    partDialogue.show({
      cardItem: c,
      partEl: g,
      partName,
      line: reaction,
      colorHex: hex,
      showPaintButton: false,
      holdMs: 2600,
    });
    speakPartLine(reaction, "happy");
  };

  if (customInput) {
    customInput.addEventListener("input", () => {
      const hex = customInput.value;
      applyColour(c.asset, partName, hex);
      recordRecolour(c.asset, partName, hex);
      syncPickerUI(hex, true);
    });
    customInput.addEventListener("change", () => {
      const hex = customInput.value;
      recordRecolour(c.asset, partName, hex);
      applyColour(c.asset, partName, hex);
      syncPickerUI(hex, true);
      track("recolor", { asset: c.asset, part: partName, value: hex });
      sfx.paint();
      wigglePartGroup(c.asset, partName);
      reactToRecolor(hex);
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener("click", ev => {
      ev.stopPropagation();
      resetPartColour(c.asset, partName);
      const restoredHex = getPartDisplayColor(g);
      syncPickerUI(restoredHex, false);
      track("recolor", { asset: c.asset, part: partName, value: "reset" });
      sfx.tap(partName);
      wigglePartGroup(c.asset, partName);
    });
  }

  picker.onclick = ev => {
    const sw = ev.target.closest(".sw[data-c]");
    const hex = sw?.dataset.c;
    if (!hex) return;
    recordRecolour(c.asset, partName, hex);
    applyColour(c.asset, partName, hex);
    track("recolor", { asset: c.asset, part: partName, value: hex });
    sfx.paint();
    wigglePartGroup(c.asset, partName);
    picker.classList.remove("open");
    reactToRecolor(hex);
  };
}

book.addEventListener("click", e => {
  const g = e.target.closest(".part");
  if (!g) {
    if (!e.target.closest(".slot:not(.flat)") && !picker.classList.contains("open")) {
      partDialogue.hide();
      turn(e.clientX < innerWidth / 2 ? -1 : 1);
    }
    return;
  }
  e.stopPropagation();
  vectorMagic.hideInspector();
  closeDressup();
  const c = cards.find(c => c.card.svg.contains(g));
  if (!c) return;
  const partName = g.dataset.part || "part";
  wiggle(g);
  sfx.tap(partName);

  if (paintMode) {
    openColorPicker(c, g, partName);
    return;
  }

  picker.classList.remove("open");
  const customHex = getCustomRecolourHex(c.asset, partName);
  const mood = story?.pages?.[page]?.mood || "calm";
  const line = getPartLine({ assetId: c.asset, partName, mood, customHex, isCast: c.isCast });
  partDialogue.show({
    cardItem: c,
    partEl: g,
    partName,
    line,
    colorHex: getPartDisplayColor(g),
    showPaintButton: true,
  });
  if (!reading && !isMuted()) {
    playNarration(line, mood).catch(() => {});
  }
  track("part_dialogue", { asset: c.asset, part: partName, value: mood });
});

document.addEventListener("click", e => {
  if (!picker.contains(e.target) && !e.target.closest(".part")) picker.classList.remove("open");
  if (!partDialogue.contains(e.target) && !e.target.closest(".part")) partDialogue.hide();
  if (!$("dressupPop").contains(e.target) && !$("dressup").contains(e.target)) closeDressup();
});

addEventListener("keydown", e => {
  if (e.key === "Escape") {
    closeStudio();
    closeDressup();
    picker.classList.remove("open");
    partDialogue.hide();
    vectorMagic.hideInspector();
    if (paintMode) setPaintMode(false, { announce: false });
    return;
  }
  if (
    e.target.tagName === "INPUT" ||
    e.target.tagName === "TEXTAREA" ||
    e.target.tagName === "SELECT" ||
    $("studioModal").classList.contains("open")
  ) return;
  if (e.key === "ArrowRight") turn(1);
  if (e.key === "ArrowLeft") turn(-1);
  if ((e.key === "p" || e.key === "P") && !e.metaKey && !e.ctrlKey && !e.altKey) {
    sfx.tap("button");
    setPaintMode(!paintMode);
  }
});

$("next").onclick = () => turn(1);
$("prev").onclick = () => turn(-1);
$("dots").addEventListener("click", e => {
  const btn = e.target.closest("button[data-page]");
  if (!btn) return;
  turnTo(Number(btn.dataset.page));
});

// Clean viewport fit so the open spread sits generously above the slim bottom bar with clear room for side arrows
const fit = () => {
  const scale = Math.min((innerWidth - 216) / 1380, (innerHeight - 165) / 900, 1.06);
  book.style.setProperty("--fit", Math.max(0.45, scale).toFixed(4));
};
addEventListener("resize", fit);
fit();

// ---------- Night mode toggle ----------
const MOON_SVG = `<path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z"/>`;
const SUN_SVG = `<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.3M12 19.2v2.3M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.3M19.2 12h2.3M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/>`;

function syncLanternButton() {
  const btn = $("lantern");
  const icon = $("lanternIcon");
  if (!btn || !icon) return;
  btn.classList.toggle("lantern-on", night);
  btn.title = night ? "Switch to daylight" : "Switch to night mode";
  btn.setAttribute("aria-pressed", String(night));
  icon.innerHTML = night ? SUN_SVG : MOON_SVG;
}

async function applyNight(on, { silent = false, duration = 540 } = {}) {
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
  const pg = story?.pages?.[page];
  const run = () => {
    syncAtmosphere(pg, night);
    return setNightMode(book, cards, night, { duration });
  };
  if (duration <= 0) {
    await snapThemeWithoutTransition(run);
  } else {
    ++themeTransSeq;
    document.documentElement.classList.remove("pt-no-theme-trans");
    await run();
  }
  if (activeSpread) activeSpread.nightApplied = night;
}

async function setNight(on) {
  userNightOverride = Boolean(on);
  await applyNight(userNightOverride, { silent: false, duration: 540 });
}

$("lantern").onclick = () => setNight(!night);

// ---------- Dress-Up popover & accessories ----------
const HEADWEAR = new Set(["crown", "hat"]);
const accessorySvgCache = new Map();
async function loadAccessorySvg(kind) {
  if (!accessorySvgCache.has(kind)) {
    accessorySvgCache.set(kind, getText(`../night/accessories/${kind}.svg`));
  }
  return accessorySvgCache.get(kind);
}
// Prefetch all 3 wearable SVGs in the background so dress-up clicks are 0 ms instant
["crown", "hat", "flower"].forEach(k => loadAccessorySvg(k).catch(() => {}));

function syncDressupUI() {
  if (!story) return;
  const cast = story.cast || [];
  if (!dressupTarget || !cast.some(c => c.id === dressupTarget)) {
    const onPage = cast.find(c => cards.some(card => card.asset === c.id));
    dressupTarget = onPage?.id || cast[0]?.id || null;
  }
  const whoEl = $("dressupWho");
  if (cast.length > 1) {
    whoEl.style.display = "flex";
    const chips = cast.map(c => {
      const hasAcc = accessories.some(a => a.asset === c.id);
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pt-who-chip${c.id === dressupTarget ? " on" : ""}${hasAcc ? " has-acc" : ""}`;
      b.dataset.who = c.id;
      const sp = document.createElement("span");
      sp.textContent = c.id.replace(/-/g, " ");
      const dot = document.createElement("i");
      dot.setAttribute("aria-hidden", "true");
      b.append(sp, dot);
      return b;
    });
    whoEl.replaceChildren(...chips);
  } else {
    whoEl.style.display = "none";
    whoEl.replaceChildren();
  }
  const targetHasAny = accessories.some(a => a.asset === dressupTarget);
  const clearBtn = $("dressupClear");
  if (clearBtn) clearBtn.hidden = !targetHasAny;

  $("dressupPop").querySelectorAll(".pt-acc-btn").forEach(btn => {
    const kind = btn.dataset.acc;
    const worn = accessories.some(a => a.asset === dressupTarget && a.kind === kind);
    btn.classList.toggle("worn", worn);
    btn.setAttribute("aria-pressed", String(worn));
  });
  $("dressup").classList.toggle("has-acc", accessories.length > 0);
}

function closeDressup() {
  $("dressupPop").classList.remove("open");
  $("dressup").classList.remove("on");
}

$("dressup").onclick = e => {
  e.stopPropagation();
  vectorMagic.hideInspector();
  partDialogue.hide();
  picker.classList.remove("open");
  const pop = $("dressupPop");
  const willOpen = !pop.classList.contains("open");
  if (willOpen) {
    const cast = story?.cast || [];
    if (dressupTarget && !cards.some(c => c.asset === dressupTarget)) {
      const visible = cast.find(c => cards.some(card => card.asset === c.id));
      if (visible) dressupTarget = visible.id;
    }
    syncDressupUI();
    pop.classList.add("open");
    $("dressup").classList.add("on");
    sfx.tap("button");
  } else {
    closeDressup();
  }
};

$("dressupPop").addEventListener("click", e => e.stopPropagation());

$("dressupClose").onclick = () => closeDressup();

$("dressupClear").onclick = () => {
  const target = dressupTarget || story?.cast?.[0]?.id;
  if (!target) return;
  removeAccessory(target);
  syncDressupUI();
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
    await toggleAccessory(target, kind);
    syncDressupUI();
  };
});

function attachAll(c) {
  for (const acc of accessories) {
    if (acc.asset === c.asset && !c.card.svg.querySelector(`[data-accessory="${acc.kind}"]`)) {
      attach(c.card, acc.anchor, acc.svg, { kind: acc.kind, scale: ACC_SCALE });
    }
  }
}

function removeAccessory(asset, kind = null) {
  let removed = false;
  for (let i = accessories.length - 1; i >= 0; i--) {
    if (accessories[i].asset === asset && (!kind || accessories[i].kind === kind)) {
      accessories.splice(i, 1);
      removed = true;
    }
  }
  if (!removed) return false;
  cards
    .filter(c => c.asset === asset)
    .forEach(c => detach(c.card, kind || undefined));
  accGen++;
  if (activeSpread) activeSpread.accGen = accGen;
  sfx.tap("button");
  syncDressupUI();
  return true;
}

async function toggleAccessory(asset, kind = "crown") {
  if (!["crown", "hat", "flower"].includes(kind)) return;
  if (accessories.some(a => a.asset === asset && a.kind === kind)) {
    removeAccessory(asset, kind);
    return;
  }
  // Swap mutually-exclusive headwear (crown <-> hat) cleanly so they never collide on the same head
  if (HEADWEAR.has(kind)) {
    for (const other of HEADWEAR) {
      if (other !== kind && accessories.some(a => a.asset === asset && a.kind === other)) {
        removeAccessory(asset, other);
      }
    }
  }
  await giveAccessory(asset, "head", kind);
}

const MALE_CAST_RE = /\b(?:little-prince|prince|pinocchio|geppetto|peter-pan|jack|wolf|reindeer|snowman|white-rabbit|cheshire-cat|cricket|frog|giant|grey-duckling|bramble|boy|king|knight)\b/i;
const FEMALE_CAST_RE = /\b(?:alice|red-hood|cinderella|snow-queen|queen|princess|fairy|fairy-godmother|blue-fairy|mermaid|pip|lulu|girl)\b/i;
function inferPronoun(asset, castMember) {
  if (castMember?.pronoun) return castMember.pronoun;
  const text = `${asset || ""} ${castMember?.prompt || ""}`;
  if (FEMALE_CAST_RE.test(text)) return "her";
  if (MALE_CAST_RE.test(text)) return "his";
  return "their";
}

async function giveAccessory(asset, anchor = "head", kind = "crown") {
  if (!["crown", "hat", "flower"].includes(kind) || accessories.some(a => a.asset === asset && a.kind === kind)) return;
  const pageAtCall = page;
  const seqAtCall = renderSeq;
  const svg = await loadAccessorySvg(kind);
  if (accessories.some(a => a.asset === asset && a.kind === kind)) return;
  accessories.push({ asset, anchor, kind, svg });
  track("attach", { asset, part: anchor, value: kind });
  sfx.twinkle();
  cards
    .filter(c => c.asset === asset)
    .forEach(c => {
      attach(c.card, anchor, svg, { kind, scale: ACC_SCALE });
      c.card.svg.querySelectorAll(`[data-part^="${kind}"]`).forEach(g => partReact(c.card, g));
    });
  accGen++;
  if (activeSpread) activeSpread.accGen = accGen;
  syncDressupUI();
  const who = [...story.cast].find(a => a.id === asset);
  const label = who ? who.id.replace(/-/g, " ").replace(/\b\w/g, ch => ch.toUpperCase()) : "Pip";
  const pronoun = inferPronoun(asset, who);
  try {
    const r = await fetch("/api/mention", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: story.pages[pageAtCall]?.text || $("text").textContent, character: label, accessory: kind, pronoun }),
    });
    if (r.ok) {
      const { text } = await r.json();
      textOverride[pageAtCall] = text;
      if (page === pageAtCall && seqAtCall === renderSeq) applyStoryText(text);
    }
  } catch { /* optional */ }
}

// ---------- Sound SFX button ----------
const BELL_ON_SVG = `<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>`;
const BELL_OFF_SVG = `<path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.9 17.9 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><path d="M2 2l20 20"/>`;

function syncSfxBtn(muted) {
  const btn = $("sfxBtn");
  const icon = $("sfxIcon");
  if (!btn || !icon) return;
  btn.title = muted ? "Unmute sound effects & spoken part reactions" : "Mute sound effects & spoken part reactions";
  btn.setAttribute("aria-pressed", String(!muted));
  btn.style.opacity = muted ? "0.48" : "1";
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
  const pills = [{ key: "", label: "Auto", cloth: "#8a8278" }].concat(
    WORLD_KEYS.map(k => ({ key: k, label: WORLDS[k].label, cloth: WORLDS[k].cloth }))
  );
  const nodes = pills.map(p => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `pt-world-pill${chosenWorld === p.key ? " on" : ""}`;
    b.dataset.world = p.key;
    const dot = document.createElement("i");
    dot.style.background = p.cloth;
    const sp = document.createElement("span");
    sp.textContent = p.label;
    b.append(dot, sp);
    return b;
  });
  wrap.replaceChildren(...nodes);
}

const SURPRISE_IDEAS = [
  "A tiny shy baby dragon afraid of the dark who discovers glowing starlight lanterns",
  "A tiny astronaut kitten lands on a sleepy starry asteroid",
  "A joyful mermaid discovers a sunken golden music box",
  "A brave bear cub sails a paper boat past a lighthouse",
];

function renderStudioShelf() {
  const shelf = $("studioShelf");
  if (!startersList.length) {
    const msg = document.createElement("div");
    msg.style.cssText = "color:#8a8278;font-size:13px;padding:6px 0";
    msg.textContent = "Loading library…";
    shelf.replaceChildren(msg);
    return;
  }

  const makeTile = s => {
    const wKey = s.palette && WORLDS[s.palette]
      ? s.palette
      : inferWorld({ title: s.title, palette: s.palette, cast: (s.assets || []).map(id => ({ id, prompt: "" })), props: [] });
    const w = getWorld(wKey);
    const swatch = s.coverColor || w.cloth;
    const isCur = currentStarterId === s.id;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `pt-book-tile${isCur ? " active" : ""}`;
    btn.dataset.starter = s.id;
    btn.title = s.title;
    const sw = document.createElement("span");
    sw.className = "pt-spine-swatch";
    sw.style.background = swatch;
    const info = document.createElement("span");
    info.className = "pt-book-tile-info";
    const t = document.createElement("div");
    t.className = "pt-book-tile-title";
    t.textContent = s.title;
    const m = document.createElement("div");
    m.className = "pt-book-tile-meta";
    m.textContent = `${w.label} · ${s.pages} spreads`;
    info.append(t, m);
    btn.append(sw, info);
    return btn;
  };

  const makeSection = (heading, items) => {
    const head = document.createElement("div");
    head.className = "pt-shelf-cat-head";
    const s1 = document.createElement("span");
    s1.textContent = heading;
    const s2 = document.createElement("span");
    s2.className = "pt-shelf-cat-count";
    s2.textContent = String(items.length);
    head.append(s1, s2);
    const grid = document.createElement("div");
    grid.className = "pt-shelf-grid";
    grid.append(...items.map(makeTile));
    return [head, grid];
  };

  const classics = startersList.filter(s => s.category === "classic");
  const originals = startersList.filter(s => s.category !== "classic");
  const out = [];
  if (classics.length) out.push(...makeSection("Classics", classics));
  if (originals.length) out.push(...makeSection("Originals", originals));
  shelf.replaceChildren(...out);
}

function openStudio() {
  vectorMagic.hideInspector();
  partDialogue.hide();
  closeDressup();
  picker.classList.remove("open");
  renderWorldPills();
  renderStudioShelf();
  $("studioModal").classList.add("open");
  setTimeout(() => $("twist").focus(), 90);
}

function closeStudio() {
  $("studioModal").classList.remove("open");
}

$("openStudio").onclick = openStudio;
$("closeStudio").onclick = closeStudio;
if ($("studioKeysBtn")) $("studioKeysBtn").onclick = () => { closeStudio(); openKeysModal(); };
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
});

$("studioShelf").addEventListener("click", e => {
  const tile = e.target.closest("[data-starter]");
  if (!tile) return;
  const id = tile.dataset.starter;
  $("twist").value = "";
  closeStudio();
  requestedWorld = null;
  chosenWorld = "";
  open({ starter: id }, { reopenCover: false });
});

$("surpriseBtn").onclick = () => {
  closeStudio();
  requestedWorld = null;
  chosenWorld = "";
  const pool = startersList.filter(s => s.id !== currentStarterId);
  const pick = (pool.length ? pool : startersList)[Math.floor(Math.random() * (pool.length || startersList.length))];
  if (pick) {
    open({ starter: pick.id }, { reopenCover: false });
  } else {
    open({ twist: SURPRISE_IDEAS[Math.floor(Math.random() * SURPRISE_IDEAS.length)] }, { reopenCover: false });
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

// ---------- Open a book (zero open->close->cover glitch!) ----------
const popSounds = () =>
  cards
    .filter(c => !c.flat)
    .slice(0, 8)
    .forEach((c, i) => setTimeout(() => sfx.pop(i), (parseFloat(c.slot.style.getPropertyValue("--delay")) || 0) * 1000 + 180));

addEventListener("pointerdown", initSound, { once: true, passive: true });
addEventListener("keydown", initSound, { once: true });

async function open(req, { reopenCover = null } = {}) {
  if (reading) {
    reading = false;
    $("read").classList.remove("on");
    stopNarration();
  }
  if (req.twist) showToast("Folding your new book…");
  const r = await fetch("/api/book", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
  });
  const b = await r.json();
  if (!r.ok) {
    document.body.classList.remove("book-loading");
    showToast(b.error || "Could not open book", 3500);
    return;
  }

  const tOpen = performance.now();
  const myBookGen = ++bookGen;
  ++renderSeq;
  busy = false;
  $("leafNext").classList.remove("go");
  $("leafPrev").classList.remove("go");
  book.classList.remove("folding");
  clearSpreadCache();

  story = b.story;
  currentStarterId = req.starter || null;
  assetURL = b.assets;
  setBook(req.starter || story.title);

  const overrideWorld = req.world || requestedWorld;
  const worldKey = (overrideWorld && WORLDS[overrideWorld])
    ? overrideWorld
    : (story?.palette && WORLDS[story.palette] ? story.palette : inferWorld(story));
  activeWorld = getWorld(worldKey);
  activePalette = PALETTES[activeWorld.palette] || PALETTES.forest;

  $("headerTitle").textContent = story.title;
  document.title = `${story.title} — Paper Tales`;

  page = Math.min(Math.max(0, (+q.get("page") || 1) - 1), story.pages.length - 1);
  if (reopenCover === false) page = 0;

  for (const k of Object.keys(sources)) delete sources[k];
  failedAssets.clear();
  recolours.length = 0;
  accessories.length = 0;
  for (const k in textOverride) delete textOverride[k];
  userNightOverride = null;
  dressupTarget = story.cast[0]?.id || null;
  buildPageDots();
  syncDressupUI();
  if (night) await applyNight(false, { silent: true, duration: 0 });
  lastAtmoKey = "";

  for (const rec of q.getAll("recolor")) {
    const [ap, hex] = String(rec || "").split(":");
    if (!ap || !hex || !/^#[0-9a-f]{3,8}$/i.test(hex.trim())) continue;
    const [a, ...n] = ap.split(".");
    if (!a || !n.length) continue;
    recolours.push([a, n.join("."), hex.trim()]);
  }

  if (cover?.isAtEnd()) cover.hideEnd();
  book.classList.remove("up");

  snapThemeWithoutTransition(() => {
    syncAtmosphere(story.pages[page], wantNightForPage(page));
  });

  const fetching = Object.keys(assetURL).map(id => fetchAsset(id, myBookGen).catch(() => {}));
  await Promise.all(fetching.map(p => Promise.race([p, wait(650)])));
  if (myBookGen !== bookGen) return;
  const missing = Object.keys(assetURL).filter(id => !sources[id]);
  if (missing.length) {
    showFolding(document.body, Object.keys(assetURL));
    Object.keys(assetURL).forEach(id => sources[id] && updateFolding(id, "done"));
  }

  await renderPage(page);
  if (myBookGen !== bookGen) return;

  const hero = sources[story.cast[0]?.id];
  const coverTheme = {
    cloth: story.coverColor || activeWorld.cloth,
    cloth2: activeWorld.cloth2,
    clothHighlight: activeWorld.clothHighlight,
    foil: activeWorld.foil,
    palette: activeWorld.palette,
    subtitle: story.tagline || story.subtitle || activeWorld.tagline,
    category: story.category === "classic" ? `Classic · ${activeWorld.label}` : activeWorld.label,
  };

  // Open straight into Spread 1 from the shelf (no redundant cover or open->close->cover jump!).
  // Pass ?cover=1 to explicitly start cleanly on the closed cloth cover.
  const wantClosedCover = q.get("cover") === "1" && !q.has("page") && reopenCover !== false;

  if (!cover) {
    cover = attachCover(book, {
      title: story.title,
      ...coverTheme,
      heroSvg: hero,
      startClosed: wantClosedCover,
      onOpening: () => {
        initSound();
        sfx.coverOpen?.();
      },
      onOpen: () => {
        popSounds();
        scheduleIdleLife(renderSeq, 650 * SLOW);
      },
      onBack: () => {
        scheduleIdleLife(renderSeq, 350 * SLOW);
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

  // Reveal the fully assembled book cleanly on frame 1 (zero blank-book flash)
  document.body.classList.remove("book-loading");

  if (!book.classList.contains("pt-closed")) {
    let raised = false;
    const raise = () => {
      if (raised || myBookGen !== bookGen) return;
      raised = true;
      book.classList.add("up");
      popSounds();
    };
    requestAnimationFrame(() => requestAnimationFrame(raise));
    // Fallback so background tabs or non-ticking headless frames still raise the spread cleanly
    setTimeout(raise, 60);
  }

  updateStatus();
  track("book_open", { value: req.twist ? `twist:${req.twist}` : (req.starter || "starter"), ms: Math.round(performance.now() - tOpen) });
  window.__ready = true;

  // Idle pre-warm remaining spreads strictly AFTER Spread 1 is visible and interactive
  schedulePrewarm(420);
}

new MutationObserver(() => {
  $("next").disabled = book.classList.contains("pt-at-end");
}).observe(book, { attributes: true, attributeFilter: ["class"] });

// ---------- Read Aloud Narration ----------
$("read").onclick = () => {
  reading = !reading;
  $("read").classList.toggle("on", reading);
  if (reading && story) {
    playNarration(textOverride[page] || story.pages[page].text, story.pages[page].mood).catch(() => {});
  } else {
    stopNarration();
  }
};

// ---------- Take Home + Window Public Hooks ----------
$("takehome").onclick = () => {
  track("take_home", { part: "pdf", value: story.cast.map(c => c.id).join(",") });
  openTakeHome(window.bookState());
};

window.turn = turn;
window.setNight = setNight;
window.giveAccessory = giveAccessory;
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
