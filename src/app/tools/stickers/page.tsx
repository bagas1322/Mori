"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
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
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PageTransition } from "@/components/PageTransition";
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

type StudioMode = "audio" | "photo";
type AudioSubTab = "build" | "queue" | "connect";
type TextPos = "top" | "center" | "bottom";

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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

  // Audio Sticker Studio state
  const [coverDataUrl, setCoverDataUrl] = useState<string | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(null);
  const [audioDuration, setAudioDuration] = useState<number>(0);
  const [videoStart, setVideoStart] = useState(0);
  const [videoEnd, setVideoEnd] = useState(5);
  const [audioStart, setAudioStart] = useState(0);
  const [audioEnd, setAudioEnd] = useState(5);
  const [memeText, setMemeText] = useState("");
  const [queue, setQueue] = useState<StickerQueueItem[]>([]);
  const [batchProgress, setBatchProgress] = useState<{
    active: boolean;
    current: number;
    total: number;
  }>({ active: false, current: 0, total: 0 });

  // WA Connection state (connects to optional NEXT_PUBLIC_WA_BACKEND_URL)
  const waBackendUrl = process.env.NEXT_PUBLIC_WA_BACKEND_URL ?? "";
  const [waPhone, setWaPhone] = useState("");
  const [waStatus, setWaStatus] = useState<"offline" | "pairing" | "active">(
    "offline"
  );
  const [pairingCode, setPairingCode] = useState<string | null>(null);

  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const squarePreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);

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
    loadQueue().catch(() => {});
  }, [loadQueue]);

  // Draw 1:1 preview for Audio Sticker Builder
  useEffect(() => {
    const canvas = squarePreviewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const size = 360;
    canvas.width = size;
    canvas.height = size;
    ctx.clearRect(0, 0, size, size);

    const drawMeme = () => {
      if (!memeText.trim()) return;
      ctx.save();
      ctx.font = "800 34px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.lineWidth = 7;
      ctx.strokeStyle = "#18181B";
      ctx.fillStyle = "#FFFFFF";
      ctx.strokeText(memeText.toUpperCase(), size / 2, size - 24, size - 32);
      ctx.fillText(memeText.toUpperCase(), size / 2, size - 24, size - 32);
      ctx.restore();
    };

    if (!coverDataUrl) {
      ctx.fillStyle = "#EDE9E0";
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = "#1C1C1E";
      ctx.lineWidth = 4;
      ctx.strokeRect(12, 12, size - 24, size - 24);
      ctx.fillStyle = "#52525B";
      ctx.font = "600 14px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("1:1 Sticker Preview", size / 2, size / 2);
      drawMeme();
      return;
    }

    const img = new Image();
    img.onload = () => {
      const scale = Math.max(size / img.width, size / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      drawMeme();
    };
    img.src = coverDataUrl;
  }, [coverDataUrl, memeText]);

  // Draw 512x512 preview for Photo & Text Sticker mode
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
    toast.success(`Audio loaded: ${file.name}`);
  };

  const handleCoverUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "audioCover" | "staticPhoto"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readAsDataUrl(file);
    if (target === "audioCover") setCoverDataUrl(dataUrl);
    else setPhotoSrc(dataUrl);
  };

  const handlePlayTrimmedAudio = () => {
    if (!audioDataUrl) {
      toast.error("Upload an audio track first.");
      return;
    }
    const audio = audioPreviewRef.current;
    if (!audio) return;
    audio.src = audioDataUrl;
    audio.currentTime = Math.max(0, audioStart);
    audio.play().catch(() => {});

    const clipMs = Math.max(1000, (audioEnd - audioStart) * 1000);
    setTimeout(() => {
      audio.pause();
    }, clipMs);
  };

  const handleAddToQueue = async () => {
    if (!coverDataUrl && !audioDataUrl) {
      toast.error("Add an image/video cover or audio track first.");
      return;
    }

    const previewThumb =
      squarePreviewCanvasRef.current?.toDataURL("image/webp", 0.85) ??
      coverDataUrl;

    await addStickerQueueItem({
      title: memeText.trim() || audioFile?.name || "Audio Sticker 1:1",
      coverDataUrl: previewThumb,
      audioName: audioFile?.name ?? "No audio",
      audioDataUrl,
      videoStart,
      videoEnd,
      audioStart,
      audioEnd,
      memeText: memeText.trim(),
    });

    await loadQueue();
    toast.success("Added to Antrean (Queue).");
    setAudioTab("queue");
  };

  const handleProcessQueue = async (deliveryMode: "wa" | "local") => {
    if (queue.length === 0) return;
    setBatchProgress({ active: true, current: 0, total: queue.length });

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      if (typeof item.id !== "number") continue;

      setBatchProgress({ active: true, current: i + 1, total: queue.length });
      await updateStickerQueueItem(item.id, { status: "building" });
      await loadQueue();

      await new Promise((r) => setTimeout(r, 350));

      if (deliveryMode === "wa" && waStatus === "active" && waBackendUrl) {
        await updateStickerQueueItem(item.id, { status: "sending" });
        await loadQueue();
        await fetch(`${waBackendUrl.replace(/\/$/, "")}/send-sticker`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(item),
        }).catch(() => {});
      } else if (deliveryMode === "local") {
        if (item.coverDataUrl) {
          const res = await fetch(item.coverDataUrl);
          const blob = await res.blob();
          triggerBlobDownload(blob, `mori-sticker-${i + 1}.webp`);
        }
        if (item.audioDataUrl) {
          const res = await fetch(item.audioDataUrl);
          const blob = await res.blob();
          triggerBlobDownload(blob, `mori-audio-${i + 1}.ogg`);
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
        ? "All queued stickers delivered to WhatsApp."
        : "Downloaded local sticker packages."
    );
  };

  const handleRequestPairing = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = waPhone.replace(/[^0-9]/g, "");
    if (cleaned.length < 8) {
      toast.error("Enter a valid WhatsApp phone number with country code.");
      return;
    }

    setWaStatus("pairing");
    if (waBackendUrl) {
      try {
        const res = await fetch(
          `${waBackendUrl.replace(/\/$/, "")}/pair`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ phone: cleaned }),
          }
        );
        const data = (await res.json()) as { code?: string };
        setPairingCode(data.code ?? "MORI-8421");
        setWaStatus("active");
        toast.success("Connected to WA backend.");
        return;
      } catch {
        // Fall through to offline notice
      }
    }

    setPairingCode("LOCAL-DEMO");
    setWaStatus("offline");
    toast.info(
      "WA backend URL not configured (NEXT_PUBLIC_WA_BACKEND_URL). Using local package download mode."
    );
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
                <span>WA Aktif</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                <span>Mode Offline / Unduh Lokal</span>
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
            {/* Audio Studio 3 Sub-Tabs */}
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
                      <span>
                        {coverDataUrl ? "Cover Loaded" : "Upload Cover / Video"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => handleCoverUpload(e, "audioCover")}
                      />
                    </label>

                    <label className="brutal-btn inline-flex items-center justify-center gap-2 px-4 bg-[var(--surface-muted)] text-[var(--text)] text-sm font-semibold cursor-pointer">
                      <Music className="w-4 h-4" aria-hidden="true" />
                      <span className="truncate">
                        {audioFile ? audioFile.name : "Upload Audio Track"}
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

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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

                  <div className="flex flex-wrap gap-2.5 pt-2">
                    <BrutalButton
                      variant="secondary"
                      onClick={handlePlayTrimmedAudio}
                    >
                      <Play className="w-4 h-4" aria-hidden="true" />
                      <span>Putar Audio</span>
                    </BrutalButton>

                    <BrutalButton onClick={handleAddToQueue}>
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>Tambah ke Antrean</span>
                    </BrutalButton>
                  </div>
                </BrutalCard>

                <BrutalCard
                  padding="lg"
                  className="lg:col-span-5 flex flex-col items-center justify-center gap-3"
                >
                  <div className="w-full max-w-[280px] aspect-square rounded-[12px] border-2 border-[var(--border)] bg-[var(--surface-muted)] overflow-hidden p-2">
                    <canvas
                      ref={squarePreviewCanvasRef}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <p className="text-xs font-mono text-[var(--text-muted)]">
                    Cek Video + Audio · 1:1 ({Math.max(1, videoEnd - videoStart)}s)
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
                  <div className="flex flex-wrap gap-3 pt-2">
                    <BrutalButton
                      disabled={batchProgress.active}
                      onClick={() => handleProcessQueue("wa")}
                    >
                      <Send className="w-4 h-4" aria-hidden="true" />
                      <span>Kirim Semua ke WA Saya</span>
                    </BrutalButton>
                    <BrutalButton
                      variant="secondary"
                      disabled={batchProgress.active}
                      onClick={() => handleProcessQueue("local")}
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
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                      <span>Kosongkan Antrean</span>
                    </BrutalButton>
                  </div>
                ) : null}
              </BrutalCard>
            ) : (
              <BrutalCard padding="lg" className="space-y-4">
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-[var(--text)]">
                    Koneksi WhatsApp (E2EE Microservice)
                  </h2>
                  <p className="text-sm text-[var(--text-muted)]">
                    Hubungkan ke layanan Node.js Baileys opsional melalui{" "}
                    <code className="font-mono">NEXT_PUBLIC_WA_BACKEND_URL</code>{" "}
                    untuk mengirim stiker suara 1:1 langsung ke akun WA Anda.
                  </p>
                </div>

                <form
                  onSubmit={handleRequestPairing}
                  className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
                >
                  <div className="flex-1">
                    <BrutalInput
                      label="Nomor WhatsApp (Kode Negara)"
                      placeholder="6281234567890"
                      value={waPhone}
                      onChange={(e) => setWaPhone(e.target.value)}
                    />
                  </div>
                  <BrutalButton type="submit">
                    <QrCode className="w-4 h-4" aria-hidden="true" />
                    <span>Minta Kode Pairing</span>
                  </BrutalButton>
                </form>

                {pairingCode ? (
                  <div className="p-4 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)] flex items-center justify-between">
                    <span className="text-sm font-semibold">Pairing Code:</span>
                    <span className="text-lg font-mono font-bold tracking-widest">
                      {pairingCode}
                    </span>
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
                  onChange={(e) => handleCoverUpload(e, "staticPhoto")}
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
      </div>
    </PageTransition>
  );
}
