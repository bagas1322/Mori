"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Film, Search } from "lucide-react";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";
import { BrutalButton } from "@/components/ui/BrutalButton";
import { BrutalInput } from "@/components/ui/BrutalInput";

interface MovieSummary {
  id: string;
  title: string;
  year: string | null;
  rating: string | null;
  genre: string;
  posterUrl: string;
}

const MOVIE_GENRES = [
  { id: "all", label: "Semua Genre" },
  { id: "Action", label: "Action" },
  { id: "Adventure", label: "Adventure" },
  { id: "Animation", label: "Animation" },
  { id: "Comedy", label: "Comedy" },
  { id: "Crime", label: "Crime" },
  { id: "Drama", label: "Drama" },
  { id: "Fantasy", label: "Fantasy" },
  { id: "Horror", label: "Horror" },
  { id: "Sci-Fi", label: "Sci-Fi" },
  { id: "Thriller", label: "Thriller" },
];

async function safeParseJson<T>(res: Response): Promise<T | null> {
  const text = await res.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function fetchMoviesFromBrowser(
  q: string,
  genre: string
): Promise<MovieSummary[]> {
  const rssRes = await fetch(
    "https://itunes.apple.com/us/rss/topmovies/limit=25/json",
    { signal: AbortSignal.timeout(6000) }
  );
  if (!rssRes.ok) throw new Error("Gagal memuat film.");
  const rssJson = await safeParseJson<{
    feed?: {
      entry?: Array<{
        id?: { attributes?: { "im:id"?: string } };
        "im:name"?: { label?: string };
        "im:image"?: Array<{ label?: string }>;
        "im:releaseDate"?: { label?: string };
        category?: { attributes?: { label?: string } };
      }>;
    };
  }>(rssRes);

  let list: MovieSummary[] = (rssJson?.feed?.entry ?? [])
    .map((e) => {
      const id = e.id?.attributes?.["im:id"] || "";
      const images = e["im:image"] ?? [];
      const rawPoster =
        images[images.length - 1]?.label || images[0]?.label || "";
      return {
        id,
        title: e["im:name"]?.label || "Untitled Movie",
        year: e["im:releaseDate"]?.label
          ? e["im:releaseDate"]!.label!.slice(0, 4)
          : null,
        rating: null,
        genre: e.category?.attributes?.label || "Movie",
        posterUrl: rawPoster.replace(/\d+x\d+bb/, "600x900bb"),
      };
    })
    .filter((m) => Boolean(m.id));

  const trimmed = q.trim().toLowerCase();
  if (trimmed) {
    list = list.filter((m) => m.title.toLowerCase().includes(trimmed));
  }
  if (genre && genre !== "all") {
    const g = genre.toLowerCase();
    list = list.filter((m) => m.genre.toLowerCase().includes(g));
  }
  return list;
}

export default function MovieExplorerPage() {
  const [query, setQuery] = useState("");
  const [selectedGenre, setSelectedGenre] = useState("all");
  const [results, setResults] = useState<MovieSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMovies = async (q: string, genre = selectedGenre) => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        action: "search",
        q: q.trim(),
      });
      if (genre && genre !== "all") params.set("genre", genre);
      const res = await fetch(`/api/movies?${params.toString()}`);
      const data = await safeParseJson<{
        results?: MovieSummary[];
        error?: string;
      }>(res);
      if (!res.ok || !data || data.error) {
        throw new Error(data?.error || "Gagal memuat film.");
      }
      setResults(data.results ?? []);
    } catch {
      try {
        const direct = await fetchMoviesFromBrowser(q, genre);
        setResults(direct);
      } catch {
        setError("Gagal memuat film.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/movies?action=search&q=")
      .then(async (res) => {
        const data = await safeParseJson<{
          results?: MovieSummary[];
          error?: string;
        }>(res);
        if (!res.ok || !data || data.error) {
          throw new Error(data?.error || "Gagal memuat film.");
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
          const direct = await fetchMoviesFromBrowser("", "all");
          if (active) {
            setResults(direct);
            setError(null);
          }
        } catch {
          if (active) setError("Gagal memuat film.");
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
            Film &amp; Bioskop
          </span>
        </div>

        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
            Film &amp; Bioskop
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Cari film, lihat sutradara, sinopsis lengkap, dan tonton trailer resminya.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchMovies(query);
          }}
          className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
        >
          <div className="flex-1">
            <BrutalInput
              placeholder="Cari judul film (contoh: Interstellar, Oppenheimer)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <BrutalButton type="submit" disabled={isLoading}>
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>{isLoading ? "Mencari..." : "Cari Film"}</span>
          </BrutalButton>
        </form>

        <div className="flex flex-wrap gap-2">
          {MOVIE_GENRES.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => {
                setSelectedGenre(g.id);
                fetchMovies(query, g.id);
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
            Memuat katalog film...
          </BrutalCard>
        ) : error ? (
          <BrutalCard muted className="text-sm text-[var(--danger)]">
            {error}
          </BrutalCard>
        ) : results.length === 0 ? (
          <BrutalCard muted className="text-sm text-[var(--text-muted)]">
            Tidak ada film yang ditemukan.
          </BrutalCard>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {results.map((movie) => (
              <Link
                key={movie.id}
                href={`/tools/movies/${movie.id}`}
                className="block h-full"
              >
                <BrutalCard
                  interactive
                  padding="none"
                  className="h-full overflow-hidden flex flex-col justify-between"
                >
                  <div className="relative w-full aspect-[2/3] bg-[var(--surface-muted)] border-b-2 border-[var(--border)] overflow-hidden">
                    {movie.posterUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={movie.posterUrl}
                        alt={movie.title}
                        className="w-full h-full object-cover block"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Film className="w-8 h-8 text-[var(--text-muted)]" />
                      </div>
                    )}
                    {movie.year ? (
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)] text-[11px] font-mono font-bold">
                        {movie.year}
                      </span>
                    ) : null}
                  </div>

                  <div className="p-3 space-y-1">
                    <h2 className="font-bold text-sm text-[var(--text)] line-clamp-2">
                      {movie.title}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {movie.genre}
                      {movie.rating ? ` · ${movie.rating}` : ""}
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
