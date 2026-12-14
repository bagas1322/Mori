"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Clock,
  ExternalLink,
  Heart,
  Search,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PageTransition } from "@/components/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { BrutalButton } from "@/components/ui/BrutalButton";
import { BrutalInput } from "@/components/ui/BrutalInput";
import {
  db,
  moveAllActiveToTrash,
  softDeleteHistoryItem,
  toggleFavorite,
  type HistoryItem,
  type HistoryType,
} from "@/lib/db";

const TYPE_FILTERS: Array<{ id: "all" | HistoryType; label: string }> = [
  { id: "all", label: "All" },
  { id: "downloader", label: "Downloader" },
  { id: "preset", label: "Presets" },
  { id: "sticker", label: "Stickers" },
  { id: "qr", label: "QR Codes" },
];

function OfflineAudioPlayer({ blob }: { blob: Blob }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(blob);
    setSrc(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob]);

  if (!src) return null;
  return <audio src={src} controls className="w-full h-9 mt-2" />;
}

export default function HistoryPage() {
  const t = useTranslations("history");
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filterType, setFilterType] = useState<"all" | HistoryType>("all");
  const [query, setQuery] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const loadItems = useCallback(async () => {
    setIsLoading(true);
    try {
      const all = await db.history
        .filter((item) => item.deletedAt === null)
        .reverse()
        .sortBy("createdAt");
      setItems(all.reverse());
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filterType !== "all" && item.type !== filterType) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.sourceUrl.toLowerCase().includes(q) ||
        (item.platform?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [items, filterType, query]);

  const handleDelete = async (id?: number) => {
    if (typeof id !== "number") return;
    await softDeleteHistoryItem(id);
    setItems((prev) => prev.filter((item) => item.id !== id));
    toast.success("Moved to Profile Trash.");
  };

  const handleToggleFav = async (id?: number) => {
    if (typeof id !== "number") return;
    const next = await toggleFavorite(id);
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, isFavorite: next } : item))
    );
  };

  const handleClearAll = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 3500);
      return;
    }
    await moveAllActiveToTrash();
    setItems([]);
    setConfirmClear(false);
    toast.success("Moved all history items to Trash.");
  };

  return (
    <PageTransition>
      <div className="space-y-6 py-4 sm:py-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
              {t("title")}
            </h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              {t("subtitle")}
            </p>
          </div>

          {items.length > 0 ? (
            <BrutalButton
              variant={confirmClear ? "danger" : "secondary"}
              size="sm"
              onClick={handleClearAll}
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>
                {confirmClear ? "Click again to confirm" : t("clearAll")}
              </span>
            </BrutalButton>
          ) : null}
        </div>

        <div className="space-y-3">
          <BrutalInput
            placeholder={t("searchPlaceholder")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            rightElement={
              <Search
                className="w-4 h-4 text-[var(--text-muted)] mr-1"
                aria-hidden="true"
              />
            }
          />

          <div className="flex flex-wrap gap-2">
            {TYPE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterType(f.id)}
                className={[
                  "px-3.5 min-h-[44px] rounded-full border-2 border-[var(--border)] text-xs font-bold cursor-pointer transition-colors",
                  filterType === f.id
                    ? "bg-[var(--accent)] text-[var(--on-accent)]"
                    : "bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-muted)]",
                ].join(" ")}
              >
                {f.id === "all" ? t("all") : f.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <BrutalCard muted className="text-sm text-[var(--text-muted)]">
            Loading local activity history...
          </BrutalCard>
        ) : filtered.length === 0 ? (
          <BrutalCard
            padding="lg"
            className="flex flex-col items-center justify-center text-center py-12 gap-3"
          >
            <Clock
              className="w-8 h-8 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <h2 className="text-lg font-bold text-[var(--text)]">
              {t("emptyTitle")}
            </h2>
            <p className="text-sm text-[var(--text-muted)] max-w-md">
              {t("emptyDesc")}
            </p>
          </BrutalCard>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => (
              <BrutalCard
                key={item.id}
                padding="sm"
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {item.thumbnailDataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.thumbnailDataUrl}
                      alt={item.title}
                      className="w-14 h-14 rounded-lg border-2 border-[var(--border)] object-cover shrink-0 bg-[var(--surface-muted)]"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-lg border-2 border-[var(--border)] bg-[var(--surface-muted)] flex items-center justify-center shrink-0 text-xs font-bold uppercase">
                      {item.platform ?? item.type}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface-muted)] text-[11px] font-bold uppercase">
                        {item.platform ?? item.type}
                      </span>
                      {item.audioBlob ? (
                        <span className="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--accent)] text-[var(--on-accent)] text-[11px] font-bold">
                          ✓ OFFLINE
                        </span>
                      ) : null}
                      <span className="text-xs font-mono text-[var(--text-muted)]">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="mt-1 font-bold text-sm sm:text-base text-[var(--text)] truncate">
                      {item.title}
                    </p>
                    <p className="text-xs font-mono text-[var(--text-muted)] truncate">
                      {item.sourceUrl}
                    </p>
                    {item.audioBlob ? (
                      <OfflineAudioPlayer blob={item.audioBlob} />
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => handleToggleFav(item.id)}
                    aria-label={t("favorite")}
                    aria-pressed={item.isFavorite}
                    className={[
                      "min-h-[44px] min-w-[44px] rounded-lg border-2 border-[var(--border)] flex items-center justify-center cursor-pointer transition-colors",
                      item.isFavorite
                        ? "bg-[var(--accent)] text-[var(--on-accent)]"
                        : "bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-muted)]",
                    ].join(" ")}
                  >
                    <Heart
                      className="w-4 h-4"
                      fill={item.isFavorite ? "currentColor" : "none"}
                      aria-hidden="true"
                    />
                  </button>

                  {item.sourceUrl.startsWith("http") ? (
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Open source URL"
                      className="min-h-[44px] min-w-[44px] rounded-lg border-2 border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-muted)] flex items-center justify-center"
                    >
                      <ExternalLink className="w-4 h-4" aria-hidden="true" />
                    </a>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    aria-label={t("deleteItem")}
                    className="min-h-[44px] min-w-[44px] rounded-lg border-2 border-[var(--border)] bg-[var(--surface)] text-[var(--danger)] hover:bg-[var(--surface-muted)] flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </BrutalCard>
            ))}
          </div>
        )}
      </div>
    </PageTransition>
  );
}
