// Paper Tales Semantic Part Dialogue Engine:
// Play-first, paint-second responsiveness — every named F13 vector part reacts with a
// part-specific, character-aware, mood-aware, and color-aware storybook speech bubble.
// Zero network latency, zero SVG filters, GPU-composited positioning (60 FPS).

import { formatAssetName, formatPartName } from "./vector-magic.js";

// ---------- Perceptual Storybook Color Naming ----------
function parseHex(hex) {
  if (typeof hex !== "string") return null;
  const s = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(s)) return null;
  const full = s.length === 3 ? s.split("").map(c => c + c).join("") : s;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function describeColor(hex) {
  const rgb = parseHex(hex);
  if (!rgb) return "new";
  const r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

  if (s < 0.13) {
    if (l > 0.88) return "snowy white";
    if (l > 0.72) return "warm cream";
    if (l > 0.48) return "silver";
    if (l > 0.24) return "slate";
    return "midnight charcoal";
  }

  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }

  if (h < 14 || h >= 346) return l > 0.66 ? "blush coral" : l < 0.36 ? "crimson" : "ruby red";
  if (h < 32) return l < 0.38 ? "chestnut" : l > 0.65 ? "apricot" : "warm terracotta";
  if (h < 48) return l < 0.38 ? "honey brown" : l > 0.64 ? "buttercup" : "golden";
  if (h < 68) return l > 0.65 ? "sunny yellow" : "marigold";
  if (h < 108) return l > 0.62 ? "spring green" : "moss green";
  if (h < 158) return l > 0.65 ? "mint" : l < 0.34 ? "pine green" : "emerald";
  if (h < 192) return l > 0.66 ? "seafoam" : "teal";
  if (h < 224) return l > 0.66 ? "sky blue" : l < 0.36 ? "midnight blue" : "cobalt";
  if (h < 258) return l > 0.66 ? "periwinkle" : l < 0.36 ? "indigo" : "sapphire";
  if (h < 292) return l > 0.66 ? "lavender" : l < 0.36 ? "deep violet" : "plum";
  if (h < 325) return l > 0.68 ? "orchid pink" : "berry";
  return l > 0.66 ? "rose pink" : "cranberry";
}

// ---------- Semantic Part Bucketing ----------
const PART_RULES = [
  ["crown", /\b(?:crown|tiara|diadem)\b/i],
  ["hat", /\b(?:hat|hatband|cap|bonnet|beanie|brim|feather)\b/i],
  ["ear", /\b(?:ear|ears|ear\s*frill|frill)\b/i],
  ["horn", /\b(?:horn|horns|antler|antlers|crest|head\s*scale)\b/i],
  ["tail", /(?:^|[\s_-]|under)tails?\b|\bplume\b/i],
  ["wing", /\b(?:wing|wings|underwing|wingtip|pinion)\b/i],
  ["nose", /\b(?:nose|nostril|snout|muzzle|carrot)\b/i],
  ["beak", /\b(?:beak|bill)\b/i],
  ["mouth", /\b(?:mouth|smile|grin|lip|tongue|teeth|whisker)\b/i],
  ["eye", /\b(?:eye|eyes|pupil|iris|brow|eyebrow|lash|glasses|spectacles)\b/i],
  ["hair", /\b(?:hair|mane|forelock|braid|ribbon|bow|headband)\b/i],
  ["scarf", /\b(?:scarf|collar|necktie|bowtie|tie|cravat|kerchief|necklace)\b/i],
  ["cloak", /\b(?:cloak|cape|hood|raincoat|coat|jacket)\b/i],
  ["dress", /\b(?:dress|gown|skirt|apron|tunic|robe|bodice)\b/i],
  ["shirt", /\b(?:shirt|vest|sweater|blouse|suspender|trousers|pants|shorts|belt)\b/i],
  ["boots", /\b(?:boot|boots|shoe|shoes|slipper|slippers|paw|paws|foot|feet|hoof|claw|claws|leg|legs|tentacle|tentacles|arm|arms|flipper|flippers)\b/i],
  ["bag", /\b(?:basket|satchel|bag|pouch|pack|pocket|watch|umbrella|wand|staff|bean|sprout|spoon|whisk|spatula|ladle)\b/i],
  ["quill", /\b(?:quill|quills|spine|spines|shell)\b/i],
  ["belly", /\b(?:belly|tummy|chest|breast)\b/i],
  ["head", /\b(?:head|face|cheek|chin|forehead|neck)\b/i],
  ["body", /\b(?:body|torso|back|shoulder|fur|wool|fin|body\s*snowball)\b/i],
];

export function partBucket(partName) {
  const n = String(partName || "").trim();
  for (const [bucket, re] of PART_RULES) {
    if (re.test(n)) return bucket;
  }
  return "other";
}

// ---------- Bespoke Character Voice Bank ----------
const CAST_LINES = {
  pip: {
    ear: ["Shhh… I heard a pinecone drop!", "My ears always twitch near wobbly bridges."],
    tail: ["Hey! That tickles my fluffy tail!", "My tail helps me balance — mostly!"],
    scarf: ["Careful, that's my bravest cozy scarf!", "Grandma knit this scarf for chilly evenings."],
    bag: ["Packed with acorns and one lucky pebble!", "My secret forest map is tucked right inside."],
    nose: ["Boop! I smell damp moss and wild berries.", "Sniff, sniff… is someone baking honey cake?"],
    boots: ["One careful paw in front of the other!", "Ready to tip-toe across the bridge!"],
    body: ["Soft fox fur, freshly folded from paper!"],
  },
  "red-hood": {
    cloak: ["Grandmother stitched this cloak just for me!", "One swish keeps the forest breeze right out."],
    bag: ["Careful — warm cake and butter inside!", "No peeking! This basket is for Grandmother."],
    boots: ["Made for skipping down the woodland path!", "Not a speck of forest mud on these boots yet."],
    dress: ["All neat and tidy for visiting Grandmother!"],
    hair: ["Tucked snugly under my hood!"],
    eye: ["I always keep an eye out for sneaky wolves."],
  },
  alice: {
    dress: ["Just right for tumbling down a rabbit hole!", "My apron pockets hold curiouser and curiouser things."],
    hair: ["My ribbon somehow survived the whole fall!", "Curiouser and curiouser…"],
    boots: ["Which way to the tea party again?", "One step taller, one step smaller!"],
    head: ["I've had six impossible thoughts before breakfast!"],
  },
  "little-prince": {
    scarf: ["My scarf catches the desert breeze from planet to planet.", "Golden as the wheat fields my fox told me about."],
    cloak: ["A proper coat for tending three tiny volcanoes.", "All buttoned up for stargazing!"],
    shirt: ["Ready to travel across the stars!"],
    hair: ["The stars laugh whenever the wind ruffles it."],
    boots: ["Still dusty from Asteroid B-612!", "Light enough for hopping between little planets."],
  },
  "snow-queen": {
    crown: ["Carved from a single winter snowflake.", "Careful — my crown is frosty to the touch!"],
    cloak: ["Woven from starlight and fresh winter snowdrifts.", "One sweep brings a gentle flurry of snow."],
    dress: ["Shimmering like a frozen midnight lake."],
    hair: ["Dusted with silver northern frost."],
  },
  "peter-pan": {
    hat: ["A feather straight from Neverland!", "Second star to the right — follow my cap!"],
    dress: ["Tailored from forest leaves and a pinch of mischief!"],
    shirt: ["Who needs pockets when you can fly?"],
    boots: ["These boots hardly touch the ground at all!", "Ready to leap straight into the stars!"],
    ear: ["Listen — I can hear Tinker Bell's little bell!"],
  },
  pinocchio: {
    nose: ["Hey! It didn't grow — I'm telling the truth!", "Promise I won't tell a single fib today!"],
    hat: ["Geppetto picked this feather just for me!", "My lucky hat for walking to school — mostly!"],
    shirt: ["Carved from pine and dressed for adventure!", "Look, no strings attached today!"],
    boots: ["Clack, clack go my wooden shoes!"],
  },
  cinderella: {
    dress: ["Spun from moonlight and a pinch of kindness!", "I must be home before the twelfth chime!"],
    boots: ["Careful, it's real glass — and fits just right!", "Not leaving this slipper behind tonight!"],
    hair: ["Sparkling with fairy dust from head to toe."],
  },
  jack: {
    bag: ["Five magic beans — taller than the clouds!", "Hold on, it's already sprouting!"],
    shirt: ["Built for climbing giant sky-high beanstalks!"],
    boots: ["Up, up, above the clouds we go!"],
  },
  "grey-duckling": {
    wing: ["Wait till you see how wide these wings grow!", "Flap, flap — practicing for the open sky!"],
    beak: ["Quack! …or is it almost a swan song?"],
    tail: ["Wiggle-waggle through the lily pads!"],
    body: ["Every feathery friend starts out a little shy."],
  },
  "white-swan": {
    wing: ["Graceful as a cloud drifting over the pond!"],
    beak: ["Hello from across the shining water."],
  },
  bramble: {
    quill: ["Careful! Cozy on the inside, prickly on top!", "I carry fallen starlight safely on my quills."],
    nose: ["Sniff, sniff — I smell stardust up ahead!"],
    ear: ["Even tiny ears can hear the moon hum."],
    boots: ["Little paws climb the tallest midnight hills!"],
  },
  lulu: {
    ear: ["My ears catch every whisper of the sea breeze!", "Long ears make fine rain umbrellas!"],
    cloak: ["Not a single raindrop gets through my raincoat!", "All buttoned up for misty harbour waves!"],
    tail: ["A little cotton puff tucked dry behind me!"],
    nose: ["Boop! I smell salty ocean air and lighthouse cocoa."],
  },
  ember: {
    wing: ["My wings are still small, but they shimmer!", "Flap, flap… almost ready to fly above the clouds!"],
    tail: ["Hey, watch the tail spikes — that tickles!", "My tail curls up tight whenever I get shy."],
    ear: ["My ear frills perk right up at glowing lanterns!"],
    horn: ["Careful, my baby dragon horns are brand new!", "Not scary at all — just a little pointy!"],
    belly: ["Warm as a toasted marshmallow!", "Puff… only tiny friendly sparks in there."],
    boots: ["Soft dragon paws for tiptoeing under the stars!"],
    eye: ["The dark isn't so scary with a friend beside me."],
  },
  owl: {
    wing: ["Hoo-hoo! Ready to glide over the treetops!"],
    eye: ["I can spot every secret trail in the dark."],
    beak: ["Hoo! Wise owls always pack a lantern."],
  },
  squirrel: {
    tail: ["Fluffiest tail in the whole Whispering Wood!", "Hey! That tickles!"],
    bag: ["Hands off my finest autumn acorn!"],
    ear: ["Chitter-chatter! Did someone say hazelnuts?"],
  },
  wolf: {
    ear: ["All the better to hear you with — gently!"],
    tail: ["Even big storybook wolves wag when they're happy."],
    nose: ["Sniff… is that fresh cinnamon cake in the woods?"],
  },
  "desert-fox": {
    ear: ["Big desert ears hear footsteps across the dunes!"],
    tail: ["A golden brush to sweep away desert sand."],
    nose: ["What is essential is invisible to the eye… except boops!"],
    head: ["Listen closely — can you hear the golden dunes humming?"],
    body: ["Warm apricot fur made for moonlit desert adventures!"],
  },
  "white-rabbit": {
    ear: ["Twitch, twitch! No time to chat — I'm late!"],
    bag: ["Oh dear, oh dear! My pocket watch says we're overdue!"],
    shirt: ["Never leave the burrow without a tidy waistcoat!"],
  },
  "cheshire-cat": {
    mouth: ["Even when I vanish, my grin stays right behind!"],
    tail: ["Swishing in three directions at once, naturally."],
    ear: ["We're all a little whimsical here!"],
  },
  cricket: {
    hat: ["A proper conscience always tips his top hat!"],
    bag: ["Never travel without a trusty umbrella!"],
    shirt: ["Always let your conscience be your guide!"],
  },
  snowman: {
    nose: ["Chilly boop! Mind the carrot!"],
    scarf: ["Funny how a cozy scarf keeps me from melting!"],
    hat: ["One frosty tip of the hat to you!"],
    body: ["Freshly rolled from the finest powder snow!"],
  },
  reindeer: {
    horn: ["Careful — my antlers love catching snowflakes!"],
    nose: ["Ready to dash across the frozen hills!"],
  },
  firefly: {
    wing: ["Buzz-blink! Follow my warm golden glow!"],
    tail: ["My lantern tail lights the whole midnight path!"],
  },
  fairy: {
    wing: ["Flutter, sparkle — mind the fairy dust!"],
    bag: ["One wave of the wand and anything can shine!"],
  },
  "fairy-godmother": {
    bag: ["Bibbidi-bobbidi — what shall we sparkle next?"],
    cloak: ["Always ready for a midnight rescue!"],
  },
  frog: {
    mouth: ["Ribbit! Best seat on the whole lily pad!"],
    eye: ["Keeping watch for passing dragonflies — ribbit!"],
  },
  "chef-bear": {
    hat: ["Extra tall chef hat — keeps the secret recipes right inside!"],
    dress: ["A fresh baker's apron, barely a smudge of flour yet!"],
    bag: ["Careful, that wooden spoon is my best cake-stirrer!"],
    ear: ["Did the oven timer just ding?"],
    belly: ["Warm honey-cake smells make any bear's tummy rumble!"],
    head: ["Welcome to Barnaby's Bakery! Care for a warm berry-cake slice?"],
    body: ["One big bear hug smells just like clover honey and cinnamon!"],
  },
  mouse: {
    ear: ["Squeak! Tiny ears hear every crumb hit the meadow grass!"],
    shirt: ["My finest blue waistcoat for baking day!"],
    tail: ["Mind the tail — it helps me zip past giant cookies!"],
    head: ["Squeak, squeak! Ready to taste-test the berry frosting!"],
    body: ["Small paws, huge appetite for honey cake!"],
  },
  bee: {
    wing: ["Bzzz! Fresh clover honey coming right up!"],
    head: ["Bzzz! Which sunflower has the sweetest pollen today?"],
    body: ["Striped in sunshine and ready to pollinate!"],
  },
  penguin: {
    scarf: ["Toasty red wool keeps out the frostiest snowdrifts!"],
    beak: ["Brr-chirp! Ready for a sleigh ride!"],
    wing: ["Flipper flap — watch me waddle across the ice!"],
    belly: ["Built for speedy belly-slides down snowy hills!"],
    head: ["Chirp! Do you hear winter bells ringing past the igloo?"],
    body: ["Tuxedo-sharp and ready for snowdrifts!"],
  },
  albatross: {
    wing: ["Wide ocean wings glide right over the frozen peaks!"],
    beak: ["Follow me — I see the crystal palace from up here!"],
    head: ["The northern wind knows every secret path across the ice."],
    body: ["Soaring smoothly above the winter clouds!"],
  },
  kitten: {
    ear: ["Mew! My ears perked up at the clink of porcelain teacups!"],
    tail: ["Curled high and curious about every fairy door!"],
    scarf: ["My favorite sky-blue ribbon collar for tea parties!"],
    boots: ["Soft kitten paws tiptoeing between giant mushrooms!"],
    head: ["Purr… what curious garden lies behind that brass keyhole?"],
    body: ["Soft ginger stripes, freshly brushed for midnight tea!"],
  },
  octopus: {
    head: ["Welcome to the Coral Library! Which sea tale shall we open?"],
    body: ["Eight arms make shelving storybooks eight times faster!"],
    eye: ["Spotted a sunken chapter gleaming by the reef!"],
    boots: ["Tickle one tentacle and all eight wiggle!"],
  },
  turtle: {
    quill: ["My shell has carried wisdom across seven turquoise seas."],
    head: ["Slow and steady always finds the best treasure!"],
    body: ["No hurry at all — every good tide brings a story."],
  },
  whale: {
    tail: ["Splash! One gentle wave for a bedtime story!"],
    head: ["Hummm… nothing beats a golden music-box lullaby!"],
    body: ["Biggest listener in the whole coral library!"],
  },
  lion: {
    hair: ["Fluffy golden mane — extra brave in the desert breeze!"],
    tail: ["Swish! Ready to chase shooting stars across the dunes!"],
    ear: ["Hear that? The sand dunes are singing!"],
    head: ["Roar! …well, a friendly little cub roar!"],
    body: ["Ready to race across the warm apricot dunes!"],
  },
  "sheep-box": {
    head: ["Baa! Are we floating up to the stars in that balloon?"],
    body: ["Softest curls in the whole desert — baa!"],
    ear: ["Listening closely to the singing stars!"],
  },
  "deer-fawn": {
    ear: ["My ears always perk up when the autumn forest starts to sing!"],
    boots: ["Gentle little hooves tiptoeing across the mossy glade!"],
    tail: ["A little white flicker whenever the campfire crackles!"],
    head: ["Hello from the mossy hollow! Ready for our campfire song?"],
    body: ["Soft woodland spots that blend right into dappled sunlight!"],
  },
  badger: {
    nose: ["Sniff, sniff… dry pine twigs and warm campfire embers!"],
    head: ["Good evening, friend! Pull up a mossy stone by the fire."],
    body: ["Sturdy woodland stripes and a warm lantern always at the ready!"],
  },
  otter: {
    bag: ["This shiny river pebble keeps the very best campfire beat!"],
    tail: ["Splash, thump — my tail helps me keep rhythm!"],
    head: ["Tap, tap! Want to hear my river-stone melody?"],
    body: ["Sleek river fur, freshly dried beside the warm embers!"],
  },
  "bear-cub": {
    ear: ["I heard singing all the way from the pine grove!"],
    head: ["I brought plenty of dry twigs for the campfire!"],
    body: ["Round, honey-brown, and always ready for a cozy hug!"],
  },
};

// ---------- Generic Cast Part Fallbacks (works for ANY newly generated F13 character!) ----------
const GENERIC_CAST_LINES = {
  crown: ["Careful — my crown is slightly crooked, isn't it?", "Royal paper headwear, freshly folded!"],
  hat: ["A lucky hat makes every adventure brighter!", "Tip of the hat to you!"],
  ear: ["Shhh… did you hear that leaf rustle?", "Hey, my ears are ticklish!"],
  horn: ["Careful, freshly folded pointy horns!", "Just a tiny touch of storybook magic!"],
  tail: ["Hey! That tickles my tail!", "Swish, swish — happy as can be!"],
  wing: ["Flutter, flutter — stretching my wings!", "Almost ready to soar off the page!"],
  nose: ["Boop! Right on the nose!", "Sniff, sniff — adventure is right around the corner!"],
  beak: ["Chirp! Ready for the next spread!"],
  mouth: ["A big storybook smile just for you!"],
  eye: ["Peek-a-boo! I see you turning the pages!"],
  hair: ["Careful — you'll ruffle my paper curls!"],
  scarf: ["Cozy and warm for a breezy chapter!", "Snug as a folded scarf!"],
  cloak: ["One swish of my cloak and off we go!", "Tailored from the finest storybook paper."],
  dress: ["Twirl, twirl — freshly pressed for this spread!"],
  shirt: ["All dressed up for today's chapter!"],
  boots: ["Tap, tap — ready to walk to the next page!", "Made for big storybook footsteps!"],
  bag: ["Tucked full of tiny storybook treasures!", "Shh — it's a secret for the next page!"],
  quill: ["Prickly outside, gentle inside!"],
  belly: ["Tickle, tickle — warm and cozy!"],
  head: ["Hmm, what happens on the next spread?"],
  body: ["Freshly cut from crisp paper — handle gently!"],
  other: ["Rustle! Hello from inside the pop-up book!"],
};

// Mood-flavored reactions occasionally mixed in on face/head/body pokes
const MOOD_LINES = {
  scared: ["Stay right beside me, okay?", "Ooh… did you hear that shadow move?"],
  sleepy: ["Yawn… my eyelids are getting cozy…", "Almost time for sweet bedtime dreams…"],
  brave: ["We can face anything together!", "Chin up — onward to the next page!"],
  happy: ["This is my favorite spread in the whole book!", "Hooray! Everything feels bright today!"],
};

// ---------- Interactive Prop Whispers ----------
const PROP_RULES = [
  [/mushroom|toadstool/i, ["Boing! Please don't squish the fairy chairs!", "Tiny forest umbrellas for rainy nights."]],
  [/lantern|lamp|candle/i, ["Flicker, glow — chasing the shadows away.", "A tiny pool of honey-gold light."]],
  [/moon|crescent/i, ["Goodnight, little dreamer…", "Watching quietly over every page."]],
  [/star|comet/i, ["Twinkle! Make a quiet bedtime wish.", "A bright little guide in the dark."]],
  [/cloud/i, ["Soft as a freshly fluffed pillow.", "Drifting gently across the paper sky."]],
  [/rainbow/i, ["Seven paper ribbons stretched across the sky!"]],
  [/tree|pine|fir|oak|baobab|willow|beanstalk/i, ["Rustle, rustle go the paper leaves.", "Whispering woodland secrets in the breeze."]],
  [/flower|rose|daisy|wildflower|lily/i, ["A sweet paper bloom nodding in the sun.", "Fresh petals, folded with care."]],
  [/bridge/i, ["Creak, creak… steady as she goes!", "One brave step gets you right across."]],
  [/boat|ship|sleigh|carriage|balloon|biplane|rocket/i, ["All aboard! Next stop: the next chapter!", "Ready to sail straight off the page!"]],
  [/castle|palace|cottage|lighthouse|house/i, ["Someone left a warm lamp burning inside.", "Knock, knock — wonder who's home?"]],
  [/clock/i, ["Tick-tock… nearly midnight!", "Careful, every chime counts!"]],
  [/tea|teapot|cup|cake|pie|table/i, ["Just in time for a cozy storybook treat!"]],
  [/fern|bush|moss|rock|stone|reed/i, ["Rustle! A cozy hiding spot for woodland friends."]],
  [/butterfly|songbird|albatross/i, ["Flutter, flutter across the sunlit spread!"]],
];

// Match custom-named cast characters to archetype voice banks (e.g. "baby-dragon" -> ember, "little-fox" -> pip)
function resolveVoiceBank(assetId) {
  const id = String(assetId || "").toLowerCase();
  if (CAST_LINES[id]) return CAST_LINES[id];
  if (/dragon/.test(id)) return CAST_LINES.ember;
  if (/fox/.test(id)) return CAST_LINES.pip;
  if (/deer|fawn/.test(id)) return CAST_LINES["deer-fawn"];
  if (/badger/.test(id)) return CAST_LINES.badger;
  if (/otter/.test(id)) return CAST_LINES.otter;
  if (/bear-cub/.test(id)) return CAST_LINES["bear-cub"];
  if (/bear/.test(id)) return CAST_LINES["chef-bear"];
  if (/mouse/.test(id)) return CAST_LINES.mouse;
  if (/bee/.test(id)) return CAST_LINES.bee;
  if (/penguin/.test(id)) return CAST_LINES.penguin;
  if (/octopus/.test(id)) return CAST_LINES.octopus;
  if (/turtle|tortoise/.test(id)) return CAST_LINES.turtle;
  if (/whale/.test(id)) return CAST_LINES.whale;
  if (/lion/.test(id)) return CAST_LINES.lion;
  if (/owl/.test(id)) return CAST_LINES.owl;
  if (/rabbit|bunny/.test(id)) return CAST_LINES.lulu;
  if (/hedgehog/.test(id)) return CAST_LINES.bramble;
  if (/kitten/.test(id)) return CAST_LINES.kitten;
  if (/cat/.test(id)) return CAST_LINES["cheshire-cat"];
  if (/snowman/.test(id)) return CAST_LINES.snowman;
  if (/duck|swan|bird/.test(id)) return CAST_LINES["grey-duckling"];
  if (/fairy/.test(id)) return CAST_LINES.fairy;
  if (/firefly/.test(id)) return CAST_LINES.firefly;
  return null;
}

const cycleCounters = new Map();
function pickNext(key, list) {
  if (!list || !list.length) return "";
  const idx = cycleCounters.get(key) || 0;
  cycleCounters.set(key, (idx + 1) % list.length);
  return list[idx % list.length];
}

/**
 * Return a crisp, charming, 0ms storybook line for tapping a specific vector part.
 */
export function getPartLine({ assetId, partName, mood = "calm", customHex = null, isCast = false }) {
  const bucket = partBucket(partName);
  const nicePart = formatPartName(partName).toLowerCase();

  // If the child has custom-painted this garment/part, celebrate their color!
  if (customHex && isCast && ["cloak", "scarf", "dress", "shirt", "hat", "crown", "wing", "boots", "tail", "hair", "bag", "body", "belly"].includes(bucket)) {
    const col = describeColor(customHex);
    const paintedPool = [
      `My brand-new ${col} ${nicePart}! Doesn't it look splendid?`,
      `I love wearing this ${col} ${nicePart} through the whole book!`,
      `Look at my ${col} ${nicePart} — painted just for me!`,
    ];
    return pickNext(`painted:${assetId}:${bucket}`, paintedPool);
  }

  if (!isCast) {
    const id = String(assetId || "");
    for (const [re, pool] of PROP_RULES) {
      if (re.test(id) || re.test(partName || "")) {
        return pickNext(`prop:${id}`, pool);
      }
    }
    return pickNext(`prop:${id}`, ["Rustle! Freshly cut storybook paper.", "Tap, tap — crisp archival cardstock!"]);
  }

  const bank = resolveVoiceBank(assetId);
  const pool = [];
  if (bank?.[bucket]) pool.push(...bank[bucket]);
  // For general body/head/other taps, prefer the character's own voice over generic paper fallbacks
  if (!pool.length && bank && ["head", "body", "other", "mouth", "eye"].includes(bucket)) {
    if (bank.head) pool.push(...bank.head);
    else if (bank.body) pool.push(...bank.body);
  }
  if (!pool.length && GENERIC_CAST_LINES[bucket]) pool.push(...GENERIC_CAST_LINES[bucket]);
  if (["head", "eye", "mouth", "body", "other"].includes(bucket) && MOOD_LINES[mood]) {
    pool.push(...MOOD_LINES[mood]);
  }
  if (!pool.length) pool.push(...GENERIC_CAST_LINES.other);

  return pickNext(`cast:${assetId}:${bucket}:${mood}`, pool);
}

/**
 * Return an instant delighted reaction line when the user paints a vector part a new color.
 */
export function getRecolorLine({ assetId, partName, hex, isCast = false }) {
  const col = describeColor(hex);
  const nicePart = formatPartName(partName).toLowerCase();
  if (!isCast) {
    return pickNext(`recolor-prop:${assetId}`, [
      `A fresh coat of ${col} paint — lovely!`,
      `Ooh, ${col} suits this spread wonderfully!`,
    ]);
  }
  const pool = [
    `Ooh! My new ${col} ${nicePart} — I love it!`,
    `Look at my ${col} ${nicePart}! Ready for the next page!`,
    `A ${col} ${nicePart}! Now nobody else has one like mine!`,
  ];
  return pickNext(`recolor:${assetId}:${nicePart}`, pool);
}

// ---------- Floating Editorial Storybook Speech Bubble Controller ----------
function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function initPartDialogue({ getStory, onRequestPaint }) {
  let el = document.getElementById("speechBubble");
  if (!el) {
    el = document.createElement("div");
    el.id = "speechBubble";
    el.className = "pt-speech";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.setAttribute("aria-hidden", "true");
    document.body.append(el);
  }

  let hideTimer = null;
  let hovered = false;
  let currentCtx = null;

  function clearTimer() {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
  }

  function hide() {
    clearTimer();
    currentCtx = null;
    el.classList.remove("show");
    el.setAttribute("aria-hidden", "true");
  }

  function scheduleHide(ms = 3600) {
    clearTimer();
    hideTimer = setTimeout(() => {
      if (!hovered) hide();
    }, ms);
  }

  el.addEventListener("pointerenter", () => {
    hovered = true;
    clearTimer();
  }, { passive: true });

  el.addEventListener("pointerleave", () => {
    hovered = false;
    if (el.classList.contains("show")) scheduleHide(1600);
  }, { passive: true });

  el.addEventListener("click", e => {
    e.stopPropagation();
    const paintBtn = e.target.closest("[data-speech-paint]");
    if (paintBtn && currentCtx) {
      const ctx = currentCtx;
      hide();
      onRequestPaint?.(ctx);
    }
  });

  function positionAbove(anchorRect) {
    const pad = 14;
    const bw = el.offsetWidth || 240;
    const bh = el.offsetHeight || 74;
    const centerX = anchorRect.left + anchorRect.width / 2;
    let x = centerX - bw / 2;
    let y = anchorRect.top - bh - 14;
    let below = false;

    if (y < 66) {
      // If character is very close to the top bar, tuck cleanly near upper-side or below top edge
      y = Math.max(66, anchorRect.top + 10);
      if (anchorRect.right + bw + 20 < innerWidth) {
        x = anchorRect.right + 12;
      } else if (anchorRect.left - bw - 20 > 0) {
        x = anchorRect.left - bw - 12;
      } else {
        below = true;
        y = Math.min(innerHeight - bh - 76, anchorRect.bottom + 10);
      }
    }

    x = Math.max(pad, Math.min(x, innerWidth - bw - pad));
    y = Math.max(66, Math.min(y, innerHeight - bh - 76));

    // Align the little paper speech tail pointer toward the character's center
    const tailX = Math.max(18, Math.min(bw - 18, Math.round(centerX - x)));
    el.style.setProperty("--tail-x", `${tailX}px`);
    el.classList.toggle("pt-speech-below", below);
    el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
  }

  function show({ cardItem, partEl, partName, line, colorHex, showPaintButton = true, holdMs = 3600 }) {
    if (!cardItem?.card?.svg || !line) return;
    currentCtx = { cardItem, partEl, partName };

    const story = getStory?.() || null;
    const speaker = formatAssetName(cardItem.asset, story);
    const nicePart = formatPartName(partName);
    const swatch = colorHex || "#b8432e";

    el.innerHTML =
      `<div class="pt-speech-head">` +
        `<span class="pt-speech-who"><strong>${escapeHtml(speaker)}</strong><span class="pt-speech-sep"> · </span><span>${escapeHtml(nicePart)}</span></span>` +
        (showPaintButton
          ? `<button type="button" class="pt-speech-paint" data-speech-paint="1" title="Repaint ${escapeHtml(nicePart)}">` +
              `<i style="background:${escapeHtml(swatch)}" aria-hidden="true"></i>` +
              `<span>Paint</span>` +
            `</button>`
          : "") +
      `</div>` +
      `<p class="pt-speech-line">${escapeHtml(line)}</p>`;

    el.classList.remove("show");
    el.setAttribute("aria-hidden", "false");
    const rect = cardItem.card.svg.getBoundingClientRect();
    positionAbove(rect);
    requestAnimationFrame(() => el.classList.add("show"));
    scheduleHide(holdMs);
  }

  return {
    show,
    hide,
    isOpen: () => el.classList.contains("show"),
    contains: node => el.contains(node),
  };
}
