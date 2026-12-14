"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  Film,
  Image as ImageIcon,
  ListChecks,
  Music,
  Play,
  Plus,
  QrCode,
  Send,
  Smartphone,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { BrutalButton } from "@/components/ui/BrutalButton";
import { BrutalInput } from "@/components/ui/BrutalInput";
import {
  addHistoryItem,
  addStickerQueueItem,
  clearStickerQueue,
  db,
  deleteStickerQueueItem,
  updateStickerQueueItem,
  type StickerQueueItem,
} from "@/lib/db";
import { composeSquareAudioSticker } from "@/lib/stickerComposer";

type StudioMode = "audio" | "photo";
type AudioSubTab = "build" | "queue" | "connect";
type TextPos = "top" | "center" | "bottom";

const WA_BACKEND_URL = (process.env.NEXT_PUBLIC_WA_BACKEND_URL ?? "")
  .trim()
  .replace(/\/$/, "");

function normalizeWaPhone(raw: string): string {
  let digits = raw.replace(/[^0-9]/g, "");
  if (digits.startsWith("08")) {
    digits = "62" + digits.slice(1);
  }
  return digits;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Failed to read file"));
    r.readAsDataURL(file);
  });
}

export default function StickerStudioPage() {
  const t = useTranslations("stickers");
  const td = useTranslations("downloader");

  const [mode, setMode] = useState<StudioMode>("audio");
  const [audioTab, setAudioTab] = useState<AudioSubTab>("build");

  // Audio Sticker Studio media state (supports video OR image)
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaKind, setMediaKind] = useState<"video" | "image" | "none">("none");

  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(null);
  const [audioDuration, setAudioDuration] = useState<number>(0);

  const [videoStart, setVideoStart] = useState(0);
  const [videoEnd, setVideoEnd] = useState(5);
  const [audioStart, setAudioStart] = useState(0);
  const [audioEnd, setAudioEnd] = useState(5);
  const [memeText, setMemeText] = useState("");
  const [isComposing, setIsComposing] = useState(false);

  // Queue & Preview modal
  const [queue, setQueue] = useState<StickerQueueItem[]>([]);
  const [previewItem, setPreviewItem] = useState<{
    title: string;
    videoUrl: string;
  } | null>(null);
  const [batchProgress, setBatchProgress] = useState<{
    active: boolean;
    current: number;
    total: number;
  }>({ active: false, current: 0, total: 0 });

  // WA Connection state (configured via NEXT_PUBLIC_WA_BACKEND_URL)
  const [serverReady, setServerReady] = useState(false);
  const [waPhone, setWaPhone] = useState("");
  const [waStatus, setWaStatus] = useState<"offline" | "pairing" | "active">(
    "offline"
  );
  const [waConnectedUser, setWaConnectedUser] = useState<string | null>(null);
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [pollingPhone, setPollingPhone] = useState<string | null>(null);

  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  // Static Photo & Text Sticker state
  const [photoSrc, setPhotoSrc] = useState<string | null>(null);
  const [overlayText, setOverlayText] = useState("MORI");
  const [textColor, setTextColor] = useState("#FFFFFF");
  const [outlineColor, setOutlineColor] = useState("#18181B");
  const [textPos, setTextPos] = useState<TextPos>("bottom");
  const [removeLightBg, setRemoveLightBg] = useState(false);
  const staticCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const loadQueue = useCallback(async () => {
    const items = await db.stickerQueue.orderBy("createdAt").toArray();
    setQueue(items);
  }, []);

  useEffect(() => {
    let active = true;
    db.stickerQueue
      .orderBy("createdAt")
      .toArray()
      .then((items) => {
        if (active) setQueue(items);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Check if NEXT_PUBLIC_WA_BACKEND_URL is reachable
  useEffect(() => {
    if (!WA_BACKEND_URL) return;
    let active = true;
    fetch(`${WA_BACKEND_URL}/health`, { cache: "no-store" })
      .then((res) => {
        if (active && res.ok) setServerReady(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Poll /status?phone=... every 3s while waiting for pairing confirmation
  useEffect(() => {
    if (!WA_BACKEND_URL || !pollingPhone || waStatus === "active") return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `${WA_BACKEND_URL}/status?phone=${encodeURIComponent(pollingPhone)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          connected?: boolean;
          user?: { id?: string };
        };
        if (data.connected) {
          setWaStatus("active");
          setWaConnectedUser(data.user?.id?.split(":")[0] || pollingPhone);
          setPairingCode(null);
          setPollingPhone(null);
          toast.success("Terhubung ke WhatsApp ✓");
        }
      } catch {
        // Ignore transient poll errors.
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [pollingPhone, waStatus]);
  // Close queue preview modal on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && previewItem) {
        URL.revokeObjectURL(previewItem.videoUrl);
        setPreviewItem(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewItem]);

  // Keep live 1:1 video bounded between videoStart and videoEnd
  useEffect(() => {
    const vid = liveVideoRef.current;
    if (!vid || mediaKind !== "video") return;
    const onTimeUpdate = () => {
      if (vid.currentTime >= videoEnd || vid.currentTime < videoStart) {
        vid.currentTime = Math.max(0, videoStart);
      }
    };
    vid.addEventListener("timeupdate", onTimeUpdate);
    return () => vid.removeEventListener("timeupdate", onTimeUpdate);
  }, [mediaKind, videoStart, videoEnd]);

  // Draw 512x512 preview for Static Photo & Text Sticker mode
  useEffect(() => {
    const canvas = staticCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const size = 512;
    canvas.width = size;
    canvas.height = size;
    ctx.clearRect(0, 0, size, size);

    const drawTextLayer = () => {
      if (!overlayText.trim()) return;
      ctx.save();
      ctx.font = "800 54px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 10;
      ctx.lineJoin = "round";
      ctx.strokeStyle = outlineColor;
      ctx.fillStyle = textColor;

      const y =
        textPos === "top" ? 72 : textPos === "center" ? size / 2 : size - 72;
      const lines = overlayText.toUpperCase().split("\n").slice(0, 3);
      lines.forEach((line, idx) => {
        const lineY = y + idx * 58 - ((lines.length - 1) * 58) / 2;
        ctx.strokeText(line, size / 2, lineY, size - 48);
        ctx.fillText(line, size / 2, lineY, size - 48);
      });
      ctx.restore();
    };

    if (!photoSrc) {
      ctx.fillStyle = "#EDE9E0";
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = "#1C1C1E";
      ctx.lineWidth = 8;
      ctx.strokeRect(16, 16, size - 32, size - 32);
      drawTextLayer();
      return;
    }

    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, size, size);
      const scale = Math.min(size / img.width, size / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);

      if (removeLightBg) {
        const imgData = ctx.getImageData(0, 0, size, size);
        const data = imgData.data;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] > 235 && data[i + 1] > 235 && data[i + 2] > 235) {
            data[i + 3] = 0;
          }
        }
        ctx.putImageData(imgData, 0, 0);
      }

      drawTextLayer();
    };
    img.src = photoSrc;
  }, [photoSrc, overlayText, textColor, outlineColor, textPos, removeLightBg]);

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAudioFile(file);
    const dataUrl = await readAsDataUrl(file);
    setAudioDataUrl(dataUrl);

    const probe = new Audio(dataUrl);
    probe.onloadedmetadata = () => {
      const dur = Math.round(probe.duration * 10) / 10;
      setAudioDuration(dur);
      setAudioEnd(Math.min(10, Math.max(1, Math.round(dur))));
    };
    toast.success(`Audio dimuat: ${file.name}`);
  };

  const handleMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type.startsWith("video/")) {
      const url = URL.createObjectURL(file);
      setMediaFile(file);
      setMediaUrl(url);
      setMediaKind("video");
      toast.success(`Video dimuat: ${file.name}`);
    } else {
      const dataUrl = await readAsDataUrl(file);
      setMediaFile(file);
      setMediaUrl(dataUrl);
      setMediaKind("image");
      toast.success(`Gambar dimuat: ${file.name}`);
    }
  };

  const handleStaticPhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoSrc(await readAsDataUrl(file));
  };

  const handleCheckVideoAndAudio = () => {
    if (liveVideoRef.current && mediaKind === "video") {
      liveVideoRef.current.currentTime = Math.max(0, videoStart);
      liveVideoRef.current.play().catch(() => {});
    }
    if (audioDataUrl && audioPreviewRef.current) {
      const audio = audioPreviewRef.current;
      audio.src = audioDataUrl;
      audio.currentTime = Math.max(0, audioStart);
      audio.play().catch(() => {});
      const clipMs = Math.max(1000, (audioEnd - audioStart) * 1000);
      setTimeout(() => audio.pause(), clipMs);
    } else if (!mediaUrl && !audioDataUrl) {
      toast.info("Unggah video/foto atau audio terlebih dahulu.");
    }
  };

  const handleAddToQueue = async () => {
    if (!mediaUrl && !audioDataUrl) {
      toast.error("Unggah video/gambar atau audio terlebih dahulu.");
      return;
    }

    setIsComposing(true);
    try {
      const composed = await composeSquareAudioSticker({
        mediaUrl,
        mediaKind,
        audioUrl: audioDataUrl,
        videoStart,
        videoEnd,
        audioStart,
        audioEnd,
        memeText,
      });

      await addStickerQueueItem({
        title: memeText.trim() || mediaFile?.name || audioFile?.name || "Stiker 1:1",
        coverDataUrl: composed.thumbnailDataUrl,
        audioName: audioFile?.name ?? "Tanpa audio",
        audioDataUrl,
        videoStart,
        videoEnd,
        audioStart,
        audioEnd,
        memeText: memeText.trim(),
        videoBlob: composed.videoBlob,
      });

      await loadQueue();
      toast.success("Stiker 1:1 berhasil dirakit & ditambahkan ke Antrean!");
      setAudioTab("queue");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal merakit video stiker 1:1."
      );
    } finally {
      setIsComposing(false);
    }
  };

  const handleDownloadDirectSticker = async () => {
    if (!mediaUrl && !audioDataUrl) {
      toast.error("Unggah video/gambar atau audio terlebih dahulu.");
      return;
    }

    setIsComposing(true);
    try {
      const composed = await composeSquareAudioSticker({
        mediaUrl,
        mediaKind,
        audioUrl: audioDataUrl,
        videoStart,
        videoEnd,
        audioStart,
        audioEnd,
        memeText,
      });
      const ext = composed.mimeType.includes("mp4") ? "mp4" : "webm";
      triggerBlobDownload(composed.videoBlob, `mori-sticker-1x1-${Date.now()}.${ext}`);
      triggerBlobDownload(composed.webpBlob, `mori-sticker-${Date.now()}.webp`);
      toast.success("Video stiker 1:1 dan WebP berhasil diunduh.");
    } catch {
      toast.error("Gagal mengekspor video stiker.");
    } finally {
      setIsComposing(false);
    }
  };

  const handleProcessQueue = async (deliveryMode: "wa" | "local") => {
    if (queue.length === 0) return;

    if (deliveryMode === "wa" && (!WA_BACKEND_URL || waStatus !== "active")) {
      toast.error("Hubungkan WhatsApp di tab Koneksi WA terlebih dahulu.");
      setAudioTab("connect");
      return;
    }

    const normalizedPhone = normalizeWaPhone(waPhone);
    setBatchProgress({ active: true, current: 0, total: queue.length });

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      if (typeof item.id !== "number") continue;

      setBatchProgress({ active: true, current: i + 1, total: queue.length });
      await updateStickerQueueItem(item.id, { status: "building" });
      await loadQueue();

      if (deliveryMode === "wa") {
        await updateStickerQueueItem(item.id, { status: "sending" });
        await loadQueue();

        const form = new FormData();
        form.append("phoneNumber", normalizedPhone);
        if (item.videoBlob) {
          form.append("media", item.videoBlob, `sticker-${i + 1}.webm`);
        } else if (item.coverDataUrl) {
          const res = await fetch(item.coverDataUrl);
          form.append("media", await res.blob(), `sticker-${i + 1}.webp`);
        }
        if (item.audioDataUrl) {
          const aRes = await fetch(item.audioDataUrl);
          form.append("audio", await aRes.blob(), `audio-${i + 1}.mp3`);
        }
        form.append("audioStart", String(item.audioStart));
        form.append("audioEnd", String(item.audioEnd));
        form.append("memeText", item.memeText);

        await fetch(`${WA_BACKEND_URL}/send-audio-sticker`, {
          method: "POST",
          body: form,
        });
      } else {
        if (item.videoBlob) {
          const ext = item.videoBlob.type.includes("mp4") ? "mp4" : "webm";
          triggerBlobDownload(item.videoBlob, `mori-sticker-${i + 1}.${ext}`);
        }
        if (item.coverDataUrl) {
          const res = await fetch(item.coverDataUrl);
          triggerBlobDownload(await res.blob(), `mori-sticker-${i + 1}.webp`);
        }
        if (item.audioDataUrl) {
          const res = await fetch(item.audioDataUrl);
          triggerBlobDownload(await res.blob(), `mori-audio-${i + 1}.mp3`);
        }
      }

      await updateStickerQueueItem(item.id, { status: "sent" });
      await addHistoryItem({
        type: "sticker",
        title: `WA Sticker: ${item.title}`,
        sourceUrl: "local://sticker-studio",
        thumbnailDataUrl: item.coverDataUrl,
        mediaType: "audio",
        aspectRatio: 1,
      });
      await loadQueue();
    }

    setBatchProgress({ active: false, current: 0, total: 0 });
    toast.success(
      deliveryMode === "wa"
        ? "Semua stiker berhasil dikirim ke WhatsApp Anda!"
        : "Paket stiker lokal berhasil diunduh."
    );
  };

  const handleRequestPairing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!WA_BACKEND_URL) {
      toast.error("Server WA belum dihubungkan oleh admin.");
      return;
    }

    const cleanedPhone = normalizeWaPhone(waPhone);
    if (cleanedPhone.length < 9) {
      toast.error("Masukkan nomor WhatsApp yang valid (contoh: 62812... atau 0812...).");
      return;
    }

    setWaStatus("pairing");
    setPairingCode(null);
    try {
      const res = await fetch(`${WA_BACKEND_URL}/pair`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phoneNumber: cleanedPhone }),
      });
      const data = (await res.json()) as {
        connected?: boolean;
        pairingCode?: string | null;
        user?: { id?: string };
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal meminta kode pairing.");

      if (data.connected) {
        setWaStatus("active");
        setWaConnectedUser(data.user?.id?.split(":")[0] || cleanedPhone);
        setPollingPhone(null);
        toast.success("Terhubung ke WhatsApp ✓");
      } else if (data.pairingCode) {
        setPairingCode(data.pairingCode);
        setPollingPhone(cleanedPhone);
        setWaStatus("offline");
        toast.success("Kode pairing diterima! Masukkan di WhatsApp Anda.");
      }
    } catch (err) {
      setWaStatus("offline");
      toast.error(
        err instanceof Error ? err.message : "Gagal menghubungi server WhatsApp."
      );
    }
  };

  const handleExportStaticWebp = () => {
    const canvas = staticCanvasRef.current;
    if (!canvas) return;
    canvas.toBlob(
      async (blob) => {
        if (!blob) return;
        triggerBlobDownload(blob, `mori-sticker-${Date.now()}.webp`);
        await addHistoryItem({
          type: "sticker",
          title: overlayText.trim()
            ? `Sticker: ${overlayText.trim()}`
            : "Photo Sticker (512x512 WebP)",
          sourceUrl: "local://sticker-studio",
          thumbnailDataUrl: canvas.toDataURL("image/webp", 0.8),
          mediaType: "image",
          aspectRatio: 1,
        });
        toast.success("Exported 512x512 WebP sticker.");
      },
      "image/webp",
      0.92
    );
  };

  const STATUS_LABEL: Record<StickerQueueItem["status"], string> = {
    ready: "Siap",
    building: "Merakit...",
    sending: "Mengirim...",
    sent: "Terkirim ✓",
  };

  return (
    <PageTransition>
      <div className="space-y-6 py-4 sm:py-6">
        <audio ref={audioPreviewRef} className="hidden" />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-3.5 min-h-[44px] rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface)] text-sm font-semibold text-[var(--text)] brutal-interactive"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>{td("backHome")}</span>
          </Link>

          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-bold">
            {waStatus === "active" ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-[var(--success)]" />
                <span>Terhubung ke WA: +{waConnectedUser}</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                <span>Mode Lokal (Offline Ready)</span>
              </>
            )}
          </span>
        </div>

        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {t("subtitle")}
          </p>
        </div>

        {/* Studio Mode Switcher */}
        <div className="flex flex-wrap gap-2" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "audio"}
            onClick={() => setMode("audio")}
            className={[
              "inline-flex items-center gap-2 px-4 min-h-[44px] rounded-[10px] border-2 border-[var(--border)] text-sm font-bold cursor-pointer transition-colors",
              mode === "audio"
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "bg-[var(--surface)] text-[var(--text)]",
            ].join(" ")}
          >
            <Music className="w-4 h-4" aria-hidden="true" />
            <span>{t("modeAudio")}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === "photo"}
            onClick={() => setMode("photo")}
            className={[
              "inline-flex items-center gap-2 px-4 min-h-[44px] rounded-[10px] border-2 border-[var(--border)] text-sm font-bold cursor-pointer transition-colors",
              mode === "photo"
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "bg-[var(--surface)] text-[var(--text)]",
            ].join(" ")}
          >
            <ImageIcon className="w-4 h-4" aria-hidden="true" />
            <span>{t("modePhoto")}</span>
          </button>
        </div>

        {mode === "audio" ? (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: "build", label: t("tabBuild"), icon: Film },
                  {
                    id: "queue",
                    label: `${t("tabQueue")} (${queue.length})`,
                    icon: ListChecks,
                  },
                  { id: "connect", label: t("tabConnect"), icon: Smartphone },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = audioTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAudioTab(tab.id)}
                    className={[
                      "relative inline-flex items-center gap-2 px-4 min-h-[44px] rounded-full border-2 border-[var(--border)] text-xs sm:text-sm font-bold cursor-pointer",
                      active
                        ? "text-[var(--on-accent)]"
                        : "bg-[var(--surface)] text-[var(--text)]",
                    ].join(" ")}
                  >
                    {active ? (
                      <motion.span
                        layoutId="sticker-audio-subtab"
                        className="absolute inset-0 rounded-full bg-[var(--accent)] -z-10"
                      />
                    ) : null}
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {audioTab === "build" ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <BrutalCard padding="lg" className="lg:col-span-7 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="brutal-btn inline-flex items-center justify-center gap-2 px-4 bg-[var(--surface-muted)] text-[var(--text)] text-sm font-semibold cursor-pointer">
                      <Upload className="w-4 h-4" aria-hidden="true" />
                      <span className="truncate">
                        {mediaFile ? mediaFile.name : "Upload Video / Foto"}
                      </span>
                      <input
                        type="file"
                        accept="video/*,image/*"
                        className="sr-only"
                        onChange={handleMediaUpload}
                      />
                    </label>

                    <label className="brutal-btn inline-flex items-center justify-center gap-2 px-4 bg-[var(--surface-muted)] text-[var(--text)] text-sm font-semibold cursor-pointer">
                      <Music className="w-4 h-4" aria-hidden="true" />
                      <span className="truncate">
                        {audioFile ? audioFile.name : "Upload Track Audio"}
                      </span>
                      <input
                        ref={audioInputRef}
                        type="file"
                        accept="audio/*"
                        className="sr-only"
                        onChange={handleAudioUpload}
                      />
                    </label>
                  </div>

                  {audioFile ? (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold">
                      <span className="inline-flex items-center gap-1.5 text-[var(--success)]">
                        <CheckCircle2 className="w-4 h-4" />
                        Audio Siap ({audioDuration || "?"}s)
                      </span>
                      <button
                        type="button"
                        onClick={() => audioInputRef.current?.click()}
                        className="underline cursor-pointer"
                      >
                        Ganti Audio
                      </button>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <BrutalInput
                      label="Mulai Video (s)"
                      type="number"
                      min={0}
                      max={300}
                      value={videoStart}
                      onChange={(e) => setVideoStart(Number(e.target.value) || 0)}
                    />
                    <BrutalInput
                      label="Selesai Video (s)"
                      type="number"
                      min={1}
                      max={300}
                      value={videoEnd}
                      onChange={(e) => setVideoEnd(Number(e.target.value) || 1)}
                    />
                    <BrutalInput
                      label="Mulai Audio (s)"
                      type="number"
                      min={0}
                      max={300}
                      value={audioStart}
                      onChange={(e) => setAudioStart(Number(e.target.value) || 0)}
                    />
                    <BrutalInput
                      label="Selesai Audio (s)"
                      type="number"
                      min={1}
                      max={300}
                      value={audioEnd}
                      onChange={(e) => setAudioEnd(Number(e.target.value) || 1)}
                    />
                  </div>

                  <BrutalInput
                    label="Teks Meme (Opsional)"
                    value={memeText}
                    onChange={(e) => setMemeText(e.target.value)}
                    placeholder="Contoh: MANTAP"
                  />

                  <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 pt-2">
                    <BrutalButton
                      variant="secondary"
                      onClick={handleCheckVideoAndAudio}
                      className="w-full sm:w-auto"
                    >
                      <Play className="w-4 h-4" aria-hidden="true" />
                      <span>Cek Video + Audio</span>
                    </BrutalButton>

                    <BrutalButton
                      disabled={isComposing}
                      onClick={handleAddToQueue}
                      className="w-full sm:w-auto"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {isComposing ? "Merakit 1:1..." : "Tambah ke Antrean"}
                      </span>
                    </BrutalButton>

                    <BrutalButton
                      variant="secondary"
                      disabled={isComposing}
                      onClick={handleDownloadDirectSticker}
                      className="w-full sm:w-auto"
                    >
                      <Download className="w-4 h-4" aria-hidden="true" />
                      <span>Unduh Video Stiker</span>
                    </BrutalButton>
                  </div>
                </BrutalCard>

                {/* Live 1:1 Square Cropped Preview */}
                <BrutalCard
                  padding="lg"
                  className="lg:col-span-5 flex flex-col items-center justify-center gap-3"
                >
                  <div className="relative w-full aspect-square max-w-[320px] mx-auto rounded-[12px] border-2 border-[var(--border)] bg-black overflow-hidden">
                    {mediaKind === "video" && mediaUrl ? (
                      <video
                        ref={liveVideoRef}
                        src={mediaUrl}
                        autoPlay
                        loop
                        muted
                        playsInline
                        className="w-full h-full object-cover block"
                      />
                    ) : mediaKind === "image" && mediaUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={mediaUrl}
                        alt="1:1 Sticker Preview"
                        className="w-full h-full object-cover block"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-[var(--surface-muted)] text-xs font-semibold text-[var(--text-muted)]">
                        Preview 1:1 (512x512)
                      </div>
                    )}

                    {memeText.trim() ? (
                      <div className="absolute inset-x-3 bottom-3 text-center pointer-events-none">
                        <span
                          className="text-2xl font-black uppercase tracking-wide text-white"
                          style={{
                            textShadow:
                              "-2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000, 2px 2px 0 #000",
                          }}
                        >
                          {memeText}
                        </span>
                      </div>
                    ) : null}
                  </div>
                  <p className="text-xs font-mono text-[var(--text-muted)]">
                    Live 1:1 Crop ·{" "}
                    {Math.min(10, Math.max(1, audioEnd - audioStart))}s Audio
                  </p>
                </BrutalCard>
              </div>
            ) : audioTab === "queue" ? (
              <BrutalCard padding="lg" className="space-y-4">
                {batchProgress.active ? (
                  <div className="space-y-2 p-3 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)]">
                    <div className="flex justify-between text-xs font-bold">
                      <span>
                        Mengirim Stiker {batchProgress.current} dari{" "}
                        {batchProgress.total}
                      </span>
                      <span>
                        {Math.round(
                          (batchProgress.current / batchProgress.total) * 100
                        )}
                        %
                      </span>
                    </div>
                    <div className="w-full h-3 rounded-full border-2 border-[var(--border)] bg-[var(--surface)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent)] transition-all"
                        style={{
                          width: `${(batchProgress.current / batchProgress.total) * 100}%`,
                        }}
                      />
                    </div>
                  </div>
                ) : null}

                {queue.length === 0 ? (
                  <div className="py-10 text-center text-sm text-[var(--text-muted)]">
                    Antrean kosong. Tambahkan stiker dari tab Buat Stiker.
                  </div>
                ) : (
                  <div className="space-y-3">
                    <AnimatePresence mode="popLayout">
                      {queue.map((item) => (
                        <motion.div
                          key={item.id}
                          layout
                          initial={{ opacity: 0, scale: 0.96 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.95 }}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)]"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {item.coverDataUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.coverDataUrl}
                                alt={item.title}
                                className="w-12 h-12 rounded-lg border-2 border-[var(--border)] object-cover shrink-0"
                              />
                            ) : null}
                            <div className="min-w-0">
                              <p className="font-bold text-sm text-[var(--text)] truncate">
                                {item.title}
                              </p>
                              <p className="text-xs font-mono text-[var(--text-muted)]">
                                {Math.max(1, item.audioEnd - item.audioStart)}s ·{" "}
                                {item.audioName}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="px-2.5 py-1 rounded-full border-2 border-[var(--border)] bg-[var(--surface)] text-xs font-bold">
                              {STATUS_LABEL[item.status]}
                            </span>

                            {item.videoBlob ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewItem({
                                    title: item.title,
                                    videoUrl: URL.createObjectURL(
                                      item.videoBlob!
                                    ),
                                  })
                                }
                                aria-label="Preview stiker"
                                className="min-h-[44px] px-3 rounded-lg border-2 border-[var(--border)] bg-[var(--surface)] text-xs font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-[var(--accent)] hover:text-[var(--on-accent)]"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Preview</span>
                              </button>
                            ) : null}

                            <button
                              type="button"
                              onClick={async () => {
                                if (typeof item.id === "number") {
                                  await deleteStickerQueueItem(item.id);
                                  await loadQueue();
                                }
                              }}
                              aria-label="Hapus item antrean"
                              className="min-h-[44px] min-w-[44px] rounded-lg border-2 border-[var(--border)] bg-[var(--surface)] text-[var(--danger)] flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                )}

                {queue.length > 0 ? (
                  <div className="flex flex-col sm:flex-row flex-wrap gap-3 pt-2">
                    <BrutalButton
                      disabled={batchProgress.active}
                      onClick={() => handleProcessQueue("wa")}
                      className="w-full sm:w-auto"
                    >
                      <Send className="w-4 h-4" aria-hidden="true" />
                      <span>Kirim Semua ke WA Saya</span>
                    </BrutalButton>
                    <BrutalButton
                      variant="secondary"
                      disabled={batchProgress.active}
                      onClick={() => handleProcessQueue("local")}
                      className="w-full sm:w-auto"
                    >
                      <Download className="w-4 h-4" aria-hidden="true" />
                      <span>Unduh Paket Lokal</span>
                    </BrutalButton>
                    <BrutalButton
                      variant="danger"
                      disabled={batchProgress.active}
                      onClick={async () => {
                        await clearStickerQueue();
                        await loadQueue();
                        toast.success("Antrean dikosongkan.");
                      }}
                      className="w-full sm:w-auto"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                      <span>Kosongkan Antrean</span>
                    </BrutalButton>
                  </div>
                ) : null}
              </BrutalCard>
            ) : (
              <BrutalCard padding="lg" className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[var(--text)]">
                      Koneksi WhatsApp
                    </h2>
                    <p className="text-sm text-[var(--text-muted)]">
                      Masukkan nomor WhatsApp Anda untuk menerima stiker 1:1 dan audio langsung ke chat.
                    </p>
                  </div>

                  <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-bold">
                    <span
                      className={[
                        "w-2.5 h-2.5 rounded-full",
                        waStatus === "active" || serverReady
                          ? "bg-[var(--success)]"
                          : "bg-[var(--text-muted)]",
                      ].join(" ")}
                    />
                    <span>
                      {waStatus === "active"
                        ? "Terhubung ke WhatsApp ✓"
                        : WA_BACKEND_URL && serverReady
                          ? "Server WA Siap"
                          : "Server WA Belum Dihubungkan Admin"}
                    </span>
                  </span>
                </div>

                <form
                  onSubmit={handleRequestPairing}
                  className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
                >
                  <div className="flex-1">
                    <BrutalInput
                      label="Nomor WhatsApp (Contoh: 62812...)"
                      placeholder="081234567890 atau 6281234567890"
                      value={waPhone}
                      onChange={(e) => setWaPhone(e.target.value)}
                    />
                  </div>
                  <BrutalButton
                    type="submit"
                    disabled={!WA_BACKEND_URL || waStatus === "pairing"}
                    className="w-full sm:w-auto shrink-0"
                  >
                    <QrCode className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {waStatus === "pairing"
                        ? "Meminta Kode..."
                        : "Minta Kode Pairing"}
                    </span>
                  </BrutalButton>
                </form>

                {pairingCode ? (
                  <div className="p-4 rounded-[12px] border-2 border-[var(--border)] bg-[var(--surface-muted)] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold">
                        Kode Pairing WhatsApp:
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-xl font-mono font-bold tracking-widest px-3 py-1 rounded-lg border-2 border-[var(--border)] bg-[var(--surface)]">
                          {pairingCode}
                        </span>
                        <BrutalButton
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            await navigator.clipboard.writeText(pairingCode);
                            toast.success("Kode pairing disalin!");
                          }}
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </BrutalButton>
                      </div>
                    </div>
                    <p className="text-xs text-[var(--text-muted)]">
                      Buka WhatsApp -&gt; Perangkat Tertaut -&gt; Tautkan Perangkat -&gt; Tautkan dengan Nomor Telepon, lalu masukkan kode di atas.
                    </p>
                  </div>
                ) : !WA_BACKEND_URL ? (
                  <div className="p-4 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs text-[var(--text-muted)]">
                    Fitur kirim langsung ke WhatsApp sedang menunggu konfigurasi server oleh admin. Anda tetap dapat merakit dan mengunduh video stiker 1:1 &amp; WebP secara offline di tab Buat Stiker atau Antrean.
                  </div>
                ) : null}
              </BrutalCard>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <BrutalCard padding="lg" className="lg:col-span-6 space-y-4">
              <label className="brutal-btn inline-flex items-center justify-center gap-2 px-4 bg-[var(--surface-muted)] text-[var(--text)] font-semibold cursor-pointer w-full">
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>{t("uploadPhoto")}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={handleStaticPhotoUpload}
                />
              </label>

              <BrutalInput
                label={t("textOverlay")}
                value={overlayText}
                onChange={(e) => setOverlayText(e.target.value)}
                placeholder="Type sticker caption..."
              />

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5 text-sm font-semibold">
                  <span>{t("textColor")}</span>
                  <input
                    type="color"
                    value={textColor}
                    onChange={(e) => setTextColor(e.target.value)}
                    className="w-full h-11 rounded-lg border-2 border-[var(--border)] bg-[var(--surface)] cursor-pointer p-1"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-sm font-semibold">
                  <span>{t("outlineColor")}</span>
                  <input
                    type="color"
                    value={outlineColor}
                    onChange={(e) => setOutlineColor(e.target.value)}
                    className="w-full h-11 rounded-lg border-2 border-[var(--border)] bg-[var(--surface)] cursor-pointer p-1"
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <span className="text-sm font-semibold text-[var(--text)]">
                  {t("textPosition")}
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(["top", "center", "bottom"] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => setTextPos(pos)}
                      className={[
                        "min-h-[44px] rounded-lg border-2 border-[var(--border)] text-xs font-bold uppercase cursor-pointer",
                        textPos === pos
                          ? "bg-[var(--accent)] text-[var(--on-accent)]"
                          : "bg-[var(--surface-muted)] text-[var(--text)]",
                      ].join(" ")}
                    >
                      {pos}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-3 min-h-[44px] cursor-pointer text-sm font-medium text-[var(--text)]">
                <input
                  type="checkbox"
                  checked={removeLightBg}
                  onChange={(e) => setRemoveLightBg(e.target.checked)}
                  className="w-5 h-5 accent-[var(--accent)]"
                />
                <span>{t("removeBg")}</span>
              </label>

              <BrutalButton fullWidth onClick={handleExportStaticWebp}>
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{t("exportWebp")}</span>
              </BrutalButton>
            </BrutalCard>

            <BrutalCard
              padding="lg"
              className="lg:col-span-6 flex flex-col items-center justify-center gap-3"
            >
              <div className="w-full max-w-[320px] aspect-square rounded-[12px] border-2 border-[var(--border)] bg-[var(--surface-muted)] overflow-hidden flex items-center justify-center p-2">
                <canvas
                  ref={staticCanvasRef}
                  className="w-full h-full object-contain"
                />
              </div>
              <span className="text-xs font-mono text-[var(--text-muted)]">
                512 x 512 px · WebP Preview
              </span>
            </BrutalCard>
          </div>
        )}

        {/* Queue Preview Modal */}
        {previewItem ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={previewItem.title}
            className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
            onClick={() => {
              URL.revokeObjectURL(previewItem.videoUrl);
              setPreviewItem(null);
            }}
          >
            <div
              className="brutal-card p-4 w-full max-w-sm space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-sm truncate">
                  {previewItem.title}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(previewItem.videoUrl);
                    setPreviewItem(null);
                  }}
                  aria-label="Tutup preview"
                  className="min-h-[40px] min-w-[40px] rounded-lg border-2 border-[var(--border)] bg-[var(--surface-muted)] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="w-full aspect-square rounded-lg border-2 border-[var(--border)] bg-black overflow-hidden">
                <video
                  src={previewItem.videoUrl}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className="w-full h-full object-contain block"
                />
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </PageTransition>
  );
}
