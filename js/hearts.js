/**
 * Love Struck & Dizzy heart/star crown particle engine with 1-Euro temporal smoothing.
 * Renders glossy hot-pink foreground hearts and soft dreamy bokeh back-orbit hearts
 * without relying on Canvas2D `ctx.filter` (for 60 FPS compatibility across all iPadOS versions).
 */

const HEART_SIZE_PATTERN = [1.05, 0.62, 0.84, 1.12, 0.78, 0.66, 0.92];
const STAR_SIZE_PATTERN = [1.0, 0.68, 0.9, 1.08, 0.74, 0.86];

function createCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Plump macOS Photo Booth heart vector path centered around (cx, cy).
 */
function traceHeartPath(ctx, cx, cy, width, height) {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const topDipY = cy - hh * 0.44;
  const bottomY = cy + hh * 0.96;

  ctx.beginPath();
  ctx.moveTo(cx, bottomY);
  ctx.bezierCurveTo(
    cx - hw * 0.45,
    cy + hh * 0.54,
    cx - hw * 1.02,
    cy + hh * 0.14,
    cx - hw * 1.0,
    cy - hh * 0.28
  );
  ctx.bezierCurveTo(
    cx - hw * 0.98,
    cy - hh * 0.94,
    cx - hw * 0.18,
    cy - hh * 0.98,
    cx,
    topDipY
  );
  ctx.bezierCurveTo(
    cx + hw * 0.18,
    cy - hh * 0.98,
    cx + hw * 0.98,
    cy - hh * 0.94,
    cx + hw * 1.0,
    cy - hh * 0.28
  );
  ctx.bezierCurveTo(
    cx + hw * 1.02,
    cy + hh * 0.14,
    cx + hw * 0.45,
    cy + hh * 0.54,
    cx,
    bottomY
  );
  ctx.closePath();
}

function traceStarPath(ctx, cx, cy, outerR, innerR, points = 5) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + (i * Math.PI) / points;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function buildSprites() {
  const W = 160;
  const H = 152;
  const cx = W * 0.5;
  const cy = H * 0.48;
  const baseW = 112;
  const baseH = 104;

  // 1. Sharp foreground glossy hot-pink heart (matches Photo Booth largeHeart/mediumHeart)
  const heartSharp = createCanvas(W, H);
  {
    const ctx = heartSharp.getContext("2d");
    ctx.save();
    ctx.shadowColor = "rgba(35, 0, 15, 0.28)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;

    traceHeartPath(ctx, cx, cy, baseW, baseH);
    const grad = ctx.createLinearGradient(cx, cy - baseH * 0.5, cx, cy + baseH * 0.55);
    grad.addColorStop(0.0, "#ff4c9c");
    grad.addColorStop(0.52, "#f2267d");
    grad.addColorStop(1.0, "#cf1055");
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();

    // Soft specular sheen on upper lobes
    ctx.save();
    traceHeartPath(ctx, cx, cy, baseW, baseH);
    ctx.clip();
    const sheen = ctx.createRadialGradient(
      cx - baseW * 0.18,
      cy - baseH * 0.26,
      2,
      cx - baseW * 0.14,
      cy - baseH * 0.18,
      baseW * 0.46
    );
    sheen.addColorStop(0.0, "rgba(255, 205, 228, 0.42)");
    sheen.addColorStop(1.0, "rgba(255, 205, 228, 0.0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // 2. Mid-transition softened heart
  const heartMid = createCanvas(W, H);
  {
    const ctx = heartMid.getContext("2d");
    const passes = [
      { scale: 1.09, alpha: 0.14, color: "#ff6fb2" },
      { scale: 1.04, alpha: 0.24, color: "#ff5aa6" },
      { scale: 1.0, alpha: 0.78, color: null },
    ];
    for (const p of passes) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      traceHeartPath(ctx, cx, cy, baseW * p.scale, baseH * p.scale);
      if (p.color) {
        ctx.fillStyle = p.color;
      } else {
        const g = ctx.createLinearGradient(cx, cy - baseH * 0.5, cx, cy + baseH * 0.55);
        g.addColorStop(0.0, "#ff5ca8");
        g.addColorStop(1.0, "#df1c6a");
        ctx.fillStyle = g;
      }
      ctx.fill();
      ctx.restore();
    }
  }

  // 3. Soft dreamy bokeh heart for back half of the head orbit
  const heartSoftBack = createCanvas(W, H);
  {
    const ctx = heartSoftBack.getContext("2d");
    const layers = [
      { scale: 1.24, alpha: 0.08, color: "#ff8cc2" },
      { scale: 1.16, alpha: 0.13, color: "#ff7ab8" },
      { scale: 1.08, alpha: 0.20, color: "#ff68ad" },
      { scale: 1.01, alpha: 0.28, color: "#ff5aa6" },
      { scale: 0.92, alpha: 0.34, color: "#ff489a" },
    ];
    for (const layer of layers) {
      ctx.save();
      ctx.globalAlpha = layer.alpha;
      traceHeartPath(ctx, cx, cy, baseW * layer.scale, baseH * layer.scale);
      ctx.fillStyle = layer.color;
      ctx.fill();
      ctx.restore();
    }
  }

  // 4. Glossy golden 5-point stars for Dizzy effect
  const starSharp = createCanvas(W, H);
  {
    const ctx = starSharp.getContext("2d");
    ctx.save();
    ctx.shadowColor = "rgba(80, 45, 0, 0.32)";
    ctx.shadowBlur = 9;
    ctx.shadowOffsetY = 3;
    traceStarPath(ctx, cx, cy, 52, 22);
    const g = ctx.createLinearGradient(cx, cy - 52, cx, cy + 52);
    g.addColorStop(0.0, "#fff59e");
    g.addColorStop(0.45, "#ffd43b");
    g.addColorStop(1.0, "#f08c00");
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
  }

  const starSoftBack = createCanvas(W, H);
  {
    const ctx = starSoftBack.getContext("2d");
    const layers = [
      { r: 60, ir: 26, alpha: 0.14, color: "#ffe885" },
      { r: 54, ir: 23, alpha: 0.24, color: "#ffda47" },
      { r: 48, ir: 20, alpha: 0.36, color: "#ffc928" },
    ];
    for (const layer of layers) {
      ctx.save();
      ctx.globalAlpha = layer.alpha;
      traceStarPath(ctx, cx, cy, layer.r, layer.ir);
      ctx.fillStyle = layer.color;
      ctx.fill();
      ctx.restore();
    }
  }

  return { heartSharp, heartMid, heartSoftBack, starSharp, starSoftBack };
}

let cachedSprites = null;
function getSprites() {
  if (!cachedSprites) {
    cachedSprites = buildSprites();
  }
  return cachedSprites;
}

class LowPassFilter {
  constructor(alpha) {
    this.alpha = alpha;
    this.initialized = false;
    this.s = 0;
  }

  filter(value, alpha = this.alpha) {
    if (!this.initialized) {
      this.s = value;
      this.initialized = true;
      return value;
    }
    this.s = alpha * value + (1 - alpha) * this.s;
    return this.s;
  }
}

/**
 * 1-Euro low-latency adaptive jitter filter for head pose coordinates.
 */
class OneEuroFilter {
  constructor(minCutoff = 1.8, beta = 0.015, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xFilter = new LowPassFilter(1.0);
    this.dxFilter = new LowPassFilter(1.0);
    this.lastTimeSec = null;
  }

  static alpha(cutoff, dt) {
    const r = 2 * Math.PI * cutoff * dt;
    return r / (r + 1);
  }

  filter(value, timeSec) {
    if (this.lastTimeSec === null) {
      this.lastTimeSec = timeSec;
      this.dxFilter.filter(0, 1.0);
      return this.xFilter.filter(value, 1.0);
    }

    const dt = Math.max(1 / 240, Math.min(0.25, timeSec - this.lastTimeSec));
    this.lastTimeSec = timeSec;

    const prevX = this.xFilter.initialized ? this.xFilter.s : value;
    const dx = (value - prevX) / dt;
    const edx = this.dxFilter.filter(dx, OneEuroFilter.alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.xFilter.filter(value, OneEuroFilter.alpha(cutoff, dt));
  }
}

function createHeartSeeds(count, sizePattern) {
  const sprites = [];
  for (let i = 0; i < count; i++) {
    sprites.push({
      index: i,
      phaseOffset: (i / count) * Math.PI * 2 + ((i % 2) * 0.14 - 0.07),
      sizeMult: sizePattern[i % sizePattern.length],
      rotPhase: i * 1.37,
      bobSeed: i * 2.11,
    });
  }
  return sprites;
}

class TrackedFace {
  constructor(id, obs, nowMs) {
    const timeSec = nowMs * 0.001;
    this.id = id;
    this.crownXFilter = new OneEuroFilter(1.8, 0.015, 1.0);
    this.crownYFilter = new OneEuroFilter(1.8, 0.015, 1.0);
    this.widthFilter = new OneEuroFilter(1.6, 0.01, 1.0);
    this.rollFilter = new OneEuroFilter(1.8, 0.015, 1.0);

    this.crownX = this.crownXFilter.filter(obs.crownX, timeSec);
    this.crownY = this.crownYFilter.filter(obs.crownY, timeSec);
    this.faceWidth = this.widthFilter.filter(obs.faceWidth, timeSec);
    this.roll = this.rollFilter.filter(obs.roll, timeSec);

    this.rawRoll = obs.roll;
    this.lastSeenMs = nowMs;
    this.firstSeenMs = nowMs;
    this.fadeAlpha = 0.05;

    this.baseAngle = (id % 3) * 0.85;
    this.hearts = createHeartSeeds(7, HEART_SIZE_PATTERN);
    this.stars = createHeartSeeds(6, STAR_SIZE_PATTERN);
  }

  update(obs, nowMs) {
    const timeSec = nowMs * 0.001;
    // Unwrap roll angle relative to previous sample to avoid +-PI discontinuity
    let deltaRoll = obs.roll - this.rawRoll;
    while (deltaRoll > Math.PI) deltaRoll -= Math.PI * 2;
    while (deltaRoll < -Math.PI) deltaRoll += Math.PI * 2;
    this.rawRoll += deltaRoll;

    this.crownX = this.crownXFilter.filter(obs.crownX, timeSec);
    this.crownY = this.crownYFilter.filter(obs.crownY, timeSec);
    this.faceWidth = this.widthFilter.filter(obs.faceWidth, timeSec);
    this.roll = this.rollFilter.filter(this.rawRoll, timeSec);
    this.lastSeenMs = nowMs;
  }
}

/**
 * Extracts mirror-safe crown anchor and head roll from MediaPipe 468/478 face landmarks.
 */
export function extractFacePose(landmarks, coverTransform, isMirrored) {
  if (!landmarks || landmarks.length < 455) return null;

  const { offsetX, offsetY, drawW, drawH } = coverTransform;
  const pt = (idx) => {
    const lm = landmarks[idx];
    const nx = isMirrored ? 1 - lm.x : lm.x;
    return {
      x: offsetX + nx * drawW,
      y: offsetY + lm.y * drawH,
    };
  };

  const screenLeftEye = isMirrored ? pt(263) : pt(33);
  const screenRightEye = isMirrored ? pt(33) : pt(263);

  const roll = Math.atan2(
    screenRightEye.y - screenLeftEye.y,
    screenRightEye.x - screenLeftEye.x
  );
  const eyeDist = Math.hypot(
    screenRightEye.x - screenLeftEye.x,
    screenRightEye.y - screenLeftEye.y
  );

  const leftTemple = pt(234);
  const rightTemple = pt(454);
  const templeDist = Math.hypot(
    rightTemple.x - leftTemple.x,
    rightTemple.y - leftTemple.y
  );
  const faceWidth = Math.max(templeDist, eyeDist * 1.62);

  // Upward head vector in screen space (y points downward in canvas coordinates)
  const upX = Math.sin(roll);
  const upY = -Math.cos(roll);

  const forehead = pt(10);
  const crownX = forehead.x + upX * (faceWidth * 0.05);
  const crownY = forehead.y + upY * (faceWidth * 0.05);

  return { crownX, crownY, faceWidth, roll };
}

/**
 * Tracks up to 4 faces across frames with nearest-neighbor matching and smooth fade-in/out.
 */
export class MultiFaceTracker {
  constructor(maxFaces = 4) {
    this.maxFaces = maxFaces;
    this.faces = [];
    this.nextId = 1;
  }

  reset() {
    this.faces = [];
  }

  update(observations, nowMs) {
    const usedFaces = new Set();
    const matchedObs = new Set();

    // Greedy nearest-neighbor association within 0.85 * faceWidth
    const pairs = [];
    for (let oi = 0; oi < observations.length; oi++) {
      const obs = observations[oi];
      for (let fi = 0; fi < this.faces.length; fi++) {
        const face = this.faces[fi];
        const dist = Math.hypot(obs.crownX - face.crownX, obs.crownY - face.crownY);
        const gate = Math.max(obs.faceWidth, face.faceWidth) * 0.85;
        if (dist <= gate) {
          pairs.push({ oi, fi, dist });
        }
      }
    }
    pairs.sort((a, b) => a.dist - b.dist);

    for (const pair of pairs) {
      if (matchedObs.has(pair.oi) || usedFaces.has(pair.fi)) continue;
      matchedObs.add(pair.oi);
      usedFaces.add(pair.fi);
      this.faces[pair.fi].update(observations[pair.oi], nowMs);
    }

    // Create new tracks for unmatched observations
    for (let oi = 0; oi < observations.length; oi++) {
      if (matchedObs.has(oi)) continue;
      if (this.faces.length >= this.maxFaces) break;
      this.faces.push(new TrackedFace(this.nextId++, observations[oi], nowMs));
    }

    // Update fade alphas (180ms fade-in, 360ms grace fade-out) and prune stale tracks
    const alive = [];
    for (const face of this.faces) {
      const unseenMs = nowMs - face.lastSeenMs;
      if (unseenMs <= 16) {
        const ageMs = nowMs - face.firstSeenMs;
        face.fadeAlpha = Math.min(1, Math.max(face.fadeAlpha, ageMs / 180));
        alive.push(face);
      } else if (unseenMs < 360) {
        face.fadeAlpha = Math.max(0, 1 - unseenMs / 360);
        alive.push(face);
      }
    }
    this.faces = alive;
    return this.faces;
  }
}

function drawSpriteCentered(ctx, sprite, x, y, size, tilt, alpha) {
  if (alpha <= 0.01 || size <= 1) return;
  const aspect = sprite.height / sprite.width;
  const w = size;
  const h = size * aspect;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.drawImage(sprite, -w * 0.5, -h * 0.5, w, h);
  ctx.restore();
}

/**
 * Renders the authentic macOS Photo Booth Love Struck 3D orbiting pink hearts crown.
 */
export function renderLoveStruck(ctx, trackedFaces, timeSec) {
  if (!trackedFaces || trackedFaces.length === 0) return;
  const { heartSharp, heartMid, heartSoftBack } = getSprites();

  for (const face of trackedFaces) {
    const fw = face.faceWidth;
    const rx = fw * 0.66;
    const ry = fw * 0.16;
    const cosR = Math.cos(face.roll);
    const sinR = Math.sin(face.roll);
    const items = [];

    for (const h of face.hearts) {
      const theta = face.baseAngle + timeSec * 0.88 + h.phaseOffset;
      const depth = Math.sin(theta); // +1 front forehead, -1 back behind crown
      const xLocal = Math.cos(theta) * rx;
      const bob = Math.sin(timeSec * 2.1 + h.bobSeed) * (fw * 0.032);
      const backLift = depth < 0 ? -depth * fw * 0.16 : 0;
      const yLocal = depth * ry + bob - backLift;

      const x = face.crownX + xLocal * cosR - yLocal * sinR;
      const y = face.crownY + xLocal * sinR + yLocal * cosR;
      const tilt =
        face.roll +
        Math.sin(timeSec * 1.85 + h.rotPhase) * 0.2 -
        Math.cos(theta) * 0.16;

      items.push({ depth, x, y, tilt, h });
    }

    // Painter's sort: back hearts first, front crisp hearts last
    items.sort((a, b) => a.depth - b.depth);

    for (const item of items) {
      const { depth, x, y, tilt, h } = item;
      if (depth >= 0) {
        const size = fw * 0.22 * h.sizeMult * (0.9 + 0.14 * depth);
        const alpha = (0.88 + 0.12 * depth) * face.fadeAlpha;
        if (depth < 0.18) {
          const t = depth / 0.18;
          drawSpriteCentered(ctx, heartMid, x, y, size, tilt, alpha * (1 - t));
          drawSpriteCentered(ctx, heartSharp, x, y, size, tilt, alpha * t);
        } else {
          drawSpriteCentered(ctx, heartSharp, x, y, size, tilt, alpha);
        }
      } else {
        const size = fw * 0.24 * h.sizeMult * (1.02 - 0.16 * depth);
        const alpha = (0.24 + 0.36 * (1 + depth)) * face.fadeAlpha;
        if (depth > -0.2) {
          const t = (depth + 0.2) / 0.2;
          drawSpriteCentered(ctx, heartSoftBack, x, y, size, tilt, alpha * (1 - t));
          drawSpriteCentered(ctx, heartMid, x, y, size, tilt, alpha * t);
        } else {
          drawSpriteCentered(ctx, heartSoftBack, x, y, size, tilt, alpha);
        }
      }
    }
  }
}

/**
 * Companion macOS Photo Booth Dizzy effect (orbiting golden stars around crown).
 */
export function renderDizzy(ctx, trackedFaces, timeSec) {
  if (!trackedFaces || trackedFaces.length === 0) return;
  const { starSharp, starSoftBack } = getSprites();

  for (const face of trackedFaces) {
    const fw = face.faceWidth;
    const rx = fw * 0.62;
    const ry = fw * 0.15;
    const cosR = Math.cos(face.roll);
    const sinR = Math.sin(face.roll);
    const items = [];

    for (const s of face.stars) {
      const theta = face.baseAngle + timeSec * 1.45 + s.phaseOffset;
      const depth = Math.sin(theta);
      const xLocal = Math.cos(theta) * rx;
      const yLocal = depth * ry - fw * 0.08 + Math.sin(timeSec * 3.1 + s.bobSeed) * (fw * 0.024);

      const x = face.crownX + xLocal * cosR - yLocal * sinR;
      const y = face.crownY + xLocal * sinR + yLocal * cosR;
      const tilt = face.roll + timeSec * 1.6 + s.rotPhase;

      items.push({ depth, x, y, tilt, s });
    }

    items.sort((a, b) => a.depth - b.depth);

    for (const item of items) {
      const { depth, x, y, tilt, s } = item;
      const sprite = depth >= -0.05 ? starSharp : starSoftBack;
      const size = fw * 0.20 * s.sizeMult * (0.9 + 0.12 * depth);
      const alpha = (depth >= 0 ? 0.92 : 0.35 + 0.4 * (1 + depth)) * face.fadeAlpha;
      drawSpriteCentered(ctx, sprite, x, y, size, tilt, alpha);
    }
  }
}
