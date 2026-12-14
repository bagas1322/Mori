"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Gauge,
  Rows3,
} from "lucide-react";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { BrutalButton } from "@/components/ui/BrutalButton";

interface PageImage {
  index: number;
  url: string;
}

interface ChapterEntry {
  id: string;
  chapter: string;
  title: string;
  language: "id" | "en";
}

function MangaChapterReaderContent() {
  const params = useParams<{ id: string; chapterId: string }>();
  const router = useRouter();
  const mangaId = params?.id ?? "";
  const chapterId = params?.chapterId ?? "";

  const [pages, setPages] = useState<PageImage[]>([]);
  const [chapters, setChapters] = useState<ChapterEntry[]>([]);
  const [chapterLabel, setChapterLabel] = useState("");
  const [mangaTitle, setMangaTitle] = useState("");
  const [prevChapterId, setPrevChapterId] = useState<string | null>(null);
  const [nextChapterId, setNextChapterId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [readerMode, setReaderMode] = useState<"webtoon" | "single">("webtoon");
  const [dataSaver, setDataSaver] = useState(false);
  const [currentPageIdx, setCurrentPageIdx] = useState(0);

  useEffect(() => {
    if (!chapterId || !mangaId) return;
    try {
      const key = `mori:manga:read:${mangaId}`;
      const raw = localStorage.getItem(key);
      const list = raw ? (JSON.parse(raw) as string[]) : [];
      if (!list.includes(chapterId)) {
        localStorage.setItem(key, JSON.stringify([...list, chapterId]));
      }
    } catch {
      // Non-fatal
    }

    let active = true;
    const quality = dataSaver ? "data-saver" : "data";

    fetch(
      `/api/manga/chapter/${encodeURIComponent(chapterId)}?quality=${quality}`
    )
      .then((r) => r.json())
      .then(
        (data: {
          pages?: PageImage[];
          chapters?: ChapterEntry[];
          chapter?: string;
          mangaTitle?: string;
          prevChapterId?: string | null;
          nextChapterId?: string | null;
          error?: string;
        }) => {
          if (!active) return;
          if (data.error) {
            setError(data.error);
          } else {
            setError(null);
            setPages(data.pages ?? []);
            setChapters(data.chapters ?? []);
            setChapterLabel(data.chapter || "");
            setMangaTitle(data.mangaTitle || "");
            setPrevChapterId(data.prevChapterId ?? null);
            setNextChapterId(data.nextChapterId ?? null);
            setCurrentPageIdx(0);
          }
          setIsLoading(false);
        }
      )
      .catch(() => {
        if (active) {
          setError("Gagal memuat halaman chapter.");
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [chapterId, mangaId, dataSaver]);

  const activePage = pages[currentPageIdx];

  return (
    <PageTransition>
      <div className="space-y-4 py-4 sm:py-6">
        {/* Sticky Neo-Brutalist Top Bar */}
        <BrutalCard
          padding="sm"
          className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href={`/tools/manga/${mangaId}`}
              className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-bold text-[var(--text)] brutal-interactive shrink-0"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Daftar Chapter</span>
            </Link>

            <div className="min-w-0">
              {mangaTitle ? (
                <p className="text-xs font-bold text-[var(--text)] truncate max-w-[180px] sm:max-w-[260px]">
                  {mangaTitle}
                </p>
              ) : null}
              <p className="text-[11px] font-mono text-[var(--text-muted)]">
                {chapterLabel ? `Chapter ${chapterLabel}` : "Reader"} ·{" "}
                {pages.length} hal
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setReaderMode((m) => (m === "webtoon" ? "single" : "webtoon"))
              }
              className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface)] text-xs font-bold text-[var(--text)] cursor-pointer brutal-interactive"
            >
              {readerMode === "webtoon" ? (
                <>
                  <Columns2 className="w-4 h-4" aria-hidden="true" />
                  <span>Mode Halaman</span>
                </>
              ) : (
                <>
                  <Rows3 className="w-4 h-4" aria-hidden="true" />
                  <span>Mode Webtoon</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setIsLoading(true);
                setDataSaver((v) => !v);
              }}
              className={[
                "inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-[10px] border-2 border-[var(--border)] text-xs font-bold cursor-pointer brutal-interactive",
                dataSaver
                  ? "bg-[var(--accent)] text-[var(--on-accent)]"
                  : "bg-[var(--surface)] text-[var(--text)]",
              ].join(" ")}
            >
              <Gauge className="w-4 h-4" aria-hidden="true" />
              <span>{dataSaver ? "Hemat Data: ON" : "Hemat Data"}</span>
            </button>
          </div>
        </BrutalCard>

        {isLoading ? (
          <BrutalCard muted className="text-sm text-[var(--text-muted)]">
            Memuat halaman komik...
          </BrutalCard>
        ) : error ? (
          <BrutalCard muted className="text-sm text-[var(--danger)]">
            {error}
          </BrutalCard>
        ) : pages.length === 0 ? (
          <BrutalCard muted className="text-sm text-[var(--text-muted)]">
            Tidak ada halaman gambar yang tersedia untuk chapter ini.
          </BrutalCard>
        ) : readerMode === "webtoon" ? (
          <div className="max-w-3xl mx-auto space-y-2">
            {pages.map((p) => (
              <div
                key={p.index}
                className="relative w-full border-2 border-[var(--border)] rounded-[8px] overflow-hidden bg-[var(--surface-muted)]"
              >
                <span className="absolute top-2 right-2 z-10 px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)]/90 text-[11px] font-mono font-bold text-[var(--text)]">
                  Hal {p.index} / {pages.length}
                </span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.url}
                  alt={`Halaman ${p.index}`}
                  loading="lazy"
                  className="w-full h-auto block"
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-3">
            {activePage ? (
              <div
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const isLeft = e.clientX - rect.left < rect.width / 2;
                  if (isLeft) {
                    setCurrentPageIdx((i) => Math.max(0, i - 1));
                  } else {
                    setCurrentPageIdx((i) => Math.min(pages.length - 1, i + 1));
                  }
                }}
                className="relative border-2 border-[var(--border)] rounded-[12px] overflow-hidden bg-[var(--surface-muted)] cursor-pointer select-none"
              >
                <span className="absolute top-2 right-2 z-10 px-2.5 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)]/90 text-xs font-mono font-bold text-[var(--text)]">
                  Hal {currentPageIdx + 1} / {pages.length}
                </span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activePage.url}
                  alt={`Halaman ${activePage.index}`}
                  className="w-full h-auto block"
                />
              </div>
            ) : null}

            <div className="flex items-center justify-between gap-3">
              <BrutalButton
                variant="secondary"
                disabled={currentPageIdx <= 0}
                onClick={() => setCurrentPageIdx((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                <span>Sebelumnya</span>
              </BrutalButton>
              <span className="text-xs font-mono font-bold">
                Hal {currentPageIdx + 1} / {pages.length}
              </span>
              <BrutalButton
                disabled={currentPageIdx >= pages.length - 1}
                onClick={() =>
                  setCurrentPageIdx((i) => Math.min(pages.length - 1, i + 1))
                }
              >
                <span>Berikutnya</span>
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </BrutalButton>
            </div>
          </div>
        )}

        {/* Bottom Chapter Navigation Bar */}
        <BrutalCard
          padding="sm"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <BrutalButton
            variant="secondary"
            disabled={!prevChapterId}
            onClick={() => {
              if (prevChapterId) {
                router.push(`/tools/manga/${mangaId}/read/${prevChapterId}`);
              }
            }}
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            <span>Chapter Sebelumnya</span>
          </BrutalButton>

          {chapters.length > 0 ? (
            <select
              aria-label="Pilih Chapter"
              value={chapterId}
              onChange={(e) => {
                router.push(`/tools/manga/${mangaId}/read/${e.target.value}`);
              }}
              className="min-h-[44px] px-3 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface)] text-xs font-bold text-[var(--text)] max-w-[220px]"
            >
              {chapters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  Ch. {ch.chapter} ({ch.language.toUpperCase()})
                </option>
              ))}
            </select>
          ) : null}

          <BrutalButton
            disabled={!nextChapterId}
            onClick={() => {
              if (nextChapterId) {
                router.push(`/tools/manga/${mangaId}/read/${nextChapterId}`);
              }
            }}
          >
            <span>Chapter Selanjutnya</span>
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </BrutalButton>
        </BrutalCard>
      </div>
    </PageTransition>
  );
}

export default function MangaChapterReaderPage() {
  return (
    <Suspense
      fallback={
        <div className="py-6 text-sm text-[var(--text-muted)]">
          Memuat reader...
        </div>
      }
    >
      <MangaChapterReaderContent />
    </Suspense>
  );
}
