import { NextRequest, NextResponse } from "next/server";

function getUpstreamHeaders(targetUrl: string): Record<string, string> {
  const parsed = new URL(targetUrl);
  const host = parsed.hostname.toLowerCase();

  let referer = parsed.origin;
  if (host.includes("fabdl.com")) {
    referer = "https://fabdl.com/";
  } else if (host.includes("sndcdn.com") || host.includes("soundcloud.com")) {
    referer = "https://soundcloud.com/";
  } else if (host.includes("saavncdn.com")) {
    referer = "https://www.jiosaavn.com/";
  } else if (host.includes("scdn.co")) {
    referer = "https://open.spotify.com/";
  } else if (host.includes("cdninstagram.com") || host.includes("fbcdn.net")) {
    referer = "https://www.instagram.com/";
  } else if (host.includes("mangadex.org") || host.includes("mangadex.network")) {
    referer = "https://mangadex.org/";
  }

  return {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    Referer: referer,
  };
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const targetUrl = searchParams.get("url");
  const rawFilename = searchParams.get("filename") || `mori-media-${Date.now()}`;
  const forceDownload = searchParams.get("download") === "1";

  if (!targetUrl || !/^https?:\/\/.+/i.test(targetUrl)) {
    return NextResponse.json(
      { error: "Missing or invalid media URL." },
      { status: 400 }
    );
  }

  const safeFilename = rawFilename.replace(/[^a-zA-Z0-9._-]/g, "_");

  try {
    const upstreamHeaders = getUpstreamHeaders(targetUrl);
    const rangeHeader = req.headers.get("range");
    if (rangeHeader) {
      upstreamHeaders.Range = rangeHeader;
    }

    const upstream = await fetch(targetUrl, {
      headers: upstreamHeaders,
      redirect: "follow",
      cache: "no-store",
    });

    if ((!upstream.ok && upstream.status !== 206) || !upstream.body) {
      return NextResponse.json(
        { error: `Remote server returned HTTP ${upstream.status}` },
        { status: 502 }
      );
    }

    const rawCt =
      upstream.headers.get("content-type") || "application/octet-stream";
    const contentType =
      rawCt === "application/octet-stream" &&
      safeFilename.toLowerCase().endsWith(".mp3")
        ? "audio/mpeg"
        : rawCt;

    const headers = new Headers();
    headers.set("Content-Type", contentType);
    headers.set("Accept-Ranges", "bytes");
    headers.set("Cross-Origin-Resource-Policy", "cross-origin");
    headers.set("Access-Control-Allow-Origin", "*");

    if (forceDownload) {
      headers.set(
        "Content-Disposition",
        `attachment; filename="${safeFilename}"`
      );
    } else if (
      targetUrl.includes("mangadex.org") ||
      targetUrl.includes("mangadex.network")
    ) {
      headers.set("Cache-Control", "public, max-age=86400");
    }

    const contentLength = upstream.headers.get("content-length");
    if (contentLength) {
      headers.set("Content-Length", contentLength);
    }

    const contentRange = upstream.headers.get("content-range");
    if (contentRange) {
      headers.set("Content-Range", contentRange);
    }

    return new NextResponse(upstream.body, {
      status: upstream.status === 206 ? 206 : 200,
      headers,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to proxy remote media stream." },
      { status: 502 }
    );
  }
}
