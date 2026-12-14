import { NextRequest, NextResponse } from "next/server";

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
  images?: string[];
  sourceUrl: string;
}

const VALID_PLATFORMS = new Set<DownloaderPlatform>([
  "tiktok",
  "instagram",
  "x",
  "youtube",
]);

interface TikwmResponse {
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
    author?: {
      unique_id?: string;
      nickname?: string;
    };
  };
}

interface VxTwitterMedia {
  url: string;
  type: "video" | "gif" | "image";
  thumbnail_url?: string;
  size?: {
    width?: number;
    height?: number;
  };
}

interface VxTwitterResponse {
  tweetID?: string;
  text?: string;
  user_screen_name?: string;
  media_extended?: VxTwitterMedia[];
}

interface CobaltResponse {
  status?: "tunnel" | "redirect" | "picker" | "error";
  url?: string;
  filename?: string;
  picker?: Array<{
    type?: "photo" | "video" | "gif";
    url: string;
    thumb?: string;
  }>;
  error?: {
    code?: string;
  };
}

async function extractTikTok(url: string): Promise<DownloadMetadata> {
  const endpoint = `https://www.tikwm.com/api/?url=${encodeURIComponent(url)}&hd=1`;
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

  const json = (await res.json()) as TikwmResponse;
  if (json.code !== 0 || !json.data) {
    throw new Error(json.msg || "Could not extract TikTok media. Check if the video is public.");
  }

  const d = json.data;
  const images = Array.isArray(d.images) && d.images.length > 0 ? d.images : undefined;
  const isImagePost = Boolean(images && images.length > 0);
  const videoUrl = d.hdplay || d.play || "";
  const coverUrl = d.cover || d.origin_cover || (images ? images[0] : "");

  return {
    id: d.id || `tiktok-${Date.now()}`,
    platform: "tiktok",
    title: d.title?.trim() || "TikTok Media",
    author: d.author?.unique_id ? `@${d.author.unique_id}` : "@tiktok",
    mediaType: isImagePost ? "image" : "video",
    width: 1080,
    height: isImagePost ? 1350 : 1920,
    durationSec: d.duration,
    previewUrl: isImagePost ? images![0] : videoUrl || coverUrl,
    videoUrl: videoUrl,
    audioUrl: d.music || videoUrl,
    images,
    sourceUrl: url,
  };
}

async function extractX(url: string): Promise<DownloadMetadata> {
  const match = url.match(
    /(?:x\.com|twitter\.com)\/([^/?#]+)\/status\/(\d+)/i
  );
  if (!match) {
    throw new Error("Invalid X/Twitter status URL. Expected format: https://x.com/user/status/123456");
  }

  const [, username, tweetId] = match;
  const endpoint = `https://api.vxtwitter.com/${username}/status/${tweetId}`;
  const res = await fetch(endpoint, {
    headers: {
      "User-Agent": "MoriDownloader/2.1",
      Accept: "application/json",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`X/Twitter extractor returned HTTP ${res.status}.`);
  }

  const json = (await res.json()) as VxTwitterResponse;
  const mediaList = json.media_extended ?? [];
  if (mediaList.length === 0) {
    throw new Error("No downloadable video or image found in this X post.");
  }

  const primary = mediaList[0];
  const isVideo = primary.type === "video" || primary.type === "gif";
  const imageUrls = mediaList
    .filter((m) => m.type === "image")
    .map((m) => m.url);

  return {
    id: json.tweetID || tweetId,
    platform: "x",
    title: json.text?.trim().slice(0, 90) || `X Post by @${username}`,
    author: `@${json.user_screen_name || username}`,
    mediaType: isVideo ? "video" : "image",
    width: primary.size?.width || 1280,
    height: primary.size?.height || 720,
    previewUrl: primary.url,
    videoUrl: isVideo ? primary.url : "",
    audioUrl: isVideo ? primary.url : "",
    images: imageUrls.length > 0 ? imageUrls : undefined,
    sourceUrl: url,
  };
}

async function extractViaCobaltOrYtdlp(
  platform: "instagram" | "youtube",
  url: string
): Promise<DownloadMetadata> {
  const ytdlpUrl = process.env.DOWNLOADER_API_URL;
  if (ytdlpUrl) {
    const upstream = await fetch(`${ytdlpUrl.replace(/\/$/, "")}/extract`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ platform, url }),
      cache: "no-store",
    });

    if (!upstream.ok) {
      throw new Error(`yt-dlp microservice returned HTTP ${upstream.status}.`);
    }

    return (await upstream.json()) as DownloadMetadata;
  }

  const cobaltBase = process.env.COBALT_API_URL || "https://api.cobalt.tools/";
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
    "User-Agent": "MoriDownloader/2.1",
  };
  if (process.env.COBALT_API_KEY) {
    headers.Authorization = `Api-Key ${process.env.COBALT_API_KEY}`;
  }

  const videoRes = await fetch(cobaltBase, {
    method: "POST",
    headers,
    body: JSON.stringify({
      url,
      videoQuality: "1080",
      filenameStyle: "basic",
    }),
    cache: "no-store",
  });

  if (!videoRes.ok) {
    const errText = await videoRes.text().catch(() => "");
    throw new Error(
      `Upstream ${platform} extractor returned HTTP ${videoRes.status}. Configure COBALT_API_URL / COBALT_API_KEY or DOWNLOADER_API_URL (FastAPI + yt-dlp) in .env.local for dedicated extraction. ${errText.slice(0, 120)}`
    );
  }

  const data = (await videoRes.json()) as CobaltResponse;
  if (data.status === "error") {
    throw new Error(data.error?.code || `Could not extract ${platform} media.`);
  }

  if (data.status === "picker" && data.picker && data.picker.length > 0) {
    const first = data.picker[0];
    const isVideo = first.type === "video";
    return {
      id: `${platform}-${Date.now()}`,
      platform,
      title: `${platform === "instagram" ? "Instagram" : "YouTube"} Media`,
      author: `@${platform}`,
      mediaType: isVideo ? "video" : "image",
      width: 1080,
      height: isVideo ? 1920 : 1350,
      previewUrl: first.url,
      videoUrl: isVideo ? first.url : "",
      audioUrl: isVideo ? first.url : "",
      images: data.picker.filter((p) => p.type === "photo").map((p) => p.url),
      sourceUrl: url,
    };
  }

  if (!data.url) {
    throw new Error(`No media URL returned for ${platform}.`);
  }

  // Request audio-only tunnel if available for MP3 extraction.
  let audioUrl = data.url;
  try {
    const audioRes = await fetch(cobaltBase, {
      method: "POST",
      headers,
      body: JSON.stringify({ url, downloadMode: "audio", audioFormat: "mp3" }),
      cache: "no-store",
    });
    if (audioRes.ok) {
      const audioJson = (await audioRes.json()) as CobaltResponse;
      if (audioJson.url) audioUrl = audioJson.url;
    }
  } catch {
    // Keep primary media URL as fallback.
  }

  return {
    id: `${platform}-${Date.now()}`,
    platform,
    title: data.filename || `${platform === "instagram" ? "Instagram" : "YouTube"} Media`,
    author: `@${platform}`,
    mediaType: "video",
    width: platform === "youtube" && !url.includes("/shorts/") ? 1920 : 1080,
    height: platform === "youtube" && !url.includes("/shorts/") ? 1080 : 1920,
    previewUrl: data.url,
    videoUrl: data.url,
    audioUrl,
    sourceUrl: url,
  };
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
        { error: "Unsupported platform." },
        { status: 400 }
      );
    }

    if (!url || !/^https?:\/\/.+/i.test(url)) {
      return NextResponse.json(
        { error: "Please provide a valid http or https URL." },
        { status: 400 }
      );
    }

    let metadata: DownloadMetadata;
    if (platform === "tiktok") {
      metadata = await extractTikTok(url);
    } else if (platform === "x") {
      metadata = await extractX(url);
    } else {
      metadata = await extractViaCobaltOrYtdlp(platform, url);
    }

    return NextResponse.json(metadata);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to extract media.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
