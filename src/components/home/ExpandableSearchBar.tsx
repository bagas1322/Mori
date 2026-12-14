"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Search,
  X,
  Download,
  Link2,
  QrCode,
  BookOpen,
  Tv,
  Film,
  Images,
  User,
  ArrowUpRight,
} from "lucide-react";
import { useTranslations } from "next-intl";

interface ShortcutItem {
  id: string;
  label: string;
  route: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SHORTCUTS: ShortcutItem[] = [
  {
    id: "quick-dl",
    label: "Download Cepat",
    route: "/downloader",
    keywords: "tiktok instagram youtube x twitter spotify video mp4 mp3",
    icon: Download,
  },
  {
    id: "read-manga",
    label: "Baca Komik",
    route: "/tools/manga",
    keywords: "komik manga manhwa mangadex baca chapter",
    icon: BookOpen,
  },
  {
    id: "search-anime",
    label: "Cari Anime",
    route: "/tools/anime",
    keywords: "anime jikan trailer sinopsis seiyuu",
    icon: Tv,
  },
  {
    id: "search-movies",
    label: "Cari Film",
    route: "/tools/movies",
    keywords: "film bioskop movie trailer sinopsis",
    icon: Film,
  },
  {
    id: "open-gallery",
    label: "Buka Galeri",
    route: "/gallery",
    keywords: "galeri foto video media tersimpan",
    icon: Images,
  },
  {
    id: "am-preset",
    label: "Cari Preset AM",
    route: "/tools/alight-motion",
    keywords: "alight motion 5mb xml preset extractor",
    icon: Link2,
  },
  {
    id: "make-qr",
    label: "Buat QR",
    route: "/tools/qr-code",
    keywords: "qr code svg png social link",
    icon: QrCode,
  },
  {
    id: "edit-profile",
    label: "Edit Profil",
    route: "/profile",
    keywords: "profile banner avatar masonry trash",
    icon: User,
  },
];

export function ExpandableSearchBar() {
  const t = useTranslations("home");
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SHORTCUTS;
    return SHORTCUTS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [query]);

  return (
    <section aria-label="Quick search and shortcuts" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <motion.div
          layout
          transition={{ type: "spring", stiffness: 380, damping: 32 }}
          className={expanded ? "w-full" : "w-full sm:w-auto"}
        >
          {expanded ? (
            <div className="brutal-card p-2 flex items-center gap-2">
              <Search
                className="w-4 h-4 ml-2 text-[var(--text-muted)] shrink-0"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setQuery("");
                    setExpanded(false);
                  }
                }}
                placeholder={t("searchPlaceholder")}
                aria-label={t("searchPlaceholder")}
                autoFocus
                className="flex-1 min-w-0 bg-transparent text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] min-h-[40px] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setExpanded(false);
                }}
                aria-label="Close search"
                className="min-h-[40px] min-w-[40px] rounded-lg border-2 border-[var(--border)] bg-[var(--surface-muted)] flex items-center justify-center cursor-pointer hover:bg-[var(--accent)] hover:text-[var(--on-accent)]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="brutal-btn px-4 bg-[var(--surface)] text-[var(--text)] flex items-center gap-2.5 text-sm font-semibold w-full sm:w-auto cursor-pointer"
            >
              <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="text-[var(--text-muted)] font-normal">
                {t("searchTrigger")}
              </span>
            </button>
          )}
        </motion.div>

        {!expanded ? (
          <div className="flex overflow-x-auto no-scrollbar gap-2 pb-1.5 w-full sm:w-auto sm:flex-wrap sm:overflow-visible">
            {SHORTCUTS.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.id}
                  href={item.route}
                  className="shrink-0 inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-full border-2 border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--text)] brutal-interactive whitespace-nowrap"
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        ) : null}
      </div>

      <AnimatePresence>
        {expanded ? (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="brutal-card p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2"
          >
            {matches.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] p-2 col-span-full">
                No matching tools or shortcuts found.
              </p>
            ) : (
              matches.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.id}
                    href={item.route}
                    className="flex items-center justify-between gap-2 p-3 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)] hover:bg-[var(--accent)] hover:text-[var(--on-accent)] transition-colors min-h-[44px]"
                  >
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </Link>
                );
              })
            )}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}
