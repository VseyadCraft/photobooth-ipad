import { FaceTracker } from "./tracker.js";
import { MultiFaceTracker, extractFacePose } from "./hearts.js";
import {
  computeCoverTransform,
  renderEffectInRect,
  renderEffectsGrid,
} from "./effects.js";
import {
  startCameraStream,
  stopStream,
  attachCameraLifecycleRecovery,
  SoundEffects,
  StageVideoRecorder,
  composeFourUpStrip,
  createDemoScene,
} from "./camera.js";
import {
  listCaptures,
  saveCapture,
  deleteCapture,
  createThumbnailDataUrl,
  shareOrDownloadCapture,
} from "./storage.js";

const appEl = document.getElementById("app");
const videoEl = document.getElementById("camera-video");
const canvasEl = document.getElementById("stage-canvas");
const ctx = canvasEl.getContext("2d", { alpha: false });

const statusPillEl = document.getElementById("status-pill");
const statusTextEl = document.getElementById("status-text");
const recPillEl = document.getElementById("rec-pill");
const recTimeEl = document.getElementById("rec-time");
const countdownOverlayEl = document.getElementById("countdown-overlay");
const countdownNumEl = document.getElementById("countdown-num");
const flashOverlayEl = document.getElementById("flash-overlay");
const filmstripEl = document.getElementById("filmstrip");

const cameraOverlayEl = document.getElementById("camera-overlay");
const cameraOverlayTitleEl = document.getElementById("camera-overlay-title");
const cameraOverlayDescEl = document.getElementById("camera-overlay-desc");
const btnRetryCam = document.getElementById("btn-retry-cam");
const btnDemoMode = document.getElementById("btn-demo-mode");

const btnTimer = document.getElementById("btn-timer");
const timerBadgeEl = document.getElementById("timer-badge");
const btnMirror = document.getElementById("btn-mirror");
const btnFlip = document.getElementById("btn-flip");
const btnHelp = document.getElementById("btn-help");

const tlClose = document.getElementById("tl-close");
const tlMin = document.getElementById("tl-min");
const tlZoom = document.getElementById("tl-zoom");

const modeButtons = Array.from(document.querySelectorAll("#mode-switch .seg-btn"));
const shutterBtn = document.getElementById("shutter-btn");
const effectsBtn = document.getElementById("effects-btn");

const previewModalEl = document.getElementById("preview-modal");
const previewTitleEl = document.getElementById("preview-title");
const previewImgEl = document.getElementById("preview-img");
const previewVideoEl = document.getElementById("preview-video");
const previewCloseX = document.getElementById("preview-close-x");
const btnClosePreview = document.getElementById("btn-close-preview");
const btnDeleteCapture = document.getElementById("btn-delete-capture");
const btnShareCapture = document.getElementById("btn-share-capture");

const helpModalEl = document.getElementById("help-modal");
const helpCloseX = document.getElementById("help-close-x");
const btnCloseHelp = document.getElementById("btn-close-help");

const params = new URLSearchParams(window.location.search);
const startInDemo = params.get("demo") === "1";

const state = {
  activeEffect: "lovestruck",
  showEffectsGrid: false,
  captureMode: "photo", // "4up" | "photo" | "video"
  timerSeconds: 3,
  isMirrored: true,
  facingMode: "user",
  demoMode: startInDemo,
  capturing: false,
  recording: false,
  recStartMs: 0,
  captures: [],
  activePreviewId: null,
  activePreviewUrl: null,
  stageW: 640,
  stageH: 480,
  dpr: 1,
  gridHitboxes: [],
  lastVideoTime: -1,
  lastDetectMs: 0,
  cachedDemoLandmarks: [],
};

const tracker = new FaceTracker();
const multiFace = new MultiFaceTracker(4);
const sfx = new SoundEffects();
const recorder = new StageVideoRecorder();
const demoScene = createDemoScene();

// Register Service Worker for offline PWA + cached MediaPipe assets
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

function updateStageCanvasSize() {
  const wrap = canvasEl.parentElement;
  if (!wrap) return;
  const rect = wrap.getBoundingClientRect();
  const w = Math.max(120, Math.round(rect.width));
  const h = Math.max(100, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  state.stageW = w;
  state.stageH = h;
  state.dpr = dpr;

  const pw = Math.round(w * dpr);
  const ph = Math.round(h * dpr);
  if (canvasEl.width !== pw || canvasEl.height !== ph) {
    canvasEl.width = pw;
    canvasEl.height = ph;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

const stageResizeObserver = new ResizeObserver(() => updateStageCanvasSize());
stageResizeObserver.observe(canvasEl.parentElement);
window.addEventListener("resize", updateStageCanvasSize);
window.addEventListener("orientationchange", updateStageCanvasSize);
updateStageCanvasSize();

function setStatus(text, done = false) {
  // Do not let a camera/tracker update hide the failed-save warning.
  if (state.captures.some((capture) => capture.unsaved)) {
    text = "Снимок не сохранён. Открой его и скачай до закрытия страницы.";
    done = false;
  }
  statusTextEl.textContent = text;
  statusPillEl.classList.toggle("is-done", done);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function triggerFlash() {
  flashOverlayEl.classList.remove("is-flashing");
  void flashOverlayEl.offsetWidth;
  flashOverlayEl.classList.add("is-flashing");
}

async function runCountdown(seconds) {
  if (seconds <= 0) return;
  countdownOverlayEl.classList.remove("hidden");
  for (let n = seconds; n >= 1; n--) {
    countdownNumEl.textContent = String(n);
    sfx.playBeep(n === 1);
    await sleep(860);
  }
  countdownOverlayEl.classList.add("hidden");
}

function renderFilmstrip() {
  if (!state.captures.length) {
    filmstripEl.classList.add("hidden");
    filmstripEl.innerHTML = "";
    return;
  }

  filmstripEl.classList.remove("hidden");
  filmstripEl.innerHTML = "";

  // Show newest items right-aligned like macOS Photo Booth
  for (const cap of state.captures) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "thumb-item";
    btn.setAttribute("role", "listitem");
    btn.title = cap.type === "video" ? "Видео" : cap.type === "4up" ? "4 фото" : "Фото";
    if (cap.unsaved) btn.title += " — не сохранено";

    const img = document.createElement("img");
    img.src = cap.thumbUrl;
    img.alt = "Миниатюра";
    btn.appendChild(img);

    if (cap.type === "video" || cap.type === "4up") {
      const badge = document.createElement("span");
      badge.className = "thumb-badge";
      badge.textContent = cap.type === "video" ? "▶" : "4×";
      btn.appendChild(badge);
    }

    btn.addEventListener("click", () => openPreviewModal(cap.id));
    filmstripEl.appendChild(btn);
  }

  filmstripEl.scrollLeft = filmstripEl.scrollWidth;
}

function closePreviewModal() {
  previewModalEl.classList.add("hidden");
  previewVideoEl.pause();
  previewVideoEl.removeAttribute("src");
  previewVideoEl.load();
  previewImgEl.removeAttribute("src");
  if (state.activePreviewUrl) {
    URL.revokeObjectURL(state.activePreviewUrl);
    state.activePreviewUrl = null;
  }
  state.activePreviewId = null;
}

function openPreviewModal(id) {
  const cap = state.captures.find((c) => c.id === id);
  if (!cap) return;

  closePreviewModal();
  state.activePreviewId = id;
  state.activePreviewUrl = URL.createObjectURL(cap.blob);

  if (cap.type === "video") {
    previewTitleEl.textContent = "Видеозапись";
    previewImgEl.classList.add("hidden");
    previewVideoEl.classList.remove("hidden");
    previewVideoEl.src = state.activePreviewUrl;
  } else {
    previewTitleEl.textContent = cap.type === "4up" ? "Серия из 4 фото" : "Снимок";
    previewVideoEl.classList.add("hidden");
    previewImgEl.classList.remove("hidden");
    previewImgEl.src = state.activePreviewUrl;
  }

  if (cap.unsaved) previewTitleEl.textContent += " — не сохранено";
  previewModalEl.classList.remove("hidden");
}

function snapshotStageToCanvas() {
  const snap = document.createElement("canvas");
  snap.width = canvasEl.width;
  snap.height = canvasEl.height;
  const sctx = snap.getContext("2d");
  sctx.drawImage(canvasEl, 0, 0);
  return snap;
}

function canvasToJpegBlob(canvas) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.93);
  });
}

async function addSavedCapture(type, blob, mimeType, ext, thumbCanvas) {
  if (!blob) return;
  const record = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    mimeType,
    ext,
    createdAt: Date.now(),
    blob,
    thumbUrl: createThumbnailDataUrl(thumbCanvas),
  };
  try {
    await saveCapture(record);
  } catch (err) {
    record.unsaved = true;
    console.warn("Capture could not be saved:", err);
  }
  state.captures.push(record);
  // Don't evict an unsaved photo from the strip before it can be downloaded.
  const oldestSaved = state.captures.filter((capture) => !capture.unsaved).slice(0, -30);
  if (oldestSaved.length) {
    state.captures = state.captures.filter((capture) => !oldestSaved.includes(capture));
  }
  renderFilmstrip();
  if (record.unsaved) setStatus("");
}

async function handleShutter() {
  sfx.unlock();

  if (state.showEffectsGrid) {
    setEffectsGridOpen(false);
  }

  if (state.captureMode === "video") {
    if (state.recording) {
      await stopVideoRecording();
    } else if (!state.capturing) {
      await startVideoRecording();
    }
    return;
  }

  if (state.capturing) return;
  state.capturing = true;
  shutterBtn.disabled = true;

  try {
    if (state.captureMode === "photo") {
      await runCountdown(state.timerSeconds);
      sfx.playShutter();
      triggerFlash();
      const snap = snapshotStageToCanvas();
      const blob = await canvasToJpegBlob(snap);
      await addSavedCapture("photo", blob, "image/jpeg", "jpg", snap);
    } else if (state.captureMode === "4up") {
      await runCountdown(state.timerSeconds);
      const shots = [];
      for (let i = 0; i < 4; i++) {
        if (i > 0) await sleep(900);
        sfx.playShutter();
        triggerFlash();
        shots.push(snapshotStageToCanvas());
      }
      const { blob, canvas } = await composeFourUpStrip(shots);
      await addSavedCapture("4up", blob, "image/jpeg", "jpg", canvas);
    }
  } finally {
    countdownOverlayEl.classList.add("hidden");
    state.capturing = false;
    shutterBtn.disabled = false;
  }
}

async function startVideoRecording() {
  state.capturing = true;
  shutterBtn.disabled = true;
  try {
    await runCountdown(state.timerSeconds);
    await recorder.start(canvasEl);
    state.recording = true;
    state.recStartMs = performance.now();
    shutterBtn.classList.add("is-recording");
    shutterBtn.setAttribute("aria-label", "Остановить запись");
    recPillEl.classList.remove("hidden");
  } catch (err) {
    console.warn("Video recording start failed:", err);
  } finally {
    state.capturing = false;
    shutterBtn.disabled = false;
  }
}

async function stopVideoRecording() {
  state.recording = false;
  shutterBtn.classList.remove("is-recording");
  shutterBtn.setAttribute("aria-label", "Сделать снимок");
  recPillEl.classList.add("hidden");

  const snapThumb = snapshotStageToCanvas();
  const result = await recorder.stop();
  if (result && result.blob && result.blob.size > 0) {
    await addSavedCapture("video", result.blob, result.mimeType, result.ext, snapThumb);
  }
}

function setEffectsGridOpen(open) {
  state.showEffectsGrid = open;
  effectsBtn.classList.toggle("is-active", open);
  effectsBtn.setAttribute("aria-pressed", String(open));
  canvasEl.classList.toggle("is-grid", open);
}

function showCameraFallback(err) {
  cameraOverlayEl.classList.remove("hidden");
  if (!window.isSecureContext) {
    cameraOverlayTitleEl.textContent = "Нужен HTTPS для камеры";
    cameraOverlayDescEl.textContent =
      "Safari на iPad разрешает доступ к камере только на HTTPS-сайте или localhost. Откройте приложение по HTTPS или запустите Демо-режим.";
  } else if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
    cameraOverlayTitleEl.textContent = "Доступ к камере отклонён";
    cameraOverlayDescEl.textContent =
      "Разрешите камеру в настройках Safari для этого сайта и нажмите «Включить камеру».";
  } else {
    cameraOverlayTitleEl.textContent = "Камера не найдена";
    cameraOverlayDescEl.textContent =
      "Не удалось подключиться к камере устройства. Вы можете повторить попытку или посмотреть Демо-режим.";
  }
}

async function enableRealCamera() {
  cameraOverlayEl.classList.add("hidden");
  state.demoMode = false;
  multiFace.reset();
  try {
    await startCameraStream(videoEl, state.facingMode);
    if (tracker.ready) {
      setStatus("Готово", true);
    }
  } catch (err) {
    console.warn("Camera init error:", err);
    showCameraFallback(err);
  }
}

function enableDemoMode() {
  stopStream(videoEl);
  cameraOverlayEl.classList.add("hidden");
  state.demoMode = true;
  multiFace.reset();
  if (tracker.ready) {
    setStatus("Демо-режим", true);
  }
}

// ===== Event Bindings =====
modeButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    if (state.recording || state.capturing) return;
    const mode = btn.dataset.mode;
    state.captureMode = mode;
    modeButtons.forEach((b) => {
      const active = b === btn;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-checked", String(active));
    });
  });
});

shutterBtn.addEventListener("click", handleShutter);
effectsBtn.addEventListener("click", () => setEffectsGridOpen(!state.showEffectsGrid));

canvasEl.addEventListener("click", (ev) => {
  if (!state.showEffectsGrid) return;
  const rect = canvasEl.getBoundingClientRect();
  const x = ev.clientX - rect.left;
  const y = ev.clientY - rect.top;
  const hit = state.gridHitboxes.find(
    (b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h
  );
  if (hit) {
    state.activeEffect = hit.id;
    setEffectsGridOpen(false);
  }
});

btnTimer.addEventListener("click", () => {
  state.timerSeconds = state.timerSeconds === 3 ? 0 : 3;
  timerBadgeEl.textContent = `${state.timerSeconds}s`;
  btnTimer.classList.toggle("is-on", state.timerSeconds > 0);
});

btnMirror.addEventListener("click", () => {
  state.isMirrored = !state.isMirrored;
  btnMirror.classList.toggle("is-on", state.isMirrored);
  multiFace.reset();
});

btnFlip.addEventListener("click", async () => {
  state.facingMode = state.facingMode === "user" ? "environment" : "user";
  state.isMirrored = state.facingMode === "user";
  btnMirror.classList.toggle("is-on", state.isMirrored);
  if (!state.demoMode) {
    await enableRealCamera();
  }
});

btnHelp.addEventListener("click", () => helpModalEl.classList.remove("hidden"));
helpCloseX.addEventListener("click", () => helpModalEl.classList.add("hidden"));
btnCloseHelp.addEventListener("click", () => helpModalEl.classList.add("hidden"));
helpModalEl.querySelector(".modal-backdrop").addEventListener("click", () => {
  helpModalEl.classList.add("hidden");
});

previewCloseX.addEventListener("click", closePreviewModal);
btnClosePreview.addEventListener("click", closePreviewModal);
previewModalEl.querySelector(".modal-backdrop").addEventListener("click", closePreviewModal);

btnShareCapture.addEventListener("click", () => {
  const cap = state.captures.find((c) => c.id === state.activePreviewId);
  shareOrDownloadCapture(cap);
});

btnDeleteCapture.addEventListener("click", async () => {
  const id = state.activePreviewId;
  if (!id) return;
  closePreviewModal();
  const capture = state.captures.find((c) => c.id === id);
  state.captures = state.captures.filter((c) => c.id !== id);
  renderFilmstrip();
  if (capture?.unsaved) {
    if (!state.captures.some((c) => c.unsaved)) {
      setStatus(tracker.ready ? "Готово" : "Трекинг лиц недоступен", tracker.ready);
    }
    return;
  }
  await deleteCapture(id);
});

btnRetryCam.addEventListener("click", enableRealCamera);
btnDemoMode.addEventListener("click", enableDemoMode);

tlClose.addEventListener("click", () => {
  if (!previewModalEl.classList.contains("hidden")) {
    closePreviewModal();
  } else if (!helpModalEl.classList.contains("hidden")) {
    helpModalEl.classList.add("hidden");
  } else if (state.showEffectsGrid) {
    setEffectsGridOpen(false);
  }
});

tlMin.addEventListener("click", () => {
  appEl.classList.toggle("is-compact");
});

tlZoom.addEventListener("click", () => {
  const docEl = document.documentElement;
  if (!document.fullscreenElement) {
    const req = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
    if (req) req.call(docEl).catch?.(() => {});
  } else {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) exit.call(document).catch?.(() => {});
  }
});

window.addEventListener("keydown", (ev) => {
  const modalOpen =
    !previewModalEl.classList.contains("hidden") ||
    !helpModalEl.classList.contains("hidden");

  if (ev.key === "Escape") {
    if (!previewModalEl.classList.contains("hidden")) closePreviewModal();
    else if (!helpModalEl.classList.contains("hidden")) helpModalEl.classList.add("hidden");
    else if (state.showEffectsGrid) setEffectsGridOpen(false);
    return;
  }

  if (modalOpen) return;
  if (ev.code === "Space") {
    ev.preventDefault();
    handleShutter();
  } else if (ev.key === "e" || ev.key === "E") {
    setEffectsGridOpen(!state.showEffectsGrid);
  }
});

// ===== Main 60 FPS Render & Face Tracking Loop =====
function frameLoop(nowMs) {
  requestAnimationFrame(frameLoop);

  const timeSec = nowMs * 0.001;
  const w = state.stageW;
  const h = state.stageH;

  if (state.recording) {
    const elapsed = Math.floor((nowMs - state.recStartMs) / 1000);
    const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
    const ss = String(elapsed % 60).padStart(2, "0");
    recTimeEl.textContent = `${mm}:${ss}`;
  }

  let source = null;
  let sw = 0;
  let sh = 0;

  if (state.demoMode) {
    state.cachedDemoLandmarks = demoScene.render(timeSec);
    source = demoScene.canvas;
    sw = demoScene.width;
    sh = demoScene.height;

    const tr = computeCoverTransform(sw, sh, 0, 0, w, h);
    const observations = state.cachedDemoLandmarks
      .map((lm) => extractFacePose(lm, tr, state.isMirrored))
      .filter(Boolean);
    multiFace.update(observations, nowMs);
  } else if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
    source = videoEl;
    sw = videoEl.videoWidth;
    sh = videoEl.videoHeight;

    const needsFaceTracking =
      state.showEffectsGrid ||
      state.activeEffect === "lovestruck" ||
      state.activeEffect === "dizzy";

    const minIntervalMs = tracker.delegate === "CPU" ? 33 : 0;
    if (
      needsFaceTracking &&
      tracker.ready &&
      videoEl.currentTime !== state.lastVideoTime &&
      nowMs - state.lastDetectMs >= minIntervalMs
    ) {
      state.lastVideoTime = videoEl.currentTime;
      state.lastDetectMs = nowMs;
      const detected = tracker.detect(videoEl);
      const tr = computeCoverTransform(sw, sh, 0, 0, w, h);
      const observations = detected
        .map((lm) => extractFacePose(lm, tr, state.isMirrored))
        .filter(Boolean);
      multiFace.update(observations, nowMs);
    }
  }

  if (!source) {
    ctx.fillStyle = "#161618";
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (state.showEffectsGrid) {
    state.gridHitboxes = renderEffectsGrid(
      ctx,
      w,
      h,
      source,
      sw,
      sh,
      state.isMirrored,
      multiFace.faces,
      timeSec,
      state.activeEffect
    );
  } else {
    state.gridHitboxes = [];
    renderEffectInRect(
      ctx,
      state.activeEffect,
      source,
      sw,
      sh,
      0,
      0,
      w,
      h,
      state.isMirrored,
      multiFace.faces,
      timeSec,
      w,
      h
    );
  }
}

// ===== Startup Bootstrap =====
async function bootstrap() {
  state.captures = await listCaptures();
  renderFilmstrip();

  attachCameraLifecycleRecovery(
    videoEl,
    () => !state.demoMode,
    () => enableRealCamera()
  );

  // Start camera or demo scene immediately, while MediaPipe warms up in parallel
  const camPromise = state.demoMode
    ? Promise.resolve(enableDemoMode())
    : enableRealCamera();

  const trackerPromise = tracker
    .init()
    .then(() => {
      setStatus(
        tracker.delegate === "GPU" ? "Love Struck готов" : "Love Struck (CPU)",
        true
      );
    })
    .catch((err) => {
      console.error("Tracker initialization error:", err);
      setStatus("Трекинг лиц недоступен", false);
    });

  await Promise.allSettled([camPromise, trackerPromise]);
}

requestAnimationFrame(frameLoop);
bootstrap();
