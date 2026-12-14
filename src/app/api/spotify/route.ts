import { NextRequest, NextResponse } from "next/server";
import { queryCommunityCobalt } from "@/lib/cobaltPool";

export interface SpotifyTrackMetadata {
  ok?: boolean;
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
  fallbackSearchQuery: string;
  sourceUrl: string;
}

interface SpotifyEmbedEntity {
  name?: string;
  duration?: number;
  artists?: Array<{ name?: string }>;
  visualIdentity?: {
    image?: Array<{ url?: string }>;
  };
  coverArt?: {
    sources?: Array<{ url?: string }>;
  };
}

interface ResolvedAudioHit {
  url: string;
  ext: "mp3" | "m4a";
  source: string;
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

function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\(\[\{][^)\]}]*[\)\]\}]/g, " ")
    .replace(/[.,!?"'`~:;@#$%^&*+=|\\/<>_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractPrimaryArtistAndCleanTitle(artists: string, title: string) {
  const primaryArtist = artists.split(/[,&]|feat\.|ft\./i)[0]?.trim() || artists;
  const cleanTitle = title
    .replace(/\((?:feat|ft|with)\.[^)]*\)/gi, "")
    .replace(/\[(?:feat|ft|with)\.[^\]]*\]/gi, "")
    .trim();
  return { primaryArtist, cleanTitle: cleanTitle || title };
}

function isTrackMatch(
  candidateTitle: string,
  candidateArtist: string,
  candidateDurationSec: number,
  cleanTitle: string,
  primaryArtist: string,
  targetDurationSec: number
): boolean {
  if (candidateDurationSec > 0 && candidateDurationSec < 55) return false;
  if (targetDurationSec > 0 && candidateDurationSec > 0) {
    if (Math.abs(candidateDurationSec - targetDurationSec) > 35) return false;
  }

  const normCandTitle = normalizeText(candidateTitle);
  const normCandArtist = normalizeText(candidateArtist);
  const combined = `${normCandArtist} ${normCandTitle}`.trim();
  const combinedCompact = combined.replace(/\s+/g, "");
  const candTitleCompact = normCandTitle.replace(/\s+/g, "");

  const artistTokens = normalizeText(primaryArtist)
    .split(" ")
    .filter((tok) => tok.length >= 2);
  if (artistTokens.length > 0) {
    const artistOk = artistTokens.some(
      (tok) => combined.includes(tok) || combinedCompact.includes(tok)
    );
    if (!artistOk) return false;
  }

  const normTitle = normalizeText(cleanTitle);
  const titleCompact = normTitle.replace(/\s+/g, "");
  const titleWords = normTitle.split(" ").filter((w) => w.length >= 2);

  if (titleCompact && candTitleCompact.includes(titleCompact)) return true;
  if (titleWords.length > 0) {
    const hits = titleWords.filter(
      (w) => normCandTitle.includes(w) || candTitleCompact.includes(w)
    ).length;
    return hits / titleWords.length >= 0.7;
  }
  return true;
}

async function resolveShortSpotifyUrl(rawUrl: string): Promise<string> {
  if (/spotify\.link|spoti\.fi/i.test(rawUrl)) {
    try {
      const res = await fetch(rawUrl, {
        method: "GET",
        redirect: "follow",
        headers: { "User-Agent": "MoriApp/4.7" },
        signal: AbortSignal.timeout(3000),
      });
      return res.url || rawUrl;
    } catch {
      return rawUrl;
    }
  }
  return rawUrl;
}

async function fetchSpotifyMetadataFast(trackId: string): Promise<{
  title: string;
  artists: string;
  durationSec: number;
  durationFormatted: string;
  coverUrl: string;
}> {
  const cleanTrackUrl = `https://open.spotify.com/track/${trackId}`;
  const [embedSettled, oembedSettled] = await Promise.allSettled([
    fetch(`https://open.spotify.com/embed/track/${trackId}`, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(3500),
      cache: "no-store",
    }),
    fetch(
      `https://open.spotify.com/oembed?url=${encodeURIComponent(cleanTrackUrl)}`,
      {
        headers: { Accept: "application/json", "User-Agent": "MoriApp/4.7" },
        signal: AbortSignal.timeout(3000),
        cache: "no-store",
      }
    ),
  ]);

  let title = "Spotify Track";
  let artists = "Unknown Artist";
  let durationMs = 180_000;
  let coverUrl = "";

  if (embedSettled.status === "fulfilled" && embedSettled.value.ok) {
    const html = await embedSettled.value.text();
    const match = html.match(
      /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
    );
    if (match?.[1]) {
      try {
        const parsed = JSON.parse(match[1]) as {
          props?: { pageProps?: { state?: { data?: { entity?: SpotifyEmbedEntity } } } };
        };
        const entity = parsed.props?.pageProps?.state?.data?.entity;
        if (entity?.name) {
          title = entity.name;
          artists =
            entity.artists
              ?.map((a) => a.name)
              .filter(Boolean)
              .join(", ") || artists;
          durationMs = entity.duration ?? durationMs;
          const visualImgs = entity.visualIdentity?.image ?? [];
          const coverArtImgs = entity.coverArt?.sources ?? [];
          coverUrl =
            visualImgs[0]?.url ||
            coverArtImgs[coverArtImgs.length - 1]?.url ||
            coverArtImgs[0]?.url ||
            "";
        }
      } catch {
        // Fall through to oEmbed
      }
    }
  }

  if (oembedSettled.status === "fulfilled" && oembedSettled.value.ok) {
    const oembed = (await oembedSettled.value.json()) as {
      title?: string;
      thumbnail_url?: string;
    };
    if (title === "Spotify Track" && oembed.title) {
      const parts = oembed.title.split(" - ");
      title = parts[0]?.trim() || oembed.title;
      if (artists === "Unknown Artist" && parts[1]) {
        artists = parts.slice(1).join(" - ").trim();
      }
    }
    if (!coverUrl && oembed.thumbnail_url) {
      coverUrl = oembed.thumbnail_url;
    }
  }

  const { sec, formatted } = formatDuration(durationMs);
  return {
    title,
    artists,
    durationSec: sec,
    durationFormatted: formatted,
    coverUrl,
  };
}

async function resolveViaJioSaavn(
  primaryArtist: string,
  cleanTitle: string,
  expectedSec: number
): Promise<ResolvedAudioHit> {
  const q = `${primaryArtist} ${cleanTitle}`;
  const endpoints = [
    `https://saavn.dev/api/search/songs?query=${encodeURIComponent(q)}&limit=5`,
    `https://jiosaavn-api-privatecvc2.vercel.app/search/songs?query=${encodeURIComponent(
      q
    )}&limit=5`,
  ];

  return Promise.any(
    endpoints.map(async (endpoint): Promise<ResolvedAudioHit> => {
      const res = await fetch(endpoint, {
        headers: { Accept: "application/json", "User-Agent": "MoriApp/4.7" },
        signal: AbortSignal.timeout(4500),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`JioSaavn HTTP ${res.status}`);
      const json = (await res.json()) as {
        data?: {
          results?: Array<{
            name?: string;
            title?: string;
            duration?: number | string;
            primaryArtists?: string;
            artists?: { primary?: Array<{ name?: string }> };
            downloadUrl?: Array<{ quality?: string; url?: string; link?: string }>;
          }>;
        };
      };
      const matched = (json.data?.results ?? []).find((r) => {
        const dur = Number(r.duration ?? 0);
        const candArtists =
          r.primaryArtists ||
          (r.artists?.primary ?? [])
            .map((a) => a.name)
            .filter(Boolean)
            .join(" ");
        return isTrackMatch(
          r.name || r.title || "",
          candArtists,
          dur,
          cleanTitle,
          primaryArtist,
          expectedSec
        );
      });
      const dlObj =
        matched?.downloadUrl?.find((d) => d.quality === "320kbps") ||
        matched?.downloadUrl?.find((d) => d.quality === "160kbps") ||
        matched?.downloadUrl?.[matched.downloadUrl.length - 1];
      const dl = dlObj?.url || dlObj?.link;
      if (!dl) throw new Error("No JioSaavn match");
      return { url: dl, ext: "mp3", source: "JioSaavn • 320kbps" };
    })
  );
}

async function resolveViaAudius(
  primaryArtist: string,
  cleanTitle: string,
  expectedSec: number
): Promise<ResolvedAudioHit> {
  const hostsRes = await fetch("https://api.audius.co", {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(2500),
    cache: "no-store",
  });
  if (!hostsRes.ok) throw new Error("Audius hosts failed");
  const hostsJson = (await hostsRes.json()) as { data?: string[] };
  const host = hostsJson.data?.[0];
  if (!host) throw new Error("No Audius host");

  const searchRes = await fetch(
    `${host.replace(/\/$/, "")}/v1/tracks/search?query=${encodeURIComponent(
      `${primaryArtist} ${cleanTitle}`
    )}&app_name=Mori`,
    {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(3500),
      cache: "no-store",
    }
  );
  if (!searchRes.ok) throw new Error("Audius search failed");
  const searchJson = (await searchRes.json()) as {
    data?: Array<{
      id?: string;
      title?: string;
      duration?: number;
      user?: { name?: string; handle?: string };
    }>;
  };
  const matched = (searchJson.data ?? []).find(
    (t) =>
      Boolean(t.id) &&
      isTrackMatch(
        t.title || "",
        `${t.user?.name || ""} ${t.user?.handle || ""}`,
        t.duration ?? 0,
        cleanTitle,
        primaryArtist,
        expectedSec
      )
  );
  if (!matched?.id) throw new Error("No Audius match");
  return {
    url: `${host.replace(/\/$/, "")}/v1/tracks/${matched.id}/stream?app_name=Mori`,
    ext: "mp3",
    source: "Audius • MP3",
  };
}

async function getSoundCloudClientId(): Promise<string | null> {
  if (cachedScClientId && Date.now() < cachedScClientId.expiresAt) {
    return cachedScClientId.value;
  }
  try {
    const pageRes = await fetch("https://soundcloud.com", {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!pageRes.ok) return null;
    const html = await pageRes.text();
    const scriptMatches = Array.from(
      html.matchAll(
        /<script[^>]+src="(https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js)"/g
      )
    ).map((m) => m[1]);

    for (const scriptUrl of scriptMatches.slice(-3).reverse()) {
      const jsRes = await fetch(scriptUrl, {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(3000),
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
  primaryArtist: string,
  cleanTitle: string,
  expectedSec: number
): Promise<ResolvedAudioHit> {
  const clientId = await getSoundCloudClientId();
  if (!clientId) throw new Error("No SoundCloud client_id");

  const searchRes = await fetch(
    `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(
      `${primaryArtist} ${cleanTitle}`
    )}&client_id=${encodeURIComponent(clientId)}&limit=8`,
    {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(3500),
      cache: "no-store",
    }
  );
  if (!searchRes.ok) throw new Error("SoundCloud search failed");

  const json = (await searchRes.json()) as {
    collection?: Array<{
      title?: string;
      duration?: number;
      policy?: string;
      user?: { username?: string };
      media?: {
        transcodings?: Array<{
          url?: string;
          format?: { protocol?: string };
        }>;
      };
    }>;
  };

  const picked = (json.collection ?? []).find((t) => {
    const durSec = Math.round((t.duration ?? 0) / 1000);
    if (t.policy === "SNIP" || durSec < 55) return false;
    return isTrackMatch(
      t.title || "",
      t.user?.username || "",
      durSec,
      cleanTitle,
      primaryArtist,
      expectedSec
    );
  });

  const progressive = picked?.media?.transcodings?.find(
    (tr) => tr.format?.protocol === "progressive"
  );
  if (!progressive?.url) throw new Error("No SoundCloud progressive stream");

  const trRes = await fetch(
    `${progressive.url}?client_id=${encodeURIComponent(clientId)}`,
    {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    }
  );
  if (!trRes.ok) throw new Error("SoundCloud resolve failed");
  const trJson = (await trRes.json()) as { url?: string };
  if (!trJson.url) throw new Error("Empty SoundCloud URL");
  return { url: trJson.url, ext: "mp3", source: "SoundCloud • MP3" };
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
    const meta = await fetchSpotifyMetadataFast(trackId);
    const { primaryArtist, cleanTitle } = extractPrimaryArtistAndCleanTitle(
      meta.artists,
      meta.title
    );
    const fallbackSearchQuery = `${primaryArtist} - ${cleanTitle} official audio`;
    const safeBaseName = `${meta.artists} - ${meta.title}`.replace(
      /[^a-zA-Z0-9._\s-]/g,
      "_"
    );

    // Step B: Fast Parallel Full-Track Audio Race (< 5.5s, NO slow verifyAudioBytes)
    let winner: ResolvedAudioHit | null = null;
    try {
      winner = await Promise.any([
        queryCommunityCobalt(
          {
            url: cleanSpotifyUrl,
            downloadMode: "audio",
            audioFormat: "mp3",
            audioBitrate: "128",
          },
          "spotify"
        ).then((cobalt): ResolvedAudioHit => {
          if (!cobalt?.url) throw new Error("Cobalt Spotify failed");
          return { url: cobalt.url, ext: "mp3", source: "Cobalt • MP3" };
        }),
        resolveViaJioSaavn(primaryArtist, cleanTitle, meta.durationSec),
        resolveViaAudius(primaryArtist, cleanTitle, meta.durationSec),
        resolveViaSoundCloud(primaryArtist, cleanTitle, meta.durationSec),
      ]);
    } catch {
      winner = null;
    }

    const streamUrl = winner
      ? `/api/proxy-download?url=${encodeURIComponent(winner.url)}&download=0`
      : null;

    const downloadMp3Url = winner
      ? `/api/proxy-download?url=${encodeURIComponent(
          winner.url
        )}&filename=${encodeURIComponent(
          `${safeBaseName}.${winner.ext}`
        )}&download=1`
      : null;

    const payload: SpotifyTrackMetadata = {
      ok: true,
      trackId,
      title: meta.title,
      artists: meta.artists,
      durationSec: meta.durationSec,
      durationFormatted: meta.durationFormatted,
      coverUrl: meta.coverUrl,
      streamUrl,
      downloadMp3Url,
      audioSource: winner?.source ?? null,
      audioError: winner ? null : "Resolving via browser...",
      fallbackSearchQuery,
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
