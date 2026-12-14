import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

let downloadPromise: Promise<string> | null = null;

function getBinaryFilename(): string {
  if (process.platform === "win32") return "yt-dlp.exe";
  if (process.platform === "darwin") return "yt-dlp_macos";
  return "yt-dlp_linux";
}

function getDownloadUrl(): string {
  if (process.platform === "win32") {
    return "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe";
  }
  if (process.platform === "darwin") {
    return "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos";
  }
  return "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux";
}

// Always use os.tmpdir() (/tmp/mori-bin on Vercel) so serverless writes never hit read-only /var/task.
export async function ensureYtDlpBinary(): Promise<string> {
  const binDir = path.join(os.tmpdir(), "mori-bin");
  const binPath = path.join(binDir, getBinaryFilename());

  if (fs.existsSync(binPath)) {
    return binPath;
  }

  if (downloadPromise) {
    return downloadPromise;
  }

  downloadPromise = (async () => {
    try {
      fs.mkdirSync(binDir, { recursive: true });
      const res = await fetch(getDownloadUrl(), {
        redirect: "follow",
        headers: { "User-Agent": "MoriApp/2.7" },
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(`Failed to download yt-dlp binary (HTTP ${res.status}).`);
      }

      const buffer = Buffer.from(await res.arrayBuffer());
      const tempPath = `${binPath}.tmp`;
      fs.writeFileSync(tempPath, buffer);
      fs.renameSync(tempPath, binPath);

      if (process.platform !== "win32") {
        fs.chmodSync(binPath, 0o755);
      }

      return binPath;
    } finally {
      downloadPromise = null;
    }
  })();

  return downloadPromise;
}

interface YtDlpSearchEntry {
  id?: string;
  title?: string;
  duration?: number;
}

export async function resolveTrackMetadata(
  query: string,
  expectedDurationSec: number
): Promise<string | null> {
  const binPath = await ensureYtDlpBinary();

  const { stdout } = await execFileAsync(
    binPath,
    [
      "--dump-single-json",
      "--no-playlist",
      "--flat-playlist",
      `ytsearch5:${query}`,
    ],
    {
      windowsHide: true,
      timeout: 20000,
      maxBuffer: 8 * 1024 * 1024,
    }
  );

  const parsed = JSON.parse(stdout) as { entries?: YtDlpSearchEntry[] };
  const entries = (parsed.entries ?? []).filter(
    (e) => Boolean(e.id) && (e.duration ?? 0) > 60
  );

  if (entries.length === 0) {
    return parsed.entries?.[0]?.id ?? null;
  }

  const withinRange = entries
    .filter((e) => Math.abs((e.duration ?? 0) - expectedDurationSec) <= 15)
    .sort(
      (a, b) =>
        Math.abs((a.duration ?? 0) - expectedDurationSec) -
        Math.abs((b.duration ?? 0) - expectedDurationSec)
    );

  if (withinRange.length > 0) {
    return withinRange[0].id ?? null;
  }

  const closest = [...entries].sort(
    (a, b) =>
      Math.abs((a.duration ?? 0) - expectedDurationSec) -
      Math.abs((b.duration ?? 0) - expectedDurationSec)
  );
  return closest[0]?.id ?? null;
}

export interface YtDlpVideoExtract {
  id: string;
  title: string;
  uploader: string;
  width: number;
  height: number;
  duration?: number;
  thumbnail: string;
  videoUrl: string;
  audioUrl: string;
}

export async function extractVideoInfoViaYtDlp(
  url: string
): Promise<YtDlpVideoExtract | null> {
  try {
    const binPath = await ensureYtDlpBinary();
    const { stdout } = await execFileAsync(
      binPath,
      [
        "--dump-single-json",
        "--no-playlist",
        "-f",
        "best[ext=mp4]/best",
        url,
      ],
      {
        windowsHide: true,
        timeout: 25000,
        maxBuffer: 12 * 1024 * 1024,
      }
    );

    const data = JSON.parse(stdout) as {
      id?: string;
      title?: string;
      uploader?: string;
      channel?: string;
      width?: number;
      height?: number;
      duration?: number;
      thumbnail?: string;
      url?: string;
      formats?: Array<{
        url?: string;
        vcodec?: string;
        acodec?: string;
        ext?: string;
        abr?: number;
      }>;
    };

    const videoUrl = data.url || "";
    const audioFormats = (data.formats ?? [])
      .filter(
        (f) =>
          Boolean(f.url) &&
          f.vcodec === "none" &&
          f.acodec &&
          f.acodec !== "none"
      )
      .sort((a, b) => (b.abr ?? 0) - (a.abr ?? 0));

    const audioUrl = audioFormats[0]?.url || videoUrl;
    if (!videoUrl) return null;

    return {
      id: data.id || String(Date.now()),
      title: data.title || "Media",
      uploader: data.uploader || data.channel || "@creator",
      width: data.width || 1280,
      height: data.height || 720,
      duration: data.duration,
      thumbnail: data.thumbnail || "",
      videoUrl,
      audioUrl,
    };
  } catch {
    return null;
  }
}

export async function spawnAudioStream(
  videoUrl: string,
  signal?: AbortSignal
): Promise<ReadableStream<Uint8Array>> {
  const binPath = await ensureYtDlpBinary();

  const child = spawn(
    binPath,
    [
      "-f",
      "bestaudio[ext=m4a]/bestaudio",
      "--no-playlist",
      "-o",
      "-",
      videoUrl,
    ],
    {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  const onAbort = () => {
    if (!child.killed) {
      child.kill();
    }
  };
  signal?.addEventListener("abort", onAbort, { once: true });

  return new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;

      child.stdout.on("data", (chunk: Buffer) => {
        if (!closed) {
          controller.enqueue(new Uint8Array(chunk));
        }
      });

      child.stdout.on("end", () => {
        signal?.removeEventListener("abort", onAbort);
        if (!closed) {
          closed = true;
          controller.close();
        }
      });

      child.on("error", (err) => {
        signal?.removeEventListener("abort", onAbort);
        if (!closed) {
          closed = true;
          controller.error(err);
        }
      });
    },
    cancel() {
      signal?.removeEventListener("abort", onAbort);
      if (!child.killed) {
        child.kill();
      }
    },
  });
}
