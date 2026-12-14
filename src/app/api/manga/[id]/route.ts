import { NextRequest, NextResponse } from "next/server";
import { scraprComic } from "@/lib/scraprClient";

const MANGADEX_API = "https://api.mangadex.org";
const ANILIST_API = "https://graphql.anilist.co";
const MANGADEX_HEADERS = {
  Accept: "application/json",
  "User-Agent": "MoriCreativeHub/3.7 (contact@mori.app)",
};
const ANILIST_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json",
  "User-Agent": "MoriApp/3.7",
};
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function proxyImg(url: string): string {
  return `/api/proxy-download?url=${encodeURIComponent(url)}&download=0`;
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

interface MangaDexChapterRaw {
  id: string;
  attributes: {
    chapter?: string | null;
    volume?: string | null;
    title?: string | null;
    translatedLanguage?: string;
    pages?: number;
    externalUrl?: string | null;
    publishAt?: string;
  };
  relationships?: MangaDexRelationship[];
}

interface CleanChapterItem {
  id: string;
  chapter: string;
  volume: string | null;
  title: string;
  language: string;
  pagesCount: number;
  groupName: string;
  publishAt: string;
}

function mapMangaDetail(item: MangaDexManga, originalId: string) {
  const coverRel = item.relationships?.find((r) => r.type === "cover_art");
  const authorRel = item.relationships?.find((r) => r.type === "author");
  const artistRel = item.relationships?.find((r) => r.type === "artist");

  const fileName = coverRel?.attributes?.fileName;
  const coverUrl = fileName
    ? proxyImg(`https://uploads.mangadex.org/covers/${item.id}/${fileName}.512.jpg`)
    : "";

  return {
    id: originalId,
    mangadexId: item.id,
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
      .slice(0, 10),
  };
}

function normalizeAndSortChapters(rawList: MangaDexChapterRaw[]): CleanChapterItem[] {
  const dedupMap = new Map<string, CleanChapterItem>();

  for (const ch of rawList) {
    const attrs = ch.attributes;
    if (attrs.externalUrl !== null && attrs.externalUrl !== undefined) continue;
    const pagesCount = attrs.pages ?? 0;
    if (pagesCount <= 0) continue;

    const langRaw = (attrs.translatedLanguage || "en").toLowerCase();
    const chapterNum = attrs.chapter || "Oneshot";
    const key = `${chapterNum}::${langRaw}`;

    const groupRel = ch.relationships?.find((r) => r.type === "scanlation_group");
    const groupName = groupRel?.attributes?.name || "Scanlation";

    const existing = dedupMap.get(key);
    if (!existing || pagesCount > existing.pagesCount) {
      dedupMap.set(key, {
        id: ch.id,
        chapter: chapterNum,
        volume: attrs.volume || null,
        title: attrs.title || "",
        language: langRaw,
        pagesCount,
        groupName,
        publishAt: attrs.publishAt || "",
      });
    }
  }

  return Array.from(dedupMap.values()).sort((a, b) => {
    const numA = parseFloat(a.chapter);
    const numB = parseFloat(b.chapter);
    if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
      return numA - numB;
    }
    if (a.chapter === b.chapter) {
      const rank = (l: string) => (l === "id" ? 0 : l === "en" ? 1 : 2);
      return rank(a.language) - rank(b.language);
    }
    return a.chapter.localeCompare(b.chapter);
  });
}

async function fetchAniListMangaById(numericId: number) {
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
  if (!res.ok) return null;
  const json = (await res.json()) as {
    data?: {
      Media?: {
        id: number;
        title?: { romaji?: string | null; english?: string | null; native?: string | null };
        description?: string | null;
        status?: string | null;
        startDate?: { year?: number | null };
        coverImage?: { extraLarge?: string | null; large?: string | null };
        genres?: string[] | null;
        staff?: { nodes?: Array<{ name?: { full?: string | null } }> };
      };
    };
  };
  return json.data?.Media ?? null;
}

async function fetchScraprChaptersFallback(
  title: string
): Promise<CleanChapterItem[]> {
  if (!title) return [];
  const providers: Array<{
    prefix: "komiku" | "komikindo";
    mod: typeof scraprComic.komiku;
  }> = [
    { prefix: "komiku", mod: scraprComic.komiku },
    { prefix: "komikindo", mod: scraprComic.komikindo },
  ];

  for (const { prefix, mod } of providers) {
    try {
      if (!mod.search || !mod.getChapters) continue;
      const searchRes = await Promise.race([
        mod.search(title),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
      ]);
      const hits = (searchRes?.result ?? searchRes?.data ?? []) as Array<{
        url?: string;
      }>;
      const firstUrl = hits[0]?.url;
      if (!firstUrl) continue;

      const chRes = await Promise.race([
        mod.getChapters(firstUrl),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
      ]);
      const payload = (chRes?.result ?? chRes?.data) as
        | { chapters?: Array<{ title?: string; url?: string; chapter?: string }> }
        | undefined;
      const list = Array.isArray(payload?.chapters) ? payload.chapters : [];
      if (list.length === 0) continue;

      return list
        .filter((c) => Boolean(c.url))
        .map((c, idx) => {
          const chMatch = (c.chapter || c.title || "").match(/(\d+(?:\.\d+)?)/);
          const chNum = chMatch ? chMatch[1] : String(idx + 1);
          return {
            id: `${prefix}:${encodeURIComponent(c.url!)}`,
            chapter: chNum,
            volume: null,
            title: c.title || "",
            language: "id",
            pagesCount: 20,
            groupName: prefix === "komiku" ? "Komiku" : "Komikindo",
            publishAt: "",
          };
        })
        .sort((a, b) => parseFloat(a.chapter) - parseFloat(b.chapter));
    } catch {
      // Try next provider
    }
  }
  return [];
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const cleanId = (id || "").trim();
  const titleHint = (req.nextUrl.searchParams.get("title") || "").trim();

  if (!cleanId) {
    return NextResponse.json({ error: "Missing manga id." }, { status: 400 });
  }

  try {
    let mangadexId = cleanId;
    let aniListFallbackMeta: ReturnType<typeof mapMangaDetail> | null = null;
    let resolvedTitle = titleHint;

    // If not a MangaDex UUID, bridge AniList/title -> MangaDex UUID
    if (!UUID_RE.test(cleanId)) {
      if (cleanId.startsWith("anilist-") || /^\d+$/.test(cleanId)) {
        const numericId = Number(cleanId.replace("anilist-", ""));
        const ani = await fetchAniListMangaById(numericId);
        if (ani) {
          resolvedTitle =
            ani.title?.english || ani.title?.romaji || titleHint || "";
          aniListFallbackMeta = {
            id: cleanId,
            mangadexId: "",
            title: resolvedTitle || "Untitled Manga",
            altTitles: [ani.title?.native].filter((x): x is string => Boolean(x)),
            description: stripHtml(ani.description),
            status:
              ani.status === "RELEASING"
                ? "ongoing"
                : ani.status === "FINISHED"
                ? "completed"
                : "unknown",
            year: ani.startDate?.year ?? null,
            author: ani.staff?.nodes?.[0]?.name?.full || "Unknown",
            artist: ani.staff?.nodes?.[0]?.name?.full || "Unknown",
            coverUrl: ani.coverImage?.extraLarge || ani.coverImage?.large || "",
            tags: ani.genres ?? [],
          };
        }
      }

      if (resolvedTitle) {
        const bridgeRes = await fetch(
          `${MANGADEX_API}/manga?title=${encodeURIComponent(
            resolvedTitle
          )}&limit=3&includes[]=cover_art&includes[]=author&includes[]=artist&contentRating[]=safe&contentRating[]=suggestive`,
          {
            headers: MANGADEX_HEADERS,
            signal: AbortSignal.timeout(6000),
            next: { revalidate: 300 },
          }
        ).catch(() => null);

        if (bridgeRes && bridgeRes.ok) {
          const bridgeJson = (await bridgeRes.json()) as { data?: MangaDexManga[] };
          if (bridgeJson.data?.[0]?.id) {
            mangadexId = bridgeJson.data[0].id;
          } else if (aniListFallbackMeta) {
            const fallbackChapters = await fetchScraprChaptersFallback(
              aniListFallbackMeta.title
            );
            return NextResponse.json({
              manga: aniListFallbackMeta,
              chapters: fallbackChapters,
            });
          }
        }
      }
    }

    if (!UUID_RE.test(mangadexId)) {
      if (aniListFallbackMeta) {
        const fallbackChapters = await fetchScraprChaptersFallback(
          aniListFallbackMeta.title
        );
        return NextResponse.json({
          manga: aniListFallbackMeta,
          chapters: fallbackChapters,
        });
      }
      return NextResponse.json({ error: "Manga tidak ditemukan." }, { status: 404 });
    }

    const [detailRes, feedRes] = await Promise.all([
      fetch(
        `${MANGADEX_API}/manga/${mangadexId}?includes[]=cover_art&includes[]=author&includes[]=artist`,
        {
          headers: MANGADEX_HEADERS,
          signal: AbortSignal.timeout(7000),
          next: { revalidate: 300 },
        }
      ),
      fetch(
        `${MANGADEX_API}/manga/${mangadexId}/feed?translatedLanguage[]=id&translatedLanguage[]=en&order[chapter]=asc&limit=500&includes[]=scanlation_group`,
        {
          headers: MANGADEX_HEADERS,
          signal: AbortSignal.timeout(8000),
          next: { revalidate: 300 },
        }
      ).catch(() => null),
    ]);

    if (!detailRes.ok) {
      if (aniListFallbackMeta) {
        const fallbackChapters = await fetchScraprChaptersFallback(
          aniListFallbackMeta.title
        );
        return NextResponse.json({
          manga: aniListFallbackMeta,
          chapters: fallbackChapters,
        });
      }
      return NextResponse.json({ error: "Manga tidak ditemukan." }, { status: 404 });
    }

    const detailJson = (await detailRes.json()) as { data?: MangaDexManga };
    if (!detailJson.data) {
      return NextResponse.json({ error: "Manga tidak ditemukan." }, { status: 404 });
    }

    const manga = mapMangaDetail(detailJson.data, cleanId);
    const feedJson =
      feedRes && feedRes.ok
        ? ((await feedRes.json()) as { data?: MangaDexChapterRaw[] })
        : { data: [] };

    let chapters = normalizeAndSortChapters(feedJson.data ?? []);

    // If ID+EN returned 0 hosted chapters, re-query MangaDex without language restriction
    if (chapters.length === 0) {
      const anyLangRes = await fetch(
        `${MANGADEX_API}/manga/${mangadexId}/feed?order[chapter]=asc&limit=500&includes[]=scanlation_group`,
        {
          headers: MANGADEX_HEADERS,
          signal: AbortSignal.timeout(7000),
          next: { revalidate: 300 },
        }
      ).catch(() => null);
      if (anyLangRes && anyLangRes.ok) {
        const anyLangJson = (await anyLangRes.json()) as {
          data?: MangaDexChapterRaw[];
        };
        chapters = normalizeAndSortChapters(anyLangJson.data ?? []);
      }
    }

    // Final fallback: Komiku / Komikindo chapters if MangaDex has 0 hosted chapters
    if (chapters.length === 0) {
      chapters = await fetchScraprChaptersFallback(manga.title);
    }

    return NextResponse.json({ manga, chapters });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat detail manga." },
      { status: 500 }
    );
  }
}
