import axios from "axios";
import * as cheerio from "cheerio";

export interface IgMediaItem {
  type: "video" | "image";
  url: string;
}

export interface IgScrapeResult {
  shortcode: string;
  canonicalUrl: string;
  provider: string;
  items: IgMediaItem[];
}

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

export function normalizeInstagramUrl(rawUrl: string): {
  shortcode: string;
  canonicalUrl: string;
  canonicalReelUrl: string;
} | null {
  const match = rawUrl.match(
    /instagram\.com\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i
  );
  if (!match) return null;
  const shortcode = match[1];
  return {
    shortcode,
    canonicalUrl: `https://www.instagram.com/p/${shortcode}/`,
    canonicalReelUrl: `https://www.instagram.com/reel/${shortcode}/`,
  };
}

/**
 * Decode SnapInsta/SaveIG's standard packed JS snippet (`eval(function(h,u,n,t,e,r)...)`)
 * or fallback to extracting raw HTML media links directly.
 */
function decodeSnapPacker(payload: string): string {
  const fnMatch = payload.match(
    /eval\(function\(h,u,n,t,e,r\)\{[\s\S]*?\}\("([^"]+)",(\d+),"([^"]+)",(\d+),(\d+),(\d+)\)\)/
  );
  if (!fnMatch) return payload;
  try {
    const [, h, , n, tStr, eStr] = fnMatch;
    const t = Number(tStr);
    const e = Number(eStr);
    const alphabet =
      "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+/";
    const decodeBase = (d: string, b: number, c: number): number => {
      const g = alphabet.slice(0, b);
      const h2 = alphabet.slice(0, c);
      let j = 0;
      const chars = d.split("").reverse();
      for (let i = 0; i < chars.length; i++) {
        const idx = g.indexOf(chars[i]);
        if (idx !== -1) j += idx * Math.pow(b, i);
      }
      let k = "";
      while (j > 0) {
        k = h2[j % c] + k;
        j = Math.floor(j / c);
      }
      return Number(k || "0");
    };

    let out = "";
    for (let i = 0; i < h.length; i++) {
      let s = "";
      while (i < h.length && h[i] !== n[e]) {
        s += h[i];
        i++;
      }
      for (let j = 0; j < n.length; j++) {
        s = s.split(n[j]).join(String(j));
      }
      const code = decodeBase(s, e, 10) - t;
      if (code > 0) out += String.fromCharCode(code);
    }
    return decodeURIComponent(escape(out));
  } catch {
    return payload;
  }
}

function extractMediaFromHtml(html: string): IgMediaItem[] {
  const $ = cheerio.load(html);
  const items: IgMediaItem[] = [];
  const seen = new Set<string>();

  const pushUrl = (raw: string | undefined, hint?: string) => {
    if (!raw || !/^https?:\/\//i.test(raw)) return;
    if (
      raw.includes("snapinsta.") ||
      raw.includes("saveig.") ||
      raw.includes("indown.") ||
      raw.endsWith(".js") ||
      raw.endsWith(".css")
    ) {
      return;
    }
    if (seen.has(raw)) return;
    seen.add(raw);
    const lower = `${raw} ${hint || ""}`.toLowerCase();
    const isVideo =
      lower.includes(".mp4") ||
      lower.includes("video") ||
      lower.includes("dl=1") && !lower.includes(".jpg");
    items.push({ type: isVideo ? "video" : "image", url: raw });
  };

  $("a[href]").each((_, el) => {
    const href = $(el).attr("href");
    const text = $(el).text();
    if (
      href &&
      (href.includes("cdninstagram") ||
        href.includes("fbcdn") ||
        href.includes("rapidcdn") ||
        href.includes("snapcdn") ||
        text.toLowerCase().includes("download"))
    ) {
      pushUrl(href, text);
    }
  });

  $("video source[src], video[src]").each((_, el) => {
    pushUrl($(el).attr("src"), "video");
  });

  if (items.length === 0) {
    $("img[src]").each((_, el) => {
      const src = $(el).attr("src");
      if (
        src &&
        (src.includes("cdninstagram") ||
          src.includes("fbcdn") ||
          src.includes("rapidcdn"))
      ) {
        pushUrl(src, "image");
      }
    });
  }

  return items;
}

async function scrapeSnapInsta(canonicalUrl: string): Promise<IgMediaItem[]> {
  const body = new URLSearchParams({ url: canonicalUrl, lang: "en" }).toString();
  const res = await axios.post("https://snapinsta.app/action2.php", body, {
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": BROWSER_UA,
      Origin: "https://snapinsta.app",
      Referer: "https://snapinsta.app/",
    },
    timeout: 7000,
    responseType: "text",
  });
  const decoded = decodeSnapPacker(String(res.data || ""));
  return extractMediaFromHtml(decoded);
}

async function scrapeSaveIg(canonicalUrl: string): Promise<IgMediaItem[]> {
  const body = new URLSearchParams({
    q: canonicalUrl,
    t: "media",
    lang: "en",
  }).toString();
  const res = await axios.post("https://saveig.app/api/ajaxSearch", body, {
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": BROWSER_UA,
      Origin: "https://saveig.app",
      Referer: "https://saveig.app/",
      "X-Requested-With": "XMLHttpRequest",
    },
    timeout: 7000,
  });
  const rawHtml =
    typeof res.data?.data === "string"
      ? res.data.data
      : typeof res.data === "string"
      ? res.data
      : "";
  const decoded = decodeSnapPacker(rawHtml);
  return extractMediaFromHtml(decoded);
}

async function scrapeConvertApi(
  endpoint: string,
  origin: string,
  canonicalUrl: string
): Promise<IgMediaItem[]> {
  const res = await axios.post(
    endpoint,
    { url: canonicalUrl },
    {
      headers: {
        "Content-Type": "application/json",
        "User-Agent": BROWSER_UA,
        Origin: origin,
        Referer: `${origin}/`,
      },
      timeout: 7000,
    }
  );
  const payload = res.data;
  const list = Array.isArray(payload) ? payload : [payload];
  const items: IgMediaItem[] = [];
  const seen = new Set<string>();

  for (const entry of list) {
    const urls = Array.isArray(entry?.url)
      ? entry.url
      : entry?.url
      ? [{ url: entry.url, type: entry.type }]
      : [];
    for (const uObj of urls) {
      const u = typeof uObj === "string" ? uObj : uObj?.url;
      if (!u || !/^https?:\/\//i.test(u) || seen.has(u)) continue;
      seen.add(u);
      const t = String(uObj?.type || entry?.meta?.type || "").toLowerCase();
      const isVid = t === "video" || t === "mp4" || u.includes(".mp4");
      items.push({ type: isVid ? "video" : "image", url: u });
    }
  }
  return items;
}

async function scrapeIndownForm(canonicalUrl: string): Promise<IgMediaItem[]> {
  const pageRes = await axios.get("https://indown.io/en", {
    headers: { "User-Agent": BROWSER_UA },
    timeout: 6000,
  });
  const $page = cheerio.load(String(pageRes.data || ""));
  const token = $page('input[name="_token"]').val() as string | undefined;
  const cookies = Array.isArray(pageRes.headers["set-cookie"])
    ? pageRes.headers["set-cookie"].map((c: string) => c.split(";")[0]).join("; ")
    : "";

  const form = new URLSearchParams({
    referer: "https://indown.io/en",
    locale: "en",
    link: canonicalUrl,
  });
  if (token) form.set("_token", token);

  const postRes = await axios.post("https://indown.io/download", form.toString(), {
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": BROWSER_UA,
      Origin: "https://indown.io",
      Referer: "https://indown.io/en",
      ...(cookies ? { Cookie: cookies } : {}),
    },
    timeout: 7000,
  });
  return extractMediaFromHtml(String(postRes.data || ""));
}

/**
 * Run SnapInsta, SaveIG, FastDL, SSSInstagram, and Indown form-token scrapers
 * using a clean normalized Instagram shortcode URL.
 */
export async function scrapeInstagramWithFormTokens(
  rawUrl: string
): Promise<IgScrapeResult | null> {
  const norm = normalizeInstagramUrl(rawUrl);
  if (!norm) return null;

  const attempts: Array<{
    name: string;
    run: () => Promise<IgMediaItem[]>;
  }> = [
    { name: "snapinsta", run: () => scrapeSnapInsta(norm.canonicalUrl) },
    { name: "saveig", run: () => scrapeSaveIg(norm.canonicalUrl) },
    {
      name: "fastdl",
      run: () =>
        scrapeConvertApi(
          "https://fastdl.app/api/convert",
          "https://fastdl.app",
          norm.canonicalUrl
        ),
    },
    {
      name: "sssinstagram",
      run: () =>
        scrapeConvertApi(
          "https://sssinstagram.com/api/convert",
          "https://sssinstagram.com",
          norm.canonicalUrl
        ),
    },
    { name: "indown-form", run: () => scrapeIndownForm(norm.canonicalUrl) },
  ];

  try {
    const winner = await Promise.any(
      attempts.map(async ({ name, run }) => {
        const items = await run();
        if (!items || items.length === 0) {
          throw new Error(`${name} returned 0 media items`);
        }
        return {
          shortcode: norm.shortcode,
          canonicalUrl: norm.canonicalUrl,
          provider: name,
          items,
        };
      })
    );
    return winner;
  } catch {
    return null;
  }
}
