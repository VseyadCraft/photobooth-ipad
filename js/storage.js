/**
 * IndexedDB persistence for the bottom-right Photo Booth filmstrip (latest 30 captures)
 * plus 1-tap iPad Share Sheet / Save to Photos export helper.
 */

const DB_NAME = "photobooth_ipad_v1";
const STORE_NAME = "captures";
const MAX_CAPTURES = 30;

function openDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listCaptures() {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result || []).sort((a, b) => a.createdAt - b.createdAt);
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    });
  } catch (_) {
    return [];
  }
}

export async function saveCapture(record) {
  const db = await openDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error || new Error("Capture transaction aborted"));

      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      // Keep at most MAX_CAPTURES in the same transaction as the write.
      const req = store.index("createdAt").openKeyCursor(null, "prev");
      let count = 0;
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        if (++count > MAX_CAPTURES) store.delete(cursor.primaryKey);
        cursor.continue();
      };
    });
  } finally {
    db.close();
  }
}

export async function deleteCapture(id) {
  try {
    const db = await openDb();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (_) {}
}

export function createThumbnailDataUrl(sourceCanvas, maxW = 160) {
  const ratio = sourceCanvas.height / Math.max(1, sourceCanvas.width);
  const w = maxW;
  const h = Math.max(40, Math.round(w * ratio));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  return c.toDataURL("image/jpeg", 0.78);
}

export async function shareOrDownloadCapture(capture) {
  if (!capture || !capture.blob) return;
  const stamp = new Date(capture.createdAt)
    .toISOString()
    .replace(/[:.]/g, "-")
    .slice(0, 19);
  const ext = capture.ext || (capture.type === "video" ? "mp4" : "jpg");
  const filename = `PhotoBooth_${stamp}.${ext}`;

  if (typeof File !== "undefined" && navigator.share && navigator.canShare) {
    try {
      const file = new File([capture.blob], filename, { type: capture.mimeType });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "Photo Booth" });
        return;
      }
    } catch (err) {
      if (err?.name === "AbortError") return;
    }
  }

  const url = URL.createObjectURL(capture.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
