# Motion Polish Rationale (`polish/paper-css.patch`)

Apply from `popup-book/` with:

```bash
patch -p1 < polish/paper-css.patch
```

## What changes and why

1. **Card rise overshoot & cardstock spring (`src/paper.css`, `.card`)**
   - Tuned `cubic-bezier(.22, .86, .3, 1.05)` → `.96s cubic-bezier(.22, 1.24, .36, 1)` (preserving the `.14s` opacity pop-in so flat cards never read as squashed stickers).
   - Gives a crisper pop-up launch and a gentle ~8° cardstock overshoot settle as the paper tab snaps upright.

2. **Depth-aware rise staggering (`src/paper.css`, `.slot`)**
   - Added `--rise-delay: calc(var(--delay, 0s) * 1.15)` so background hills/firs anchor first and foreground cast cards ripple up cleanly after them.

3. **Synchronized cast & contact shadows during rise (`src/paper.css`, `.shadow`, `.contact`)**
   - `.shadow` starts tucked under the flat card (`skewX(-6deg) scaleY(.14)`) instead of full height `scaleY(1)`, and tracks the card's spring (`cubic-bezier(.22, 1.18, .36, 1)`) so the shadow sweeps naturally across the page.
   - `.contact` grounds the base slightly earlier (`+.24s` instead of `+.5s`) with a `scaleX(.72 → 1)` spread so cards feel anchored as they rise.

4. **Non-conflicting hover lift on interactive parts (`src/paper.css`, `.part`)**
   - Smooth `transition: filter .18s ease, translate .22s cubic-bezier(.25, 1.45, .5, 1)` with a `-2px` vertical micro-lift + soft drop-shadow on `.part:hover` and tactile `:active` press.
   - Uses the independent CSS `translate` property rather than `transform` so it **never conflicts with** `poses/poses.js` inline `transform: rotate(...)` mood poses.

5. **Two-sided leaf flip easing, Z-separation & tactile controls (`book/index.html`)**
   - Separated `.leaf .front` (`translateZ(1px)`) and `.leaf .back` (`rotateY(180deg) translateZ(1px)`) to eliminate Chrome 3D backface z-fighting during turns.
   - Refined `.leaf` two-phase curve (`0% → 48% → 100%`, peaking at `translateZ(28px)`) for weightier pick-up and softer air-cushioned landing, plus faster `.book.folding` tuck (`.34s`) and spring hover/press on `.nav` and `.picker .sw`.
