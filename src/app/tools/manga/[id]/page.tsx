"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowDownUp,
  ArrowLeft,
  BookOpen,
  Check,
  Search,
} from "lucide-react";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { BrutalButton } from "@/components/ui/BrutalButton";
import { BrutalInput } from "@/components/ui/BrutalInput";

interface MangaDetail {
  id: string;
  title: string;
  altTitles: string[];
  description: string;
  status: string;
  year: number | null;
  author: string;
  artist: string;
  coverUrl: string;
  tags: string[];
}

interface ChapterEntry {
  id: string;
  chapter: string;
  volume: string | null;
  title: string;
  language: "id" | "en";
  pagesCount: number;
  groupName: string;
  publishAt: string;
}

function getReadStorageKey(mangaId: string): string {
  return `mori:manga:read:${mangaId}`;
}

function MangaDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const mangaId = params?.id ?? "";
  const titleHint = searchParams.get("title") ?? "";

  const [manga, setManga] = useState<MangaDetail | null>(null);
  const [chapters, setChapters] = useState<ChapterEntry[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chapterQuery, setChapterQuery] = useState("");
  const [langFilter, setLangFilter] = useState<"ALL" | "id" | "en">("ALL");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");

  useEffect(() => {
    if (!mangaId) return;
    let active = true;
    const query = titleHint ? `?title=${encodeURIComponent(titleHint)}` : "";
    fetch(`/api/manga/${encodeURIComponent(mangaId)}${query}`)
      .then((res) => res.json())
      .then(
        (data: {
          manga?: MangaDetail;
          chapters?: ChapterEntry[];
          error?: string;
        }) => {
          if (!active) return;
          try {
            const raw = localStorage.getItem(getReadStorageKey(mangaId));
            if (raw) {
              const parsed = JSON.parse(raw) as string[];
              if (Array.isArray(parsed)) setReadIds(new Set(parsed));
            }
          } catch {
            // Non-fatal
          }
          if (data.error || !data.manga) {
            setError(data.error || "Manga tidak ditemukan.");
          } else {
            setManga(data.manga);
            setChapters(data.chapters ?? []);
          }
          setIsLoading(false);
        }
      )
      .catch(() => {
        if (active) {
          setError("Gagal memuat detail manga.");
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [mangaId, titleHint]);

  const markChapterRead = (chId: string) => {
    setReadIds((prev) => {
      const next = new Set(prev);
      next.add(chId);
      try {
        localStorage.setItem(
          getReadStorageKey(mangaId),
          JSON.stringify(Array.from(next))
        );
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const filteredChapters = useMemo(() => {
    const q = chapterQuery.trim().toLowerCase();
    const list = chapters.filter((ch) => {
      if (langFilter !== "ALL" && ch.language !== langFilter) return false;
      if (!q) return true;
      return (
        ch.chapter.toLowerCase().includes(q) ||
        ch.title.toLowerCase().includes(q) ||
        ch.groupName.toLowerCase().includes(q)
      );
    });
    return sortOrder === "desc" ? [...list].reverse() : list;
  }, [chapters, langFilter, chapterQuery, sortOrder]);

  const firstChapter = chapters[0] ?? null;
  const latestChapter = chapters.length > 0 ? chapters[chapters.length - 1] : null;

  return (
    <PageTransition>
      <div className="space-y-6 py-4 sm:py-6">
        <Link
          href="/tools/manga"
          className="inline-flex items-center gap-2 px-3.5 min-h-[44px] rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface)] text-sm font-semibold text-[var(--text)] brutal-interactive"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Daftar Komik</span>
        </Link>

        {isLoading ? (
          <BrutalCard muted className="text-sm text-[var(--text-muted)]">
            Memuat detail komik &amp; daftar chapter...
          </BrutalCard>
        ) : error || !manga ? (
          <BrutalCard muted className="text-sm text-[var(--danger)]">
            {error || "Manga tidak ditemukan."}
          </BrutalCard>
        ) : (
          <>
            <BrutalCard padding="lg" className="space-y-5">
              <div className="flex flex-col sm:flex-row gap-5">
                {manga.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={manga.coverUrl}
                    alt={manga.title}
                    className="w-44 sm:w-52 aspect-[3/4] rounded-[12px] border-2 border-[var(--border)] shadow-[3px_3px_0px_var(--shadow)] object-cover shrink-0 mx-auto sm:mx-0"
                  />
                ) : null}

                <div className="flex-1 min-w-0 space-y-3">
                  <div className="flex flex-wrap gap-2">
                    <span className="px-2.5 py-0.5 rounded border-2 border-[var(--border)] bg-[var(--accent)] text-[var(--on-accent)] text-xs font-bold uppercase">
                      {manga.status}
                    </span>
                    {manga.year ? (
                      <span className="px-2.5 py-0.5 rounded border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-mono font-bold">
                        {manga.year}
                      </span>
                    ) : null}
                  </div>

                  <div>
                    <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
                      {manga.title}
                    </h1>
                    {manga.altTitles.length > 0 ? (
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        {manga.altTitles.join(" · ")}
                      </p>
                    ) : null}
                  </div>

                  <p className="text-xs font-semibold text-[var(--text-muted)]">
                    Author: <span className="text-[var(--text)]">{manga.author}</span> · Artist:{" "}
                    <span className="text-[var(--text)]">{manga.artist}</span>
                  </p>

                  <div className="flex flex-wrap gap-1.5">
                    {manga.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  {firstChapter ? (
                    <div className="pt-2 flex flex-wrap gap-2.5">
                      <Link
                        href={`/tools/manga/${manga.id}/read/${firstChapter.id}`}
                        onClick={() => markChapterRead(firstChapter.id)}
                      >
                        <BrutalButton>
                          <BookOpen className="w-4 h-4" aria-hidden="true" />
                          <span>Baca Chapter Awal (Ch. {firstChapter.chapter})</span>
                        </BrutalButton>
                      </Link>
                      {latestChapter && latestChapter.id !== firstChapter.id ? (
                        <Link
                          href={`/tools/manga/${manga.id}/read/${latestChapter.id}`}
                          onClick={() => markChapterRead(latestChapter.id)}
                        >
                          <BrutalButton variant="secondary">
                            <span>Baca Chapter Terbaru (Ch. {latestChapter.chapter})</span>
                          </BrutalButton>
                        </Link>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="pt-4 border-t-2 border-[var(--border)] space-y-1.5">
                <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Sinopsis
                </h2>
                <p className="text-sm text-[var(--text)] leading-relaxed whitespace-pre-line">
                  {manga.description}
                </p>
              </div>
            </BrutalCard>

            <BrutalCard padding="lg" className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-[var(--text)]">
                  Daftar Chapter ({filteredChapters.length})
                </h2>

                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { id: "ALL" as const, label: "Semua Bahasa" },
                    { id: "id" as const, label: "Bahasa Indonesia (ID)" },
                    { id: "en" as const, label: "English (EN)" },
                  ].map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setLangFilter(pill.id)}
                      className={[
                        "px-3 min-h-[44px] rounded-full border-2 border-[var(--border)] text-xs font-bold cursor-pointer",
                        langFilter === pill.id
                          ? "bg-[var(--accent)] text-[var(--on-accent)]"
                          : "bg-[var(--surface-muted)] text-[var(--text)]",
                      ].join(" ")}
                    >
                      {pill.label}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() =>
                      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"))
                    }
                    className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-full border-2 border-[var(--border)] bg-[var(--surface)] text-xs font-bold text-[var(--text)] cursor-pointer brutal-interactive"
                  >
                    <ArrowDownUp className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{sortOrder === "asc" ? "Terlama" : "Terbaru"}</span>
                  </button>
                </div>
              </div>

              <BrutalInput
                placeholder="Cari nomor chapter..."
                value={chapterQuery}
                onChange={(e) => setChapterQuery(e.target.value)}
                rightElement={
                  <Search
                    className="w-4 h-4 text-[var(--text-muted)] mr-1"
                    aria-hidden="true"
                  />
                }
              />

              {filteredChapters.length === 0 ? (
                <p className="text-sm text-[var(--text-muted)] py-4">
                  Belum ada chapter Bahasa Indonesia / Inggris yang tersedia di MangaDex untuk komik ini.
                </p>
              ) : (
                <div className="max-h-[560px] overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {filteredChapters.map((ch) => {
                    const isRead = readIds.has(ch.id);
                    return (
                      <Link
                        key={ch.id}
                        href={`/tools/manga/${manga.id}/read/${ch.id}`}
                        onClick={() => markChapterRead(ch.id)}
                        className={[
                          "flex items-center justify-between gap-3 p-3 rounded-[10px] border-2 border-[var(--border)] transition-colors min-h-[54px]",
                          isRead
                            ? "bg-[var(--surface)] opacity-85 hover:bg-[var(--accent)] hover:text-[var(--on-accent)] hover:opacity-100"
                            : "bg-[var(--surface-muted)] hover:bg-[var(--accent)] hover:text-[var(--on-accent)]",
                        ].join(" ")}
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-sm truncate">
                            Chapter {ch.chapter}
                            {ch.title ? ` — ${ch.title}` : ""}
                          </p>
                          <p className="text-xs opacity-80 truncate">
                            {ch.groupName} · {ch.pagesCount} hal
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isRead ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text)] text-[10px] font-bold">
                              <Check className="w-3 h-3" aria-hidden="true" />
                              Baca
                            </span>
                          ) : null}
                          <span className="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] text-[11px] font-bold uppercase">
                            {ch.language}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </BrutalCard>
          </>
        )}
      </div>
    </PageTransition>
  );
}

export default function MangaDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="py-6 text-sm text-[var(--text-muted)]">
          Memuat komik...
        </div>
      }
    >
      <MangaDetailContent />
    </Suspense>
  );
}
