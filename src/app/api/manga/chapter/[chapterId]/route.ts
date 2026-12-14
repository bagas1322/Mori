import { NextRequest, NextResponse } from "next/server";
import { scraprComic } from "@/lib/scraprClient";

const MANGADEX_API = "https://api.mangadex.org";
const MANGADEX_HEADERS = {
  Accept: "application/json",
  "User-Agent": "MoriCreativeHub/3.6 (contact@mori.app)",
};

function proxyImg(url: string): string {
  return `/api/proxy-download?url=${encodeURIComponent(url)}&download=0`;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ chapterId: string }> }
) {
  const { chapterId } = await context.params;
  const cleanChapterId = (chapterId || "").trim();
  const qualityParam =
    req.nextUrl.searchParams.get("quality") === "data-saver"
      ? "data-saver"
      : "data";

  if (!cleanChapterId) {
    return NextResponse.json({ error: "Missing chapterId." }, { status: 400 });
  }

  // Support Komiku / Komikindo fallback chapter IDs ("komiku:<encodedUrl>")
  if (
    cleanChapterId.startsWith("komiku:") ||
    cleanChapterId.startsWith("komikindo:")
  ) {
    try {
      const isKomikindo = cleanChapterId.startsWith("komikindo:");
      const targetUrl = decodeURIComponent(
        cleanChapterId.replace(/^(?:komiku|komikindo):/, "")
      );
      const mod = isKomikindo ? scraprComic.komikindo : scraprComic.komiku;
      const scraped = await mod.scrape(targetUrl);
      const payload = (scraped?.result ?? scraped?.data) as
        | { title?: string; images?: string[] }
        | undefined;
      const rawImages = Array.isArray(payload?.images) ? payload.images : [];
      const pages = rawImages
        .filter((u) => typeof u === "string" && /^https?:\/\//i.test(u))
        .map((u, idx) => ({ index: idx + 1, url: proxyImg(u) }));

      return NextResponse.json({
        chapterId: cleanChapterId,
        chapter: payload?.title || "Chapter",
        title: "",
        language: "id",
        mangaId: "",
        mangaTitle: "",
        quality: "data",
        prevChapterId: null,
        nextChapterId: null,
        chapters: [],
        pages,
      });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Gagal memuat halaman chapter komik.",
        },
        { status: 502 }
      );
    }
  }

  try {
    const [atHomeRes, chapterMetaRes] = await Promise.all([
      fetch(`${MANGADEX_API}/at-home/server/${cleanChapterId}`, {
        headers: MANGADEX_HEADERS,
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      }),
      fetch(`${MANGADEX_API}/chapter/${cleanChapterId}?includes[]=manga`, {
        headers: MANGADEX_HEADERS,
        signal: AbortSignal.timeout(6000),
        next: { revalidate: 300 },
      }).catch(() => null),
    ]);

    if (!atHomeRes.ok) {
      throw new Error(`MangaDex at-home returned HTTP ${atHomeRes.status}`);
    }

    const atHomeJson = (await atHomeRes.json()) as {
      baseUrl?: string;
      chapter?: {
        hash?: string;
        data?: string[];
        dataSaver?: string[];
      };
    };

    const baseUrl = atHomeJson.baseUrl || "";
    const hash = atHomeJson.chapter?.hash || "";
    const hdFiles = atHomeJson.chapter?.data ?? [];
    const saverFiles = atHomeJson.chapter?.dataSaver ?? [];

    const useSaver =
      (qualityParam === "data-saver" && saverFiles.length > 0) ||
      hdFiles.length === 0;
    const files = useSaver ? saverFiles : hdFiles;
    const mode = useSaver ? "data-saver" : "data";

    const pages = files.map((file, idx) => ({
      index: idx + 1,
      url: proxyImg(`${baseUrl}/${mode}/${hash}/${file}`),
    }));

    let chapterNum = "";
    let chapterTitle = "";
    let language: "id" | "en" = "en";
    let mangaId = "";
    let mangaTitle = "";

    if (chapterMetaRes && chapterMetaRes.ok) {
      const metaJson = (await chapterMetaRes.json()) as {
        data?: {
          attributes?: {
            chapter?: string | null;
            title?: string | null;
            translatedLanguage?: string;
          };
          relationships?: Array<{
            id: string;
            type: string;
            attributes?: { title?: Record<string, string> };
          }>;
        };
      };
      const attrs = metaJson.data?.attributes;
      chapterNum = attrs?.chapter || "Oneshot";
      chapterTitle = attrs?.title || "";
      language = attrs?.translatedLanguage === "id" ? "id" : "en";
      const mangaRel = metaJson.data?.relationships?.find(
        (r) => r.type === "manga"
      );
      if (mangaRel) {
        mangaId = mangaRel.id;
        const titleMap = mangaRel.attributes?.title;
        mangaTitle =
          titleMap?.id ||
          titleMap?.en ||
          titleMap?.["ja-ro"] ||
          (titleMap ? Object.values(titleMap)[0] : "") ||
          "";
      }
    }

    let prevChapterId: string | null = null;
    let nextChapterId: string | null = null;
    let chapters: Array<{
      id: string;
      chapter: string;
      title: string;
      language: "id" | "en";
    }> = [];

    if (mangaId) {
      const feedRes = await fetch(
        `${MANGADEX_API}/manga/${mangaId}/feed?translatedLanguage[]=id&translatedLanguage[]=en&order[chapter]=asc&limit=500`,
        {
          headers: MANGADEX_HEADERS,
          signal: AbortSignal.timeout(7000),
          next: { revalidate: 300 },
        }
      ).catch(() => null);

      if (feedRes && feedRes.ok) {
        const feedJson = (await feedRes.json()) as {
          data?: Array<{
            id: string;
            attributes: {
              chapter?: string | null;
              title?: string | null;
              translatedLanguage?: string;
              pages?: number;
              externalUrl?: string | null;
            };
          }>;
        };

        const dedup = new Map<
          string,
          { id: string; chapter: string; title: string; language: "id" | "en" }
        >();

        for (const ch of feedJson.data ?? []) {
          if (
            ch.attributes.externalUrl !== null &&
            ch.attributes.externalUrl !== undefined
          ) {
            continue;
          }
          if ((ch.attributes.pages ?? 0) <= 0) continue;
          const lang: "id" | "en" =
            ch.attributes.translatedLanguage === "id" ? "id" : "en";
          const chNum = ch.attributes.chapter || "Oneshot";
          const key = `${chNum}::${lang}`;
          if (!dedup.has(key) || ch.id === cleanChapterId) {
            dedup.set(key, {
              id: ch.id,
              chapter: chNum,
              title: ch.attributes.title || "",
              language: lang,
            });
          }
        }

        chapters = Array.from(dedup.values()).sort((a, b) => {
          const na = parseFloat(a.chapter);
          const nb = parseFloat(b.chapter);
          if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) {
            return na - nb;
          }
          if (a.chapter === b.chapter) {
            return a.language === "id" ? -1 : 1;
          }
          return a.chapter.localeCompare(b.chapter);
        });

        const sameLangList = chapters.filter((c) => c.language === language);
        const navList =
          sameLangList.some((c) => c.id === cleanChapterId)
            ? sameLangList
            : chapters;
        const idx = navList.findIndex((c) => c.id === cleanChapterId);
        if (idx > 0) prevChapterId = navList[idx - 1].id;
        if (idx >= 0 && idx < navList.length - 1) {
          nextChapterId = navList[idx + 1].id;
        }
      }
    }

    return NextResponse.json({
      chapterId: cleanChapterId,
      chapter: chapterNum,
      title: chapterTitle,
      language,
      mangaId,
      mangaTitle,
      quality: mode,
      prevChapterId,
      nextChapterId,
      chapters,
      pages,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Gagal memuat halaman chapter.",
      },
      { status: 500 }
    );
  }
}
