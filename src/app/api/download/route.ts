import { NextRequest, NextResponse } from "next/server";
import { extractVideoInfoViaYtDlp } from "@/lib/ytdlp";

export type DownloaderPlatform = "tiktok" | "instagram" | "x" | "youtube";

export interface MediaItem {
  index: number;
  type: "video" | "image";
  url: string;
  thumbnail: string;
  width: number;
  height: number;
  downloadUrl: string;
}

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

function makeProxyStreamUrl(mediaUrl: string): string {
  return `/api/proxy-download?url=${encodeURIComponent(mediaUrl)}&stream=1`;
}

// ---------------------------------------------------------------------------
// TikTok Extractor (tikwm.com)
// ---------------------------------------------------------------------------
async function extractTikTok(url: string): Promise<DownloadMetadata> {
  const endpoint = `https://www.tikwm.com/api/?url=${encodeURIComponent(
    url
  )}&hd=1`;
  const res = await fetch(endpoint, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
      Accept: "application/json",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`TikTok extractor returned HTTP ${res.status}.`);
  }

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

  if (json.code !== 0 || !json.data) {
    throw new Error(
      json.msg || "Gagal mengambil media TikTok. Pastikan video bersifat publik."
    );
  }

  const d = json.data;
  const images = Array.isArray(d.images) && d.images.length > 0 ? d.images : [];
  const videoUrl = d.hdplay || d.play || "";
  const coverUrl = d.cover || d.origin_cover || images[0] || "";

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

  // Primary: api.vxtwitter.com
  try {
    const res = await fetch(
      `https://api.vxtwitter.com/${username}/status/${tweetId}`,
      {
        headers: { "User-Agent": "MoriDownloader/2.7", Accept: "application/json" },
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

  // Fallback: api.fxtwitter.com
  const fxRes = await fetch(
    `https://api.fxtwitter.com/${username}/status/${tweetId}`,
    {
      headers: { "User-Agent": "MoriDownloader/2.7", Accept: "application/json" },
      cache: "no-store",
    }
  );

  if (!fxRes.ok) {
    throw new Error(`X/Twitter extractor returned HTTP ${fxRes.status}.`);
  }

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
  if (allMedia.length === 0) {
    throw new Error("Tidak ada foto atau video yang ditemukan di postingan X ini.");
  }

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

// ---------------------------------------------------------------------------
// Community No-Auth Cobalt Discovery (never calls unauthenticated api.cobalt.tools)
// ---------------------------------------------------------------------------
async function extractViaCommunityCobalt(
  platform: "instagram" | "youtube",
  url: string
): Promise<DownloadMetadata | null> {
  const candidates: Array<{ api: string; key?: string }> = [];
  if (process.env.COBALT_API_URL) {
    candidates.push({
      api: process.env.COBALT_API_URL,
      key: process.env.COBALT_API_KEY,
    });
  }

  try {
    const instRes = await fetch("https://instances.cobalt.best/api/instances.json", {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (instRes.ok) {
      const list = (await instRes.json()) as Array<{
        api?: string;
        api_online?: boolean;
        auth?: boolean;
        cors?: number;
      }>;
      const openOnes = list
        .filter((i) => i.api_online && i.auth === false && i.api)
        .slice(0, 4);
      for (const inst of openOnes) {
        if (inst.api) {
          candidates.push({
            api: inst.api.startsWith("http") ? inst.api : `https://${inst.api}/`,
          });
        }
      }
    }
  } catch {
    // Ignore instance directory failure.
  }

  for (const cand of candidates) {
    try {
      const headers: Record<string, string> = {
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": "MoriDownloader/2.7",
      };
      if (cand.key) {
        headers.Authorization = `Api-Key ${cand.key}`;
      }

      const res = await fetch(cand.api, {
        method: "POST",
        headers,
        body: JSON.stringify({ url, videoQuality: "1080" }),
        cache: "no-store",
      });
      if (!res.ok) continue;

      const data = (await res.json()) as {
        status?: "tunnel" | "redirect" | "picker" | "error";
        url?: string;
        filename?: string;
        picker?: Array<{ type?: "photo" | "video" | "gif"; url: string; thumb?: string }>;
      };

      if (data.status === "picker" && data.picker && data.picker.length > 0) {
        const items: MediaItem[] = data.picker.map((p, idx) => {
          const isVideo = p.type === "video" || p.type === "gif";
          return {
            index: idx + 1,
            type: isVideo ? "video" : "image",
            url: p.url,
            thumbnail: p.thumb || p.url,
            width: 1080,
            height: isVideo ? 1920 : 1350,
            downloadUrl: makeProxyDownloadUrl(
              p.url,
              `mori-${platform}-${idx + 1}.${isVideo ? "mp4" : "jpg"}`
            ),
          };
        });
        const firstVideo = items.find((i) => i.type === "video");
        return {
          id: `${platform}-${Date.now()}`,
          platform,
          title: `${platform === "instagram" ? "Instagram" : "YouTube"} Media`,
          author: `@${platform}`,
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

      if (data.url) {
        const item: MediaItem = {
          index: 1,
          type: "video",
          url: data.url,
          thumbnail: "",
          width: platform === "youtube" && !url.includes("/shorts/") ? 1920 : 1080,
          height: platform === "youtube" && !url.includes("/shorts/") ? 1080 : 1920,
          downloadUrl: makeProxyDownloadUrl(
            data.url,
            data.filename || `mori-${platform}-${Date.now()}.mp4`
          ),
        };
        return {
          id: `${platform}-${Date.now()}`,
          platform,
          title: data.filename || `${platform} Media`,
          author: `@${platform}`,
          mediaType: "video",
          width: item.width,
          height: item.height,
          previewUrl: data.url,
          videoUrl: data.url,
          audioUrl: data.url,
          items: [item],
          sourceUrl: url,
        };
      }
    } catch {
      // Try next community instance.
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Instagram Multi-Slide Carousel Extractor
// ---------------------------------------------------------------------------
interface IgShortcodeMedia {
  shortcode?: string;
  is_video?: boolean;
  video_url?: string;
  display_url?: string;
  dimensions?: { width?: number; height?: number };
  owner?: { username?: string };
  edge_media_to_caption?: {
    edges?: Array<{ node?: { text?: string } }>;
  };
  edge_sidecar_to_children?: {
    edges?: Array<{
      node?: {
        is_video?: boolean;
        video_url?: string;
        display_url?: string;
        dimensions?: { width?: number; height?: number };
      };
    }>;
  };
}

function mapIgMediaToResult(
  media: IgShortcodeMedia,
  shortcode: string,
  sourceUrl: string
): DownloadMetadata | null {
  const children = media.edge_sidecar_to_children?.edges ?? [];
  const rawNodes =
    children.length > 0
      ? children.map((e) => e.node).filter((n): n is NonNullable<typeof n> => Boolean(n))
      : [media];

  const items: MediaItem[] = rawNodes
    .map((node, idx): MediaItem | null => {
      const isVideo = Boolean(node.is_video && node.video_url);
      const mediaUrl = isVideo ? node.video_url! : node.display_url || "";
      if (!mediaUrl) return null;
      const ext = isVideo ? "mp4" : "jpg";
      return {
        index: idx + 1,
        type: isVideo ? "video" : "image",
        url: mediaUrl,
        thumbnail: node.display_url || mediaUrl,
        width: node.dimensions?.width || 1080,
        height: node.dimensions?.height || 1350,
        downloadUrl: makeProxyDownloadUrl(
          mediaUrl,
          `mori-ig-${shortcode}-${idx + 1}.${ext}`
        ),
      };
    })
    .filter((i): i is MediaItem => i !== null);

  if (items.length === 0) return null;

  const caption =
    media.edge_media_to_caption?.edges?.[0]?.node?.text?.trim().slice(0, 90) ||
    "Instagram Post";
  const firstVideo = items.find((i) => i.type === "video");

  return {
    id: media.shortcode || shortcode,
    platform: "instagram",
    title: caption,
    author: media.owner?.username ? `@${media.owner.username}` : "@instagram",
    mediaType: firstVideo ? "video" : "image",
    width: items[0].width,
    height: items[0].height,
    previewUrl: items[0].url,
    videoUrl: firstVideo?.url || "",
    audioUrl: firstVideo?.url || "",
    items,
    sourceUrl,
  };
}

async function extractInstagram(url: string): Promise<DownloadMetadata> {
  const match = url.match(/instagram\.com\/(?:p|reel|reels|tv)\/([a-zA-Z0-9_-]+)/i);
  if (!match) {
    throw new Error(
      "Tautan Instagram tidak valid. Gunakan link /p/, /reel/, atau /tv/."
    );
  }
  const shortcode = match[1];

  // Primary 1: Instagram Embed Captioned HTML (no auth required)
  try {
    const embedRes = await fetch(
      `https://www.instagram.com/p/${shortcode}/embed/captioned/`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml",
        },
        cache: "no-store",
      }
    );
    if (embedRes.ok) {
      const html = await embedRes.text();
      const jsonMatch =
        html.match(/"shortcode_media":(\{[\s\S]*?\}),"extensions"/) ??
        html.match(/window\.__additionalDataLoaded\([^,]+,\s*(\{[\s\S]*?\})\);/);

      if (jsonMatch?.[1]) {
        const parsed = JSON.parse(jsonMatch[1]) as
          | IgShortcodeMedia
          | { graphql?: { shortcode_media?: IgShortcodeMedia } };
        const media =
          "graphql" in parsed && parsed.graphql?.shortcode_media
            ? parsed.graphql.shortcode_media
            : (parsed as IgShortcodeMedia);
        const mapped = mapIgMediaToResult(media, shortcode, url);
        if (mapped) return mapped;
      }
    }
  } catch {
    // Try GraphQL next.
  }

  // Primary 2: Instagram public GraphQL query
  try {
    const vars = encodeURIComponent(JSON.stringify({ shortcode }));
    const gqlRes = await fetch(
      `https://www.instagram.com/graphql/query/?query_hash=b3055c01b4b222b8a47dc12b090e0e64&variables=${vars}`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
          Accept: "application/json",
        },
        cache: "no-store",
      }
    );
    if (gqlRes.ok) {
      const gqlJson = (await gqlRes.json()) as {
        data?: { shortcode_media?: IgShortcodeMedia };
      };
      if (gqlJson.data?.shortcode_media) {
        const mapped = mapIgMediaToResult(
          gqlJson.data.shortcode_media,
          shortcode,
          url
        );
        if (mapped) return mapped;
      }
    }
  } catch {
    // Fall through to yt-dlp / community Cobalt.
  }

  // Fallback 1: yt-dlp in os.tmpdir()
  const ytdlpIg = await extractVideoInfoViaYtDlp(url);
  if (ytdlpIg) {
    const item: MediaItem = {
      index: 1,
      type: "video",
      url: ytdlpIg.videoUrl,
      thumbnail: ytdlpIg.thumbnail,
      width: ytdlpIg.width,
      height: ytdlpIg.height,
      downloadUrl: makeProxyDownloadUrl(
        ytdlpIg.videoUrl,
        `mori-ig-${shortcode}.mp4`
      ),
    };
    return {
      id: ytdlpIg.id,
      platform: "instagram",
      title: ytdlpIg.title,
      author: ytdlpIg.uploader,
      mediaType: "video",
      width: item.width,
      height: item.height,
      previewUrl: item.url,
      videoUrl: item.url,
      audioUrl: ytdlpIg.audioUrl,
      items: [item],
      sourceUrl: url,
    };
  }

  // Fallback 2: Community no-auth Cobalt instance
  const communityIg = await extractViaCommunityCobalt("instagram", url);
  if (communityIg) return communityIg;

  throw new Error(
    "Gagal mengekstrak media Instagram. Pastikan postingan bersifat publik."
  );
}

// ---------------------------------------------------------------------------
// YouTube Extractor (yt-dlp in os.tmpdir() + Community no-auth Cobalt fallback)
// ---------------------------------------------------------------------------
async function extractYouTube(url: string): Promise<DownloadMetadata> {
  const ytdlpYt = await extractVideoInfoViaYtDlp(url);
  if (ytdlpYt) {
    const streamProxy = makeProxyStreamUrl(ytdlpYt.videoUrl);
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

  const communityYt = await extractViaCommunityCobalt("youtube", url);
  if (communityYt) return communityYt;

  throw new Error(
    "Gagal mengekstrak video YouTube. Coba lagi atau periksa apakah video tersedia secara publik."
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

    let metadata: DownloadMetadata;
    if (platform === "tiktok") {
      metadata = await extractTikTok(url);
    } else if (platform === "x") {
      metadata = await extractX(url);
    } else if (platform === "instagram") {
      metadata = await extractInstagram(url);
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
