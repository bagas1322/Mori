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

  const fetchAnimeFromBrowserAniList = async (
    q: string,
    genre: string
  ): Promise<AnimeSummary[]> => {
    const gqlQuery = `
    query ($page: Int, $perPage: Int, $search: String, $genre: String, $sort: [MediaSort]) {
      Page(page: $page, perPage: $perPage) {
        media(type: ANIME, isAdult: false, search: $search, genre: $genre, sort: $sort) {
          id
          title { romaji english }
          averageScore
          episodes
          status
          seasonYear
          coverImage { extraLarge large }
          genres
        }
      }
    }`;
    const variables: Record<string, unknown> = {
      page: 1,
      perPage: 20,
      sort: q
        ? ["SEARCH_MATCH", "POPULARITY_DESC"]
        : ["TRENDING_DESC", "POPULARITY_DESC"],
    };
    if (q.trim()) variables.search = q.trim();
    if (genre && genre !== "all") variables.genre = genre;

    const r = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query: gqlQuery, variables }),
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) throw new Error("AniList browser fallback failed");
    const rawText = await r.text();
    if (!rawText.trim()) throw new Error("AniList empty response");
    const j = JSON.parse(rawText) as {
      data?: {
        Page?: {
          media?: Array<{
            id: number;
            title?: { romaji?: string; english?: string };
            averageScore?: number | null;
            episodes?: number | null;
            status?: string | null;
            seasonYear?: number | null;
            coverImage?: { extraLarge?: string; large?: string };
            genres?: string[];
          }>;
        };
      };
    };
    return (j.data?.Page?.media ?? []).map((m) => ({
      id: m.id,
      title: m.title?.english || m.title?.romaji || "Untitled Anime",
      score: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : null,
      episodes: m.episodes ?? null,
      status: m.status || "Unknown",
      year: m.seasonYear ?? null,
      imageUrl: m.coverImage?.extraLarge || m.coverImage?.large || "",
      genres: m.genres ?? [],
    }));
  };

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
      const text = await res.text();
      const data = text.trim()
        ? (JSON.parse(text) as { results?: AnimeSummary[]; error?: string })
        : null;
      if (!res.ok || !data) throw new Error(data?.error || "Gagal memuat anime.");
      setResults(data.results ?? []);
    } catch {
      try {
        const direct = await fetchAnimeFromBrowserAniList(q, genre);
        setResults(direct);
      } catch (err2) {
        setError(err2 instanceof Error ? err2.message : "Gagal memuat anime.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/anime?action=search&q=")
      .then(async (res) => {
        const text = await res.text();
        const data = text.trim()
          ? (JSON.parse(text) as { results?: AnimeSummary[]; error?: string })
          : null;
        if (!res.ok || !data || data.error) {
          throw new Error(data?.error || "API error");
        }
        return data.results ?? [];
      })
      .then((list) => {
        if (!active) return;
        setResults(list);
        setIsLoading(false);
      })
      .catch(async () => {
        try {
          const direct = await fetchAnimeFromBrowserAniList("", "all");
          if (active) {
            setResults(direct);
            setError(null);
          }
        } catch {
          if (active) setError("Gagal memuat anime.");
        } finally {
          if (active) setIsLoading(false);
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
