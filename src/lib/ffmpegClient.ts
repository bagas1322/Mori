"use client";

export async function trimAudioWithFfmpeg(
  audioFile: File,
  trimStart: number,
  trimDuration: number
): Promise<{ blob: Blob; ext: string } | null> {
  try {
    const mod = await import(
      /* webpackIgnore: true */
      /* turbopackIgnore: true */
      // @ts-expect-error Runtime ESM import bypasses Turbopack dynamic worker URL bundling issue
      "https://esm.sh/@ffmpeg/ffmpeg@0.12.15"
    );
    const utilMod = await import(
      /* webpackIgnore: true */
      /* turbopackIgnore: true */
      // @ts-expect-error Runtime ESM import
      "https://esm.sh/@ffmpeg/util@0.12.2"
    );

    const FFmpegCtor = mod.FFmpeg;
    const fetchFile = utilMod.fetchFile;
    if (!FFmpegCtor || !fetchFile) return null;

    const ffmpeg = new FFmpegCtor();
    await ffmpeg.load();

    const ext = audioFile.name.split(".").pop() || "mp3";
    const inputName = `input.${ext}`;
    await ffmpeg.writeFile(inputName, await fetchFile(audioFile));
    await ffmpeg.exec([
      "-ss",
      String(Math.max(0, trimStart)),
      "-t",
      String(Math.min(10, Math.max(1, trimDuration))),
      "-i",
      inputName,
      "-c:a",
      "libopus",
      "output.ogg",
    ]);
    const data = await ffmpeg.readFile("output.ogg");
    const bytes =
      data instanceof Uint8Array
        ? new Uint8Array(data)
        : new TextEncoder().encode(String(data));
    return {
      blob: new Blob([bytes.buffer], { type: "audio/ogg" }),
      ext: "ogg",
    };
  } catch {
    return null;
  }
}
