"use client";

export function toProxiedPreviewUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  if (
    rawUrl.startsWith("/") ||
    rawUrl.startsWith("data:") ||
    rawUrl.startsWith("blob:")
  ) {
    return rawUrl;
  }
  if (/^https?:\/\//i.test(rawUrl)) {
    return `/api/proxy-download?url=${encodeURIComponent(rawUrl)}&download=0`;
  }
  return null;
}

export async function fetchMediaAsBlob(
  url: string,
  timeoutMs = 8000
): Promise<Blob | null> {
  if (typeof window === "undefined" || !url) return null;
  try {
    const safeUrl = toProxiedPreviewUrl(url) ?? url;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(safeUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const blob = await res.blob();
    return blob.size > 0 ? blob : null;
  } catch {
    return null;
  }
}

/**
 * Capture a frame from a video Blob or URL onto an offscreen canvas
 * and return a JPEG Blob suitable for offline cover thumbnails in Dexie.js.
 */
export async function captureVideoCoverBlob(
  videoBlobOrUrl: Blob | string
): Promise<Blob | null> {
  if (typeof window === "undefined") return null;

  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = "anonymous";
    video.preload = "auto";

    let objectUrl: string | null = null;
    let settled = false;

    const cleanup = () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
      video.removeAttribute("src");
      video.load();
    };

    const finish = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      cleanup();
      resolve(blob);
    };

    const timeout = setTimeout(() => finish(null), 6500);

    video.addEventListener("error", () => finish(null), { once: true });

    video.addEventListener(
      "loadedmetadata",
      () => {
        const targetTime =
          video.duration && Number.isFinite(video.duration) && video.duration < 1
            ? Math.max(0.05, video.duration * 0.25)
            : 0.5;
        try {
          video.currentTime = targetTime;
        } catch {
          finish(null);
        }
      },
      { once: true }
    );

    video.addEventListener(
      "seeked",
      () => {
        try {
          const w = video.videoWidth || 480;
          const h = video.videoHeight || 640;
          const maxDim = 640;
          const scale = Math.min(1, maxDim / Math.max(w, h));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(w * scale));
          canvas.height = Math.max(1, Math.round(h * scale));
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            finish(null);
            return;
          }
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          canvas.toBlob((b) => finish(b), "image/jpeg", 0.85);
        } catch {
          finish(null);
        }
      },
      { once: true }
    );

    if (videoBlobOrUrl instanceof Blob) {
      objectUrl = URL.createObjectURL(videoBlobOrUrl);
      video.src = objectUrl;
    } else {
      video.src = toProxiedPreviewUrl(videoBlobOrUrl) ?? videoBlobOrUrl;
    }
  });
}
