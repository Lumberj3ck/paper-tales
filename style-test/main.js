// Style test: one hand-composed pop-up page. Query params (for screenshots):
//   fox=a|b|c  blend=0..1  simplify=0|1  tilt=x,y (-1..1)  recolor=part:#hex  wiggle=part  panel=0  flat=1 (cards lying down)
import { paperize, reblend, harmonise, hexToLab, labToHex, grain, PALETTES } from "../src/paperize.js";

const q = new URLSearchParams(location.search);
const palette = PALETTES.forest;
const FOXES = {
  a: "a cute little fox wearing a scarf and a satchel",
  b: "a storybook fox cub with big round eyes, a cosy knitted scarf and a small satchel, children's book character",
  c: "a small chubby fox kit with a fluffy tail and big shiny eyes, wearing a scarf and a satchel, cute and charming, side view",
};
const state = { fox: q.get("fox") || "a", blend: q.has("blend") ? +q.get("blend") : 0.5, simplify: q.get("simplify") !== "0" };

// Two hand-cut backdrop pieces, written in F13's own format (one named part per <g>) so they go through paperize too.
const HILLS = `<svg viewBox="0 0 1200 330">
<g><!--sun--><circle cx="905" cy="92" r="58" fill="#e7b552"/></g>
<g><!--far hill--><path d="M0 330 L0 200 C120 140 230 120 360 160 C470 194 560 120 690 96 C820 74 930 150 1040 140 C1110 134 1160 120 1200 112 L1200 330Z" fill="#a8b87a"/></g>
<g><!--near hill--><path d="M0 330 L0 252 C140 214 300 246 430 226 C560 206 640 236 780 228 C930 220 1060 186 1200 214 L1200 330Z" fill="#7f9a5c"/></g>
</svg>`;
// The ground: a flat pasted piece in spread coordinates (1240 × 820), meadow with a winding river.
const GROUND = `<svg viewBox="0 0 1240 820">
<g><!--meadow--><path d="M34 40 C300 30 900 26 1206 40 L1206 470 C1150 492 1090 470 1030 488 C960 510 900 486 840 500 C760 520 700 496 620 512 C560 524 520 500 460 500 C380 500 330 520 250 506 C170 494 100 512 34 498Z" fill="#c9d49c"/></g>
<g><!--river--><path d="M712 40 C700 110 742 150 730 220 C720 290 760 330 752 400 C746 450 770 480 790 504 L896 498 C870 470 850 440 852 396 C856 330 818 290 822 222 C828 150 790 104 790 40Z" fill="#7fb0be"/></g>
<g><!--ripple--><path d="M748 300 C770 296 790 304 806 300 L807 305 C790 309 770 301 749 305Z" fill="#cfe3e4"/></g>
<g><!--ripple--><path d="M790 440 C812 436 834 444 852 440 L853 445 C834 449 812 441 791 445Z" fill="#cfe3e4"/></g>
<g><!--ripple--><path d="M744 150 C762 146 778 152 792 149 L793 154 C778 157 762 151 745 155Z" fill="#cfe3e4"/></g>
</svg>`;

const SCENE = [ // x along the spread, y = depth on the page (0 back … 820 front), size = longest side in px
  { asset: "ground", flat: true, size: 1240 },
  { asset: "hills", x: 620, y: 120, size: 1170 },
  { asset: "fir", x: 320, y: 170, size: 300, flip: true },
  { asset: "fir", x: 960, y: 175, size: 290 },
  { asset: "fir", x: 140, y: 225, size: 430 },
  { asset: "fir", x: 1100, y: 240, size: 410, flip: true },
  { asset: "grass", x: 130, y: 455, size: 170 },
  { asset: "bridge", x: 790, y: 410, size: 500 },
  { asset: "fox", x: 390, y: 500, size: 300 },
  { asset: "toadstools", x: 640, y: 548, size: 105 },
  { asset: "grass", x: 1080, y: 560, size: 230, flip: true },
];
const OPTS = {
  hills: { blend: 0 }, ground: { blend: 0, simplify: false, borderPx: 4, fixedScale: 1 },
};

const sources = {};
async function load() {
  const get = async f => (await fetch(`./assets/${f}.svg`)).text();
  Object.assign(sources, { hills: HILLS, ground: GROUND, fir: await get("pine-2"), bridge: await get("arch-bridge"), grass: await get("grass"), toadstools: await get("mushrooms") });
  for (const k of Object.keys(FOXES)) sources["fox-" + k] = await get("fox-" + k);
}

const book = document.getElementById("book");
document.documentElement.style.setProperty("--grain", `url(${grain()})`);
const cards = []; // {asset, card, slot}

function build(item, i) {
  const src = item.asset === "fox" ? sources["fox-" + state.fox] : sources[item.asset];
  const o = { displaySize: item.size, palette, blend: state.blend, simplify: state.simplify, ...OPTS[item.asset] };
  if (OPTS[item.asset]?.blend === 0) o.blend = 0;
  const card = paperize(src, o);
  const slot = document.createElement("div");
  slot.className = "slot";
  if (item.flat) {
    slot.classList.add("flat");
    Object.assign(slot.style, { left: card.viewBox[0] * card.scale + "px", top: card.viewBox[1] * card.scale + "px", width: card.width + "px", height: card.height + "px" });
    slot.append(card.svg);
    return { ...item, card, slot };
  }
  slot.style.left = item.x + "px"; slot.style.top = item.y + "px";
  slot.style.setProperty("--delay", `${0.08 * i}s`);
  const w = card.width, h = card.height, flip = item.flip ? "scaleX(-1)" : "";
  slot.innerHTML = `<img class="shadow" src="${card.silhouetteURL}" style="width:${w}px;height:${h}px;left:${-w / 2}px">
    <div class="contact" style="width:${w * 0.7}px;left:${-w * 0.35}px"></div>
    <div class="card" style="width:${w}px;height:${h}px;left:${-w / 2}px;--jit:${((i * 37) % 7 - 3) * 0.45}deg"></div>`;
  slot.querySelector(".card").append(card.svg);
  if (flip) { card.svg.style.transform = flip; slot.querySelector(".shadow").style.scale = "-1 1"; }
  return { ...item, card, slot };
}

function render() {
  cards.forEach(c => c.slot.remove());
  cards.length = 0;
  SCENE.forEach((item, i) => { const c = build(item, i); cards.push(c); book.append(c.slot); });
  if (q.get("flat") !== "1") requestAnimationFrame(() => requestAnimationFrame(() => book.classList.add("up")));
  for (const [asset, name, hex] of recolours) applyColour(asset, name, hex);
  drawPanel();
}

// ---------- tap a part: wiggle + paper swatch picker; a recolour hits every group with that name, on every card of that asset ----------
const recolours = [];
const SWATCHES = ["#a3412c", "#c8632f", "#e0893f", "#dcaa45", "#e3a49a", "#9b6fb0", "#6f9fb0", "#41687a", "#6f8f4e", "#2f4b3c", "#835a3c", "#fbf4e2"];
const sameThing = (part, name) => part === name || part.startsWith(name + " "); // "scarf" also hits "scarf fringe"
function applyColour(asset, name, hex) {
  const els = cards.filter(c => c.asset === asset).flatMap(c => [...c.card.svg.querySelectorAll(".part")].filter(g => sameThing(g.dataset.part, name)));
  const shapes = els.flatMap(g => [...g.children]);
  if (!shapes.length) return;
  // keep the part's own shading: move every shape to the new hue, keep its lightness offset from the part's mean
  const Ls = shapes.map(s => hexToLab(s.getAttribute("fill")));
  const meanL = Ls.reduce((a, l) => a + l[0], 0) / Ls.length, t = hexToLab(hex);
  shapes.forEach((s, k) => s.setAttribute("fill", labToHex([t[0] + (Ls[k][0] - meanL) * 0.8, t[1], t[2]])));
  els.forEach(g => (g.dataset.custom = hex));
}
function wiggle(g) { g.classList.remove("wiggle"); void g.getBBox(); g.classList.add("wiggle"); g.addEventListener("animationend", () => g.classList.remove("wiggle"), { once: true }); }

const picker = document.getElementById("picker");
book.addEventListener("click", e => {
  const g = e.target.closest(".part");
  if (!g) return;
  e.stopPropagation();
  const c = cards.find(c => c.card.svg.contains(g));
  wiggle(g);
  const h4 = document.createElement("h4");
  h4.textContent = g.dataset.part || "";
  picker.innerHTML = SWATCHES.map(s => `<span class="sw" data-c="${s}" style="background:${s}"></span>`).join("");
  picker.prepend(h4);
  const r = c.card.svg.getBoundingClientRect(); // open beside the tapped card, never on top of it
  const right = r.right + 16 + 250 < innerWidth;
  picker.style.left = (right ? r.right + 16 : Math.max(8, r.left - 266)) + "px";
  picker.style.top = Math.max(8, Math.min(r.top - 40, innerHeight - 190)) + "px";
  picker.classList.remove("open"); void picker.offsetWidth; picker.classList.add("open");
  picker.onclick = ev => {
    const hex = ev.target.dataset.c; if (!hex) return;
    applyColour(c.asset, g.dataset.part, hex);
    recolours.push([c.asset, g.dataset.part, hex]);
    cards.filter(x => x.asset === c.asset).forEach(x => x.card.svg.querySelectorAll(".part").forEach(p => sameThing(p.dataset.part, g.dataset.part) && wiggle(p)));
    picker.classList.remove("open");
  };
});
document.addEventListener("click", e => { if (!picker.contains(e.target)) picker.classList.remove("open"); });

// ---------- mouse tilt (smoothed) ----------
let target = [0, 0], cur = [0, 0];
if (q.has("tilt")) target = cur = q.get("tilt").split(",").map(Number);
addEventListener("mousemove", e => { target = [e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1]; });
(function tick() {
  cur = cur.map((v, i) => v + (target[i] - v) * 0.07);
  book.style.setProperty("--rz", `${cur[0] * -9}deg`);
  book.style.setProperty("--rx", `${56 + cur[1] * 6}deg`);
  requestAnimationFrame(tick);
})();
const fit = () => book.style.setProperty("--fit", Math.min(innerWidth / 1640, innerHeight / 1080, 1.1));
addEventListener("resize", fit); fit();

// ---------- judging panel ----------
function drawPanel() {
  const p = document.getElementById("panel");
  const fox = cards.find(c => c.asset === "fox")?.card;
  const stats = cards.filter((c, i, a) => a.findIndex(x => x.asset === c.asset) === i).map(c => `${c.asset} ${c.card.parts.length}/${c.card.total}`).join(" · ");
  p.innerHTML = `<div class="row"><b>Style test</b>&nbsp; fox:
      ${Object.keys(FOXES).map(k => `<button data-fox="${k}" class="${k === state.fox ? "on" : ""}">${k.toUpperCase()}</button>`).join("")}</div>
    <div class="prompt">“${FOXES[state.fox]}”</div>
    <div class="row">blend toward palette:
      ${[0, 0.35, 0.5, 0.7].map(b => `<button data-blend="${b}" class="${b === state.blend ? "on" : ""}">${b ? Math.round(b * 100) + "%" : "off"}</button>`).join("")}</div>
    <div class="row"><button data-simplify class="${state.simplify ? "on" : ""}">simplify</button> <span style="opacity:.7">parts kept: ${stats}</span></div>
    <div style="opacity:.6">tap any part to recolour · move the mouse to tilt</div>`;
  p.onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.fox) { state.fox = b.dataset.fox; recolours.splice(0); render(); }
    else if (b.dataset.blend) { state.blend = +b.dataset.blend; cards.forEach(c => reblend(c.card, palette, OPTS[c.asset]?.blend === 0 ? 0 : state.blend)); drawPanel(); }
    else if ("simplify" in b.dataset) { state.simplify = !state.simplify; render(); }
  };
}

if (q.get("panel") === "0") document.body.classList.add("hide-panel");
await load();
render();
if (q.has("recolor")) for (const r of q.getAll("recolor")) { const [name, hex] = r.split(":"); applyColour("fox", name, hex); recolours.push(["fox", name, hex]); }
if (q.has("wiggle")) setTimeout(() => cards.find(c => c.asset === "fox").card.svg.querySelectorAll(`.part[data-part="${q.get("wiggle")}"]`).forEach(wiggle), 1500);
window.__ready = true;
