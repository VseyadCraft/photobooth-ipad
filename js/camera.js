/**
 * Camera stream management (hardened for iPadOS PWA & Stage Manager lifecycle),
 * Web Audio API shutter/countdown sound effects, Canvas video recorder, 4-up strip composer,
 * and stylized multi-face Demo Scene for offline/webcam-less testing.
 */

export async function startCameraStream(videoEl, facingMode = "user") {
  stopStream(videoEl);

  const attempts = [
    {
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1280 },
        height: { ideal: 960 },
      },
      audio: false,
    },
    { video: { facingMode }, audio: false },
    { video: true, audio: false },
  ];

  let stream = null;
  let lastErr = null;
  for (const constraints of attempts) {
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
      break;
    } catch (err) {
      lastErr = err;
      if (
        err?.name === "NotAllowedError" ||
        err?.name === "PermissionDeniedError" ||
        err?.name === "SecurityError"
      ) {
        throw err;
      }
    }
  }

  if (!stream) {
    throw lastErr || new Error("Не удалось запустить камеру");
  }

  videoEl.srcObject = stream;
  videoEl.muted = true;
  videoEl.playsInline = true;
  await videoEl.play().catch(() => {});
  return stream;
}

export function stopStream(videoEl) {
  const current = videoEl?.srcObject;
  if (current && typeof current.getTracks === "function") {
    current.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch (_) {}
    });
  }
  if (videoEl) {
    videoEl.srcObject = null;
  }
}

/**
 * Watches visibility/focus transitions so iPadOS Stage Manager / PWA backgrounding
 * never leaves the camera stuck on a frozen black frame.
 */
export function attachCameraLifecycleRecovery(videoEl, isEnabledFn, onRecover) {
  let checkTimer = null;

  const scheduleCheck = () => {
    if (!isEnabledFn() || document.visibilityState !== "visible") return;
    clearTimeout(checkTimer);

    const t0 = videoEl.currentTime;
    const stream = videoEl.srcObject;
    const tracks = stream?.getVideoTracks?.() || [];
    const hasDeadTrack = tracks.length === 0 || tracks.some((t) => t.readyState !== "live");

    if (hasDeadTrack || videoEl.readyState < 2) {
      onRecover();
      return;
    }

    checkTimer = setTimeout(() => {
      if (!isEnabledFn() || document.visibilityState !== "visible") return;
      if (videoEl.paused || videoEl.readyState < 2 || videoEl.currentTime === t0) {
        onRecover();
      }
    }, 850);
  };

  document.addEventListener("visibilitychange", scheduleCheck);
  window.addEventListener("pageshow", scheduleCheck);
  window.addEventListener("focus", scheduleCheck);

  return () => {
    clearTimeout(checkTimer);
    document.removeEventListener("visibilitychange", scheduleCheck);
    window.removeEventListener("pageshow", scheduleCheck);
    window.removeEventListener("focus", scheduleCheck);
  };
}

/**
 * Zero-asset Web Audio API synthesizer for authentic countdown beeps and shutter click.
 */
export class SoundEffects {
  constructor() {
    this.ctx = null;
  }

  unlock() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playBeep(isFinal = false) {
    const ctx = this.unlock();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(isFinal ? 1175 : 880, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (isFinal ? 0.14 : 0.085));

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (isFinal ? 0.15 : 0.095));
  }

  playShutter() {
    const ctx = this.unlock();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Two quick mechanical transients (curtain open + close)
    const offsets = [0, 0.055];
    offsets.forEach((offset, idx) => {
      const dur = 0.045;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const env = Math.exp((-i / len) * 6.5);
        data[i] = (Math.random() * 2 - 1) * env;
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(idx === 0 ? 2200 : 1600, now + offset);
      filter.Q.setValueAtTime(1.2, now + offset);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(idx === 0 ? 0.34 : 0.24, now + offset);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now + offset);
    });
  }
}

/**
 * Records stage canvas + optional microphone audio to MP4 (preferred on iPadOS) or WebM.
 */
export class StageVideoRecorder {
  constructor() {
    this.recorder = null;
    this.chunks = [];
    this.micStream = null;
    this.mimeType = "video/mp4";
  }

  static pickSupportedMimeType() {
    if (typeof MediaRecorder === "undefined") return "";
    const candidates = [
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/mp4",
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ];
    for (const mime of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(mime)) return mime;
      } catch (_) {}
    }
    return "";
  }

  async start(canvas) {
    if (typeof MediaRecorder === "undefined" || !canvas.captureStream) {
      throw new Error("Запись видео не поддерживается в этом браузере");
    }

    const stream = canvas.captureStream(30);
    // Attempt to include mic audio cleanly; keep video-only recording if mic denied
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        for (const track of this.micStream.getAudioTracks()) {
          stream.addTrack(track);
        }
      }
    } catch (_) {
      this.micStream = null;
    }

    const chosen = StageVideoRecorder.pickSupportedMimeType();
    this.mimeType = chosen || "video/mp4";
    this.chunks = [];

    try {
      this.recorder = chosen
        ? new MediaRecorder(stream, { mimeType: chosen })
        : new MediaRecorder(stream);
    } catch (_) {
      this.recorder = new MediaRecorder(stream);
      this.mimeType = this.recorder.mimeType || "video/mp4";
    }

    this.recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.chunks.push(ev.data);
      }
    };

    this.recorder.start(500);
  }

  stop() {
    return new Promise((resolve) => {
      if (!this.recorder) {
        resolve(null);
        return;
      }

      const rec = this.recorder;
      rec.onstop = () => {
        const finalType = rec.mimeType || this.mimeType || "video/mp4";
        const ext = finalType.includes("webm") ? "webm" : "mp4";
        const blob = new Blob(this.chunks, { type: finalType });
        this.cleanup();
        resolve({ blob, mimeType: finalType, ext });
      };

      try {
        rec.stop();
      } catch (_) {
        this.cleanup();
        resolve(null);
      }
    });
  }

  cleanup() {
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch (_) {}
      });
      this.micStream = null;
    }
    this.recorder = null;
    this.chunks = [];
  }
}

/**
 * Composes 4 snapshot canvases into a classic macOS Photo Booth 2x2 photo strip.
 */
export function composeFourUpStrip(frames) {
  return new Promise((resolve) => {
    const cellW = frames[0]?.width || 640;
    const cellH = frames[0]?.height || 480;
    const border = Math.max(10, Math.round(cellW * 0.022));

    const out = document.createElement("canvas");
    out.width = cellW * 2 + border * 3;
    out.height = cellH * 2 + border * 3;
    const ctx = out.getContext("2d");

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);

    const slots = [
      [border, border],
      [border * 2 + cellW, border],
      [border, border * 2 + cellH],
      [border * 2 + cellW, border * 2 + cellH],
    ];

    frames.slice(0, 4).forEach((frame, i) => {
      const [sx, sy] = slots[i];
      ctx.drawImage(frame, sx, sy, cellW, cellH);
    });

    out.toBlob((blob) => resolve({ blob, canvas: out }), "image/jpeg", 0.93);
  });
}

/**
 * Stylized studio demo scene with two gently moving portraits and exact MediaPipe-compatible
 * normalized face landmarks so Love Struck / Dizzy / Effects can be verified without a physical webcam.
 */
export function createDemoScene() {
  const width = 960;
  const height = 720;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  function drawStylizedPerson(cx, cy, faceW, roll, hairColor, shirtColor, skinColor, smile) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(roll);

    // Shoulders & top
    ctx.fillStyle = shirtColor;
    ctx.beginPath();
    ctx.ellipse(0, faceW * 1.38, faceW * 1.15, faceW * 0.85, 0, Math.PI, 0, false);
    ctx.closePath();
    ctx.fill();

    // Back hair volume
    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.ellipse(0, faceW * 0.16, faceW * 0.72, faceW * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();

    // Neck
    ctx.fillStyle = skinColor;
    ctx.fillRect(-faceW * 0.2, faceW * 0.42, faceW * 0.4, faceW * 0.44);

    // Face oval
    const faceGrad = ctx.createRadialGradient(-faceW * 0.12, -faceW * 0.12, faceW * 0.1, 0, 0, faceW * 0.65);
    faceGrad.addColorStop(0, skinColor);
    faceGrad.addColorStop(1, "#cfa07e");
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, faceW * 0.50, faceW * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft blush cheeks
    ctx.fillStyle = "rgba(244, 110, 140, 0.22)";
    ctx.beginPath();
    ctx.ellipse(-faceW * 0.26, faceW * 0.12, faceW * 0.12, faceW * 0.07, 0, 0, Math.PI * 2);
    ctx.ellipse(faceW * 0.26, faceW * 0.12, faceW * 0.12, faceW * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();

    // Front bangs / hairline framing forehead
    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.ellipse(-faceW * 0.22, -faceW * 0.44, faceW * 0.34, faceW * 0.24, -0.35, 0, Math.PI * 2);
    ctx.ellipse(faceW * 0.22, -faceW * 0.44, faceW * 0.34, faceW * 0.24, 0.35, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    const eyeY = -faceW * 0.05;
    const eyeX = faceW * 0.21;
    ctx.fillStyle = "#261b18";
    ctx.beginPath();
    ctx.ellipse(-eyeX, eyeY, faceW * 0.06, faceW * 0.045, 0, 0, Math.PI * 2);
    ctx.ellipse(eyeX, eyeY, faceW * 0.06, faceW * 0.045, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eye catchlights
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(-eyeX - faceW * 0.015, eyeY - faceW * 0.015, faceW * 0.016, 0, Math.PI * 2);
    ctx.arc(eyeX - faceW * 0.015, eyeY - faceW * 0.015, faceW * 0.016, 0, Math.PI * 2);
    ctx.fill();

    // Eyebrows
    ctx.strokeStyle = hairColor;
    ctx.lineWidth = Math.max(2, faceW * 0.032);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-eyeX - faceW * 0.09, eyeY - faceW * 0.11);
    ctx.quadraticCurveTo(-eyeX, eyeY - faceW * 0.15, -eyeX + faceW * 0.08, eyeY - faceW * 0.10);
    ctx.moveTo(eyeX - faceW * 0.08, eyeY - faceW * 0.10);
    ctx.quadraticCurveTo(eyeX, eyeY - faceW * 0.15, eyeX + faceW * 0.09, eyeY - faceW * 0.11);
    ctx.stroke();

    // Nose hint
    ctx.strokeStyle = "rgba(130, 75, 55, 0.35)";
    ctx.lineWidth = Math.max(1.5, faceW * 0.02);
    ctx.beginPath();
    ctx.moveTo(0, faceW * 0.01);
    ctx.quadraticCurveTo(faceW * 0.04, faceW * 0.14, -faceW * 0.02, faceW * 0.18);
    ctx.stroke();

    // Smile
    ctx.strokeStyle = "#b8505e";
    ctx.lineWidth = Math.max(2, faceW * 0.028);
    ctx.beginPath();
    ctx.arc(0, faceW * 0.25, faceW * 0.16, 0.18 * Math.PI, (0.82 - smile * 0.05) * Math.PI);
    ctx.stroke();

    ctx.restore();
  }

  function buildLandmarks(cx, cy, faceW, roll) {
    const lm = new Array(468);
    for (let i = 0; i < 468; i++) {
      lm[i] = { x: cx / width, y: cy / height, z: 0 };
    }
    const cosR = Math.cos(roll);
    const sinR = Math.sin(roll);
    const setLocal = (idx, lx, ly) => {
      const px = cx + lx * cosR - ly * sinR;
      const py = cy + lx * sinR + ly * cosR;
      lm[idx] = { x: px / width, y: py / height, z: 0 };
    };
    setLocal(10, 0, -faceW * 0.56);
    setLocal(33, -faceW * 0.22, -faceW * 0.05);
    setLocal(263, faceW * 0.22, -faceW * 0.05);
    setLocal(234, -faceW * 0.5, 0);
    setLocal(454, faceW * 0.5, 0);
    return lm;
  }

  function render(timeSec) {
    // Bright pastel indoor studio scene inspired by user's MacBook Photo Booth screenshot
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, "#f2eee9");
    bg.addColorStop(1, "#dfd8cf");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle red grid window frame in background
    ctx.save();
    ctx.fillStyle = "#f9f8f6";
    ctx.strokeStyle = "#b42830";
    ctx.lineWidth = 10;
    ctx.fillRect(140, 48, 360, 270);
    ctx.strokeRect(140, 48, 360, 270);
    ctx.lineWidth = 5;
    for (let x = 230; x < 500; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x, 48);
      ctx.lineTo(x, 318);
      ctx.stroke();
    }
    for (let y = 138; y < 318; y += 90) {
      ctx.beginPath();
      ctx.moveTo(140, y);
      ctx.lineTo(500, y);
      ctx.stroke();
    }
    ctx.restore();

    // Window blinds on right side
    ctx.save();
    ctx.fillStyle = "#e6eaed";
    ctx.fillRect(580, 40, 340, 420);
    ctx.strokeStyle = "rgba(120, 130, 140, 0.35)";
    ctx.lineWidth = 2;
    for (let y = 52; y < 455; y += 16) {
      ctx.beginPath();
      ctx.moveTo(580, y);
      ctx.lineTo(920, y);
      ctx.stroke();
    }
    ctx.restore();

    // Person 1 (left) and Person 2 (foreground right)
    const p1x = 290 + Math.sin(timeSec * 0.8) * 14;
    const p1y = 395 + Math.cos(timeSec * 1.1) * 7;
    const p1w = 185;
    const p1r = Math.sin(timeSec * 0.7) * 0.05;

    const p2x = 635 + Math.cos(timeSec * 0.9) * 18;
    const p2y = 435 + Math.sin(timeSec * 1.2) * 9;
    const p2w = 225;
    const p2r = Math.sin(timeSec * 0.85 + 0.7) * 0.07;

    drawStylizedPerson(p1x, p1y, p1w, p1r, "#231a18", "#c2a898", "#ebbfa2", 0.2);
    drawStylizedPerson(p2x, p2y, p2w, p2r, "#1b1615", "#5f8c54", "#f3cbb0", 0.6);

    return [
      buildLandmarks(p1x, p1y, p1w, p1r),
      buildLandmarks(p2x, p2y, p2w, p2r),
    ];
  }

  return { canvas, width, height, render };
}
