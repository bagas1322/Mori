import { NextRequest, NextResponse } from "next/server";

export type PresetLinkKind = "WA_CHANNEL" | "5MB" | "XML" | "BIO_HUB";
export type PresetSourceBadge =
  | "Dari Caption"
  | "Dari Balasan Kreator"
  | "Dari Komentar"
  | "Dari Bio Kreator"
  | "Dari Saluran WA";

export interface HuntedPresetLink {
  url: string;
  host: string;
  kind: PresetLinkKind;
  source: PresetSourceBadge;
}

export interface AlightMotionHuntResult {
  videoId: string;
  title: string;
  cover: string;
  author: string;
  bioScanned: boolean;
  scannedComments: number;
  waChannels: HuntedPresetLink[];
  presets5mb: HuntedPresetLink[];
  presetsXml: HuntedPresetLink[];
  bioHubs: HuntedPresetLink[];
  links: HuntedPresetLink[];
}

// Protocol-agnostic regex: matches domain links even when users omit https:// or www.
const LOOSE_PRESET_REGEX =
  /(?:https?:\/\/)?(?:www\.)?(?:whatsapp\.com\/channel\/[a-zA-Z0-9_-]+|chat\.whatsapp\.com\/[a-zA-Z0-9_-]+|alight\.link\/[a-zA-Z0-9_-]+|alightcreative\.com\/[^\s<>"')\]}]+|drive\.google\.com\/[^\s<>"')\]}]+|mediafire\.com\/[^\s<>"')\]}]+|mega\.nz\/[^\s<>"')\]}]+|linktr\.ee\/[a-zA-Z0-9_.-]+|beacons\.ai\/[a-zA-Z0-9_.-]+|bit\.ly\/[a-zA-Z0-9_-]+|s\.id\/[a-zA-Z0-9_-]+)/gi;

function normalizeAndClassify(
  rawMatch: string
): { url: string; host: string; kind: PresetLinkKind } | null {
  const stripped = rawMatch.trim().replace(/[.,;!?]+$/, "");
  const withProtocol = /^https?:\/\//i.test(stripped)
    ? stripped
    : `https://${stripped}`;

  let host = "";
  try {
    host = new URL(withProtocol).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }

  const lower = withProtocol.toLowerCase();
  if (
    lower.includes("whatsapp.com/channel/") ||
    lower.includes("chat.whatsapp.com/")
  ) {
    return { url: withProtocol, host, kind: "WA_CHANNEL" };
  }

  if (
    lower.includes("alight.link/") ||
    lower.includes("alightcreative.com/")
  ) {
    return { url: withProtocol, host, kind: "5MB" };
  }

  if (
    lower.includes("drive.google.com/") ||
    lower.includes("mediafire.com/") ||
    lower.includes("mega.nz/") ||
    lower.endsWith(".xml")
  ) {
    return { url: withProtocol, host, kind: "XML" };
  }

  return { url: withProtocol, host, kind: "BIO_HUB" };
}

function extractFromText(
  text: string,
  source: PresetSourceBadge,
  seen: Map<string, HuntedPresetLink>
) {
  if (!text) return;
  const matches = text.match(LOOSE_PRESET_REGEX) ?? [];
  for (const raw of matches) {
    const classified = normalizeAndClassify(raw);
    if (!classified) continue;
    if (!seen.has(classified.url)) {
      seen.set(classified.url, { ...classified, source });
    }
  }
}

async function inspectExternalHub(
  hubUrl: string,
  seen: Map<string, HuntedPresetLink>
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(hubUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      },
      cache: "no-store",
    });
    if (!res.ok) return;
    const html = await res.text();
    extractFromText(html, "Dari Saluran WA", seen);
  } catch {
    // WhatsApp / Linktree hubs may block automated HTML fetches.
  } finally {
    clearTimeout(timer);
  }
}

interface TikwmVideoInfo {
  code: number;
  msg?: string;
  data?: {
    id?: string;
    title?: string;
    cover?: string;
    origin_cover?: string;
    author?: {
      id?: string;
      unique_id?: string;
    };
  };
}

interface TikwmComment {
  text?: string;
  user?: {
    unique_id?: string;
  };
  reply_comment?: TikwmComment[];
}

interface TikwmCommentList {
  code: number;
  data?: {
    comments?: TikwmComment[];
    cursor?: number;
    hasMore?: boolean;
  };
}

interface TikwmUserInfo {
  code: number;
  data?: {
    user?: {
      signature?: string;
      bio_link?: {
        link?: string;
      };
    };
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { url?: string };
    const url = (body.url ?? "").trim();

    if (!url || !/^https?:\/\/.*tiktok\.com/i.test(url)) {
      return NextResponse.json(
        {
          error:
            "Masukkan tautan TikTok yang valid (tiktok.com atau vt.tiktok.com).",
        },
        { status: 400 }
      );
    }

    // Layer 1: Video & Caption
    const videoRes = await fetch(
      `https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`,
      {
        headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
        cache: "no-store",
      }
    );

    if (!videoRes.ok) {
      return NextResponse.json(
        { error: `TikTok API returned HTTP ${videoRes.status}.` },
        { status: 502 }
      );
    }

    const videoJson = (await videoRes.json()) as TikwmVideoInfo;
    if (videoJson.code !== 0 || !videoJson.data) {
      return NextResponse.json(
        { error: videoJson.msg || "Gagal membaca video TikTok tersebut." },
        { status: 422 }
      );
    }

    const creatorHandle = videoJson.data.author?.unique_id || "";
    const caption = videoJson.data.title || "";
    const seen = new Map<string, HuntedPresetLink>();

    extractFromText(caption, "Dari Caption", seen);

    // Layer 2: Multi-Page Comments (up to 100) + Nested Reply Flattening
    const fetchCommentPage = async (cursor = 0) => {
      const res = await fetch(
        `https://www.tikwm.com/api/comment/list?url=${encodeURIComponent(
          url
        )}&count=50&cursor=${cursor}`,
        {
          headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
          cache: "no-store",
        }
      ).catch(() => null);

      if (!res || !res.ok) return null;
      return (await res.json()) as TikwmCommentList;
    };

    const page1 = await fetchCommentPage(0);
    const allComments: TikwmComment[] = [...(page1?.data?.comments ?? [])];

    if (page1?.data?.hasMore && typeof page1.data.cursor === "number") {
      const page2 = await fetchCommentPage(page1.data.cursor);
      if (page2?.data?.comments) {
        allComments.push(...page2.data.comments);
      }
    }

    // Flatten top-level comments and nested reply_comment arrays
    const processComment = (comment: TikwmComment, isNested: boolean) => {
      const isCreator =
        creatorHandle &&
        comment.user?.unique_id?.toLowerCase() === creatorHandle.toLowerCase();
      const sourceBadge: PresetSourceBadge = isCreator
        ? "Dari Balasan Kreator"
        : isNested
          ? "Dari Komentar"
          : "Dari Komentar";

      if (comment.text) {
        extractFromText(comment.text, sourceBadge, seen);
      }
      if (Array.isArray(comment.reply_comment)) {
        for (const reply of comment.reply_comment) {
          processComment(reply, true);
        }
      }
    };

    for (const c of allComments) {
      processComment(c, false);
    }

    // Layer 3: Creator Profile Bio Auto-Scan (for "[AM PREM DIBIO]" / "CEK BIO")
    let bioScanned = false;
    if (creatorHandle) {
      try {
        const bioRes = await fetch(
          `https://www.tikwm.com/api/user/info?unique_id=${encodeURIComponent(
            creatorHandle
          )}`,
          {
            headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
            cache: "no-store",
          }
        );
        if (bioRes.ok) {
          const bioJson = (await bioRes.json()) as TikwmUserInfo;
          const signature = bioJson.data?.user?.signature || "";
          const bioLink = bioJson.data?.user?.bio_link?.link || "";
          extractFromText(signature, "Dari Bio Kreator", seen);
          extractFromText(bioLink, "Dari Bio Kreator", seen);
          bioScanned = true;
        }
      } catch {
        // Non-fatal if user info endpoint is rate-limited.
      }
    }

    // Layer 4: Inspect detected WhatsApp Channels & Bio Hubs for public preset links
    const hubs = Array.from(seen.values()).filter(
      (item) => item.kind === "WA_CHANNEL" || item.kind === "BIO_HUB"
    );
    await Promise.all(hubs.map((h) => inspectExternalHub(h.url, seen)));

    const links = Array.from(seen.values());
    const waChannels = links.filter((l) => l.kind === "WA_CHANNEL");
    const presets5mb = links.filter((l) => l.kind === "5MB");
    const presetsXml = links.filter((l) => l.kind === "XML");
    const bioHubs = links.filter((l) => l.kind === "BIO_HUB");

    const payload: AlightMotionHuntResult = {
      videoId: videoJson.data.id || "",
      title: caption || "TikTok Video",
      cover: videoJson.data.cover || videoJson.data.origin_cover || "",
      author: creatorHandle ? `@${creatorHandle}` : "@tiktok",
      bioScanned,
      scannedComments: allComments.length,
      waChannels,
      presets5mb,
      presetsXml,
      bioHubs,
      links,
    };

    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat memindai preset TikTok.",
      },
      { status: 500 }
    );
  }
}
