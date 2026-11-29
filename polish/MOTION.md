# Motion Polish Rationale (`polish/paper-css.patch`)

Apply from `popup-book/` with:

```bash
patch -p1 < polish/paper-css.patch
```

## What changes and why

1. **Card rise overshoot & cardstock spring (`src/paper.css`, `.card`)**
   - Changed `1.1s cubic-bezier(.3, 1.55, .55, 1)` → `.96s cubic-bezier(.22, 1.32, .38, 1)`.
   - The original `1.55` Y-control point overshot `-82deg` by ~30°, reading slightly rubbery. `.22, 1.32, .38, 1` gives crisp cardstock acceleration and a ~9° settle that feels like folded paper tabs snapping taut.

2. **Depth-aware rise staggering (`src/paper.css`, `.slot`)**
   - Introduced `--rise-delay: calc(var(--delay, 0s) * 1.15)` so the spread's background hills/firs anchor first while foreground cast cards pop in a gentle physical ripple.

3. **Synchronized cast & contact shadows during rise (`src/paper.css`, `.shadow`, `.contact`)**
   - `.shadow` previously started at `scaleY(1)` with `ease`, causing a full-height shadow to fade in and shrink out of sync with the rising card.
   - Starting tucked at `skewX(-6deg) scaleY(.14)` and transitioning with a matched spring (`cubic-bezier(.22, 1.22, .38, 1)`) makes the cast shadow sweep cleanly across the page as the card stands up.
   - `.contact` grounds the base slightly earlier (`+.24s` instead of `+.5s`) with a subtle `scaleX(.72 → 1)` spread so cards never appear to float.

4. **Tactile hover lift on interactive parts (`src/paper.css`, `.part`)**
   - Added smooth `transition: filter .18s ease, translate .22s cubic-bezier(.25, 1.45, .5, 1)` and a `-2px` vertical micro-lift + crisp drop-shadow on `.part:hover` (plus `:active` press settle).
   - Uses the independent CSS `translate` property instead of `transform` so it **never conflicts with or overrides** `poses/poses.js` inline `transform: rotate(...)` mood poses.

5. **Leaf flip arc, lighting & faster fold-down (`book/index.html`, `.leaf`, `.book.folding`, `.page-content`)**
   - Tightened `.book.folding .card` to `.36s cubic-bezier(.55, .04, .78, .26)` so cards tuck cleanly flat right before the leaf lifts.
   - Refined `.leaf` turn easing to `cubic-bezier(.62, .04, .28, 1)` with a subtle Z-lift at 50% (`translateZ(15px)`), warm top-light highlight on lift (`brightness(1.06)`), soft back-shadow on descent (`brightness(.89)`), and leading-edge shadow.
   - Added a soft `6px` fade/glide settle to `.page-content > *` (story text & `PLATE` label) as spreads swap, plus tactile spring scale on `.nav` and `.picker .sw`.
