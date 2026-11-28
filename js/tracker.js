import { FaceLandmarker, FilesetResolver } from "../vendor/mediapipe/vision_bundle.mjs";

/**
 * MediaPipe FaceLandmarker wrapper hardened for iPadOS Safari:
 * - Loads vendored WASM & float16 .task locally (zero external CDN calls)
 * - Attempts GPU delegate first and seamlessly falls back to CPU delegate
 * - Downscales input frames into an offscreen 480px canvas for high FPS
 * - Handles WebGL context loss & re-initialization cleanly
 */
export class FaceTracker {
  constructor() {
    this.landmarker = null;
    this.filesetResolver = null;
    this.delegate = "GPU";
    this.ready = false;
    this.initializing = false;
    this.lastTs = 0;
    this.consecutiveErrors = 0;

    this.inferCanvas = document.createElement("canvas");
    this.inferCanvas.width = 480;
    this.inferCanvas.height = 360;
    this.inferCtx = this.inferCanvas.getContext("2d", {
      willReadFrequently: false,
      alpha: false,
    });

    this.contextLost = false;
    this._onContextLost = (e) => {
      e.preventDefault?.();
      this.contextLost = true;
      this.closeLandmarker();
    };
    this._onContextRestored = () => {
      this.contextLost = false;
      this.init().catch(() => {});
    };
    window.addEventListener("webglcontextlost", this._onContextLost, false);
    window.addEventListener("webglcontextrestored", this._onContextRestored, false);
  }

  closeLandmarker() {
    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch (_) {}
      this.landmarker = null;
    }
    this.ready = false;
  }

  async init() {
    if (this.initializing) return;
    this.initializing = true;
    try {
      if (!this.filesetResolver) {
        this.filesetResolver = await FilesetResolver.forVisionTasks(
          "./vendor/mediapipe/wasm"
        );
      }

      const baseOpts = (delegate) => ({
        baseOptions: {
          modelAssetPath: "./vendor/mediapipe/face_landmarker.task",
          delegate,
        },
        runningMode: "VIDEO",
        numFaces: 4,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
        minFaceDetectionConfidence: 0.4,
        minFacePresenceConfidence: 0.4,
        minTrackingConfidence: 0.4,
      });

      try {
        this.landmarker = await FaceLandmarker.createFromOptions(
          this.filesetResolver,
          baseOpts("GPU")
        );
        this.delegate = "GPU";
      } catch (gpuErr) {
        console.warn("GPU FaceLandmarker unavailable, switching to CPU:", gpuErr);
        this.landmarker = await FaceLandmarker.createFromOptions(
          this.filesetResolver,
          baseOpts("CPU")
        );
        this.delegate = "CPU";
      }

      this.consecutiveErrors = 0;
      this.ready = true;
    } finally {
      this.initializing = false;
    }
  }

  /**
   * Runs face detection on the current video frame using a capped <=480px buffer.
   * Returns an array of face landmark arrays (or empty array if unavailable).
   */
  detect(videoEl) {
    if (
      !this.ready ||
      !this.landmarker ||
      this.contextLost ||
      !videoEl ||
      videoEl.readyState < 2 ||
      !videoEl.videoWidth ||
      !videoEl.videoHeight
    ) {
      return [];
    }

    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    const targetW = Math.min(480, vw);
    const targetH = Math.max(2, Math.round((vh / vw) * targetW));

    if (this.inferCanvas.width !== targetW || this.inferCanvas.height !== targetH) {
      this.inferCanvas.width = targetW;
      this.inferCanvas.height = targetH;
    }

    this.inferCtx.drawImage(videoEl, 0, 0, targetW, targetH);

    // Strictly monotonic timestamp required by MediaPipe VIDEO mode
    const now = performance.now();
    const ts = now > this.lastTs ? now : this.lastTs + 1;
    this.lastTs = ts;

    try {
      const result = this.landmarker.detectForVideo(this.inferCanvas, ts);
      this.consecutiveErrors = 0;
      return result?.faceLandmarks || [];
    } catch (err) {
      this.consecutiveErrors += 1;
      if (this.consecutiveErrors >= 3) {
        console.warn("FaceLandmarker runtime error, reinitializing:", err);
        this.closeLandmarker();
        if (this.delegate === "GPU") {
          this.initCpuFallback();
        } else {
          this.init().catch(() => {});
        }
      }
      return [];
    }
  }

  async initCpuFallback() {
    if (this.initializing) return;
    this.initializing = true;
    try {
      if (!this.filesetResolver) {
        this.filesetResolver = await FilesetResolver.forVisionTasks(
          "./vendor/mediapipe/wasm"
        );
      }
      this.landmarker = await FaceLandmarker.createFromOptions(
        this.filesetResolver,
        {
          baseOptions: {
            modelAssetPath: "./vendor/mediapipe/face_landmarker.task",
            delegate: "CPU",
          },
          runningMode: "VIDEO",
          numFaces: 4,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
          minFaceDetectionConfidence: 0.4,
          minFacePresenceConfidence: 0.4,
          minTrackingConfidence: 0.4,
        }
      );
      this.delegate = "CPU";
      this.consecutiveErrors = 0;
      this.ready = true;
    } catch (err) {
      console.error("CPU FaceLandmarker fallback failed:", err);
    } finally {
      this.initializing = false;
    }
  }

  destroy() {
    window.removeEventListener("webglcontextlost", this._onContextLost, false);
    window.removeEventListener("webglcontextrestored", this._onContextRestored, false);
    this.closeLandmarker();
  }
}
