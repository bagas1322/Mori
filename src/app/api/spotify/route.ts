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

let cachedScClientId: { value: string; expiresAt: number } | null = null;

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

// ---------------------------------------------------------------------------
// 1. SoundCloud API v2 Full-Track Progressive MP3
// ---------------------------------------------------------------------------
async function getSoundCloudClientId(): Promise<string | null> {
  if (cachedScClientId && Date.now() < cachedScClientId.expiresAt) {
    return cachedScClientId.value;
  }
  try {
    const pageRes = await fetch("https://soundcloud.com", {
      headers: { "User-Agent": "Mozilla/5.0" },
      cache: "no-store",
    });
    if (!pageRes.ok) return null;
    const html = await pageRes.text();
    const scriptMatches = Array.from(
      html.matchAll(
        /<script[^>]+src="(https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js)"/g
      )
    ).map((m) => m[1]);

    for (const scriptUrl of scriptMatches.slice(-4).reverse()) {
      const jsRes = await fetch(scriptUrl, {
        headers: { "User-Agent": "Mozilla/5.0" },
        cache: "no-store",
      });
      if (!jsRes.ok) continue;
      const jsText = await jsRes.text();
      const idMatch = jsText.match(/client_id:"([a-zA-Z0-9]{32})"/);
      if (idMatch?.[1]) {
        cachedScClientId = {
          value: idMatch[1],
          expiresAt: Date.now() + 6 * 60 * 60 * 1000,
        };
        return idMatch[1];
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function resolveViaSoundCloud(
  artists: string,
  title: string,
  expectedSec: number
): Promise<string | null> {
  try {
    const clientId = await getSoundCloudClientId();
    if (!clientId) return null;

    const searchRes = await fetch(
      `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(
        `${artists} ${title}`
      )}&client_id=${encodeURIComponent(clientId)}&limit=8`,
      { headers: { "User-Agent": "Mozilla/5.0" }, cache: "no-store" }
    );
    if (!searchRes.ok) return null;

    const json = (await searchRes.json()) as {
      collection?: Array<{
        duration?: number;
        policy?: string;
        media?: {
          transcodings?: Array<{
            url?: string;
            format?: { protocol?: string; mime_type?: string };
          }>;
        };
      }>;
    };

    const tracks = (json.collection ?? []).filter(
      (t) => t.policy !== "SNIP" && (t.duration ?? 0) >= 60000
    );
    if (tracks.length === 0) return null;

    const expectedMs = expectedSec * 1000;
    const picked =
      tracks
        .filter((t) => Math.abs((t.duration ?? 0) - expectedMs) <= 20000)
        .sort(
          (a, b) =>
            Math.abs((a.duration ?? 0) - expectedMs) -
            Math.abs((b.duration ?? 0) - expectedMs)
        )[0] ?? tracks[0];

    const progressive = picked.media?.transcodings?.find(
      (tr) =>
        tr.format?.protocol === "progressive" &&
        (tr.format?.mime_type?.includes("mpeg") ?? true)
    );
    if (!progressive?.url) return null;

    const trRes = await fetch(
      `${progressive.url}?client_id=${encodeURIComponent(clientId)}`,
      { headers: { "User-Agent": "Mozilla/5.0" }, cache: "no-store" }
    );
    if (!trRes.ok) return null;
    const trJson = (await trRes.json()) as { url?: string };
    return trJson.url || null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 2. Audius Open REST API (Free Full-Track MP3 Stream)
// ---------------------------------------------------------------------------
async function resolveViaAudius(
  artists: string,
  title: string,
  expectedSec: number
): Promise<string | null> {
  try {
    const hostsRes = await fetch("https://api.audius.co", {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!hostsRes.ok) return null;
    const hostsJson = (await hostsRes.json()) as { data?: string[] };
    const host = hostsJson.data?.[0];
    if (!host) return null;

    const searchRes = await fetch(
      `${host.replace(/\/$/, "")}/v1/tracks/search?query=${encodeURIComponent(
        `${artists} ${title}`
      )}&app_name=Mori`,
      { headers: { Accept: "application/json" }, cache: "no-store" }
    );
    if (!searchRes.ok) return null;

    const searchJson = (await searchRes.json()) as {
      data?: Array<{ id?: string; duration?: number }>;
    };
    const tracks = (searchJson.data ?? []).filter(
      (t) => Boolean(t.id) && (t.duration ?? 0) >= 60
    );
    if (tracks.length === 0) return null;

    const picked =
      tracks
        .filter((t) => Math.abs((t.duration ?? 0) - expectedSec) <= 20)
        .sort(
          (a, b) =>
            Math.abs((a.duration ?? 0) - expectedSec) -
            Math.abs((b.duration ?? 0) - expectedSec)
        )[0] ?? tracks[0];

    if (!picked?.id) return null;
    return `${host.replace(/\/$/, "")}/v1/tracks/${picked.id}/stream?app_name=Mori`;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 3. JioSaavn Full-Track 320kbps API
// ---------------------------------------------------------------------------
async function resolveViaJioSaavn(
  artists: string,
  title: string,
  expectedSec: number
): Promise<string | null> {
  try {
    const res = await fetch(
      `https://saavn.dev/api/search/songs?query=${encodeURIComponent(
        `${artists} ${title}`
      )}&limit=5`,
      { headers: { Accept: "application/json" }, cache: "no-store" }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: {
        results?: Array<{
          duration?: number;
          downloadUrl?: Array<{ quality?: string; url?: string }>;
        }>;
      };
    };
    const results = json.data?.results ?? [];
    if (results.length === 0) return null;

    const matched =
      results.find(
        (r) =>
          typeof r.duration === "number" &&
          Math.abs(r.duration - expectedSec) <= 15
      ) ?? results[0];

    const urls = matched.downloadUrl ?? [];
    const best =
      urls.find((u) => u.quality === "320kbps") ??
      urls.find((u) => u.quality === "160kbps") ??
      urls[urls.length - 1];
    return best?.url || null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { url?: string; preferAlt?: boolean };
    const rawUrl = (body.url ?? "").trim();
    const preferAlt = Boolean(body.preferAlt);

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

    let streamUrl: string | null = null;
    let downloadMp3Url: string | null = null;
    let audioSource: string | null = null;
    let audioError: string | null = null;

    const isVercel = Boolean(process.env.VERCEL);
    const customBackend = process.env.DOWNLOADER_API_URL;

    // 0. Custom external yt-dlp microservice if explicitly configured
    if (customBackend && !preferAlt) {
      try {
        const res = await fetch(
          `${customBackend.replace(/\/$/, "")}/spotify-audio`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              query: `${meta.artists} - ${meta.title}`,
              expectedDurationSec: meta.durationSec,
            }),
            cache: "no-store",
          }
        );
        if (res.ok) {
          const data = (await res.json()) as { audioUrl?: string };
          if (data.audioUrl) {
            streamUrl = `/api/proxy-download?url=${encodeURIComponent(
              data.audioUrl
            )}&stream=1`;
            downloadMp3Url = `/api/proxy-download?url=${encodeURIComponent(
              data.audioUrl
            )}&filename=${encodeURIComponent(`${safeBaseName}.mp3`)}&download=1`;
            audioSource = "Custom Backend";
          }
        }
      } catch {
        // Fall through to open resolvers.
      }
    }

    // On Vercel (or when preferAlt is requested), prioritize datacenter-safe open APIs first!
    // 1. SoundCloud API v2 Progressive MP3
    if (!streamUrl) {
      const scUrl = await resolveViaSoundCloud(
        meta.artists,
        meta.title,
        meta.durationSec
      );
      if (scUrl) {
        streamUrl = `/api/proxy-download?url=${encodeURIComponent(
          scUrl
        )}&stream=1`;
        downloadMp3Url = `/api/proxy-download?url=${encodeURIComponent(
          scUrl
        )}&filename=${encodeURIComponent(`${safeBaseName}.mp3`)}&download=1`;
        audioSource = "SoundCloud • MP3";
      }
    }

    // 2. Audius Open REST API
    if (!streamUrl) {
      const audiusUrl = await resolveViaAudius(
        meta.artists,
        meta.title,
        meta.durationSec
      );
      if (audiusUrl) {
        streamUrl = `/api/proxy-download?url=${encodeURIComponent(
          audiusUrl
        )}&stream=1`;
        downloadMp3Url = `/api/proxy-download?url=${encodeURIComponent(
          audiusUrl
        )}&filename=${encodeURIComponent(`${safeBaseName}.mp3`)}&download=1`;
        audioSource = "Audius • MP3";
      }
    }

    // 3. JioSaavn 320kbps API
    if (!streamUrl) {
      const saavnUrl = await resolveViaJioSaavn(
        meta.artists,
        meta.title,
        meta.durationSec
      );
      if (saavnUrl) {
        streamUrl = `/api/proxy-download?url=${encodeURIComponent(
          saavnUrl
        )}&stream=1`;
        downloadMp3Url = `/api/proxy-download?url=${encodeURIComponent(
          saavnUrl
        )}&filename=${encodeURIComponent(`${safeBaseName}.m4a`)}&download=1`;
        audioSource = "JioSaavn • 320k";
      }
    }

    // 4. Local yt-dlp (only outside Vercel, or as final attempt if preferAlt is false)
    if (!streamUrl && !isVercel && !preferAlt) {
      try {
        const matchedId = await resolveTrackMetadata(
          `${meta.artists} - ${meta.title} official audio`,
          meta.durationSec
        );
        if (matchedId) {
          streamUrl = `/api/spotify/stream?videoId=${encodeURIComponent(
            matchedId
          )}&download=0`;
          downloadMp3Url = `/api/spotify/stream?videoId=${encodeURIComponent(
            matchedId
          )}&filename=${encodeURIComponent(`${safeBaseName}.m4a`)}&download=1`;
          audioSource = "Local yt-dlp";
        }
      } catch {
        // Ignore if yt-dlp fails.
      }
    }

    if (!streamUrl) {
      audioError =
        "Lagu tidak ditemukan di server audio terbuka. Tekan 'Coba Server Audio Lain' untuk mencoba ulang.";
    }

    const payload: SpotifyTrackMetadata = {
      trackId,
      title: meta.title,
      artists: meta.artists,
      durationSec: meta.durationSec,
      durationFormatted: meta.durationFormatted,
      coverUrl: meta.coverUrl,
      streamUrl,
      downloadMp3Url,
      audioSource,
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
