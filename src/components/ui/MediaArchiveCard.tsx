"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Download,
  Eye,
  Film,
  Image as ImageIcon,
  Play,
  Trash2,
  X,
} from "lucide-react";
import { toProxiedPreviewUrl } from "@/lib/mediaCover";
import { useStopMediaOnLeave } from "@/lib/useStopMediaOnLeave";
import type { HistoryItem } from "@/types/mori";

interface MediaArchiveCardProps {
  item: HistoryItem;
  variant?: "grid" | "compact";
  onDelete?: (id: number) => void;
}

function getFormatInfo(item: HistoryItem) {
  const isVideo =
    item.mediaKind === "video" ||
    item.mediaType === "video" ||
    item.formatLabel === "MP4";
  const format =
    item.formatLabel ||
    (isVideo ? "MP4" : item.mediaType === "audio" ? "MP3" : "PNG");
  return { isVideo, format };
}

function resolveDownloadHref(item: HistoryItem): string {
  const { isVideo, format } = getFormatInfo(item);
  const ext = format.toLowerCase();
  const baseName = item.title.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 48);
  const filename = `${baseName || "mori-media"}.${ext}`;

  if (item.meta?.downloadUrl) {
    return item.meta.downloadUrl;
  }
  const raw = item.meta?.mediaUrl || item.sourceUrl;
  if (raw && /^https?:\/\//i.test(raw)) {
    return `/api/proxy-download?url=${encodeURIComponent(
      raw
    )}&filename=${encodeURIComponent(filename)}&download=1`;
  }
  if (isVideo && item.proxiedCoverUrl) {
    return item.proxiedCoverUrl;
  }
  return "#";
}

export function MediaArchiveCard({
  item,
  variant = "grid",
  onDelete,
}: MediaArchiveCardProps) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [mediaObjectUrl, setMediaObjectUrl] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  useStopMediaOnLeave(videoRef);

  useEffect(() => {
    let created: string | null = null;
    if (item.coverBlob instanceof Blob && item.coverBlob.size > 0) {
      created = URL.createObjectURL(item.coverBlob);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCoverUrl(created);
    } else if (item.thumbnailDataUrl) {
      setCoverUrl(toProxiedPreviewUrl(item.thumbnailDataUrl));
    } else if (item.proxiedCoverUrl) {
      setCoverUrl(toProxiedPreviewUrl(item.proxiedCoverUrl));
    } else {
      setCoverUrl(null);
    }

    return () => {
      if (created) URL.revokeObjectURL(created);
    };
  }, [item.coverBlob, item.thumbnailDataUrl, item.proxiedCoverUrl]);

  useEffect(() => {
    if (!lightboxOpen) return;
    let created: string | null = null;
    if (item.mediaBlob instanceof Blob && item.mediaBlob.size > 0) {
      created = URL.createObjectURL(item.mediaBlob);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMediaObjectUrl(created);
    } else {
      setMediaObjectUrl(null);
    }
    return () => {
      if (created) URL.revokeObjectURL(created);
    };
  }, [lightboxOpen, item.mediaBlob]);

  const { isVideo, format } = getFormatInfo(item);
  const platformLabel = (item.platform || item.type || "MORI").toUpperCase();
  const downloadHref = resolveDownloadHref(item);
  const dateLabel = new Date(item.createdAt).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
  });

  const handleDownload = () => {
    if (item.mediaBlob instanceof Blob && item.mediaBlob.size > 0) {
      const objUrl = URL.createObjectURL(item.mediaBlob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = `${item.title.replace(/[^a-zA-Z0-9._-]/g, "_")}.${format.toLowerCase()}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
      return;
    }
    if (downloadHref !== "#") {
      window.open(downloadHref, "_blank", "noopener,noreferrer");
    }
  };

  const renderLightbox = () => {
    if (!lightboxOpen) return null;
    const previewSrc =
      mediaObjectUrl ||
      toProxiedPreviewUrl(item.meta?.mediaUrl) ||
      coverUrl ||
      "";

    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        onClick={() => setLightboxOpen(false)}
      >
        <div
          className="relative max-w-3xl w-full rounded-[14px] border-2 border-[var(--border)] bg-[var(--surface)] shadow-[6px_6px_0px_var(--shadow)] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b-2 border-[var(--border)] bg-[var(--surface-muted)]">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={[
                  "px-2 py-0.5 rounded border border-[var(--border)] text-[11px] font-bold uppercase",
                  isVideo
                    ? "bg-[#D97757] text-white"
                    : "bg-[var(--surface)] text-[var(--text)]",
                ].join(" ")}
              >
                {format}
              </span>
              <p className="font-bold text-sm text-[var(--text)] truncate">
                {item.title}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              className="p-2 rounded-lg border-2 border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
              aria-label="Tutup preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-black flex items-center justify-center max-h-[75vh] overflow-auto">
            {isVideo && previewSrc ? (
              <video
                ref={videoRef}
                src={previewSrc}
                poster={coverUrl || undefined}
                controls
                autoPlay
                playsInline
                className="max-h-[72vh] w-full"
              />
            ) : previewSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewSrc}
                alt={item.title}
                className="max-h-[72vh] w-auto object-contain"
              />
            ) : (
              <div className="py-16 text-xs text-white/70">
                Preview tidak tersedia offline.
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  if (variant === "compact") {
    return (
      <>
        <div className="flex items-center gap-3.5 p-3 rounded-[12px] border-2 border-[var(--border)] bg-[var(--surface)] shadow-[3px_3px_0px_var(--shadow)]">
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)] overflow-hidden shrink-0 cursor-pointer"
            aria-label={`Preview ${item.title}`}
          >
            {coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={coverUrl}
                alt={item.title}
                className="w-full h-full object-cover block"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                {isVideo ? (
                  <Film className="w-6 h-6 text-[var(--text-muted)]" />
                ) : (
                  <ImageIcon className="w-6 h-6 text-[var(--text-muted)]" />
                )}
              </div>
            )}
            {isVideo ? (
              <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                <span className="w-7 h-7 rounded-full border border-[var(--border)] bg-[var(--surface)]/90 flex items-center justify-center">
                  <Play className="w-3.5 h-3.5 fill-current text-[var(--text)] ml-0.5" />
                </span>
              </span>
            ) : null}
          </button>

          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={[
                  "inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border)] text-[10px] font-bold uppercase",
                  isVideo
                    ? "bg-[#D97757] text-white"
                    : "bg-[var(--surface-muted)] text-[var(--text)]",
                ].join(" ")}
              >
                {format}
              </span>
              <span className="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface-muted)] text-[10px] font-bold uppercase">
                {platformLabel}
              </span>
              <span className="text-[11px] font-mono text-[var(--text-muted)]">
                {dateLabel}
              </span>
            </div>
            <p className="font-bold text-sm text-[var(--text)] truncate">
              {item.title}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className="p-2.5 min-h-[44px] min-w-[44px] rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text)] cursor-pointer brutal-interactive flex items-center justify-center"
              aria-label="Preview"
            >
              <Eye className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="p-2.5 min-h-[44px] min-w-[44px] rounded-[10px] border-2 border-[var(--border)] bg-[var(--accent)] text-[var(--on-accent)] cursor-pointer brutal-interactive flex items-center justify-center"
              aria-label={`Unduh ${format}`}
            >
              <Download className="w-4 h-4" />
            </button>
            {onDelete && item.id !== undefined ? (
              <button
                type="button"
                onClick={() => onDelete(item.id!)}
                className="p-2.5 min-h-[44px] min-w-[44px] rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface)] text-[var(--danger)] cursor-pointer brutal-interactive flex items-center justify-center"
                aria-label="Hapus"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            ) : null}
          </div>
        </div>
        {renderLightbox()}
      </>
    );
  }

  return (
    <>
      <div className="break-inside-avoid rounded-[14px] border-2 border-[var(--border)] bg-[var(--surface)] shadow-[3px_3px_0px_var(--shadow)] overflow-hidden flex flex-col">
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          className="relative w-full aspect-[4/5] bg-[var(--surface-muted)] border-b-2 border-[var(--border)] overflow-hidden cursor-pointer block text-left"
        >
          {coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverUrl}
              alt={item.title}
              className="w-full h-full object-cover block"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
              {isVideo ? (
                <Film className="w-10 h-10" />
              ) : (
                <ImageIcon className="w-10 h-10" />
              )}
              <span className="text-[11px] font-bold uppercase">{format}</span>
            </div>
          )}

          {/* Top-Left Format Badge */}
          <span
            className={[
              "absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded border-2 border-[var(--border)] text-[11px] font-bold uppercase shadow-[1px_1px_0px_var(--shadow)]",
              isVideo
                ? "bg-[#D97757] text-white"
                : "bg-[var(--surface)] text-[var(--text)]",
            ].join(" ")}
          >
            {isVideo ? (
              <Film className="w-3 h-3" aria-hidden="true" />
            ) : (
              <ImageIcon className="w-3 h-3" aria-hidden="true" />
            )}
            {format}
          </span>

          {/* Top-Right Platform Badge */}
          <span className="absolute top-2 right-2 px-2 py-0.5 rounded border-2 border-[var(--border)] bg-[var(--surface)]/95 text-[var(--text)] text-[10px] font-bold uppercase">
            {platformLabel}
          </span>

          {/* Center Play Indicator for Videos */}
          {isVideo ? (
            <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <span className="w-11 h-11 rounded-full border-2 border-[var(--border)] bg-[var(--surface)]/90 shadow-[2px_2px_0px_var(--shadow)] flex items-center justify-center">
                <Play className="w-5 h-5 fill-current text-[var(--text)] ml-0.5" />
              </span>
            </span>
          ) : null}
        </button>

        <div className="p-3 space-y-2.5">
          <div>
            <h3 className="font-bold text-sm text-[var(--text)] line-clamp-1">
              {item.title}
            </h3>
            <p className="text-[11px] font-mono text-[var(--text-muted)]">
              {dateLabel}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className="flex-1 min-h-[38px] px-2.5 rounded-[8px] border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-bold text-[var(--text)] cursor-pointer brutal-interactive inline-flex items-center justify-center gap-1"
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Preview</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="flex-1 min-h-[38px] px-2.5 rounded-[8px] border-2 border-[var(--border)] bg-[var(--accent)] text-xs font-bold text-[var(--on-accent)] cursor-pointer brutal-interactive inline-flex items-center justify-center gap-1"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{format}</span>
            </button>
            {onDelete && item.id !== undefined ? (
              <button
                type="button"
                onClick={() => onDelete(item.id!)}
                className="min-h-[38px] px-2.5 rounded-[8px] border-2 border-[var(--border)] bg-[var(--surface)] text-[var(--danger)] cursor-pointer brutal-interactive inline-flex items-center justify-center"
                aria-label="Hapus"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      </div>
      {renderLightbox()}
    </>
  );
}
