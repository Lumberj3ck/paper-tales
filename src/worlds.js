// Paper Tales Multi-World Atmospheric Stage Engine
// 7 handcrafted storybook worlds: bookbinding cloth, sunlit editorial reading desk,
// multi-layer 3D pop-up sky & mid-ridge dioramas (day, golden-hour dusk & starlit night),
// printed deckle ground plates, automatic foreground framing tufts — 100% pure-vector, zero SVG filters.

const HAS_WATER_RE = /bridge|river|pond|boat|lilypad|frog|reeds|ship|mermaid|coral|lighthouse|iceberg|penguin/i;

// ---------- shared helper builders ----------
const svgWrap = (vb, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${body}</svg>`;

function stageContext(pageData) {
  const time = pageData?.time || "day";
  const cards = pageData?.cards || [];
  const hasMoonCard = cards.some(c => /\bmoon\b/i.test(c.asset));
  const hasSunCard = cards.some(c => /\bsun\b/i.test(c.asset));
  return {
    time,
    isDusk: time === "dusk",
    isNight: time === "night",
    hasMoonCard,
    hasSunCard,
  };
}

// Classic scalloped paper-theatre sky arch + smooth stratified atmospheric paper bands
// All strata stay strictly flush within x=24..1176 & y=148..380 so the outer die-cut border stays razor crisp.
function skyStrata(zenith, upper, mid, horizon, glow = null) {
  return `
    <g><!--sky canopy--><path d="M24 380 L24 148 C96 74 224 38 380 48 C510 18 690 18 820 48 C976 38 1104 74 1176 148 L1176 380Z" fill="${zenith}"/></g>
    <g><!--sky band--><path d="M24 380 L24 156 C240 120 470 112 600 114 C730 112 960 120 1176 156 L1176 380Z" fill="${upper}"/></g>
    <g><!--sky band--><path d="M24 380 L24 198 C250 166 476 158 600 160 C724 158 950 166 1176 198 L1176 380Z" fill="${mid}"/></g>
    <g><!--horizon band--><path d="M24 380 L24 240 C260 212 480 206 600 208 C720 206 940 212 1176 240 L1176 380Z" fill="${horizon}"/></g>
    ${glow ? `<g><!--horizon band--><path d="M24 380 L24 276 C280 250 488 244 600 246 C712 244 920 250 1176 276 L1176 380Z" fill="${glow}"/></g>` : ""}`;
}

// Sun with soft concentric translucent paper halo rings & subtle sky bloom (omitted cleanly when page has its own moon/sun card)
// Halo radius stays safely inside the scalloped arch shoulders so <use class="cut-border"> stays razor crisp.
function sunWithHalo(cx, cy, r, { outer, core, halo, rays = true, omitDisc = false } = {}) {
  if (omitDisc) return "";
  const rOuter = Math.round(r * 1.44);
  const rMid = Math.round(r * 1.22);
  const rayTip = Math.round(r * 1.56);
  const rayBase = Math.round(r * 1.12);
  const haloBlock = `<g><!--sky halo-->
    <circle cx="${cx}" cy="${cy}" r="${rOuter}" fill="${halo}" fill-opacity="0.26"/>
    <circle cx="${cx}" cy="${cy}" r="${rMid}" fill="${halo}" fill-opacity="0.38"/>
    ${rays ? `
      <polygon points="${cx},${cy - rayTip} ${cx - 6},${cy - rayBase} ${cx + 6},${cy - rayBase}" fill="${halo}" fill-opacity="0.42"/>
      <polygon points="${cx - Math.round(rayTip * 0.84)},${cy - Math.round(rayTip * 0.52)} ${cx - Math.round(rayBase * 0.78)},${cy - Math.round(rayBase * 0.6)} ${cx - Math.round(rayBase * 0.9)},${cy - Math.round(rayBase * 0.36)}" fill="${halo}" fill-opacity="0.36"/>
      <polygon points="${cx + Math.round(rayTip * 0.84)},${cy - Math.round(rayTip * 0.52)} ${cx + Math.round(rayBase * 0.9)},${cy - Math.round(rayBase * 0.36)} ${cx + Math.round(rayBase * 0.78)},${cy - Math.round(rayBase * 0.6)}" fill="${halo}" fill-opacity="0.36"/>
      <polygon points="${cx - rayTip},${cy + 2} ${cx - rayBase},${cy - 5} ${cx - rayBase},${cy + 7}" fill="${halo}" fill-opacity="0.32"/>
      <polygon points="${cx + rayTip},${cy + 2} ${cx + rayBase},${cy + 7} ${cx + rayBase},${cy - 5}" fill="${halo}" fill-opacity="0.32"/>
    ` : ""}
  </g>`;
  return `${haloBlock}
    <g><!--sun--><circle cx="${cx}" cy="${cy}" r="${r}" fill="${outer}"/><circle cx="${cx}" cy="${cy}" r="${Math.round(r * 0.74)}" fill="${core}"/></g>`;
}

// Delicate twilight & night constellation tracery (lines separated from glowing stars so night.js glow stays pinpoint!)
function constellationLayer(mode = "night", starColor = "#fcf6e2", accentStar = "#f6d67a") {
  const isDusk = mode === "dusk";
  const lineOp = isDusk ? "0.18" : "0.34";
  const starOp = isDusk ? "0.72" : "0.96";
  return `
    <g><!--celestial tracery-->
      <path d="M188 126 L236 96 L292 108 L344 76" fill="none" stroke="${starColor}" stroke-opacity="${lineOp}" stroke-width="1.35" stroke-linecap="round"/>
      <path d="M846 84 L902 104 L962 82 L1022 114" fill="none" stroke="${starColor}" stroke-opacity="${lineOp}" stroke-width="1.35" stroke-linecap="round"/>
      ${!isDusk ? `<path d="M518 76 L576 62 L636 80 L692 64" fill="none" stroke="${starColor}" stroke-opacity="0.28" stroke-width="1.2" stroke-linecap="round"/>` : ""}
    </g>
    <g><!--stars-->
      <path d="M236 86 L239 93 L246 96 L239 99 L236 106 L233 99 L226 96 L233 93Z" fill="${starColor}" fill-opacity="${starOp}"/>
      <path d="M962 72 L965 79 L972 82 L965 85 L962 92 L959 85 L952 82 L959 79Z" fill="${accentStar}" fill-opacity="${starOp}"/>
      ${!isDusk ? `<path d="M576 52 L579 59 L586 62 L579 65 L576 72 L573 65 L566 62 L573 59Z" fill="${accentStar}" fill-opacity="0.96"/>` : ""}
      <circle cx="188" cy="126" r="3" fill="${starColor}" fill-opacity="${starOp}"/>
      <circle cx="292" cy="108" r="2.6" fill="${accentStar}" fill-opacity="${starOp}"/>
      <circle cx="344" cy="76" r="3.2" fill="${starColor}" fill-opacity="${starOp}"/>
      <circle cx="846" cy="84" r="3.1" fill="${starColor}" fill-opacity="${starOp}"/>
      <circle cx="902" cy="104" r="2.5" fill="${starColor}" fill-opacity="${starOp}"/>
      <circle cx="1022" cy="114" r="3" fill="${accentStar}" fill-opacity="${starOp}"/>
      ${!isDusk ? `
        <circle cx="518" cy="76" r="2.6" fill="${starColor}" fill-opacity="0.9"/>
        <circle cx="636" cy="80" r="2.4" fill="${starColor}" fill-opacity="0.88"/>
        <circle cx="692" cy="64" r="3" fill="${accentStar}" fill-opacity="0.92"/>
        <circle cx="426" cy="112" r="2.2" fill="${starColor}" fill-opacity="0.75"/>
        <circle cx="764" cy="118" r="2.3" fill="${accentStar}" fill-opacity="0.78"/>
      ` : ""}
    </g>`;
}

// ---------- delicate botanical foreground corner sprigs ----------
function forestTuftLeft() {
  return svgWrap("0 0 180 140", `
    <g><!--graceful fern blades--><path d="M24 134 C18 96 28 54 50 24 C40 62 38 98 44 134Z" fill="#3b5f43"/>
      <path d="M44 134 C46 92 64 56 92 34 C74 68 64 102 64 134Z" fill="#567d4b"/>
      <path d="M12 134 C20 104 34 86 52 72 C40 96 34 116 32 134Z" fill="#6f904f"/>
      <path d="M62 134 C76 102 100 84 130 74 C106 96 90 116 84 134Z" fill="#8ca65c"/>
      <path d="M88 134 C108 114 130 106 156 104 C134 116 118 126 110 134Z" fill="#6f904f"/></g>
    <g><!--berry sprig--><path d="M68 134 C72 106 84 86 98 70" fill="none" stroke="#42674a" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="98" cy="70" r="4.5" fill="#c8632f"/><circle cx="88" cy="80" r="4" fill="#a3412c"/><circle cx="105" cy="82" r="3.8" fill="#deab43"/></g>
    <g><!--tiny buttercup bud--><path d="M112 134 C118 114 128 102 138 94" fill="none" stroke="#567d4b" stroke-width="2" stroke-linecap="round"/>
      <circle cx="138" cy="94" r="4.2" fill="#e5a49a"/><circle cx="138" cy="94" r="1.8" fill="#fcf5e5"/></g>
  `);
}
function forestTuftRight() {
  return svgWrap("0 0 180 140", `
    <g><!--graceful fern blades--><path d="M156 134 C162 96 150 54 126 24 C138 62 140 98 134 134Z" fill="#375941"/>
      <path d="M134 134 C130 94 112 58 84 38 C102 72 112 102 114 134Z" fill="#5b814d"/>
      <path d="M168 134 C158 104 144 86 126 74 C138 98 144 116 146 134Z" fill="#8ea75e"/>
      <path d="M110 134 C94 106 70 92 42 86 C68 104 84 118 92 134Z" fill="#9fb56c"/></g>
    <g><!--dainty toadstool--><path d="M64 134 C65 120 67 114 70 112 L75 112 C78 114 79 120 80 134Z" fill="#f3e4c3"/>
      <path d="M56 115 C56 99 88 99 88 115 C78 118 66 118 56 115Z" fill="#c8632f"/>
      <circle cx="67" cy="107" r="2.2" fill="#fcf5e5"/><circle cx="77" cy="109" r="1.9" fill="#fcf5e5"/></g>
  `);
}

function desertTuftLeft() {
  return svgWrap("0 0 180 136", `
    <g><!--golden desert grass--><path d="M22 130 C16 92 26 52 46 24 C36 60 34 94 38 130Z" fill="#d99b4a"/>
      <path d="M38 130 C44 88 64 52 94 32 C74 66 60 98 58 130Z" fill="#e6ba6a"/>
      <path d="M56 130 C70 94 94 74 126 62 C100 86 84 108 78 130Z" fill="#9bb07b"/>
      <path d="M74 130 C96 106 122 96 150 92 C126 106 108 118 98 130Z" fill="#d99b4a"/>
      <path d="M14 130 C22 104 34 86 50 74 C38 96 32 114 30 130Z" fill="#779060"/></g>
    <g><!--desert rosebud--><path d="M98 130 C104 104 114 88 126 76" fill="none" stroke="#6e8656" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="126" cy="76" r="4.6" fill="#c94648"/><circle cx="125" cy="75" r="2" fill="#f2a96b"/></g>
    <g><!--smooth pebbles--><ellipse cx="48" cy="128" rx="18" ry="7" fill="#c87436"/><ellipse cx="76" cy="129" rx="13" ry="5.5" fill="#deb577"/></g>
  `);
}
function desertTuftRight() {
  return svgWrap("0 0 180 136", `
    <g><!--golden desert grass--><path d="M158 130 C164 92 152 52 132 24 C142 60 144 94 140 130Z" fill="#d99b4a"/>
      <path d="M140 130 C134 88 114 54 84 36 C104 68 118 100 120 130Z" fill="#e6ba6a"/>
      <path d="M122 130 C106 96 82 78 52 68 C78 90 94 110 100 130Z" fill="#9bb07b"/>
      <path d="M104 130 C82 108 58 98 30 96 C54 108 72 118 82 130Z" fill="#779060"/></g>
    <g><!--star flower sprig--><path d="M84 130 C78 104 68 88 56 76" fill="none" stroke="#6e8656" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="56" cy="76" r="4.2" fill="#e8c85e"/><circle cx="56" cy="76" r="1.8" fill="#fdf6e6"/></g>
    <g><!--smooth pebbles--><ellipse cx="132" cy="128" rx="18" ry="7" fill="#b65232"/><ellipse cx="104" cy="129" rx="12" ry="5" fill="#deb577"/></g>
  `);
}

function wonderlandTuftLeft() {
  return svgWrap("0 0 180 142", `
    <g><!--garden stems & leaves--><path d="M24 136 C20 96 32 58 54 30 C44 66 42 100 46 136Z" fill="#2f8545"/>
      <path d="M46 136 C54 96 74 64 102 44 C82 76 70 106 68 136Z" fill="#4da852"/>
      <path d="M68 136 C84 104 108 86 138 78 C114 100 98 118 92 136Z" fill="#82c75a"/>
      <path d="M14 136 C22 106 36 90 54 80 C40 102 34 118 32 136Z" fill="#4da852"/>
      <path d="M74 136 C80 104 94 82 112 64" fill="none" stroke="#2f8545" stroke-width="2.4" stroke-linecap="round"/></g>
    <g><!--delicate tea roses--><circle cx="66" cy="72" r="8.5" fill="#e03547"/><circle cx="64" cy="71" r="4.5" fill="#f4a9ba"/><circle cx="65" cy="71" r="2" fill="#c42238"/>
      <circle cx="112" cy="64" r="7.5" fill="#e56b8b"/><circle cx="111" cy="63" r="3.6" fill="#fdf7ee"/>
      <circle cx="128" cy="104" r="6" fill="#f4cf65"/><circle cx="128" cy="104" r="2.6" fill="#fdf7ee"/></g>
  `);
}
function wonderlandTuftRight() {
  return svgWrap("0 0 180 142", `
    <g><!--garden stems & leaves--><path d="M156 136 C160 96 148 58 126 30 C136 66 138 100 134 136Z" fill="#2f8545"/>
      <path d="M134 136 C126 96 106 64 78 44 C98 76 110 106 112 136Z" fill="#4da852"/>
      <path d="M112 136 C96 104 72 86 42 78 C66 100 82 118 88 136Z" fill="#82c75a"/>
      <path d="M106 136 C100 104 86 82 68 64" fill="none" stroke="#2f8545" stroke-width="2.4" stroke-linecap="round"/></g>
    <g><!--delicate roses & lavender--><circle cx="116" cy="72" r="8.5" fill="#c42238"/><circle cx="115" cy="71" r="4.2" fill="#f4a9ba"/>
      <circle cx="68" cy="64" r="7" fill="#9676ba"/><circle cx="68" cy="64" r="3.2" fill="#fdf7ee"/>
      <circle cx="56" cy="104" r="6" fill="#e03547"/><circle cx="56" cy="104" r="2.5" fill="#f4a9ba"/></g>
  `);
}

function winterTuftLeft() {
  return svgWrap("0 0 184 136", `
    <g><!--snow-dusted twigs--><path d="M36 126 C40 94 50 64 66 36" fill="none" stroke="#5d6f7a" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M46 92 C60 80 74 74 88 70" fill="none" stroke="#5d6f7a" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M54 66 C42 56 34 48 26 44" fill="none" stroke="#5d6f7a" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M24 126 C30 100 44 82 62 72 C48 94 42 112 40 126Z" fill="#355854"/>
      <path d="M68 126 C80 102 98 88 122 82 C102 100 90 114 86 126Z" fill="#577c75"/></g>
    <g><!--soft frost dusting--><path d="M52 46 C58 38 66 34 72 34 C66 42 60 46 52 46Z" fill="#fcfaf5"/>
      <path d="M64 78 C74 70 84 68 94 70 C84 76 74 78 64 78Z" fill="#fcfaf5"/>
      <path d="M8 130 C28 108 62 102 98 110 C124 116 144 122 162 130Z" fill="#eef4fa"/>
      <path d="M18 130 C42 118 76 116 112 122 C128 124 140 127 150 130Z" fill="#d9e7f4"/></g>
    <g><!--winter holly berries--><circle cx="96" cy="96" r="4.2" fill="#d45550"/><circle cx="105" cy="101" r="3.8" fill="#a63132"/><circle cx="101" cy="90" r="3.4" fill="#d45550"/></g>
  `);
}
function winterTuftRight() {
  return svgWrap("0 0 184 136", `
    <g><!--snow-dusted twigs--><path d="M148 126 C144 94 134 64 118 36" fill="none" stroke="#5d6f7a" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M138 92 C124 80 110 74 96 70" fill="none" stroke="#5d6f7a" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M130 66 C142 56 150 48 158 44" fill="none" stroke="#5d6f7a" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M160 126 C154 100 140 82 122 72 C136 94 142 112 144 126Z" fill="#355854"/>
      <path d="M116 126 C104 102 86 88 62 82 C82 100 94 114 98 126Z" fill="#577c75"/></g>
    <g><!--soft frost dusting--><path d="M132 46 C126 38 118 34 112 34 C118 42 124 46 132 46Z" fill="#fcfaf5"/>
      <path d="M120 78 C110 70 100 68 90 70 C100 76 110 78 120 78Z" fill="#fcfaf5"/>
      <path d="M176 130 C156 108 122 102 86 110 C60 116 40 122 22 130Z" fill="#eef4fa"/>
      <path d="M166 130 C142 118 108 116 72 122 C56 124 44 127 34 130Z" fill="#cfe2f3"/></g>
    <g><!--winter holly berries--><circle cx="88" cy="96" r="4.2" fill="#d45550"/><circle cx="79" cy="101" r="3.8" fill="#f5cf72"/><circle cx="83" cy="90" r="3.4" fill="#a63132"/></g>
  `);
}

function oceanTuftLeft() {
  return svgWrap("0 0 184 136", `
    <g><!--graceful sea kelp--><path d="M28 130 C18 102 36 74 28 42 C24 30 34 24 40 34 C48 64 36 96 42 130Z" fill="#2d8381"/>
      <path d="M48 130 C44 96 66 72 64 40 C64 30 74 28 76 40 C78 72 60 98 62 130Z" fill="#52b3aa"/>
      <path d="M68 130 C76 104 94 88 114 78 C98 98 86 114 82 130Z" fill="#7ec9be"/></g>
    <g><!--delicate coral sprig--><path d="M96 130 C100 108 110 94 124 84" fill="none" stroke="#e4725e" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M108 104 C104 92 104 84 108 76" fill="none" stroke="#f4a28c" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M114 96 C124 92 132 92 138 96" fill="none" stroke="#f4a28c" stroke-width="2.4" stroke-linecap="round"/></g>
    <g><!--fluted scallop shell--><path d="M38 130 C38 112 68 112 68 130Z" fill="#f4e7cb"/>
      <path d="M53 130 L45 117" stroke="#d5be94" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M53 130 L53 115" stroke="#d5be94" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M53 130 L61 117" stroke="#d5be94" stroke-width="1.4" stroke-linecap="round"/></g>
  `);
}
function oceanTuftRight() {
  return svgWrap("0 0 184 136", `
    <g><!--graceful sea kelp--><path d="M156 130 C166 102 148 74 156 42 C160 30 150 24 144 34 C136 64 148 96 142 130Z" fill="#296994"/>
      <path d="M136 130 C140 96 118 72 120 40 C120 30 110 28 108 40 C106 72 124 98 122 130Z" fill="#52b3aa"/>
      <path d="M116 130 C108 104 90 88 70 78 C86 98 98 114 102 130Z" fill="#7ec9be"/></g>
    <g><!--scallop shell & tiny starfish--><path d="M114 130 C114 112 144 112 144 130Z" fill="#f4e7cb"/>
      <path d="M129 130 L121 117" stroke="#d5be94" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M129 130 L129 115" stroke="#d5be94" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M129 130 L137 117" stroke="#d5be94" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M84 110 L87 118 L96 119 L89 124 L91 131 L84 127 L77 131 L79 124 L72 119 L81 118Z" fill="#f4a28c"/></g>
  `);
}

function meadowTuftLeft() {
  return svgWrap("0 0 180 140", `
    <g><!--slender spring grass--><path d="M22 134 C18 96 28 58 48 28 C38 64 36 100 42 134Z" fill="#5c8c3d"/>
      <path d="M44 134 C50 92 70 60 98 38 C78 72 66 102 64 134Z" fill="#89b555"/>
      <path d="M66 134 C82 104 106 88 136 80 C112 100 96 116 90 134Z" fill="#b8d47b"/>
      <path d="M14 134 C22 106 34 90 50 78 C38 100 32 118 30 134Z" fill="#89b555"/></g>
    <g><!--wildflower buds--><path d="M62 134 C64 108 70 90 78 74" fill="none" stroke="#5c8c3d" stroke-width="2" stroke-linecap="round"/>
      <circle cx="78" cy="74" r="6.5" fill="#fef8e6"/><circle cx="78" cy="74" r="3" fill="#f1c754"/>
      <path d="M98 134 C104 112 112 98 124 88" fill="none" stroke="#5c8c3d" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="124" cy="88" r="5.5" fill="#c5a0d9"/><circle cx="124" cy="88" r="2.3" fill="#fef8e6"/>
      <circle cx="136" cy="108" r="4.5" fill="#f1c754"/></g>
  `);
}
function meadowTuftRight() {
  return svgWrap("0 0 180 140", `
    <g><!--slender spring grass--><path d="M158 134 C162 96 152 58 132 28 C142 64 144 100 138 134Z" fill="#5c8c3d"/>
      <path d="M136 134 C130 92 110 60 82 38 C102 72 114 102 116 134Z" fill="#89b555"/>
      <path d="M114 134 C98 104 74 88 44 80 C68 100 84 116 90 134Z" fill="#b8d47b"/></g>
    <g><!--wildflower buds--><path d="M118 134 C116 108 110 90 102 74" fill="none" stroke="#5c8c3d" stroke-width="2" stroke-linecap="round"/>
      <circle cx="102" cy="74" r="6.5" fill="#fef8e6"/><circle cx="102" cy="74" r="3" fill="#daa132"/>
      <path d="M82 134 C76 112 68 98 56 88" fill="none" stroke="#5c8c3d" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="56" cy="88" r="5.5" fill="#e9a9b3"/><circle cx="56" cy="88" r="2.2" fill="#fef8e6"/>
      <circle cx="44" cy="108" r="4.5" fill="#946bb5"/></g>
  `);
}

function starlightTuftLeft() {
  return svgWrap("0 0 180 140", `
    <g><!--twilight ferns--><path d="M22 134 C18 96 30 58 52 28 C42 64 40 100 44 134Z" fill="#31646c"/>
      <path d="M46 134 C54 94 74 62 102 42 C82 74 70 104 68 134Z" fill="#445d92"/>
      <path d="M68 134 C86 104 110 90 140 84 C116 102 100 118 94 134Z" fill="#539496"/></g>
    <g><!--starlit lantern buds--><path d="M74 134 C80 108 90 90 104 76" fill="none" stroke="#445d92" stroke-width="2" stroke-linecap="round"/>
      <path d="M104 68 L106 74 L112 76 L106 78 L104 84 L102 78 L96 76 L102 74Z" fill="#f5d272"/>
      <circle cx="66" cy="78" r="4" fill="#f8f4e4"/><circle cx="128" cy="102" r="3.6" fill="#e4ab45"/></g>
  `);
}
function starlightTuftRight() {
  return svgWrap("0 0 180 140", `
    <g><!--moonlit ferns--><path d="M158 134 C162 96 150 58 128 28 C138 64 140 100 136 134Z" fill="#273968"/>
      <path d="M134 134 C126 94 106 62 78 42 C98 74 110 104 112 134Z" fill="#539496"/>
      <path d="M112 134 C94 104 70 90 40 84 C64 102 80 118 86 134Z" fill="#744464"/></g>
    <g><!--starlit lantern buds--><path d="M106 134 C100 108 90 90 76 76" fill="none" stroke="#539496" stroke-width="2" stroke-linecap="round"/>
      <path d="M76 68 L78 74 L84 76 L78 78 L76 84 L74 78 L68 76 L74 74Z" fill="#f5d272"/>
      <circle cx="114" cy="78" r="4" fill="#f8f4e4"/><circle cx="52" cy="102" r="3.6" fill="#e4ab45"/></g>
  `);
}

// ---------- helper: ground deckle path & river ----------
const DECKLE_OUTLINE = "M32 36 C280 24 920 22 1208 36 L1208 474 C1152 496 1094 474 1034 492 C966 512 904 488 842 504 C764 522 702 498 622 514 C562 526 518 500 458 502 C382 504 330 520 250 506 C172 494 102 512 32 496Z";

function riverLayer(riverX, waterFill = "#74a8b8", rippleFill = "#d8ecee", bankFill = null, deepFill = null) {
  if (riverX == null) return "";
  const dx = Math.round(riverX - 790);
  return `
    ${bankFill ? `<g><!--river bank--><path transform="translate(${dx} 0)" d="M698 36 C686 108 728 150 716 220 C706 290 746 330 738 400 C732 452 756 482 776 506 L912 500 C886 472 866 442 868 396 C872 330 834 290 838 222 C844 150 806 102 806 36Z" fill="${bankFill}"/></g>` : ""}
    <g><!--river--><path transform="translate(${dx} 0)" d="M712 36 C700 108 742 150 730 220 C720 290 760 330 752 400 C746 450 770 480 790 504 L896 498 C870 470 850 440 852 396 C856 330 818 290 822 222 C828 150 790 104 790 36Z" fill="${waterFill}"/>
      ${deepFill ? `<path transform="translate(${dx} 0)" d="M726 36 C716 108 756 150 744 220 C736 290 776 330 768 400 C764 446 786 476 806 502 L866 498 C842 472 824 442 826 396 C830 330 794 290 798 222 C804 150 770 104 770 36Z" fill="${deepFill}" fill-opacity="0.34"/>` : ""}
    </g>
    <g><!--water ripple-->
      <path transform="translate(${dx} 0)" d="M744 128 C762 124 776 130 792 127 L793 131 C776 134 762 128 745 132Z" fill="${rippleFill}" fill-opacity="0.88"/>
      <path transform="translate(${dx} 0)" d="M746 196 C766 192 784 200 800 196 L801 201 C784 205 766 197 747 201Z" fill="${rippleFill}"/>
      <path transform="translate(${dx} 0)" d="M748 308 C770 304 790 312 806 308 L807 313 C790 317 770 309 749 313Z" fill="${rippleFill}"/>
      <path transform="translate(${dx} 0)" d="M788 438 C812 434 832 442 852 438 L853 443 C832 447 812 439 789 443Z" fill="${rippleFill}"/>
    </g>`;
}

// ---------- THE 7 STORYBOOK WORLDS ----------
export const WORLDS = {
  forest: {
    name: "forest",
    label: "Whispering Wood",
    tagline: "Mossy trails, golden sunbeams & tall pines",
    palette: "forest",
    cloth: "#7b2f2b",
    cloth2: "#541d1a",
    clothHighlight: "#9b433b",
    foil: "#ecd08c",
    accent: "#c8632f",
    table1: "#f3ede2",
    table2: "#e1d7c6",
    lampGlow: "rgba(255, 251, 240, 0.78)",
    duskTable1: "#ebd8cc",
    duskTable2: "#d2bbb0",
    duskLampGlow: "rgba(255, 224, 186, 0.62)",
    swatches: ["#a3412c", "#c8632f", "#e0893f", "#deab43", "#e5a49a", "#9b6fb0", "#6f9fb0", "#41687a", "#6f8f4e", "#2d4939", "#835a3c", "#fcf5e5"],
    skySVG({ pageData } = {}) {
      const { isDusk, isNight, hasMoonCard, hasSunCard } = stageContext(pageData);
      const strata = isDusk
        ? skyStrata("#c8b6be", "#e2bfa9", "#f0b98c", "#f6cb94", "#fae0ad")
        : skyStrata("#cfe0de", "#dfeadb", "#eee9d2", "#f6eed9", "#fbf3df");
      const cloudTop = isDusk ? "#fbe5cc" : "#fcf7ea";
      const cloudShade = isDusk ? "#e8b498" : "#dce2d4";
      const sun = isDusk
        ? sunWithHalo(904, 140, 44, { outer: "#e88b4e", core: "#f9d586", halo: "#f8c780", rays: true, omitDisc: hasMoonCard || hasSunCard })
        : sunWithHalo(908, 126, 44, { outer: "#edbd58", core: "#fae08e", halo: "#f8df8c", rays: true, omitDisc: hasMoonCard || hasSunCard });
      const peakMain = isDusk ? "#9a7d84" : "#a9bea0";
      const peakLight = isDusk ? "#c79e92" : "#c6d4b7";
      const ridgeFar = isDusk ? "#7d6b64" : "#89a36f";
      const ridgeCrest = isDusk ? "#e5ae7e" : "#cad8a8";
      const birdStroke = isDusk ? "#6b4744" : "#6c5d4e";
      return svgWrap("0 0 1200 380", `
        ${strata}
        ${isDusk || isNight ? constellationLayer(isDusk ? "dusk" : "night", "#fdf2d8", "#f7cf78") : ""}
        ${sun}
        <g><!--soft clouds-->
          <path d="M126 146 C126 122 154 108 178 116 C192 94 236 94 252 116 C274 114 292 126 292 146Z" fill="${cloudTop}"/>
          <path d="M130 146 C170 136 248 136 288 146Z" fill="${cloudShade}" fill-opacity="0.72"/>
          <path d="M510 112 C510 90 536 78 558 86 C572 68 612 70 626 88 C646 86 664 98 664 112Z" fill="${cloudTop}"/>
          <path d="M516 112 C558 103 620 103 658 112Z" fill="${cloudShade}" fill-opacity="0.7"/>
        </g>
        <g><!--alpine peaks-->
          <path d="M0 380 L0 248 L118 176 L224 226 L354 146 L478 212 L610 130 L736 196 L856 152 L998 206 L1116 154 L1200 198 L1200 380Z" fill="${peakMain}"/>
          <path d="M118 176 L158 214 L118 228Z" fill="${peakLight}" fill-opacity="0.58"/>
          <path d="M354 146 L408 198 L348 220Z" fill="${peakLight}" fill-opacity="0.58"/>
          <path d="M610 130 L674 188 L602 214Z" fill="${peakLight}" fill-opacity="0.62"/>
          <path d="M856 152 L914 198 L850 218Z" fill="${peakLight}" fill-opacity="0.55"/>
          <path d="M1116 154 L1164 194 L1112 214Z" fill="${peakLight}" fill-opacity="0.55"/>
        </g>
        <g><!--distant pines-->
          <path d="M192 246 L206 206 L220 246Z" fill="${isDusk ? "#6e5a5a" : "#789262"}"/>
          <path d="M214 252 L228 216 L242 252Z" fill="${isDusk ? "#6e5a5a" : "#789262"}"/>
          <path d="M744 212 L758 174 L772 212Z" fill="${isDusk ? "#6e5a5a" : "#789262"}"/>
          <path d="M768 216 L780 184 L792 216Z" fill="${isDusk ? "#6e5a5a" : "#789262"}"/>
          <path d="M1032 232 L1046 192 L1060 232Z" fill="${isDusk ? "#6e5a5a" : "#789262"}"/>
        </g>
        <g><!--far pine ridge-->
          <path d="M0 380 L0 264 C130 202 254 188 386 226 C496 258 588 184 714 166 C842 148 944 218 1054 208 C1120 202 1164 188 1200 180 L1200 380Z" fill="${ridgeFar}"/>
        </g>
        <g><!--crest highlight-->
          <path d="M0 266 C130 204 254 190 386 228 C496 260 588 186 714 168 C842 150 944 220 1054 210 C1120 204 1164 190 1200 182 L1200 190 C1164 198 1120 211 1054 217 C944 227 842 159 714 176 C588 194 496 267 386 235 C254 198 130 212 0 274Z" fill="${ridgeCrest}" fill-opacity="0.58"/>
        </g>
        <g class="pt-day-birds"><!--distant birds-->
          <path d="M356 106 Q366 96 376 106 Q386 96 396 106" fill="none" stroke="${birdStroke}" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M412 126 Q420 118 428 126 Q436 118 444 126" fill="none" stroke="${birdStroke}" stroke-width="2.2" stroke-linecap="round"/>
        </g>
      `);
    },
    midRidgeSVG({ pageData } = {}) {
      const { isDusk } = stageContext(pageData);
      const pineDark = isDusk ? "#4c5447" : "#4b7150";
      const pineMid = isDusk ? "#5e644e" : "#5e8355";
      const hillBack = isDusk ? "#6e7a4d" : "#6c8d4d";
      const hillFront = isDusk ? "#8c935a" : "#8ba55d";
      const rim = isDusk ? "#efc18c" : "#dce3b2";
      return svgWrap("0 0 1180 210", `
        <g><!--midland pines-->
          <path d="M58 164 L86 92 L114 164Z" fill="${pineDark}"/>
          <path d="M102 168 L136 82 L170 168Z" fill="${pineMid}"/>
          <path d="M156 168 L182 106 L208 168Z" fill="${pineDark}"/>
          <path d="M968 166 L994 104 L1020 166Z" fill="${pineMid}"/>
          <path d="M1006 164 L1038 84 L1070 164Z" fill="${pineDark}"/>
          <path d="M1054 160 L1084 98 L1114 160Z" fill="${pineMid}"/>
        </g>
        <g><!--near mossy hill--><path d="M0 210 L0 128 C148 86 298 122 436 102 C568 82 652 118 790 108 C936 96 1054 74 1180 106 L1180 210Z" fill="${hillBack}"/></g>
        <g><!--crest highlight--><path d="M0 128 C148 86 298 122 436 102 C568 82 652 118 790 108 C936 96 1054 74 1180 106 L1180 113 C1054 81 936 103 790 115 C652 125 568 89 436 109 C298 129 148 93 0 135Z" fill="${rim}" fill-opacity="0.52"/></g>
        <g><!--sunlit ridge rim--><path d="M0 210 L0 156 C168 128 326 154 484 136 C636 118 764 148 920 134 C1038 124 1118 134 1180 144 L1180 210Z" fill="${hillFront}"/></g>
        <g><!--crest highlight--><path d="M0 156 C168 128 326 154 484 136 C636 118 764 148 920 134 C1038 124 1118 134 1180 144 L1180 149 C1118 139 1038 129 920 139 C764 153 636 123 484 141 C326 159 168 133 0 161Z" fill="${rim}" fill-opacity="0.5"/></g>
      `);
    },
    groundSVG({ riverX, pageData } = {}) {
      const { isDusk } = stageContext(pageData);
      const base = isDusk ? "#c8ca92" : "#ced8a3";
      const shade = isDusk ? "#b3b87e" : "#bccb8e";
      const sunlit = isDusk ? "#dbd89f" : "#dce4b3";
      const pathRim = isDusk ? "#d6b888" : "#dac493";
      const pathFill = isDusk ? "#edd2a0" : "#efe0b8";
      const water = isDusk ? "#6b93a8" : "#73a6b6";
      const ripple = isDusk ? "#e8d6c2" : "#dcf0f2";
      const bank = isDusk ? "#b2b67c" : "#b5c588";
      return svgWrap("0 0 1240 820", `
        <g><!--meadow--><path d="${DECKLE_OUTLINE}" fill="${base}"/></g>
        <g><!--moss patches-->
          <ellipse cx="240" cy="236" rx="154" ry="54" fill="${shade}"/>
          <ellipse cx="972" cy="256" rx="164" ry="58" fill="${shade}"/>
          <ellipse cx="524" cy="396" rx="206" ry="58" fill="${sunlit}"/>
          <path d="M74 152 C260 128 468 148 640 136 C824 122 1012 146 1172 132 C1018 158 824 136 640 150 C468 164 260 142 74 162Z" fill="${shade}" fill-opacity="0.46"/>
        </g>
        <g><!--footpath bank--><path d="M112 492 C224 430 326 368 482 338 C604 316 674 262 778 194 C858 142 922 92 960 36 L1034 36 C986 106 918 166 828 226 C722 298 644 360 504 388 C368 414 282 460 202 500Z" fill="${pathRim}"/></g>
        <g><!--woodland footpath--><path d="M122 492 C232 432 332 370 486 342 C608 320 678 266 782 198 C862 146 926 96 964 36 L1024 36 C976 104 910 162 822 222 C716 294 638 356 500 384 C364 410 278 456 196 500Z" fill="${pathFill}"/></g>
        <g><!--path pebbles-->
          <ellipse cx="386" cy="390" rx="11" ry="5" fill="${pathRim}"/>
          <ellipse cx="424" cy="378" rx="6" ry="3" fill="${pathRim}"/>
          <ellipse cx="554" cy="342" rx="9" ry="4" fill="${pathRim}"/>
          <ellipse cx="722" cy="246" rx="10" ry="4.5" fill="${pathRim}"/>
          <ellipse cx="834" cy="176" rx="7" ry="3.5" fill="${pathRim}"/>
        </g>
        ${riverLayer(riverX, water, ripple, bank, "#4c7a8d")}
        <g><!--botanical flourishes-->
          <circle cx="156" cy="346" r="5" fill="#e5a49a"/><circle cx="170" cy="356" r="4" fill="#deab43"/><circle cx="148" cy="359" r="3.2" fill="#fcf5e5"/>
          <circle cx="1064" cy="378" r="5" fill="#fcf5e5"/><circle cx="1078" cy="368" r="4" fill="#e5a49a"/><circle cx="1050" cy="366" r="3.4" fill="#deab43"/>
          <circle cx="678" cy="436" r="4" fill="#fcf5e5"/><circle cx="692" cy="442" r="3.2" fill="#deab43"/>
        </g>
      `);
    },
    particles: { kind: "pollen", count: 16, colors: ["#f8df94", "#fff5cc", "#e8c468"] },
    extraDressing: () => [
      { asset: "_dress_l", src: () => forestTuftLeft(), x: 82, y: 478, size: 145 },
      { asset: "_dress_r", src: () => forestTuftRight(), x: 1158, y: 482, size: 148 },
    ],
  },

  desert: {
    name: "desert",
    label: "Golden Dunes",
    tagline: "Warm parchment sands, twilight cobalt & starlight",
    palette: "desert",
    cloth: "#253b6e",
    cloth2: "#162447",
    clothHighlight: "#3a5796",
    foil: "#f2d27a",
    accent: "#d99543",
    table1: "#f4ecdf",
    table2: "#e2d4be",
    lampGlow: "rgba(255, 249, 232, 0.78)",
    duskTable1: "#ebd5ca",
    duskTable2: "#d3b5ac",
    duskLampGlow: "rgba(255, 212, 174, 0.62)",
    swatches: ["#c94648", "#b65232", "#d99543", "#e8c85e", "#f2a96b", "#9bb07b", "#6e8656", "#6b84b4", "#3d5587", "#233663", "#9c6f4a", "#fdf6e6"],
    skySVG({ pageData } = {}) {
      const { isDusk, isNight, hasMoonCard, hasSunCard } = stageContext(pageData);
      const strata = isDusk
        ? skyStrata("#7d6b8e", "#bc8289", "#e59978", "#f3b87d", "#f9d696")
        : isNight
          ? skyStrata("#2a3c6a", "#384e82", "#4a6398", "#5f79ac")
          : skyStrata("#e8dcc5", "#f2d7a9", "#f6c78d", "#f5b67c", "#f9ce94");
      const sun = isDusk
        ? sunWithHalo(600, 156, 58, { outer: "#e57f52", core: "#fae095", halo: "#f8bf7a", rays: true, omitDisc: hasMoonCard || hasSunCard })
        : sunWithHalo(600, 140, 56, { outer: "#f3c862", core: "#fbe9a6", halo: "#fae296", rays: true, omitDisc: hasMoonCard || hasSunCard });
      const mesaDark = isDusk ? "#9a5d58" : "#cf8958";
      const mesaLight = isDusk ? "#d68d6b" : "#e6ae74";
      const duneFar = isDusk ? "#bf6e4b" : "#dd9c52";
      const duneCrest = isDusk ? "#f7c283" : "#f6d899";
      return svgWrap("0 0 1200 380", `
        ${strata}
        ${isDusk || isNight ? constellationLayer(isDusk ? "dusk" : "night", "#fdf6e6", "#f7d578") : `
          <g><!--stars-->
            <path d="M230 92 L233 101 L242 104 L233 107 L230 116 L227 107 L218 104 L227 101Z" fill="#fdf6e6" fill-opacity="0.88"/>
            <path d="M964 86 L967 95 L976 98 L967 101 L964 110 L961 101 L952 98 L961 95Z" fill="#fdf6e6" fill-opacity="0.88"/>
            <circle cx="348" cy="74" r="3.6" fill="#fdf6e6" fill-opacity="0.78"/>
            <circle cx="848" cy="78" r="3.4" fill="#fdf6e6" fill-opacity="0.78"/>
          </g>`}
        ${sun}
        <g><!--canyon cliffs-->
          <path d="M0 380 L0 260 L92 252 L124 210 L224 210 L254 256 L392 264 C496 226 620 212 752 246 L892 238 L924 196 L1036 196 L1068 242 L1200 248 L1200 380Z" fill="${mesaDark}"/>
          <path d="M124 210 L176 210 L164 258 L98 258Z" fill="${mesaLight}" fill-opacity="0.58"/>
          <path d="M924 196 L982 196 L972 248 L898 248Z" fill="${mesaLight}" fill-opacity="0.58"/>
        </g>
        <g><!--far sweeping dunes-->
          <path d="M0 380 L0 284 C168 230 346 254 510 284 C682 240 848 226 1020 264 C1094 278 1154 268 1200 258 L1200 380Z" fill="${duneFar}"/>
        </g>
        <g><!--crest highlight-->
          <path d="M0 284 C168 230 346 254 510 284 C682 240 848 226 1020 264 C1094 278 1154 268 1200 258 L1200 266 C1154 276 1094 285 1020 272 C848 234 682 248 510 291 C346 262 168 238 0 292Z" fill="${duneCrest}" fill-opacity="0.62"/>
        </g>
      `);
    },
    midRidgeSVG({ pageData } = {}) {
      const { isDusk } = stageContext(pageData);
      const back = isDusk ? "#bd6d41" : "#d68d40";
      const front = isDusk ? "#df9958" : "#eab668";
      const rim = isDusk ? "#fad196" : "#fae3a8";
      return svgWrap("0 0 1180 210", `
        <g><!--back dune--><path d="M0 210 L0 116 C166 76 346 104 522 132 C698 86 882 72 1068 112 C1114 122 1152 122 1180 116 L1180 210Z" fill="${back}"/></g>
        <g><!--crest highlight--><path d="M0 116 C166 76 346 104 522 132 C698 86 882 72 1068 112 C1114 122 1152 122 1180 116 L1180 123 C1152 129 1114 129 1068 119 C882 79 698 93 522 139 C346 111 166 83 0 123Z" fill="${rim}" fill-opacity="0.6"/></g>
        <g><!--dune crest highlight--><path d="M0 210 L0 144 C186 112 362 142 544 148 C726 114 912 108 1180 144 L1180 210Z" fill="${front}"/></g>
        <g><!--crest highlight--><path d="M0 144 C186 112 362 142 544 148 C726 114 912 108 1180 144 L1180 150 C912 114 726 120 544 154 C362 148 186 118 0 150Z" fill="${rim}" fill-opacity="0.65"/></g>
      `);
    },
    groundSVG({ riverX, pageData } = {}) {
      const { isDusk } = stageContext(pageData);
      const sand = isDusk ? "#e7be89" : "#efd4a0";
      const ripple = isDusk ? "#d6a16b" : "#e1bd7d";
      const trail = isDusk ? "#f4d9ad" : "#f7e6c2";
      return svgWrap("0 0 1240 820", `
        <g><!--parchment sand--><path d="${DECKLE_OUTLINE}" fill="${sand}"/></g>
        <g><!--wind ripples-->
          <path d="M92 144 C256 124 418 152 578 134 C422 162 256 138 92 154Z" fill="${ripple}" fill-opacity="0.72"/>
          <path d="M98 206 C240 184 388 214 532 194 C394 226 244 202 98 216Z" fill="${ripple}"/>
          <path d="M684 268 C836 246 984 276 1134 252 C992 288 838 264 684 278Z" fill="${ripple}"/>
          <path d="M188 378 C362 356 516 388 688 366 C524 398 362 374 188 388Z" fill="${ripple}"/>
          <path d="M770 404 C908 386 1028 410 1144 392 C1032 420 908 398 770 412Z" fill="${ripple}" fill-opacity="0.75"/>
        </g>
        <g><!--starlight caravan trail--><path d="M138 492 C276 420 404 384 554 338 C694 294 824 210 924 40 L982 40 C878 218 742 316 584 368 C432 418 320 448 216 498Z" fill="${trail}"/></g>
        ${riverLayer(riverX, "#5e8fb2", "#dfeef7", "#d9b574", "#3d6a8d")}
        <g><!--tiny star dust prints-->
          <circle cx="486" cy="368" r="4" fill="#e8c85e"/><circle cx="642" cy="312" r="3.5" fill="#e8c85e"/><circle cx="776" cy="212" r="4" fill="#e8c85e"/>
          <ellipse cx="328" cy="430" rx="10" ry="4" fill="${ripple}"/><ellipse cx="894" cy="342" rx="11" ry="4.5" fill="${ripple}"/>
        </g>
      `);
    },
    particles: { kind: "stardust", count: 18, colors: ["#fae395", "#fff7d6", "#f2b878"] },
    extraDressing: () => [
      { asset: "_dress_l", src: () => desertTuftLeft(), x: 84, y: 480, size: 142 },
      { asset: "_dress_r", src: () => desertTuftRight(), x: 1156, y: 482, size: 144 },
    ],
  },

  wonderland: {
    name: "wonderland",
    label: "Wonderland Garden",
    tagline: "Rose hedges, porcelain teacups & velvet whimsy",
    palette: "wonderland",
    cloth: "#5e2d5c",
    cloth2: "#3b193c",
    clothHighlight: "#7d417a",
    foil: "#f4d482",
    accent: "#c2446a",
    table1: "#f3edf2",
    table2: "#e1d5e1",
    lampGlow: "rgba(255, 250, 253, 0.78)",
    duskTable1: "#e8d6e4",
    duskTable2: "#cfb7cf",
    duskLampGlow: "rgba(252, 218, 236, 0.6)",
    swatches: ["#c2446a", "#e07491", "#f2a9b9", "#f4cf65", "#9cd4cc", "#57a8a3", "#2e7577", "#9676ba", "#694790", "#468d5a", "#9e7154", "#fdf7ee"],
    skySVG({ pageData } = {}) {
      const { isDusk, isNight, hasMoonCard, hasSunCard } = stageContext(pageData);
      const strata = isDusk
        ? skyStrata("#a88bb6", "#cf9eb8", "#e8b3ba", "#f4c8b4", "#fae0c4")
        : skyStrata("#dfe4f2", "#eae2ef", "#f4e5ec", "#faeee9", "#fdf6ee");
      const sun = isDusk
        ? sunWithHalo(948, 162, 36, { outer: "#eb9a68", core: "#fae09b", halo: "#f8c996", rays: true, omitDisc: hasMoonCard || hasSunCard })
        : sunWithHalo(948, 160, 36, { outer: "#f4cf65", core: "#fbe9a8", halo: "#f9e39a", rays: true, omitDisc: hasMoonCard || hasSunCard });
      const buntingTop = isDusk ? "#d88ca6" : "#eab8ca";
      const buntingRim = isDusk ? "#f4c69f" : "#f7dbe4";
      const palaceMain = isDusk ? "#8c6ea3" : "#c4aedb";
      const palaceLight = isDusk ? "#b895c4" : "#dfd0ef";
      const hill = isDusk ? "#76a29e" : "#9bd4cb";
      const hillRim = isDusk ? "#f2c6b4" : "#d8efe9";
      return svgWrap("0 0 1200 380", `
        ${strata}
        ${isDusk || isNight ? constellationLayer(isDusk ? "dusk" : "night", "#fdf7ee", "#f4cf65") : ""}
        ${sun}
        <g><!--scalloped theatre bunting-->
          <path d="M72 126 Q156 172 240 112 Q336 164 432 100 Q520 152 600 96 Q680 152 768 100 Q864 164 960 112 Q1044 172 1128 126 L1128 108 Q1044 148 960 94 Q864 140 768 84 Q680 128 600 80 Q520 128 432 84 Q336 140 240 94 Q156 148 72 108Z" fill="${buntingTop}"/>
          <path d="M72 112 Q156 154 240 98 Q336 146 432 88 Q520 134 600 84 Q680 134 768 88 Q864 146 960 98 Q1044 154 1128 112" fill="none" stroke="${buntingRim}" stroke-width="2.2" stroke-linecap="round"/>
        </g>
        <g><!--palace spires-->
          <path d="M448 310 L448 206 L474 150 L500 206 L500 310Z" fill="${palaceMain}"/>
          <path d="M474 150 L492 206 L474 206Z" fill="${palaceLight}" fill-opacity="0.55"/>
          <path d="M500 232 L538 232 L538 310 L500 310Z" fill="${palaceMain}"/>
          <path d="M532 310 L532 178 C544 152 558 134 574 106 C590 134 604 152 616 178 L616 310Z" fill="${palaceMain}"/>
          <path d="M574 106 C588 134 602 152 612 178 L574 178Z" fill="${palaceLight}" fill-opacity="0.58"/>
          <path d="M616 232 L646 232 L646 310 L616 310Z" fill="${palaceMain}"/>
          <path d="M642 310 L642 206 L668 156 L694 206 L694 310Z" fill="${palaceMain}"/>
          <path d="M668 156 L686 206 L668 206Z" fill="${palaceLight}" fill-opacity="0.55"/>
          <path d="M574 106 L574 88 L594 94 L574 100Z" fill="#e07491"/>
        </g>
        <g><!--palace windows-->
          <path d="M567 216 C567 206 581 206 581 216 L581 232 L567 232Z" fill="#f8df94"/>
          <circle cx="474" cy="222" r="4.5" fill="#f8df94"/>
          <circle cx="668" cy="222" r="4.5" fill="#f8df94"/>
        </g>
        <g><!--pastel rolling garden hills--><path d="M0 380 L0 264 C162 208 322 222 468 258 C614 210 784 200 946 244 C1048 268 1134 252 1200 236 L1200 380Z" fill="${hill}"/></g>
        <g><!--crest highlight--><path d="M0 264 C162 208 322 222 468 258 C614 210 784 200 946 244 C1048 268 1134 252 1200 236 L1200 244 C1134 260 1048 275 946 252 C784 208 614 218 468 266 C322 230 162 216 0 272Z" fill="${hillRim}" fill-opacity="0.62"/></g>
        <g><!--whimsical diamonds-->
          <polygon points="240,118 248,130 240,142 232,130" fill="#e07491"/>
          <polygon points="432,106 439,117 432,128 425,117" fill="#f4cf65"/>
          <polygon points="768,106 775,117 768,128 761,117" fill="#f4cf65"/>
          <polygon points="960,118 968,130 960,142 952,130" fill="#9676ba"/>
        </g>
      `);
    },
    midRidgeSVG({ pageData } = {}) {
      const { isDusk } = stageContext(pageData);
      const hedgeBack = isDusk ? "#3a714f" : "#448b58";
      const hedgeRim = isDusk ? "#d8c4a6" : "#a9dfa7";
      const hedgeFront = isDusk ? "#689e74" : "#7ebd84";
      return svgWrap("0 0 1180 210", `
        <g><!--sculpted topiary arches--><path d="M0 210 L0 120 C56 84 128 84 184 120 C244 74 334 74 394 120 C464 88 538 92 590 124 C642 92 716 88 786 120 C846 74 936 74 996 120 C1052 84 1124 84 1180 120 L1180 210Z" fill="${hedgeBack}"/></g>
        <g><!--crest highlight--><path d="M0 120 C56 84 128 84 184 120 C244 74 334 74 394 120 C464 88 538 92 590 124 C642 92 716 88 786 120 C846 74 936 74 996 120 C1052 84 1124 84 1180 120 L1180 126 C1124 90 1052 90 996 126 C936 80 846 80 786 126 C716 94 642 98 590 130 C538 98 464 94 394 126 C334 80 244 80 184 126 C128 90 56 90 0 126Z" fill="${hedgeRim}" fill-opacity="0.52"/></g>
        <g><!--hedge blossoms-->
          <circle cx="96" cy="126" r="10" fill="#e07491"/><circle cx="96" cy="126" r="4" fill="#f7d2dc"/>
          <circle cx="290" cy="116" r="11" fill="#f2a9b9"/><circle cx="290" cy="116" r="4.5" fill="#fdf7ee"/>
          <circle cx="512" cy="134" r="9" fill="#f4cf65"/><circle cx="512" cy="134" r="3.8" fill="#fdf7ee"/>
          <circle cx="888" cy="116" r="11" fill="#e07491"/><circle cx="888" cy="116" r="4.5" fill="#f7d2dc"/>
          <circle cx="1086" cy="126" r="10" fill="#c2446a"/><circle cx="1086" cy="126" r="4" fill="#f2a9b9"/>
        </g>
        <g><!--front emerald trim--><path d="M0 210 L0 158 C196 138 394 162 590 148 C786 134 984 158 1180 144 L1180 210Z" fill="${hedgeFront}"/></g>
      `);
    },
    groundSVG({ riverX, pageData } = {}) {
      const { isDusk } = stageContext(pageData);
      const lawn = isDusk ? "#acc9a2" : "#b8dbb0";
      const lawnShade = isDusk ? "#97b890" : "#a5cd9c";
      const lawnGlow = isDusk ? "#c4d9b4" : "#cae5bf";
      return svgWrap("0 0 1240 820", `
        <g><!--garden lawn--><path d="${DECKLE_OUTLINE}" fill="${lawn}"/></g>
        <g><!--lawn terraces-->
          <ellipse cx="264" cy="244" rx="172" ry="56" fill="${lawnShade}" fill-opacity="0.72"/>
          <ellipse cx="962" cy="252" rx="176" ry="58" fill="${lawnShade}" fill-opacity="0.72"/>
          <ellipse cx="620" cy="396" rx="220" ry="60" fill="${lawnGlow}" fill-opacity="0.72"/>
        </g>
        <g><!--checkered wonderland lane-->
          <path d="M466 504 C500 410 532 334 568 268 C600 208 632 128 654 36 L764 36 C736 132 700 220 664 292 C628 364 598 430 574 504Z" fill="#e5d3c6"/>
          <path d="M474 504 C508 410 540 334 576 268 C608 208 640 128 662 36 L756 36 C728 132 692 220 656 292 C620 364 590 430 566 504Z" fill="#f7ebde"/>
          <polygon points="656,64 748,64 738,108 644,108" fill="#e4cad6"/>
          <polygon points="628,154 718,154 702,202 610,202" fill="#e4cad6"/>
          <polygon points="586,252 674,252 652,306 562,306" fill="#e4cad6"/>
          <polygon points="536,360 622,360 598,422 508,422" fill="#e4cad6"/>
        </g>
        <g><!--rose borders-->
          <circle cx="486" cy="396" r="7.5" fill="#e07491"/><circle cx="472" cy="408" r="4.5" fill="#f2a9b9"/>
          <circle cx="678" cy="332" r="7.5" fill="#c2446a"/><circle cx="692" cy="344" r="4.5" fill="#f2a9b9"/>
          <circle cx="290" cy="276" r="6.5" fill="#f4cf65"/><circle cx="306" cy="284" r="4.2" fill="#fdf7ee"/>
          <circle cx="946" cy="294" r="6.5" fill="#9676ba"/><circle cx="962" cy="284" r="4.2" fill="#f2a9b9"/>
        </g>
        ${riverLayer(riverX, "#57a8a3", "#d6f2ee", "#99c698", "#3a8482")}
      `);
    },
    particles: { kind: "petals", count: 16, colors: ["#f2a9b9", "#e07491", "#f8e6ee", "#c9b2df"] },
    extraDressing: () => [
      { asset: "_dress_l", src: () => wonderlandTuftLeft(), x: 82, y: 480, size: 146 },
      { asset: "_dress_r", src: () => wonderlandTuftRight(), x: 1158, y: 482, size: 146 },
    ],
  },

  winter: {
    name: "winter",
    label: "Frosted Alps",
    tagline: "Crisp snowdrifts, glacial peaks & lantern warmth",
    palette: "winter",
    cloth: "#1f3758",
    cloth2: "#112038",
    clothHighlight: "#335482",
    foil: "#f0d79a",
    accent: "#5e89b3",
    table1: "#ecf2f7",
    table2: "#d8e2ec",
    lampGlow: "rgba(252, 254, 255, 0.82)",
    duskTable1: "#e2e2ee",
    duskTable2: "#c7cce0",
    duskLampGlow: "rgba(250, 232, 214, 0.6)",
    swatches: ["#d45550", "#a63132", "#f5cf72", "#e2a642", "#cbbfe0", "#8eb4d6", "#5e89b3", "#223b5e", "#577c75", "#1d3839", "#6e7e94", "#fcfaf5"],
    skySVG({ pageData } = {}) {
      const { isDusk, isNight, hasMoonCard, hasSunCard } = stageContext(pageData);
      const strata = isDusk
        ? skyStrata("#8fa4c6", "#b6b4d2", "#dfb8ca", "#f1cbb9", "#f8e0c8")
        : skyStrata("#bed7ee", "#cfe3f4", "#dfecf8", "#edf4fb", "#f7f9fc");
      const aurora1 = isDusk ? "#d2c2e8" : "#a8d8e6";
      const aurora2 = isDusk ? "#f2c4cf" : "#c6e4e2";
      const sun = isDusk
        ? sunWithHalo(296, 134, 40, { outer: "#f3c384", core: "#fdf4d8", halo: "#f7d4a6", rays: true, omitDisc: hasMoonCard || hasSunCard })
        : sunWithHalo(296, 124, 40, { outer: "#f7de96", core: "#fcfaf5", halo: "#faebba", rays: true, omitDisc: hasMoonCard || hasSunCard });
      const peakShadow = isDusk ? "#7a8fb4" : "#8dadce";
      const peakLight = isDusk ? "#c8b2cb" : "#b8d2ea";
      const snowCap = isDusk ? "#faeae2" : "#fcfaf5";
      const glacier = isDusk ? "#a9b7d6" : "#c1d8ed";
      const glacierRim = isDusk ? "#f7ded4" : "#f7fbfe";
      return svgWrap("0 0 1200 380", `
        ${strata}
        <g><!--aurora veil-->
          <path d="M156 132 C304 84 454 134 614 96 C756 64 900 118 1034 106 L1034 134 C900 148 756 96 614 128 C454 166 304 114 156 158Z" fill="${aurora1}" fill-opacity="0.58"/>
          <path d="M224 146 C364 104 508 148 662 114 C796 86 924 128 1022 118 L1022 136 C924 146 796 104 662 132 C508 166 364 122 224 164Z" fill="${aurora2}" fill-opacity="0.46"/>
        </g>
        ${isDusk || isNight ? constellationLayer(isDusk ? "dusk" : "night", "#fcfaf5", "#f5cf72") : `
          <g><!--stars-->
            <circle cx="786" cy="84" r="3.6" fill="#fcfaf5"/><circle cx="944" cy="106" r="4.2" fill="#fcfaf5"/><circle cx="642" cy="70" r="3" fill="#fcfaf5"/>
          </g>`}
        ${sun}
        <g><!--alpine peaks-->
          <path d="M0 380 L0 242 L138 142 L258 226 L412 112 L548 214 L708 102 L852 204 L992 124 L1120 202 L1200 172 L1200 380Z" fill="${peakShadow}"/>
          <path d="M138 142 L202 222 L134 252Z" fill="${peakLight}" fill-opacity="0.65"/>
          <path d="M412 112 L486 212 L408 248Z" fill="${peakLight}" fill-opacity="0.65"/>
          <path d="M708 102 L788 202 L704 244Z" fill="${peakLight}" fill-opacity="0.68"/>
          <path d="M992 124 L1062 202 L988 238Z" fill="${peakLight}" fill-opacity="0.65"/>
          <path d="M138 142 L178 176 L152 174 L138 188 L122 174 L100 176Z" fill="${snowCap}"/>
          <path d="M412 112 L458 154 L428 150 L412 168 L394 150 L366 154Z" fill="${snowCap}"/>
          <path d="M708 102 L758 148 L724 142 L708 164 L688 142 L658 148Z" fill="${snowCap}"/>
          <path d="M992 124 L1034 162 L1008 158 L992 174 L976 158 L950 162Z" fill="${snowCap}"/>
        </g>
        <g><!--glacial ridge--><path d="M0 380 L0 278 C164 234 328 242 496 274 C676 232 856 226 1042 262 C1106 274 1158 266 1200 256 L1200 380Z" fill="${glacier}"/></g>
        <g><!--crest highlight--><path d="M0 278 C164 234 328 242 496 274 C676 232 856 226 1042 262 C1106 274 1158 266 1200 256 L1200 264 C1158 274 1106 281 1042 269 C856 234 676 240 496 282 C328 250 164 242 0 286Z" fill="${glacierRim}" fill-opacity="0.72"/></g>
      `);
    },
    midRidgeSVG({ pageData } = {}) {
      const { isDusk } = stageContext(pageData);
      const spruce1 = isDusk ? "#2f4e52" : "#355854";
      const spruce2 = isDusk ? "#46686b" : "#4b726d";
      const driftBack = isDusk ? "#dce3f0" : "#e3eef8";
      const driftFront = isDusk ? "#f7f3f0" : "#fcfaf5";
      const driftShadow = isDusk ? "#c5cfe4" : "#cfe1f2";
      return svgWrap("0 0 1180 210", `
        <g><!--frosted spruces-->
          <path d="M68 158 L96 88 L124 158Z" fill="${spruce1}"/>
          <path d="M114 164 L144 78 L174 164Z" fill="${spruce2}"/>
          <path d="M998 160 L1030 80 L1062 160Z" fill="${spruce1}"/>
          <path d="M1050 156 L1076 96 L1102 156Z" fill="${spruce2}"/>
        </g>
        <g><!--snowdrifts--><path d="M0 210 L0 124 C172 86 344 124 516 106 C688 88 864 120 1038 96 C1102 88 1148 96 1180 108 L1180 210Z" fill="${driftBack}"/></g>
        <g><!--drift contour--><path d="M0 144 C180 110 356 142 532 126 C704 110 874 138 1048 116 C1106 108 1148 114 1180 124 L1180 140 C1148 130 1106 124 1048 132 C874 154 704 126 532 142 C356 158 180 126 0 160Z" fill="${driftShadow}" fill-opacity="0.55"/></g>
        <g><!--powder highlight--><path d="M0 210 L0 154 C196 128 386 156 588 142 C788 128 978 152 1180 138 L1180 210Z" fill="${driftFront}"/></g>
      `);
    },
    groundSVG({ riverX, pageData } = {}) {
      const { isDusk } = stageContext(pageData);
      const snow = isDusk ? "#ebeef6" : "#eef5fb";
      const shadow = isDusk ? "#d2daea" : "#d8e7f4";
      const lakeOuter = isDusk ? "#a4bede" : "#b3d1ea";
      const lakeInner = isDusk ? "#c5d8ee" : "#d1e6f7";
      return svgWrap("0 0 1240 820", `
        <g><!--snow blanket--><path d="${DECKLE_OUTLINE}" fill="${snow}"/></g>
        <g><!--snow shadows-->
          <path d="M74 154 C244 126 420 156 588 136 C428 168 244 142 74 166Z" fill="${shadow}" fill-opacity="0.72"/>
          <ellipse cx="264" cy="244" rx="168" ry="52" fill="${shadow}"/>
          <ellipse cx="946" cy="272" rx="172" ry="56" fill="${shadow}"/>
          <path d="M132 426 C320 398 484 432 678 408 C492 444 320 416 132 438Z" fill="${shadow}" fill-opacity="0.62"/>
        </g>
        <g><!--frozen skating lake-->
          <ellipse cx="628" cy="306" rx="228" ry="88" fill="${lakeOuter}"/>
          <ellipse cx="628" cy="302" rx="196" ry="70" fill="${lakeInner}"/>
          <path d="M482 288 C538 264 624 256 716 266 C630 272 544 282 482 296Z" fill="#fcfaf5" fill-opacity="0.62"/>
          <path d="M518 288 L578 276" stroke="#fcfaf5" stroke-width="3.2" stroke-linecap="round"/>
          <path d="M662 324 L742 308" stroke="#fcfaf5" stroke-width="3.2" stroke-linecap="round"/>
          <path d="M584 334 L636 326" stroke="#fcfaf5" stroke-width="3" stroke-linecap="round"/>
        </g>
        ${riverLayer(riverX, "#8cb6d9", "#eef7fd", "#d3e4f2", "#6593bd")}
        <g><!--snow sparkles-->
          <circle cx="212" cy="364" r="4" fill="#b8d2ea"/><circle cx="228" cy="374" r="2.8" fill="#fcfaf5"/>
          <circle cx="1028" cy="382" r="4.5" fill="#b8d2ea"/><circle cx="1012" cy="372" r="3" fill="#fcfaf5"/>
        </g>
      `);
    },
    particles: { kind: "snow", count: 22, colors: ["#ffffff", "#e6f2ff", "#cfe4f7"] },
    extraDressing: () => [
      { asset: "_dress_l", src: () => winterTuftLeft(), x: 84, y: 480, size: 148 },
      { asset: "_dress_r", src: () => winterTuftRight(), x: 1156, y: 482, size: 148 },
    ],
  },

  ocean: {
    name: "ocean",
    label: "Sunlit Lagoon",
    tagline: "Turquoise swells, coral shores & island sails",
    palette: "ocean",
    cloth: "#1c5761",
    cloth2: "#103740",
    clothHighlight: "#2b7783",
    foil: "#f2cf78",
    accent: "#369492",
    table1: "#ecf3f2",
    table2: "#d5e4e5",
    lampGlow: "rgba(251, 255, 253, 0.8)",
    duskTable1: "#e4dee9",
    duskTable2: "#c9c4d8",
    duskLampGlow: "rgba(255, 224, 198, 0.6)",
    swatches: ["#e4725e", "#f4a28c", "#f2c95d", "#d89f34", "#a8dfd4", "#64c1b7", "#369492", "#4794bf", "#184166", "#7eb06e", "#976d49", "#fdf7e8"],
    skySVG({ pageData } = {}) {
      const { isDusk, isNight, hasMoonCard, hasSunCard } = stageContext(pageData);
      const strata = isDusk
        ? skyStrata("#8f9cb8", "#c8a9b8", "#ebb19f", "#f6cb9c", "#fbe0b0")
        : skyStrata("#bde0ec", "#cfe9f0", "#e2f1ef", "#f1f4e8", "#faf6e8");
      const cloudTop = isDusk ? "#fce5ce" : "#fdf8eb";
      const cloudShade = isDusk ? "#e3af9e" : "#cde3e6";
      const sun = isDusk
        ? sunWithHalo(914, 146, 44, { outer: "#ec8d5a", core: "#fae095", halo: "#f8c788", rays: true, omitDisc: hasMoonCard || hasSunCard })
        : sunWithHalo(918, 128, 42, { outer: "#f2c95d", core: "#fbe59e", halo: "#f8df90", rays: true, omitDisc: hasMoonCard || hasSunCard });
      const island1 = isDusk ? "#587d7d" : "#619e8c";
      const island2 = isDusk ? "#466e75" : "#4f8d84";
      const islandLight = isDusk ? "#9aa896" : "#8bc0a9";
      const seaTop = isDusk ? "#47789d" : "#4794bf";
      const seaShimmer = isDusk ? "#f3c794" : "#8ad0d8";
      return svgWrap("0 0 1200 380", `
        ${strata}
        ${isDusk || isNight ? constellationLayer(isDusk ? "dusk" : "night", "#fdf7e8", "#f5d47a") : ""}
        ${sun}
        <g><!--trade-wind clouds-->
          <path d="M122 142 C122 116 154 102 180 112 C196 88 242 88 258 112 C280 108 298 122 298 142Z" fill="${cloudTop}"/>
          <path d="M128 142 C172 133 252 133 292 142Z" fill="${cloudShade}" fill-opacity="0.7"/>
          <path d="M558 114 C558 94 584 82 606 90 C622 72 658 74 672 92 C690 90 704 100 704 114Z" fill="${cloudTop}"/>
          <path d="M564 114 C600 106 664 106 698 114Z" fill="${cloudShade}" fill-opacity="0.7"/>
        </g>
        <g><!--island cliffs-->
          <path d="M0 380 L0 276 C82 242 166 206 244 250 C298 280 356 286 420 286 L420 380Z" fill="${island1}"/>
          <path d="M168 228 C196 226 226 242 252 264 L168 278Z" fill="${islandLight}" fill-opacity="0.5"/>
          <path d="M778 380 L778 286 C856 264 936 184 1018 226 C1082 258 1144 274 1200 264 L1200 380Z" fill="${island2}"/>
          <path d="M976 208 C1002 214 1030 236 1054 264 L972 276Z" fill="${islandLight}" fill-opacity="0.5"/>
        </g>
        <g><!--distant lighthouse-->
          <path d="M962 212 L966 180 L976 180 L980 212Z" fill="#fdf7e8"/>
          <path d="M965 190 L977 190 L978 197 L964 197Z" fill="#e4725e"/>
          <path d="M963 180 L971 171 L979 180Z" fill="#e4725e"/>
        </g>
        <g><!--lighthouse beacon--><circle cx="971" cy="178" r="3.4" fill="#f7da7c"/></g>
        <g><!--tiny distant sailboat-->
          <path d="M566 272 L606 272 L598 284 L574 284Z" fill="#976d49"/>
          <path d="M585 272 L585 236 L604 268Z" fill="#fdf7e8"/>
          <path d="M582 272 L582 246 L569 268Z" fill="#f4e7cb"/>
        </g>
        <g><!--sea horizon-->
          <path d="M0 282 C260 278 940 278 1200 282 L1200 380 L0 380Z" fill="${seaTop}"/>
          <path d="M784 294 C862 288 984 288 1068 294 C984 302 862 302 784 294Z" fill="${seaShimmer}" fill-opacity="0.52"/>
          <path d="M844 312 C904 308 972 308 1024 312 C972 318 904 318 844 312Z" fill="${seaShimmer}" fill-opacity="0.4"/>
        </g>
        <g><!--seabirds-->
          <path d="M402 128 Q410 120 418 128 Q426 120 434 128" fill="none" stroke="${isDusk ? "#6b5464" : "#517c91"}" stroke-width="2.2" stroke-linecap="round"/>
        </g>
      `);
    },
    midRidgeSVG({ pageData } = {}) {
      const { isDusk } = stageContext(pageData);
      const deep = isDusk ? "#2c668c" : "#2e7ea6";
      const mid = isDusk ? "#46979d" : "#51b3b0";
      const foam = isDusk ? "#fbe8d4" : "#fdf7e8";
      return svgWrap("0 0 1180 210", `
        <g><!--deep ocean swell--><path d="M0 210 L0 118 C92 92 174 134 268 110 C362 86 444 132 544 108 C644 84 732 130 832 106 C932 82 1034 128 1180 102 L1180 210Z" fill="${deep}"/></g>
        <g><!--wave foam--><path d="M0 118 C92 92 174 134 268 110 C362 86 444 132 544 108 C644 84 732 130 832 106 C932 82 1034 128 1180 102 L1180 108 C1034 134 932 88 832 112 C732 136 644 90 544 114 C444 138 362 92 268 116 C174 140 92 98 0 124Z" fill="${foam}" fill-opacity="0.52"/></g>
        <g><!--turquoise wave--><path d="M0 210 L0 146 C104 122 194 160 302 138 C410 116 508 158 618 136 C728 114 832 158 944 136 C1042 118 1114 146 1180 138 L1180 210Z" fill="${mid}"/></g>
        <g><!--foam highlights-->
          <path d="M62 140 Q94 128 128 140" fill="none" stroke="${foam}" stroke-width="3.6" stroke-linecap="round"/>
          <path d="M368 134 Q404 122 442 134" fill="none" stroke="${foam}" stroke-width="3.6" stroke-linecap="round"/>
          <path d="M690 132 Q726 120 762 132" fill="none" stroke="${foam}" stroke-width="3.6" stroke-linecap="round"/>
          <path d="M996 134 Q1034 122 1070 134" fill="none" stroke="${foam}" stroke-width="3.6" stroke-linecap="round"/>
        </g>
      `);
    },
    groundSVG({ riverX, pageData } = {}) {
      const { isDusk } = stageContext(pageData);
      const water = isDusk ? "#76b8c2" : "#85cdd0";
      const shallow = isDusk ? "#9cd0cf" : "#a8e0dc";
      const sand = isDusk ? "#ebce9a" : "#f2dfa9";
      const wetSand = isDusk ? "#d6b27e" : "#e3c98d";
      const foam = isDusk ? "#f7e7d4" : "#dff5f3";
      return svgWrap("0 0 1240 820", `
        <g><!--lagoon water--><path d="${DECKLE_OUTLINE}" fill="${water}"/></g>
        <g><!--shallow lagoon--><path d="M106 498 C150 364 282 304 456 330 C576 348 648 416 692 504 C554 514 312 512 106 498Z" fill="${shallow}"/>
          <path d="M824 496 C866 392 968 338 1110 362 C1162 372 1192 406 1208 474 C1094 494 954 496 824 496Z" fill="${shallow}"/></g>
        <g><!--sandy island shore-->
          <path d="M124 498 C164 374 286 318 450 342 C564 360 634 426 674 504 C544 514 316 512 124 498Z" fill="${wetSand}"/>
          <path d="M138 498 C176 386 290 334 446 356 C552 372 618 432 656 504 C536 512 318 510 138 498Z" fill="${sand}"/>
          <path d="M842 496 C880 402 976 350 1106 372 C1154 380 1186 414 1204 474 C1094 494 960 496 842 496Z" fill="${wetSand}"/>
          <path d="M858 496 C894 414 982 366 1102 386 C1148 394 1178 422 1196 474 C1090 492 964 494 858 496Z" fill="${sand}"/>
        </g>
        <g><!--lagoon ripples-->
          <path d="M494 176 Q544 166 594 176" fill="none" stroke="${foam}" stroke-width="4" stroke-linecap="round"/>
          <path d="M734 238 Q786 228 838 238" fill="none" stroke="${foam}" stroke-width="4" stroke-linecap="round"/>
          <path d="M328 242 Q376 232 424 242" fill="none" stroke="${foam}" stroke-width="4" stroke-linecap="round"/>
          <path d="M678 364 Q734 354 790 364" fill="none" stroke="${foam}" stroke-width="4" stroke-linecap="round"/>
          <path d="M514 118 Q556 110 598 118" fill="none" stroke="${foam}" stroke-width="3.2" stroke-linecap="round"/>
        </g>
        ${riverLayer(riverX, "#529fbc", "#e2f5f6", "#9ad9d4", "#357da1")}
        <g><!--seashells-->
          <circle cx="312" cy="434" r="6" fill="#f4a28c"/><circle cx="332" cy="446" r="4.5" fill="#fdf7e8"/>
          <circle cx="1018" cy="436" r="5.5" fill="#f4a28c"/><circle cx="1036" cy="446" r="4" fill="#fdf7e8"/>
        </g>
      `);
    },
    particles: { kind: "spray", count: 16, colors: ["#fdf7e8", "#bcebe6", "#f5d77f"] },
    extraDressing: () => [
      { asset: "_dress_l", src: () => oceanTuftLeft(), x: 84, y: 482, size: 150 },
      { asset: "_dress_r", src: () => oceanTuftRight(), x: 1156, y: 482, size: 150 },
    ],
  },

  meadow: {
    name: "meadow",
    label: "Clover Valley",
    tagline: "Buttercream skies, spring clover & cottage lanes",
    palette: "meadow",
    cloth: "#2d5d43",
    cloth2: "#1b3d2b",
    clothHighlight: "#417a5a",
    foil: "#f2cf78",
    accent: "#5c8c3d",
    table1: "#f1f2e8",
    table2: "#dde2d1",
    lampGlow: "rgba(255, 253, 242, 0.8)",
    duskTable1: "#ecded2",
    duskTable2: "#d3c1b5",
    duskLampGlow: "rgba(255, 224, 188, 0.62)",
    swatches: ["#cb6646", "#e6906c", "#f1c754", "#daa132", "#b8d47b", "#5c8c3d", "#7db4d6", "#4c86ad", "#946bb5", "#e9a9b3", "#a87b53", "#fef8e6"],
    skySVG({ pageData } = {}) {
      const { isDusk, isNight, hasMoonCard, hasSunCard } = stageContext(pageData);
      const strata = isDusk
        ? skyStrata("#a8a6be", "#d5b0b2", "#edb896", "#f6ce98", "#fbe4b4")
        : skyStrata("#bddcee", "#d3e8f2", "#e7f1ec", "#f5f4e4", "#fcf8e8");
      const cloudTop = isDusk ? "#fbe5cc" : "#fefaf0";
      const cloudShade = isDusk ? "#e5b29a" : "#d3e5ec";
      const sun = isDusk
        ? sunWithHalo(586, 138, 46, { outer: "#e89254", core: "#fae095", halo: "#f8c982", rays: true, omitDisc: hasMoonCard || hasSunCard })
        : sunWithHalo(586, 122, 46, { outer: "#f1c754", core: "#fbe595", halo: "#f8e28c", rays: true, omitDisc: hasMoonCard || hasSunCard });
      const hillFar = isDusk ? "#a49d76" : "#b5d37b";
      const hillCrest = isDusk ? "#f2c68c" : "#e2ebad";
      const cypress = isDusk ? "#687052" : "#6b9948";
      return svgWrap("0 0 1200 380", `
        ${strata}
        ${isDusk || isNight ? constellationLayer(isDusk ? "dusk" : "night", "#fef8e6", "#f1c754") : ""}
        ${sun}
        <g><!--fluffy clouds-->
          <path d="M162 132 C162 106 194 92 222 102 C240 78 286 78 302 102 C326 98 344 112 344 132Z" fill="${cloudTop}"/>
          <path d="M168 132 C214 123 294 123 338 132Z" fill="${cloudShade}" fill-opacity="0.72"/>
          <path d="M776 124 C776 102 802 90 824 98 C838 78 878 80 892 100 C912 98 926 108 926 124Z" fill="${cloudTop}"/>
          <path d="M782 124 C818 116 884 116 920 124Z" fill="${cloudShade}" fill-opacity="0.7"/>
        </g>
        <g><!--valley cypresses-->
          <ellipse cx="272" cy="212" rx="9" ry="26" fill="${cypress}"/>
          <ellipse cx="292" cy="218" rx="7" ry="20" fill="${cypress}"/>
          <ellipse cx="852" cy="210" rx="8" ry="24" fill="${cypress}"/>
        </g>
        <g><!--distant sunlit hills--><path d="M0 380 L0 264 C162 198 334 196 498 248 C656 188 836 186 1004 236 C1084 258 1148 242 1200 228 L1200 380Z" fill="${hillFar}"/></g>
        <g><!--crest highlight--><path d="M0 264 C162 198 334 196 498 248 C656 188 836 186 1004 236 C1084 258 1148 242 1200 228 L1200 236 C1148 250 1084 266 1004 244 C836 194 656 196 498 256 C334 204 162 206 0 272Z" fill="${hillCrest}" fill-opacity="0.62"/></g>
        <g><!--tiny distant windmill-->
          <path d="M898 224 L912 174 L926 224Z" fill="${isDusk ? "#c46b50" : "#e38c67"}"/>
          <path d="M906 176 L912 166 L918 176Z" fill="#9d452e"/>
          <path d="M892 170 L932 200" stroke="#fef8e6" stroke-width="3.4" stroke-linecap="round"/>
          <path d="M932 170 L892 200" stroke="#fef8e6" stroke-width="3.4" stroke-linecap="round"/>
        </g>
        <g><!--windmill window--><circle cx="912" cy="204" r="3.6" fill="#f7da7c"/></g>
      `);
    },
    midRidgeSVG({ pageData } = {}) {
      const { isDusk } = stageContext(pageData);
      const back = isDusk ? "#7a9350" : "#87b454";
      const front = isDusk ? "#99aa5c" : "#a5c867";
      const rim = isDusk ? "#f0ca8e" : "#e3eea8";
      const wall = isDusk ? "#d2bea2" : "#ddd1b8";
      return svgWrap("0 0 1180 210", `
        <g><!--clover hills--><path d="M0 210 L0 118 C176 76 364 114 548 94 C732 74 926 112 1180 88 L1180 210Z" fill="${back}"/></g>
        <g><!--crest highlight--><path d="M0 118 C176 76 364 114 548 94 C732 74 926 112 1180 88 L1180 95 C926 119 732 81 548 101 C364 121 176 83 0 125Z" fill="${rim}" fill-opacity="0.56"/></g>
        <g><!--stone pasture wall--><path d="M126 164 L1054 164 L1054 184 L126 184Z" fill="${wall}"/></g>
        <g><!--near clover swell--><path d="M0 210 L0 154 C196 128 386 156 588 140 C788 124 984 152 1180 138 L1180 210Z" fill="${front}"/></g>
        <g><!--crest highlight--><path d="M0 154 C196 128 386 156 588 140 C788 124 984 152 1180 138 L1180 144 C984 158 788 130 588 146 C386 162 196 134 0 160Z" fill="${rim}" fill-opacity="0.52"/></g>
      `);
    },
    groundSVG({ riverX, pageData } = {}) {
      const { isDusk } = stageContext(pageData);
      const base = isDusk ? "#c5cf89" : "#cbe095";
      const sunlit = isDusk ? "#d8dc9a" : "#dceaa9";
      const shade = isDusk ? "#b1be77" : "#b8cf81";
      const laneRim = isDusk ? "#d6bc90" : "#dcc79c";
      const lane = isDusk ? "#eed4a4" : "#f2e2be";
      return svgWrap("0 0 1240 820", `
        <g><!--clover meadow--><path d="${DECKLE_OUTLINE}" fill="${base}"/></g>
        <g><!--warm sunny patches-->
          <ellipse cx="320" cy="240" rx="184" ry="58" fill="${sunlit}"/>
          <ellipse cx="892" cy="264" rx="188" ry="60" fill="${sunlit}"/>
          <path d="M84 148 C280 124 510 152 720 134 C912 118 1054 142 1168 132 C1054 154 912 132 720 148 C510 164 280 138 84 158Z" fill="${shade}" fill-opacity="0.52"/>
        </g>
        <g><!--lane bank--><path d="M156 498 C264 416 404 380 536 324 C662 272 752 182 820 38 L896 38 C824 198 726 298 588 358 C452 416 334 448 250 502Z" fill="${laneRim}"/></g>
        <g><!--cobblestone cottage lane-->
          <path d="M166 498 C274 418 412 382 544 326 C668 274 758 184 826 38 L888 38 C816 196 720 296 582 356 C446 414 328 446 244 502Z" fill="${lane}"/>
          <ellipse cx="424" cy="404" rx="14" ry="6" fill="${laneRim}"/>
          <ellipse cx="562" cy="342" rx="12" ry="5" fill="${laneRim}"/>
          <ellipse cx="708" cy="242" rx="13" ry="5.5" fill="${laneRim}"/>
          <ellipse cx="792" cy="148" rx="9" ry="4" fill="${laneRim}"/>
        </g>
        ${riverLayer(riverX, "#7db4d6", "#e4f4fb", "#b3cc7d", "#558fb8")}
        <g><!--meadow blossoms-->
          <circle cx="226" cy="336" r="5" fill="#fef8e6"/><circle cx="226" cy="336" r="2.2" fill="#f1c754"/>
          <circle cx="242" cy="348" r="4.5" fill="#f1c754"/>
          <circle cx="964" cy="366" r="5" fill="#c5a0d9"/><circle cx="964" cy="366" r="2" fill="#fef8e6"/>
          <circle cx="980" cy="356" r="4.5" fill="#e9a9b3"/>
          <circle cx="378" cy="444" r="4.2" fill="#fef8e6"/><circle cx="378" cy="444" r="1.8" fill="#f1c754"/>
        </g>
      `);
    },
    particles: { kind: "dandelion", count: 16, colors: ["#fef8e6", "#f7e7ad", "#e5f0c8"] },
    extraDressing: () => [
      { asset: "_dress_l", src: () => meadowTuftLeft(), x: 82, y: 480, size: 144 },
      { asset: "_dress_r", src: () => meadowTuftRight(), x: 1158, y: 482, size: 144 },
    ],
  },

  starlight: {
    name: "starlight",
    label: "Starlight Ridge",
    tagline: "Velvet indigo skies, crescent moon & fireflies",
    palette: "starlight",
    cloth: "#342857",
    cloth2: "#1e1638",
    clothHighlight: "#4b3b7a",
    foil: "#f6d884",
    accent: "#e4ab45",
    table1: "#eeecf4",
    table2: "#d8d5e6",
    lampGlow: "rgba(251, 249, 255, 0.74)",
    duskTable1: "#e0dae9",
    duskTable2: "#c6bed9",
    duskLampGlow: "rgba(248, 226, 210, 0.56)",
    swatches: ["#f5d272", "#e4ab45", "#d7a1b3", "#aa6d88", "#b49ed6", "#6d88ba", "#445d92", "#273968", "#8ac2be", "#31646c", "#8c684b", "#f8f4e4"],
    skySVG({ pageData } = {}) {
      const { hasMoonCard } = stageContext(pageData);
      return svgWrap("0 0 1200 380", `
        ${skyStrata("#2a3966", "#3a4f84", "#4f68a0", "#6c85b8", "#8ca4cc")}
        <g><!--aurora veil-->
          <path d="M132 162 C288 98 448 166 616 114 C768 68 914 136 1054 114 L1054 148 C914 176 768 110 616 154 C448 202 288 134 132 194Z" fill="#6fbab8" fill-opacity="0.52"/>
          <path d="M204 180 C356 122 514 182 686 136 C824 98 946 150 1044 134 L1044 156 C946 174 824 124 686 162 C514 206 356 146 204 202Z" fill="#b49ed6" fill-opacity="0.46"/>
        </g>
        ${constellationLayer("night", "#f8f4e4", "#f5d272")}
        ${hasMoonCard ? "" : `
          <g><!--sky halo--><circle cx="894" cy="122" r="56" fill="#f5d272" fill-opacity="0.2"/></g>
          <g><!--moon--><path d="M896 82 A44 44 0 1 0 942 142 A35 35 0 1 1 896 82Z" fill="#f7df94"/></g>
        `}
        <g><!--alpine peaks-->
          <path d="M0 380 L0 264 C162 204 328 214 488 256 C656 200 828 194 996 242 C1082 266 1144 252 1200 240 L1200 380Z" fill="#4f7c86"/>
        </g>
        <g><!--crest highlight-->
          <path d="M0 264 C162 204 328 214 488 256 C656 200 828 194 996 242 C1082 266 1144 252 1200 240 L1200 248 C1144 260 1082 273 996 250 C828 202 656 208 488 264 C328 222 162 212 0 272Z" fill="#c8dff0" fill-opacity="0.42"/>
        </g>
      `);
    },
    midRidgeSVG() {
      return svgWrap("0 0 1180 210", `
        <g><!--distant pines-->
          <path d="M82 146 L104 92 L126 146Z" fill="#2e5c63"/>
          <path d="M120 152 L146 84 L172 152Z" fill="#3a6f75"/>
          <path d="M1006 148 L1032 86 L1058 148Z" fill="#2e5c63"/>
          <path d="M1050 144 L1072 96 L1094 144Z" fill="#3a6f75"/>
        </g>
        <g><!--misty indigo ridge--><path d="M0 210 L0 122 C176 80 356 118 538 98 C722 78 914 116 1180 94 L1180 210Z" fill="#385485"/></g>
        <g><!--crest highlight--><path d="M0 122 C176 80 356 118 538 98 C722 78 914 116 1180 94 L1180 100 C914 122 722 84 538 104 C356 124 176 86 0 128Z" fill="#b7d4ec" fill-opacity="0.42"/></g>
        <g><!--hilltop lantern glow--><circle cx="246" cy="108" r="5" fill="#f5d272"/><circle cx="888" cy="104" r="5" fill="#f5d272"/></g>
        <g><!--near teal-indigo hill--><path d="M0 210 L0 156 C198 130 392 158 594 142 C792 126 984 152 1180 138 L1180 210Z" fill="#467a84"/></g>
        <g><!--crest highlight--><path d="M0 156 C198 130 392 158 594 142 C792 126 984 152 1180 138 L1180 143 C984 157 792 131 594 147 C392 163 198 135 0 161Z" fill="#cce4f2" fill-opacity="0.45"/></g>
      `);
    },
    groundSVG({ riverX } = {}) {
      return svgWrap("0 0 1240 820", `
        <g><!--moonlit glade--><path d="${DECKLE_OUTLINE}" fill="#9bb6b8"/></g>
        <g><!--velvet shadows-->
          <ellipse cx="268" cy="242" rx="168" ry="52" fill="#819fa8"/>
          <ellipse cx="944" cy="272" rx="172" ry="56" fill="#819fa8"/>
          <ellipse cx="560" cy="404" rx="200" ry="54" fill="#aec7c6"/>
        </g>
        <g><!--starlight path--><path d="M138 492 C272 422 406 382 554 336 C694 292 818 206 914 38 L972 38 C872 214 740 314 584 366 C432 418 320 448 216 498Z" fill="#e5dec8"/></g>
        ${riverLayer(riverX, "#50749c", "#d8e6f7", "#7d9aa6", "#34547b")}
        <g><!--firefly petals-->
          <circle cx="484" cy="364" r="4.5" fill="#f5d272"/><circle cx="662" cy="304" r="4" fill="#f8f4e4"/>
          <circle cx="812" cy="196" r="4.5" fill="#f5d272"/><circle cx="318" cy="422" r="3.6" fill="#f5d272"/>
        </g>
      `);
    },
    particles: { kind: "fireflies", count: 18, colors: ["#fff6c2", "#f5d272", "#e4ab45"] },
    extraDressing: () => [
      { asset: "_dress_l", src: () => starlightTuftLeft(), x: 82, y: 480, size: 144 },
      { asset: "_dress_r", src: () => starlightTuftRight(), x: 1158, y: 482, size: 144 },
    ],
  },
};

export const WORLD_KEYS = Object.keys(WORLDS);

export function getWorld(name) {
  if (!name) return WORLDS.forest;
  const key = String(name).toLowerCase().trim();
  return WORLDS[key] || WORLDS.forest;
}

/** Determine the best world for a story, respecting explicit story.palette or requestedWorld. */
export function inferWorld(story, requestedWorld = null) {
  if (requestedWorld && WORLDS[requestedWorld]) return requestedWorld;
  const explicit = story?.palette && WORLDS[story.palette] ? story.palette : null;
  if (explicit) return explicit;

  // Smart fallback only when a story omits a valid palette
  const hay = [
    story?.title || "",
    ...(story?.cast || []).map(a => `${a.id} ${a.prompt}`),
    ...(story?.props || []).map(a => `${a.id} ${a.prompt}`),
  ].join(" ").toLowerCase();

  if (/little prince|asteroid|baobab|sahara|desert|oasis|cactus/.test(hay)) return "desert";
  if (/wonderland|alice|cheshire|tea table|white rabbit|queen of hearts/.test(hay)) return "wonderland";
  if (/snow queen|ice palace|reindeer|sleigh|snowman|iceberg|penguin|arctic|blizzard/.test(hay)) return "winter";
  if (/neverland|peter pan|pirate|mermaid|coral|lagoon|lighthouse|ocean|treasure/.test(hay)) return "ocean";
  if (/beanstalk|jack|golden goose|golden harp|windmill|meadow|clover|lulu/.test(hay)) return "meadow";
  if (/fallen star|bramble|astronaut|rocket|constellation|starlight/.test(hay)) return "starlight";
  return "forest";
}

// Bounded cache for generated stage SVGs so repeated spreads reuse the exact same string reference
// (gives 100% cache hits in paperize.js geometry/WeakMap caches and avoids rebuilding multi-path SVGs).
const stageSvgCache = new Map();
const MAX_STAGE_CACHE = 128;

function cachedStageSvg(key, builder) {
  const hit = stageSvgCache.get(key);
  if (hit !== undefined) return hit;
  const svg = builder();
  if (stageSvgCache.size >= MAX_STAGE_CACHE) {
    stageSvgCache.delete(stageSvgCache.keys().next().value);
  }
  stageSvgCache.set(key, svg);
  return svg;
}

/**
 * Build the multi-layered pop-up stage items (ground plate, sky backdrop, midground ridge,
 * and automatic foreground framing tufts) for a spread.
 */
export function buildWorldStage(worldName, pageData = {}, story = null) {
  const world = getWorld(worldName);
  const pageCards = pageData.cards || [];
  const ctx = stageContext(pageData);

  // Detect river/water prop to paint a winding river right underneath bridges or boats
  const bridge = pageCards.find(c => /bridge/.test(c.asset));
  const boat = !bridge && pageCards.find(c => /boat|lilypad|frog|pirate-ship/.test(c.asset));
  const waterCard = bridge || boat;
  const riverX = waterCard ? 100 + waterCard.x * 1040 : (pageCards.some(c => HAS_WATER_RE.test(c.asset)) ? 760 : null);

  const duskKey = ctx.isDusk ? "dusk" : "day";
  const riverKey = riverX == null ? "none" : Math.round(riverX);
  const groundSvg = cachedStageSvg(
    `${world.name}|ground|${duskKey}|${riverKey}`,
    () => world.groundSVG({ riverX, pageData, story })
  );
  const skySvg = cachedStageSvg(
    `${world.name}|sky|${ctx.time}|${ctx.hasMoonCard ? 1 : 0}|${ctx.hasSunCard ? 1 : 0}`,
    () => world.skySVG({ pageData, story })
  );
  const midRidgeSvg = cachedStageSvg(
    `${world.name}|mid|${duskKey}`,
    () => world.midRidgeSVG({ pageData, story })
  );

  const groundItem = {
    asset: "ground",
    flat: true,
    src: () => groundSvg,
    size: 1240,
    blend: 0,
    simplify: false,
    borderPx: 4,
    fixedScale: 1,
  };

  const skyItem = {
    asset: "hills",
    src: () => skySvg,
    x: 620,
    y: 112,
    size: 1185,
    blend: 0,
    simplify: false,
    borderPx: 5,
    isBackdrop: true,
  };

  const midRidgeItem = {
    asset: "midridge",
    src: () => midRidgeSvg,
    x: 620,
    y: 174,
    size: 1165,
    blend: 0,
    simplify: false,
    borderPx: 5,
    isBackdrop: true,
  };

  // Smart foreground framing tufts: skip a side if a story card already sits right in that corner
  const leftCrowded = pageCards.some(c => c.x < 0.14 && c.depth > 0.78);
  const rightCrowded = pageCards.some(c => c.x > 0.86 && c.depth > 0.78);
  const rawDressing = world.extraDressing(pageData, story) || [];
  const dressingItems = rawDressing.filter(item => {
    if (item.x < 300 && leftCrowded) return false;
    if (item.x > 940 && rightCrowded) return false;
    return true;
  }).map(item => {
    const dressSvg = cachedStageSvg(`${world.name}|dress|${item.asset}`, () => item.src());
    return {
      ...item,
      src: () => dressSvg,
      blend: 0.15,
      simplify: false,
      borderPx: 4,
    };
  });

  return { world, groundItem, skyItem, midRidgeItem, dressingItems };
}

// ---------- Ambient particles disabled for crisp editorial clarity & 60fps performance ----------
function renderParticles(bookEl) {
  if (!bookEl) return;
  bookEl.querySelector(".pt-world-particles")?.remove();
}

// Procedural 256x256 alpha-transparent cotton rag-paper texture (generated once per session)
// so .page and .pt-end-page composite cleanly with normal alpha blending (zero multiply blend passes).
let alphaGrainReady = false;
function ensureAlphaGrain(root) {
  if (alphaGrainReady || !root || typeof document === "undefined") return;
  alphaGrainReady = true;
  try {
    const s = 256;
    const c = document.createElement("canvas");
    c.width = c.height = s;
    const x = c.getContext("2d");
    if (!x) return;
    const img = x.createImageData(s, s);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < s * s; i++) {
      const o = i * 4;
      img.data[o] = 36;
      img.data[o + 1] = 28;
      img.data[o + 2] = 18;
      img.data[o + 3] = Math.round(rnd() ** 3 * 24);
    }
    x.putImageData(img, 0, 0);
    x.globalAlpha = 0.052;
    x.strokeStyle = "#6e5d48";
    x.lineWidth = 0.55;
    for (let i = 0; i < 48; i++) {
      const a = rnd() * 6.3, px = rnd() * s, py = rnd() * s, l = 4 + rnd() * 12;
      x.beginPath();
      x.moveTo(px, py);
      x.quadraticCurveTo(px + Math.cos(a + 1) * l / 2, py + Math.sin(a + 1) * l / 2, px + Math.cos(a) * l, py + Math.sin(a) * l);
      x.stroke();
    }
    root.style.setProperty("--pt-alpha-grain", `url(${c.toDataURL()})`);
  } catch {
    // Graceful no-op in non-canvas environments
  }
}

// Memoized atmosphere state to eliminate redundant :root style writes & full-DOM recalcs on page turns
const lastRootAtmo = {
  world: null,
  isDusk: null,
  rootVars: Object.create(null),
  bodyVars: Object.create(null),
};
const lastBookAtmo = new WeakMap();

/**
 * Update the reading room desk, bookbinding cloth custom properties, and dusk/night atmosphere for a world.
 */
export function updateAtmosphere(bookEl, worldName, { night = false, time = "day", coverColor = null } = {}) {
  const world = getWorld(worldName);
  const root = document.documentElement;
  const body = document.body;
  const isDusk = !night && time === "dusk";

  ensureAlphaGrain(root);

  if (lastRootAtmo.world !== world.name) {
    root.dataset.world = world.name;
    lastRootAtmo.world = world.name;
  }
  if (lastRootAtmo.isDusk !== isDusk) {
    root.classList.toggle("dusk-theme", isDusk);
    lastRootAtmo.isDusk = isDusk;
  }

  if (bookEl) {
    let bState = lastBookAtmo.get(bookEl);
    if (!bState) {
      bState = { world: null, isDusk: null, particlesCleaned: false };
      lastBookAtmo.set(bookEl, bState);
    }
    if (bState.world !== world.name) {
      bookEl.dataset.world = world.name;
      bState.world = world.name;
    }
    if (bState.isDusk !== isDusk) {
      bookEl.classList.toggle("dusk", isDusk);
      bState.isDusk = isDusk;
    }
    if (!bState.particlesCleaned) {
      renderParticles(bookEl, world);
      bState.particlesCleaned = true;
    }
  }

  // Write non-inherited desk/lamp tokens directly on <body> (never :root!) so day↔dusk shifts
  // recalculate only <body> instead of cascading across 10,000+ SVG elements.
  if (body) {
    const nextBodyVars = {
      "--world-table-1": isDusk ? world.duskTable1 : world.table1,
      "--world-table-2": isDusk ? world.duskTable2 : world.table2,
      "--world-lamp-glow": isDusk ? world.duskLampGlow : world.lampGlow,
    };
    for (const prop in nextBodyVars) {
      const val = nextBodyVars[prop];
      if (lastRootAtmo.bodyVars[prop] !== val) {
        body.style.setProperty(prop, val);
        lastRootAtmo.bodyVars[prop] = val;
      }
    }
  }

  // Bind world cloth/accent tokens on :root ONLY when the book/world actually changes
  const nextRootVars = {
    "--world-cloth": coverColor || world.cloth,
    "--world-cloth-2": world.cloth2,
    "--world-cloth-hi": world.clothHighlight,
    "--world-foil": world.foil,
    "--world-accent": world.accent,
  };
  for (const prop in nextRootVars) {
    const val = nextRootVars[prop];
    if (lastRootAtmo.rootVars[prop] !== val) {
      root.style.setProperty(prop, val);
      lastRootAtmo.rootVars[prop] = val;
    }
  }

  return world;
}
