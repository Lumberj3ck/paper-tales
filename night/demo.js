// Demo page for Night Mode + Accessories (Crown / Hat / Flower) on Pip's pop-up spread.
// Serve from popup-book/ (e.g. python3 -m http.server 5184) and open /night/
// Query params: mode=day|night  acc=crown|hat|flower  tiltHead=-10..10  ui=0  tilt=x,y  instant=1
import { paperize, hexToLab, labToHex, grain, PALETTES } from "../src/paperize.js";
import { nightify, daylight, nightPage } from "./night.js";
import { attach, detach, syncAttachments } from "./attach.js";

const q = new URLSearchParams(location.search);
const palette = PALETTES.forest;
if (q.get("ui") === "0") document.body.classList.add("hide-ui");
document.documentElement.style.setProperty("--grain", `url(${grain()})`);

const BASE_TEXT = `Pip had never crossed the river before. The bridge swayed, the water whispered, and her paws would not move. “One plank,” said the wind. “Then another.”`;
const MENTIONS = {
  crown: `Pip, in her little golden crown, had never crossed the river before. The bridge swayed, the water whispered, and her paws would not move. “One plank,” said the wind. “Then another.”`,
  hat: `Pip had never crossed the river before. The bridge swayed, the water whispered, and her paws would not move. Pip held onto her little straw hat. “One plank,” said the wind. “Then another.”`,
  flower: `Pip had never crossed the river before. The bridge swayed, the water whispered, and her paws would not move. A little pink flower nestled behind her ear. “One plank,” said the wind. “Then another.”`,
};

const HILLS = `<svg viewBox="0 0 1200 330">
<g><!--sun--><circle cx="905" cy="92" r="58" fill="#e7b552"/></g>
<g><!--far hill--><path d="M0 330 L0 200 C120 140 230 120 360 160 C470 194 560 120 690 96 C820 74 930 150 1040 140 C1110 134 1160 120 1200 112 L1200 330Z" fill="#a8b87a"/></g>
<g><!--near hill--><path d="M0 330 L0 252 C140 214 300 246 430 226 C560 206 640 236 780 228 C930 220 1060 186 1200 214 L1200 330Z" fill="#7f9a5c"/></g>
</svg>`;

const GROUND = `<svg viewBox="0 0 1240 820">
<g><!--meadow--><path d="M34 40 C300 30 900 26 1206 40 L1206 470 C1150 492 1090 470 1030 488 C960 510 900 486 840 500 C760 520 700 496 620 512 C560 524 520 500 460 500 C380 500 330 520 250 506 C170 494 100 512 34 498Z" fill="#c9d49c"/></g>
<g><!--river--><path d="M712 40 C700 110 742 150 730 220 C720 290 760 330 752 400 C746 450 770 480 790 504 L896 498 C870 470 850 440 852 396 C856 330 818 290 822 222 C828 150 790 104 790 40Z" fill="#7fb0be"/></g>
<g><!--ripple--><path d="M748 300 C770 296 790 304 806 300 L807 305 C790 309 770 301 749 305Z" fill="#cfe3e4"/></g>
<g><!--ripple--><path d="M790 440 C812 436 834 444 852 440 L853 445 C834 449 812 441 791 445Z" fill="#cfe3e4"/></g>
<g><!--ripple--><path d="M744 150 C762 146 778 152 792 149 L793 154 C778 157 762 151 745 155Z" fill="#cfe3e4"/></g>
</svg>`;

// Storybook bridge-side lantern post in F13's named-part format (demonstrates warm glowing "lantern" at night)
const LANTERN = `<svg viewBox="0 0 120 240">
<g><!--post--><path d="M52 232 L54 44 C54 34 62 28 74 28 L88 28 L88 38 L74 38 C68 38 64 41 64 46 L66 232Z" fill="#5b3e2b"/></g>
<g><!--bracket--><path d="M62 66 L80 42 L85 46 L65 73Z" fill="#463123"/></g>
<g><!--lantern cap--><path d="M68 56 L88 42 L108 56 L104 61 L72 61Z" fill="#433227"/></g>
<g><!--lantern--><path d="M74 62 L102 62 L98 95 L78 95Z" fill="#f3cf68"/></g>
<g><!--lantern base--><path d="M75 96 L101 96 L97 104 L79 104Z" fill="#433227"/></g>
</svg>`;

const SCENE = [
  { asset: "ground", flat: true, size: 1240 },
  { asset: "hills", x: 620, y: 120, size: 1170 },
  { asset: "fir", x: 320, y: 170, size: 300, flip: true },
  { asset: "fir", x: 960, y: 175, size: 290 },
  { asset: "fir", x: 140, y: 225, size: 430 },
  { asset: "fir", x: 1100, y: 240, size: 410, flip: true },
  { asset: "grass", x: 130, y: 455, size: 170 },
  { asset: "bridge", x: 790, y: 410, size: 500 },
  { asset: "lantern", x: 562, y: 412, size: 150 },
  { asset: "fox", x: 390, y: 500, size: 300 },
  { asset: "toadstools", x: 640, y: 548, size: 105 },
  { asset: "grass", x: 1080, y: 560, size: 230, flip: true },
];
const OPTS = {
  hills: { blend: 0 },
  ground: { blend: 0, simplify: false, borderPx: 4, fixedScale: 1 },
  lantern: { blend: 0.25, simplify: false },
};

const getText = async url => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return r.text();
};

const [fir, bridge, grass, toadstools, fox, crownSvg, hatSvg, flowerSvg] = await Promise.all([
  getText("../style-test/assets/pine-2.svg"),
  getText("../style-test/assets/arch-bridge.svg"),
  getText("../style-test/assets/grass.svg"),
  getText("../style-test/assets/mushrooms.svg"),
  getText("../style-test/assets/fox-a.svg"),
  getText("./accessories/crown.svg"),
  getText("./accessories/hat.svg"),
  getText("./accessories/flower.svg"),
]);

const sources = { ground: GROUND, hills: HILLS, lantern: LANTERN, fir, bridge, grass, toadstools, fox };
const accSvgs = { crown: crownSvg, hat: hatSvg, flower: flowerSvg };

const book = document.getElementById("book");
const textEl = document.getElementById("text");
textEl.textContent = BASE_TEXT;

const cards = [];
function build(item, i) {
  const o = { displaySize: item.size, palette, blend: 0.5, simplify: true, ...OPTS[item.asset] };
  if (OPTS[item.asset]?.blend === 0) o.blend = 0;
  const card = paperize(sources[item.asset], o);
  const slot = document.createElement("div");
  slot.className = "slot";
  if (item.flat) {
    slot.classList.add("flat");
    Object.assign(slot.style, { left: card.viewBox[0] * card.scale + "px", top: card.viewBox[1] * card.scale + "px", width: card.width + "px", height: card.height + "px" });
    slot.append(card.svg);
    return { ...item, card, slot };
  }
  slot.style.left = item.x + "px"; slot.style.top = item.y + "px";
  slot.style.setProperty("--delay", `${0.06 * i}s`);
  const w = card.width, h = card.height;
  slot.innerHTML = `<img class="shadow" src="${card.silhouetteURL}" style="width:${w}px;height:${h}px;left:${-w / 2}px">
    <div class="contact" style="width:${w * 0.7}px;left:${-w * 0.35}px"></div>
    <div class="card" style="width:${w}px;height:${h}px;left:${-w / 2}px;--jit:${((i * 37) % 7 - 3) * 0.45}deg"></div>`;
  slot.querySelector(".card").append(card.svg);
  if (item.flip) { card.svg.style.transform = "scaleX(-1)"; slot.querySelector(".shadow").style.scale = "-1 1"; }
  return { ...item, card, slot };
}

SCENE.forEach((item, i) => {
  const c = build(item, i);
  cards.push(c);
  book.append(c.slot);
});
requestAnimationFrame(() => requestAnimationFrame(() => book.classList.add("up")));

const pipCard = () => cards.find(c => c.asset === "fox")?.card;

// ---------- Night / Day switching ----------
let isNight = false;
async function setTime(mode, duration = 1200) {
  isNight = mode === "night";
  nightPage(book, isNight);
  document.querySelectorAll("[data-time]").forEach(b => b.classList.toggle("on", b.dataset.time === mode));
  await Promise.all(cards.map(c => isNight ? nightify(c.card, { amount: 1, duration }) : daylight(c.card, { duration })));
}

// ---------- Accessories ----------
let curAcc = "none";
function setAccessory(kind) {
  const pip = pipCard();
  if (!pip) return;
  detach(pip);
  curAcc = kind || "none";
  if (curAcc !== "none" && Object.hasOwn(accSvgs, curAcc)) {
    attach(pip, "head", accSvgs[curAcc], { kind: curAcc });
    textEl.textContent = Object.hasOwn(MENTIONS, curAcc) ? MENTIONS[curAcc] : BASE_TEXT;
  } else {
    textEl.textContent = BASE_TEXT;
  }
  document.querySelectorAll("[data-acc]").forEach(b => b.classList.toggle("on", b.dataset.acc === curAcc));
}

// ---------- Head pose test (verifies attached accessory rotates cleanly with head) ----------
function setHeadTilt(deg) {
  const pip = pipCard();
  if (!pip) return;
  const head = pip.svg.querySelector('.part[data-part="head"]');
  if (!head) return;
  const b = head.getBBox();
  const px = (b.x + b.width * 0.20).toFixed(1), py = (b.y + b.height * 0.78).toFixed(1);
  const headGroup = [...pip.svg.querySelectorAll(".art .part")].filter(
    g => !g.dataset.accessory && /^(head|muzzle|eye|nose|.*ear.*)$/i.test(g.dataset.part || "")
  );
  for (const el of headGroup) {
    if (Math.abs(deg) > 0.1) {
      el.style.transformBox = "view-box";
      el.style.transformOrigin = `${px}px ${py}px`;
      el.style.transform = `rotate(${deg}deg)`;
    } else {
      el.style.transformBox = "";
      el.style.transformOrigin = "";
      el.style.transform = "";
    }
  }
  syncAttachments(pip);
  document.querySelectorAll("[data-head]").forEach(b => b.classList.toggle("on", +b.dataset.head === deg));
}

// ---------- Panel wiring ----------
document.getElementById("panel").addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.time) setTime(b.dataset.time);
  else if (b.dataset.acc) setAccessory(b.dataset.acc);
  else if (b.dataset.head !== undefined) setHeadTilt(+b.dataset.head);
});

// ---------- Tap-to-wiggle & swatch recolour (works on accessories too!) ----------
const SWATCHES = ["#a3412c", "#c8632f", "#e0893f", "#dcaa45", "#e3a49a", "#9b6fb0", "#6f9fb0", "#41687a", "#6f8f4e", "#2f4b3c", "#835a3c", "#fbf4e2"];
const sameThing = (part, name) => part === name || part.startsWith(name + " ");
function applyColour(asset, name, hex) {
  const els = cards.filter(c => c.asset === asset).flatMap(c => [...c.card.svg.querySelectorAll(".part")].filter(g => sameThing(g.dataset.part, name)));
  const shapes = els.flatMap(g => [...g.children]);
  if (!shapes.length) return;
  const Ls = shapes.map(s => hexToLab(s.getAttribute("fill")));
  const meanL = Ls.reduce((a, l) => a + l[0], 0) / Ls.length, t = hexToLab(hex);
  shapes.forEach((s, k) => s.setAttribute("fill", labToHex([t[0] + (Ls[k][0] - meanL) * 0.8, t[1], t[2]])));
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
  const r = c.card.svg.getBoundingClientRect(), right = r.right + 266 < innerWidth;
  picker.style.left = (right ? r.right + 16 : Math.max(8, r.left - 266)) + "px";
  picker.style.top = Math.max(8, Math.min(r.top - 40, innerHeight - 190)) + "px";
  picker.classList.remove("open"); void picker.offsetWidth; picker.classList.add("open");
  picker.onclick = ev => {
    const hex = ev.target.dataset.c; if (!hex) return;
    applyColour(c.asset, g.dataset.part, hex);
    c.card.svg.querySelectorAll(".part").forEach(p => sameThing(p.dataset.part, g.dataset.part) && wiggle(p));
    picker.classList.remove("open");
  };
});
document.addEventListener("click", e => { if (!picker.contains(e.target) && !e.target.closest(".part")) picker.classList.remove("open"); });

// ---------- Mouse tilt ----------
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

// ---------- Initial query state ----------
const dur = q.get("instant") === "1" ? 0 : 1200;
if (q.get("acc")) setAccessory(q.get("acc"));
if (q.has("tiltHead")) setHeadTilt(+q.get("tiltHead"));
if (q.get("mode") === "night") await setTime("night", dur);

window.__demo = { setTime, setAccessory, setHeadTilt, cards, pipCard };
window.__ready = true;
