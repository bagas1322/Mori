"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, Search } from "lucide-react";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { BrutalButton } from "@/components/ui/BrutalButton";
import { BrutalInput } from "@/components/ui/BrutalInput";

interface MangaSummary {
  id: string;
  title: string;
  description: string;
  status: string;
  year: number | null;
  author: string;
  coverUrl: string;
  tags: string[];
}

const MANGA_GENRES = [
  { id: "all", label: "Semua Genre" },
  { id: "Action", label: "Action" },
  { id: "Adventure", label: "Adventure" },
  { id: "Comedy", label: "Comedy" },
  { id: "Drama", label: "Drama" },
  { id: "Fantasy", label: "Fantasy" },
  { id: "Horror", label: "Horror" },
  { id: "Mystery", label: "Mystery" },
  { id: "Romance", label: "Romance" },
  { id: "Sci-Fi", label: "Sci-Fi" },
  { id: "Slice of Life", label: "Slice of Life" },
];

export default function MangaSearchPage() {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedGenre, setSelectedGenre] = useState<string>("all");
  const [results, setResults] = useState<MangaSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchManga = async (
    searchText: string,
    genre = selectedGenre,
    status = statusFilter
  ) => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        action: "search",
        q: searchText.trim(),
      });
      if (genre && genre !== "all") params.set("genre", genre);
      if (status && status !== "all") params.set("status", status);
      const res = await fetch(`/api/manga?${params.toString()}`);
      const data = (await res.json()) as {
        results?: MangaSummary[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal memuat manga.");
      setResults(data.results ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat manga.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/manga?action=search&q=")
      .then((res) => res.json())
      .then((data: { results?: MangaSummary[]; error?: string }) => {
        if (!active) return;
        if (data.error) setError(data.error);
        else setResults(data.results ?? []);
        setIsLoading(false);
      })
      .catch(() => {
        if (active) {
          setError("Gagal memuat manga.");
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    if (statusFilter === "all") return results;
    return results.filter((m) => m.status === statusFilter);
  }, [results, statusFilter]);

  return (
    <PageTransition>
      <div className="space-y-6 py-4 sm:py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-3.5 min-h-[44px] rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface)] text-sm font-semibold text-[var(--text)] brutal-interactive"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Beranda</span>
          </Link>
          <span className="px-3 py-1 rounded-md border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-bold uppercase tracking-wider">
            MangaDex Reader
          </span>
        </div>

        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
            Komik &amp; Manga
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Cari komik, lihat daftar chapter Bahasa Indonesia &amp; Inggris, dan baca langsung di dalam Mori.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchManga(query);
          }}
          className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
        >
          <div className="flex-1">
            <BrutalInput
              placeholder="Cari judul komik atau manga (contoh: Solo Leveling, One Piece)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <BrutalButton type="submit" disabled={isLoading}>
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>{isLoading ? "Mencari..." : "Cari Komik"}</span>
          </BrutalButton>
        </form>

        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-2">
            {MANGA_GENRES.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setSelectedGenre(g.id);
                  fetchManga(query, g.id, statusFilter);
                }}
                className={[
                  "px-3.5 min-h-[44px] rounded-full border-2 border-[var(--border)] text-xs font-bold cursor-pointer brutal-interactive",
                  selectedGenre === g.id
                    ? "bg-[var(--accent)] text-[var(--on-accent)]"
                    : "bg-[var(--surface)] text-[var(--text)]",
                ].join(" ")}
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { id: "all", label: "Semua Status" },
              { id: "ongoing", label: "Ongoing" },
              { id: "completed", label: "Completed" },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => {
                  setStatusFilter(pill.id);
                  fetchManga(query, selectedGenre, pill.id);
                }}
                className={[
                  "px-3.5 min-h-[44px] rounded-full border-2 border-[var(--border)] text-xs font-bold cursor-pointer",
                  statusFilter === pill.id
                    ? "bg-[var(--surface-muted)] text-[var(--text)] underline"
                    : "bg-[var(--surface)] text-[var(--text-muted)]",
                ].join(" ")}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <BrutalCard muted className="text-sm text-[var(--text-muted)]">
            Memuat katalog MangaDex...
          </BrutalCard>
        ) : error ? (
          <BrutalCard muted className="text-sm text-[var(--danger)]">
            {error}
          </BrutalCard>
        ) : filtered.length === 0 ? (
          <BrutalCard muted className="text-sm text-[var(--text-muted)]">
            Tidak ada komik yang ditemukan.
          </BrutalCard>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {filtered.map((manga) => (
              <Link
                key={manga.id}
                href={`/tools/manga/${manga.id}?title=${encodeURIComponent(manga.title)}`}
                className="block h-full"
              >
                <BrutalCard
                  interactive
                  padding="none"
                  className="h-full overflow-hidden flex flex-col justify-between"
                >
                  <div className="relative w-full aspect-[3/4] bg-[var(--surface-muted)] border-b-2 border-[var(--border)] overflow-hidden">
                    {manga.coverUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={manga.coverUrl}
                        alt={manga.title}
                        className="w-full h-full object-cover block"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <BookOpen className="w-8 h-8 text-[var(--text-muted)]" />
                      </div>
                    )}
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)] text-[10px] font-bold uppercase">
                      {manga.status}
                    </span>
                  </div>

                  <div className="p-3 space-y-1">
                    <h2 className="font-bold text-sm text-[var(--text)] line-clamp-2">
                      {manga.title}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {manga.author}
                    </p>
                  </div>
                </BrutalCard>
              </Link>
            ))}
          </div>
        )}
      </div>
    </PageTransition>
  );
}
