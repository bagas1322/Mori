import { NextRequest, NextResponse } from "next/server";
import { queryCommunityCobalt } from "@/lib/cobaltPool";
import { normalizeInstagramUrl } from "@/lib/igScraper";
import {
  runFallbackChain,
  scraprInstagram,
  scraprTiktok,
  scraprTwitter,
  scraprYoutube,
  type ScraprMediaResult,
} from "@/lib/scraprClient";
import { extractVideoInfoViaYtDlp } from "@/lib/ytdlp";
import type { MediaItem } from "@/types/mori";

export type DownloaderPlatform = "tiktok" | "instagram" | "x" | "youtube";

export interface DownloadMetadata {
  id: string;
  platform: DownloaderPlatform;
  title: string;
  author: string;
  mediaType: "video" | "image";
  width: number;
  height: number;
  durationSec?: number;
  previewUrl: string;
  videoUrl: string;
  audioUrl: string;
  items: MediaItem[];
  sourceUrl: string;
}

const VALID_PLATFORMS = new Set<DownloaderPlatform>([
  "tiktok",
  "instagram",
  "x",
  "youtube",
]);

function makeProxyDownloadUrl(mediaUrl: string, filename: string): string {
  return `/api/proxy-download?url=${encodeURIComponent(
    mediaUrl
  )}&filename=${encodeURIComponent(filename)}&download=1`;
}

function makeProxyPreviewUrl(mediaUrl: string): string {
  return `/api/proxy-download?url=${encodeURIComponent(mediaUrl)}&download=0`;
}

function resolveScraprAuthor(result: ScraprMediaResult, fallback: string): string {
  const raw = result.author ?? result.user;
  if (!raw) return fallback;
  if (typeof raw === "string") return raw.trim() || fallback;
  const handle = raw.username || raw.handle || raw.unique_id;
  if (handle) return handle.startsWith("@") ? handle : `@${handle}`;
  return raw.nickname || raw.name || fallback;
}

function mapScraprToDownloadMetadata(
  platform: DownloaderPlatform,
  sourceUrl: string,
  result: ScraprMediaResult,
  options?: { proxyPreview?: boolean }
): DownloadMetadata | null {
  const validDownloads = (result.downloads ?? []).filter(
    (d): d is { url: string; type?: string; thumbnail?: string; format?: string; ext?: string } =>
      Boolean(d?.url && /^https?:\/\//i.test(d.url))
  );
  if (validDownloads.length === 0) return null;

  const proxyPreview = Boolean(options?.proxyPreview);
  const stamp = Date.now();

  const items: MediaItem[] = validDownloads.map((d, idx) => {
    const typeStr = (d.type || result.type || "").toLowerCase();
    const isImage =
      typeStr === "image" ||
      typeStr === "photo" ||
      /\.(jpe?g|png|webp)(\?|$)/i.test(d.url);
    const isAudio = typeStr === "audio" || d.ext === "mp3" || d.format === "mp3";
    const ext = isImage ? "jpg" : isAudio ? "mp3" : "mp4";
    const rawThumb = d.thumbnail || result.thumbnail || d.url;
    return {
      index: idx + 1,
      type: isImage ? "image" : "video",
      url: proxyPreview ? makeProxyPreviewUrl(d.url) : d.url,
      thumbnail: proxyPreview ? makeProxyPreviewUrl(rawThumb) : rawThumb,
      width: isImage ? 1080 : 1080,
      height: isImage ? 1350 : 1920,
      downloadUrl: makeProxyDownloadUrl(
        d.url,
        `mori-${platform}-${stamp}-${idx + 1}.${ext}`
      ),
    };
  });

  const firstVideo = items.find((i) => i.type === "video");
  const mediaType: "video" | "image" = firstVideo ? "video" : "image";

  return {
    id: `${platform}-${stamp}`,
    platform,
    title: result.title?.trim() || `${platform.toUpperCase()} Media`,
    author: resolveScraprAuthor(result, `@${platform}`),
    mediaType,
    width: items[0].width,
    height: items[0].height,
    previewUrl: items[0].url,
    videoUrl: firstVideo?.url || "",
    audioUrl: firstVideo?.url || items[0].url,
    items,
    sourceUrl,
  };
}

// ---------------------------------------------------------------------------
// TikTok Extractor (tikwm.com -> scrapr snaptik/tiktokio/ssstik fallback)
// ---------------------------------------------------------------------------
async function extractTikTok(url: string): Promise<DownloadMetadata> {
  try {
    const endpoint = `https://www.tikwm.com/api/?url=${encodeURIComponent(
      url
    )}&hd=1`;
    const res = await fetch(endpoint, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(7000),
      cache: "no-store",
    });

    if (res.ok) {
      const json = (await res.json()) as {
        code: number;
        msg?: string;
        data?: {
          id?: string;
          title?: string;
          duration?: number;
          cover?: string;
          origin_cover?: string;
          play?: string;
          hdplay?: string;
          music?: string;
          images?: string[];
          author?: { unique_id?: string };
        };
      };

      if (json.code === 0 && json.data) {
        const d = json.data;
        const images = Array.isArray(d.images) && d.images.length > 0 ? d.images : [];
        const videoUrl = d.hdplay || d.play || "";
        const coverUrl = d.cover || d.origin_cover || images[0] || "";

        if (images.length > 0 || videoUrl) {
          const items: MediaItem[] =
            images.length > 0
              ? images.map((imgUrl, idx) => ({
                  index: idx + 1,
                  type: "image",
                  url: imgUrl,
                  thumbnail: imgUrl,
                  width: 1080,
                  height: 1350,
                  downloadUrl: makeProxyDownloadUrl(
                    imgUrl,
                    `mori-tiktok-slide-${idx + 1}.jpg`
                  ),
                }))
              : [
                  {
                    index: 1,
                    type: "video",
                    url: videoUrl,
                    thumbnail: coverUrl,
                    width: 1080,
                    height: 1920,
                    downloadUrl: makeProxyDownloadUrl(
                      videoUrl,
                      `mori-tiktok-${d.id || Date.now()}.mp4`
                    ),
                  },
                ];

          return {
            id: d.id || `tiktok-${Date.now()}`,
            platform: "tiktok",
            title: d.title?.trim() || "TikTok Media",
            author: d.author?.unique_id ? `@${d.author.unique_id}` : "@tiktok",
            mediaType: images.length > 0 ? "image" : "video",
            width: items[0].width,
            height: items[0].height,
            durationSec: d.duration,
            previewUrl: items[0].url,
            videoUrl,
            audioUrl: d.music || videoUrl,
            items,
            sourceUrl: url,
          };
        }
      }
    }
  } catch {
    // Fall back to scrapr TikTok providers
  }

  const scraprHit = await runFallbackChain(
    [
      { name: "snaptik", fn: scraprTiktok.snaptik },
      { name: "tiktokio", fn: scraprTiktok.tiktokio },
      { name: "ssstik", fn: scraprTiktok.ssstik },
    ],
    url
  );
  if (scraprHit) {
    const mapped = mapScraprToDownloadMetadata("tiktok", url, scraprHit.result);
    if (mapped) return mapped;
  }

  throw new Error(
    "Gagal mengambil media TikTok. Pastikan video bersifat publik."
  );
}

// ---------------------------------------------------------------------------
// X / Twitter Extractor (vxtwitter.com + fxtwitter.com fallback)
// ---------------------------------------------------------------------------
async function extractX(url: string): Promise<DownloadMetadata> {
  const cleanUrl = url.split("?")[0];
  const match = cleanUrl.match(
    /(?:x\.com|twitter\.com)\/([^/?#]+)\/status\/(\d+)/i
  );
  if (!match) {
    throw new Error(
      "Tautan X/Twitter tidak valid. Contoh: https://x.com/user/status/123456"
    );
  }

  const [, username, tweetId] = match;

  try {
    const res = await fetch(
      `https://api.vxtwitter.com/${username}/status/${tweetId}`,
      {
        headers: { "User-Agent": "MoriDownloader/3.2", Accept: "application/json" },
        signal: AbortSignal.timeout(7000),
        cache: "no-store",
      }
    );
    if (res.ok) {
      const json = (await res.json()) as {
        tweetID?: string;
        text?: string;
        user_screen_name?: string;
        media_extended?: Array<{
          url: string;
          type: "video" | "gif" | "image";
          thumbnail_url?: string;
          size?: { width?: number; height?: number };
        }>;
      };
      const media = json.media_extended ?? [];
      if (media.length > 0) {
        const items: MediaItem[] = media.map((m, idx) => {
          const isVideo = m.type === "video" || m.type === "gif";
          const ext = isVideo ? "mp4" : "jpg";
          return {
            index: idx + 1,
            type: isVideo ? "video" : "image",
            url: m.url,
            thumbnail: m.thumbnail_url || m.url,
            width: m.size?.width || 1280,
            height: m.size?.height || 720,
            downloadUrl: makeProxyDownloadUrl(
              m.url,
              `mori-x-${tweetId}-${idx + 1}.${ext}`
            ),
          };
        });

        const firstVideo = items.find((i) => i.type === "video");
        return {
          id: json.tweetID || tweetId,
          platform: "x",
          title: json.text?.trim().slice(0, 90) || `X Post by @${username}`,
          author: `@${json.user_screen_name || username}`,
          mediaType: firstVideo ? "video" : "image",
          width: items[0].width,
          height: items[0].height,
          previewUrl: items[0].url,
          videoUrl: firstVideo?.url || "",
          audioUrl: firstVideo?.url || "",
          items,
          sourceUrl: url,
        };
      }
    }
  } catch {
    // Fall through to fxtwitter.
  }

  try {
    const fxRes = await fetch(
      `https://api.fxtwitter.com/${username}/status/${tweetId}`,
      {
        headers: { "User-Agent": "MoriDownloader/3.2", Accept: "application/json" },
        signal: AbortSignal.timeout(7000),
        cache: "no-store",
      }
    );

    if (fxRes.ok) {
      const fxJson = (await fxRes.json()) as {
        tweet?: {
          id?: string;
          text?: string;
          author?: { screen_name?: string };
          media?: {
            all?: Array<{
              url: string;
              type: "video" | "gif" | "photo";
              thumbnail_url?: string;
              width?: number;
              height?: number;
            }>;
          };
        };
      };

      const allMedia = fxJson.tweet?.media?.all ?? [];
      if (allMedia.length > 0) {
        const items: MediaItem[] = allMedia.map((m, idx) => {
          const isVideo = m.type === "video" || m.type === "gif";
          const ext = isVideo ? "mp4" : "jpg";
          return {
            index: idx + 1,
            type: isVideo ? "video" : "image",
            url: m.url,
            thumbnail: m.thumbnail_url || m.url,
            width: m.width || 1280,
            height: m.height || 720,
            downloadUrl: makeProxyDownloadUrl(
              m.url,
              `mori-x-${tweetId}-${idx + 1}.${ext}`
            ),
          };
        });

        const firstVideo = items.find((i) => i.type === "video");
        return {
          id: fxJson.tweet?.id || tweetId,
          platform: "x",
          title: fxJson.tweet?.text?.trim().slice(0, 90) || `X Post by @${username}`,
          author: `@${fxJson.tweet?.author?.screen_name || username}`,
          mediaType: firstVideo ? "video" : "image",
          width: items[0].width,
          height: items[0].height,
          previewUrl: items[0].url,
          videoUrl: firstVideo?.url || "",
          audioUrl: firstVideo?.url || "",
          items,
          sourceUrl: url,
        };
      }
    }
  } catch {
    // Fall through to scrapr Twitter chain.
  }

  const scraprHit = await runFallbackChain(
    [
      { name: "direct", fn: scraprTwitter.direct },
      { name: "tweeload", fn: scraprTwitter.tweeload },
      { name: "tvd", fn: scraprTwitter.tvd },
      { name: "savetwt", fn: scraprTwitter.savetwt },
    ],
    url
  );
  if (scraprHit) {
    const mapped = mapScraprToDownloadMetadata("x", url, scraprHit.result);
    if (mapped) return mapped;
  }

  throw new Error("Tidak ada foto atau video yang ditemukan di postingan X ini.");
}

// ---------------------------------------------------------------------------
// Instagram Multi-Slide Carousel Extractor (Cobalt Pool -> Public REST -> GraphQL)
// Proxies ALL preview URLs through /api/proxy-download to bypass fbcdn/cdninstagram CORP!
// ---------------------------------------------------------------------------
function buildProxiedIgItems(
  rawItems: Array<{
    type: "video" | "image";
    url: string;
    thumbUrl?: string;
    width?: number;
    height?: number;
  }>,
  shortcode: string
): MediaItem[] {
  return rawItems.map((raw, idx) => {
    const ext = raw.type === "video" ? "mp4" : "jpg";
    const proxiedPreview = makeProxyPreviewUrl(raw.url);
    const proxiedThumb = raw.thumbUrl
      ? makeProxyPreviewUrl(raw.thumbUrl)
      : proxiedPreview;
    return {
      index: idx + 1,
      type: raw.type,
      url: proxiedPreview,
      thumbnail: proxiedThumb,
      width: raw.width || 1080,
      height: raw.height || (raw.type === "video" ? 1920 : 1350),
      downloadUrl: makeProxyDownloadUrl(
        raw.url,
        `mori-ig-slide-${shortcode}-${idx + 1}.${ext}`
      ),
    };
  });
}

function extractBalancedJsonArray(text: string, startIdx: number): string | null {
  const idx = text.indexOf("[", startIdx);
  if (idx === -1) return null;
  let depth = 0;
  let inStr = false;
  let escape = false;
  for (let i = idx; i < text.length; i++) {
    const ch = text[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (ch === "\\" && inStr) {
      escape = true;
      continue;
    }
    if (ch === '"') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (ch === "[") depth++;
    else if (ch === "]") {
      depth--;
      if (depth === 0) return text.slice(idx, i + 1);
    }
  }
  return null;
}

async function fetchInstagramEmbedCaptioned(
  shortcode: string
): Promise<Array<{ type: "video" | "image"; url: string; thumbUrl?: string }>> {
  try {
    const res = await fetch(
      `https://www.instagram.com/p/${shortcode}/embed/captioned/`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "en-US,en;q=0.9",
        },
        signal: AbortSignal.timeout(7000),
        cache: "no-store",
      }
    );
    if (!res.ok) return [];
    const html = (await res.text())
      .replace(/\\\//g, "/")
      .replace(/\\u0026/g, "&");

    const out: Array<{ type: "video" | "image"; url: string; thumbUrl?: string }> = [];
    const seen = new Set<string>();
    const pushUnique = (type: "video" | "image", u: string, thumb?: string) => {
      if (!u || u.includes("s150x150") || u.includes("150x150")) return;
      const key = u.split("?")[0].split("/").pop() || u;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ type, url: u, thumbUrl: thumb || u });
    };

    const marker = html.indexOf('"edge_sidecar_to_children"');
    if (marker !== -1) {
      const edgesIdx = html.indexOf('"edges"', marker);
      const arrStr =
        edgesIdx !== -1 ? extractBalancedJsonArray(html, edgesIdx) : null;
      if (arrStr) {
        try {
          const edges = JSON.parse(arrStr) as Array<{
            node?: { is_video?: boolean; video_url?: string; display_url?: string };
          }>;
          for (const edge of edges) {
            const n = edge?.node;
            if (!n) continue;
            const isVid = Boolean(n.is_video && n.video_url);
            const u = isVid ? n.video_url! : n.display_url || "";
            if (u) pushUnique(isVid ? "video" : "image", u, n.display_url || u);
          }
        } catch {
          // Fall through to regex scan inside the sidecar slice
        }
      }

      if (out.length === 0) {
        const slice = html.slice(marker, marker + 45000);
        const re = /"(video_url|display_url)"\s*:\s*"(https:\/\/[^"]+)"/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(slice)) !== null) {
          const isVid = m[1] === "video_url" || m[2].includes(".mp4");
          pushUnique(isVid ? "video" : "image", m[2], m[2]);
        }
      }
    }

    return out;
  } catch {
    return [];
  }
}

type IgExtractResult =
  | { status: "done"; metadata: DownloadMetadata }
  | {
      status: "fallback";
      ok: false;
      fallbackAllowed: true;
      canonicalUrl: string;
      shortcode: string;
      items: MediaItem[];
    };

async function extractInstagram(
  url: string,
  origin: string
): Promise<IgExtractResult> {
  const norm = normalizeInstagramUrl(url);
  if (!norm) {
    throw new Error(
      "Tautan Instagram tidak valid. Gunakan link /p/, /reel/, atau /tv/."
    );
  }
  const { shortcode, canonicalUrl: canonicalPostUrl } = norm;
  const isReelUrl = /instagram\.com\/(?:reel|reels)\//i.test(url);
  const canonicalUrl = isReelUrl ? norm.canonicalReelUrl : canonicalPostUrl;

  const toDone = (
    rawList: Array<{ type: "video" | "image"; url: string; thumbUrl?: string }>,
    title = `Instagram Post (${shortcode})`,
    author = "@instagram"
  ): IgExtractResult => {
    const items = buildProxiedIgItems(rawList, shortcode);
    const firstVideo = items.find((i) => i.type === "video");
    return {
      status: "done",
      metadata: {
        id: shortcode,
        platform: "instagram",
        title,
        author,
        mediaType: firstVideo ? "video" : "image",
        width: items[0].width,
        height: items[0].height,
        previewUrl: items[0].url,
        videoUrl: firstVideo?.url || "",
        audioUrl: firstVideo?.url || "",
        items,
        sourceUrl: canonicalUrl,
      },
    };
  };

  // Fast < 6s Parallel Race across 3 zero-token sources
  const restEndpoints = [
    `https://api.siputzx.my.id/api/d/igdl?url=${encodeURIComponent(canonicalUrl)}`,
    `https://api.agatz.xyz/api/instagram?url=${encodeURIComponent(canonicalUrl)}`,
    `https://api.vreden.my.id/api/igdownload?url=${encodeURIComponent(canonicalUrl)}`,
    `https://api.delirius.store/download/instagram?url=${encodeURIComponent(canonicalUrl)}`,
  ];

  const racers: Array<Promise<IgExtractResult>> = [
    // 0. Zero-Key Pure-HTTP scraprInstagram race (indown, snapsave, direct)
    ...[
      scraprInstagram.indown,
      scraprInstagram.snapsave,
      scraprInstagram.direct,
    ].map(async (fn): Promise<IgExtractResult> => {
      const res = await Promise.race([
        fn(canonicalUrl),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("scrapr IG timeout")), 6000)
        ),
      ]);
      const payload = res?.result ?? res?.data;
      const downloads = (payload?.downloads ?? []).filter(
        (d) => d?.url && /^https?:\/\//i.test(d.url)
      );
      if (!res?.status || downloads.length === 0) {
        throw new Error("Empty scrapr IG");
      }
      const mapped = downloads.map((d) => {
        const t = (d.type || payload?.type || "").toLowerCase();
        const isVid =
          t === "video" || d.url!.toLowerCase().includes(".mp4");
        return {
          type: (isVid ? "video" : "image") as "video" | "image",
          url: d.url!,
          thumbUrl: d.thumbnail || payload?.thumbnail || d.url!,
        };
      });
      return toDone(
        mapped,
        payload?.title?.trim() || `Instagram Post (${shortcode})`,
        resolveScraprAuthor(payload ?? {}, "@instagram")
      );
    }),

    // 1. No-Auth Community Cobalt v10 Pool
    queryCommunityCobalt({ url: canonicalUrl }, "instagram").then((cobalt) => {
      if (!cobalt) throw new Error("Cobalt IG failed");
      const rawList: Array<{ type: "video" | "image"; url: string }> =
        cobalt.status === "picker" && cobalt.picker
          ? cobalt.picker.map((p) => ({
              type: p.type === "video" || p.type === "gif" ? "video" : "image",
              url: p.url,
            }))
          : cobalt.url
            ? [{ type: isReelUrl ? "video" : "image", url: cobalt.url }]
            : [];
      if (rawList.length === 0) throw new Error("Empty Cobalt IG");
      return toDone(rawList);
    }),

    // 2. Parallel Public Instagram JSON REST Pool
    ...restEndpoints.map(async (endpoint): Promise<IgExtractResult> => {
      const res = await fetch(endpoint, {
        headers: {
          "User-Agent": "MoriDownloader/4.9",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(5500),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { data?: unknown; result?: unknown };
      const arr = Array.isArray(json.data)
        ? json.data
        : Array.isArray(json.result)
          ? json.result
          : [];
      const rawItems = (
        arr as Array<{ url?: string; download_link?: string; type?: string }>
      )
        .map((item) => {
          const u = item?.url || item?.download_link || "";
          if (!u || !/^https?:\/\//i.test(u)) return null;
          const isVid =
            item.type === "video" ||
            u.toLowerCase().includes(".mp4") ||
            u.toLowerCase().includes("video");
          return {
            type: (isVid ? "video" : "image") as "video" | "image",
            url: u,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      if (rawItems.length === 0) throw new Error("Empty REST result");
      return toDone(rawItems);
    }),

    // 3A. Python Serverless (yt-dlp Reels + instaloader + embed/captioned)
    fetch(
      `${origin}/api/py/instagram?url=${encodeURIComponent(canonicalUrl)}`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(5500),
        cache: "no-store",
      }
    ).then(async (pyRes) => {
      if (!pyRes.ok) throw new Error("Python IG failed");
      const pyJson = (await pyRes.json()) as {
        ok?: boolean;
        title?: string;
        author?: string;
        items?: Array<{ type: "video" | "image"; url: string; thumbnail?: string }>;
      };
      if (!pyJson?.ok || !Array.isArray(pyJson.items) || pyJson.items.length === 0) {
        throw new Error("Empty Python IG");
      }
      return toDone(
        pyJson.items.map((it) => ({
          type: it.type,
          url: it.url,
          thumbUrl: it.thumbnail,
        })),
        pyJson.title || `Instagram Post (${shortcode})`,
        pyJson.author || "@instagram"
      );
    }),

    // 3B. Embed Captioned Deep JSON Extractor (multi-slide Carousels)
    fetchInstagramEmbedCaptioned(shortcode).then((slides) => {
      if (slides.length <= 1) throw new Error("No multi-slide embed");
      return toDone(slides, `Instagram Carousel (${shortcode})`);
    }),
  ];

  try {
    return await Promise.any(racers);
  } catch {
    return {
      status: "fallback",
      ok: false,
      fallbackAllowed: true,
      canonicalUrl,
      shortcode,
      items: [],
    };
  }
}

// ---------------------------------------------------------------------------
// YouTube Extractor (Community Cobalt Pool -> Public REST -> Local yt-dlp)
// ---------------------------------------------------------------------------
async function extractYouTube(url: string): Promise<DownloadMetadata> {
  const cleanUrl = url.trim();
  const isShorts = cleanUrl.includes("/shorts/");

  // Provider 1: Dynamic Community Cobalt Pool (Video + Audio)
  const [cobaltVideo, cobaltAudio] = await Promise.all([
    queryCommunityCobalt({ url: cleanUrl, videoQuality: "720" }, "youtube"),
    queryCommunityCobalt(
      { url: cleanUrl, downloadMode: "audio", audioFormat: "mp3" },
      "youtube"
    ),
  ]);

  if (cobaltVideo?.url) {
    const streamProxy = makeProxyPreviewUrl(cobaltVideo.url);
    const item: MediaItem = {
      index: 1,
      type: "video",
      url: streamProxy,
      thumbnail: "",
      width: isShorts ? 1080 : 1280,
      height: isShorts ? 1920 : 720,
      downloadUrl: makeProxyDownloadUrl(
        cobaltVideo.url,
        cobaltVideo.filename || `mori-youtube-${Date.now()}.mp4`
      ),
    };
    return {
      id: `yt-${Date.now()}`,
      platform: "youtube",
      title: cobaltVideo.filename || "YouTube Video",
      author: "@youtube",
      mediaType: "video",
      width: item.width,
      height: item.height,
      previewUrl: streamProxy,
      videoUrl: streamProxy,
      audioUrl: cobaltAudio?.url || cobaltVideo.url,
      items: [item],
      sourceUrl: url,
    };
  }

  // Provider 2: Public YouTube Downloader REST Waterfall
  const ytRestEndpoints = [
    `https://api.siputzx.my.id/api/d/ytmp4?url=${encodeURIComponent(cleanUrl)}`,
    `https://api.agatz.xyz/api/ytmp4?url=${encodeURIComponent(cleanUrl)}`,
    `https://api.vreden.my.id/api/ytmp4?url=${encodeURIComponent(cleanUrl)}`,
  ];

  for (const endpoint of ytRestEndpoints) {
    try {
      const res = await fetch(endpoint, {
        headers: { "User-Agent": "MoriDownloader/3.2", Accept: "application/json" },
        signal: AbortSignal.timeout(7000),
        cache: "no-store",
      });
      if (!res.ok) continue;

      const json = (await res.json()) as {
        data?: { dl?: string; title?: string; url?: string };
        result?: { download?: string; url?: string; title?: string };
      };
      const dlUrl =
        json.data?.dl ||
        json.data?.url ||
        json.result?.download ||
        json.result?.url;

      if (dlUrl) {
        const streamProxy = makeProxyPreviewUrl(dlUrl);
        const item: MediaItem = {
          index: 1,
          type: "video",
          url: streamProxy,
          thumbnail: "",
          width: isShorts ? 1080 : 1280,
          height: isShorts ? 1920 : 720,
          downloadUrl: makeProxyDownloadUrl(
            dlUrl,
            `mori-youtube-${Date.now()}.mp4`
          ),
        };
        return {
          id: `yt-${Date.now()}`,
          platform: "youtube",
          title: json.data?.title || json.result?.title || "YouTube Video",
          author: "@youtube",
          mediaType: "video",
          width: item.width,
          height: item.height,
          previewUrl: streamProxy,
          videoUrl: streamProxy,
          audioUrl: dlUrl,
          items: [item],
          sourceUrl: url,
        };
      }
    } catch {
      // Try next public endpoint.
    }
  }

  // Provider 3: Local yt-dlp fallback (outside Vercel or with DOWNLOADER_API_URL)
  if (!process.env.VERCEL || process.env.DOWNLOADER_API_URL) {
    const ytdlpYt = await extractVideoInfoViaYtDlp(cleanUrl);
    if (ytdlpYt) {
      const streamProxy = makeProxyPreviewUrl(ytdlpYt.videoUrl);
      const item: MediaItem = {
        index: 1,
        type: "video",
        url: streamProxy,
        thumbnail: ytdlpYt.thumbnail,
        width: ytdlpYt.width,
        height: ytdlpYt.height,
        downloadUrl: makeProxyDownloadUrl(
          ytdlpYt.videoUrl,
          `mori-youtube-${ytdlpYt.id}.mp4`
        ),
      };
      return {
        id: ytdlpYt.id,
        platform: "youtube",
        title: ytdlpYt.title,
        author: ytdlpYt.uploader,
        mediaType: "video",
        width: item.width,
        height: item.height,
        durationSec: ytdlpYt.duration,
        previewUrl: streamProxy,
        videoUrl: streamProxy,
        audioUrl: ytdlpYt.audioUrl,
        items: [item],
        sourceUrl: url,
      };
    }
  }

  // Provider 4: scrapr YouTube chain (ytmp3gg -> ytmp3)
  const scraprYt = await runFallbackChain(
    [
      { name: "ytmp3gg", fn: scraprYoutube.ytmp3gg },
      { name: "ytmp3", fn: scraprYoutube.ytmp3 },
    ],
    cleanUrl
  );
  if (scraprYt) {
    const mapped = mapScraprToDownloadMetadata("youtube", url, scraprYt.result);
    if (mapped) return mapped;
  }

  throw new Error(
    "Gagal mengekstrak video YouTube. Server eksternal sedang sibuk, silakan coba lagi."
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      platform?: string;
      url?: string;
    };

    const platform = body.platform as DownloaderPlatform | undefined;
    const url = (body.url ?? "").trim();

    if (!platform || !VALID_PLATFORMS.has(platform)) {
      return NextResponse.json(
        { error: "Platform tidak didukung." },
        { status: 400 }
      );
    }

    if (!url || !/^https?:\/\/.+/i.test(url)) {
      return NextResponse.json(
        { error: "Masukkan tautan http/https yang valid." },
        { status: 400 }
      );
    }

    const origin = new URL(req.url).origin;
    if (platform === "instagram") {
      const igResult = await extractInstagram(url, origin);
      if (igResult.status === "fallback") {
        return NextResponse.json(igResult, { status: 200 });
      }
      return NextResponse.json(igResult.metadata);
    }

    let metadata: DownloadMetadata;
    if (platform === "tiktok") {
      metadata = await extractTikTok(url);
    } else if (platform === "x") {
      metadata = await extractX(url);
    } else {
      metadata = await extractYouTube(url);
    }

    return NextResponse.json(metadata);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal mengekstrak media.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
