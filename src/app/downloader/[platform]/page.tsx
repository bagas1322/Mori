"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, notFound } from "next/navigation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Download,
  Music,
  Image as ImageIcon,
  AlertCircle,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { BrutalButton } from "@/components/ui/BrutalButton";
import { BrutalInput } from "@/components/ui/BrutalInput";
import { addHistoryItem, type PlatformId } from "@/lib/db";
import {
  captureVideoCoverBlob,
  fetchMediaAsBlob,
  toProxiedPreviewUrl,
} from "@/lib/mediaCover";
import { useStopMediaOnLeave } from "@/lib/useStopMediaOnLeave";
import type { DownloadMetadata } from "@/app/api/download/route";
import type { MediaItem } from "@/types/mori";

const PLATFORM_META: Partial<
  Record<
    Exclude<PlatformId, "spotify">,
    { name: string; hint: string }
  >
> = {
  tiktok: {
    name: "TikTok",
    hint: "Mendukung tiktok.com, vt.tiktok.com, dan slideshow foto",
  },
  instagram: {
    name: "Instagram",
    hint: "Mendukung Reels, Post (/p/), dan Carousel multi-slide",
  },
  x: {
    name: "X (Twitter)",
    hint: "Mendukung tautan status x.com dan twitter.com (foto, GIF, video)",
  },
  youtube: {
    name: "YouTube",
    hint: "Mendukung youtube.com, youtu.be, dan Shorts",
  },
};

async function tryBrowserInstagramCobalt(
  rawUrl: string
): Promise<DownloadMetadata | null> {
  const m = rawUrl.match(
    /instagram\.com\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i
  );
  if (!m) return null;
  const kind = m[1].toLowerCase();
  const shortcode = m[2];
  const isReel = kind === "reel" || kind === "reels";
  const canonicalUrl = `https://www.instagram.com/${isReel ? "reel" : "p"}/${shortcode}/`;

  try {
    const dirRes = await fetch(
      "https://instances.cobalt.best/api/instances.json",
      { signal: AbortSignal.timeout(4000) }
    );
    if (!dirRes.ok) return null;
    const list = (await dirRes.json()) as Array<{
      api?: string;
      api_online?: boolean;
      auth?: boolean;
      services?: Record<string, boolean>;
    }>;
    const healthy = list
      .filter(
        (i) => i.api_online && i.auth === false && i.services?.instagram && i.api
      )
      .slice(0, 5);
    if (healthy.length === 0) return null;

    const winner = await Promise.any(
      healthy.map(async (inst) => {
        const apiUrl = inst.api!.startsWith("http")
          ? inst.api!
          : `https://${inst.api}/`;
        const r = await fetch(apiUrl, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ url: canonicalUrl }),
          signal: AbortSignal.timeout(6000),
        });
        if (!r.ok) throw new Error("Cobalt failed");
        const j = (await r.json()) as {
          status?: string;
          url?: string;
          picker?: Array<{ type?: string; url: string }>;
        };
        const rawList =
          j.status === "picker" && Array.isArray(j.picker) && j.picker.length > 0
            ? j.picker.map((p) => ({
                type: (p.type === "video" || p.type === "gif"
                  ? "video"
                  : "image") as "video" | "image",
                url: p.url,
              }))
            : (j.status === "tunnel" || j.status === "redirect") && j.url
              ? [{ type: (isReel ? "video" : "image") as "video" | "image", url: j.url }]
              : [];
        if (rawList.length === 0) throw new Error("Empty Cobalt");
        return rawList;
      })
    );

    const items: MediaItem[] = winner.map((w, idx) => {
      const ext = w.type === "video" ? "mp4" : "jpg";
      const proxied = `/api/proxy-download?url=${encodeURIComponent(
        w.url
      )}&download=0`;
      return {
        index: idx + 1,
        type: w.type,
        url: proxied,
        thumbnail: proxied,
        width: 1080,
        height: w.type === "video" ? 1920 : 1350,
        downloadUrl: `/api/proxy-download?url=${encodeURIComponent(
          w.url
        )}&filename=${encodeURIComponent(
          `mori-ig-${shortcode}-slide-${idx + 1}.${ext}`
        )}&download=1`,
      };
    });

    const firstVideo = items.find((i) => i.type === "video");
    return {
      id: shortcode,
      platform: "instagram",
      title: `Instagram Post (${shortcode})`,
      author: "@instagram",
      mediaType: firstVideo ? "video" : "image",
      width: items[0].width,
      height: items[0].height,
      previewUrl: items[0].url,
      videoUrl: firstVideo?.url || "",
      audioUrl: firstVideo?.url || "",
      items,
      sourceUrl: canonicalUrl,
    };
  } catch {
    return null;
  }
}

function PlatformDownloaderContent() {
  const params = useParams<{ platform: string }>();
  const platformKey = params?.platform as Exclude<PlatformId, "spotify">;
  const meta = PLATFORM_META[platformKey];

  const t = useTranslations("downloader");

  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState<string | undefined>(undefined);
  const [isFetching, setIsFetching] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stepLabel, setStepLabel] = useState("");
  const [result, setResult] = useState<DownloadMetadata | null>(null);
  const [detectedRatio, setDetectedRatio] = useState<number | null>(null);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [batchStatus, setBatchStatus] = useState<string | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useStopMediaOnLeave(videoRef);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  useEffect(() => {
    const slides = result?.items ?? [];
    if (slides.length <= 1) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "ArrowLeft") {
        setActiveSlideIndex((idx) => (idx - 1 + slides.length) % slides.length);
      } else if (ev.key === "ArrowRight") {
        setActiveSlideIndex((idx) => (idx + 1) % slides.length);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [result]);

  if (!meta) {
    notFound();
  }

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrl(text.trim());
        setUrlError(undefined);
      }
    } catch {
      toast.error("Izin clipboard ditolak. Tempel tautan secara manual.");
    }
  };

  const startFetch = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = url.trim();
    if (!cleaned || !/^https?:\/\/.+/i.test(cleaned)) {
      setUrlError(t("invalidUrl", { platform: meta.name }));
      return;
    }

    setUrlError(undefined);
    setResult(null);
    setDetectedRatio(null);
    setActiveSlideIndex(0);
    setBatchStatus(null);
    setIsFetching(true);
    setProgress(8);
    setStepLabel(t("steps.validating"));

    if (timerRef.current) clearInterval(timerRef.current);

    let current = 8;
    timerRef.current = setInterval(() => {
      current = Math.min(current + 7, 88);
      setProgress(current);
      if (current < 35) setStepLabel(t("steps.validating"));
      else if (current < 70) setStepLabel(t("steps.fetching"));
      else setStepLabel(t("steps.preparing"));
    }, 100);

    try {
      const res = await fetch("/api/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform: platformKey, url: cleaned }),
      });

      let data = (await res.json()) as DownloadMetadata & {
        ok?: boolean;
        fallbackAllowed?: boolean;
        canonicalUrl?: string;
        error?: string;
      };

      const needsIgBrowserFallback =
        platformKey === "instagram" &&
        (!res.ok ||
          data.fallbackAllowed ||
          !Array.isArray(data.items) ||
          data.items.length === 0);

      if (needsIgBrowserFallback) {
        setStepLabel("Mencoba jalur browser langsung...");
        const browserResult = await tryBrowserInstagramCobalt(
          data.canonicalUrl || cleaned
        );
        if (browserResult) {
          data = browserResult;
        } else {
          throw new Error(
            data.error ||
              "Gagal mengekstrak media Instagram. Pastikan postingan bersifat publik."
          );
        }
      } else if (!res.ok) {
        throw new Error(data.error || "Extraction failed.");
      }

      if (timerRef.current) clearInterval(timerRef.current);
      setProgress(100);
      setStepLabel(t("steps.ready"));
      setResult(data);
      setDetectedRatio(data.width / data.height);
    } catch (err) {
      if (timerRef.current) clearInterval(timerRef.current);
      setProgress(0);
      const msg =
        err instanceof Error ? err.message : "Failed to fetch media.";
      setUrlError(msg);
      toast.error(msg);
    } finally {
      setIsFetching(false);
    }
  };

  const triggerDownloadUrl = async (
    downloadHref: string,
    kind: "video" | "image" | "audio",
    labelSuffix = "",
    slideItem?: MediaItem
  ) => {
    if (!result || !downloadHref) return;
    const ratio = detectedRatio ?? result.width / result.height;

    const anchor = document.createElement("a");
    anchor.href = downloadHref;
    anchor.download = `mori-${result.platform}-${Date.now()}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    try {
      const mediaCandidate =
        slideItem?.url || result.videoUrl || result.previewUrl || "";
      const thumbCandidate =
        slideItem?.thumbnail ||
        slideItem?.url ||
        result.items[0]?.thumbnail ||
        result.previewUrl ||
        "";
      const proxiedCoverUrl = toProxiedPreviewUrl(thumbCandidate);
      let coverBlob: Blob | null = null;

      if (kind === "video") {
        coverBlob =
          (await captureVideoCoverBlob(mediaCandidate)) ??
          (thumbCandidate ? await fetchMediaAsBlob(thumbCandidate) : null);
      } else if (kind === "image") {
        coverBlob = thumbCandidate
          ? await fetchMediaAsBlob(thumbCandidate)
          : null;
      } else if (thumbCandidate) {
        coverBlob = await fetchMediaAsBlob(thumbCandidate);
      }

      await addHistoryItem({
        type: "downloader",
        platform: result.platform,
        title: `${result.title}${labelSuffix}`,
        sourceUrl: result.sourceUrl,
        thumbnailDataUrl: proxiedCoverUrl,
        proxiedCoverUrl,
        coverBlob,
        mediaBlob: kind === "image" ? coverBlob : null,
        mediaType: kind,
        mediaKind: kind === "video" ? "video" : "image",
        formatLabel:
          kind === "video" ? "MP4" : kind === "audio" ? "MP3" : "PNG",
        aspectRatio: ratio,
        meta: {
          author: result.author,
          downloadUrl: downloadHref,
          mediaUrl: mediaCandidate,
        },
      });
      toast.success(t("savedToast"));
    } catch {
      toast.error("Downloaded, but failed to save to IndexedDB.");
    }
  };

  const handleDownloadAllSlides = async (items: MediaItem[]) => {
    toast.info(`Mengunduh ${items.length} halaman...`);
    try {
      for (let i = 0; i < items.length; i++) {
        setBatchStatus(`Mengunduh ${i + 1}/${items.length}...`);
        const item = items[i];
        await triggerDownloadUrl(
          item.downloadUrl,
          item.type,
          ` (Slide ${item.index})`,
          item
        );
        await new Promise((r) => setTimeout(r, 350));
      }
      toast.success(`Semua ${items.length} halaman selesai diunduh!`);
    } finally {
      setBatchStatus(null);
    }
  };

  const activeRatio =
    detectedRatio ?? (result ? result.width / result.height : 16 / 9);
  const isPortrait = activeRatio < 1;
  const isCarousel = Boolean(result?.items && result.items.length > 1);
  const safeSlideIndex =
    result?.items && result.items.length > 0
      ? Math.min(activeSlideIndex, result.items.length - 1)
      : 0;
  const currentSlide = result?.items?.[safeSlideIndex] ?? null;

  return (
    <PageTransition>
      <div className="space-y-6 py-4 sm:py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/downloader"
            className="inline-flex items-center gap-2 px-3.5 min-h-[44px] rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface)] text-sm font-semibold text-[var(--text)] brutal-interactive"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>{t("backPlatforms")}</span>
          </Link>

          <span className="px-3 py-1 rounded-md border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-bold uppercase tracking-wider">
            {meta.name}
          </span>
        </div>

        <BrutalCard padding="lg" className="space-y-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
              {meta.name} Downloader
            </h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">{meta.hint}</p>
          </div>

          <form onSubmit={startFetch} className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
              <div className="flex-1 min-w-0">
                <BrutalInput
                  label={t("inputLabel")}
                  placeholder={t("placeholder", { platform: meta.name })}
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value);
                    if (urlError) setUrlError(undefined);
                  }}
                  error={urlError}
                  rightElement={
                    <button
                      type="button"
                      onClick={handlePaste}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--text)] hover:bg-[var(--accent)] hover:text-[var(--on-accent)] transition-colors cursor-pointer"
                    >
                      <ClipboardPaste
                        className="w-3.5 h-3.5"
                        aria-hidden="true"
                      />
                      <span>{t("paste")}</span>
                    </button>
                  }
                />
              </div>
              <BrutalButton
                type="submit"
                disabled={isFetching}
                className="sm:w-auto w-full shrink-0"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{isFetching ? t("fetching") : t("fetchBtn")}</span>
              </BrutalButton>
            </div>
          </form>

          {isFetching || progress > 0 ? (
            <div className="space-y-2 pt-2" aria-live="polite">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-[var(--text)]">{stepLabel}</span>
                <span className="font-mono text-[var(--text)]">{progress}%</span>
              </div>
              <div className="w-full h-4 rounded-full border-2 border-[var(--border)] bg-[var(--surface-muted)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] transition-all duration-150 ease-out"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          ) : null}
        </BrutalCard>

        {result ? (
          <BrutalCard padding="lg" className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                {isCarousel ? (
                  <span className="inline-block px-2.5 py-0.5 rounded border-2 border-[var(--border)] bg-[var(--accent)] text-[var(--on-accent)] text-[11px] font-bold uppercase tracking-wider">
                    CAROUSEL • {result.items.length} HALAMAN
                  </span>
                ) : null}
                <h2 className="text-lg font-bold text-[var(--text)]">
                  {result.title}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {result.author} ·{" "}
                  {isCarousel
                    ? `Slide ${safeSlideIndex + 1} dari ${result.items.length}`
                    : `${t("detectedRatio")}: ${activeRatio.toFixed(2)} (${
                        isPortrait ? "Portrait" : "Landscape"
                      })`}
                </p>
              </div>
            </div>

            {isCarousel && currentSlide ? (
              <div className="space-y-4">
                {/* Interactive Carousel Stage */}
                <div
                  className="relative flex justify-center items-center bg-[var(--surface-muted)] border-2 border-[var(--border)] rounded-[12px] p-3 sm:p-5 select-none"
                  onTouchStart={(e) => {
                    touchStartXRef.current = e.touches[0]?.clientX ?? null;
                  }}
                  onTouchEnd={(e) => {
                    if (touchStartXRef.current === null) return;
                    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
                    const dx = endX - touchStartXRef.current;
                    touchStartXRef.current = null;
                    if (Math.abs(dx) < 40) return;
                    if (dx > 0) {
                      setActiveSlideIndex(
                        (idx) =>
                          (idx - 1 + result.items.length) % result.items.length
                      );
                    } else {
                      setActiveSlideIndex(
                        (idx) => (idx + 1) % result.items.length
                      );
                    }
                  }}
                >
                  {/* Top-Right Slide Counter + Format Pill */}
                  <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
                    <span className="px-2.5 py-1 rounded-md border-2 border-[var(--border)] bg-[var(--surface)] text-xs font-mono font-bold text-[var(--text)]">
                      Slide {safeSlideIndex + 1} / {result.items.length}
                    </span>
                    <span className="px-2 py-1 rounded-md border-2 border-[var(--border)] bg-[var(--accent)] text-[var(--on-accent)] text-[11px] font-bold uppercase">
                      {currentSlide.type === "video" ? "MP4" : "PNG"}
                    </span>
                  </div>

                  {/* Left Arrow (<) */}
                  <button
                    type="button"
                    aria-label="Slide Sebelumnya"
                    onClick={() =>
                      setActiveSlideIndex(
                        (idx) =>
                          (idx - 1 + result.items.length) % result.items.length
                      )
                    }
                    className="absolute left-3 z-10 w-11 h-11 rounded-full border-2 border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-[2px_2px_0px_var(--shadow)] flex items-center justify-center cursor-pointer brutal-interactive"
                  >
                    <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                  </button>

                  {/* Active Slide Preview */}
                  <div
                    className="w-full max-w-md rounded-lg border-2 border-[var(--border)] bg-black overflow-hidden flex items-center justify-center"
                    style={{
                      aspectRatio: `${currentSlide.width / currentSlide.height}`,
                    }}
                  >
                    {currentSlide.type === "video" ? (
                      <video
                        ref={videoRef}
                        key={currentSlide.url}
                        src={currentSlide.url}
                        controls
                        playsInline
                        className="w-full h-full object-contain block"
                      />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={currentSlide.url}
                        alt={`Slide ${safeSlideIndex + 1}`}
                        className="w-full h-full object-contain block"
                      />
                    )}
                  </div>

                  {/* Right Arrow (>) */}
                  <button
                    type="button"
                    aria-label="Slide Berikutnya"
                    onClick={() =>
                      setActiveSlideIndex(
                        (idx) => (idx + 1) % result.items.length
                      )
                    }
                    className="absolute right-3 z-10 w-11 h-11 rounded-full border-2 border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-[2px_2px_0px_var(--shadow)] flex items-center justify-center cursor-pointer brutal-interactive"
                  >
                    <ChevronRight className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>

                {/* Scrollable Thumbnail Strip */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {result.items.map((slide, idx) => {
                    const isActive = idx === safeSlideIndex;
                    return (
                      <button
                        key={slide.index}
                        type="button"
                        onClick={() => setActiveSlideIndex(idx)}
                        aria-label={`Pilih Slide ${idx + 1}`}
                        className={[
                          "relative w-14 h-14 rounded-[8px] border-2 overflow-hidden shrink-0 cursor-pointer transition-transform",
                          isActive
                            ? "border-[var(--accent)] ring-2 ring-[var(--accent)] scale-105"
                            : "border-[var(--border)] opacity-75 hover:opacity-100",
                        ].join(" ")}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={slide.thumbnail || slide.url}
                          alt={`Thumbnail ${idx + 1}`}
                          className="w-full h-full object-cover block bg-[var(--surface-muted)]"
                        />
                        <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/75 text-white text-[10px] font-mono font-bold">
                          {idx + 1}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Dual Download Action Bar */}
                <div className="flex flex-col sm:flex-row gap-3">
                  <BrutalButton
                    onClick={() =>
                      triggerDownloadUrl(
                        currentSlide.downloadUrl,
                        currentSlide.type,
                        ` (Slide ${currentSlide.index})`,
                        currentSlide
                      )
                    }
                    className="flex-1"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>
                      Unduh Halaman Ini ({safeSlideIndex + 1}/
                      {result.items.length})
                    </span>
                  </BrutalButton>

                  <BrutalButton
                    variant="secondary"
                    disabled={Boolean(batchStatus)}
                    onClick={() => handleDownloadAllSlides(result.items)}
                    className="flex-1"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {batchStatus ||
                        `Unduh Semua (${result.items.length} Halaman)`}
                    </span>
                  </BrutalButton>
                </div>
              </div>
            ) : (
              <>
                <div className="flex justify-center bg-[var(--surface-muted)] border-2 border-[var(--border)] rounded-[12px] p-4">
                  <div
                    className="relative overflow-hidden rounded-lg border-2 border-[var(--border)] bg-black"
                    style={{
                      aspectRatio: `${activeRatio}`,
                      width: isPortrait
                        ? "min(100%, 340px)"
                        : "min(100%, 720px)",
                    }}
                  >
                    {result.mediaType === "video" && result.videoUrl ? (
                      <video
                        ref={videoRef}
                        src={result.videoUrl}
                        controls
                        playsInline
                        onLoadedMetadata={(e) => {
                          const vid = e.currentTarget;
                          if (vid.videoWidth > 0 && vid.videoHeight > 0) {
                            setDetectedRatio(vid.videoWidth / vid.videoHeight);
                          }
                        }}
                        className="w-full h-full object-contain block"
                      />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={result.previewUrl}
                        alt={result.title}
                        onLoad={(e) => {
                          const img = e.currentTarget;
                          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                            setDetectedRatio(
                              img.naturalWidth / img.naturalHeight
                            );
                          }
                        }}
                        className="w-full h-full object-contain block"
                      />
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row flex-wrap gap-3">
                  {result.items[0] ? (
                    <BrutalButton
                      onClick={() =>
                        triggerDownloadUrl(
                          result.items[0].downloadUrl,
                          result.items[0].type
                        )
                      }
                      className="w-full sm:w-auto"
                    >
                      {result.mediaType === "image" ? (
                        <ImageIcon className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Download className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>
                        {result.mediaType === "image"
                          ? t("downloadImage")
                          : t("downloadVideo")}
                      </span>
                    </BrutalButton>
                  ) : null}

                  {result.audioUrl ? (
                    <BrutalButton
                      variant="secondary"
                      onClick={() =>
                        triggerDownloadUrl(
                          `/api/proxy-download?url=${encodeURIComponent(
                            result.audioUrl
                          )}&filename=${encodeURIComponent(
                            `mori-${result.platform}-${Date.now()}.mp3`
                          )}&download=1`,
                          "audio",
                          " (Audio)"
                        )
                      }
                      className="w-full sm:w-auto"
                    >
                      <Music className="w-4 h-4" aria-hidden="true" />
                      <span>{t("downloadAudio")}</span>
                    </BrutalButton>
                  ) : null}
                </div>
              </>
            )}
          </BrutalCard>
        ) : !isFetching && urlError ? (
          <BrutalCard
            muted
            className="flex items-center gap-3 text-sm text-[var(--danger)]"
          >
            <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{urlError}</span>
          </BrutalCard>
        ) : null}
      </div>
    </PageTransition>
  );
}

export default function PlatformDownloaderPage() {
  return (
    <Suspense
      fallback={
        <div className="py-6 text-sm text-[var(--text-muted)]">
          Loading downloader...
        </div>
      }
    >
      <PlatformDownloaderContent />
    </Suspense>
  );
}
