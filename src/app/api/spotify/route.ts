import { NextRequest, NextResponse } from "next/server";
import { resolveTrackMetadata } from "@/lib/ytdlp";

export interface SpotifyTrackMetadata {
  trackId: string;
  title: string;
  artists: string;
  durationSec: number;
  durationFormatted: string;
  coverUrl: string;
  streamUrl: string | null;
  downloadMp3Url: string | null;
  audioSource: string | null;
  audioError: string | null;
  sourceUrl: string;
}

interface SpotifyEmbedEntity {
  name?: string;
  duration?: number;
  artists?: Array<{ name?: string }>;
  visualIdentity?: {
    image?: Array<{ url?: string; maxWidth?: number; maxHeight?: number }>;
  };
  coverArt?: {
    sources?: Array<{ url?: string; width?: number; height?: number }>;
  };
}

function formatDuration(ms: number): { sec: number; formatted: string } {
  const sec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return {
    sec,
    formatted: `${m}:${String(s).padStart(2, "0")}`,
  };
}

async function resolveShortSpotifyUrl(rawUrl: string): Promise<string> {
  if (!rawUrl.includes("spotify.link") && !rawUrl.includes("spoti.fi")) {
    return rawUrl;
  }
  try {
    const res = await fetch(rawUrl, {
      method: "GET",
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0" },
      cache: "no-store",
    });
    return res.url || rawUrl;
  } catch {
    return rawUrl;
  }
}

async function fetchSpotifyMetadata(trackId: string): Promise<{
  title: string;
  artists: string;
  durationSec: number;
  durationFormatted: string;
  coverUrl: string;
}> {
  const embedUrl = `https://open.spotify.com/embed/track/${trackId}`;
  const embedRes = await fetch(embedUrl, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      Accept: "text/html",
    },
    cache: "no-store",
  });

  if (embedRes.ok) {
    const html = await embedRes.text();
    const nextDataMatch = html.match(
      /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
    );
    if (nextDataMatch) {
      const nextData = JSON.parse(nextDataMatch[1]) as {
        props?: {
          pageProps?: {
            state?: {
              data?: {
                entity?: SpotifyEmbedEntity;
              };
            };
          };
        };
      };
      const entity = nextData.props?.pageProps?.state?.data?.entity;
      if (entity?.name) {
        const coverSources =
          entity.coverArt?.sources ??
          entity.visualIdentity?.image?.map((img) => ({
            url: img.url,
            width: img.maxWidth ?? 0,
          })) ??
          [];
        const sortedCovers = [...coverSources]
          .filter((s) => Boolean(s.url))
          .sort((a, b) => (b.width ?? 0) - (a.width ?? 0));

        const { sec, formatted } = formatDuration(entity.duration ?? 180000);
        return {
          title: entity.name,
          artists:
            entity.artists
              ?.map((a) => a.name)
              .filter(Boolean)
              .join(", ") || "Unknown Artist",
          durationSec: sec,
          durationFormatted: formatted,
          coverUrl: sortedCovers[0]?.url || "",
        };
      }
    }
  }

  const oembedRes = await fetch(
    `https://open.spotify.com/oembed?url=https://open.spotify.com/track/${trackId}`,
    { cache: "no-store" }
  );
  if (!oembedRes.ok) {
    throw new Error("Gagal mengambil metadata lagu dari Spotify.");
  }
  const oembed = (await oembedRes.json()) as {
    title?: string;
    thumbnail_url?: string;
  };
  return {
    title: oembed.title || "Spotify Track",
    artists: "Spotify Artist",
    durationSec: 180,
    durationFormatted: "3:00",
    coverUrl: oembed.thumbnail_url || "",
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { url?: string };
    const rawUrl = (body.url ?? "").trim();

    if (!rawUrl || !/^https?:\/\/.+/i.test(rawUrl)) {
      return NextResponse.json(
        { error: "Masukkan tautan Spotify yang valid." },
        { status: 400 }
      );
    }

    const resolvedUrl = await resolveShortSpotifyUrl(rawUrl);
    const cleanUrl = resolvedUrl.split("?")[0];
    const match = cleanUrl.match(/\/track\/([a-zA-Z0-9]+)/);
    if (!match) {
      return NextResponse.json(
        {
          error:
            "Tautan Spotify tidak valid. Gunakan link track (contoh: https://open.spotify.com/track/...).",
        },
        { status: 400 }
      );
    }

    const trackId = match[1];
    const cleanSpotifyUrl = `https://open.spotify.com/track/${trackId}`;
    const meta = await fetchSpotifyMetadata(trackId);
    const safeBaseName = `${meta.artists} - ${meta.title}`.replace(
      /[^a-zA-Z0-9._\s-]/g,
      "_"
    );

    let matchedId: string | null = null;
    let audioError: string | null = null;

    try {
      matchedId = await resolveTrackMetadata(
        `${meta.artists} - ${meta.title} official audio`,
        meta.durationSec
      );
      if (!matchedId) {
        audioError = "Lagu yang cocok tidak ditemukan oleh yt-dlp.";
      }
    } catch (err) {
      audioError =
        err instanceof Error
          ? err.message
          : "Gagal menjalankan yt-dlp untuk mengambil audio.";
    }

    const streamUrl = matchedId
      ? `/api/spotify/stream?videoId=${encodeURIComponent(matchedId)}&download=0`
      : null;

    const downloadMp3Url = matchedId
      ? `/api/spotify/stream?videoId=${encodeURIComponent(
          matchedId
        )}&filename=${encodeURIComponent(`${safeBaseName}.m4a`)}&download=1`
      : null;

    const payload: SpotifyTrackMetadata = {
      trackId,
      title: meta.title,
      artists: meta.artists,
      durationSec: meta.durationSec,
      durationFormatted: meta.durationFormatted,
      coverUrl: meta.coverUrl,
      streamUrl,
      downloadMp3Url,
      audioSource: matchedId ? "YouTube Music HQ • Full Audio" : null,
      audioError,
      sourceUrl: cleanSpotifyUrl,
    };

    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal mengambil metadata lagu Spotify.",
      },
      { status: 500 }
    );
  }
}
