// Paper Tales book renderer: story.json from the pipeline → a pop-up book with page turns.
// Serve via the pipeline server (node pipeline/server.mjs → http://localhost:5190/book/).
// Query params: starter=pip | twist=…  page=N (1-based)  ui=0  recolor=asset.part:#hex
import { paperize, hexToLab, labToHex, grain, PALETTES } from "../src/paperize.js";
import { pose, wiggle as partReact } from "../poses/poses.js";
import { setNightMode, nightify } from "../night/night.js";
import { attach } from "../night/attach.js";
import { openTakeHome } from "../take-home/takehome.js";
import { track, setBook } from "../events/track.js";
import { initSound, sfx, createMuteButton } from "../polish/sound.js";
import { attachCover } from "../polish/cover.js";
import { showFolding, updateFolding, hideFolding } from "../polish/loading.js";
import { playNarration, stopNarration, startListening, requestVoiceEdit, applyOps } from "../voice/client.js";

const q = new URLSearchParams(location.search);
const palette = PALETTES.forest;
const $ = id => document.getElementById(id);
const book = $("book");
document.documentElement.style.setProperty("--grain", `url(${grain()})`);
if (q.get("ui") === "0") document.body.classList.add("hide-ui");

// ---------- set dressing (same on every page): hills behind, a pasted meadow, firs at the edges, grass in front ----------
const HILLS = `<svg viewBox="0 0 1200 330">
<g><!--sun--><circle cx="905" cy="92" r="58" fill="#e7b552"/></g>
<g><!--far hill--><path d="M0 330 L0 200 C120 140 230 120 360 160 C470 194 560 120 690 96 C820 74 930 150 1040 140 C1110 134 1160 120 1200 112 L1200 330Z" fill="#a8b87a"/></g>
<g><!--near hill--><path d="M0 330 L0 252 C140 214 300 246 430 226 C560 206 640 236 780 228 C930 220 1060 186 1200 214 L1200 330Z" fill="#7f9a5c"/></g>
</svg>`;
const ground = riverX => `<svg viewBox="0 0 1240 820">
<g><!--meadow--><path d="M34 40 C300 30 900 26 1206 40 L1206 470 C1150 492 1090 470 1030 488 C960 510 900 486 840 500 C760 520 700 496 620 512 C560 524 520 500 460 500 C380 500 330 520 250 506 C170 494 100 512 34 498Z" fill="#c9d49c"/></g>
${riverX == null ? "" : `<g><!--river--><path transform="translate(${riverX - 790} 0)" d="M712 40 C700 110 742 150 730 220 C720 290 760 330 752 400 C746 450 770 480 790 504 L896 498 C870 470 850 440 852 396 C856 330 818 290 822 222 C828 150 790 104 790 40Z" fill="#7fb0be"/></g>
<g><!--ripple--><path transform="translate(${riverX - 790} 0)" d="M748 300 C770 296 790 304 806 300 L807 305 C790 309 770 301 749 305Z" fill="#cfe3e4"/></g>
<g><!--ripple--><path transform="translate(${riverX - 790} 0)" d="M790 440 C812 436 834 444 852 440 L853 445 C834 449 812 441 791 445Z" fill="#cfe3e4"/></g>`}
</svg>`;
const SIZE = { tiny: 95, small: 235, medium: 275, large: 360, huge: 330 }; // side of an equal-area square (sizeBy "area")
const OPTS = { hills: { blend: 0 }, ground: { blend: 0, simplify: false, borderPx: 4, fixedScale: 1 } };
const place = (x, depth) => [100 + x * 1040, 150 + depth * 360]; // story coords → spread px

// ---------- state ----------
let story = null, assetURL = {}, kind = {}, page = 0, busy = false;
const sources = {};      // asset id → svg text (once drawn)
const recolours = [];    // [asset, part, hex], applied on every page
let cards = [];          // live cards on the current spread

async function getText(url) { const r = await fetch(url); if (!r.ok) throw new Error(url + " " + r.status); return r.text(); }
const decor = { fir: getText("../style-test/assets/pine-2.svg"), grass: getText("../style-test/assets/grass.svg") };

async function fetchAsset(id) { // poll until F13 has drawn it (the server answers 202 while drawing)
  for (let i = 0; i < 200; i++) {
    const r = await fetch(assetURL[id] + "?clean=1");
    if (r.status === 200) { sources[id] = await r.text(); onAssetReady(id); return; }
    await new Promise(res => setTimeout(res, 1500));
  }
}
function onAssetReady(id) {
  updateStatus();
  updateFolding(id, "done");
  if (Object.keys(assetURL).every(k => sources[k])) hideFolding();
  if (busy || !story) return;
  const want = story.pages[page].cards.filter(c => c.asset === id);
  if (want.length && !cards.some(c => c.asset === id)) addCards(want.map(c => storyCard(c)), true);
}
function updateStatus() {
  const ids = Object.keys(assetURL), done = ids.filter(i => sources[i]).length;
  $("status").textContent = done < ids.length ? `drawing ${done}/${ids.length}…` : "";
}

// ---------- cards ----------
function storyCard(c) {
  const [x, y] = place(c.x, c.depth);
  const meta = [...story.cast, ...story.props].find(a => a.id === c.asset);
  const isCast = story.cast.some(a => a.id === c.asset);
  return { asset: c.asset, src: () => sources[c.asset], x, y, size: SIZE[meta?.size] || 260, sizeBy: "area", flip: isCast && c.x > 0.62 };
}
async function sceneFor(p) {
  const pg = story.pages[p];
  const bridge = pg.cards.find(c => /bridge/.test(c.asset));
  const hasFir = pg.cards.some(c => /fir|pine|tree/.test(c.asset));
  const firSrc = sources.fir || await decor.fir, grassSrc = await decor.grass;
  const items = [
    { asset: "ground", flat: true, src: () => ground(bridge ? place(bridge.x, 0)[0] : null), size: 1240 },
    { asset: "hills", src: () => HILLS, x: 620, y: 120, size: 1170 },
  ];
  if (!hasFir) items.push({ asset: "fir", src: () => firSrc, x: 120, y: 200, size: 380 }, { asset: "fir", src: () => firSrc, x: 1120, y: 215, size: 360, flip: true });
  items.push({ asset: "grass", src: () => grassSrc, x: 1090, y: 560, size: 210, flip: true }, { asset: "grass", src: () => grassSrc, x: 150, y: 470, size: 150 });
  return items.concat(pg.cards.map(storyCard));
}

function build(item, i) {
  const card = paperize(item.src(), { displaySize: item.size, sizeBy: item.sizeBy, palette, blend: 0.5, ...OPTS[item.asset] });
  const slot = document.createElement("div");
  slot.className = "slot";
  if (item.flat) {
    slot.classList.add("flat");
    Object.assign(slot.style, { left: card.viewBox[0] * card.scale + "px", top: card.viewBox[1] * card.scale + "px", width: card.width + "px", height: card.height + "px" });
    slot.append(card.svg);
    return { ...item, card, slot };
  }
  slot.style.left = item.x + "px"; slot.style.top = item.y + "px";
  const isCast = story?.cast.some(a => a.id === item.asset);
  slot.style.setProperty("--delay", `${(0.06 + (item.y / 820) * 0.45 + (isCast ? 0.12 : 0)).toFixed(3)}s`); // back rises first, the hero last
  slot.style.transform = `translateZ(${(10 + item.y * 0.004).toFixed(3)}px)`; // flat cards at distinct depths: no flicker
  const w = card.width, h = card.height;
  slot.innerHTML = `<img class="shadow" src="${card.silhouetteURL}" style="width:${w}px;height:${h}px;left:${-w / 2}px">
    <div class="contact" style="width:${w * 0.7}px;left:${-w * 0.35}px"></div>
    <div class="card" style="width:${w}px;height:${h}px;left:${-w / 2}px;--jit:${((i * 37) % 7 - 3) * 0.45}deg"></div>`;
  slot.querySelector(".card").append(card.svg);
  if (item.flip) { card.svg.style.transform = "scaleX(-1)"; slot.querySelector(".shadow").style.scale = "-1 1"; }
  return { ...item, card, slot };
}
function addCards(items, rise) {
  const start = cards.length;
  items.forEach((item, k) => {
    if (!item.src()) return; // not drawn yet: it rises when it arrives
    const c = build(item, start + k);
    if (rise) c.slot.classList.add("pending"); // rises on its own (the book is already up)
    cards.push(c); book.append(c.slot);
    for (const [a, n, hex] of recolours) if (a === c.asset) applyColour(a, n, hex, [c]);
    if (rise) attachAll(c); // a late card gets no pose, so it can wear its accessories at once; page cards get them after posing
    if (night) nightify(c.card, { duration: 0 });
    if (rise) requestAnimationFrame(() => requestAnimationFrame(() => c.slot.classList.remove("pending")));
  });
}
// what is printed on each half of a spread (the leaf carries copies of these while it turns)
function setSide(side, p) {
  if (side === "left") {
    $("text").textContent = textOverride[p] || story.pages[p].text;
    $("bookTitle").textContent = p === 0 ? story.title : "";
    $("folioL").textContent = 2 * p + 2;
  } else {
    $("plate").innerHTML = `<b>Plate ${roman(p + 1)}</b>${story.title}`;
    $("folioR").textContent = 2 * p + 3;
  }
}
const sideHTML = side => (side === "left" ? ["bookTitle", "text", "folioL"] : ["plate", "folioR"]).map(id => $(id).outerHTML.replace(/ id="[^"]*"/, "")).join("");
async function renderPage(p, { content = true } = {}) {
  cards.forEach(c => c.slot.remove()); cards = [];
  const pg = story.pages[p];
  if (content) { setSide("left", p); setSide("right", p); }
  track("page_view", { part: pg.mood, value: String(p + 1) });
  $("prev").disabled = p === 0; $("next").disabled = false; // the last page turns to The End
  $("dots").innerHTML = story.pages.map((_, i) => `<i class="${i === p ? "on" : ""}"></i>`).join("");
  addCards(await sceneFor(p), false);
  const mood = pg.mood, castIds = new Set(story.cast.map(a => a.id));
  setTimeout(() => {
    const cast = cards.filter(c => castIds.has(c.asset));
    cast.forEach(c => pose(c.card, mood, { animate: true }));
    // accessories go on once the pose has settled: attach.js tracks a head that is already turned, not one turning later
    setTimeout(() => cast.forEach(attachAll), 1100);
  }, 1500 * SLOW);
  cards.filter(c => !castIds.has(c.asset)).forEach(attachAll);
  if (reading) track("narrate", { part: pg.mood, value: `page ${p + 1}` });
  if (reading) playNarration(textOverride[p] || pg.text, pg.mood).catch(() => {});
}
const roman = n => ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"][n - 1] || n;
const SLOW = +q.get("slow") || 1; // stretch page turns (for screenshots / debugging)
if (SLOW !== 1) document.documentElement.style.setProperty("--slow", SLOW);
const wait = ms => new Promise(r => setTimeout(r, ms));

async function turn(dir) {
  if (busy || !story) return;
  if (cover?.isAtEnd()) { if (dir < 0) { sfx.flip(); cover.hideEnd(); } return; }
  if (dir > 0 && page === story.pages.length - 1 && cover) { // after the last page: The End + take the cast home
    sfx.flip(); cover.showEnd({ title: story.title, heroEl: cards.find(c => c.asset === story.cast[0]?.id)?.card.svg }); return;
  }
  const to = page + dir;
  if (to < 0 || to >= story.pages.length) return;
  busy = true;
  picker.classList.remove("open");
  book.classList.add("folding"); book.classList.remove("up");            // 1. the pop-ups fold flat into the page
  await wait(340 * SLOW);
  // 2. a real two-sided leaf: its front is the half-page we're leaving, its back is the half-page we land on
  const leaf = dir > 0 ? $("leafNext") : $("leafPrev");
  const from = dir > 0 ? "right" : "left", land = dir > 0 ? "left" : "right";
  leaf.querySelector(".front").innerHTML = sideHTML(from);
  setSide(from, to);                                                     //    revealed underneath as the leaf lifts
  setSide(land, to); leaf.querySelector(".back").innerHTML = sideHTML(land);
  setSide(land, page);                                                   //    keep the old half visible until the leaf covers it
  leaf.classList.add("go"); sfx.flip();
  await wait(480 * SLOW);
  page = to; await renderPage(page, { content: false });                 //    new scene, still folded flat, while the leaf is upright
  await wait(470 * SLOW);
  setSide(land, page); leaf.classList.remove("go");                      //    the leaf has landed: the page underneath is identical
  book.classList.remove("folding");
  requestAnimationFrame(() => requestAnimationFrame(() => { book.classList.add("up"); popSounds(); })); // 3. the new scene rises
  busy = false;
}

// ---------- tap a part: wiggle + swatch picker; recolours follow the asset onto every page ----------
const SWATCHES = ["#a3412c", "#c8632f", "#e0893f", "#dcaa45", "#e3a49a", "#9b6fb0", "#6f9fb0", "#41687a", "#6f8f4e", "#2f4b3c", "#835a3c", "#fbf4e2"];
const sameThing = (part, name) => part === name || part.startsWith(name + " "); // "scarf" also hits "scarf fringe"
function applyColour(asset, name, hex, among = cards) {
  const els = among.filter(c => c.asset === asset).flatMap(c => [...c.card.svg.querySelectorAll(".part")].filter(g => sameThing(g.dataset.part, name)));
  const shapes = els.flatMap(g => [...g.children]);
  if (!shapes.length) return;
  const Ls = shapes.map(s => hexToLab(s.getAttribute("fill")));
  const meanL = Ls.reduce((a, l) => a + l[0], 0) / Ls.length, t = hexToLab(hex);
  shapes.forEach((s, k) => s.setAttribute("fill", labToHex([t[0] + (Ls[k][0] - meanL) * 0.8, t[1], t[2]])));
}
function wiggle(g) { const c = cards.find(c => c.card.svg.contains(g)); if (c) partReact(c.card, g); } // tail swish, ear flick, head tilt… (poses/)
const picker = $("picker");
book.addEventListener("click", e => {
  const g = e.target.closest(".part");
  if (!g) { // bare paper (not a card): left half turns back, right half turns forward
    if (!e.target.closest(".slot:not(.flat)") && !picker.classList.contains("open")) turn(e.clientX < innerWidth / 2 ? -1 : 1);
    return;
  }
  e.stopPropagation();
  const c = cards.find(c => c.card.svg.contains(g));
  wiggle(g); sfx.tap(g.dataset.part);
  picker.innerHTML = `<h4>${g.dataset.part}</h4>` + SWATCHES.map(s => `<span class="sw" data-c="${s}" style="background:${s}"></span>`).join("");
  const r = c.card.svg.getBoundingClientRect(), right = r.right + 266 < innerWidth;
  picker.style.left = (right ? r.right + 16 : Math.max(8, r.left - 266)) + "px";
  picker.style.top = Math.max(8, Math.min(r.top - 40, innerHeight - 190)) + "px";
  picker.classList.remove("open"); void picker.offsetWidth; picker.classList.add("open");
  picker.onclick = ev => {
    const hex = ev.target.dataset.c; if (!hex) return;
    recolours.push([c.asset, g.dataset.part, hex]);
    applyColour(c.asset, g.dataset.part, hex);
    track("recolor", { asset: c.asset, part: g.dataset.part, value: hex }); sfx.paint();
    cards.filter(x => x.asset === c.asset).forEach(x => x.card.svg.querySelectorAll(".part").forEach(p => sameThing(p.dataset.part, g.dataset.part) && wiggle(p)));
    picker.classList.remove("open");
  };
});
document.addEventListener("click", e => { if (!picker.contains(e.target) && !e.target.closest(".part")) picker.classList.remove("open"); });
addEventListener("keydown", e => { if (e.target.tagName === "INPUT") return; if (e.key === "ArrowRight") turn(1); if (e.key === "ArrowLeft") turn(-1); });
$("next").onclick = () => turn(1); $("prev").onclick = () => turn(-1);

// the book sits still on the table: fixed viewing angle (paper.css: rotateX 56deg), no mouse tilt
const fit = () => book.style.setProperty("--fit", Math.min(innerWidth / 1640, innerHeight / 1080, 1.1));
addEventListener("resize", fit); fit();

// ---------- open a book ----------
async function open(req) {
  $("status").textContent = req.twist ? "planning the story…" : "opening…";
  const r = await fetch("/api/book", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req) });
  const b = await r.json();
  if (!r.ok) { $("status").textContent = b.error || "failed"; return; }
  const tOpen = performance.now();
  story = b.story; assetURL = b.assets; setBook(req.starter || story.title); page = Math.min(Math.max(0, (+q.get("page") || 1) - 1), story.pages.length - 1);
  for (const k of Object.keys(sources)) delete sources[k];
  recolours.length = 0; accessories.length = 0; for (const k in textOverride) delete textOverride[k];
  if (night) await setNight(false);
  for (const r of q.getAll("recolor")) { const [ap, hex] = r.split(":"); const [a, ...n] = ap.split("."); recolours.push([a, n.join("."), hex]); }
  book.classList.remove("up");
  const fetching = Object.keys(assetURL).map(id => fetchAsset(id).catch(() => {}));
  await Promise.all(fetching.map(p => Promise.race([p, wait(800)]))); // cached ones land at once
  const missing = Object.keys(assetURL).filter(id => !sources[id]);
  if (missing.length) { showFolding(document.body, Object.keys(assetURL)); Object.keys(assetURL).forEach(id => sources[id] && updateFolding(id, "done")); }
  await renderPage(page);
  const hero = sources[story.cast[0]?.id];
  if (!cover) cover = attachCover(book, { // the book starts closed on its cloth cover; opening it raises the first spread
    title: story.title, heroSvg: hero, startClosed: !q.has("page") && q.get("cover") !== "0",
    onOpening: () => { initSound(); sfx.coverOpen?.(); },
    onOpen: () => popSounds(),
    onTakeHome: () => $("takehome").click(),
    onReadAgain: () => turn(-page),
  });
  else { cover.setTitle(story.title); if (hero) cover.setHero(hero); }
  if (!book.classList.contains("pt-closed")) requestAnimationFrame(() => requestAnimationFrame(() => { book.classList.add("up"); popSounds(); }));
  updateStatus();
  track("book_open", { value: req.twist ? `twist:${req.twist}` : "starter", ms: Math.round(performance.now() - tOpen) });
  window.__ready = true;
}
new MutationObserver(() => { $("next").disabled = book.classList.contains("pt-at-end"); }).observe(book, { attributes: true, attributeFilter: ["class"] }); // no › on The End
document.querySelector(".bar").append(createMuteButton()); // 🔈 paper sounds on/off (remembered)
fetch("/api/voices").catch(() => {}); // pre-warm Gradium Realtime sockets so the first read starts fast
const starters = await (await fetch("/api/starters")).json();
$("starter").innerHTML = starters.map(s => `<option value="${s.id}">${s.title}</option>`).join("");
$("starter").value = q.get("starter") || "pip";
$("starter").onchange = () => open({ starter: $("starter").value });
$("go").onclick = () => $("twist").value.trim() ? open({ twist: $("twist").value.trim() }) : open({ starter: $("starter").value }); // a twist = a brand-new story
$("twist").onkeydown = e => e.key === "Enter" && $("go").click();
window.turn = turn;

// ---------- night mode + accessories (night/): both follow the book onto every page ----------
let night = false;
let cover = null;
const popSounds = () => cards.filter(c => !c.flat).slice(0, 10).forEach((c, i) => setTimeout(() => sfx.pop(i), (parseFloat(c.slot.style.getPropertyValue("--delay")) || 0) * 1000 + 260));
addEventListener("pointerdown", initSound, { once: true, passive: true });
addEventListener("keydown", initSound, { once: true });
function attachAll(c) { for (const acc of accessories) if (acc.asset === c.asset && !c.card.svg.querySelector(`[data-accessory="${acc.kind}"]`)) attach(c.card, acc.anchor, acc.svg, { kind: acc.kind, scale: ACC_SCALE }); }
const ACC_SCALE = 1.7; // readable from across the room (attach.js default is sized for a close-up)
const accessories = []; // {asset, anchor, kind, svg}
const textOverride = {}; // page index → text that mentions an accessory
async function setNight(on) { if (on === night) return; night = on; track("night", { value: on ? "on" : "off" }); sfx.night(on); await setNightMode(book, cards, on); }
async function giveAccessory(asset, anchor = "head", kind = "crown") {
  if (!["crown", "hat", "flower"].includes(kind) || accessories.some(a => a.asset === asset && a.kind === kind)) return;
  const svg = await getText(`../night/accessories/${kind}.svg`);
  accessories.push({ asset, anchor, kind, svg });
  track("attach", { asset, part: anchor, value: kind }); sfx.twinkle();
  cards.filter(c => c.asset === asset).forEach(c => { attach(c.card, anchor, svg, { kind, scale: ACC_SCALE }); c.card.svg.querySelectorAll(`[data-part^="${kind}"]`).forEach(g => partReact(c.card, g)); });
  const who = [...story.cast].find(a => a.id === asset);
  const r = await fetch("/api/mention", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: $("text").textContent, character: who ? who.id[0].toUpperCase() + who.id.slice(1) : "Pip", accessory: kind, pronoun: "her" }) });
  if (r.ok) { const { text } = await r.json(); textOverride[page] = text; $("text").textContent = text; }
}
window.setNight = setNight; window.giveAccessory = giveAccessory;
$("takehome").onclick = () => { track("take_home", { part: "pdf", value: story.cast.map(c => c.id).join(",") }); openTakeHome(window.bookState()); }; // ✂ the cast as the kid left it → A4 cut-out sheet
window.bookState = () => ({ story, sources, recolours, accessories, night, page, cards }); // read-only view for take-home/, events/ and tests

// ---------- voice: read aloud (Gradium) + hold-to-talk edits (ASR → Gemini → edit ops on the REAL part names) ----------
let reading = false;
$("read").onclick = () => {
  reading = !reading; $("read").classList.toggle("on", reading);
  if (reading && story) playNarration(story.pages[page].text, story.pages[page].mood).catch(() => {}); else stopNarration();
};
const partsByAsset = () => Object.fromEntries(Object.entries(sources).map(([id, svg]) => [id, [...new Set([...svg.matchAll(/<!--(.*?)-->/g)].map(m => m[1].trim()))]]));
const hooks = {
  recolor: (asset, part, color) => {
    recolours.push([asset, part, color]); applyColour(asset, part, color);
    track("recolor", { asset, part, value: color }); sfx.paint();
    cards.filter(c => c.asset === asset).forEach(c => c.card.svg.querySelectorAll(".part").forEach(g => sameThing(g.dataset.part, part) && wiggle(g)));
  },
  attach: (asset, anchor, accessory) => giveAccessory(asset, anchor, accessory),
  mood: palette => setNight(palette === "night"),
};

async function voiceEdit(utterance) {
  $("status").textContent = `“${utterance}”…`;
  const t0 = performance.now();
  const ops = await requestVoiceEdit(utterance, { story, parts: partsByAsset() });
  track("voice_edit", { asset: ops[0]?.asset || "", part: ops.map(o => o.op === "recolor" ? `recolor:${o.asset}.${o.part}=${o.color}` : o.op === "attach" ? `attach:${o.asset}.${o.accessory}` : `mood:${o.palette}`).join(", ") || "none", value: utterance, ms: Math.round(performance.now() - t0) });
  applyOps(ops, hooks);
  $("status").textContent = ops.length ? ops.map(o => o.op === "recolor" ? `${o.part} → ${o.color}` : o.op === "attach" ? `+ ${o.accessory}` : o.palette).join(", ") : "didn't catch that";
  return ops;
}
window.voiceEdit = voiceEdit;
let mic = null;
$("mic").onpointerdown = () => { $("mic").classList.add("on"); mic = startListening(t => voiceEdit(t), {
  keywords: [...Object.keys(sources), ...Object.values(partsByAsset()).flat(), "crown", "hat", "flower", "night", "day"], // Gradium ASR keyword boost
  onPartial: t => { $("status").textContent = `“${t}”…`; },  // words appear as the child speaks (Gradium Realtime)
  onState: st => st === "transcribing" && ($("status").textContent = "finishing…"),
});  };
for (const ev of ["pointerup", "pointerleave"]) $("mic").addEventListener(ev, () => { if (!mic) return; $("mic").classList.remove("on"); mic.stop?.(); mic = null; });
open(q.has("twist") ? { twist: q.get("twist") } : { starter: $("starter").value });
