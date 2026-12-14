import { NextRequest, NextResponse } from "next/server";
import yts from "yt-search";

const ANILIST_API = "https://graphql.anilist.co";
const JIKAN_API = "https://api.jikan.moe/v4";
const ANILIST_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json",
  "User-Agent": "MoriApp/3.5",
};

interface AniListMediaRaw {
  id: number;
  idMal?: number | null;
  title?: {
    romaji?: string | null;
    english?: string | null;
    native?: string | null;
  };
  description?: string | null;
  averageScore?: number | null;
  popularity?: number | null;
  episodes?: number | null;
  status?: string | null;
  season?: string | null;
  seasonYear?: number | null;
  duration?: number | null;
  source?: string | null;
  format?: string | null;
  isAdult?: boolean | null;
  coverImage?: {
    extraLarge?: string | null;
    large?: string | null;
  };
  genres?: string[] | null;
  studios?: {
    nodes?: Array<{ name?: string | null; isAnimationStudio?: boolean }>;
  };
  trailer?: {
    id?: string | null;
    site?: string | null;
  } | null;
  characters?: {
    edges?: Array<{
      role?: string | null;
      node?: {
        id?: number;
        name?: { full?: string | null };
        image?: { large?: string | null; medium?: string | null };
      };
      voiceActors?: Array<{
        name?: { full?: string | null };
      }>;
    }>;
  };
  recommendations?: {
    nodes?: Array<{
      mediaRecommendation?: {
        id?: number;
        title?: { romaji?: string | null; english?: string | null };
        coverImage?: { large?: string | null; medium?: string | null };
      } | null;
    }>;
  };
}

interface JikanAnimeRaw {
  mal_id: number;
  title: string;
  title_english?: string | null;
  title_japanese?: string | null;
  synopsis?: string | null;
  score?: number | null;
  rank?: number | null;
  episodes?: number | null;
  status?: string | null;
  season?: string | null;
  year?: number | null;
  rating?: string | null;
  duration?: string | null;
  source?: string | null;
  images?: {
    jpg?: { large_image_url?: string; image_url?: string };
    webp?: { large_image_url?: string; image_url?: string };
  };
  trailer?: {
    youtube_id?: string | null;
  };
  genres?: Array<{ name: string }>;
  studios?: Array<{ name: string }>;
  producers?: Array<{ name: string }>;
}

function stripHtml(raw?: string | null): string {
  if (!raw) return "Tidak ada sinopsis.";
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

function formatAniListStatus(status?: string | null): string {
  switch (status) {
    case "RELEASING":
      return "Airing";
    case "FINISHED":
      return "Finished";
    case "NOT_YET_RELEASED":
      return "Upcoming";
    case "HIATUS":
      return "Hiatus";
    default:
      return status || "Unknown";
  }
}

function mapAniListSummary(m: AniListMediaRaw) {
  return {
    id: m.id,
    title: m.title?.english || m.title?.romaji || "Untitled Anime",
    titleEnglish: m.title?.english || null,
    titleJapanese: m.title?.native || null,
    score: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : null,
    episodes: m.episodes ?? null,
    status: formatAniListStatus(m.status),
    year: m.seasonYear ?? null,
    imageUrl: m.coverImage?.extraLarge || m.coverImage?.large || "",
    genres: m.genres ?? [],
  };
}

function mapJikanSummary(a: JikanAnimeRaw) {
  return {
    id: a.mal_id,
    title: a.title,
    titleEnglish: a.title_english || null,
    titleJapanese: a.title_japanese || null,
    score: a.score || null,
    episodes: a.episodes || null,
    status: a.status || "Unknown",
    year: a.year || null,
    imageUrl:
      a.images?.webp?.large_image_url ||
      a.images?.jpg?.large_image_url ||
      a.images?.jpg?.image_url ||
      "",
    genres: (a.genres ?? []).map((g) => g.name),
  };
}

async function fetchAniList<T>(
  query: string,
  variables: Record<string, unknown>
): Promise<T> {
  const res = await fetch(ANILIST_API, {
    method: "POST",
    headers: ANILIST_HEADERS,
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(6000),
    next: { revalidate: 300 },
  });
  if (!res.ok) {
    throw new Error(`AniList HTTP ${res.status}`);
  }
  const json = (await res.json()) as { data?: T; errors?: Array<{ message: string }> };
  if (!json.data) {
    throw new Error(json.errors?.[0]?.message || "AniList returned empty data");
  }
  return json.data;
}

const ANILIST_SEARCH_QUERY = `
query ($page: Int, $perPage: Int, $search: String, $genre: String, $sort: [MediaSort]) {
  Page(page: $page, perPage: $perPage) {
    media(type: ANIME, isAdult: false, search: $search, genre: $genre, sort: $sort) {
      id
      title { romaji english native }
      averageScore
      episodes
      status
      seasonYear
      coverImage { extraLarge large }
      genres
    }
  }
}`;

const ANILIST_DETAIL_QUERY = `
query ($id: Int) {
  Media(id: $id, type: ANIME) {
    id
    idMal
    title { romaji english native }
    description(asHtml: false)
    averageScore
    episodes
    status
    season
    seasonYear
    duration
    source
    format
    coverImage { extraLarge large }
    genres
    studios(isMain: true) { nodes { name isAnimationStudio } }
    trailer { id site }
    characters(sort: [ROLE, RELEVANCE], perPage: 12) {
      edges {
        role
        node {
          id
          name { full }
          image { large medium }
        }
        voiceActors(language: JAPANESE, sort: RELEVANCE) {
          name { full }
        }
      }
    }
    recommendations(sort: RATING_DESC, perPage: 8) {
      nodes {
        mediaRecommendation {
          id
          title { romaji english }
          coverImage { large medium }
        }
      }
    }
  }
}`;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action") || "search";

  try {
    if (action === "search") {
      const q = (searchParams.get("q") || "").trim();
      const genre = (searchParams.get("genre") || "").trim();

      // Primary: AniList GraphQL API
      try {
        const variables: Record<string, unknown> = {
          page: 1,
          perPage: 20,
          sort: q ? ["SEARCH_MATCH", "POPULARITY_DESC"] : ["TRENDING_DESC", "POPULARITY_DESC"],
        };
        if (q) variables.search = q;
        if (genre && genre.toLowerCase() !== "all") variables.genre = genre;

        const data = await fetchAniList<{ Page?: { media?: AniListMediaRaw[] } }>(
          ANILIST_SEARCH_QUERY,
          variables
        );
        const results = (data.Page?.media ?? []).map(mapAniListSummary);
        return NextResponse.json({ results, source: "anilist" });
      } catch {
        // Fallback to Jikan API v4
      }

      const jikanUrl = q
        ? `${JIKAN_API}/anime?q=${encodeURIComponent(q)}&limit=20&sfw=true`
        : `${JIKAN_API}/top/anime?filter=airing&limit=20&sfw=true`;

      const res = await fetch(jikanUrl, {
        headers: { Accept: "application/json", "User-Agent": "MoriApp/3.5" },
        signal: AbortSignal.timeout(7000),
        next: { revalidate: 300 },
      });
      if (!res.ok) {
        throw new Error(`Anime API returned HTTP ${res.status}`);
      }
      const json = (await res.json()) as { data?: JikanAnimeRaw[] };
      let results = (json.data ?? []).map(mapJikanSummary);
      if (genre && genre.toLowerCase() !== "all") {
        const gLower = genre.toLowerCase();
        results = results.filter((a) =>
          a.genres.some((g) => g.toLowerCase() === gLower)
        );
      }
      return NextResponse.json({ results, source: "jikan" });
    }

    if (action === "detail") {
      const id = Number(searchParams.get("id"));
      if (!id || Number.isNaN(id)) {
        return NextResponse.json({ error: "Missing or invalid anime id." }, { status: 400 });
      }

      // Primary: AniList GraphQL Detail
      try {
        const data = await fetchAniList<{ Media?: AniListMediaRaw }>(
          ANILIST_DETAIL_QUERY,
          { id }
        );
        const m = data.Media;
        if (m) {
          let trailerYoutubeId =
            m.trailer?.site === "youtube" && m.trailer.id ? m.trailer.id : null;
          const displayTitle = m.title?.english || m.title?.romaji || "Anime";

          if (!trailerYoutubeId) {
            try {
              const yt = await yts(`${displayTitle} official anime trailer`);
              trailerYoutubeId = yt.videos?.[0]?.videoId ?? null;
            } catch {
              // Non-fatal
            }
          }

          const studioNames = (m.studios?.nodes ?? [])
            .map((s) => s.name)
            .filter((n): n is string => Boolean(n));

          const characters = (m.characters?.edges ?? []).map((edge, idx) => ({
            id: edge.node?.id || idx + 1,
            name: edge.node?.name?.full || "Unknown",
            role: edge.role || "Character",
            imageUrl: edge.node?.image?.large || edge.node?.image?.medium || "",
            voiceActor: edge.voiceActors?.[0]?.name?.full || null,
          }));

          const recommendations = (m.recommendations?.nodes ?? [])
            .map((n) => n.mediaRecommendation)
            .filter((r): r is NonNullable<typeof r> => Boolean(r?.id))
            .map((r) => ({
              id: r.id!,
              title: r.title?.english || r.title?.romaji || "Anime",
              imageUrl: r.coverImage?.large || r.coverImage?.medium || "",
            }));

          return NextResponse.json({
            anime: {
              ...mapAniListSummary(m),
              synopsis: stripHtml(m.description),
              rank: null,
              season: m.season || null,
              rating: m.format || null,
              duration: m.duration ? `${m.duration} min/ep` : null,
              source: m.source || null,
              studios: studioNames,
              producers: [],
              trailerYoutubeId,
            },
            characters,
            recommendations,
          });
        }
      } catch {
        // Fallback to Jikan Detail
      }

      const [detailRes, charsRes, recsRes] = await Promise.all([
        fetch(`${JIKAN_API}/anime/${id}/full`, {
          headers: { Accept: "application/json", "User-Agent": "MoriApp/3.5" },
          signal: AbortSignal.timeout(7000),
          next: { revalidate: 300 },
        }),
        fetch(`${JIKAN_API}/anime/${id}/characters`, {
          headers: { Accept: "application/json", "User-Agent": "MoriApp/3.5" },
          signal: AbortSignal.timeout(7000),
          next: { revalidate: 300 },
        }).catch(() => null),
        fetch(`${JIKAN_API}/anime/${id}/recommendations`, {
          headers: { Accept: "application/json", "User-Agent": "MoriApp/3.5" },
          signal: AbortSignal.timeout(7000),
          next: { revalidate: 300 },
        }).catch(() => null),
      ]);

      if (!detailRes.ok) {
        return NextResponse.json({ error: "Anime tidak ditemukan." }, { status: 404 });
      }

      const detailJson = (await detailRes.json()) as { data?: JikanAnimeRaw };
      const a = detailJson.data;
      if (!a) {
        return NextResponse.json({ error: "Anime tidak ditemukan." }, { status: 404 });
      }

      let trailerYoutubeId = a.trailer?.youtube_id || null;
      if (!trailerYoutubeId) {
        try {
          const search = await yts(`${a.title} official anime trailer`);
          trailerYoutubeId = search.videos?.[0]?.videoId ?? null;
        } catch {
          // Non-fatal
        }
      }

      const charsJson =
        charsRes && charsRes.ok
          ? ((await charsRes.json()) as {
              data?: Array<{
                role?: string;
                character?: {
                  mal_id: number;
                  name: string;
                  images?: { jpg?: { image_url?: string } };
                };
                voice_actors?: Array<{
                  language?: string;
                  person?: { name: string };
                }>;
              }>;
            })
          : { data: [] };

      const characters = (charsJson.data ?? []).slice(0, 12).map((c, idx) => ({
        id: c.character?.mal_id || idx + 1,
        name: c.character?.name || "Unknown",
        role: c.role || "Character",
        imageUrl: c.character?.images?.jpg?.image_url || "",
        voiceActor:
          c.voice_actors?.find((v) => v.language === "Japanese")?.person?.name || null,
      }));

      const recsJson =
        recsRes && recsRes.ok
          ? ((await recsRes.json()) as {
              data?: Array<{
                entry?: {
                  mal_id: number;
                  title: string;
                  images?: { jpg?: { image_url?: string } };
                };
              }>;
            })
          : { data: [] };

      const recommendations = (recsJson.data ?? [])
        .slice(0, 8)
        .map((r) => ({
          id: r.entry?.mal_id || 0,
          title: r.entry?.title || "",
          imageUrl: r.entry?.images?.jpg?.image_url || "",
        }))
        .filter((r) => r.id > 0);

      return NextResponse.json({
        anime: {
          ...mapJikanSummary(a),
          synopsis: a.synopsis || "Tidak ada sinopsis.",
          rank: a.rank || null,
          season: a.season || null,
          rating: a.rating || null,
          duration: a.duration || null,
          source: a.source || null,
          studios: (a.studios ?? []).map((s) => s.name),
          producers: (a.producers ?? []).map((p) => p.name),
          trailerYoutubeId,
        },
        characters,
        recommendations,
      });
    }

    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data Anime." },
      { status: 500 }
    );
  }
}
