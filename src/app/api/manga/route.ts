import { NextRequest, NextResponse } from "next/server";

const MANGADEX_API = "https://api.mangadex.org";
const ANILIST_API = "https://graphql.anilist.co";
const MANGADEX_HEADERS = {
  Accept: "application/json",
  "User-Agent": "MoriCreativeHub/3.5 (contact@mori.app)",
};
const ANILIST_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json",
  "User-Agent": "MoriApp/3.5",
};

function proxyImg(url: string): string {
  return `/api/proxy-download?url=${encodeURIComponent(url)}&download=0`;
}

interface MangaDexRelationship {
  id: string;
  type: string;
  attributes?: {
    fileName?: string;
    name?: string;
  };
}

interface MangaDexManga {
  id: string;
  attributes: {
    title?: Record<string, string>;
    altTitles?: Array<Record<string, string>>;
    description?: Record<string, string>;
    status?: string;
    year?: number;
    tags?: Array<{
      id: string;
      attributes?: { name?: Record<string, string> };
    }>;
  };
  relationships?: MangaDexRelationship[];
}

interface AniListMangaRaw {
  id: number;
  title?: { romaji?: string | null; english?: string | null; native?: string | null };
  description?: string | null;
  status?: string | null;
  startDate?: { year?: number | null };
  coverImage?: { extraLarge?: string | null; large?: string | null };
  genres?: string[] | null;
  staff?: { nodes?: Array<{ name?: { full?: string | null } }> };
}

let cachedTagMap: { data: Map<string, string>; expiresAt: number } | null = null;

async function getMangaDexTagId(genre: string): Promise<string | null> {
  const key = genre.trim().toLowerCase();
  if (!key || key === "all") return null;

  if (!cachedTagMap || cachedTagMap.expiresAt < Date.now()) {
    try {
      const res = await fetch(`${MANGADEX_API}/manga/tag`, {
        headers: MANGADEX_HEADERS,
        signal: AbortSignal.timeout(5000),
        next: { revalidate: 3600 },
      });
      if (res.ok) {
        const json = (await res.json()) as {
          data?: Array<{ id: string; attributes?: { name?: Record<string, string> } }>;
        };
        const map = new Map<string, string>();
        for (const tag of json.data ?? []) {
          const en = tag.attributes?.name?.en?.toLowerCase();
          if (en) map.set(en, tag.id);
        }
        cachedTagMap = { data: map, expiresAt: Date.now() + 3600 * 1000 };
      }
    } catch {
      return null;
    }
  }

  return cachedTagMap?.data.get(key) ?? null;
}

function pickLocalizedText(
  map: Record<string, string> | undefined,
  fallback = ""
): string {
  if (!map) return fallback;
  return (
    map.id ||
    map.en ||
    map["ja-ro"] ||
    map.ja ||
    Object.values(map)[0] ||
    fallback
  );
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

function mapMangaSummary(item: MangaDexManga) {
  const coverRel = item.relationships?.find((r) => r.type === "cover_art");
  const authorRel = item.relationships?.find((r) => r.type === "author");
  const artistRel = item.relationships?.find((r) => r.type === "artist");

  const fileName = coverRel?.attributes?.fileName;
  const coverUrl = fileName
    ? proxyImg(`https://uploads.mangadex.org/covers/${item.id}/${fileName}.512.jpg`)
    : "";

  return {
    id: item.id,
    title: pickLocalizedText(item.attributes.title, "Untitled Manga"),
    altTitles: (item.attributes.altTitles ?? [])
      .map((t) => Object.values(t)[0])
      .filter(Boolean)
      .slice(0, 3),
    description: pickLocalizedText(
      item.attributes.description,
      "Tidak ada sinopsis."
    ),
    status: item.attributes.status || "unknown",
    year: item.attributes.year || null,
    author: authorRel?.attributes?.name || "Unknown",
    artist: artistRel?.attributes?.name || authorRel?.attributes?.name || "Unknown",
    coverUrl,
    tags: (item.attributes.tags ?? [])
      .map((t) => pickLocalizedText(t.attributes?.name))
      .filter(Boolean)
      .slice(0, 8),
  };
}

async function searchAniListMangaFallback(
  q: string,
  genre: string,
  status: string
) {
  const query = `
  query ($page: Int, $perPage: Int, $search: String, $genre: String, $status: MediaStatus, $sort: [MediaSort]) {
    Page(page: $page, perPage: $perPage) {
      media(type: MANGA, isAdult: false, search: $search, genre: $genre, status: $status, sort: $sort) {
        id
        title { romaji english native }
        description(asHtml: false)
        status
        startDate { year }
        coverImage { extraLarge large }
        genres
        staff(perPage: 2) { nodes { name { full } } }
      }
    }
  }`;
  const variables: Record<string, unknown> = {
    page: 1,
    perPage: 20,
    sort: q ? ["SEARCH_MATCH", "POPULARITY_DESC"] : ["TRENDING_DESC", "POPULARITY_DESC"],
  };
  if (q) variables.search = q;
  if (genre && genre.toLowerCase() !== "all") variables.genre = genre;
  if (status === "ongoing") variables.status = "RELEASING";
  else if (status === "completed") variables.status = "FINISHED";

  const res = await fetch(ANILIST_API, {
    method: "POST",
    headers: ANILIST_HEADERS,
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(6000),
    next: { revalidate: 300 },
  });
  if (!res.ok) throw new Error(`AniList Manga HTTP ${res.status}`);
  const json = (await res.json()) as { data?: { Page?: { media?: AniListMangaRaw[] } } };

  return (json.data?.Page?.media ?? []).map((m) => ({
    id: `anilist-${m.id}`,
    title: m.title?.english || m.title?.romaji || "Untitled Manga",
    altTitles: [m.title?.native].filter((x): x is string => Boolean(x)),
    description: stripHtml(m.description),
    status: m.status === "RELEASING" ? "ongoing" : m.status === "FINISHED" ? "completed" : "unknown",
    year: m.startDate?.year ?? null,
    author: m.staff?.nodes?.[0]?.name?.full || "Unknown",
    artist: m.staff?.nodes?.[0]?.name?.full || "Unknown",
    coverUrl: m.coverImage?.extraLarge || m.coverImage?.large || "",
    tags: m.genres ?? [],
  }));
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action") || "search";

  try {
    if (action === "search") {
      const q = (searchParams.get("q") || "").trim();
      const genre = (searchParams.get("genre") || "").trim();
      const status = (searchParams.get("status") || "").trim().toLowerCase();

      // Primary: MangaDex REST API with required User-Agent
      try {
        const params = new URLSearchParams({
          limit: "20",
          "order[followedCount]": "desc",
        });
        params.append("includes[]", "cover_art");
        params.append("includes[]", "author");
        params.append("contentRating[]", "safe");
        params.append("contentRating[]", "suggestive");

        if (q) {
          params.set("title", q);
        }
        if (status && status !== "all") {
          params.append("status[]", status);
        }
        if (genre && genre.toLowerCase() !== "all") {
          const tagId = await getMangaDexTagId(genre);
          if (tagId) {
            params.append("includedTags[]", tagId);
          }
        }

        const res = await fetch(`${MANGADEX_API}/manga?${params.toString()}`, {
          headers: MANGADEX_HEADERS,
          signal: AbortSignal.timeout(6000),
          next: { revalidate: 300 },
        });
        if (res.ok) {
          const json = (await res.json()) as { data?: MangaDexManga[] };
          const results = (json.data ?? []).map(mapMangaSummary);
          if (results.length > 0) {
            return NextResponse.json({ results, source: "mangadex" });
          }
        }
      } catch {
        // Fallback to AniList Manga GraphQL
      }

      const fallbackResults = await searchAniListMangaFallback(q, genre, status);
      return NextResponse.json({ results: fallbackResults, source: "anilist" });
    }

    if (action === "detail") {
      const id = (searchParams.get("id") || "").trim();
      if (!id) {
        return NextResponse.json({ error: "Missing manga id." }, { status: 400 });
      }

      if (id.startsWith("anilist-")) {
        const numericId = Number(id.replace("anilist-", ""));
        const query = `
        query ($id: Int) {
          Media(id: $id, type: MANGA) {
            id
            title { romaji english native }
            description(asHtml: false)
            status
            startDate { year }
            coverImage { extraLarge large }
            genres
            staff(perPage: 2) { nodes { name { full } } }
          }
        }`;
        const res = await fetch(ANILIST_API, {
          method: "POST",
          headers: ANILIST_HEADERS,
          body: JSON.stringify({ query, variables: { id: numericId } }),
          signal: AbortSignal.timeout(6000),
          next: { revalidate: 300 },
        });
        if (!res.ok) {
          return NextResponse.json({ error: "Manga tidak ditemukan." }, { status: 404 });
        }
        const json = (await res.json()) as { data?: { Media?: AniListMangaRaw } };
        const m = json.data?.Media;
        if (!m) {
          return NextResponse.json({ error: "Manga tidak ditemukan." }, { status: 404 });
        }
        return NextResponse.json({
          manga: {
            id,
            title: m.title?.english || m.title?.romaji || "Untitled Manga",
            altTitles: [m.title?.native].filter((x): x is string => Boolean(x)),
            description: stripHtml(m.description),
            status: m.status === "RELEASING" ? "ongoing" : "completed",
            year: m.startDate?.year ?? null,
            author: m.staff?.nodes?.[0]?.name?.full || "Unknown",
            artist: m.staff?.nodes?.[0]?.name?.full || "Unknown",
            coverUrl: m.coverImage?.extraLarge || m.coverImage?.large || "",
            tags: m.genres ?? [],
          },
          chapters: [],
        });
      }

      const [detailRes, feedRes] = await Promise.all([
        fetch(
          `${MANGADEX_API}/manga/${id}?includes[]=cover_art&includes[]=author&includes[]=artist`,
          {
            headers: MANGADEX_HEADERS,
            signal: AbortSignal.timeout(7000),
            next: { revalidate: 300 },
          }
        ),
        fetch(
          `${MANGADEX_API}/manga/${id}/feed?translatedLanguage[]=id&translatedLanguage[]=en&order[chapter]=asc&limit=100`,
          {
            headers: MANGADEX_HEADERS,
            signal: AbortSignal.timeout(7000),
            next: { revalidate: 300 },
          }
        ).catch(() => null),
      ]);

      if (!detailRes.ok) {
        return NextResponse.json({ error: "Manga tidak ditemukan." }, { status: 404 });
      }

      const detailJson = (await detailRes.json()) as { data?: MangaDexManga };
      if (!detailJson.data) {
        return NextResponse.json({ error: "Manga tidak ditemukan." }, { status: 404 });
      }

      const manga = mapMangaSummary(detailJson.data);
      const feedJson =
        feedRes && feedRes.ok
          ? ((await feedRes.json()) as {
              data?: Array<{
                id: string;
                attributes: {
                  chapter?: string | null;
                  title?: string | null;
                  translatedLanguage?: string;
                  pages?: number;
                  publishAt?: string;
                };
              }>;
            })
          : { data: [] };

      const chapters = (feedJson.data ?? [])
        .filter((ch) => (ch.attributes.pages ?? 0) > 0)
        .map((ch) => ({
          id: ch.id,
          chapter: ch.attributes.chapter || "Oneshot",
          title: ch.attributes.title || "",
          lang: (ch.attributes.translatedLanguage || "en").toUpperCase(),
          pages: ch.attributes.pages ?? 0,
          publishAt: ch.attributes.publishAt || "",
        }));

      return NextResponse.json({ manga, chapters });
    }

    if (action === "pages") {
      const chapterId = (searchParams.get("chapterId") || "").trim();
      if (!chapterId) {
        return NextResponse.json({ error: "Missing chapterId." }, { status: 400 });
      }

      const res = await fetch(`${MANGADEX_API}/at-home/server/${chapterId}`, {
        headers: MANGADEX_HEADERS,
        signal: AbortSignal.timeout(7000),
        cache: "no-store",
      });

      if (!res.ok) {
        throw new Error(`MangaDex at-home returned HTTP ${res.status}`);
      }

      const json = (await res.json()) as {
        baseUrl?: string;
        chapter?: {
          hash?: string;
          data?: string[];
          dataSaver?: string[];
        };
      };

      const baseUrl = json.baseUrl || "";
      const hash = json.chapter?.hash || "";
      const files = json.chapter?.data ?? json.chapter?.dataSaver ?? [];
      const folder = json.chapter?.data ? "data" : "data-saver";

      const pages = files.map((file, idx) => ({
        index: idx + 1,
        url: proxyImg(`${baseUrl}/${folder}/${hash}/${file}`),
      }));

      return NextResponse.json({ pages });
    }

    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data Manga." },
      { status: 500 }
    );
  }
}
