"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Images, Search } from "lucide-react";
import { toast } from "sonner";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { BrutalButton } from "@/components/ui/BrutalButton";
import { BrutalInput } from "@/components/ui/BrutalInput";
import { MediaArchiveCard } from "@/components/ui/MediaArchiveCard";
import { db, softDeleteHistoryItem } from "@/lib/db";
import type { HistoryItem } from "@/types/mori";

type MediaFilter = "all" | "video" | "image";

export default function GalleryPage() {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<MediaFilter>("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    let active = true;
    db.history
      .filter(
        (item) =>
          item.deletedAt === null &&
          (item.mediaType === "video" ||
            item.mediaType === "image" ||
            item.mediaType === "qr" ||
            Boolean(item.thumbnailDataUrl))
      )
      .reverse()
      .sortBy("createdAt")
      .then((list) => {
        if (active) {
          setItems(list.reverse());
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
      if (filter === "video" && item.mediaType !== "video") return false;
      if (
        filter === "image" &&
        item.mediaType !== "image" &&
        item.mediaType !== "qr"
      )
        return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.platform?.toLowerCase().includes(q) ?? false) ||
        item.sourceUrl.toLowerCase().includes(q)
      );
    });
  }, [items, filter, query]);

  const handleDelete = async (id?: number) => {
    if (typeof id !== "number") return;
    await softDeleteHistoryItem(id);
    setItems((prev) => prev.filter((item) => item.id !== id));
    toast.success("Dipindahkan ke Sampah Profil.");
  };

  return (
    <PageTransition>
      <div className="space-y-6 py-4 sm:py-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
              Galeri Media
            </h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Semua foto dan video yang pernah diunduh atau dicoba di Mori.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-mono font-bold">
            {filtered.length} Item
          </span>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "all", label: "Semua" },
                { id: "video", label: "Video (MP4)" },
                { id: "image", label: "Foto (PNG)" },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={[
                  "px-4 min-h-[44px] rounded-full border-2 border-[var(--border)] text-xs sm:text-sm font-bold cursor-pointer transition-colors",
                  filter === pill.id
                    ? "bg-[var(--accent)] text-[var(--on-accent)]"
                    : "bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-muted)]",
                ].join(" ")}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <BrutalInput
            placeholder="Cari di galeri..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            rightElement={
              <Search
                className="w-4 h-4 text-[var(--text-muted)] mr-1"
                aria-hidden="true"
              />
            }
          />
        </div>

        {isLoading ? (
          <BrutalCard muted className="text-sm text-[var(--text-muted)]">
            Memuat galeri lokal...
          </BrutalCard>
        ) : filtered.length === 0 ? (
          <BrutalCard
            padding="lg"
            className="flex flex-col items-center justify-center text-center py-12 gap-4"
          >
            <Images
              className="w-10 h-10 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <div>
              <h2 className="text-lg font-bold text-[var(--text)]">
                Galeri masih kosong
              </h2>
              <p className="mt-1 text-sm text-[var(--text-muted)] max-w-md">
                Unduh video atau foto dari TikTok, Instagram, X, YouTube, atau Spotify untuk melihatnya di sini.
              </p>
            </div>
            <Link href="/downloader">
              <BrutalButton size="sm">Buka Multi-Platform Downloader</BrutalButton>
            </Link>
          </BrutalCard>
        ) : (
          <div className="columns-2 sm:columns-3 lg:columns-4 gap-4 space-y-4">
            <AnimatePresence mode="popLayout">
              {filtered.map((item) => (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  className="break-inside-avoid"
                >
                  <MediaArchiveCard item={item} onDelete={handleDelete} />
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </PageTransition>
  );
}
