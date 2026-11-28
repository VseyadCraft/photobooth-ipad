import { renderLoveStruck, renderDizzy } from "./hearts.js";

export const EFFECTS_LIST = [
  { id: "lovestruck", label: "Love Struck" },
  { id: "dizzy", label: "Dizzy" },
  { id: "glow", label: "Glow" },
  { id: "sepia", label: "Sepia" },
  { id: "normal", label: "Normal" },
  { id: "bw", label: "Black & White" },
  { id: "mirror", label: "Mirror" },
  { id: "thermal", label: "Thermal" },
  { id: "xray", label: "X-Ray" },
];

// Precompute 256-entry RGB lookup tables for Thermal and X-Ray effects
const THERMAL_LUT = new Uint8ClampedArray(256 * 3);
const XRAY_LUT = new Uint8ClampedArray(256 * 3);

function lerp(a, b, t) {
  return a + (b - a) * t;
}

(function initLuts() {
  const stops = [
    { pos: 0.0, rgb: [12, 8, 56] },
    { pos: 0.25, rgb: [98, 12, 138] },
    { pos: 0.5, rgb: [216, 38, 62] },
    { pos: 0.78, rgb: [252, 178, 22] },
    { pos: 1.0, rgb: [255, 252, 224] },
  ];

  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s0 = stops[0];
    let s1 = stops[stops.length - 1];
    for (let k = 0; k < stops.length - 1; k++) {
      if (t >= stops[k].pos && t <= stops[k + 1].pos) {
        s0 = stops[k];
        s1 = stops[k + 1];
        break;
      }
    }
    const localT = s1.pos === s0.pos ? 0 : (t - s0.pos) / (s1.pos - s0.pos);
    THERMAL_LUT[i * 3] = Math.round(lerp(s0.rgb[0], s1.rgb[0], localT));
    THERMAL_LUT[i * 3 + 1] = Math.round(lerp(s0.rgb[1], s1.rgb[1], localT));
    THERMAL_LUT[i * 3 + 2] = Math.round(lerp(s0.rgb[2], s1.rgb[2], localT));

    // Cool cyan-blue inverted X-ray curve
    const inv = Math.pow(1 - t, 1.12);
    XRAY_LUT[i * 3] = Math.round(inv * 208);
    XRAY_LUT[i * 3 + 1] = Math.round(Math.min(255, inv * 242 + 12));
    XRAY_LUT[i * 3 + 2] = Math.round(Math.min(255, inv * 255 + 24));
  }
})();

// Small offscreen buffers shared across frames (zero per-frame allocations)
const lutCanvas = document.createElement("canvas");
lutCanvas.width = 240;
lutCanvas.height = 180;
const lutCtx = lutCanvas.getContext("2d", { willReadFrequently: true });

const glowCanvas = document.createElement("canvas");
glowCanvas.width = 160;
glowCanvas.height = 120;
const glowCtx = glowCanvas.getContext("2d");

/**
 * Computes cover-fit transform for drawing a source frame (sw x sh) into target rect (tx, ty, tw, th).
 */
export function computeCoverTransform(sw, sh, tx, ty, tw, th) {
  if (!sw || !sh || !tw || !th) {
    return { offsetX: tx, offsetY: ty, drawW: tw, drawH: th };
  }
  const srcRatio = sw / sh;
  const dstRatio = tw / th;
  let drawW, drawH;
  if (srcRatio > dstRatio) {
    drawH = th;
    drawW = th * srcRatio;
  } else {
    drawW = tw;
    drawH = tw / srcRatio;
  }
  const offsetX = tx + (tw - drawW) * 0.5;
  const offsetY = ty + (th - drawH) * 0.5;
  return { offsetX, offsetY, drawW, drawH };
}

function drawMirroredFrame(ctx, source, sw, sh, tx, ty, tw, th, isMirrored) {
  const tr = computeCoverTransform(sw, sh, tx, ty, tw, th);
  ctx.save();
  ctx.beginPath();
  ctx.rect(tx, ty, tw, th);
  ctx.clip();
  if (isMirrored) {
    ctx.translate(tx + tw, ty);
    ctx.scale(-1, 1);
    ctx.drawImage(source, tr.offsetX - tx, tr.offsetY - ty, tr.drawW, tr.drawH);
  } else {
    ctx.drawImage(source, tr.offsetX, tr.offsetY, tr.drawW, tr.drawH);
  }
  ctx.restore();
  return tr;
}

function applyLutEffect(ctx, source, sw, sh, tx, ty, tw, th, isMirrored, lut) {
  const bufW = 240;
  const bufH = Math.max(90, Math.round((th / Math.max(1, tw)) * bufW));
  if (lutCanvas.width !== bufW || lutCanvas.height !== bufH) {
    lutCanvas.width = bufW;
    lutCanvas.height = bufH;
  }

  lutCtx.clearRect(0, 0, bufW, bufH);
  drawMirroredFrame(lutCtx, source, sw, sh, 0, 0, bufW, bufH, isMirrored);

  const img = lutCtx.getImageData(0, 0, bufW, bufH);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    const base = lum * 3;
    d[i] = lut[base];
    d[i + 1] = lut[base + 1];
    d[i + 2] = lut[base + 2];
  }
  lutCtx.putImageData(img, 0, 0);

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(lutCanvas, tx, ty, tw, th);
  ctx.restore();
}

/**
 * Renders a single Photo Booth effect inside target rectangle (tx, ty, tw, th).
 */
export function renderEffectInRect(
  ctx,
  effectId,
  source,
  sw,
  sh,
  tx,
  ty,
  tw,
  th,
  isMirrored,
  trackedFaces,
  timeSec,
  stageWidth,
  stageHeight
) {
  if (effectId === "thermal") {
    applyLutEffect(ctx, source, sw, sh, tx, ty, tw, th, isMirrored, THERMAL_LUT);
    return;
  }
  if (effectId === "xray") {
    applyLutEffect(ctx, source, sw, sh, tx, ty, tw, th, isMirrored, XRAY_LUT);
    return;
  }

  const tr = drawMirroredFrame(ctx, source, sw, sh, tx, ty, tw, th, isMirrored);

  if (effectId === "mirror") {
    const halfW = tw * 0.5;
    if (halfW > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(tx + halfW, ty, tw - halfW, th);
      ctx.clip();
      ctx.translate(tx + tw, ty);
      ctx.scale(-1, 1);
      drawMirroredFrame(ctx, source, sw, sh, 0, 0, tw, th, isMirrored);
      ctx.restore();
    }
    return;
  }

  if (effectId === "bw") {
    ctx.save();
    ctx.beginPath();
    ctx.rect(tx, ty, tw, th);
    ctx.clip();
    ctx.globalCompositeOperation = "saturation";
    ctx.fillStyle = "#000000";
    ctx.fillRect(tx, ty, tw, th);
    ctx.globalCompositeOperation = "soft-light";
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(tx, ty, tw, th);
    ctx.restore();
    return;
  }

  if (effectId === "sepia") {
    ctx.save();
    ctx.beginPath();
    ctx.rect(tx, ty, tw, th);
    ctx.clip();
    ctx.globalCompositeOperation = "saturation";
    ctx.fillStyle = "#000000";
    ctx.fillRect(tx, ty, tw, th);
    ctx.globalCompositeOperation = "color";
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = "#9b6b3c";
    ctx.fillRect(tx, ty, tw, th);
    ctx.globalCompositeOperation = "soft-light";
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = "#ffdcb8";
    ctx.fillRect(tx, ty, tw, th);
    ctx.restore();
    return;
  }

  if (effectId === "glow") {
    const gw = 160;
    const gh = Math.max(90, Math.round((th / Math.max(1, tw)) * gw));
    if (glowCanvas.width !== gw || glowCanvas.height !== gh) {
      glowCanvas.width = gw;
      glowCanvas.height = gh;
    }
    glowCtx.clearRect(0, 0, gw, gh);
    drawMirroredFrame(glowCtx, source, sw, sh, 0, 0, gw, gh, isMirrored);

    ctx.save();
    ctx.beginPath();
    ctx.rect(tx, ty, tw, th);
    ctx.clip();
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = 0.34;
    ctx.drawImage(glowCanvas, tx, ty, tw, th);
    ctx.globalCompositeOperation = "soft-light";
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = "#ffe5f0";
    ctx.fillRect(tx, ty, tw, th);
    ctx.restore();
    return;
  }

  if (effectId === "lovestruck" || effectId === "dizzy") {
    if (!trackedFaces || trackedFaces.length === 0) return;
    // Map full-stage tracked face coordinates cleanly into the target tile rect
    const scaleX = tw / Math.max(1, stageWidth);
    const scaleY = th / Math.max(1, stageHeight);

    ctx.save();
    ctx.beginPath();
    ctx.rect(tx, ty, tw, th);
    ctx.clip();
    ctx.translate(tx, ty);
    ctx.scale(scaleX, scaleY);

    if (effectId === "lovestruck") {
      renderLoveStruck(ctx, trackedFaces, timeSec);
    } else {
      renderDizzy(ctx, trackedFaces, timeSec);
    }
    ctx.restore();
    return;
  }

  void tr;
}

/**
 * Renders the 3x3 macOS Photo Booth live Effects selector grid and returns tile hitboxes.
 */
export function renderEffectsGrid(
  ctx,
  width,
  height,
  source,
  sw,
  sh,
  isMirrored,
  trackedFaces,
  timeSec,
  activeEffectId
) {
  ctx.fillStyle = "#18181a";
  ctx.fillRect(0, 0, width, height);

  const gutter = Math.max(2, Math.round(Math.min(width, height) * 0.006));
  const tileW = (width - gutter * 4) / 3;
  const tileH = (height - gutter * 4) / 3;
  const hitboxes = [];

  for (let idx = 0; idx < EFFECTS_LIST.length; idx++) {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const tx = gutter + col * (tileW + gutter);
    const ty = gutter + row * (tileH + gutter);
    const eff = EFFECTS_LIST[idx];

    renderEffectInRect(
      ctx,
      eff.id,
      source,
      sw,
      sh,
      tx,
      ty,
      tileW,
      tileH,
      isMirrored,
      trackedFaces,
      timeSec,
      width,
      height
    );

    // Subtle bottom gradient + macOS centered effect label
    const labelH = Math.max(18, Math.min(26, tileH * 0.22));
    const grad = ctx.createLinearGradient(0, ty + tileH - labelH * 1.4, 0, ty + tileH);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(0,0,0,0.68)");
    ctx.fillStyle = grad;
    ctx.fillRect(tx, ty + tileH - labelH * 1.4, tileW, labelH * 1.4);

    const fontSize = Math.max(9.5, Math.min(13, tileW * 0.092));
    ctx.save();
    ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = "rgba(0, 0, 0, 0.75)";
    ctx.fillText(eff.label, tx + tileW * 0.5, ty + tileH - 4);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(eff.label, tx + tileW * 0.5, ty + tileH - 5);
    ctx.restore();

    if (eff.id === activeEffectId) {
      ctx.save();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(2, gutter + 0.5);
      ctx.strokeRect(tx + 1, ty + 1, tileW - 2, tileH - 2);
      ctx.restore();
    }

    hitboxes.push({ id: eff.id, x: tx, y: ty, w: tileW, h: tileH });
  }

  return hitboxes;
}
