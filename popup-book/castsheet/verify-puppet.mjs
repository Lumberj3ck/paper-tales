// Full end-to-end verification + ±20° mechanical pivot kill-test for Articulated Split-Pin Paper Puppet mode (#13)
// Run: node popup-book/castsheet/verify-puppet.mjs
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(new URL("../../package.json", import.meta.url));
const puppeteer = require("puppeteer-core");

const BASE_URL = "http://localhost:5190";
const outDir = new URL("./out/puppet/", import.meta.url).pathname;
fs.mkdirSync(outDir, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));

const results = {
  passed: true,
  checks: [],
  errors: [],
};

function record(name, ok, detail) {
  results.checks.push({ name, ok: Boolean(ok), detail });
  if (!ok) results.passed = false;
  const tag = ok ? "PASS" : "FAIL";
  console.log(`[${tag}] ${name}${detail ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
}

/**
 * Inspect a rendered puppet sheet SVG + its corresponding 1:1 cut file SVG inside the browser page.
 */
async function inspectPuppetPair(page, sheetSvg, cutSvg) {
  return page.evaluate(({ sheetSvg, cutSvg }) => {
    const parser = new DOMParser();
    const host = document.createElement("div");
    Object.assign(host.style, {
      position: "fixed", left: "-99999px", top: "0", width: "210mm", height: "297mm", visibility: "hidden",
    });
    document.body.appendChild(host);

    try {
      const sheetDoc = parser.parseFromString(sheetSvg, "image/svg+xml");
      const cutDoc = parser.parseFromString(cutSvg, "image/svg+xml");
      const sRoot = document.importNode(sheetDoc.documentElement, true);
      const cRoot = document.importNode(cutDoc.documentElement, true);
      host.appendChild(sRoot);
      host.appendChild(cRoot);

      const parseTranslate = tf => {
        const m = /translate\(\s*([-\d.]+)[,\s]+([-\d.]+)\s*\)/.exec(tf || "");
        return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]) } : { x: 0, y: 0 };
      };

      const pieces = [...sRoot.querySelectorAll(".puppet-piece")].map(el => {
        const id = el.getAttribute("data-piece");
        const role = el.getAttribute("data-role");
        const z = Number(el.getAttribute("data-z"));
        const jointsAttr = (el.getAttribute("data-joints") || "").split(",").filter(Boolean);
        const origin = parseTranslate(el.getAttribute("transform"));
        const cutLine = el.querySelector("path.cut-line");
        const cutBox = cutLine ? cutLine.getBBox() : el.getBBox();
        const sheetBox = {
          x0: +(origin.x + cutBox.x).toFixed(2),
          y0: +(origin.y + cutBox.y).toFixed(2),
          x1: +(origin.x + cutBox.x + cutBox.width).toFixed(2),
          y1: +(origin.y + cutBox.y + cutBox.height).toFixed(2),
        };
        const markers = [...el.querySelectorAll(".joint-marker")].map(m => {
          const punch = m.querySelector("circle.punch-hole");
          return {
            joint: m.getAttribute("data-joint"),
            role: m.getAttribute("data-role"),
            px: parseFloat(m.getAttribute("data-px")),
            py: parseFloat(m.getAttribute("data-py")),
            r: punch ? parseFloat(punch.getAttribute("r")) : null,
            sheetX: +(origin.x + parseFloat(m.getAttribute("data-px"))).toFixed(2),
            sheetY: +(origin.y + parseFloat(m.getAttribute("data-py"))).toFixed(2),
          };
        });
        const hasAccessory = !!el.querySelector("[data-accessory]");
        const scarfFills = [...el.querySelectorAll('[data-part="scarf"] path, [data-part^="scarf "] path')]
          .map(p => p.getAttribute("fill"))
          .filter(Boolean);
        return {
          id,
          role,
          z,
          jointsAttr,
          origin,
          sheetBox,
          cutD: cutLine ? cutLine.getAttribute("d") : "",
          markers,
          hasAccessory,
          scarfFills,
        };
      });

      const guideEl = sRoot.querySelector(".assembly-guide");
      let guideBox = null;
      if (guideEl) {
        const go = parseTranslate(guideEl.getAttribute("transform"));
        const gb = guideEl.getBBox();
        guideBox = {
          x0: +(go.x + gb.x).toFixed(2),
          y0: +(go.y + gb.y).toFixed(2),
          x1: +(go.x + gb.x + gb.width).toFixed(2),
          y1: +(go.y + gb.y + gb.height).toFixed(2),
        };
      }

      // Check pairwise overlaps among all pieces + assembly guide
      const boxList = pieces.map(p => ({ id: p.id, box: p.sheetBox }));
      if (guideBox) boxList.push({ id: "assembly-guide", box: guideBox });
      const overlaps = [];
      let minClearanceMm = Infinity;
      for (let i = 0; i < boxList.length; i++) {
        for (let j = i + 1; j < boxList.length; j++) {
          const a = boxList[i].box;
          const b = boxList[j].box;
          const dx = Math.max(b.x0 - a.x1, a.x0 - b.x1);
          const dy = Math.max(b.y0 - a.y1, a.y0 - b.y1);
          const sep = Math.max(dx, dy);
          if (sep < minClearanceMm) minClearanceMm = sep;
          if (dx < 0 && dy < 0) {
            overlaps.push({ a: boxList[i].id, b: boxList[j].id, overlapX: +(-dx).toFixed(2), overlapY: +(-dy).toFixed(2) });
          }
        }
      }

      // Cut-file 1:1 alignment check
      const cutPaths = [...cRoot.querySelectorAll("#cut-lines path")].map(p => ({
        id: p.getAttribute("id"),
        piece: p.getAttribute("data-piece"),
        origin: parseTranslate(p.getAttribute("transform")),
        d: p.getAttribute("d"),
      }));
      const cutPunches = [...cRoot.querySelectorAll("#punch-holes circle")].map(c => ({
        id: c.getAttribute("id"),
        piece: c.getAttribute("data-piece"),
        joint: c.getAttribute("data-joint"),
        cx: parseFloat(c.getAttribute("cx")),
        cy: parseFloat(c.getAttribute("cy")),
        r: parseFloat(c.getAttribute("r")),
      }));

      let maxOriginErrMm = 0;
      let pathMismatches = 0;
      for (const p of pieces) {
        const cp = cutPaths.find(x => x.piece === p.id);
        if (!cp || cp.d !== p.cutD) {
          pathMismatches++;
        } else {
          const err = Math.hypot(cp.origin.x - p.origin.x, cp.origin.y - p.origin.y);
          if (err > maxOriginErrMm) maxOriginErrMm = err;
        }
      }

      let maxPunchErrMm = 0;
      let punchMismatches = 0;
      const sheetPunches = pieces.flatMap(p => p.markers.map(m => ({ piece: p.id, ...m })));
      if (sheetPunches.length !== cutPunches.length) {
        punchMismatches += Math.abs(sheetPunches.length - cutPunches.length);
      }
      for (const sp of sheetPunches) {
        const cp = cutPunches.find(x => x.piece === sp.piece && x.joint === sp.joint);
        if (!cp) {
          punchMismatches++;
        } else {
          const err = Math.hypot(cp.cx - sp.sheetX, cp.cy - sp.sheetY);
          if (err > maxPunchErrMm) maxPunchErrMm = err;
          if (Math.abs(cp.r - 1.0) > 0.005 || Math.abs(sp.r - 1.0) > 0.005) punchMismatches++;
        }
      }

      const uniqueJoints = [...new Set(sheetPunches.map(p => p.joint))].sort();
      const allPunchRadiiOk = sheetPunches.every(p => Math.abs(p.r - 1.0) <= 0.005) &&
        cutPunches.every(p => Math.abs(p.r - 1.0) <= 0.005);

      return {
        mode: sRoot.getAttribute("data-mode"),
        cutMode: cRoot.getAttribute("data-mode"),
        scaleMmPerUnit: parseFloat(sRoot.getAttribute("data-scale-mm-per-unit")),
        pieceCount: pieces.length,
        pieceIds: pieces.map(p => p.id),
        jointCount: uniqueJoints.length,
        jointIds: uniqueJoints,
        allPunchRadiiOk,
        punchCountSheet: sheetPunches.length,
        punchCountCut: cutPunches.length,
        overlaps,
        minClearanceMm: Number.isFinite(minClearanceMm) ? +minClearanceMm.toFixed(2) : null,
        pathMismatches,
        punchMismatches,
        maxOriginErrMm: +maxOriginErrMm.toFixed(4),
        maxPunchErrMm: +maxPunchErrMm.toFixed(4),
        pieces: pieces.map(p => ({
          id: p.id,
          role: p.role,
          z: p.z,
          joints: p.jointsAttr,
          hasAccessory: p.hasAccessory,
          scarfFills: p.scarfFills,
          sheetBox: p.sheetBox,
        })),
      };
    } finally {
      host.remove();
    }
  }, { sheetSvg, cutSvg });
}

/**
 * Automated Pixel-Level ±20° Mechanical Pivot Kill-Test:
 * Extracts the actual die-cut pieces from the live A4 puppet SVG, assembles them pinned at
 * exact crosshair coordinates (data-px, data-py) in stacking order (data-z), renders 3 poses
 * (-20°, 0°, +20°) against bright magenta #ff00ff, scans a 12px radius around every joint
 * for zero magenta leakage, and saves a crisp diagnostic 3-pose strip PNG!
 */
async function runPivotKillTest(page, puppetSvg, title, outPngPath) {
  const report = await page.evaluate(async ({ puppetSvg, title }) => {
    const SVGNS = "http://www.w3.org/2000/svg";
    const parser = new DOMParser();
    const ser = new XMLSerializer();

    const doc = parser.parseFromString(puppetSvg, "image/svg+xml");
    const root = doc.documentElement;

    // Collect clipPaths from <defs>
    const clipMap = new Map();
    for (const cp of root.querySelectorAll("defs clipPath")) {
      clipMap.set(cp.getAttribute("id"), ser.serializeToString(cp));
    }

    // Parse each physical puppet piece (backing + joint tab fills + artwork + cut outline; NO labels/crosshairs)
    const pieceNodes = [...root.querySelectorAll(".puppet-piece")];
    const pieces = pieceNodes.map(el => {
      const id = el.getAttribute("data-piece");
      const role = el.getAttribute("data-role");
      const z = Number(el.getAttribute("data-z"));
      const markers = [...el.querySelectorAll(".joint-marker")].map(m => ({
        joint: m.getAttribute("data-joint"),
        role: m.getAttribute("data-role"),
        px: parseFloat(m.getAttribute("data-px")),
        py: parseFloat(m.getAttribute("data-py")),
      }));

      // Clone physical cardstock layers ONLY (exclude labels, fold-line text, joint-marker overlays)
      const phys = document.createElementNS(SVGNS, "g");
      phys.setAttribute("data-piece", id);
      for (const ch of el.children) {
        const tag = ch.tagName.toLowerCase();
        const cls = ch.getAttribute("class") || "";
        if (cls.includes("joint-marker") || cls.includes("piece-label") || cls.includes("fold-line") || tag === "text" || tag === "line") {
          continue;
        }
        // Keep backing, stand tab fill (optional, exclude stand tab fill? No, it's part of body cardstock!), joint-tab-fills, piece-artwork, cut-line
        const clone = ch.cloneNode(true);
        phys.appendChild(clone);
      }

      return { id, role, z, markers, physMarkup: ser.serializeToString(phys) };
    });

    const body = pieces.find(p => p.role === "body") || pieces[0];
    if (!body) throw new Error("No body piece found in puppet SVG");

    // Map each non-body piece to its connecting joint on body
    const jointMap = new Map(); // jointId -> { jointId, bx, by, childId, cx, cy }
    for (const bm of body.markers) {
      const child = pieces.find(p => p.id !== body.id && p.markers.some(m => m.joint === bm.joint));
      if (!child) continue;
      const cm = child.markers.find(m => m.joint === bm.joint);
      jointMap.set(child.id, {
        jointId: bm.joint,
        bx: bm.px,
        by: bm.py,
        childId: child.id,
        cx: cm.px,
        cy: cm.py,
      });
    }

    // Sort pieces in physical stacking order (back -> front: z ascending)
    const sorted = [...pieces].sort((a, b) => a.z - b.z);

    // Build an assembled SVG for a given pose angle (in degrees applied to head, tail, wing)
    // Measure assembled bounds first at 0° in an offscreen SVG
    const measureHost = document.createElementNS(SVGNS, "svg");
    measureHost.setAttribute("xmlns", SVGNS);
    Object.assign(measureHost.style, {
      position: "fixed", left: "-99999px", top: "0", width: "600px", height: "600px", visibility: "hidden",
    });
    const mDefs = document.createElementNS(SVGNS, "defs");
    for (const cpXml of clipMap.values()) {
      const d = parser.parseFromString(`<svg xmlns="${SVGNS}">${cpXml}</svg>`, "image/svg+xml");
      mDefs.appendChild(document.importNode(d.documentElement.firstElementChild, true));
    }
    measureHost.appendChild(mDefs);

    const buildPoseGroupMarkup = (angleDeg, suffix) => {
      return sorted.map(p => {
        // Rewrite clipPath url(#...) references to unique suffix if needed
        const markup = p.physMarkup.replace(/url\(#([^)]+)\)/g, `url(#$1-${suffix})`);
        if (p.id === body.id) {
          return `<g data-assembled="${p.id}">${markup}</g>`;
        }
        const j = jointMap.get(p.id);
        if (!j) return `<g data-assembled="${p.id}">${markup}</g>`;
        return `<g data-assembled="${p.id}" transform="translate(${j.bx.toFixed(3)}, ${j.by.toFixed(3)}) rotate(${angleDeg}) translate(${(-j.cx).toFixed(3)}, ${(-j.cy).toFixed(3)})">${markup}</g>`;
      }).join("\n");
    };

    const mGroup = document.createElementNS(SVGNS, "g");
    const poseAngles = [-20, 0, 20];
    // Measure union bbox across all 3 poses so every pose fits cleanly with generous padding
    const allPoseBoxes = [];
    for (const ang of poseAngles) {
      const gWrap = document.createElementNS(SVGNS, "g");
      const tmp = parser.parseFromString(`<svg xmlns="${SVGNS}">${buildPoseGroupMarkup(ang, "m")}</svg>`, "image/svg+xml");
      for (const ch of tmp.documentElement.children) gWrap.appendChild(document.importNode(ch, true));
      mGroup.appendChild(gWrap);
    }
    measureHost.appendChild(mGroup);
    document.body.appendChild(measureHost);
    const unionBox = mGroup.getBBox();
    measureHost.remove();

    const padMm = 10;
    const vbX = unionBox.x - padMm;
    const vbY = unionBox.y - padMm;
    const vbW = unionBox.width + padMm * 2;
    const vbH = unionBox.height + padMm * 2;

    const panelW = 460;
    const panelH = 480;
    const headerH = 44;
    const footerH = 34;
    const scale = Math.min((panelW - 24) / vbW, (panelH - headerH - footerH - 16) / vbH);
    const drawW = vbW * scale;
    const drawH = vbH * scale;
    const offsetX = (panelW - drawW) / 2;
    const offsetY = headerH + (panelH - headerH - footerH - drawH) / 2;

    const loadSvgImage = svgStr => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = e => reject(new Error("SVG image load failed"));
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgStr);
    });

    const isMagenta = (r, g, b, a) => a > 200 && r >= 235 && g <= 25 && b >= 235;
    const SCAN_RADIUS_PX = 12;

    // Composite 3-pose diagnostic strip canvas
    const stripCanvas = document.createElement("canvas");
    stripCanvas.width = panelW * 3;
    stripCanvas.height = panelH;
    const sCtx = stripCanvas.getContext("2d", { willReadFrequently: true });

    const poseReports = [];
    let totalMagentaGapPixels = 0;

    for (let idx = 0; idx < poseAngles.length; idx++) {
      const ang = poseAngles[idx];
      const suffix = `p${idx}`;

      // Build suffixed defs
      const defsMarkup = [...clipMap.entries()]
        .map(([cid, xml]) => xml.replace(`id="${cid}"`, `id="${cid}-${suffix}"`))
        .join("\n");

      const singleSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="${SVGNS}" width="${Math.round(drawW)}" height="${Math.round(drawH)}" viewBox="${vbX.toFixed(3)} ${vbY.toFixed(3)} ${vbW.toFixed(3)} ${vbH.toFixed(3)}">
  <defs>${defsMarkup}</defs>
  <rect x="${vbX.toFixed(3)}" y="${vbY.toFixed(3)}" width="${vbW.toFixed(3)}" height="${vbH.toFixed(3)}" fill="#ff00ff"/>
  ${buildPoseGroupMarkup(ang, suffix)}
</svg>`;

      const img = await loadSvgImage(singleSvg);

      // Render pure pose onto dedicated inspection canvas (NO brad dots, pure physical cardstock on #ff00ff!)
      const pCanvas = document.createElement("canvas");
      pCanvas.width = Math.round(drawW);
      pCanvas.height = Math.round(drawH);
      const pCtx = pCanvas.getContext("2d", { willReadFrequently: true });
      pCtx.fillStyle = "#ff00ff";
      pCtx.fillRect(0, 0, pCanvas.width, pCanvas.height);
      pCtx.drawImage(img, 0, 0, pCanvas.width, pCanvas.height);

      const imgData = pCtx.getImageData(0, 0, pCanvas.width, pCanvas.height).data;
      const W = pCanvas.width;
      const H = pCanvas.height;

      const jointChecks = [];
      for (const j of jointMap.values()) {
        const jx = (j.bx - vbX) * scale;
        const jy = (j.by - vbY) * scale;
        let magentaCount = 0;
        let totalPixels = 0;
        const r = SCAN_RADIUS_PX;
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (dx * dx + dy * dy > r * r) continue;
            const px = Math.round(jx + dx);
            const py = Math.round(jy + dy);
            if (px < 0 || px >= W || py < 0 || py >= H) continue;
            totalPixels++;
            const o = (py * W + px) * 4;
            if (isMagenta(imgData[o], imgData[o + 1], imgData[o + 2], imgData[o + 3])) {
              magentaCount++;
            }
          }
        }
        totalMagentaGapPixels += magentaCount;
        jointChecks.push({
          joint: j.jointId,
          piece: j.childId,
          px: +jx.toFixed(1),
          py: +jy.toFixed(1),
          radiusPx: r,
          totalPixels,
          magentaGapPixels: magentaCount,
        });
      }

      poseReports.push({ angleDeg: ang, joints: jointChecks });

      // Paint panel onto visual 3-pose strip
      const px0 = idx * panelW;
      sCtx.fillStyle = "#ff00ff";
      sCtx.fillRect(px0, 0, panelW, panelH);

      // Header bar
      sCtx.fillStyle = "#172120";
      sCtx.fillRect(px0, 0, panelW, headerH);
      sCtx.fillStyle = "#fbf4e2";
      sCtx.font = "600 13.5px ui-sans-serif, system-ui, sans-serif";
      sCtx.textAlign = "center";
      const poseSign = ang > 0 ? `+${ang}°` : `${ang}°`;
      const partsLabel = [...jointMap.values()].map(j => j.childId).join("/");
      sCtx.fillText(`${title}  ·  ${partsLabel} ${poseSign}`, px0 + panelW / 2, 27);

      // Draw assembled puppet cardstock
      sCtx.drawImage(pCanvas, px0 + offsetX, offsetY);

      // Overlay subtle brass brad pin markers + 12px scan-ring guide on the visual diagnostic strip
      for (const jc of jointChecks) {
        const cx = px0 + offsetX + jc.px;
        const cy = offsetY + jc.py;
        // Scan radius ring (subtle cyan dashed circle)
        sCtx.save();
        sCtx.strokeStyle = jc.magentaGapPixels === 0 ? "rgba(0, 230, 140, 0.85)" : "rgba(255, 40, 40, 0.95)";
        sCtx.lineWidth = 1.5;
        sCtx.setLineDash([3, 2]);
        sCtx.beginPath();
        sCtx.arc(cx, cy, SCAN_RADIUS_PX, 0, Math.PI * 2);
        sCtx.stroke();
        sCtx.restore();

        // Tiny brass brad cap at exact pivot center
        sCtx.beginPath();
        sCtx.arc(cx, cy, 3.2, 0, Math.PI * 2);
        sCtx.fillStyle = "#e3b34c";
        sCtx.fill();
        sCtx.strokeStyle = "#3b2a22";
        sCtx.lineWidth = 1;
        sCtx.stroke();
      }

      // Footer bar showing per-pose magenta pixel count
      sCtx.fillStyle = "#172120";
      sCtx.fillRect(px0, panelH - footerH, panelW, footerH);
      const poseGaps = jointChecks.reduce((s, j) => s + j.magentaGapPixels, 0);
      sCtx.fillStyle = poseGaps === 0 ? "#7ee2a8" : "#ff7b7b";
      sCtx.font = "600 13px ui-sans-serif, system-ui, sans-serif";
      const jointSummary = jointChecks.map(j => `Pin ${j.joint}: ${j.magentaGapPixels} gap px`).join("  |  ");
      sCtx.fillText(`${poseGaps === 0 ? "✓" : "✗"} ${jointSummary}`, px0 + panelW / 2, panelH - 12);

      // Panel divider
      if (idx > 0) {
        sCtx.fillStyle = "#2b3a38";
        sCtx.fillRect(px0 - 1, 0, 2, panelH);
      }
    }

    const dataUrl = stripCanvas.toDataURL("image/png");
    return {
      title,
      pxPerMm: +scale.toFixed(2),
      scanRadiusPx: SCAN_RADIUS_PX,
      scanRadiusMm: +(SCAN_RADIUS_PX / scale).toFixed(2),
      jointCount: jointMap.size,
      totalMagentaGapPixels,
      poses: poseReports,
      dataUrl,
    };
  }, { puppetSvg, title });

  const b64 = report.dataUrl.replace(/^data:image\/png;base64,/, "");
  fs.writeFileSync(outPngPath, Buffer.from(b64, "base64"));
  delete report.dataUrl;
  return report;
}

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--disable-gpu"],
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 2 },
});

try {
  const page = await browser.newPage();
  const pageErrors = [];
  const externalFontFailures = [];
  page.on("pageerror", e => pageErrors.push(`pageerror: ${e.message || e}`));
  page.on("requestfailed", req => {
    const url = req.url();
    const errText = req.failure()?.errorText || "failed";
    if (/^https:\/\/fonts\.(googleapis|gstatic)\.com\//i.test(url)) {
      externalFontFailures.push(`${errText}: ${url}`);
    } else {
      pageErrors.push(`requestfailed (${errText}): ${url}`);
    }
  });
  page.on("response", r => {
    if (r.status() >= 400 && !/^https:\/\/fonts\.(googleapis|gstatic)\.com\//i.test(r.url())) {
      pageErrors.push(`HTTP ${r.status()}: ${r.url()}`);
    }
  });
  page.on("console", m => {
    if (m.type() === "error") {
      const txt = m.text();
      if (txt.includes("404 (Not Found)")) return;
      // Chromium logs a generic console.error for offline external Google Font requests tracked above
      if (txt.includes("ERR_ADDRESS_UNREACHABLE") && externalFontFailures.length > 0) return;
      pageErrors.push(`console.error: ${txt}`);
    }
  });

  // =========================================================================
  // TEST A: Standalone /castsheet/?mode=puppet&scarf=%23b8432e&crown=1
  // =========================================================================
  console.log("\n=== TEST A: Standalone /castsheet/?mode=puppet&scarf=%23b8432e&crown=1 ===");
  await page.goto(`${BASE_URL}/castsheet/?mode=puppet&scarf=%23b8432e&crown=1`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction("window.__ready === true", { timeout: 20000 });
  await sleep(300);

  const standStatus = await page.$eval("#status", el => el.textContent.trim());
  const standSvgs = await page.evaluate(() => ({
    sheetSvg: window.__castsheetDebug.lastSheetSvg,
    cutSvg: window.__castsheetDebug.lastCutSvg,
    state: window.__castsheetDebug.state,
  }));

  const standInspect = await inspectPuppetPair(page, standSvgs.sheetSvg, standSvgs.cutSvg);
  console.log("Standalone status:", standStatus);
  console.log("Standalone inspection:", JSON.stringify(standInspect, null, 2));

  const standBody = standInspect.pieces.find(p => p.id === "body");
  const standHead = standInspect.pieces.find(p => p.id === "head");
  const standTail = standInspect.pieces.find(p => p.id === "tail");

  record("A1. Standalone data-mode=puppet", standInspect.mode === "puppet" && standInspect.cutMode === "puppet", `sheet=${standInspect.mode}, cut=${standInspect.cutMode}`);
  record("A2. Standalone Pip separated into body/head/tail", !!(standBody && standHead && standTail && standInspect.pieceCount === 3), `pieces=${standInspect.pieceIds.join(",")}`);
  record("A3. Crown attached to head piece", !!(standHead?.hasAccessory && !standBody?.hasAccessory), `headAcc=${standHead?.hasAccessory}, bodyAcc=${standBody?.hasAccessory}`);
  record("A4. Recolored scarf (#b8432e family) on body piece", !!(standBody?.scarfFills?.length > 0), `scarfFills=${standBody?.scarfFills?.join(",")}`);
  record("A5. Exact r=1.00 mm punch holes", standInspect.allPunchRadiiOk && standInspect.jointCount === 2, `joints=${standInspect.jointIds.join(",")}, sheetPunches=${standInspect.punchCountSheet}, cutPunches=${standInspect.punchCountCut}`);
  record("A6. Zero piece/guide overlaps", standInspect.overlaps.length === 0, `overlaps=${standInspect.overlaps.length}, minClearanceMm=${standInspect.minClearanceMm}`);
  record("A7. 1:1 Cut File alignment", standInspect.pathMismatches === 0 && standInspect.punchMismatches === 0 && standInspect.maxOriginErrMm <= 0.02 && standInspect.maxPunchErrMm <= 0.02, `originErr=${standInspect.maxOriginErrMm}mm, punchErr=${standInspect.maxPunchErrMm}mm`);
  record("A8. Status bar reports articulated pieces & brass-brad joints", /Movable Puppet.*3 articulated pieces.*2 brass-brad joints/i.test(standStatus), standStatus);

  // Screenshot A4 Movable Puppet Sheet
  await page.screenshot({ path: path.join(outDir, "01-castsheet-puppet-pip.png"), fullPage: true });

  // Print actual 1-page A4 PDF
  const pdfPath = path.join(outDir, "puppet-pip-A4.pdf");
  await page.pdf({ path: pdfPath, format: "A4", printBackground: true });
  const pdfBytes = fs.readFileSync(pdfPath, "latin1");
  const pdfPages = (pdfBytes.match(/\/Type\s*\/Page\b/g) || []).length;
  record("A9. A4 PDF prints on exact 1 page", pdfPages === 1, `${pdfPath} (${pdfBytes.length} bytes, ${pdfPages} page)`);

  // Switch to Cut File view and screenshot
  await page.click('button[data-view="cut"]');
  await sleep(200);
  await page.screenshot({ path: path.join(outDir, "02-castsheet-puppet-cutfile.png"), fullPage: true });
  await page.click('button[data-view="sheet"]');
  await sleep(150);

  // Save Pip standalone SVGs too
  fs.writeFileSync(path.join(outDir, "pip-puppet-sheet-A4.svg"), standSvgs.sheetSvg);
  fs.writeFileSync(path.join(outDir, "pip-puppet-cut-file-A4.svg"), standSvgs.cutSvg);

  // =========================================================================
  // TEST D1: Automated ±20° Mechanical Pivot Kill-Test on Pip (with crown & recolored scarf)
  // =========================================================================
  console.log("\n=== TEST D1: ±20° Mechanical Pivot Kill-Test (Pip the Fox) ===");
  const pipKillTest = await runPivotKillTest(
    page,
    standSvgs.sheetSvg,
    "Pip the Fox (3 pieces, 2 joints)",
    path.join(outDir, "05-killtest-pivot-pip.png"),
  );
  console.log("Pip kill-test report:", JSON.stringify(pipKillTest, null, 2));
  record(
    "D1. Pip ±20° mechanical pivot kill-test (0 magenta gap px)",
    pipKillTest.totalMagentaGapPixels === 0 && pipKillTest.jointCount === 2,
    `totalGapPx=${pipKillTest.totalMagentaGapPixels}, scanRadius=${pipKillTest.scanRadiusPx}px (${pipKillTest.scanRadiusMm}mm), poses=${pipKillTest.poses.map(p => `${p.angleDeg}°:${p.joints.map(j => `${j.joint}=${j.magentaGapPixels}`).join(",")}`).join(" | ")}`,
  );

  // =========================================================================
  // TEST B: In-Book Flow (/book/?starter=pip)
  // =========================================================================
  console.log("\n=== TEST B: In-Book Flow (/book/?starter=pip) ===");
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
  await page.goto(`${BASE_URL}/book/?starter=pip`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction("window.__ready === true", { timeout: 30000 });
  await sleep(2000);

  // 1) Recolor Pip's scarf by clicking the scarf part + swatch picker
  const scarfPicked = await page.evaluate(async () => {
    const scarfPart = [...document.querySelectorAll(".slot.pt-cast .part")].find(el => /^scarf/i.test(el.dataset.part || ""));
    if (!scarfPart) return { ok: false, reason: "scarf part not found" };
    scarfPart.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await new Promise(r => setTimeout(r, 150));
    const sw = document.querySelector('#picker .sw[data-c="#a3412c"]') || document.querySelector("#picker .sw");
    if (!sw) return { ok: false, reason: "swatch not found" };
    const hex = sw.dataset.c;
    sw.click();
    await new Promise(r => setTimeout(r, 150));
    return { ok: true, hex, recolours: window.bookState().recolours };
  });
  record("B1. In-book scarf recolored via click + swatch picker", scarfPicked.ok && scarfPicked.recolours.length > 0, scarfPicked);

  // 2) Attach crown via Dress Up popover
  await page.click("#dressup");
  await sleep(200);
  await page.click('#dressupPop .pt-acc-btn[data-acc="crown"]');
  await sleep(800);
  const accCheck = await page.evaluate(() => window.bookState().accessories.map(a => ({ asset: a.asset, anchor: a.anchor, kind: a.kind })));
  record("B2. In-book crown attached via Dress Up popover", accCheck.some(a => a.asset === "pip" && a.kind === "crown"), accCheck);

  // 3) Open Take-Home Cut-out modal & switch to Movable Puppet mode
  await page.click("#takehome");
  await sleep(300);
  // Skip animation if still running so modal is immediately ready
  await page.mouse.click(200, 200);
  await sleep(200);
  await page.click('#takehome-overlay button[data-mode="puppet"]');
  await sleep(350);

  const bookPipData = await page.evaluate(() => {
    const svgEl = document.querySelector("#th-sheet-frame svg");
    const sheetSvg = svgEl ? new XMLSerializer().serializeToString(svgEl) : "";
    const charButtons = [...document.querySelectorAll("#takehome-overlay .th-char-seg button")].map(b => ({
      id: b.dataset.charId,
      label: b.textContent.trim(),
      on: b.classList.contains("on"),
    }));
    const toolbarRect = document.querySelector("#takehome-overlay .th-toolbar").getBoundingClientRect();
    const frameRect = document.querySelector("#th-sheet-frame").getBoundingClientRect();
    return {
      sheetSvg,
      charButtons,
      toolbarHeightPx: +toolbarRect.height.toFixed(1),
      toolbarToSheetGapPx: +(frameRect.top - toolbarRect.bottom).toFixed(1),
    };
  });

  // Also grab cut file from Cut File toggle
  await page.click('#takehome-overlay button[data-view="cut"]');
  await sleep(200);
  const bookPipCutSvg = await page.evaluate(() => {
    const svgEl = document.querySelector("#th-sheet-frame svg");
    return svgEl ? new XMLSerializer().serializeToString(svgEl) : "";
  });
  await page.click('#takehome-overlay button[data-view="sheet"]');
  await sleep(200);

  const bookPipInspect = await inspectPuppetPair(page, bookPipData.sheetSvg, bookPipCutSvg);
  console.log("In-book Pip puppet inspection:", JSON.stringify(bookPipInspect, null, 2));
  const bookPipBody = bookPipInspect.pieces.find(p => p.id === "body");
  const bookPipHead = bookPipInspect.pieces.find(p => p.id === "head");

  record(
    "B3. In-book Take-Home Movable Puppet has Pip pieces + scarf recolor + crown on head",
    bookPipInspect.mode === "puppet" &&
      bookPipInspect.pieceCount === 3 &&
      !!bookPipHead?.hasAccessory &&
      (bookPipBody?.scarfFills?.length || 0) > 0 &&
      bookPipInspect.overlaps.length === 0 &&
      bookPipInspect.pathMismatches === 0 &&
      bookPipInspect.punchMismatches === 0,
    { pieces: bookPipInspect.pieceIds, headAcc: bookPipHead?.hasAccessory, scarfFills: bookPipBody?.scarfFills, charButtons: bookPipData.charButtons, toolbarH: bookPipData.toolbarHeightPx, gapPx: bookPipData.toolbarToSheetGapPx },
  );

  // Screenshot In-Book Take-Home Movable Puppet (Pip)
  await page.screenshot({ path: path.join(outDir, "03-takehome-puppet-pip.png") });

  // Also test switching to Owl via character pill switcher right inside Pip's book!
  let owlFromPipInspect = null;
  let owlFromPipSheetSvg = "";
  const hasOwlBtn = bookPipData.charButtons.some(b => b.id === "owl");
  if (hasOwlBtn) {
    await page.click('#takehome-overlay .th-char-seg button[data-char-id="owl"]');
    await sleep(300);
    owlFromPipSheetSvg = await page.evaluate(() => new XMLSerializer().serializeToString(document.querySelector("#th-sheet-frame svg")));
    await page.click('#takehome-overlay button[data-view="cut"]');
    await sleep(150);
    const owlCutSvg = await page.evaluate(() => new XMLSerializer().serializeToString(document.querySelector("#th-sheet-frame svg")));
    await page.click('#takehome-overlay button[data-view="sheet"]');
    await sleep(150);
    owlFromPipInspect = await inspectPuppetPair(page, owlFromPipSheetSvg, owlCutSvg);
    console.log("In-book Owl (switched via character pill) inspection:", JSON.stringify(owlFromPipInspect, null, 2));
    record(
      "B4. Character pill switcher exports Owl puppet live",
      owlFromPipInspect.mode === "puppet" && owlFromPipInspect.pieceCount >= 3 && owlFromPipInspect.overlaps.length === 0,
      { pieces: owlFromPipInspect.pieceIds, joints: owlFromPipInspect.jointIds },
    );
  }

  // =========================================================================
  // TEST C: 4-Piece Winged Character Test (/book/?starter=ugly-duckling, fallback Owl)
  // =========================================================================
  console.log("\n=== TEST C: 4-Piece Winged Character Test (/book/?starter=ugly-duckling) ===");
  await page.goto(`${BASE_URL}/book/?starter=ugly-duckling`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction("window.__ready === true", { timeout: 30000 });
  await sleep(2200);

  // Wait until all cast sources are loaded
  await page.waitForFunction(() => {
    const st = window.bookState();
    return st?.story?.cast?.every(c => !!st.sources[c.id]);
  }, { timeout: 25000 });

  await page.click("#takehome");
  await sleep(250);
  await page.mouse.click(200, 200);
  await sleep(200);
  await page.click('#takehome-overlay button[data-mode="puppet"]');
  await sleep(350);

  // Check every cast member in ugly-duckling to find the 4-piece winged hero (starting with hero idx 0)
  const duckCharBtns = await page.evaluate(() =>
    [...document.querySelectorAll("#takehome-overlay .th-char-seg button")].map(b => ({
      idx: Number(b.dataset.charIdx),
      id: b.dataset.charId,
      label: b.textContent.trim(),
    })),
  );

  let wingedSheetSvg = await page.evaluate(() => new XMLSerializer().serializeToString(document.querySelector("#th-sheet-frame svg")));
  await page.click('#takehome-overlay button[data-view="cut"]');
  await sleep(150);
  let wingedCutSvg = await page.evaluate(() => new XMLSerializer().serializeToString(document.querySelector("#th-sheet-frame svg")));
  await page.click('#takehome-overlay button[data-view="sheet"]');
  await sleep(150);

  let wingedInspect = await inspectPuppetPair(page, wingedSheetSvg, wingedCutSvg);
  let wingedName = duckCharBtns[0]?.label || "Ugly Duckling";
  console.log(`Ugly Duckling hero (${wingedName}) inspection:`, JSON.stringify(wingedInspect, null, 2));

  // If hero has < 4 pieces, inspect remaining cast members (e.g. swan) to find a 4-piece winged character
  if (wingedInspect.pieceCount < 4) {
    for (const btn of duckCharBtns.slice(1)) {
      await page.click(`#takehome-overlay .th-char-seg button[data-char-idx="${btn.idx}"]`);
      await sleep(300);
      const sSvg = await page.evaluate(() => new XMLSerializer().serializeToString(document.querySelector("#th-sheet-frame svg")));
      await page.click('#takehome-overlay button[data-view="cut"]');
      await sleep(150);
      const cSvg = await page.evaluate(() => new XMLSerializer().serializeToString(document.querySelector("#th-sheet-frame svg")));
      await page.click('#takehome-overlay button[data-view="sheet"]');
      await sleep(150);
      const cand = await inspectPuppetPair(page, sSvg, cSvg);
      console.log(`Candidate ${btn.id} inspection:`, JSON.stringify({ pieceIds: cand.pieceIds, jointIds: cand.jointIds }));
      if (cand.pieceCount >= 4 && cand.pieceIds.some(id => id.startsWith("wing"))) {
        wingedSheetSvg = sSvg;
        wingedCutSvg = cSvg;
        wingedInspect = cand;
        wingedName = btn.label;
        break;
      }
    }
  }

  // If ugly-duckling still didn't have 4 pieces, check if owl from pip had 4 pieces
  if (wingedInspect.pieceCount < 4 && owlFromPipInspect && owlFromPipInspect.pieceCount >= 4) {
    console.log("Using Barnaby Owl (4-piece winged character from Pip's cast)!");
    await page.goto(`${BASE_URL}/book/?starter=pip`, { waitUntil: "networkidle0" });
    await page.waitForFunction("window.__ready === true", { timeout: 30000 });
    await sleep(1800);
    await page.click("#takehome");
    await sleep(250);
    await page.mouse.click(200, 200);
    await sleep(200);
    await page.click('#takehome-overlay button[data-mode="puppet"]');
    await sleep(250);
    await page.click('#takehome-overlay .th-char-seg button[data-char-id="owl"]');
    await sleep(350);
    wingedSheetSvg = owlFromPipSheetSvg;
    wingedInspect = owlFromPipInspect;
    wingedName = "Barnaby Owl";
  }

  const hasWingPiece = wingedInspect.pieceIds.some(id => id.startsWith("wing"));
  const hasFourPiecesThreeJoints = wingedInspect.pieceCount >= 4 && wingedInspect.jointCount >= 3 && hasWingPiece;
  record(
    `C1. 4-piece winged character (${wingedName})`,
    hasFourPiecesThreeJoints &&
      wingedInspect.overlaps.length === 0 &&
      wingedInspect.pathMismatches === 0 &&
      wingedInspect.punchMismatches === 0 &&
      wingedInspect.allPunchRadiiOk,
    {
      character: wingedName,
      pieces: wingedInspect.pieceIds,
      joints: wingedInspect.jointIds,
      overlaps: wingedInspect.overlaps.length,
      minClearanceMm: wingedInspect.minClearanceMm,
    },
  );

  await page.screenshot({ path: path.join(outDir, "04-takehome-puppet-winged.png") });
  fs.writeFileSync(path.join(outDir, "winged-puppet-sheet-A4.svg"), wingedSheetSvg);

  // =========================================================================
  // TEST D2: Automated ±20° Mechanical Pivot Kill-Test on 4-Piece Winged Character
  // =========================================================================
  console.log(`\n=== TEST D2: ±20° Mechanical Pivot Kill-Test (${wingedName}) ===`);
  const wingedKillTest = await runPivotKillTest(
    page,
    wingedSheetSvg,
    `${wingedName} (${wingedInspect.pieceCount} pieces, ${wingedInspect.jointCount} joints)`,
    path.join(outDir, "06-killtest-pivot-winged.png"),
  );
  console.log("Winged kill-test report:", JSON.stringify(wingedKillTest, null, 2));
  record(
    `D2. ${wingedName} ±20° mechanical pivot kill-test (0 magenta gap px)`,
    wingedKillTest.totalMagentaGapPixels === 0 && wingedKillTest.jointCount >= 3,
    `totalGapPx=${wingedKillTest.totalMagentaGapPixels}, scanRadius=${wingedKillTest.scanRadiusPx}px (${wingedKillTest.scanRadiusMm}mm), poses=${wingedKillTest.poses.map(p => `${p.angleDeg}°:${p.joints.map(j => `${j.joint}=${j.magentaGapPixels}`).join(",")}`).join(" | ")}`,
  );

  // Programmatic API check: openTakeHome(state, { mode: "puppet" }) & setMode()
  const apiCheck = await page.evaluate(async () => {
    const mod = await import("../take-home/takehome.js");
    const h = mod.openTakeHome(window.bookState(), { mode: "puppet" });
    await h.ready;
    const modeInit = h.getMode();
    const isPuppetSvg = h.sheetSvg.includes('data-mode="puppet"');
    h.setMode("standup");
    const modeAfterStandup = h.getMode();
    const isStandupSvg = !h.sheetSvg.includes('data-mode="puppet"');
    h.setMode("puppet");
    const modeAfterPuppet = h.getMode();
    h.close();
    return { modeInit, isPuppetSvg, modeAfterStandup, isStandupSvg, modeAfterPuppet };
  });
  record(
    "B5. Programmatic openTakeHome(state, { mode: 'puppet' }) & handle.setMode()",
    apiCheck.modeInit === "puppet" && apiCheck.isPuppetSvg && apiCheck.modeAfterStandup === "standup" && apiCheck.isStandupSvg && apiCheck.modeAfterPuppet === "puppet",
    apiCheck,
  );

  // Page/console errors check
  if (externalFontFailures.length) {
    console.log(`Note: ${externalFontFailures.length} offline external Google Font request(s) ignored (local app had 0 errors).`);
  }
  record("E1. Zero console / page / HTTP errors across all runs", pageErrors.length === 0, pageErrors.length ? pageErrors : "0 local/app errors");
  results.errors = pageErrors;

  fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify({
    passed: results.passed,
    checks: results.checks,
    errors: pageErrors,
    standalone: standInspect,
    inBookPip: bookPipInspect,
    winged: { name: wingedName, ...wingedInspect },
    killTests: { pip: pipKillTest, winged: wingedKillTest },
  }, null, 2));

  console.log("\n========================================");
  console.log(`OVERALL RESULT: ${results.passed ? "ALL PASSED" : "FAILED"} (${results.checks.filter(c => c.ok).length}/${results.checks.length} checks)`);
  console.log("========================================");
  if (!results.passed) process.exitCode = 1;
} finally {
  await browser.close();
}
