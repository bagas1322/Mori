"use client";

export interface ComposeStickerOptions {
  mediaUrl: string | null;
  mediaKind: "video" | "image" | "none";
  audioUrl: string | null;
  videoStart: number;
  videoEnd: number;
  audioStart: number;
  audioEnd: number;
  memeText: string;
}

export interface ComposedStickerResult {
  videoBlob: Blob;
  webpBlob: Blob;
  thumbnailDataUrl: string;
  mimeType: string;
}

function drawCoverToSquare(
  ctx: CanvasRenderingContext2D,
  sourceWidth: number,
  sourceHeight: number,
  drawSource: (
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number
  ) => void
) {
  const size = 512;
  const side = Math.min(sourceWidth, sourceHeight);
  const sx = (sourceWidth - side) / 2;
  const sy = (sourceHeight - side) / 2;
  drawSource(sx, sy, side, side, 0, 0, size, size);
}

function drawMemeOverlay(ctx: CanvasRenderingContext2D, memeText: string) {
  const trimmed = memeText.trim();
  if (!trimmed) return;
  const size = 512;
  ctx.save();
  ctx.font = "900 44px Impact, 'Arial Black', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.lineWidth = 9;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#000000";
  ctx.fillStyle = "#FFFFFF";

  const lines = trimmed.toUpperCase().split("\n").slice(0, 2);
  lines.forEach((line, idx) => {
    const y = size - 26 - (lines.length - 1 - idx) * 50;
    ctx.strokeText(line, size / 2, y, size - 40);
    ctx.fillText(line, size / 2, y, size - 40);
  });
  ctx.restore();
}

function pickSupportedRecorderMime(): string {
  const candidates = [
    "video/mp4;codecs=avc1,mp4a.40.2",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4",
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}

export async function composeSquareAudioSticker(
  opts: ComposeStickerOptions
): Promise<ComposedStickerResult> {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");

  const durationSec = Math.min(
    10,
    Math.max(
      1,
      opts.audioUrl
        ? opts.audioEnd - opts.audioStart
        : opts.videoEnd - opts.videoStart
    )
  );

  // Load image or video element if supplied
  let imgEl: HTMLImageElement | null = null;
  let vidEl: HTMLVideoElement | null = null;

  if (opts.mediaUrl && opts.mediaKind === "image") {
    imgEl = new Image();
    imgEl.crossOrigin = "anonymous";
    await new Promise<void>((resolve, reject) => {
      imgEl!.onload = () => resolve();
      imgEl!.onerror = () => reject(new Error("Gagal memuat gambar."));
      imgEl!.src = opts.mediaUrl!;
    });
  } else if (opts.mediaUrl && opts.mediaKind === "video") {
    vidEl = document.createElement("video");
    vidEl.crossOrigin = "anonymous";
    vidEl.muted = true;
    vidEl.playsInline = true;
    vidEl.loop = true;
    vidEl.src = opts.mediaUrl;
    await new Promise<void>((resolve, reject) => {
      vidEl!.onloadeddata = () => resolve();
      vidEl!.onerror = () => reject(new Error("Gagal memuat video."));
    });
    vidEl.currentTime = Math.max(0, opts.videoStart);
    await vidEl.play().catch(() => {});
  }

  const renderCanvasFrame = () => {
    ctx.clearRect(0, 0, size, size);
    if (vidEl && vidEl.videoWidth > 0) {
      if (vidEl.currentTime >= opts.videoEnd || vidEl.currentTime < opts.videoStart) {
        vidEl.currentTime = Math.max(0, opts.videoStart);
      }
      drawCoverToSquare(ctx, vidEl.videoWidth, vidEl.videoHeight, (sx, sy, sw, sh, dx, dy, dw, dh) => {
        ctx.drawImage(vidEl!, sx, sy, sw, sh, dx, dy, dw, dh);
      });
    } else if (imgEl && imgEl.naturalWidth > 0) {
      drawCoverToSquare(ctx, imgEl.naturalWidth, imgEl.naturalHeight, (sx, sy, sw, sh, dx, dy, dw, dh) => {
        ctx.drawImage(imgEl!, sx, sy, sw, sh, dx, dy, dw, dh);
      });
    } else {
      ctx.fillStyle = "#18181B";
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = "#D97757";
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, 110, 0, Math.PI * 2);
      ctx.fill();
    }
    drawMemeOverlay(ctx, opts.memeText);
  };

  // Capture initial 512x512 WebP thumbnail
  renderCanvasFrame();
  const thumbnailDataUrl = canvas.toDataURL("image/webp", 0.9);
  const webpBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Gagal membuat WebP."))),
      "image/webp",
      0.92
    );
  });

  // Combine canvas video stream + optional trimmed audio via Web Audio API
  const canvasStream = canvas.captureStream(24);
  const combinedStream = new MediaStream();
  for (const track of canvasStream.getVideoTracks()) {
    combinedStream.addTrack(track);
  }

  let audioCtx: AudioContext | null = null;
  let audioEl: HTMLAudioElement | null = null;

  if (opts.audioUrl) {
    try {
      audioCtx = new AudioContext();
      const dest = audioCtx.createMediaStreamDestination();
      audioEl = new Audio(opts.audioUrl);
      audioEl.crossOrigin = "anonymous";
      audioEl.currentTime = Math.max(0, opts.audioStart);
      const source = audioCtx.createMediaElementSource(audioEl);
      source.connect(dest);
      for (const aTrack of dest.stream.getAudioTracks()) {
        combinedStream.addTrack(aTrack);
      }
      await audioEl.play().catch(() => {});
    } catch {
      // Proceed with video-only stream if audio decoding is blocked.
    }
  }

  const mimeType = pickSupportedRecorderMime();
  const recorder = new MediaRecorder(
    combinedStream,
    mimeType ? { mimeType } : undefined
  );
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  let rafId = 0;
  const loopRender = () => {
    renderCanvasFrame();
    rafId = requestAnimationFrame(loopRender);
  };

  const finished = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      cancelAnimationFrame(rafId);
      vidEl?.pause();
      audioEl?.pause();
      audioCtx?.close().catch(() => {});
      resolve(
        new Blob(chunks, {
          type: recorder.mimeType || mimeType || "video/webm",
        })
      );
    };
  });

  recorder.start(150);
  loopRender();

  await new Promise((r) => setTimeout(r, durationSec * 1000));
  if (recorder.state !== "inactive") {
    recorder.stop();
  }

  const videoBlob = await finished;
  return {
    videoBlob,
    webpBlob,
    thumbnailDataUrl,
    mimeType: videoBlob.type,
  };
}
