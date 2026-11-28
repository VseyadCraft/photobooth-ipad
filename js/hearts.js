/**
 * Love Struck & Dizzy heart/star crown particle engine with 1-Euro temporal smoothing.
 * Renders soft translucent candy-pink blooming crown hearts (appear -> float -> expand -> dissolve)
 * without relying on Canvas2D `ctx.filter` (for 60 FPS compatibility across all iPadOS versions).
 */

const STAR_SIZE_PATTERN = [1.0, 0.68, 0.9, 1.08, 0.74, 0.86];

function createCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function hashFloat(a, b, c) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Gracefully rounded plump heart silhouette (width/height ~ 1.05, ~22% upper cleft).
 */
function traceHeartPath(ctx, cx, cy, width, height) {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const topDipY = cy - hh * 0.48;
  const bottomY = cy + hh * 0.94;

  ctx.beginPath();
  ctx.moveTo(cx, bottomY);
  ctx.bezierCurveTo(
    cx - hw * 0.42,
    cy + hh * 0.54,
    cx - hw * 1.02,
    cy + hh * 0.14,
    cx - hw * 0.98,
    cy - hh * 0.30
  );
  ctx.bezierCurveTo(
    cx - hw * 0.94,
    cy - hh * 0.96,
    cx - hw * 0.18,
    cy - hh * 0.98,
    cx,
    topDipY
  );
  ctx.bezierCurveTo(
    cx + hw * 0.18,
    cy - hh * 0.98,
    cx + hw * 0.94,
    cy - hh * 0.96,
    cx + hw * 0.98,
    cy - hh * 0.30
  );
  ctx.bezierCurveTo(
    cx + hw * 1.02,
    cy + hh * 0.14,
    cx + hw * 0.42,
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
  const cy = H * 0.49;
  const baseW = 114;
  const baseH = 108;

  // 1. Vivid candy-pink newborn heart (zero dark drop shadow)
  const heartVivid = createCanvas(W, H);
  {
    const ctx = heartVivid.getContext("2d");
    traceHeartPath(ctx, cx, cy, baseW, baseH);
    const grad = ctx.createLinearGradient(cx, cy - baseH * 0.5, cx, cy + baseH * 0.52);
    grad.addColorStop(0.0, "#ff4fa3");
    grad.addColorStop(0.52, "#eb2480");
    grad.addColorStop(1.0, "#d4176e");
    ctx.fillStyle = grad;
    ctx.fill();

    // Delicate inner velvet sheen on upper lobes
    ctx.save();
    traceHeartPath(ctx, cx, cy, baseW, baseH);
    ctx.clip();
    const sheen = ctx.createRadialGradient(
      cx - baseW * 0.16,
      cy - baseH * 0.24,
      2,
      cx - baseW * 0.12,
      cy - baseH * 0.16,
      baseW * 0.48
    );
    sheen.addColorStop(0.0, "rgba(255, 210, 232, 0.22)");
    sheen.addColorStop(1.0, "rgba(255, 210, 232, 0.0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // 2. Silky translucent rose-pink mature heart (zero dark shadow, delicate 2-pass edge feather)
  const heartSoft = createCanvas(W, H);
  {
    const ctx = heartSoft.getContext("2d");

    // Soft outer petal feather
    ctx.save();
    ctx.globalAlpha = 0.24;
    traceHeartPath(ctx, cx, cy, baseW * 1.03, baseH * 1.03);
    ctx.fillStyle = "#ff74b8";
    ctx.fill();
    ctx.restore();

    // Clean translucent gradient body
    ctx.save();
    ctx.globalAlpha = 0.92;
    traceHeartPath(ctx, cx, cy, baseW, baseH);
    const grad = ctx.createLinearGradient(cx, cy - baseH * 0.5, cx, cy + baseH * 0.52);
    grad.addColorStop(0.0, "#ff64b0");
    grad.addColorStop(0.55, "#ef3c92");
    grad.addColorStop(1.0, "#df277d");
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  }

  // 3. Glossy golden 5-point stars for Dizzy effect
  const starSharp = createCanvas(W, H);
  {
    const ctx = starSharp.getContext("2d");
    ctx.save();
    ctx.shadowColor = "rgba(80, 45, 0, 0.28)";
    ctx.shadowBlur = 8;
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

  return { heartVivid, heartSoft, starSharp, starSoftBack };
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

function createHeartParticles(count = 10) {
  const list = [];
  for (let i = 0; i < count; i++) {
    list.push({
      index: i,
      offsetSec: i / count,
      duration: 2.6 + (i % 4) * 0.28,
      sizeJitter: 0.88 + ((i * 7) % 5) * 0.065,
      rotSeed: i * 1.43,
      swaySeed: i * 2.17,
      slotSeed: i * 3.11,
    });
  }
  return list;
}

function createStarSeeds(count, sizePattern) {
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
    this.timeOffset = (id % 5) * 0.47;
    this.heartParticles = createHeartParticles(10);
    this.stars = createStarSeeds(6, STAR_SIZE_PATTERN);
  }

  update(obs, nowMs) {
    const timeSec = nowMs * 0.001;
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

    for (let oi = 0; oi < observations.length; oi++) {
      if (matchedObs.has(oi)) continue;
      if (this.faces.length >= this.maxFaces) break;
      this.faces.push(new TrackedFace(this.nextId++, observations[oi], nowMs));
    }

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
 * Renders the blooming translucent candy-pink heart crown:
 * small crisp pink hearts spawn along the crown arch, float upward & outward,
 * expand into large overlapping translucent rose-pink hearts, and smoothly dissolve.
 */
export function renderLoveStruck(ctx, trackedFaces, timeSec) {
  if (!trackedFaces || trackedFaces.length === 0) return;
  const { heartVivid, heartSoft } = getSprites();

  for (const face of trackedFaces) {
    const fw = face.faceWidth;
    const cosR = Math.cos(face.roll);
    const sinR = Math.sin(face.roll);
    const count = face.heartParticles.length;
    const items = [];

    for (const p of face.heartParticles) {
      const elapsed = timeSec + face.timeOffset + p.offsetSec * p.duration;
      const cycle = Math.floor(elapsed / p.duration);
      const life = elapsed / p.duration - cycle;

      const baseU = ((p.index + 0.5) / count) * 2 - 1;
      const shift = (hashFloat(face.id, p.index, cycle) * 2 - 1) * 0.16;
      const u = Math.max(-1.02, Math.min(1.02, baseU + shift));

      // Parabolic crown arch sitting over the head, drifting gently upward & outward
      const spawnX = u * fw * 0.78;
      const spawnY = u * u * fw * 0.36 - fw * 0.08;
      const xLocal =
        spawnX +
        u * fw * 0.14 * life +
        Math.sin(life * Math.PI * 1.4 + p.swaySeed) * fw * 0.035;
      const yLocal = spawnY - fw * 0.32 * Math.pow(life, 0.85);

      const x = face.crownX + xLocal * cosR - yLocal * sinR;
      const y = face.crownY + xLocal * sinR + yLocal * cosR;

      const pop = smoothstep(0.0, 0.14, life);
      const size =
        fw *
        (0.13 + 0.31 * Math.pow(life, 0.8)) *
        p.sizeJitter *
        (0.35 + 0.65 * pop);

      const alpha =
        (life < 0.14
          ? pop * 0.92
          : 0.92 * Math.pow(1 - (life - 0.14) / 0.86, 1.28)) * face.fadeAlpha;

      const tilt =
        face.roll + u * 0.32 + Math.sin(life * 2.2 + p.rotSeed) * 0.12;

      items.push({ life, x, y, size, alpha, tilt });
    }

    // Painter's sort: large fading pale-pink mature hearts behind, crisp small vivid hearts in front
    items.sort((a, b) => b.life - a.life);

    for (const item of items) {
      const { life, x, y, size, alpha, tilt } = item;
      if (alpha <= 0.01) continue;
      if (life < 0.25) {
        drawSpriteCentered(ctx, heartVivid, x, y, size, tilt, alpha);
      } else if (life > 0.45) {
        drawSpriteCentered(ctx, heartSoft, x, y, size, tilt, alpha);
      } else {
        const t = (life - 0.25) / 0.2;
        drawSpriteCentered(ctx, heartVivid, x, y, size, tilt, alpha * (1 - t));
        drawSpriteCentered(ctx, heartSoft, x, y, size, tilt, alpha * t);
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
      const yLocal =
        depth * ry -
        fw * 0.08 +
        Math.sin(timeSec * 3.1 + s.bobSeed) * (fw * 0.024);

      const x = face.crownX + xLocal * cosR - yLocal * sinR;
      const y = face.crownY + xLocal * sinR + yLocal * cosR;
      const tilt = face.roll + timeSec * 1.6 + s.rotPhase;

      items.push({ depth, x, y, tilt, s });
    }

    items.sort((a, b) => a.depth - b.depth);

    for (const item of items) {
      const { depth, x, y, tilt, s } = item;
      const sprite = depth >= -0.05 ? starSharp : starSoftBack;
      const size = fw * 0.2 * s.sizeMult * (0.9 + 0.12 * depth);
      const alpha =
        (depth >= 0 ? 0.92 : 0.35 + 0.4 * (1 + depth)) * face.fadeAlpha;
      drawSpriteCentered(ctx, sprite, x, y, size, tilt, alpha);
    }
  }
}
