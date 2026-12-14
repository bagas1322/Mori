"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, notFound } from "next/navigation";
import {
  ArrowLeft,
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
import type { DownloadMetadata, MediaItem } from "@/app/api/download/route";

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
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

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

      const data = (await res.json()) as DownloadMetadata & { error?: string };

      if (!res.ok) {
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
    labelSuffix = ""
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
      await addHistoryItem({
        type: "downloader",
        platform: result.platform,
        title: `${result.title}${labelSuffix}`,
        sourceUrl: result.sourceUrl,
        thumbnailDataUrl:
          result.mediaType === "image" ? result.previewUrl : null,
        mediaType: kind,
        aspectRatio: ratio,
        meta: {
          author: result.author,
        },
      });
      toast.success(t("savedToast"));
    } catch {
      toast.error("Downloaded, but failed to save to IndexedDB.");
    }
  };

  const handleDownloadAllSlides = async (items: MediaItem[]) => {
    toast.info(`Mengunduh ${items.length} file...`);
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      await triggerDownloadUrl(
        item.downloadUrl,
        item.type,
        ` (Slide ${item.index})`
      );
      await new Promise((r) => setTimeout(r, 350));
    }
  };

  const activeRatio =
    detectedRatio ?? (result ? result.width / result.height : 16 / 9);
  const isPortrait = activeRatio < 1;
  const isCarousel = Boolean(result?.items && result.items.length > 1);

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
              <div>
                <h2 className="text-lg font-bold text-[var(--text)]">
                  {result.title}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {result.author} ·{" "}
                  {isCarousel
                    ? `${result.items.length} Slide Media`
                    : `${t("detectedRatio")}: ${activeRatio.toFixed(2)} (${
                        isPortrait ? "Portrait" : "Landscape"
                      })`}
                </p>
              </div>

              {isCarousel ? (
                <BrutalButton
                  size="sm"
                  onClick={() => handleDownloadAllSlides(result.items)}
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Unduh Semua ({result.items.length} File)</span>
                </BrutalButton>
              ) : null}
            </div>

            {isCarousel ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {result.items.map((item) => (
                  <div
                    key={item.index}
                    className="rounded-[12px] border-2 border-[var(--border)] bg-[var(--surface-muted)] overflow-hidden flex flex-col justify-between"
                  >
                    <div className="px-3 py-2 border-b-2 border-[var(--border)] bg-[var(--surface)] flex items-center justify-between text-xs font-bold">
                      <span>
                        Slide {item.index} / {result.items.length}
                      </span>
                      <span className="uppercase text-[var(--text-muted)]">
                        {item.type}
                      </span>
                    </div>

                    <div
                      className="w-full bg-black flex items-center justify-center"
                      style={{ aspectRatio: `${item.width / item.height}` }}
                    >
                      {item.type === "video" ? (
                        <video
                          src={item.url}
                          controls
                          playsInline
                          className="w-full h-full object-contain block"
                        />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.url}
                          alt={`Slide ${item.index}`}
                          className="w-full h-full object-contain block"
                        />
                      )}
                    </div>

                    <div className="p-2.5 bg-[var(--surface)] border-t-2 border-[var(--border)]">
                      <BrutalButton
                        size="sm"
                        fullWidth
                        onClick={() =>
                          triggerDownloadUrl(
                            item.downloadUrl,
                            item.type,
                            ` (Slide ${item.index})`
                          )
                        }
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Unduh Slide {item.index}</span>
                      </BrutalButton>
                    </div>
                  </div>
                ))}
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
