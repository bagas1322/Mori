"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ClipboardPaste,
  Disc3,
  Image as ImageIcon,
  Music,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { BrutalButton } from "@/components/ui/BrutalButton";
import { BrutalInput } from "@/components/ui/BrutalInput";
import { addHistoryItem } from "@/lib/db";
import { fetchMediaAsBlob, toProxiedPreviewUrl } from "@/lib/mediaCover";
import { useStopMediaOnLeave } from "@/lib/useStopMediaOnLeave";
import type { SpotifyTrackMetadata } from "@/app/api/spotify/route";

async function resolveAudioFromBrowser(
  searchQuery: string,
  spotifyUrl: string
): Promise<string | null> {
  const pipedBases = [
    "https://pipedapi.kavin.rocks",
    "https://pipedapi.adminforge.de",
  ];

  const racers: Array<Promise<string>> = [
    ...pipedBases.map(async (base): Promise<string> => {
      const sRes = await fetch(
        `${base}/search?q=${encodeURIComponent(searchQuery)}&filter=music_songs`,
        { signal: AbortSignal.timeout(5500) }
      );
      if (!sRes.ok) throw new Error("Piped search failed");
      const sJson = (await sRes.json()) as {
        items?: Array<{ url?: string; duration?: number }>;
      };
      const hit = (sJson.items ?? []).find(
        (it) => Boolean(it.url) && (it.duration ?? 0) >= 55
      );
      const vid =
        hit?.url?.match(/v=([a-zA-Z0-9_-]+)/)?.[1] ?? hit?.url?.split("/").pop();
      if (!vid) throw new Error("No videoId");

      const stRes = await fetch(`${base}/streams/${vid}`, {
        signal: AbortSignal.timeout(5500),
      });
      if (!stRes.ok) throw new Error("Piped stream failed");
      const stJson = (await stRes.json()) as {
        audioStreams?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
      };
      const audios = (stJson.audioStreams ?? [])
        .filter((a) => Boolean(a.url))
        .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
      const best = audios.find((a) => a.mimeType?.includes("mp4")) ?? audios[0];
      if (!best?.url) throw new Error("No audio stream");
      return best.url;
    }),
    (async (): Promise<string> => {
      const instRes = await fetch(
        "https://instances.cobalt.best/api/instances.json",
        { signal: AbortSignal.timeout(4000) }
      );
      if (!instRes.ok) throw new Error("Cobalt directory failed");
      const list = (await instRes.json()) as Array<{
        api?: string;
        api_online?: boolean;
        auth?: boolean;
        services?: Record<string, boolean>;
      }>;
      const healthy = list
        .filter((i) => i.api_online && i.auth === false && i.services?.spotify && i.api)
        .slice(0, 3);
      if (healthy.length === 0) throw new Error("No healthy Cobalt");
      return Promise.any(
        healthy.map(async (inst): Promise<string> => {
          const url = inst.api!.startsWith("http") ? inst.api! : `https://${inst.api}/`;
          const r = await fetch(url, {
            method: "POST",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              url: spotifyUrl,
              downloadMode: "audio",
              audioFormat: "mp3",
            }),
            signal: AbortSignal.timeout(5500),
          });
          if (!r.ok) throw new Error("Cobalt failed");
          const j = (await r.json()) as { status?: string; url?: string };
          if ((j.status === "tunnel" || j.status === "redirect") && j.url) {
            return j.url;
          }
          throw new Error("Empty Cobalt");
        })
      );
    })(),
  ];

  try {
    return await Promise.any(racers);
  } catch {
    return null;
  }
}

export default function SpotifyDownloaderPage() {
  const t = useTranslations("downloader");

  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState<string | undefined>(undefined);
  const [isFetching, setIsFetching] = useState(false);
  const [isDownloadingMp3, setIsDownloadingMp3] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stepLabel, setStepLabel] = useState("");
  const [track, setTrack] = useState<SpotifyTrackMetadata | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const altRetriedRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useStopMediaOnLeave(audioRef);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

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

  const runFetchTrack = async (targetUrl: string, preferAlt = false) => {
    const cleaned = targetUrl.trim();
    if (!cleaned || !/^https?:\/\/.+/i.test(cleaned)) {
      setUrlError("Masukkan tautan Spotify yang valid.");
      return;
    }

    setUrlError(undefined);
    setIsFetching(true);
    setProgress(10);
    setStepLabel(t("steps.validating"));

    if (timerRef.current) clearInterval(timerRef.current);
    let current = 10;
    timerRef.current = setInterval(() => {
      current = Math.min(current + 8, 88);
      setProgress(current);
      if (current < 40) setStepLabel(t("steps.validating"));
      else if (current < 75) setStepLabel(t("steps.fetching"));
      else setStepLabel(t("steps.preparing"));
    }, 90);

    try {
      const res = await fetch("/api/spotify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: cleaned, preferAlt }),
      });

      const data = (await res.json()) as SpotifyTrackMetadata & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Gagal mengambil data Spotify.");
      }

      if (timerRef.current) clearInterval(timerRef.current);
      if (data.streamUrl) {
        setProgress(100);
        setStepLabel(t("steps.ready"));
        setUrlError(undefined);
        setTrack(data);
        return;
      }

      // Client-Side Residential IP Fallback (runs on user's unblocked IP)
      setTrack(data);
      setProgress(75);
      setStepLabel("Mencari & menyiapkan file MP3...");
      const browserAudioUrl = await resolveAudioFromBrowser(
        data.fallbackSearchQuery || `${data.artists} - ${data.title} official audio`,
        data.sourceUrl
      );

      if (browserAudioUrl) {
        const safeName = `${data.artists} - ${data.title}.mp3`.replace(
          /[^a-zA-Z0-9._\s-]/g,
          "_"
        );
        setTrack({
          ...data,
          streamUrl: `/api/proxy-download?url=${encodeURIComponent(
            browserAudioUrl
          )}&download=0`,
          downloadMp3Url: `/api/proxy-download?url=${encodeURIComponent(
            browserAudioUrl
          )}&filename=${encodeURIComponent(safeName)}&download=1`,
          audioSource: "Direct MP3",
          audioError: null,
        });
      }
      setProgress(100);
      setStepLabel(t("steps.ready"));
    } catch (err) {
      if (timerRef.current) clearInterval(timerRef.current);
      setProgress(0);
      const msg =
        err instanceof Error ? err.message : "Gagal mengambil track Spotify.";
      setUrlError(msg);
      toast.error(msg);
    } finally {
      setIsFetching(false);
    }
  };

  const handleFetchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    altRetriedRef.current = false;
    setTrack(null);
    await runFetchTrack(url, false);
  };

  const handleDownloadCover = async () => {
    if (!track?.coverUrl) return;
    const filename = `${track.artists} - ${track.title} (Cover).jpg`.replace(
      /[^a-zA-Z0-9._\s-]/g,
      "_"
    );
    const proxyHref = `/api/proxy-download?url=${encodeURIComponent(
      track.coverUrl
    )}&filename=${encodeURIComponent(filename)}&download=1`;

    const a = document.createElement("a");
    a.href = proxyHref;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast.success("Mengunduh sampul HD...");
  };

  const handleDownloadMp3 = async () => {
    if (!track?.downloadMp3Url) {
      toast.error("Audio stream belum tersedia.");
      return;
    }

    setIsDownloadingMp3(true);
    const safeName = `${track.artists} - ${track.title}.mp3`.replace(
      /[^a-zA-Z0-9._\s-]/g,
      "_"
    );

    try {
      const res = await fetch(track.downloadMp3Url);
      if (!res.ok) {
        throw new Error(`Gagal mengunduh stream audio (HTTP ${res.status}).`);
      }

      const audioBlob = await res.blob();
      if (audioBlob.size <= 10000) {
        if (!altRetriedRef.current) {
          altRetriedRef.current = true;
          toast.info("Mencoba server audio cadangan...");
          await runFetchTrack(track.sourceUrl, true);
          return;
        }
        throw new Error("File audio kosong atau terblokir oleh server.");
      }

      const blobUrl = URL.createObjectURL(audioBlob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);

      const coverBlob = track.coverUrl
        ? await fetchMediaAsBlob(track.coverUrl)
        : null;

      await addHistoryItem({
        type: "downloader",
        platform: "spotify",
        title: `${track.artists} - ${track.title}`,
        sourceUrl: track.sourceUrl,
        thumbnailDataUrl: track.coverUrl,
        proxiedCoverUrl: toProxiedPreviewUrl(track.coverUrl),
        coverBlob,
        mediaBlob: audioBlob,
        mediaType: "audio",
        mediaKind: "image",
        formatLabel: "MP3",
        aspectRatio: 1,
        audioBlob,
        meta: {
          duration: track.durationFormatted,
          audioSource: track.audioSource ?? "FULL AUDIO",
        },
      });

      toast.success("Audio diunduh & disimpan untuk pemutaran offline di Riwayat!");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mengunduh file audio."
      );
    } finally {
      setIsDownloadingMp3(false);
    }
  };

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
            Spotify
          </span>
        </div>

        <BrutalCard padding="lg" className="space-y-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
              Spotify Downloader
            </h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Mendukung open.spotify.com/track/..., /intl-id/track/..., dan tautan pendek spotify.link
            </p>
          </div>

          <form onSubmit={handleFetchSubmit} className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
              <div className="flex-1 min-w-0">
                <BrutalInput
                  label="Tautan Track Spotify"
                  placeholder="https://open.spotify.com/track/..."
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
                      <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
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
                <Disc3 className="w-4 h-4" aria-hidden="true" />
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

        {track ? (
          <BrutalCard padding="lg" className="space-y-5">
            <div className="flex flex-col sm:flex-row gap-5 items-center sm:items-start">
              {track.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={track.coverUrl}
                  alt={track.title}
                  className="w-48 h-48 sm:w-52 sm:h-52 rounded-[12px] border-2 border-[var(--border)] shadow-[3px_3px_0px_var(--shadow)] object-cover shrink-0 bg-[var(--surface-muted)]"
                />
              ) : null}

              <div className="flex-1 min-w-0 w-full space-y-3 text-center sm:text-left">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <span className="px-2.5 py-0.5 rounded border-2 border-[var(--border)] bg-[var(--accent)] text-[var(--on-accent)] text-xs font-bold">
                    FULL AUDIO • MP3
                  </span>
                  <span className="px-2.5 py-0.5 rounded border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-mono font-bold text-[var(--text)]">
                    {track.durationFormatted}
                  </span>
                </div>

                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-[var(--text)]">
                    {track.artists} - {track.title}
                  </h2>
                </div>

                {track.streamUrl ? (
                  <audio
                    ref={audioRef}
                    src={track.streamUrl}
                    controls
                    preload="metadata"
                    onError={() => {
                      if (!altRetriedRef.current && track.sourceUrl) {
                        altRetriedRef.current = true;
                        runFetchTrack(track.sourceUrl, true);
                      }
                    }}
                    className="w-full mt-2"
                  />
                ) : isFetching ? (
                  <div className="p-3 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--text)]">
                    Mencari &amp; menyiapkan file MP3...
                  </div>
                ) : (
                  <div className="pt-1">
                    <BrutalButton
                      size="sm"
                      variant="secondary"
                      onClick={() => runFetchTrack(track.sourceUrl, true)}
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Muat Ulang Audio</span>
                    </BrutalButton>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row flex-wrap justify-center sm:justify-start gap-3 pt-2">
                  {track.downloadMp3Url ? (
                    <BrutalButton
                      disabled={isDownloadingMp3}
                      onClick={handleDownloadMp3}
                      className="w-full sm:w-auto"
                    >
                      <Music className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {isDownloadingMp3
                          ? "Mengunduh MP3..."
                          : "DOWNLOAD MP3"}
                      </span>
                    </BrutalButton>
                  ) : null}

                  {track.coverUrl ? (
                    <BrutalButton
                      variant="secondary"
                      onClick={handleDownloadCover}
                      className="w-full sm:w-auto"
                    >
                      <ImageIcon className="w-4 h-4" aria-hidden="true" />
                      <span>DOWNLOAD COVER [HD]</span>
                    </BrutalButton>
                  ) : null}
                </div>
              </div>
            </div>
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
