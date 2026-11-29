// Paper Tales Semantic Vector Hover Inspector:
// Highlights matching named F13 SVG parts on hover and displays a floating part pill (#partTip).
// Zero SVG filters, zero per-frame layout reads — silky 60 FPS across day, night, and page turns.

export const samePart = (part, name) => part === name || part.startsWith(name + " ");

const STAGE_LABELS = {
  _dress_l: "Foliage",
  _dress_r: "Foliage",
  midridge: "Horizon",
  hills: "Backdrop",
  ground: "Ground",
};

function titleCase(str) {
  return String(str || "")
    .replace(/[-_]+/g, " ")
    .trim()
    .replace(/\b\w/g, ch => ch.toUpperCase());
}

export function formatAssetName(assetId, story = null) {
  if (!assetId) return "Paper";
  if (STAGE_LABELS[assetId]) return STAGE_LABELS[assetId];
  const meta = story && [...(story.cast || []), ...(story.props || [])].find(a => a.id === assetId);
  if (meta?.name) return meta.name;
  return titleCase(assetId);
}

export function formatPartName(partName) {
  return titleCase(partName || "part");
}

function normalizeHex(hex) {
  if (typeof hex !== "string") return null;
  const h = hex.trim();
  if (/^#[0-9a-f]{6}$/i.test(h)) return h.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(h)) {
    return ("#" + h[1] + h[1] + h[2] + h[2] + h[3] + h[3]).toLowerCase();
  }
  return null;
}

export function getPartDisplayColor(partEl) {
  if (!partEl) return "#b8432e";
  for (const ch of partEl.children) {
    if (ch.classList.contains("paper-backing-hole")) continue;
    const f = normalizeHex(ch.getAttribute("fill"));
    if (f) return f;
  }
  for (const ch of partEl.children) {
    if (ch.classList.contains("paper-backing-hole")) continue;
    const s = normalizeHex(ch.getAttribute("stroke"));
    if (s) return s;
  }
  return "#b8432e";
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function initVectorMagic({
  book,
  getCards,
  getStory,
  isModalOpen = () => false,
  isBusy = () => false,
  getTipHint = () => "Tap to poke",
}) {
  // Ensure floating Part Inspector Pill exists
  let tip = document.getElementById("partTip");
  if (!tip) {
    tip = document.createElement("div");
    tip.id = "partTip";
    tip.className = "pt-part-tip";
    tip.setAttribute("aria-hidden", "true");
    tip.innerHTML =
      `<span class="pt-tip-swatch" id="partTipSwatch"></span>` +
      `<span class="pt-tip-label" id="partTipLabel"></span>` +
      `<span class="pt-tip-hint" id="partTipHint">Tap to poke</span>`;
    document.body.append(tip);
  }
  const tipSwatch = tip.querySelector("#partTipSwatch") || tip.querySelector(".pt-tip-swatch");
  const tipLabel = tip.querySelector("#partTipLabel") || tip.querySelector(".pt-tip-label");
  const tipHint = tip.querySelector("#partTipHint") || tip.querySelector(".pt-tip-hint");

  // ---------- Live Semantic Vector Hover Inspector ----------
  let hoveredCard = null;
  let hoveredPartName = "";
  let highlighted = [];
  let highlightedShapes = [];
  let tipVisible = false;
  let tipW = 200;
  let tipH = 32;
  let lastClientX = 0;
  let lastClientY = 0;

  // Track exact pill dimensions passively via ResizeObserver (zero forced layout reads on pointermove)
  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(entries => {
      const rect = entries[0]?.borderBoxSize?.[0];
      const w = rect ? rect.inlineSize : entries[0]?.contentRect?.width;
      const h = rect ? rect.blockSize : entries[0]?.contentRect?.height;
      if (w > 0) tipW = Math.ceil(w);
      if (h > 0) tipH = Math.ceil(h);
      if (tipVisible) positionTip(lastClientX, lastClientY);
    });
    ro.observe(tip);
  }

  function clearHighlights() {
    if (highlighted.length) {
      for (const el of highlighted) el.classList.remove("pt-part-hover");
      highlighted = [];
    }
    if (highlightedShapes.length) {
      for (const s of highlightedShapes) s.classList.remove("pt-hover-s");
      highlightedShapes = [];
    }
  }

  function hideInspector() {
    clearHighlights();
    hoveredCard = null;
    hoveredPartName = "";
    if (tipVisible) {
      tipVisible = false;
      tip.classList.remove("show");
      tip.setAttribute("aria-hidden", "true");
    }
  }

  function positionTip(clientX, clientY) {
    const pad = 12;
    let x = clientX + 16;
    let y = clientY - tipH - 14;
    if (x + tipW + pad > innerWidth) x = clientX - tipW - 16;
    if (y < 64) y = clientY + 20;
    x = Math.max(pad, Math.min(x, innerWidth - tipW - pad));
    y = Math.max(62, Math.min(y, innerHeight - tipH - 72));
    tip.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
  }

  function onPointerMove(e) {
    if (e.pointerType === "touch") return;
    if (
      isBusy() ||
      isModalOpen() ||
      book.classList.contains("folding") ||
      book.classList.contains("pt-closed") ||
      book.classList.contains("pt-at-end")
    ) {
      if (tipVisible || highlighted.length) hideInspector();
      return;
    }

    const g = e.target?.closest?.(".part");
    if (!g) {
      if (tipVisible || highlighted.length) hideInspector();
      return;
    }

    const svg = g.closest("svg.paper-card");
    if (!svg) {
      if (tipVisible || highlighted.length) hideInspector();
      return;
    }

    const cards = getCards();
    const cardItem = cards.find(c => c.card.svg === svg);
    if (!cardItem || cardItem.flat || cardItem.asset === "hills") {
      if (tipVisible || highlighted.length) hideInspector();
      return;
    }

    lastClientX = e.clientX;
    lastClientY = e.clientY;

    const partName = g.dataset.part || "part";
    if (cardItem !== hoveredCard || partName !== hoveredPartName) {
      clearHighlights();
      highlighted = [...svg.querySelectorAll(".art .part")].filter(p =>
        samePart(p.dataset.part || "", partName)
      );
      if (!highlighted.length) highlighted = [g];
      for (const el of highlighted) {
        el.classList.add("pt-part-hover");
        for (const ch of el.children) {
          if (!ch.classList.contains("paper-backing-hole")) {
            ch.classList.add("pt-hover-s");
            highlightedShapes.push(ch);
          }
        }
      }

      const assetLabel = formatAssetName(cardItem.asset, getStory());
      const partLabel = formatPartName(partName);
      if (tipSwatch) tipSwatch.style.background = getPartDisplayColor(g);
      if (tipLabel) {
        tipLabel.innerHTML =
          `<strong>${escapeHtml(assetLabel)}</strong><span class="pt-tip-dot" aria-hidden="true"> · </span><span>${escapeHtml(partLabel)}</span>`;
      }
      if (tipHint) tipHint.textContent = getTipHint();
      // Estimate initial width without forcing synchronous reflow; ResizeObserver refines passively
      tipW = Math.max(156, Math.round(118 + (assetLabel.length + partLabel.length) * 7.2));

      if (!tipVisible) {
        tipVisible = true;
        tip.classList.add("show");
        tip.setAttribute("aria-hidden", "false");
      }

      hoveredCard = cardItem;
      hoveredPartName = partName;
    }

    positionTip(lastClientX, lastClientY);
  }

  book.addEventListener("pointermove", onPointerMove, { passive: true });
  book.addEventListener("pointerleave", hideInspector, { passive: true });
  book.addEventListener("pointerdown", hideInspector, { passive: true });
  document.addEventListener("pointerleave", hideInspector, { passive: true });

  return {
    hideInspector,
  };
}
