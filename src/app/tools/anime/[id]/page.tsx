"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Star } from "lucide-react";
import { PageTransition } from "@/components/layout/PageTransition";
import { BrutalCard } from "@/components/ui/BrutalCard";

interface AnimeDetail {
  id: number;
  title: string;
  titleEnglish: string | null;
  titleJapanese: string | null;
  synopsis: string;
  score: number | null;
  rank: number | null;
  episodes: number | null;
  status: string;
  season: string | null;
  year: number | null;
  rating: string | null;
  duration: string | null;
  source: string | null;
  imageUrl: string;
  genres: string[];
  studios: string[];
  producers: string[];
  trailerYoutubeId: string | null;
}

interface CharacterItem {
  id: number;
  name: string;
  role: string;
  imageUrl: string;
  voiceActor: string | null;
}

interface RecItem {
  id: number;
  title: string;
  imageUrl: string;
}

function AnimeDetailContent() {
  const params = useParams<{ id: string }>();
  const animeId = params?.id ?? "";

  const [anime, setAnime] = useState<AnimeDetail | null>(null);
  const [characters, setCharacters] = useState<CharacterItem[]>([]);
  const [recommendations, setRecommendations] = useState<RecItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!animeId) return;
    let active = true;
    fetch(`/api/anime?action=detail&id=${encodeURIComponent(animeId)}`)
      .then(async (res) => {
        const text = await res.text();
        if (!text.trim()) throw new Error("Empty response");
        return JSON.parse(text) as {
          anime?: AnimeDetail;
          characters?: CharacterItem[];
          recommendations?: RecItem[];
          error?: string;
        };
      })
      .then(
        (data: {
          anime?: AnimeDetail;
          characters?: CharacterItem[];
          recommendations?: RecItem[];
          error?: string;
        }) => {
          if (!active) return;
          if (data.error || !data.anime) {
            setError(data.error || "Anime tidak ditemukan.");
          } else {
            setAnime(data.anime);
            setCharacters(data.characters ?? []);
            setRecommendations(data.recommendations ?? []);
          }
          setIsLoading(false);
        }
      )
      .catch(() => {
        if (active) {
          setError("Gagal memuat detail anime.");
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [animeId]);

  return (
    <PageTransition>
      <div className="space-y-6 py-4 sm:py-6">
        <Link
          href="/tools/anime"
          className="inline-flex items-center gap-2 px-3.5 min-h-[44px] rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface)] text-sm font-semibold text-[var(--text)] brutal-interactive"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Daftar Anime</span>
        </Link>

        {isLoading ? (
          <BrutalCard muted className="text-sm text-[var(--text-muted)]">
            Memuat detail anime &amp; trailer...
          </BrutalCard>
        ) : error || !anime ? (
          <BrutalCard muted className="text-sm text-[var(--danger)]">
            {error || "Anime tidak ditemukan."}
          </BrutalCard>
        ) : (
          <>
            {/* Hero Detail */}
            <BrutalCard padding="lg" className="space-y-5">
              <div className="flex flex-col sm:flex-row gap-5">
                {anime.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={anime.imageUrl}
                    alt={anime.title}
                    className="w-44 sm:w-52 aspect-[3/4] rounded-[12px] border-2 border-[var(--border)] shadow-[3px_3px_0px_var(--shadow)] object-cover shrink-0 mx-auto sm:mx-0"
                  />
                ) : null}

                <div className="flex-1 min-w-0 space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {anime.score ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded border-2 border-[var(--border)] bg-[var(--accent)] text-[var(--on-accent)] text-xs font-bold">
                        <Star className="w-3.5 h-3.5 fill-current" />
                        {anime.score}
                      </span>
                    ) : null}
                    {anime.rank ? (
                      <span className="px-2.5 py-0.5 rounded border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-mono font-bold">
                        Rank #{anime.rank}
                      </span>
                    ) : null}
                    <span className="px-2.5 py-0.5 rounded border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-bold">
                      {anime.episodes ? `${anime.episodes} Eps` : anime.status}
                    </span>
                    {anime.year ? (
                      <span className="px-2.5 py-0.5 rounded border-2 border-[var(--border)] bg-[var(--surface-muted)] text-xs font-mono font-bold uppercase">
                        {anime.season ? `${anime.season} ` : ""}
                        {anime.year}
                      </span>
                    ) : null}
                  </div>

                  <div>
                    <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
                      {anime.title}
                    </h1>
                    {anime.titleJapanese || anime.titleEnglish ? (
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        {[anime.titleEnglish, anime.titleJapanese]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {anime.genres.map((g) => (
                      <span
                        key={g}
                        className="px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold"
                      >
                        {g}
                      </span>
                    ))}
                  </div>

                  {/* Production Metadata */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2 text-xs">
                    <div className="p-2.5 rounded-lg border-2 border-[var(--border)] bg-[var(--surface-muted)]">
                      <span className="block text-[var(--text-muted)] font-semibold">
                        Studio
                      </span>
                      <span className="font-bold">
                        {anime.studios.join(", ") || "-"}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg border-2 border-[var(--border)] bg-[var(--surface-muted)]">
                      <span className="block text-[var(--text-muted)] font-semibold">
                        Source
                      </span>
                      <span className="font-bold">{anime.source || "-"}</span>
                    </div>
                    <div className="p-2.5 rounded-lg border-2 border-[var(--border)] bg-[var(--surface-muted)]">
                      <span className="block text-[var(--text-muted)] font-semibold">
                        Durasi
                      </span>
                      <span className="font-bold">{anime.duration || "-"}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t-2 border-[var(--border)] space-y-1.5">
                <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Deskripsi / Sinopsis
                </h2>
                <p className="text-sm text-[var(--text)] leading-relaxed whitespace-pre-line">
                  {anime.synopsis}
                </p>
              </div>
            </BrutalCard>

            {/* Embedded YouTube Trailer */}
            {anime.trailerYoutubeId ? (
              <BrutalCard padding="lg" className="space-y-3">
                <h2 className="text-lg font-bold text-[var(--text)]">
                  Official Trailer
                </h2>
                <div className="w-full aspect-video rounded-[12px] border-2 border-[var(--border)] bg-black overflow-hidden">
                  <iframe
                    src={`https://www.youtube.com/embed/${anime.trailerYoutubeId}`}
                    title={`${anime.title} Trailer`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                </div>
              </BrutalCard>
            ) : null}

            {/* Characters & Seiyuu */}
            {characters.length > 0 ? (
              <BrutalCard padding="lg" className="space-y-4">
                <h2 className="text-lg font-bold text-[var(--text)]">
                  Pemeran Utama &amp; Seiyuu
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {characters.map((ch) => (
                    <div
                      key={ch.id}
                      className="flex items-center gap-2.5 p-2 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)]"
                    >
                      {ch.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={ch.imageUrl}
                          alt={ch.name}
                          className="w-12 h-14 rounded-md border border-[var(--border)] object-cover shrink-0"
                        />
                      ) : null}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--text)] truncate">
                          {ch.name}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate">
                          {ch.role}
                        </p>
                        {ch.voiceActor ? (
                          <p className="text-[10px] font-mono text-[var(--text)] truncate mt-0.5">
                            CV: {ch.voiceActor}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </BrutalCard>
            ) : null}

            {/* Recommendations */}
            {recommendations.length > 0 ? (
              <BrutalCard padding="lg" className="space-y-4">
                <h2 className="text-lg font-bold text-[var(--text)]">
                  Rekomendasi Anime Serupa
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {recommendations.map((rec) => (
                    <Link
                      key={rec.id}
                      href={`/tools/anime/${rec.id}`}
                      className="block rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-muted)] overflow-hidden brutal-interactive"
                    >
                      {rec.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={rec.imageUrl}
                          alt={rec.title}
                          className="w-full aspect-[3/4] object-cover border-b-2 border-[var(--border)]"
                        />
                      ) : null}
                      <p className="p-2 text-xs font-bold line-clamp-2">
                        {rec.title}
                      </p>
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

export default function AnimeDetailPage() {
  return (
    <Suspense fallback={<div className="py-6 text-sm text-[var(--text-muted)]">Memuat anime...</div>}>
      <AnimeDetailContent />
    </Suspense>
  );
}
