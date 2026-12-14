import tiktokMod from "./scrapr/tiktok";
import instagramMod from "./scrapr/instagram";
import spotifyMod from "./scrapr/spotify";
import twitterMod from "./scrapr/twitter";
import youtubeMod from "./scrapr/youtube";
import comicMod from "./scrapr/comic";
import animeMod from "./scrapr/anime";

export interface ScraprDownloadEntry {
  url?: string;
  type?: string;
  quality?: string;
  label?: string;
  thumbnail?: string;
  format?: string;
  ext?: string;
}

export interface ScraprAuthor {
  name?: string;
  username?: string;
  handle?: string;
  nickname?: string;
  unique_id?: string;
}

export interface ScraprMediaResult {
  title?: string;
  thumbnail?: string;
  type?: string;
  author?: ScraprAuthor | string;
  user?: ScraprAuthor;
  artist?: string;
  duration?: number | string;
  downloads?: ScraprDownloadEntry[];
  items?: Array<{
    title?: string;
    url?: string;
    thumbnail?: string;
    duration?: string;
    author?: string;
  }>;
  itemCount?: number;
}

export interface ScraprResponse<T = ScraprMediaResult> {
  status: boolean;
  result?: T;
  data?: T;
  message?: string;
}

export type ScraprFn<T = ScraprMediaResult> = (
  url: string,
  ...args: unknown[]
) => Promise<ScraprResponse<T>>;

export interface ScraprComicModule {
  (url: string): Promise<ScraprResponse<Record<string, unknown>>>;
  scrape: (url: string) => Promise<ScraprResponse<Record<string, unknown>>>;
  search?: (query: string) => Promise<ScraprResponse<Record<string, unknown>[]>>;
  getChapters?: (comicUrl: string) => Promise<ScraprResponse<Record<string, unknown>>>;
}

export interface ScraprAnimeModule {
  (url: string): Promise<ScraprResponse<Record<string, unknown>>>;
  scrape: (url: string) => Promise<ScraprResponse<Record<string, unknown>>>;
  search?: (query: string) => Promise<ScraprResponse<Record<string, unknown>[]>>;
  getEpisodes?: (animeUrl: string) => Promise<ScraprResponse<Record<string, unknown>>>;
}

export const scraprTiktok = tiktokMod as {
  snaptik: ScraprFn;
  tiktokio: ScraprFn;
  ssstik: ScraprFn;
  tikdownloader: ScraprFn;
};

export const scraprInstagram = instagramMod as {
  direct: ScraprFn;
  indown: ScraprFn;
  snapsave: ScraprFn;
};

export const scraprSpotify = spotifyMod as {
  spotisaver: ScraprFn;
  spotidown: ScraprFn;
  spotmate: ScraprFn;
  soundloaders: ScraprFn;
};

export const scraprTwitter = twitterMod as {
  direct: ScraprFn;
  tweeload: ScraprFn;
  tvd: ScraprFn;
  savetwt: ScraprFn;
};

export const scraprYoutube = youtubeMod as {
  ytmp3: ScraprFn;
  ytmp3gg: ScraprFn;
  playlist: ScraprFn;
};

export const scraprComic = comicMod as {
  komiku: ScraprComicModule;
  komikindo: ScraprComicModule;
  kiryuu: ScraprComicModule;
  komikcast: ScraprComicModule;
  mangadex: ScraprComicModule;
};

export const scraprAnime = animeMod as {
  otakudesu: ScraprAnimeModule;
  gogoanime: ScraprAnimeModule;
};

/**
 * Run an ordered list of scrapr provider functions with per-provider timeout
 * and return the first successful response (`res.status === true` with payload).
 */
export async function runFallbackChain<T = ScraprMediaResult>(
  scrapers: Array<{ name: string; fn: ScraprFn<T> }>,
  url: string,
  timeoutMs = 12000
): Promise<{ provider: string; result: T } | null> {
  for (const { name, fn } of scrapers) {
    try {
      const res = await Promise.race([
        fn(url),
        new Promise<ScraprResponse<T>>((_, reject) =>
          setTimeout(() => reject(new Error(`${name} timed out`)), timeoutMs)
        ),
      ]);
      const payload = res?.result ?? res?.data;
      if (res?.status === true && payload) {
        return { provider: name, result: payload };
      }
    } catch {
      // Try next scraper in the chain
    }
  }
  return null;
}
