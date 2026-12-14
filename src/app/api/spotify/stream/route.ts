import { NextRequest, NextResponse } from "next/server";
import { spawnAudioStream } from "@/lib/ytdlp";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const videoId = (searchParams.get("videoId") || "").trim();
  const rawFilename =
    searchParams.get("filename") || `mori-audio-${Date.now()}.m4a`;
  const isDownload = searchParams.get("download") === "1";

  if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return NextResponse.json(
      { error: "Invalid or missing YouTube videoId." },
      { status: 400 }
    );
  }

  const safeFilename = rawFilename.replace(/[^a-zA-Z0-9._-]/g, "_");

  try {
    const rawStream = await spawnAudioStream(
      `https://www.youtube.com/watch?v=${videoId}`,
      req.signal
    );

    // Verify first chunk before returning HTTP 200 so 0-byte bot blocks never hang <audio>.
    const reader = rawStream.getReader();
    const firstRead = await reader.read();

    if (firstRead.done || !firstRead.value || firstRead.value.byteLength === 0) {
      reader.releaseLock();
      return NextResponse.json(
        { error: "YouTube memblokir IP server hosting." },
        { status: 502 }
      );
    }

    const firstChunk = firstRead.value;
    const verifiedStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(firstChunk);
      },
      async pull(controller) {
        const next = await reader.read();
        if (next.done) {
          controller.close();
        } else if (next.value) {
          controller.enqueue(next.value);
        }
      },
      cancel() {
        reader.cancel().catch(() => {});
      },
    });

    const headers = new Headers();
    headers.set("Content-Type", "audio/mp4");
    headers.set("Cache-Control", "no-store");
    if (isDownload) {
      headers.set(
        "Content-Disposition",
        `attachment; filename="${safeFilename}"`
      );
    }

    return new NextResponse(verifiedStream, {
      status: 200,
      headers,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal mengalirkan audio via yt-dlp.",
      },
      { status: 502 }
    );
  }
}
