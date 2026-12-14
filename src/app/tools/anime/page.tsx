"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Search, Star, Tv } from "lucide-react";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { BrutalButton } from "@/components/ui/BrutalButton";
import { BrutalInput } from "@/components/ui/BrutalInput";

interface AnimeSummary {
  id: number;
  title: string;
  score: number | null;
  episodes: number | null;
  status: string;
  year: number | null;
  imageUrl: string;
  genres: string[];
}

const ANIME_GENRES = [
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

export default function AnimeExplorerPage() {
  const [query, setQuery] = useState("");
  const [selectedGenre, setSelectedGenre] = useState("all");
  const [results, setResults] = useState<AnimeSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAnime = async (q: string, genre = selectedGenre) => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        action: "search",
        q: q.trim(),
      });
      if (genre && genre !== "all") params.set("genre", genre);
      const res = await fetch(`/api/anime?${params.toString()}`);
      const data = (await res.json()) as {
        results?: AnimeSummary[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal memuat anime.");
      setResults(data.results ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat anime.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/anime?action=search&q=")
      .then((res) => res.json())
      .then((data: { results?: AnimeSummary[]; error?: string }) => {
        if (!active) return;
        if (data.error) setError(data.error);
        else setResults(data.results ?? []);
        setIsLoading(false);
      })
      .catch(() => {
        if (active) {
          setError("Gagal memuat anime.");
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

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
            AniList Anime Explorer
          </span>
        </div>

        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
            Anime Explorer
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Jelajahi anime musiman, studio, seiyuu, dan tonton trailer resminya.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchAnime(query);
          }}
          className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
        >
          <div className="flex-1">
            <BrutalInput
              placeholder="Cari judul anime (contoh: Frieren, Jujutsu Kaisen)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <BrutalButton type="submit" disabled={isLoading}>
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>{isLoading ? "Mencari..." : "Cari Anime"}</span>
          </BrutalButton>
        </form>

        <div className="flex flex-wrap gap-2">
          {ANIME_GENRES.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => {
                setSelectedGenre(g.id);
                fetchAnime(query, g.id);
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

        {isLoading ? (
          <BrutalCard muted className="text-sm text-[var(--text-muted)]">
            Memuat daftar anime...
          </BrutalCard>
        ) : error ? (
          <BrutalCard muted className="text-sm text-[var(--danger)]">
            {error}
          </BrutalCard>
        ) : results.length === 0 ? (
          <BrutalCard muted className="text-sm text-[var(--text-muted)]">
            Tidak ada anime yang ditemukan.
          </BrutalCard>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {results.map((anime) => (
              <Link
                key={anime.id}
                href={`/tools/anime/${anime.id}`}
                className="block h-full"
              >
                <BrutalCard
                  interactive
                  padding="none"
                  className="h-full overflow-hidden flex flex-col justify-between"
                >
                  <div className="relative w-full aspect-[3/4] bg-[var(--surface-muted)] border-b-2 border-[var(--border)] overflow-hidden">
                    {anime.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={anime.imageUrl}
                        alt={anime.title}
                        className="w-full h-full object-cover block"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Tv className="w-8 h-8 text-[var(--text-muted)]" />
                      </div>
                    )}
                    {anime.score ? (
                      <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--accent)] text-[var(--on-accent)] text-[11px] font-bold">
                        <Star className="w-3 h-3 fill-current" />
                        {anime.score}
                      </span>
                    ) : null}
                  </div>

                  <div className="p-3 space-y-1">
                    <h2 className="font-bold text-sm text-[var(--text)] line-clamp-2">
                      {anime.title}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {anime.episodes ? `${anime.episodes} Eps` : anime.status}
                      {anime.year ? ` · ${anime.year}` : ""}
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
