// Paper Tales Multi-World Atmospheric Stage Engine
// 7 handcrafted storybook worlds: bookbinding cloth, cozy bedside reading desk,
// multi-layer 3D pop-up sky & mid-ridge dioramas, printed deckle ground plates,
// automatic foreground framing tufts, and lightweight 3D ambient theatre particles.

const HAS_WATER_RE = /bridge|river|pond|boat|lilypad|frog|reeds|ship|mermaid|coral|lighthouse|iceberg|penguin/i;

// ---------- shared helper builders for delicate botanical corner sprigs ----------
const svgWrap = (vb, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${body}</svg>`;

function forestTuftLeft() {
  return svgWrap("0 0 180 140", `
    <g><!--graceful fern blades--><path d="M24 134 C18 96 28 54 50 24 C40 62 38 98 44 134Z" fill="#3e6246"/>
      <path d="M44 134 C46 92 64 56 92 34 C74 68 64 102 64 134Z" fill="#587f4c"/>
      <path d="M12 134 C20 104 34 86 52 72 C40 96 34 116 32 134Z" fill="#6f8f4e"/>
      <path d="M62 134 C76 102 100 84 130 74 C106 96 90 116 84 134Z" fill="#89a45b"/>
      <path d="M88 134 C108 114 130 106 156 104 C134 116 118 126 110 134Z" fill="#6f8f4e"/></g>
    <g><!--berry sprig--><path d="M68 134 C72 106 84 86 98 70" fill="none" stroke="#44694c" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="98" cy="70" r="4.5" fill="#c8632f"/><circle cx="88" cy="80" r="4" fill="#a3412c"/><circle cx="105" cy="82" r="3.8" fill="#deab43"/></g>
    <g><!--tiny buttercup bud--><path d="M112 134 C118 114 128 102 138 94" fill="none" stroke="#587f4c" stroke-width="2" stroke-linecap="round"/>
      <circle cx="138" cy="94" r="4.2" fill="#e5a49a"/><circle cx="138" cy="94" r="1.8" fill="#fcf5e5"/></g>
  `);
}
function forestTuftRight() {
  return svgWrap("0 0 180 140", `
    <g><!--graceful fern blades--><path d="M156 134 C162 96 150 54 126 24 C138 62 140 98 134 134Z" fill="#3a5c44"/>
      <path d="M134 134 C130 94 112 58 84 38 C102 72 112 102 114 134Z" fill="#5d834e"/>
      <path d="M168 134 C158 104 144 86 126 74 C138 98 144 116 146 134Z" fill="#8ea75e"/>
      <path d="M110 134 C94 106 70 92 42 86 C68 104 84 118 92 134Z" fill="#9bb168"/></g>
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
      <path d="M53 130 L45 117 M53 130 L53 115 M53 130 L61 117" stroke="#d5be94" stroke-width="1.4" stroke-linecap="round"/></g>
  `);
}
function oceanTuftRight() {
  return svgWrap("0 0 184 136", `
    <g><!--graceful sea kelp--><path d="M156 130 C166 102 148 74 156 42 C160 30 150 24 144 34 C136 64 148 96 142 130Z" fill="#296994"/>
      <path d="M136 130 C140 96 118 72 120 40 C120 30 110 28 108 40 C106 72 124 98 122 130Z" fill="#52b3aa"/>
      <path d="M116 130 C108 104 90 88 70 78 C86 98 98 114 102 130Z" fill="#7ec9be"/></g>
    <g><!--scallop shell & tiny starfish--><path d="M114 130 C114 112 144 112 144 130Z" fill="#f4e7cb"/>
      <path d="M129 130 L121 117 M129 130 L129 115 M129 130 L137 117" stroke="#d5be94" stroke-width="1.4" stroke-linecap="round"/>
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

function riverLayer(riverX, waterFill = "#74a8b8", rippleFill = "#d8ecee", bankFill = null) {
  if (riverX == null) return "";
  const dx = Math.round(riverX - 790);
  return `
    ${bankFill ? `<g><!--river bank--><path transform="translate(${dx} 0)" d="M700 36 C688 108 730 150 718 220 C708 290 748 330 740 400 C734 452 758 482 778 506 L910 500 C884 472 864 442 866 396 C870 330 832 290 836 222 C842 150 804 102 804 36Z" fill="${bankFill}"/></g>` : ""}
    <g><!--river--><path transform="translate(${dx} 0)" d="M712 36 C700 108 742 150 730 220 C720 290 760 330 752 400 C746 450 770 480 790 504 L896 498 C870 470 850 440 852 396 C856 330 818 290 822 222 C828 150 790 104 790 36Z" fill="${waterFill}"/></g>
    <g><!--water ripple--><path transform="translate(${dx} 0)" d="M746 196 C766 192 784 200 800 196 L801 201 C784 205 766 197 747 201Z" fill="${rippleFill}"/>
      <path transform="translate(${dx} 0)" d="M748 308 C770 304 790 312 806 308 L807 313 C790 317 770 309 749 313Z" fill="${rippleFill}"/>
      <path transform="translate(${dx} 0)" d="M792 438 C814 434 834 442 852 438 L853 443 C834 447 814 439 793 443Z" fill="${rippleFill}"/></g>`;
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
    clothHighlight: "#9a423b",
    foil: "#e9c57e",
    accent: "#c8632f",
    table1: "#4d3629",
    table2: "#1b120d",
    lampGlow: "rgba(255, 206, 134, 0.27)",
    duskTable1: "#4a2c2b",
    duskTable2: "#160d12",
    duskLampGlow: "rgba(255, 166, 102, 0.30)",
    swatches: ["#a3412c", "#c8632f", "#e0893f", "#deab43", "#e5a49a", "#9b6fb0", "#6f9fb0", "#41687a", "#6f8f4e", "#2d4939", "#835a3c", "#fcf5e5"],
    skySVG() {
      return svgWrap("0 0 1200 380", `
        <g><!--sky canopy--><path d="M24 380 L24 148 C92 78 216 42 362 56 C474 20 718 20 834 56 C982 40 1108 76 1176 148 L1176 380Z" fill="#e5dec4"/></g>
        <g><!--soft clouds--><path d="M134 144 C134 120 162 106 184 114 C198 94 238 94 252 114 C272 112 288 124 288 144Z" fill="#fcf5e5"/>
          <path d="M518 110 C518 90 542 78 562 86 C576 68 612 70 626 88 C646 86 660 96 660 110Z" fill="#fcf5e5"/></g>
        <g><!--sun--><circle cx="916" cy="112" r="56" fill="#ebbc59"/><circle cx="916" cy="112" r="42" fill="#f6d680"/></g>
        <g><!--distant alpine peaks--><path d="M0 380 L0 248 L118 178 L224 228 L354 148 L478 214 L610 132 L736 196 L856 154 L998 208 L1116 156 L1200 198 L1200 380Z" fill="#b4c29a"/></g>
        <g><!--far pine ridge--><path d="M0 380 L0 264 C130 202 254 188 386 226 C496 258 588 184 714 166 C842 148 944 218 1054 208 C1120 202 1164 188 1200 180 L1200 380Z" fill="#8ea36d"/></g>
        <g><!--distant birds--><path d="M358 106 Q368 96 378 106 Q388 96 398 106" fill="none" stroke="#6d5c4c" stroke-width="3" stroke-linecap="round"/>
          <path d="M412 126 Q420 118 428 126 Q436 118 444 126" fill="none" stroke="#6d5c4c" stroke-width="2.5" stroke-linecap="round"/></g>
      `);
    },
    midRidgeSVG() {
      return svgWrap("0 0 1180 210", `
        <g><!--midland pines--><path d="M62 162 L88 94 L114 162Z M104 168 L136 86 L168 168Z M1008 164 L1038 88 L1068 164Z M1054 160 L1082 102 L1110 160Z" fill="#4f7452"/></g>
        <g><!--near mossy hill--><path d="M0 210 L0 128 C148 86 298 122 436 102 C568 82 652 118 790 108 C936 96 1054 74 1180 106 L1180 210Z" fill="#6f8f4e"/></g>
        <g><!--sunlit ridge rim--><path d="M0 210 L0 156 C168 128 326 154 484 136 C636 118 764 148 920 134 C1038 124 1118 134 1180 144 L1180 210Z" fill="#8da55f"/></g>
      `);
    },
    groundSVG({ riverX } = {}) {
      return svgWrap("0 0 1240 820", `
        <g><!--meadow--><path d="${DECKLE_OUTLINE}" fill="#ccd69f"/></g>
        <g><!--moss patches--><ellipse cx="240" cy="240" rx="145" ry="52" fill="#bac889"/><ellipse cx="968" cy="262" rx="158" ry="58" fill="#bac889"/><ellipse cx="520" cy="398" rx="190" ry="54" fill="#d6dea9"/></g>
        <g><!--woodland footpath--><path d="M120 492 C230 432 330 370 484 342 C606 320 676 266 780 198 C860 146 924 96 962 36 L1026 36 C978 104 912 162 824 222 C718 294 640 356 502 384 C366 410 278 456 196 500Z" fill="#e9d3a3"/></g>
        <g><!--path pebbles--><ellipse cx="386" cy="390" rx="10" ry="5" fill="#d5bc88"/><ellipse cx="554" cy="342" rx="8" ry="4" fill="#d5bc88"/><ellipse cx="722" cy="246" rx="9" ry="4.5" fill="#d5bc88"/></g>
        ${riverLayer(riverX, "#73a5b4", "#d6eaec", "#b4c385")}
        <g><!--botanical flourishes--><circle cx="156" cy="346" r="5" fill="#e5a49a"/><circle cx="170" cy="356" r="4" fill="#deab43"/><circle cx="1064" cy="378" r="5" fill="#fcf5e5"/><circle cx="1078" cy="368" r="4" fill="#e5a49a"/></g>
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
    table1: "#3e2d35",
    table2: "#140e19",
    lampGlow: "rgba(255, 198, 122, 0.30)",
    duskTable1: "#4a2736",
    duskTable2: "#140b18",
    duskLampGlow: "rgba(246, 152, 102, 0.34)",
    swatches: ["#c94648", "#b65232", "#d99543", "#e8c85e", "#f2a96b", "#9bb07b", "#6e8656", "#6b84b4", "#3d5587", "#233663", "#9c6f4a", "#fdf6e6"],
    skySVG() {
      return svgWrap("0 0 1200 380", `
        <g><!--desert sky arch--><path d="M24 380 L24 148 C96 74 224 38 380 46 C510 18 690 18 820 46 C976 38 1104 74 1176 148 L1176 380Z" fill="#f3d5a5"/></g>
        <g><!--apricot sunset band--><path d="M24 380 L24 218 C240 166 490 156 600 158 C710 156 960 166 1176 218 L1176 380Z" fill="#f2b57e"/></g>
        <g><!--sun--><circle cx="600" cy="146" r="64" fill="#f4cf6b"/><circle cx="600" cy="146" r="46" fill="#fae59d"/></g>
        <g><!--star sparkles--><path d="M230 96 L234 108 L246 112 L234 116 L230 128 L226 116 L214 112 L226 108Z" fill="#fdf6e6"/>
          <path d="M960 88 L964 100 L976 104 L964 108 L960 120 L956 108 L944 104 L956 100Z" fill="#fdf6e6"/>
          <circle cx="348" cy="74" r="4.5" fill="#fdf6e6"/><circle cx="848" cy="78" r="4" fill="#fdf6e6"/><circle cx="1044" cy="134" r="3.5" fill="#fdf6e6"/></g>
        <g><!--distant sandstone mesas--><path d="M0 380 L0 260 L94 252 L124 212 L224 212 L254 258 L392 266 C496 226 620 212 752 246 L892 238 L924 198 L1036 198 L1068 242 L1200 248 L1200 380Z" fill="#d99460"/></g>
        <g><!--far sweeping dunes--><path d="M0 380 L0 286 C168 232 346 254 510 284 C682 242 848 228 1020 264 C1094 278 1154 270 1200 260 L1200 380Z" fill="#de9e52"/></g>
      `);
    },
    midRidgeSVG() {
      return svgWrap("0 0 1180 210", `
        <g><!--back dune--><path d="M0 210 L0 116 C166 76 346 104 522 132 C698 86 882 72 1068 112 C1114 122 1152 122 1180 116 L1180 210Z" fill="#d88f42"/></g>
        <g><!--dune crest highlight--><path d="M0 210 L0 144 C186 112 362 142 544 148 C726 114 912 108 1180 144 L1180 210Z" fill="#eab668"/></g>
      `);
    },
    groundSVG({ riverX } = {}) {
      return svgWrap("0 0 1240 820", `
        <g><!--parchment sand--><path d="${DECKLE_OUTLINE}" fill="#edd09a"/></g>
        <g><!--wind ripples--><path d="M98 206 C240 184 388 214 532 194 C394 226 244 202 98 216Z" fill="#e2be7f"/>
          <path d="M684 268 C836 246 984 276 1134 252 C992 288 838 264 684 278Z" fill="#e2be7f"/>
          <path d="M188 378 C362 356 516 388 688 366 C524 398 362 374 188 388Z" fill="#e2be7f"/></g>
        <g><!--starlight caravan trail--><path d="M138 492 C276 420 404 384 554 338 C694 294 824 210 924 40 L982 40 C878 218 742 316 584 368 C432 418 320 448 216 498Z" fill="#f6e3ba"/></g>
        ${riverLayer(riverX, "#5e8fb2", "#dfeef7", "#d9b574")}
        <g><!--tiny star dust prints--><circle cx="486" cy="368" r="4" fill="#e8c85e"/><circle cx="642" cy="312" r="3.5" fill="#e8c85e"/><circle cx="776" cy="212" r="4" fill="#e8c85e"/></g>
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
    table1: "#422c3d",
    table2: "#160e18",
    lampGlow: "rgba(255, 198, 214, 0.24)",
    duskTable1: "#3c2344",
    duskTable2: "#120a1a",
    duskLampGlow: "rgba(232, 166, 224, 0.28)",
    swatches: ["#c2446a", "#e07491", "#f2a9b9", "#f4cf65", "#9cd4cc", "#57a8a3", "#2e7577", "#9676ba", "#694790", "#468d5a", "#9e7154", "#fdf7ee"],
    skySVG() {
      return svgWrap("0 0 1200 380", `
        <g><!--theatre proscenium arch--><path d="M24 380 L24 146 C94 64 218 32 372 48 C488 18 712 18 828 48 C982 32 1106 64 1176 146 L1176 380Z" fill="#efe2ec"/></g>
        <g><!--scalloped theatre bunting--><path d="M72 132 Q156 178 240 116 Q336 168 432 104 Q520 156 600 100 Q680 156 768 104 Q864 168 960 116 Q1044 178 1128 132 L1128 112 Q1044 152 960 98 Q864 144 768 88 Q680 132 600 84 Q520 132 432 88 Q336 144 240 98 Q156 152 72 112Z" fill="#e8b8c9"/></g>
        <g><!--sun--><circle cx="888" cy="116" r="50" fill="#f4cf65"/><circle cx="888" cy="116" r="36" fill="#fae6a2"/></g>
        <g><!--distant palace spires--><path d="M460 320 L460 202 L486 146 L512 202 L512 320Z M534 320 L534 178 L572 112 L610 178 L610 320Z M632 320 L632 206 L658 154 L684 206 L684 320Z" fill="#c9b2df"/></g>
        <g><!--pastel rolling garden hills--><path d="M0 380 L0 264 C162 208 322 222 468 258 C614 210 784 200 946 244 C1048 268 1134 252 1200 236 L1200 380Z" fill="#9cd4cc"/></g>
        <g><!--whimsical diamonds--><polygon points="224,90 234,104 224,118 214,104" fill="#e07491"/><polygon points="992,98 1001,110 992,122 983,110" fill="#9676ba"/></g>
      `);
    },
    midRidgeSVG() {
      return svgWrap("0 0 1180 210", `
        <g><!--sculpted topiary arches--><path d="M0 210 L0 120 C56 84 128 84 184 120 C244 74 334 74 394 120 C464 88 538 92 590 124 C642 92 716 88 786 120 C846 74 936 74 996 120 C1052 84 1124 84 1180 120 L1180 210Z" fill="#468d5a"/></g>
        <g><!--hedge blossoms--><circle cx="96" cy="126" r="10" fill="#e07491"/><circle cx="290" cy="116" r="11" fill="#f2a9b9"/><circle cx="512" cy="134" r="9" fill="#f4cf65"/><circle cx="888" cy="116" r="11" fill="#e07491"/><circle cx="1086" cy="126" r="10" fill="#c2446a"/></g>
        <g><!--front emerald trim--><path d="M0 210 L0 158 C196 138 394 162 590 148 C786 134 984 158 1180 144 L1180 210Z" fill="#7ebd84"/></g>
      `);
    },
    groundSVG({ riverX } = {}) {
      return svgWrap("0 0 1240 820", `
        <g><!--garden lawn--><path d="${DECKLE_OUTLINE}" fill="#b7d9ad"/></g>
        <g><!--checkered wonderland lane--><path d="M472 504 C506 410 538 334 574 268 C606 208 638 128 660 36 L758 36 C730 132 694 220 658 292 C622 364 592 430 568 504Z" fill="#f5e7d8"/>
          <polygon points="656,64 748,64 738,108 644,108" fill="#e3c8d4"/>
          <polygon points="628,154 718,154 702,202 610,202" fill="#e3c8d4"/>
          <polygon points="586,252 674,252 652,306 562,306" fill="#e3c8d4"/>
          <polygon points="536,360 622,360 598,422 508,422" fill="#e3c8d4"/></g>
        <g><!--rose borders--><circle cx="486" cy="396" r="8" fill="#e07491"/><circle cx="678" cy="332" r="8" fill="#c2446a"/><circle cx="290" cy="276" r="7" fill="#f4cf65"/><circle cx="946" cy="294" r="7" fill="#9676ba"/></g>
        ${riverLayer(riverX, "#57a8a3", "#d6f2ee", "#99c698")}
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
    table1: "#27374b",
    table2: "#0d1522",
    lampGlow: "rgba(196, 224, 255, 0.24)",
    duskTable1: "#252c48",
    duskTable2: "#0b1020",
    duskLampGlow: "rgba(255, 206, 146, 0.26)",
    swatches: ["#d45550", "#a63132", "#f5cf72", "#e2a642", "#cbbfe0", "#8eb4d6", "#5e89b3", "#223b5e", "#577c75", "#1d3839", "#6e7e94", "#fcfaf5"],
    skySVG() {
      return svgWrap("0 0 1200 380", `
        <g><!--winter sky--><path d="M24 380 L24 148 C96 74 224 38 380 48 C510 18 690 18 820 48 C976 38 1104 74 1176 148 L1176 380Z" fill="#dbe9f6"/></g>
        <g><!--aurora ribbons--><path d="M138 122 C288 68 444 134 612 96 C754 64 904 118 1068 90 L1068 122 C904 152 754 98 612 130 C444 166 288 102 138 154Z" fill="#b7d8e8" opacity=".75"/></g>
        <g><!--sun--><circle cx="286" cy="118" r="50" fill="#f7df99"/><circle cx="286" cy="118" r="36" fill="#fcfaf5"/></g>
        <g><!--star sparkles--><circle cx="786" cy="86" r="4" fill="#fcfaf5"/><circle cx="944" cy="108" r="5" fill="#fcfaf5"/><circle cx="642" cy="70" r="3.5" fill="#fcfaf5"/></g>
        <g><!--snowy alpine peaks--><path d="M0 380 L0 242 L138 144 L258 228 L412 114 L548 214 L708 104 L852 204 L992 126 L1120 202 L1200 172 L1200 380Z" fill="#9bb8d4"/>
          <path d="M138 144 L178 176 L152 174 L138 188 L122 174 L100 176Z M412 114 L458 154 L428 150 L412 168 L394 150 L366 154Z M708 104 L758 148 L724 142 L708 164 L688 142 L658 148Z M992 126 L1034 162 L1008 158 L992 174 L976 158 L950 162Z" fill="#fcfaf5"/></g>
        <g><!--glacial ridge--><path d="M0 380 L0 278 C164 234 328 242 496 274 C676 232 856 226 1042 262 C1106 274 1158 266 1200 256 L1200 380Z" fill="#bed6eb"/></g>
      `);
    },
    midRidgeSVG() {
      return svgWrap("0 0 1180 210", `
        <g><!--frosted spruces--><path d="M74 158 L98 92 L122 158Z M116 164 L144 82 L172 164Z M1002 160 L1032 82 L1062 160Z M1052 156 L1076 98 L1100 156Z" fill="#355854"/></g>
        <g><!--snowdrifts--><path d="M0 210 L0 124 C172 86 344 124 516 106 C688 88 864 120 1038 96 C1102 88 1148 96 1180 108 L1180 210Z" fill="#e5eff8"/></g>
        <g><!--powder highlight--><path d="M0 210 L0 154 C196 128 386 156 588 142 C788 128 978 152 1180 138 L1180 210Z" fill="#fcfaf5"/></g>
      `);
    },
    groundSVG({ riverX } = {}) {
      return svgWrap("0 0 1240 820", `
        <g><!--snow blanket--><path d="${DECKLE_OUTLINE}" fill="#edf4fa"/></g>
        <g><!--snow shadows--><ellipse cx="268" cy="242" rx="164" ry="52" fill="#d8e7f4"/><ellipse cx="944" cy="272" rx="170" ry="56" fill="#d8e7f4"/></g>
        <g><!--frozen skating lake--><ellipse cx="628" cy="306" rx="224" ry="86" fill="#b4d2eb"/><ellipse cx="628" cy="302" rx="194" ry="68" fill="#cde3f5"/>
          <path d="M518 286 L578 274 M662 324 L742 308 M584 334 L636 326" stroke="#fcfaf5" stroke-width="3.5" stroke-linecap="round"/></g>
        ${riverLayer(riverX, "#8cb6d9", "#eef7fd", "#d3e4f2")}
        <g><!--snow sparkles--><circle cx="212" cy="364" r="4" fill="#b8d2ea"/><circle cx="1028" cy="382" r="4.5" fill="#b8d2ea"/></g>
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
    table1: "#253e46",
    table2: "#0d1a21",
    lampGlow: "rgba(255, 218, 152, 0.25)",
    duskTable1: "#2d2c44",
    duskTable2: "#0d111e",
    duskLampGlow: "rgba(255, 168, 128, 0.30)",
    swatches: ["#e4725e", "#f4a28c", "#f2c95d", "#d89f34", "#a8dfd4", "#64c1b7", "#369492", "#4794bf", "#184166", "#7eb06e", "#976d49", "#fdf7e8"],
    skySVG() {
      return svgWrap("0 0 1200 380", `
        <g><!--sea sky--><path d="M24 380 L24 148 C96 74 224 38 380 48 C510 18 690 18 820 48 C976 38 1104 74 1176 148 L1176 380Z" fill="#d9edf2"/></g>
        <g><!--trade-wind clouds--><path d="M126 142 C126 116 156 102 180 112 C196 88 242 88 258 112 C280 108 298 122 298 142Z" fill="#fdf7e8"/>
          <path d="M562 114 C562 94 586 82 608 90 C622 72 658 74 672 92 C690 90 704 100 704 114Z" fill="#fdf7e8"/></g>
        <g><!--sun--><circle cx="932" cy="112" r="54" fill="#f2c95d"/><circle cx="932" cy="112" r="38" fill="#fae296"/></g>
        <g><!--neverland distant islands--><path d="M0 380 L0 278 C84 244 166 210 244 252 C298 280 356 286 420 286 L420 380Z" fill="#639e8d"/>
          <path d="M778 380 L778 286 C856 266 936 186 1018 228 C1082 260 1144 274 1200 264 L1200 380Z" fill="#528e84"/></g>
        <g><!--tiny distant sailboat--><path d="M568 272 L606 272 L598 284 L574 284Z" fill="#976d49"/><path d="M586 272 L586 238 L604 268Z" fill="#fdf7e8"/></g>
        <g><!--sea horizon--><rect x="0" y="282" width="1200" height="98" fill="#4794bf"/></g>
      `);
    },
    midRidgeSVG() {
      return svgWrap("0 0 1180 210", `
        <g><!--deep ocean swell--><path d="M0 210 L0 118 C92 92 174 134 268 110 C362 86 444 132 544 108 C644 84 732 130 832 106 C932 82 1034 128 1180 102 L1180 210Z" fill="#2f7fa6"/></g>
        <g><!--turquoise wave--><path d="M0 210 L0 146 C104 122 194 160 302 138 C410 116 508 158 618 136 C728 114 832 158 944 136 C1042 118 1114 146 1180 138 L1180 210Z" fill="#52b3b0"/></g>
        <g><!--foam highlights--><path d="M62 140 Q94 128 128 140 M368 134 Q404 122 442 134 M690 132 Q726 120 762 132 M996 134 Q1034 122 1070 134" fill="none" stroke="#fdf7e8" stroke-width="4" stroke-linecap="round"/></g>
      `);
    },
    groundSVG({ riverX } = {}) {
      return svgWrap("0 0 1240 820", `
        <g><!--lagoon water--><path d="${DECKLE_OUTLINE}" fill="#86ccd0"/></g>
        <g><!--sandy island shore--><path d="M128 498 C166 376 286 320 448 344 C562 362 632 426 672 504 C544 514 316 512 128 498Z" fill="#f1dca9"/>
          <path d="M846 496 C882 404 976 352 1104 374 C1154 382 1186 414 1204 474 C1094 494 962 496 846 496Z" fill="#f1dca9"/></g>
        <g><!--lagoon ripples--><path d="M494 176 Q544 166 594 176 M734 238 Q786 228 838 238 M328 242 Q376 232 424 242 M678 364 Q734 354 790 364" fill="none" stroke="#d9f3f0" stroke-width="4.5" stroke-linecap="round"/></g>
        ${riverLayer(riverX, "#4794bf", "#e2f5f6", "#a8dfd4")}
        <g><!--seashells--><circle cx="312" cy="434" r="6" fill="#f4a28c"/><circle cx="332" cy="446" r="4.5" fill="#fdf7e8"/><circle cx="1018" cy="436" r="5.5" fill="#f4a28c"/></g>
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
    table1: "#3c3b29",
    table2: "#16170e",
    lampGlow: "rgba(255, 224, 146, 0.28)",
    duskTable1: "#453028",
    duskTable2: "#150e10",
    duskLampGlow: "rgba(255, 176, 112, 0.30)",
    swatches: ["#cb6646", "#e6906c", "#f1c754", "#daa132", "#b8d47b", "#5c8c3d", "#7db4d6", "#4c86ad", "#946bb5", "#e9a9b3", "#a87b53", "#fef8e6"],
    skySVG() {
      return svgWrap("0 0 1200 380", `
        <g><!--meadow sky--><path d="M24 380 L24 148 C96 74 224 38 380 48 C510 18 690 18 820 48 C976 38 1104 74 1176 148 L1176 380Z" fill="#dfeef4"/></g>
        <g><!--fluffy clouds--><path d="M168 132 C168 106 198 92 224 102 C240 78 286 78 302 102 C326 98 344 112 344 132Z" fill="#fef8e6"/>
          <path d="M778 124 C778 102 802 90 824 98 C838 78 878 80 892 100 C912 98 926 108 926 124Z" fill="#fef8e6"/></g>
        <g><!--sun--><circle cx="586" cy="112" r="56" fill="#f1c754"/><circle cx="586" cy="112" r="40" fill="#fadf87"/></g>
        <g><!--distant sunlit hills--><path d="M0 380 L0 264 C162 198 334 196 498 248 C656 188 836 186 1004 236 C1084 258 1148 242 1200 228 L1200 380Z" fill="#b8d47b"/></g>
        <g><!--tiny distant windmill--><path d="M902 222 L914 176 L926 222Z" fill="#e6906c"/><path d="M894 172 L934 202 M934 172 L894 202" stroke="#fef8e6" stroke-width="3.5" stroke-linecap="round"/></g>
      `);
    },
    midRidgeSVG() {
      return svgWrap("0 0 1180 210", `
        <g><!--clover hills--><path d="M0 210 L0 118 C176 76 364 114 548 94 C732 74 926 112 1180 88 L1180 210Z" fill="#89b555"/></g>
        <g><!--stone pasture wall--><path d="M126 164 L1054 164 L1054 184 L126 184Z" fill="#d9ccb2"/></g>
        <g><!--near clover swell--><path d="M0 210 L0 154 C196 128 386 156 588 140 C788 124 984 152 1180 138 L1180 210Z" fill="#a4c766"/></g>
      `);
    },
    groundSVG({ riverX } = {}) {
      return svgWrap("0 0 1240 820", `
        <g><!--clover meadow--><path d="${DECKLE_OUTLINE}" fill="#c9de92"/></g>
        <g><!--warm sunny patches--><ellipse cx="320" cy="240" rx="180" ry="58" fill="#d9e8a6"/><ellipse cx="892" cy="264" rx="184" ry="60" fill="#d9e8a6"/></g>
        <g><!--cobblestone cottage lane--><path d="M164 498 C272 418 410 382 542 326 C666 274 756 184 824 38 L888 38 C816 196 720 296 582 356 C446 414 328 446 244 502Z" fill="#f0dfb8"/>
          <ellipse cx="424" cy="404" rx="14" ry="6" fill="#d7c296"/><ellipse cx="562" cy="342" rx="12" ry="5" fill="#d7c296"/><ellipse cx="708" cy="242" rx="13" ry="5.5" fill="#d7c296"/></g>
        ${riverLayer(riverX, "#7db4d6", "#e4f4fb", "#b3cc7d")}
        <g><!--meadow blossoms--><circle cx="226" cy="336" r="5" fill="#fef8e6"/><circle cx="242" cy="348" r="4.5" fill="#f1c754"/><circle cx="964" cy="366" r="5" fill="#c5a0d9"/><circle cx="980" cy="356" r="4.5" fill="#e9a9b3"/></g>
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
    table1: "#25243e",
    table2: "#0c0c1b",
    lampGlow: "rgba(255, 212, 134, 0.26)",
    duskTable1: "#2f2242",
    duskTable2: "#0d0a1a",
    duskLampGlow: "rgba(242, 178, 122, 0.28)",
    swatches: ["#f5d272", "#e4ab45", "#d7a1b3", "#aa6d88", "#b49ed6", "#6d88ba", "#445d92", "#273968", "#8ac2be", "#31646c", "#8c684b", "#f8f4e4"],
    skySVG() {
      return svgWrap("0 0 1200 380", `
        <g><!--twilight arch--><path d="M24 380 L24 148 C96 72 224 38 380 46 C510 18 690 18 820 46 C976 38 1104 72 1176 148 L1176 380Z" fill="#3a4b7c"/></g>
        <g><!--velvet night mist--><path d="M24 380 L24 222 C240 176 488 172 600 176 C712 172 960 176 1176 222 L1176 380Z" fill="#526597"/></g>
        <g><!--moon--><path d="M896 72 A48 48 0 1 0 946 138 A38 38 0 1 1 896 72Z" fill="#f7df94"/></g>
        <g><!--stars--><path d="M242 92 L246 104 L258 108 L246 112 L242 124 L238 112 L226 108 L238 104Z" fill="#f8f4e4"/>
          <path d="M598 68 L602 80 L614 84 L602 88 L598 100 L594 88 L582 84 L594 80Z" fill="#f5d272"/>
          <path d="M1022 108 L1025 117 L1034 120 L1025 123 L1022 132 L1019 123 L1010 120 L1019 117Z" fill="#f8f4e4"/>
          <circle cx="364" cy="82" r="4" fill="#f8f4e4"/><circle cx="468" cy="118" r="3.5" fill="#f5d272"/><circle cx="748" cy="94" r="4" fill="#f8f4e4"/></g>
        <g><!--distant slumbering hills--><path d="M0 380 L0 264 C162 204 328 214 488 256 C656 202 828 196 996 244 C1082 268 1144 252 1200 240 L1200 380Z" fill="#465889"/></g>
      `);
    },
    midRidgeSVG() {
      return svgWrap("0 0 1180 210", `
        <g><!--misty indigo ridge--><path d="M0 210 L0 122 C176 80 356 118 538 98 C722 78 914 116 1180 94 L1180 210Z" fill="#314772"/></g>
        <g><!--hilltop lantern glow--><circle cx="246" cy="108" r="5" fill="#f5d272"/><circle cx="888" cy="104" r="5" fill="#f5d272"/></g>
        <g><!--near teal-indigo hill--><path d="M0 210 L0 156 C198 130 392 158 594 142 C792 126 984 152 1180 138 L1180 210Z" fill="#3d6a75"/></g>
      `);
    },
    groundSVG({ riverX } = {}) {
      return svgWrap("0 0 1240 820", `
        <g><!--moonlit glade--><path d="${DECKLE_OUTLINE}" fill="#9ab5b5"/></g>
        <g><!--velvet shadows--><ellipse cx="268" cy="242" rx="164" ry="52" fill="#84a1a6"/><ellipse cx="944" cy="272" rx="170" ry="56" fill="#84a1a6"/></g>
        <g><!--starlight path--><path d="M138 492 C272 422 406 382 554 336 C694 292 818 206 914 38 L972 38 C872 214 740 314 584 366 C432 418 320 448 216 498Z" fill="#dad3bf"/></g>
        ${riverLayer(riverX, "#50749c", "#d8e6f7", "#7d9aa6")}
        <g><!--firefly petals--><circle cx="484" cy="364" r="4.5" fill="#f5d272"/><circle cx="662" cy="304" r="4" fill="#f8f4e4"/><circle cx="812" cy="196" r="4.5" fill="#f5d272"/></g>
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

/**
 * Build the multi-layered pop-up stage items (ground plate, sky backdrop, midground ridge,
 * and automatic foreground framing tufts) for a spread.
 */
export function buildWorldStage(worldName, pageData = {}, story = null) {
  const world = getWorld(worldName);
  const pageCards = pageData.cards || [];

  // Detect river/water prop to paint a winding river right underneath bridges or boats
  const bridge = pageCards.find(c => /bridge/.test(c.asset));
  const boat = !bridge && pageCards.find(c => /boat|lilypad|frog|pirate-ship/.test(c.asset));
  const waterCard = bridge || boat;
  const riverX = waterCard ? 100 + waterCard.x * 1040 : (pageCards.some(c => HAS_WATER_RE.test(c.asset)) ? 760 : null);

  const groundItem = {
    asset: "ground",
    flat: true,
    src: () => world.groundSVG({ riverX, pageData, story }),
    size: 1240,
    blend: 0,
    simplify: false,
    borderPx: 4,
    fixedScale: 1,
  };

  const skyItem = {
    asset: "hills",
    src: () => world.skySVG({ pageData, story }),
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
    src: () => world.midRidgeSVG({ pageData, story }),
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
  }).map(item => ({
    ...item,
    blend: 0.15,
    simplify: false,
    borderPx: 4,
  }));

  return { world, groundItem, skyItem, midRidgeItem, dressingItems };
}

// ---------- Lightweight 3D ambient theatre particles inside .book ----------
function renderParticles(bookEl, world) {
  if (!bookEl) return;
  let layer = bookEl.querySelector(".pt-world-particles");
  if (!layer) {
    layer = document.createElement("div");
    layer.className = "pt-world-particles";
    layer.setAttribute("aria-hidden", "true");
    bookEl.append(layer);
  }
  if (layer.dataset.world === world.name) return;
  layer.dataset.world = world.name;
  layer.dataset.kind = world.particles.kind;

  // Deterministic pseudo-random scatter across the pop-up theatre air
  let seed = [...world.name].reduce((s, ch) => s * 31 + ch.charCodeAt(0), 17);
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const { count = 16, colors = ["#fff5cc"], kind = "pollen" } = world.particles;
  const html = [];
  for (let i = 0; i < count; i++) {
    const x = Math.round(90 + rnd() * 1060);
    const y = Math.round(135 + rnd() * 365);
    const z = Math.round(38 + rnd() * 155);
    const sz = (kind === "snow" ? 6 + rnd() * 7 : kind === "petals" ? 9 + rnd() * 7 : kind === "fireflies" ? 14 + rnd() * 10 : 5 + rnd() * 6).toFixed(1);
    const dx = Math.round((rnd() - 0.5) * 34);
    const dy = Math.round(kind === "snow" ? 30 + rnd() * 35 : kind === "petals" ? 24 + rnd() * 30 : -14 - rnd() * 24);
    const dur = (kind === "snow" ? 5.2 + rnd() * 3.8 : 4.2 + rnd() * 3.6).toFixed(2);
    const del = (-rnd() * 6).toFixed(2);
    const col = colors[i % colors.length];
    html.push(
      `<div class="pt-p-slot" style="left:${x}px;top:${y}px;--pz:${z}px">` +
      `<i class="pt-p pt-p-${kind}" style="--ps:${sz}px;--pc:${col};--pdx:${dx}px;--pdy:${dy}px;--pdur:${dur}s;--pdel:${del}s"></i>` +
      `</div>`
    );
  }
  layer.innerHTML = html.join("");
}

/**
 * Update the reading room desk, bookbinding cloth custom properties, dusk/night accents,
 * and floating 3D theatre particles for a world.
 */
export function updateAtmosphere(bookEl, worldName, { night = false, time = "day", coverColor = null } = {}) {
  const world = getWorld(worldName);
  const root = document.documentElement;
  const isDusk = !night && time === "dusk";

  root.dataset.world = world.name;
  root.classList.toggle("dusk-theme", isDusk);
  if (bookEl) {
    bookEl.dataset.world = world.name;
    bookEl.classList.toggle("dusk", isDusk);
  }

  // Bind world CSS variables (never overriding :root.night-theme inline!)
  root.style.setProperty("--world-table-1", isDusk ? world.duskTable1 : world.table1);
  root.style.setProperty("--world-table-2", isDusk ? world.duskTable2 : world.table2);
  root.style.setProperty("--world-lamp-glow", isDusk ? world.duskLampGlow : world.lampGlow);
  root.style.setProperty("--world-cloth", coverColor || world.cloth);
  root.style.setProperty("--world-cloth-2", world.cloth2);
  root.style.setProperty("--world-cloth-hi", world.clothHighlight);
  root.style.setProperty("--world-foil", world.foil);
  root.style.setProperty("--world-accent", world.accent);

  renderParticles(bookEl, world);
  return world;
}
