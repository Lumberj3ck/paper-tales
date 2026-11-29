// Paper Tales — landing page: live reader hero, story composer, library, read/paint/print strip.
import { openKeysModal, fetchKeysStatus, onKeysStatus } from "../src/settings-modal.js";

const WORLD_META = {
  forest:     { label: "Forest",     dot: "#6c8d4d", foil: "#ecd08c" },
  desert:     { label: "Desert",     dot: "#d99543", foil: "#f2d27a" },
  wonderland: { label: "Wonderland", dot: "#c2446a", foil: "#f4d482" },
  winter:     { label: "Snow",       dot: "#5e89b3", foil: "#f0d79a" },
  ocean:      { label: "Sea",        dot: "#369492", foil: "#f2cf78" },
  meadow:     { label: "Meadow",     dot: "#87b454", foil: "#f2cf78" },
  starlight:  { label: "Night",      dot: "#4b5a94", foil: "#f6d884" },
  night:      { label: "Night",      dot: "#4b5a94", foil: "#f6d884" },
};

const FALLBACK_CATALOG = [
  { id: "pip", title: "Pip and the Wobbly Bridge", category: "original", tagline: "A shy little fox finds courage on a creaky woodland footbridge.", palette: "forest", coverColor: "#7b2f2b", pages: 5, heroId: "pip", heroUrl: "/style-test/assets/fox-a.svg" },
  { id: "ember", title: "Ember and the Night Lanterns", category: "original", tagline: "A shy violet baby dragon discovers glowing starlight lanterns in the dark.", palette: "starlight", coverColor: "#2c2448", pages: 5, heroId: "ember", heroUrl: null },
  { id: "barnaby-bakery", title: "Barnaby's Honey-Cake Bakery", category: "original", tagline: "A bear baker, a tiny mouse, and a meadow picnic full of warm berry cake.", palette: "meadow", coverColor: "#6d3d28", pages: 5, heroId: "chef-bear", heroUrl: null },
  { id: "lulu", title: "Lulu's Little Boat", category: "original", tagline: "A bunny in a yellow raincoat rows through mist to a friendly lighthouse.", palette: "ocean", coverColor: "#245463", pages: 5, heroId: "lulu", heroUrl: null },
  { id: "pebble-winter", title: "Pebble and the Frost Sleigh", category: "original", tagline: "A little penguin, a scarfed reindeer, and a snowy ride under northern lights.", palette: "winter", coverColor: "#1d3b53", pages: 5, heroId: "penguin", heroUrl: null },
  { id: "mochi-wonderland", title: "Mochi and the Midnight Teapot", category: "original", tagline: "A curious tabby kitten follows a pocket-watch rabbit to a garden tea party.", palette: "wonderland", coverColor: "#5c2751", pages: 5, heroId: "kitten", heroUrl: null },
  { id: "ollie-coral", title: "Ollie's Coral Library", category: "original", tagline: "A smiling purple octopus, a wise sea turtle, and a sunken golden music box.", palette: "ocean", coverColor: "#184e57", pages: 5, heroId: "octopus", heroUrl: null },
  { id: "fennec-dunes", title: "Fennec and the Singing Dunes", category: "original", tagline: "A big-eared desert fox, a brave lion cub, and a balloon ride to the stars.", palette: "desert", coverColor: "#8b4c2f", pages: 5, heroId: "desert-fox", heroUrl: null },
  { id: "willow-fawn", title: "Willow and the Campfire Song", category: "original", tagline: "A spotted little fawn, a woodland badger, and a warm forest campfire.", palette: "forest", coverColor: "#2e4c36", pages: 5, heroId: "deer-fawn", heroUrl: null },
  { id: "bramble", title: "Bramble and the Fallen Star", category: "original", tagline: "A tiny hedgehog climbs toward the moon to carry a star back home.", palette: "starlight", coverColor: "#362a58", pages: 5, heroId: "bramble", heroUrl: null },
  { id: "ugly-duckling", title: "The Ugly Duckling", category: "classic", tagline: "From a shy little pond to graceful wings beneath a rainbow.", palette: "meadow", coverColor: "#2e594c", pages: 5, heroId: "grey-duckling", heroUrl: null },
  { id: "little-prince", title: "The Little Prince", category: "classic", tagline: "A journey across tiny planets, a rose, and a desert fox.", palette: "desert", coverColor: "#1d3557", pages: 5, heroId: "little-prince", heroUrl: null },
];

const FALLBACK_BY_ID = new Map(FALLBACK_CATALOG.map((b) => [b.id, b]));

const SURPRISE_WISHES = [
  { twist: "A tiny shy baby dragon afraid of the dark who discovers glowing starlight lanterns", world: "starlight" },
  { twist: "A tiny clockwork owl searching for the missing midnight chime", world: "starlight" },
  { twist: "A grumpy badger who opens a woodland pancake café", world: "forest" },
  { twist: "An octopus librarian shelving glowing pearls on a coral reef", world: "ocean" },
  { twist: "A paper lighthouse keeper guiding lost firefly boats home", world: "ocean" },
  { twist: "A polar bear cub knitting a scarf for the northern lights", world: "winter" },
  { twist: "A desert fennec fox who discovers an oasis of singing dunes", world: "desert" },
  { twist: "A teacup elephant hosting a floating hat parade in the clouds", world: "wonderland" },
  { twist: "A bumblebee postman delivering daisy-petal letters across the valley", world: "meadow" },
  { twist: "A miniature knight riding a gentle snail to rescue a lost crown", world: "meadow" },
];

const svgCache = new Map();

// ---------- Color Helpers ----------
function parseHexColor(hex) {
  if (typeof hex !== "string") return null;
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(clean)) return null;
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return "#" + [r, g, b].map((v) => clamp(v).toString(16).padStart(2, "0")).join("");
}

function shadeHex(hex, delta) {
  const rgb = parseHexColor(hex);
  if (!rgb) return null;
  const shaded = rgb.map((ch) => (delta >= 0 ? ch + (255 - ch) * delta : ch * (1 + delta)));
  return rgbToHex(shaded);
}
function normalizeWorldKey(palette) {
  const key = String(palette || "forest").toLowerCase().trim();
  if (key === "night") return "starlight";
  return WORLD_META[key] ? key : "forest";
}

function worldLabel(palette) {
  const key = normalizeWorldKey(palette);
  return WORLD_META[key]?.label || "Storybook";
}

// ---------- World backdrops (match src/worlds.js) ----------
function buildDioramaLayers(palette) {
  const key = normalizeWorldKey(palette);

  switch (key) {
    case "desert":
      return {
        sky: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="220" height="240" fill="#635f8a"/>
          <path d="M0 64C64 48 156 48 220 64V240H0Z" fill="#a8798e"/>
          <path d="M0 104C68 88 152 88 220 104V240H0Z" fill="#df9b7a"/>
          <path d="M0 142C72 128 148 128 220 142V240H0Z" fill="#f3be82"/>
          <path d="M0 172C76 160 144 160 220 172V240H0Z" fill="#f9da9c"/>
          <!-- Twilight stars & luminous crescent -->
          <circle cx="160" cy="54" r="22" fill="#fbe7a8" fill-opacity="0.22"/>
          <path d="M161 42A12 12 0 1 0 173 60A9.5 9.5 0 1 1 161 42Z" fill="#fdf1bc"/>
          <path d="M56 48L57.8 52.2L62 54L57.8 55.8L56 60L54.2 55.8L50 54L54.2 52.2Z" fill="#fdf6e6"/>
          <path d="M108 32L109.5 35.5L113 37L109.5 38.5L108 42L106.5 38.5L103 37L106.5 35.5Z" fill="#fae395"/>
          <circle cx="82" cy="66" r="1.7" fill="#fdf6e6" fill-opacity="0.85"/>
          <circle cx="132" cy="44" r="1.6" fill="#fae395" fill-opacity="0.9"/>
          <circle cx="38" cy="78" r="1.4" fill="#fdf6e6" fill-opacity="0.72"/>
          <!-- Distant canyon mesas -->
          <path d="M0 240V162L24 158L36 138H66L78 158L138 162L152 142H184L198 160L220 162V240Z" fill="#c77d56"/>
          <path d="M36 138H52L48 160H26Z" fill="#e2a573" fill-opacity="0.58"/>
          <path d="M152 142H169L164 162H142Z" fill="#e2a573" fill-opacity="0.58"/>
        </svg>`,
        mid: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <!-- Sculpted layered sand dunes -->
          <path d="M0 240V172C48 148 96 164 140 178C172 158 198 154 220 166V240Z" fill="#d68d40"/>
          <path d="M0 172C48 148 96 164 140 178C172 158 198 154 220 166V171C198 159 172 163 140 183C96 169 48 153 0 177Z" fill="#fae3a8" fill-opacity="0.68"/>
          <path d="M0 240V192C56 174 114 194 168 184C192 180 208 184 220 190V240Z" fill="#eab668"/>
          <path d="M0 192C56 174 114 194 168 184C192 180 208 184 220 190V194C208 188 192 184 168 188C114 198 56 178 0 196Z" fill="#fdf0c4" fill-opacity="0.72"/>
          <!-- Warm sandy ground foreground -->
          <path d="M0 240V212C64 204 156 204 220 212V240Z" fill="#f1d39a"/>
        </svg>`,
        fg: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <!-- Desert grass & tiny red rose silhouette -->
          <path d="M0 242C6 218 14 204 26 196C18 214 16 228 18 242Z" fill="#c8833c"/>
          <path d="M12 242C22 224 34 214 48 210C34 222 26 232 24 242Z" fill="#8ea36d"/>
          <path d="M36 240C37 226 40 218 44 210" fill="none" stroke="#667d50" stroke-width="1.6" stroke-linecap="round"/>
          <circle cx="44" cy="209" r="3.4" fill="#c94648"/>
          <circle cx="43.5" cy="208.5" r="1.4" fill="#f2a96b"/>
          <path d="M220 242C214 218 206 204 194 196C202 214 204 228 202 242Z" fill="#c8833c"/>
          <path d="M208 242C198 224 186 214 172 210C186 222 194 232 196 242Z" fill="#8ea36d"/>
        </svg>`,
      };

    case "wonderland":
      return {
        sky: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="220" height="240" fill="#bac8e8"/>
          <path d="M0 64C64 50 156 50 220 64V240H0Z" fill="#d7c8e4"/>
          <path d="M0 108C68 94 152 94 220 108V240H0Z" fill="#ecd2e1"/>
          <path d="M0 148C72 136 148 136 220 148V240H0Z" fill="#f7e7e2"/>
          <!-- Scalloped rose theatre bunting along top arch -->
          <path d="M0 54Q36 74 72 48Q110 70 148 48Q184 74 220 54V42Q184 62 148 38Q110 58 72 38Q36 62 0 42Z" fill="#de94b2" fill-opacity="0.78"/>
          <!-- Fairytale lavender castle spires -->
          <path d="M78 170V124L89 102L100 124V170Z" fill="#ad94cc"/>
          <path d="M98 170V114C103 102 106 94 110 84C114 94 117 102 122 114V170Z" fill="#9a7dc0"/>
          <path d="M120 170V124L131 102L142 124V170Z" fill="#ad94cc"/>
          <path d="M110 84V75L119 78L110 81Z" fill="#d9597e"/>
          <circle cx="110" cy="126" r="3" fill="#f8df94"/>
          <!-- Floating whimsical hearts & petals -->
          <polygon points="44,72 48,77 44,82 40,77" fill="#d9597e" fill-opacity="0.82"/>
          <polygon points="174,68 178,73 174,78 170,73" fill="#f0c34e" fill-opacity="0.9"/>
          <circle cx="64" cy="96" r="2.2" fill="#e689a6"/>
          <circle cx="158" cy="92" r="2.4" fill="#8966b0" fill-opacity="0.82"/>
          <!-- Pastel mint far hills -->
          <path d="M0 240V164C48 144 96 154 142 162C174 150 198 148 220 158V240Z" fill="#84c4bb"/>
        </svg>`,
        mid: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <!-- Sculpted emerald rose-hedge arches -->
          <path d="M0 240V172C24 152 54 152 78 172C100 156 120 156 142 172C166 152 196 152 220 172V240Z" fill="#468d5a"/>
          <path d="M0 240V190C54 178 110 192 166 182C190 178 206 182 220 188V240Z" fill="#7ebd84"/>
          <!-- Hedge tea roses -->
          <circle cx="38" cy="172" r="4.8" fill="#e07491"/><circle cx="38" cy="172" r="2" fill="#f9dbe4"/>
          <circle cx="182" cy="172" r="4.8" fill="#c2446a"/><circle cx="182" cy="172" r="2" fill="#f2a9b9"/>
          <circle cx="110" cy="176" r="4" fill="#f4cf65"/><circle cx="110" cy="176" r="1.7" fill="#fdf7ee"/>
          <!-- Garden lawn & checkered wonderland lane -->
          <path d="M0 240V208C64 200 156 200 220 208V240Z" fill="#b8dbb0"/>
          <path d="M74 240L96 202H124L146 240Z" fill="#f7ebde"/>
          <polygon points="94,208 126,208 131,218 89,218" fill="#e4cad6"/>
          <polygon points="84,228 136,228 142,238 78,238" fill="#e4cad6"/>
        </svg>`,
        fg: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path d="M-2 242C4 218 14 202 26 192C18 214 16 228 18 242Z" fill="#2f8545"/>
          <circle cx="24" cy="212" r="5" fill="#e03547"/><circle cx="23.5" cy="211.5" r="2.2" fill="#f4a9ba"/>
          <path d="M222 242C216 218 206 202 194 192C202 214 204 228 202 242Z" fill="#2f8545"/>
          <circle cx="196" cy="212" r="5" fill="#c42238"/><circle cx="195.5" cy="211.5" r="2.2" fill="#f4a9ba"/>
        </svg>`,
      };

    case "winter":
      return {
        sky: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="220" height="240" fill="#6f9bc6"/>
          <path d="M0 64C64 50 156 50 220 64V240H0Z" fill="#98c0e2"/>
          <path d="M0 108C68 94 152 94 220 108V240H0Z" fill="#c2dcf2"/>
          <path d="M0 150C72 138 148 138 220 150V240H0Z" fill="#e3effa"/>
          <!-- Glacial aurora veil -->
          <path d="M-6 78C46 52 108 90 162 60C188 48 206 60 226 56V74C204 82 184 68 158 80C104 108 42 70 -6 94Z" fill="#98dbe6" fill-opacity="0.58"/>
          <path d="M14 90C64 66 122 98 176 74C198 66 212 72 226 68V80C208 86 190 78 170 88C118 112 58 82 14 102Z" fill="#d0c2e8" fill-opacity="0.50"/>
          <!-- Pale winter sun disc -->
          <circle cx="58" cy="58" r="20" fill="#faebba" fill-opacity="0.34"/>
          <circle cx="58" cy="58" r="12" fill="#f7de96"/>
          <circle cx="58" cy="58" r="8.5" fill="#fcfaf5"/>
          <!-- Geometric paper snowflakes -->
          <g stroke="#fcfaf5" stroke-width="1.2" stroke-linecap="round" stroke-opacity="0.95">
            <path d="M158 46V58M152 52H164M153.8 47.8L162.2 56.2M162.2 47.8L153.8 56.2"/>
            <path d="M184 78V86M180 82H188M181.2 79.2L186.8 84.8M186.8 79.2L181.2 84.8"/>
            <path d="M98 36V44M94 40H102"/>
          </g>
          <!-- Faceted snow-capped alpine peaks -->
          <path d="M0 240V160L38 114L72 152L116 98L162 148L194 118L220 144V240Z" fill="#7c9fc4"/>
          <path d="M38 114L58 150L36 164Z" fill="#b4cfe8" fill-opacity="0.72"/>
          <path d="M116 98L142 146L114 162Z" fill="#b4cfe8" fill-opacity="0.75"/>
          <path d="M194 118L212 148L192 160Z" fill="#b4cfe8" fill-opacity="0.72"/>
          <path d="M38 114L50 128L42 126L38 134L33 126L26 128Z" fill="#fcfaf5"/>
          <path d="M116 98L131 116L121 114L116 124L110 114L100 116Z" fill="#fcfaf5"/>
          <path d="M194 118L206 132L198 130L194 137L189 130L182 132Z" fill="#fcfaf5"/>
        </svg>`,
        mid: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <!-- Frosted spruce trees -->
          <path d="M16 184L30 132L44 184Z" fill="#355854"/>
          <path d="M36 188L50 142L64 188Z" fill="#4b726d"/>
          <path d="M162 186L176 134L190 186Z" fill="#355854"/>
          <path d="M184 184L196 144L208 184Z" fill="#4b726d"/>
          <!-- Layered curving snowdrifts -->
          <path d="M0 240V176C48 160 98 176 146 168C178 162 202 168 220 174V240Z" fill="#dceaf7"/>
          <path d="M0 240V194C58 182 114 198 170 188C194 184 208 188 220 192V240Z" fill="#f7fbfe"/>
          <!-- Frozen glacial ice pond sheen -->
          <ellipse cx="110" cy="222" rx="64" ry="14" fill="#c7dff3"/>
          <path d="M76 219L100 216M124 224L148 220" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"/>
        </svg>`,
        fg: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path d="M0 242C12 222 26 212 44 210C30 224 24 234 22 242Z" fill="#355854"/>
          <circle cx="24" cy="218" r="2.6" fill="#d45550"/>
          <circle cx="30" cy="222" r="2.2" fill="#a63132"/>
          <path d="M220 242C208 222 194 212 176 210C190 224 196 234 198 242Z" fill="#355854"/>
          <circle cx="196" cy="218" r="2.6" fill="#d45550"/>
          <circle cx="190" cy="222" r="2.2" fill="#f5cf72"/>
        </svg>`,
      };

    case "ocean":
      return {
        sky: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="220" height="240" fill="#a9d7e6"/>
          <path d="M0 68C64 54 156 54 220 68V240H0Z" fill="#c9e7ec"/>
          <path d="M0 112C68 98 152 98 220 112V240H0Z" fill="#e5f2ea"/>
          <path d="M0 148C72 136 148 136 220 148V240H0Z" fill="#f8e8c6"/>
          <!-- Shimmering coastal sun disc -->
          <circle cx="158" cy="64" r="26" fill="#f8df90" fill-opacity="0.34"/>
          <circle cx="158" cy="64" r="18" fill="#f8df90" fill-opacity="0.48"/>
          <circle cx="158" cy="64" r="13" fill="#f2c95d"/>
          <circle cx="158" cy="64" r="9" fill="#fbe59e"/>
          <!-- Trade-wind paper clouds -->
          <path d="M26 72C26 62 38 56 48 60C54 50 74 50 80 60C88 58 96 64 96 72Z" fill="#fdf8eb"/>
          <!-- Soaring seabirds -->
          <path d="M84 94Q89 89 94 94Q99 89 104 94" fill="none" stroke="#4f7c91" stroke-width="1.4" stroke-linecap="round"/>
          <path d="M112 82Q116 78 120 82Q124 78 128 82" fill="none" stroke="#4f7c91" stroke-width="1.2" stroke-linecap="round"/>
          <!-- Distant island cove & tiny lighthouse -->
          <path d="M0 176V154C24 140 50 132 76 150C92 162 104 166 118 166V176Z" fill="#5e9a8a"/>
          <path d="M134 176V164C156 156 178 134 202 148C210 154 216 158 220 158V176Z" fill="#4f8d84"/>
          <path d="M180 146L182 128H188L190 146Z" fill="#fdf7e8"/>
          <path d="M181.5 134H188.5L189 138H181Z" fill="#e4725e"/>
          <path d="M180.5 128L185 122L189.5 128Z" fill="#e4725e"/>
          <circle cx="185" cy="127" r="2" fill="#f7da7c"/>
        </svg>`,
        mid: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <!-- Layered scalloped turquoise-to-teal paper ocean waves -->
          <path d="M0 240V166C55 162 165 162 220 166V240Z" fill="#3a86ae"/>
          <path d="M0 240V182C26 172 48 188 74 178C100 168 124 188 150 178C176 168 198 186 220 176V240Z" fill="#2e7ea6"/>
          <path d="M0 182C26 172 48 188 74 178C100 168 124 188 150 178C176 168 198 186 220 176V180C198 190 176 172 150 182C124 192 100 172 74 182C48 192 26 176 0 186Z" fill="#fdf7e8" fill-opacity="0.58"/>
          <path d="M0 240V198C28 188 54 204 82 194C110 184 136 204 164 194C188 186 206 198 220 194V240Z" fill="#51b3b0"/>
          <path d="M0 240V214C34 206 68 218 106 212C146 206 184 218 220 210V240Z" fill="#85cdd0"/>
          <!-- Sandy sunlit cove rim -->
          <path d="M36 240C52 220 82 214 114 216C146 218 172 224 188 240Z" fill="#f2dfa9"/>
        </svg>`,
        fg: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path d="M4 242C0 222 10 206 8 192C14 206 14 224 16 242Z" fill="#2d8381"/>
          <path d="M18 242C22 226 30 218 40 212" fill="none" stroke="#e4725e" stroke-width="2.4" stroke-linecap="round"/>
          <path d="M216 242C220 222 210 206 212 192C206 206 206 224 204 242Z" fill="#296994"/>
          <path d="M186 240C186 228 206 228 206 240Z" fill="#f4e7cb"/>
        </svg>`,
      };

    case "meadow":
      return {
        sky: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="220" height="240" fill="#b4d9ef"/>
          <path d="M0 68C64 54 156 54 220 68V240H0Z" fill="#cee6f1"/>
          <path d="M0 112C68 98 152 98 220 112V240H0Z" fill="#e5f1ea"/>
          <path d="M0 152C72 140 148 140 220 152V240H0Z" fill="#fbf6df"/>
          <!-- Bright buttercup sun -->
          <circle cx="110" cy="56" r="24" fill="#f8e28c" fill-opacity="0.34"/>
          <circle cx="110" cy="56" r="14" fill="#f1c754"/>
          <circle cx="110" cy="56" r="10" fill="#fbe595"/>
          <!-- Fluffy paper clouds -->
          <path d="M20 76C20 66 32 60 42 64C48 54 68 54 74 64C82 62 90 68 90 76Z" fill="#fefaf0"/>
          <path d="M142 74C142 65 152 60 162 64C168 56 184 56 190 64C198 62 204 67 204 74Z" fill="#fefaf0"/>
          <!-- Far sunlit clover hill & tiny cottage windmill -->
          <path d="M0 240V164C46 138 98 140 144 160C174 146 198 144 220 154V240Z" fill="#b5d37b"/>
          <path d="M168 152L174 128L180 152Z" fill="#e38c67"/>
          <path d="M171 129L174 123L177 129Z" fill="#9d452e"/>
          <path d="M165 126L183 140M183 126L165 140" stroke="#fef8e6" stroke-width="1.7" stroke-linecap="round"/>
          <ellipse cx="44" cy="144" rx="4.5" ry="13" fill="#6b9948"/>
          <ellipse cx="55" cy="147" rx="3.5" ry="10" fill="#6b9948"/>
        </svg>`,
        mid: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <!-- Rolling sunlit clover hills -->
          <path d="M0 240V174C52 154 106 174 158 162C186 156 206 162 220 168V240Z" fill="#87b454"/>
          <path d="M0 240V192C58 180 116 196 174 186C196 182 210 186 220 190V240Z" fill="#a5c867"/>
          <path d="M0 240V210C64 202 156 202 220 210V240Z" fill="#cbe095"/>
          <!-- Winding cream cottage footpath -->
          <path d="M74 240C88 220 104 206 122 192L134 192C122 208 118 222 128 240Z" fill="#f2e2be"/>
        </svg>`,
        fg: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path d="M-2 242C4 218 14 204 26 194C18 214 16 228 18 242Z" fill="#5c8c3d"/>
          <path d="M12 242C22 224 34 214 48 210C34 222 26 232 24 242Z" fill="#89b555"/>
          <circle cx="28" cy="214" r="3.4" fill="#fef8e6"/><circle cx="28" cy="214" r="1.5" fill="#f1c754"/>
          <circle cx="40" cy="222" r="2.6" fill="#c5a0d9"/>
          <path d="M222 242C216 218 206 204 194 194C202 214 204 228 202 242Z" fill="#5c8c3d"/>
          <path d="M208 242C198 224 186 214 172 210C186 222 194 232 196 242Z" fill="#89b555"/>
          <circle cx="192" cy="214" r="3.4" fill="#fef8e6"/><circle cx="192" cy="214" r="1.5" fill="#daa132"/>
          <circle cx="180" cy="222" r="2.6" fill="#e9a9b3"/>
        </svg>`,
      };

    case "starlight":
      return {
        sky: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="220" height="240" fill="#1b264a"/>
          <path d="M0 64C64 48 156 48 220 64V240H0Z" fill="#25345e"/>
          <path d="M0 112C68 94 152 94 220 112V240H0Z" fill="#324675"/>
          <!-- Soft aurora paper ribbon -->
          <path d="M0 98C48 76 104 114 164 82C186 70 206 74 220 84V112C206 102 186 98 164 110C104 142 48 104 0 126Z" fill="#6d6aa8" fill-opacity="0.45"/>
          <path d="M0 114C56 96 112 132 174 98C194 88 210 92 220 98V122C210 116 194 112 174 122C112 156 56 120 0 138Z" fill="#4f959a" fill-opacity="0.32"/>
          <!-- Glowing crescent moon & constellation -->
          <circle cx="162" cy="54" r="24" fill="#fbe49c" fill-opacity="0.18"/>
          <path d="M163 40A13 13 0 1 0 176 60A10 10 0 1 1 163 40Z" fill="#fdf0b6"/>
          <path d="M36 48L62 36L92 52L118 40" fill="none" stroke="#f7e6ad" stroke-width="0.9" stroke-opacity="0.45"/>
          <circle cx="36" cy="48" r="2.1" fill="#fdf6e6"/>
          <circle cx="62" cy="36" r="2.5" fill="#fae395"/>
          <circle cx="92" cy="52" r="2" fill="#fdf6e6"/>
          <circle cx="118" cy="40" r="1.8" fill="#fae395"/>
          <path d="M190 92L192 97L197 99L192 101L190 106L188 101L183 99L188 97Z" fill="#fae395"/>
          <circle cx="48" cy="82" r="1.6" fill="#fdf6e6" fill-opacity="0.8"/>
          <!-- Distant moonlit ridge -->
          <path d="M0 240V156L38 130L76 150L116 122L160 148L196 130L220 144V240Z" fill="#2c3e68"/>
        </svg>`,
        mid: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path d="M12 184L28 126L44 184Z" fill="#1e3c4c"/>
          <path d="M32 186L50 118L68 186Z" fill="#274b5b"/>
          <path d="M154 186L172 120L190 186Z" fill="#274b5b"/>
          <path d="M178 184L194 130L210 184Z" fill="#1e3c4c"/>
          <path d="M0 240V176C48 158 96 174 144 166C176 160 200 166 220 172V240Z" fill="#29435c"/>
          <path d="M0 240V192C56 180 112 196 168 186C192 182 208 186 220 190V240Z" fill="#32506a"/>
          <path d="M0 240V210C64 202 156 202 220 210V240Z" fill="#3c5e77"/>
          <path d="M74 240C88 220 104 206 122 192L134 192C120 208 116 222 128 240Z" fill="#6f87a1" fill-opacity="0.65"/>
          <!-- Warm floating fireflies -->
          <circle cx="52" cy="146" r="6" fill="#fae284" fill-opacity="0.24"/><circle cx="52" cy="146" r="2.2" fill="#fff3b5"/>
          <circle cx="176" cy="150" r="6" fill="#fae284" fill-opacity="0.24"/><circle cx="176" cy="150" r="2.2" fill="#fff3b5"/>
          <circle cx="128" cy="126" r="4.5" fill="#fae284" fill-opacity="0.22"/><circle cx="128" cy="126" r="1.8" fill="#fff3b5"/>
        </svg>`,
        fg: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path d="M-2 242C4 216 14 202 26 192C18 214 16 228 18 242Z" fill="#183244"/>
          <path d="M12 242C22 224 34 214 48 210C34 222 26 232 24 242Z" fill="#254c5e"/>
          <path d="M222 242C216 216 206 202 194 192C202 214 204 228 202 242Z" fill="#183244"/>
          <path d="M208 242C198 224 186 214 172 210C186 222 194 232 196 242Z" fill="#254c5e"/>
        </svg>`,
      };

    case "forest":
    default:
      return {
        sky: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="220" height="240" fill="#c7dcd9"/>
          <path d="M0 68C64 54 156 54 220 68V240H0Z" fill="#dbe8d7"/>
          <path d="M0 112C68 98 152 98 220 112V240H0Z" fill="#ede7ce"/>
          <path d="M0 152C72 140 148 140 220 152V240H0Z" fill="#f7eed8"/>
          <!-- Sunlit woodland sun & warm translucent rays -->
          <circle cx="158" cy="58" r="26" fill="#f8df8c" fill-opacity="0.34"/>
          <circle cx="158" cy="58" r="18" fill="#f8df8c" fill-opacity="0.46"/>
          <circle cx="158" cy="58" r="12.5" fill="#edbd58"/>
          <circle cx="158" cy="58" r="8.8" fill="#fae08e"/>
          <!-- Gentle sunlit cream clouds -->
          <path d="M24 72C24 62 36 56 46 60C52 50 72 50 78 60C86 58 94 64 94 72Z" fill="#fcf7ea"/>
          <!-- Distant sage woodland ridge -->
          <path d="M0 240V154L36 126L72 148L114 114L158 144L196 124L220 140V240Z" fill="#a9bea0"/>
          <path d="M114 114L138 142L112 154Z" fill="#c6d4b7" fill-opacity="0.62"/>
          <!-- Far pine ridge -->
          <path d="M0 240V166C46 144 96 154 140 166C174 150 198 148 220 158V240Z" fill="#89a36f"/>
        </svg>`,
        mid: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <!-- Layered pine woodland silhouettes -->
          <path d="M10 184L26 126L42 184Z" fill="#4b7150"/>
          <path d="M30 186L48 118L66 186Z" fill="#5e8355"/>
          <path d="M156 186L174 120L192 186Z" fill="#5e8355"/>
          <path d="M180 184L196 130L212 184Z" fill="#4b7150"/>
          <!-- Mossy rolling forest hills -->
          <path d="M0 240V176C48 158 96 174 144 166C176 160 200 166 220 172V240Z" fill="#6c8d4d"/>
          <path d="M0 240V192C56 180 112 196 168 186C192 182 208 186 220 190V240Z" fill="#8ba55d"/>
          <path d="M0 240V210C64 202 156 202 220 210V240Z" fill="#ced8a3"/>
          <!-- Warm golden winding woodland footpath -->
          <path d="M72 240C86 220 102 206 122 192L134 192C120 208 116 222 128 240Z" fill="#efe0b8"/>
          <!-- Tiny sunlit floating woodland leaves -->
          <ellipse cx="64" cy="110" rx="3.2" ry="1.6" transform="rotate(-24 64 110)" fill="#deab43" fill-opacity="0.72"/>
          <ellipse cx="148" cy="102" rx="3" ry="1.5" transform="rotate(18 148 102)" fill="#c8632f" fill-opacity="0.62"/>
        </svg>`,
        fg: `<svg viewBox="0 0 220 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path d="M-2 242C4 216 14 202 26 192C18 214 16 228 18 242Z" fill="#3b5f43"/>
          <path d="M12 242C22 224 34 214 48 210C34 222 26 232 24 242Z" fill="#6f904f"/>
          <circle cx="32" cy="218" r="2.6" fill="#c8632f"/>
          <circle cx="38" cy="224" r="2.2" fill="#deab43"/>
          <path d="M222 242C216 216 206 202 194 192C202 214 204 228 202 242Z" fill="#375941"/>
          <path d="M208 242C198 224 186 214 172 210C186 222 194 232 196 242Z" fill="#8ea75e"/>
          <!-- Dainty storybook toadstool -->
          <path d="M180 240L181 228H185L186 240Z" fill="#f3e4c3"/>
          <path d="M175 230C175 221 191 221 191 230Z" fill="#c8632f"/>
          <circle cx="180.5" cy="226" r="1.2" fill="#fcf5e5"/>
          <circle cx="186" cy="227" r="1" fill="#fcf5e5"/>
        </svg>`,
      };
  }
}

// ---------- Story Composer ----------
function initComposer() {
  const form = document.getElementById("composerForm");
  const input = document.getElementById("twist");
  const inputWrap = document.getElementById("inputWrap");
  const foldBtn = document.getElementById("foldBtn");
  const surpriseBtn = document.getElementById("surpriseBtn");
  const feedback = document.getElementById("composerFeedback");
  const worldPills = document.getElementById("palette");
  const chipsContainer = document.getElementById("inspirationChips");

  if (!form || !input || !foldBtn) return;

  let selectedWorld = "auto";
  let userPickedWorld = false;
  let surpriseIdx = Math.floor(Math.random() * SURPRISE_WISHES.length);

  function setWorld(world, explicit = true) {
    selectedWorld = world || "auto";
    if (explicit) userPickedWorld = selectedWorld !== "auto";
    if (!worldPills) return;
    for (const btn of worldPills.querySelectorAll(".world-tab")) {
      const match = btn.dataset.world === selectedWorld;
      btn.classList.toggle("is-active", match);
      btn.setAttribute("aria-checked", match ? "true" : "false");
    }
  }

  function launchStory(twistText) {
    const clean = (twistText || "").trim();
    if (!clean) {
      if (feedback) feedback.textContent = "Write a few words first, or pick one of the ideas below.";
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
      params.set("palette", selectedWorld);
    }

    const label = foldBtn.querySelector(".btn-primary__label");
    if (label) label.textContent = "Opening…";
    foldBtn.disabled = true;
    window.location.href = `/book/?${params.toString()}`;
  }

  surpriseBtn?.addEventListener("click", () => {
    const cur = input.value.trim().toLowerCase();
    let idea = SURPRISE_WISHES[surpriseIdx % SURPRISE_WISHES.length];
    surpriseIdx = (surpriseIdx + 1) % SURPRISE_WISHES.length;
    if (idea.twist.toLowerCase() === cur) {
      idea = SURPRISE_WISHES[surpriseIdx % SURPRISE_WISHES.length];
      surpriseIdx = (surpriseIdx + 1) % SURPRISE_WISHES.length;
    }
    input.value = idea.twist;
    setWorld(idea.world, false);
    if (feedback) feedback.textContent = "";
    input.focus();
  });

  worldPills?.addEventListener("click", (e) => {
    const btn = e.target.closest(".world-tab");
    if (!btn) return;
    setWorld(btn.dataset.world, true);
  });

  chipsContainer?.addEventListener("click", (e) => {
    const btn = e.target.closest(".prompt-chip");
    if (!btn) return;
    input.value = btn.dataset.twist || btn.textContent.trim();
    if (!userPickedWorld && btn.dataset.world) setWorld(btn.dataset.world, false);
    if (feedback) feedback.textContent = "";
    input.focus();
  });

  input.addEventListener("input", () => {
    if (feedback && feedback.textContent) feedback.textContent = "";
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    launchStory(input.value);
  });

  window.addEventListener("pageshow", () => {
    const label = foldBtn.querySelector(".btn-primary__label");
    if (label) label.textContent = "Fold book";
    foldBtn.disabled = false;
  });
}

// ---------- SVG Sanitizer, ViewBox Fit & Zero-Seam Seal ----------
const SOLID_HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const DETAIL_PART_RE = /\b(eye|pupil|iris|highlight|lash|eyelash|eyebrow|brow|nostril|nose|mouth|lip|smile|tooth|teeth|cheek|forehead|rivet|clasp|buckle|shoelace|lace|freckle|glint|sparkle|marking|button)\b/i;

function sanitizeAndScopeSvg(svgText, scopeId) {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  if (doc.querySelector("parsererror")) return null;
  const svg = doc.documentElement;
  if (!svg || svg.tagName.toLowerCase() !== "svg") return null;

  // Strip scripts, inline event handlers, and any SVG <filter> tags (strict 0-filter rule)
  for (const bad of svg.querySelectorAll("script, filter")) bad.remove();
  for (const el of svg.querySelectorAll("*")) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || name === "filter") el.removeAttribute(attr.name);
    }
  }

  let vb = svg.getAttribute("viewBox");
  if (!vb || vb.trim().split(/[\s,]+/).length !== 4) {
    const w = parseFloat(svg.getAttribute("width")) || 512;
    const h = parseFloat(svg.getAttribute("height")) || 512;
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  }
  svg.removeAttribute("width");
  svg.removeAttribute("height");
  svg.setAttribute("preserveAspectRatio", "xMidYMax meet");
  svg.setAttribute("focusable", "false");

  const prefix = `pt-${String(scopeId).replace(/[^a-zA-Z0-9_-]/g, "")}-`;
  const idMap = new Map();
  for (const el of svg.querySelectorAll("[id]")) {
    const oldId = el.getAttribute("id");
    if (!oldId) continue;
    const nextId = prefix + oldId;
    idMap.set(oldId, nextId);
    el.setAttribute("id", nextId);
  }
  if (idMap.size > 0) {
    const re = /url\(#([^)]+)\)/g;
    for (const el of svg.querySelectorAll("*")) {
      for (const attr of [...el.attributes]) {
        const val = attr.value;
        if (val.includes("url(#")) {
          el.setAttribute(attr.name, val.replace(re, (m, id) => (idMap.has(id) ? `url(#${idMap.get(id)})` : m)));
        } else if ((attr.name === "href" || attr.name === "xlink:href") && val.startsWith("#")) {
          const ref = val.slice(1);
          if (idMap.has(ref)) el.setAttribute(attr.name, `#${idMap.get(ref)}`);
        }
      }
    }
  }

  return document.importNode(svg, true);
}

function partCommentOf(el) {
  let cur = el.parentNode;
  for (let depth = 0; depth < 3 && cur; depth++, cur = cur.parentNode) {
    for (const node of cur.childNodes) {
      if (node.nodeType === 8 && node.nodeValue && node.nodeValue.trim()) {
        return node.nodeValue.trim();
      }
    }
  }
  return "";
}

function subpathCount(shape) {
  if (shape.tagName.toLowerCase() !== "path") return 1;
  const d = shape.getAttribute("d") || "";
  const m = d.match(/[Mm]/g);
  return m ? m.length : 1;
}

function sealSvgSeams(svgEl, bbox) {
  let maxDim = bbox && Number.isFinite(bbox.width) ? Math.max(bbox.width, bbox.height) : 0;
  if (maxDim < 8) {
    const parts = (svgEl.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3])) {
      maxDim = Math.max(parts[2], parts[3]);
    }
  }
  if (maxDim < 8) return;

  const bleed = Math.max(0.9, Math.min(2.8, maxDim * 0.0044)).toFixed(2);
  const minPartSize = maxDim * 0.022;

  for (const shape of svgEl.querySelectorAll("path, polygon, rect, circle, ellipse")) {
    const fill = (shape.getAttribute("fill") || "").trim();
    if (!SOLID_HEX_RE.test(fill)) continue;

    const existingStroke = (shape.getAttribute("stroke") || "").trim().toLowerCase();
    if (existingStroke && existingStroke !== "none") continue;

    const opacity = parseFloat(shape.getAttribute("opacity") ?? "1");
    const fillOpacity = parseFloat(shape.getAttribute("fill-opacity") ?? "1");
    if (opacity < 0.99 || fillOpacity < 0.99) continue;

    const partName = partCommentOf(shape);
    if (partName && DETAIL_PART_RE.test(partName)) continue;

    // Skip compound paths with 3+ subpaths (F13 often cuts eye-whites/noses as holes inside a face path)
    if (subpathCount(shape) >= 3) continue;

    try {
      const sb = shape.getBBox();
      if (Math.max(sb.width, sb.height) < minPartSize) continue;
    } catch { /* proceed if getBBox unavailable */ }

    shape.setAttribute("stroke", fill);
    shape.setAttribute("stroke-width", bleed);
    shape.setAttribute("stroke-linejoin", "round");
    shape.setAttribute("stroke-linecap", "round");
    shape.setAttribute("paint-order", "stroke");
    shape.dataset.seamSealed = "1";
  }
}

function fitViewBox(svgEl) {
  try {
    const bb = svgEl.getBBox();
    if (!bb || !Number.isFinite(bb.x) || bb.width < 8 || bb.height < 8) return null;
    const pad = Math.max(bb.width, bb.height) * 0.03;
    svgEl.setAttribute(
      "viewBox",
      `${(bb.x - pad).toFixed(1)} ${(bb.y - pad).toFixed(1)} ${(bb.width + pad * 2).toFixed(1)} ${(bb.height + pad * 2).toFixed(1)}`
    );
    return bb;
  } catch { return null; }
}

function toSameOriginPath(rawUrl) {
  const u = new URL(String(rawUrl || ""), location.href);
  if (u.origin !== location.origin) throw new Error("Cross-origin asset blocked");
  return u.pathname.replace(/^\/+/, "") + u.search;
}

async function fetchSvg(url) {
  if (!url) return null;
  if (svgCache.has(url)) return svgCache.get(url);
  let rel;
  try { rel = toSameOriginPath(url); } catch { svgCache.set(url, null); return null; }
  const res = await fetch(`/${rel}`);
  if (!res.ok) { svgCache.set(url, null); return null; }
  const text = await res.text();
  if (!text.includes("<svg")) { svgCache.set(url, null); return null; }
  svgCache.set(url, text);
  return text;
}

// ---------- Character figures ----------
// Mount a fresh, ID-scoped copy of a hero SVG into `host`, then fit and seal it (needs layout).
async function mountFigure(host, url, scope) {
  const text = await fetchSvg(url);
  if (!text) return null;
  const svg = sanitizeAndScopeSvg(text, scope);
  if (!svg) return null;
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("is-hydrating");
  host.replaceChildren(svg);
  const bb = fitViewBox(svg);
  sealSvgSeams(svg, bb);
  requestAnimationFrame(() => svg.classList.remove("is-hydrating"));
  return svg;
}

// Crop a mounted figure to a square around its head (falls back to the top of the figure).
function focusHead(svg) {
  const ctm = svg.getScreenCTM();
  if (!ctm) return;
  const inv = ctm.inverse();
  const toUser = (x, y) => new DOMPoint(x, y).matrixTransform(inv);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const shape of svg.querySelectorAll("path, polygon, rect, circle, ellipse")) {
    const part = partCommentOf(shape).toLowerCase();
    if (!/^(head|face|muzzle|ear|ear rim|ear frill|head scale|inner ear)\b/.test(part)) continue;
    const r = shape.getBoundingClientRect();
    if (!r.width) continue;
    const a = toUser(r.left, r.top), b = toUser(r.right, r.bottom);
    x0 = Math.min(x0, a.x); y0 = Math.min(y0, a.y); x1 = Math.max(x1, b.x); y1 = Math.max(y1, b.y);
  }
  if (!Number.isFinite(x0)) {
    const vb = svg.viewBox.baseVal;
    const side = Math.min(vb.width, vb.height) * 0.62;
    svg.setAttribute("viewBox", `${vb.x + (vb.width - side) / 2} ${vb.y} ${side} ${side}`);
  } else {
    const side = Math.max(x1 - x0, y1 - y0) * 1.3;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    svg.setAttribute("viewBox", `${cx - side / 2} ${cy - side / 2} ${side} ${side}`);
  }
  svg.setAttribute("preserveAspectRatio", "xMidYMid slice");
}

// ---------- Hero: the real reader in an iframe ----------
// The iframe renders the reader at a fixed 900px tall (it sizes the book by height) and a width with
// room to spare either side, then is scaled to the page. Narrow screens use a tighter canvas.
const READER_H = 900;
const READER_CROP_TOP = 48;

function initStage(books) {
  const frame = document.getElementById("stageFrame");
  const iframe = document.getElementById("liveBook");
  const cast = document.getElementById("cast");
  const prevBtn = document.getElementById("prevPage");
  const nextBtn = document.getElementById("nextPage");
  const countEl = document.getElementById("pageCount");
  const openLink = document.getElementById("openBook");
  if (!frame || !iframe) return;

  const byId = new Map(books.map((b) => [b.id, b]));
  const fit = () => {
    const w = frame.clientWidth;
    const rw = w < 700 ? 1300 : 1680;
    const s = Math.min(1, w / rw);
    frame.style.setProperty("--rw", `${rw}px`);
    frame.style.setProperty("--s", String(s));
    frame.style.setProperty("--x", `${(w - rw * s) / 2}px`);
    frame.style.height = `${(READER_H - READER_CROP_TOP) * s}px`;
  };
  fit();
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(fit).observe(frame);

  let starter = "pip";
  let loadSeq = 0;
  let dotsObserver = null;
  let userDriving = false; // stop auto-turning once someone touches the book
  let inView = true;

  const readerDoc = () => {
    try { return iframe.contentDocument; } catch { return null; }
  };
  const readerWin = () => {
    try { return iframe.contentWindow; } catch { return null; }
  };

  function syncCount() {
    const doc = readerDoc();
    const dots = doc ? [...doc.querySelectorAll("#dots button[data-page]")] : [];
    const at = Math.max(0, dots.findIndex((d) => d.classList.contains("on")));
    if (countEl) countEl.textContent = dots.length ? `Page ${at + 1} of ${dots.length}` : "";
    if (prevBtn) prevBtn.disabled = dots.length === 0 || at === 0;
    return { at, total: dots.length, dots };
  }

  function onReaderReady() {
    frame.classList.remove("is-loading");
    const doc = readerDoc();
    const dotsEl = doc?.getElementById("dots");
    dotsObserver?.disconnect();
    if (dotsEl) {
      dotsObserver = new MutationObserver(syncCount);
      dotsObserver.observe(dotsEl, { subtree: true, attributes: true, attributeFilter: ["class"], childList: true });
    }
    syncCount();
    // A pointer inside the book means someone is playing with it: stop the slideshow.
    doc?.addEventListener("pointerdown", () => { userDriving = true; }, { once: true });
  }

  // The reader sets window.__ready once the first spread is up. The first page may already be
  // loading (or loaded) before this runs, so watch it now; after a book switch, wait for the load event.
  function watchReady() {
    const seq = loadSeq;
    const started = performance.now();
    const poll = () => {
      if (seq !== loadSeq) return;
      if (readerWin()?.__ready) onReaderReady();
      else if (performance.now() - started < 25000) setTimeout(poll, 120);
      else frame.classList.remove("is-loading");
    };
    poll();
  }
  let switching = false;
  iframe.addEventListener("load", () => {
    if (!switching) return;
    switching = false;
    watchReady();
  });
  frame.classList.add("is-loading");
  watchReady();

  function turn(dir) {
    const win = readerWin();
    if (!win?.turn) return;
    const { at, total, dots } = syncCount();
    if (dir > 0 && total && at === total - 1) {
      dots[0]?.click(); // wrap to the first spread instead of closing the book
      return;
    }
    win.turn(dir);
  }

  prevBtn?.addEventListener("click", () => { userDriving = true; turn(-1); });
  nextBtn?.addEventListener("click", () => { userDriving = true; turn(1); });

  function show(id) {
    if (id === starter) return;
    starter = id;
    loadSeq++;
    switching = true;
    frame.classList.add("is-loading");
    iframe.src = `/book/?starter=${encodeURIComponent(id)}&ui=0&embed=1`;
    const book = byId.get(id);
    iframe.title = book ? `Live pop-up book: ${book.title}` : "Live pop-up book";
    if (openLink) openLink.href = `/book/?starter=${encodeURIComponent(id)}`;
    if (countEl) countEl.textContent = "";
    for (const btn of cast.querySelectorAll(".cast-btn")) {
      const on = btn.dataset.starter === id;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    }
    userDriving = false;
  }

  cast?.addEventListener("click", (e) => {
    const btn = e.target.closest(".cast-btn");
    if (btn) show(btn.dataset.starter);
  });

  // Little portraits on the cast buttons, cropped from each book's real hero.
  for (const face of cast?.querySelectorAll(".cast-face") || []) {
    const book = byId.get(face.dataset.face);
    if (!book?.heroUrl) continue;
    mountFigure(face, book.heroUrl, `face-${book.id}`).then((svg) => svg && focusHead(svg));
  }

  // Gentle slideshow: turn a page every few seconds while the book is on screen and nobody is using it.
  if (typeof IntersectionObserver !== "undefined") {
    new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; }, { threshold: 0.35 }).observe(frame);
  }
  let hovering = false;
  frame.addEventListener("pointerenter", () => { hovering = true; });
  frame.addEventListener("pointerleave", () => { hovering = false; });
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!reduced) {
    setInterval(() => {
      if (userDriving || hovering || !inView || document.hidden || frame.classList.contains("is-loading")) return;
      turn(1);
    }, 7000);
  }
}

// ---------- Library ----------
const pendingHydrations = new WeakMap();
const observer = typeof IntersectionObserver !== "undefined"
  ? new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        const task = pendingHydrations.get(entry.target);
        if (task) {
          pendingHydrations.delete(entry.target);
          task();
        }
      }
    }, { rootMargin: "320px 0px" })
  : null;

function lazily(el, task) {
  if (!observer) return void task();
  pendingHydrations.set(el, task);
  observer.observe(el);
}

function sceneLayer(markup) {
  const el = document.createElement("div");
  el.className = "cover-layer";
  el.setAttribute("aria-hidden", "true");
  const parsed = new DOMParser().parseFromString(String(markup || ""), "text/html");
  const svg = parsed.body?.querySelector("svg");
  if (svg) {
    svg.querySelectorAll("script, foreignObject").forEach(n => n.remove());
    el.append(document.importNode(svg, true));
  }
  return el;
}

function buildBookCard(book) {
  const world = normalizeWorldKey(book.palette);
  const meta = WORLD_META[world] || WORLD_META.forest;
  const layers = buildDioramaLayers(world);

  const item = document.createElement("article");
  item.className = "book-item";
  item.dataset.world = world;
  item.dataset.bookId = book.id;

  const link = document.createElement("a");
  link.className = "book-link";
  link.href = `/book/?starter=${encodeURIComponent(book.id)}`;

  const cover = document.createElement("div");
  cover.className = "cover";
  cover.style.setProperty("--cloth-c", parseHexColor(book.coverColor) ? book.coverColor : "#7b2f2b");

  const title = document.createElement("h3");
  title.className = "cover-title";
  title.textContent = book.title || "Untitled";
  cover.appendChild(title);

  const scene = document.createElement("div");
  scene.className = "cover-scene";
  scene.appendChild(sceneLayer(layers.sky + layers.mid));
  const art = document.createElement("div");
  art.className = "cover-art sticker";
  scene.appendChild(art);
  scene.appendChild(sceneLayer(layers.fg));
  cover.appendChild(scene);
  link.appendChild(cover);

  const metaEl = document.createElement("p");
  metaEl.className = "book-meta";
  metaEl.textContent = `${meta.label} · ${book.category === "classic" ? "Classic" : "Original"}`;
  link.appendChild(metaEl);

  if (book.tagline) {
    const tag = document.createElement("p");
    tag.className = "book-tag";
    tag.textContent = book.tagline.replace(/\.?\s*$/, ".");
    link.appendChild(tag);
  }

  item.appendChild(link);
  if (book.heroUrl) lazily(art, () => mountFigure(art, book.heroUrl, `cover-${book.id}`));
  return item;
}

function buildSkeletons(count) {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const el = document.createElement("div");
    el.className = "book-item book-item--skeleton";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<div class="cover"></div>';
    frag.appendChild(el);
  }
  return frag;
}

function normalizeBook(raw) {
  const fb = FALLBACK_BY_ID.get(raw.id) || {};
  return {
    id: raw.id,
    title: raw.title || fb.title || raw.id,
    category: raw.category || fb.category || "original",
    tagline: raw.tagline || fb.tagline || "",
    palette: normalizeWorldKey(raw.palette || fb.palette || "forest"),
    coverColor: raw.coverColor || fb.coverColor || "#7b2f2b",
    pages: Number(raw.pages) || fb.pages || 5,
    heroId: raw.heroId || fb.heroId || raw.id,
    heroUrl: raw.heroUrl !== undefined ? raw.heroUrl : (fb.heroUrl || null),
  };
}

async function fetchLibraryBooks() {
  for (const url of ["/api/library", "/api/starters"]) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) return data.map(normalizeBook);
    } catch { /* try the next source */ }
  }
  return FALLBACK_CATALOG;
}

const NUMBER_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen"];

function initLibrary(books) {
  const grid = document.getElementById("libraryGrid");
  const filters = document.getElementById("worldFilterTabs");
  const meta = document.getElementById("libraryMeta");
  if (!grid) return;

  if (meta) {
    const n = books.length;
    meta.textContent = `${NUMBER_WORDS[n] || n} ${n === 1 ? "book" : "books"} to start from. Every one can be repainted and printed.`;
  }

  const worlds = new Set(books.map((b) => b.palette));
  for (const btn of filters?.querySelectorAll(".filter") || []) {
    if (btn.dataset.world !== "all" && !worlds.has(btn.dataset.world)) btn.hidden = true;
  }

  const cards = books.map(buildBookCard);
  grid.replaceChildren(...cards);

  filters?.addEventListener("click", (e) => {
    const btn = e.target.closest(".filter");
    if (!btn) return;
    const world = btn.dataset.world || "all";
    for (const tab of filters.querySelectorAll(".filter")) {
      const on = tab === btn;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-selected", on ? "true" : "false");
    }
    for (const card of cards) card.hidden = world !== "all" && card.dataset.world !== world;
  });
}

// ---------- Read it · Paint it · Print it ----------
const PAINT_SWATCHES = ["#c85a32", "#2f7e82", "#e0aa36", "#b83b5e"];

function initSteps(books) {
  const pip = books.find((b) => b.id === "pip") || FALLBACK_BY_ID.get("pip");
  const url = pip?.heroUrl;
  if (!url) return;

  // 1 · a small pop-up card with Pip standing in her forest
  const readHost = document.getElementById("artRead");
  if (readHost) {
    const layers = buildDioramaLayers(pip.palette || "forest");
    const card = document.createElement("div");
    card.className = "mini-card";
    card.appendChild(sceneLayer(layers.sky + layers.mid));
    const art = document.createElement("div");
    art.className = "mini-card-art sticker";
    card.appendChild(art);
    card.appendChild(sceneLayer(layers.fg));
    readHost.appendChild(card);
    lazily(art, () => mountFigure(art, url, "step-read"));
  }

  // 2 · the scarf changes colour, shading kept
  const paintHost = document.getElementById("paintFigure");
  const dotsHost = document.getElementById("paintDots");
  if (paintHost && dotsHost) {
    lazily(paintHost, async () => {
      const svg = await mountFigure(paintHost, url, "step-paint");
      if (!svg) return;
      paintHost.classList.add("sticker");
      const scarf = [...svg.querySelectorAll("path, polygon, rect, circle, ellipse")].filter((s) =>
        /\bscarf\b/i.test(partCommentOf(s)) && SOLID_HEX_RE.test((s.getAttribute("fill") || "").trim())
      );
      if (!scarf.length) return;
      for (const s of scarf) { s.dataset.paint = "1"; s.dataset.orig = s.getAttribute("fill"); }

      const lum = (hex) => { const [r, g, b] = parseHexColor(hex); return 0.299 * r + 0.587 * g + 0.114 * b; };
      // the most common scarf fill is the base tone; others keep their relative lightness
      const counts = new Map();
      for (const s of scarf) counts.set(s.dataset.orig.toLowerCase(), (counts.get(s.dataset.orig.toLowerCase()) || 0) + 1);
      const base = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const baseLum = Math.max(1, lum(base));

      const swatches = [base, ...PAINT_SWATCHES];
      let current = 0;
      const apply = (i) => {
        current = i;
        const target = swatches[i];
        for (const s of scarf) {
          const ratio = lum(s.dataset.orig) / baseLum;
          const hex = i === 0 ? s.dataset.orig : (shadeHex(target, ratio >= 1 ? Math.min(0.6, ratio - 1) : ratio - 1) || target);
          s.setAttribute("fill", hex);
          if (s.dataset.seamSealed === "1") s.setAttribute("stroke", hex);
        }
        for (const dot of dotsHost.children) dot.classList.toggle("is-on", Number(dot.dataset.i) === i);
      };

      swatches.forEach((hex, i) => {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.className = "paint-dot";
        dot.dataset.i = String(i);
        dot.style.setProperty("--c", hex);
        dot.setAttribute("aria-label", i === 0 ? "Original scarf colour" : `Paint the scarf ${hex}`);
        dotsHost.appendChild(dot);
      });
      apply(0);

      let touched = false;
      dotsHost.addEventListener("click", (e) => {
        const dot = e.target.closest(".paint-dot");
        if (!dot) return;
        touched = true;
        apply(Number(dot.dataset.i));
      });

      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (!reduced) {
        let visible = false;
        if (typeof IntersectionObserver !== "undefined") {
          new IntersectionObserver(([en]) => { visible = en.isIntersecting; }, { threshold: 0.5 }).observe(paintHost);
        }
        setInterval(() => {
          if (!touched && visible && !document.hidden) apply((current + 1) % swatches.length);
        }, 1800);
      }
    });
  }

  // 3 · on the print sheet with its cut line
  const printHost = document.getElementById("printFigure");
  if (printHost) lazily(printHost, () => mountFigure(printHost, url, "step-print"));
}

// ---------- Boot ----------
function initKeysButton() {
  const btn = document.getElementById("openKeysBtn");
  const dot = document.getElementById("navKeysDot");
  if (!btn) return;
  btn.addEventListener("click", () => openKeysModal());
  onKeysStatus((data) => {
    const p = data?.providers;
    if (!p || !dot) return;
    const allReady = p.f13?.ready && p.gemini?.ready && p.gradium?.ready;
    dot.classList.toggle("ready", Boolean(allReady));
    btn.title = allReady
      ? "Local API keys connected (F13, Gemini, Gradium)"
      : "Configure local API keys for live custom tales & voice";
  });
  fetchKeysStatus();
}

initKeysButton();
initComposer();
(async () => {
  const grid = document.getElementById("libraryGrid");
  grid?.replaceChildren(buildSkeletons(8));
  const books = await fetchLibraryBooks();
  initStage(books);
  initLibrary(books);
  initSteps(books);
})();
