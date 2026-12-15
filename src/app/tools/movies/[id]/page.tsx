"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Film, Star, User } from "lucide-react";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";

interface PersonCard {
  id: string;
  name: string;
  character?: string;
  role: string;
  photoUrl: string;
}

interface MovieDetail {
  id: string;
  title: string;
  tagline: string | null;
  year: string | null;
  releaseDate: string | null;
  rating: string | null;
  score: string | null;
  voteCount: number | null;
  runtime: string | null;
  genres: string[];
  director: string;
  writers: string[];
  studio: string | null;
  country: string | null;
  languages: string | null;
  synopsis: string;
  posterUrl: string;
  cast: PersonCard[];
  crew: PersonCard[];
  trailerYoutubeId: string | null;
  similarMovies: Array<{
    id: string;
    title: string;
    year: string | null;
    genre: string;
    posterUrl: string;
  }>;
}

function PortraitAvatar({
  photoUrl,
  name,
  aspect = "aspect-[3/4]",
}: {
  photoUrl: string;
  name: string;
  aspect?: string;
}) {
  if (photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt={name}
        loading="lazy"
        className={`w-full ${aspect} object-cover object-top block bg-[var(--surface-muted)]`}
      />
    );
  }
  return (
    <div
      className={`w-full ${aspect} bg-[var(--surface-muted)] flex items-center justify-center`}
    >
      <User className="w-8 h-8 text-[var(--text-muted)]" aria-hidden="true" />
    </div>
  );
}

async function fetchMovieDetailFromBrowser(
  movieId: string
): Promise<MovieDetail | null> {
  if (!/^\d+$/.test(movieId)) return null;

  const [lookupRes, rssRes] = await Promise.all([
    fetch(`https://itunes.apple.com/lookup?id=${encodeURIComponent(movieId)}`, {
      signal: AbortSignal.timeout(6000),
    }).catch(() => null),
    fetch("https://itunes.apple.com/us/rss/topmovies/limit=25/json", {
      signal: AbortSignal.timeout(6000),
    }).catch(() => null),
  ]);

  type RssEntry = {
    id?: { attributes?: { "im:id"?: string } };
    "im:name"?: { label?: string };
    "im:artist"?: { label?: string };
    "im:image"?: Array<{ label?: string }>;
    "im:releaseDate"?: { label?: string };
    category?: { attributes?: { label?: string } };
    summary?: { label?: string };
  };

  let rssEntries: RssEntry[] = [];
  if (rssRes && rssRes.ok) {
    const t = await rssRes.text();
    if (t.trim()) {
      try {
        const j = JSON.parse(t) as { feed?: { entry?: RssEntry[] } };
        rssEntries = j.feed?.entry ?? [];
      } catch {
        rssEntries = [];
      }
    }
  }

  const similarMovies = rssEntries
    .map((e) => {
      const id = e.id?.attributes?.["im:id"] || "";
      const images = e["im:image"] ?? [];
      const rawPoster =
        images[images.length - 1]?.label || images[0]?.label || "";
      return {
        id,
        title: e["im:name"]?.label || "Movie",
        year: e["im:releaseDate"]?.label
          ? e["im:releaseDate"]!.label!.slice(0, 4)
          : null,
        genre: e.category?.attributes?.label || "Movie",
        posterUrl: rawPoster.replace(/\d+x\d+bb/, "600x900bb"),
      };
    })
    .filter((m) => Boolean(m.id) && m.id !== movieId)
    .slice(0, 8);

  if (lookupRes && lookupRes.ok) {
    const text = await lookupRes.text();
    if (text.trim()) {
      try {
        const json = JSON.parse(text) as {
          results?: Array<{
            trackId: number;
            trackName?: string;
            artistName?: string;
            primaryGenreName?: string;
            releaseDate?: string;
            trackTimeMillis?: number;
            artworkUrl100?: string;
            longDescription?: string;
            shortDescription?: string;
            contentAdvisoryRating?: string;
            country?: string;
          }>;
        };
        const item = json.results?.[0];
        if (item) {
          const mins = item.trackTimeMillis
            ? Math.round(item.trackTimeMillis / 60000)
            : 0;
          const runtime =
            mins > 0
              ? mins >= 60
                ? `${Math.floor(mins / 60)}j ${mins % 60}m`
                : `${mins}m`
              : null;
          return {
            id: String(item.trackId),
            title: item.trackName || "Untitled Movie",
            tagline: item.primaryGenreName || null,
            year: item.releaseDate ? item.releaseDate.slice(0, 4) : null,
            releaseDate: item.releaseDate
              ? item.releaseDate.slice(0, 10)
              : null,
            rating: item.contentAdvisoryRating || null,
            score: null,
            voteCount: null,
            runtime,
            genres: item.primaryGenreName ? [item.primaryGenreName] : ["Movie"],
            director: item.artistName || "Unknown",
            writers: [],
            studio: null,
            country: item.country || null,
            languages: null,
            synopsis:
              item.longDescription ||
              item.shortDescription ||
              "Tidak ada deskripsi.",
            posterUrl: (item.artworkUrl100 || "").replace(
              /\d+x\d+bb/,
              "600x900bb"
            ),
            cast: [],
            crew: item.artistName
              ? [
                  {
                    id: `dir-${item.artistName}`,
                    name: item.artistName,
                    role: "Sutradara",
                    photoUrl: "",
                  },
                ]
              : [],
            trailerYoutubeId: null,
            similarMovies,
          };
        }
      } catch {
        // Fallback to RSS entry below
      }
    }
  }

  const rssMatch = rssEntries.find(
    (e) => e.id?.attributes?.["im:id"] === movieId
  );
  if (!rssMatch) return null;
  const images = rssMatch["im:image"] ?? [];
  const rawPoster =
    images[images.length - 1]?.label || images[0]?.label || "";
  const director = rssMatch["im:artist"]?.label || "Unknown";
  return {
    id: movieId,
    title: rssMatch["im:name"]?.label || "Untitled Movie",
    tagline: rssMatch.category?.attributes?.label || null,
    year: rssMatch["im:releaseDate"]?.label
      ? rssMatch["im:releaseDate"]!.label!.slice(0, 4)
      : null,
    releaseDate: rssMatch["im:releaseDate"]?.label
      ? rssMatch["im:releaseDate"]!.label!.slice(0, 10)
      : null,
    rating: null,
    score: null,
    voteCount: null,
    runtime: null,
    genres: rssMatch.category?.attributes?.label
      ? [rssMatch.category.attributes.label]
      : ["Movie"],
    director,
    writers: [],
    studio: null,
    country: null,
    languages: null,
    synopsis: rssMatch.summary?.label || "Tidak ada deskripsi.",
    posterUrl: rawPoster.replace(/\d+x\d+bb/, "600x900bb"),
    cast: [],
    crew:
      director !== "Unknown"
        ? [{ id: `dir-${director}`, name: director, role: "Sutradara", photoUrl: "" }]
        : [],
    trailerYoutubeId: null,
    similarMovies,
  };
}

function MovieDetailContent() {
  const params = useParams<{ id: string }>();
  const movieId = params?.id ?? "";

  const [movie, setMovie] = useState<MovieDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!movieId) return;
    let active = true;
    fetch(`/api/movies/${encodeURIComponent(movieId)}`)
      .then(async (res) => {
        const text = await res.text();
        if (!text.trim()) throw new Error("Empty response");
        const parsed = JSON.parse(text) as {
          movie?: MovieDetail;
          error?: string;
        };
        if (!res.ok || parsed.error || !parsed.movie) {
          throw new Error(parsed.error || "Film tidak ditemukan.");
        }
        return parsed.movie;
      })
      .then((loadedMovie) => {
        if (!active) return;
        setMovie(loadedMovie);
        setIsLoading(false);
      })
      .catch(async () => {
        try {
          const fallbackMovie = await fetchMovieDetailFromBrowser(movieId);
          if (!active) return;
          if (fallbackMovie) {
            setMovie(fallbackMovie);
            setError(null);
          } else {
            setError("Gagal memuat detail film.");
          }
        } catch {
          if (active) setError("Gagal memuat detail film.");
        } finally {
          if (active) setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [movieId]);

  return (
    <PageTransition>
      <div className="space-y-6 py-4 sm:py-6">
        <Link
          href="/tools/movies"
          className="inline-flex items-center gap-2 px-3.5 min-h-[44px] rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface)] text-sm font-semibold text-[var(--text)] brutal-interactive"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Daftar Film</span>
        </Link>

        {isLoading ? (
          <BrutalCard muted className="text-sm text-[var(--text-muted)]">
            Memuat detail film, pemeran &amp; trailer...
          </BrutalCard>
        ) : error || !movie ? (
          <BrutalCard muted className="text-sm text-[var(--danger)]">
            {error || "Film tidak ditemukan."}
          </BrutalCard>
        ) : (
          <>
            {/* Section 1: Split Hero Card */}
            <BrutalCard padding="lg">
              <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-6 items-start">
                <div className="w-48 sm:w-56 md:w-full mx-auto md:mx-0 aspect-[2/3] rounded-xl border-2 border-[var(--border)] shadow-[4px_4px_0px_var(--shadow)] overflow-hidden bg-[var(--surface-muted)]">
                  {movie.posterUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={movie.posterUrl}
                      alt={movie.title}
                      className="w-full h-full object-cover block"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Film className="w-12 h-12 text-[var(--text-muted)]" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 space-y-4">
                  <div className="flex flex-wrap gap-2">
                    {movie.score ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded border-2 border-[var(--border)] bg-[var(--accent)] text-[var(--on-accent)] text-xs font-bold">
                        <Star className="w-3.5 h-3.5 fill-current" />
                        {movie.score}
                      </span>
                    ) : null}
                    {movie.year ? (
                      <span className="px-2.5 py-0.5 rounded border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-mono font-bold">
                        {movie.year}
                      </span>
                    ) : null}
                    {movie.runtime ? (
                      <span className="px-2.5 py-0.5 rounded border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-mono font-bold">
                        {movie.runtime}
                      </span>
                    ) : null}
                    {movie.rating ? (
                      <span className="px-2.5 py-0.5 rounded border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-bold">
                        {movie.rating}
                      </span>
                    ) : null}
                  </div>

                  <div>
                    <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)] leading-tight">
                      {movie.title}
                    </h1>
                    {movie.tagline ? (
                      <p className="mt-1 text-sm italic text-[var(--text-muted)]">
                        {movie.tagline}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {movie.genres.map((g) => (
                      <span
                        key={g}
                        className="px-3 py-1 rounded-full border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold"
                      >
                        {g}
                      </span>
                    ))}
                  </div>

                  {/* Compact 2x2 Quick Credits Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                    <div className="p-3 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)]">
                      <p className="text-[11px] font-bold uppercase text-[var(--text-muted)]">
                        Sutradara
                      </p>
                      <p className="mt-0.5 text-xs font-bold text-[var(--text)] truncate">
                        {movie.director || "-"}
                      </p>
                    </div>
                    <div className="p-3 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)]">
                      <p className="text-[11px] font-bold uppercase text-[var(--text-muted)]">
                        Penulis
                      </p>
                      <p className="mt-0.5 text-xs font-bold text-[var(--text)] truncate">
                        {movie.writers.length > 0
                          ? movie.writers.join(", ")
                          : "-"}
                      </p>
                    </div>
                    <div className="p-3 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)]">
                      <p className="text-[11px] font-bold uppercase text-[var(--text-muted)]">
                        Studio
                      </p>
                      <p className="mt-0.5 text-xs font-bold text-[var(--text)] truncate">
                        {movie.studio || "Bioskop / Streaming"}
                      </p>
                    </div>
                    <div className="p-3 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)]">
                      <p className="text-[11px] font-bold uppercase text-[var(--text-muted)]">
                        Negara
                      </p>
                      <p className="mt-0.5 text-xs font-bold text-[var(--text)] truncate">
                        {movie.country || "Internasional"}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </BrutalCard>

            {/* Section 2: Two-Column Content Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 space-y-6">
                <BrutalCard padding="lg" className="space-y-2.5">
                  <h2 className="text-lg font-bold text-[var(--text)]">
                    Sinopsis Cerita
                  </h2>
                  <p className="text-sm text-[var(--text)] leading-relaxed whitespace-pre-line">
                    {movie.synopsis}
                  </p>
                </BrutalCard>

                {movie.trailerYoutubeId ? (
                  <BrutalCard padding="lg" className="space-y-3">
                    <h2 className="text-lg font-bold text-[var(--text)]">
                      Trailer Resmi
                    </h2>
                    <div className="relative w-full aspect-video rounded-[12px] border-2 border-[var(--border)] overflow-hidden bg-black">
                      <iframe
                        src={`https://www.youtube.com/embed/${movie.trailerYoutubeId}`}
                        title={`${movie.title} Official Trailer`}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="w-full h-full border-0"
                      />
                    </div>
                  </BrutalCard>
                ) : null}
              </div>

              <div className="lg:col-span-5 space-y-6">
                <BrutalCard padding="lg" className="space-y-3">
                  <h2 className="text-lg font-bold text-[var(--text)]">
                    Detail Produksi
                  </h2>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between gap-3 py-1.5 border-b border-[var(--border)]/30">
                      <span className="font-bold text-[var(--text-muted)]">
                        Tanggal Rilis
                      </span>
                      <span className="font-mono font-bold text-[var(--text)]">
                        {movie.releaseDate || movie.year || "-"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3 py-1.5 border-b border-[var(--border)]/30">
                      <span className="font-bold text-[var(--text-muted)]">
                        Durasi
                      </span>
                      <span className="font-mono font-bold text-[var(--text)]">
                        {movie.runtime || "-"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3 py-1.5 border-b border-[var(--border)]/30">
                      <span className="font-bold text-[var(--text-muted)]">
                        Bahasa
                      </span>
                      <span className="font-bold text-[var(--text)]">
                        {movie.languages || "English"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3 py-1.5 border-b border-[var(--border)]/30">
                      <span className="font-bold text-[var(--text-muted)]">
                        Studio Produksi
                      </span>
                      <span className="font-bold text-[var(--text)] text-right">
                        {movie.studio || "-"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3 py-1.5">
                      <span className="font-bold text-[var(--text-muted)]">
                        Skor IMDb
                      </span>
                      <span className="font-mono font-bold text-[var(--text)]">
                        {movie.score ? `★ ${movie.score}/10` : "-"}
                      </span>
                    </div>
                  </div>
                </BrutalCard>

                {movie.crew.length > 0 ? (
                  <BrutalCard padding="lg" className="space-y-3">
                    <h2 className="text-lg font-bold text-[var(--text)]">
                      Sutradara &amp; Penulis
                    </h2>
                    <div className="grid grid-cols-2 gap-3">
                      {movie.crew.map((person) => (
                        <div
                          key={person.id}
                          className="rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)] overflow-hidden"
                        >
                          <div className="border-b-2 border-[var(--border)]">
                            <PortraitAvatar
                              photoUrl={person.photoUrl}
                              name={person.name}
                              aspect="aspect-[3/4]"
                            />
                          </div>
                          <div className="p-2.5">
                            <p className="font-bold text-xs text-[var(--text)] truncate">
                              {person.name}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)] truncate">
                              {person.role}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </BrutalCard>
                ) : null}
              </div>
            </div>

            {/* Section 3: Pemeran & Artis */}
            {movie.cast.length > 0 ? (
              <BrutalCard padding="lg" className="space-y-4">
                <h2 className="text-lg font-bold text-[var(--text)]">
                  Pemeran &amp; Artis ({movie.cast.length})
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                  {movie.cast.map((actor) => (
                    <div
                      key={actor.id}
                      className="rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)] overflow-hidden flex flex-col"
                    >
                      <div className="border-b-2 border-[var(--border)]">
                        <PortraitAvatar
                          photoUrl={actor.photoUrl}
                          name={actor.name}
                          aspect="aspect-[3/4]"
                        />
                      </div>
                      <div className="p-2.5 space-y-0.5">
                        <p className="font-bold text-xs text-[var(--text)] line-clamp-1">
                          {actor.name}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] line-clamp-1">
                          {actor.character || actor.role}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </BrutalCard>
            ) : null}

            {/* Section 4: Rekomendasi Film Serupa */}
            {movie.similarMovies.length > 0 ? (
              <BrutalCard padding="lg" className="space-y-4">
                <h2 className="text-lg font-bold text-[var(--text)]">
                  Rekomendasi Film Serupa
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {movie.similarMovies.map((sim) => (
                    <Link
                      key={sim.id}
                      href={`/tools/movies/${sim.id}`}
                      className="block rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)] overflow-hidden brutal-interactive"
                    >
                      <div className="aspect-[2/3] w-full bg-[var(--surface)] border-b-2 border-[var(--border)] overflow-hidden">
                        {sim.posterUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={sim.posterUrl}
                            alt={sim.title}
                            loading="lazy"
                            className="w-full h-full object-cover block"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Film className="w-6 h-6 text-[var(--text-muted)]" />
                          </div>
                        )}
                      </div>
                      <div className="p-2.5">
                        <p className="font-bold text-xs text-[var(--text)] line-clamp-2">
                          {sim.title}
                        </p>
                        {sim.year ? (
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {sim.year}
                          </p>
                        ) : null}
                      </div>
                    </Link>
                  ))}
                </div>
              </BrutalCard>
            ) : null}
          </>
        )}
      </div>
    </PageTransition>
  );
}

export default function MovieDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="py-6 text-sm text-[var(--text-muted)]">
          Memuat film...
        </div>
      }
    >
      <MovieDetailContent />
    </Suspense>
  );
}
