"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Clock, Search, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { BrutalButton } from "@/components/ui/BrutalButton";
import { BrutalInput } from "@/components/ui/BrutalInput";
import { MediaArchiveCard } from "@/components/ui/MediaArchiveCard";
import { useStopMediaOnLeave } from "@/lib/useStopMediaOnLeave";
import {
  db,
  moveAllActiveToTrash,
  softDeleteHistoryItem,
  type HistoryItem,
  type HistoryType,
} from "@/lib/db";

const TYPE_FILTERS: Array<{ id: "all" | HistoryType; label: string }> = [
  { id: "all", label: "All" },
  { id: "downloader", label: "Downloader" },
  { id: "preset", label: "Presets" },
  { id: "qr", label: "QR Codes" },
];

function OfflineAudioPlayer({ blob }: { blob: Blob }) {
  const objectUrl = useMemo(() => URL.createObjectURL(blob), [blob]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useStopMediaOnLeave(audioRef);

  useEffect(() => {
    return () => URL.revokeObjectURL(objectUrl);
  }, [objectUrl]);

  return <audio ref={audioRef} src={objectUrl} controls className="w-full h-9 mt-2" />;
}

export default function HistoryPage() {
  const t = useTranslations("history");
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filterType, setFilterType] = useState<"all" | HistoryType>("all");
  const [query, setQuery] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    let active = true;
    db.history
      .filter((item) => item.deletedAt === null)
      .reverse()
      .sortBy("createdAt")
      .then((all) => {
        if (active) {
          setItems(all.reverse());
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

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
              <div key={item.id} className="space-y-1.5">
                <MediaArchiveCard
                  item={item}
                  variant="compact"
                  onDelete={handleDelete}
                />
                {item.audioBlob ? (
                  <div className="px-2">
                    <OfflineAudioPlayer blob={item.audioBlob} />
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </PageTransition>
  );
}
