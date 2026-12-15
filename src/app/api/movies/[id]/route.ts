import { NextRequest, NextResponse } from "next/server";
import * as cheerio from "cheerio";
import yts from "yt-search";

const TMDB_API = "https://api.themoviedb.org/3";
const TMDB_IMG = "https://image.tmdb.org/t/p/w500";

interface ItunesMovieRaw {
  trackId: number;
  trackName?: string;
  artistName?: string;
  primaryGenreName?: string;
  releaseDate?: string;
  trackTimeMillis?: number;
  artworkUrl100?: string;
  longDescription?: string;
  shortDescription?: string;
  contentAdvisoryRating?: string;
  country?: string;
}

interface ImdbSuggestItem {
  id: string;
  l?: string;
  qid?: string;
  y?: number;
  s?: string;
  i?: { imageUrl?: string };
}

interface PersonCard {
  id: string;
  name: string;
  character?: string;
  role: string;
  photoUrl: string;
}

interface SimilarMovieItem {
  id: string;
  title: string;
  year: string | null;
  genre: string;
  posterUrl: string;
}

function proxyImg(url?: string | null): string {
  if (!url || !/^https?:\/\//i.test(url)) return "";
  return `/api/proxy-download?url=${encodeURIComponent(url)}&download=0`;
}

function toImdbPortrait(url?: string | null): string {
  if (!url) return "";
  return url.replace(/\._V1_.*\.jpg$/i, "._V1_UX300_CR0,0,300,400_AL_.jpg");
}

function upgradeItunesPoster(url?: string): string {
  if (!url) return "";
  return url.replace(/\d+x\d+bb/, "600x900bb");
}

function formatMinutes(ms?: number): string | null {
  if (!ms || ms <= 0) return null;
  const mins = Math.round(ms / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}j ${m}m` : `${m}m`;
}

function normalizeTitleKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function parseIsoDuration(iso?: string): string | null {
  if (!iso) return null;
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m) return null;
  const h = m[1] ? Number(m[1]) : 0;
  const mins = m[2] ? Number(m[2]) : 0;
  if (h === 0 && mins === 0) return null;
  return h > 0 ? `${h}j ${mins}m` : `${mins}m`;
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  fallback: T
): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

async function fetchImdbSuggestions(query: string): Promise<ImdbSuggestItem[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  try {
    const res = await fetch(
      `https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(q)}.json`,
      {
        headers: { Accept: "application/json", "User-Agent": "MoriApp/3.8" },
        signal: AbortSignal.timeout(3500),
      }
    );
    if (!res.ok) return [];
    const text = await res.text();
    if (!text.trim()) return [];
    const json = JSON.parse(text) as { d?: ImdbSuggestItem[] };
    return json.d ?? [];
  } catch {
    return [];
  }
}

async function resolvePersonPortrait(personName: string): Promise<string> {
  const clean = personName.trim();
  if (!clean) return "";

  try {
    const imdbHits = await fetchImdbSuggestions(clean);
    const hit = imdbHits.find(
      (d) => d.id?.startsWith("nm") && d.i?.imageUrl
    ) ?? imdbHits.find((d) => d.i?.imageUrl);
    if (hit?.i?.imageUrl) {
      return proxyImg(toImdbPortrait(hit.i.imageUrl));
    }
  } catch {
    // Try Wikipedia REST summary
  }

  try {
    const wikiRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        clean.replace(/\s+/g, "_")
      )}`,
      {
        headers: { Accept: "application/json", "User-Agent": "MoriApp/3.8" },
        signal: AbortSignal.timeout(2500),
      }
    );
    if (wikiRes.ok) {
      const wikiJson = (await wikiRes.json()) as {
        thumbnail?: { source?: string };
      };
      if (wikiJson.thumbnail?.source) {
        return proxyImg(wikiJson.thumbnail.source);
      }
    }
  } catch {
    // Non-fatal
  }

  return "";
}

async function fetchItunesSearch(term: string): Promise<ItunesMovieRaw[]> {
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(
        term
      )}&media=movie&entity=movie&limit=12`,
      {
        headers: { Accept: "application/json", "User-Agent": "MoriApp/3.8" },
        signal: AbortSignal.timeout(3500),
      }
    );
    if (!res.ok) return [];
    const text = await res.text();
    if (!text.trim()) return [];
    const json = JSON.parse(text) as { results?: ItunesMovieRaw[] };
    return json.results ?? [];
  } catch {
    return [];
  }
}

async function fetchImdbRichTitleData(imdbId: string): Promise<{
  actors: PersonCard[];
  crew: PersonCard[];
  score: string | null;
  voteCount: number | null;
  runtime: string | null;
  releaseDate: string | null;
  description: string | null;
  genres: string[];
  tagline: string | null;
  countries: string | null;
  languages: string | null;
  productionCompany: string | null;
}> {
  const empty = {
    actors: [],
    crew: [],
    score: null,
    voteCount: null,
    runtime: null,
    releaseDate: null,
    description: null,
    genres: [],
    tagline: null,
    countries: null,
    languages: null,
    productionCompany: null,
  };
  try {
    const res = await fetch(`https://www.imdb.com/title/${imdbId}/`, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 3600 },
    });
    if (!res.ok) return empty;
    const html = await res.text();
    const $ = cheerio.load(html);

    let actors: PersonCard[] = [];
    const crew: PersonCard[] = [];
    let score: string | null = null;
    let voteCount: number | null = null;
    let runtime: string | null = null;
    let releaseDate: string | null = null;
    let description: string | null = null;
    let genres: string[] = [];
    let tagline: string | null = null;
    let countries: string | null = null;
    let languages: string | null = null;
    let productionCompany: string | null = null;

    // 1. Parse __NEXT_DATA__ for cast portraits & character names
    const nextDataText = $("#__NEXT_DATA__").first().html();
    if (nextDataText) {
      try {
        const nextJson = JSON.parse(nextDataText) as {
          props?: {
            pageProps?: {
              mainColumnData?: {
                cast?: {
                  edges?: Array<{
                    node?: {
                      name?: {
                        id?: string;
                        nameText?: { text?: string };
                        primaryImage?: { url?: string };
                      };
                      characters?: Array<{ name?: string }>;
                    };
                  }>;
                };
                directors?: Array<{
                  credits?: Array<{
                    name?: {
                      id?: string;
                      nameText?: { text?: string };
                      primaryImage?: { url?: string };
                    };
                  }>;
                }>;
                writers?: Array<{
                  credits?: Array<{
                    name?: {
                      id?: string;
                      nameText?: { text?: string };
                      primaryImage?: { url?: string };
                    };
                  }>;
                }>;
                taglines?: { edges?: Array<{ node?: { text?: string } }> };
                countriesOfOrigin?: {
                  countries?: Array<{ text?: string }>;
                };
                spokenLanguages?: {
                  spokenLanguages?: Array<{ text?: string }>;
                };
                production?: {
                  edges?: Array<{
                    node?: { company?: { companyText?: { text?: string } } };
                  }>;
                };
              };
            };
          };
        };

        const main = nextJson.props?.pageProps?.mainColumnData;
        if (main?.cast?.edges) {
          actors = main.cast.edges
            .slice(0, 12)
            .map((e, idx) => {
              const name = e.node?.name?.nameText?.text || "";
              const char = e.node?.characters?.[0]?.name || "Pemeran";
              const rawImg = e.node?.name?.primaryImage?.url || "";
              return {
                id: e.node?.name?.id || `cast-${idx}`,
                name,
                character: char,
                role: "Pemeran",
                photoUrl: rawImg ? proxyImg(toImdbPortrait(rawImg)) : "",
              };
            })
            .filter((a) => Boolean(a.name));
        }

        for (const dirGroup of main?.directors ?? []) {
          for (const c of dirGroup.credits ?? []) {
            const name = c.name?.nameText?.text;
            if (!name) continue;
            const rawImg = c.name?.primaryImage?.url || "";
            crew.push({
              id: `dir-${c.name?.id || name}`,
              name,
              role: "Sutradara",
              photoUrl: rawImg ? proxyImg(toImdbPortrait(rawImg)) : "",
            });
          }
        }

        for (const wGroup of main?.writers ?? []) {
          for (const c of (wGroup.credits ?? []).slice(0, 3)) {
            const name = c.name?.nameText?.text;
            if (!name) continue;
            const rawImg = c.name?.primaryImage?.url || "";
            crew.push({
              id: `wri-${c.name?.id || name}`,
              name,
              role: "Penulis",
              photoUrl: rawImg ? proxyImg(toImdbPortrait(rawImg)) : "",
            });
          }
        }

        tagline = main?.taglines?.edges?.[0]?.node?.text || null;
        countries =
          main?.countriesOfOrigin?.countries
            ?.map((c) => c.text)
            .filter(Boolean)
            .slice(0, 2)
            .join(", ") || null;
        languages =
          main?.spokenLanguages?.spokenLanguages
            ?.map((l) => l.text)
            .filter(Boolean)
            .slice(0, 2)
            .join(", ") || null;
        productionCompany =
          main?.production?.edges
            ?.map((e) => e.node?.company?.companyText?.text)
            .filter(Boolean)
            .slice(0, 2)
            .join(", ") || null;
      } catch {
        // Fallback to JSON-LD below
      }
    }

    // 2. Parse JSON-LD
    const ldText = $('script[type="application/ld+json"]').first().html();
    if (ldText) {
      const ld = JSON.parse(ldText) as {
        actor?: Array<{ name?: string }>;
        director?: Array<{ name?: string }> | { name?: string };
        creator?: Array<{ "@type"?: string; name?: string }>;
        aggregateRating?: { ratingValue?: number | string; ratingCount?: number };
        duration?: string;
        datePublished?: string;
        description?: string;
        genre?: string[] | string;
      };

      if (actors.length === 0 && ld.actor) {
        actors = ld.actor
          .slice(0, 12)
          .map((a, idx) => ({
            id: `ld-cast-${idx}`,
            name: a.name || "",
            character: "Pemeran Utama",
            role: "Pemeran",
            photoUrl: "",
          }))
          .filter((a) => Boolean(a.name));
      }

      if (crew.length === 0) {
        const dirArr = Array.isArray(ld.director)
          ? ld.director
          : ld.director
          ? [ld.director]
          : [];
        for (const d of dirArr) {
          if (d.name) {
            crew.push({
              id: `ld-dir-${d.name}`,
              name: d.name,
              role: "Sutradara",
              photoUrl: "",
            });
          }
        }
        for (const c of ld.creator ?? []) {
          if (c["@type"] === "Person" && c.name) {
            crew.push({
              id: `ld-wri-${c.name}`,
              name: c.name,
              role: "Penulis",
              photoUrl: "",
            });
          }
        }
      }

      score = ld.aggregateRating?.ratingValue
        ? String(ld.aggregateRating.ratingValue)
        : null;
      voteCount = ld.aggregateRating?.ratingCount ?? null;
      runtime = parseIsoDuration(ld.duration);
      releaseDate = ld.datePublished || null;
      description = ld.description || null;
      genres = Array.isArray(ld.genre)
        ? ld.genre
        : ld.genre
        ? [ld.genre]
        : [];
    }

    return {
      actors,
      crew,
      score,
      voteCount,
      runtime,
      releaseDate,
      description,
      genres,
      tagline,
      countries,
      languages,
      productionCompany,
    };
  } catch {
    return empty;
  }
}

async function hydrateMissingPortraits(
  people: PersonCard[],
  maxResolve = 6
): Promise<PersonCard[]> {
  return Promise.all(
    people.map(async (p, idx) => {
      if (p.photoUrl || idx >= maxResolve) return p;
      const photoUrl = await resolvePersonPortrait(p.name);
      return { ...p, photoUrl };
    })
  );
}

async function fetchAppleRssEntries(): Promise<
  Array<{
    id?: { attributes?: { "im:id"?: string } };
    "im:name"?: { label?: string };
    "im:artist"?: { label?: string };
    "im:image"?: Array<{ label?: string }>;
    "im:releaseDate"?: { label?: string };
    category?: { attributes?: { label?: string } };
    summary?: { label?: string };
  }>
> {
  try {
    const res = await fetch(
      "https://itunes.apple.com/us/rss/topmovies/limit=25/json",
      {
        headers: { Accept: "application/json", "User-Agent": "MoriApp/3.8" },
        signal: AbortSignal.timeout(3500),
      }
    );
    if (!res.ok) return [];
    const text = await res.text();
    if (!text.trim()) return [];
    const json = JSON.parse(text) as {
      feed?: {
        entry?: Array<{
          id?: { attributes?: { "im:id"?: string } };
          "im:name"?: { label?: string };
          "im:artist"?: { label?: string };
          "im:image"?: Array<{ label?: string }>;
          "im:releaseDate"?: { label?: string };
          category?: { attributes?: { label?: string } };
          summary?: { label?: string };
        }>;
      };
    };
    return json.feed?.entry ?? [];
  } catch {
    return [];
  }
}

async function fetchSimilarItunesMovies(
  genre: string,
  excludeTitle: string
): Promise<SimilarMovieItem[]> {
  const term = genre && genre !== "Movie" ? `${genre} movie` : "popular movie";
  const items = await fetchItunesSearch(term);
  const excludeKey = normalizeTitleKey(excludeTitle);
  const fromItunes = items
    .filter(
      (m) => m.trackName && normalizeTitleKey(m.trackName) !== excludeKey
    )
    .slice(0, 8)
    .map((m) => ({
      id: String(m.trackId),
      title: m.trackName || "Movie",
      year: m.releaseDate ? m.releaseDate.slice(0, 4) : null,
      genre: m.primaryGenreName || genre || "Movie",
      posterUrl: upgradeItunesPoster(m.artworkUrl100),
    }));
  if (fromItunes.length > 0) return fromItunes;

  const rss = await fetchAppleRssEntries();
  const mapped = rss
    .map((e) => {
      const id = e.id?.attributes?.["im:id"] || "";
      const title = e["im:name"]?.label || "Movie";
      const images = e["im:image"] ?? [];
      const rawPoster =
        images[images.length - 1]?.label || images[0]?.label || "";
      return {
        id,
        title,
        year: e["im:releaseDate"]?.label
          ? e["im:releaseDate"]!.label!.slice(0, 4)
          : null,
        genre: e.category?.attributes?.label || "Movie",
        posterUrl: upgradeItunesPoster(rawPoster),
      };
    })
    .filter((m) => Boolean(m.id) && normalizeTitleKey(m.title) !== excludeKey);

  const genreLower = genre.toLowerCase();
  const matching = mapped.filter((m) =>
    m.genre.toLowerCase().includes(genreLower)
  );
  return (matching.length >= 4 ? matching : mapped).slice(0, 8);
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const cleanId = (id || "").trim();
  const tmdbKey = process.env.TMDB_API_KEY;

  if (!cleanId) {
    return NextResponse.json({ error: "Missing movie id." }, { status: 400 });
  }

  try {
    if (tmdbKey && !cleanId.startsWith("tt")) {
      const res = await fetch(
        `${TMDB_API}/movie/${cleanId}?api_key=${tmdbKey}&append_to_response=credits,videos,recommendations`,
        { signal: AbortSignal.timeout(4500) }
      );
      if (res.ok) {
        const m = (await res.json()) as {
          id: number;
          title: string;
          tagline?: string;
          overview?: string;
          release_date?: string;
          runtime?: number;
          vote_average?: number;
          vote_count?: number;
          original_language?: string;
          poster_path?: string | null;
          genres?: Array<{ name: string }>;
          production_companies?: Array<{ name: string }>;
          production_countries?: Array<{ name: string }>;
          credits?: {
            cast?: Array<{
              id: number;
              name: string;
              character?: string;
              profile_path?: string | null;
            }>;
            crew?: Array<{
              id: number;
              name: string;
              job: string;
              department?: string;
              profile_path?: string | null;
            }>;
          };
          videos?: {
            results?: Array<{ key: string; site: string; type: string }>;
          };
          recommendations?: {
            results?: Array<{
              id: number;
              title: string;
              release_date?: string;
              poster_path?: string | null;
            }>;
          };
        };

        const year = m.release_date ? m.release_date.slice(0, 4) : null;
        let trailerYoutubeId =
          m.videos?.results?.find(
            (v) => v.site === "YouTube" && v.type === "Trailer"
          )?.key ??
          m.videos?.results?.find((v) => v.site === "YouTube")?.key ??
          null;

        if (!trailerYoutubeId) {
          const yt = await yts(`${m.title} ${year || ""} official trailer`).catch(
            () => null
          );
          trailerYoutubeId = yt?.videos?.[0]?.videoId ?? null;
        }

        const crewRaw: PersonCard[] = [];
        for (const c of m.credits?.crew ?? []) {
          if (c.job === "Director" || c.job === "Writer" || c.job === "Screenplay") {
            crewRaw.push({
              id: `${c.job}-${c.id}`,
              name: c.name,
              role: c.job === "Director" ? "Sutradara" : "Penulis",
              photoUrl: c.profile_path ? `${TMDB_IMG}${c.profile_path}` : "",
            });
          }
        }

        const castRaw: PersonCard[] = (m.credits?.cast ?? [])
          .slice(0, 12)
          .map((c) => ({
            id: String(c.id),
            name: c.name,
            character: c.character || "Pemeran",
            role: "Pemeran",
            photoUrl: c.profile_path ? `${TMDB_IMG}${c.profile_path}` : "",
          }));

        return NextResponse.json({
          movie: {
            id: String(m.id),
            title: m.title,
            tagline: m.tagline || null,
            year,
            releaseDate: m.release_date || null,
            rating: m.vote_average ? m.vote_average.toFixed(1) : null,
            score: m.vote_average ? m.vote_average.toFixed(1) : null,
            voteCount: m.vote_count ?? null,
            runtime: m.runtime ? `${m.runtime} min` : null,
            genres: (m.genres ?? []).map((g) => g.name),
            director:
              crewRaw.find((c) => c.role === "Sutradara")?.name || "Unknown",
            writers: crewRaw
              .filter((c) => c.role === "Penulis")
              .map((c) => c.name)
              .slice(0, 3),
            studio:
              m.production_companies
                ?.map((c) => c.name)
                .slice(0, 2)
                .join(", ") || null,
            country:
              m.production_countries
                ?.map((c) => c.name)
                .slice(0, 2)
                .join(", ") || null,
            languages: m.original_language?.toUpperCase() || null,
            synopsis: m.overview || "Tidak ada sinopsis.",
            posterUrl: m.poster_path ? `${TMDB_IMG}${m.poster_path}` : "",
            cast: castRaw,
            crew: crewRaw.slice(0, 4),
            trailerYoutubeId,
            similarMovies: (m.recommendations?.results ?? [])
              .slice(0, 8)
              .map((r) => ({
                id: String(r.id),
                title: r.title,
                year: r.release_date ? r.release_date.slice(0, 4) : null,
                genre: "Movie",
                posterUrl: r.poster_path ? `${TMDB_IMG}${r.poster_path}` : "",
              })),
          },
        });
      }
    }

    // Zero-API-key path: IMDb ID ("tt...") OR numeric iTunes ID
    let title = "";
    let year: string | null = null;
    let releaseDate: string | null = null;
    let rating: string | null = null;
    let runtime: string | null = null;
    let genres: string[] = [];
    let director = "Unknown";
    let synopsis = "Tidak ada deskripsi.";
    let posterUrl = "";
    let country: string | null = null;
    let imdbId: string | null = cleanId.startsWith("tt") ? cleanId : null;
    let suggestCastNames: string[] = [];

    if (cleanId.startsWith("tt")) {
      const imdbMatches = await fetchImdbSuggestions(cleanId);
      const imdbItem =
        imdbMatches.find((x) => x.id === cleanId) ?? imdbMatches[0];
      if (!imdbItem || !imdbItem.l) {
        return NextResponse.json(
          { error: "Film tidak ditemukan." },
          { status: 404 }
        );
      }
      title = imdbItem.l;
      year = imdbItem.y ? String(imdbItem.y) : null;
      posterUrl = imdbItem.i?.imageUrl || "";
      suggestCastNames = (imdbItem.s || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const itunesMatches = await fetchItunesSearch(`${title} ${year || ""}`);
      const itunesHit =
        itunesMatches.find(
          (m) =>
            m.trackName &&
            normalizeTitleKey(m.trackName) === normalizeTitleKey(title)
        ) ?? itunesMatches[0];
      if (itunesHit) {
        director = itunesHit.artistName || director;
        rating = itunesHit.contentAdvisoryRating || null;
        runtime = formatMinutes(itunesHit.trackTimeMillis);
        if (itunesHit.primaryGenreName) genres = [itunesHit.primaryGenreName];
        synopsis =
          itunesHit.longDescription ||
          itunesHit.shortDescription ||
          synopsis;
        country = itunesHit.country || null;
        if (!posterUrl) posterUrl = upgradeItunesPoster(itunesHit.artworkUrl100);
      }
    } else {
      const lookupRes = await fetch(
        `https://itunes.apple.com/lookup?id=${encodeURIComponent(cleanId)}`,
        { signal: AbortSignal.timeout(4500) }
      ).catch(() => null);

      let item: ItunesMovieRaw | undefined;
      if (lookupRes && lookupRes.ok) {
        const lookupText = await lookupRes.text();
        if (lookupText.trim()) {
          try {
            const lookupJson = JSON.parse(lookupText) as {
              results?: ItunesMovieRaw[];
            };
            item = lookupJson.results?.[0];
          } catch {
            item = undefined;
          }
        }
      }

      if (item) {
        title = item.trackName || "Untitled Movie";
        year = item.releaseDate ? item.releaseDate.slice(0, 4) : null;
        releaseDate = item.releaseDate ? item.releaseDate.slice(0, 10) : null;
        rating = item.contentAdvisoryRating || null;
        runtime = formatMinutes(item.trackTimeMillis);
        genres = item.primaryGenreName ? [item.primaryGenreName] : ["Movie"];
        director = item.artistName || "Unknown";
        synopsis =
          item.longDescription || item.shortDescription || "Tidak ada deskripsi.";
        posterUrl = upgradeItunesPoster(item.artworkUrl100);
        country = item.country || null;
      } else {
        const rssEntries = await fetchAppleRssEntries();
        const rssMatch = rssEntries.find(
          (e) => e.id?.attributes?.["im:id"] === cleanId
        );
        if (!rssMatch) {
          return NextResponse.json(
            { error: "Film tidak ditemukan." },
            { status: 404 }
          );
        }
        const images = rssMatch["im:image"] ?? [];
        const rawPoster =
          images[images.length - 1]?.label || images[0]?.label || "";
        title = rssMatch["im:name"]?.label || "Untitled Movie";
        year = rssMatch["im:releaseDate"]?.label
          ? rssMatch["im:releaseDate"]!.label!.slice(0, 4)
          : null;
        releaseDate = rssMatch["im:releaseDate"]?.label
          ? rssMatch["im:releaseDate"]!.label!.slice(0, 10)
          : null;
        genres = rssMatch.category?.attributes?.label
          ? [rssMatch.category.attributes.label]
          : ["Movie"];
        director = rssMatch["im:artist"]?.label || "Unknown";
        synopsis = rssMatch.summary?.label || "Tidak ada deskripsi.";
        posterUrl = upgradeItunesPoster(rawPoster);
      }

      const imdbMatches = await fetchImdbSuggestions(`${title} ${year || ""}`);
      const movieHits = imdbMatches.filter((m) => m.id?.startsWith("tt"));
      const bestImdb =
        movieHits.find(
          (m) =>
            m.l &&
            normalizeTitleKey(m.l) === normalizeTitleKey(title) &&
            (!year || !m.y || Math.abs(m.y - Number(year)) <= 1)
        ) ?? movieHits[0];
      if (bestImdb) {
        imdbId = bestImdb.id;
        suggestCastNames = (bestImdb.s || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      }
    }

    const [imdbRich, ytRes, similarMovies] = await Promise.all([
      imdbId
        ? withTimeout(fetchImdbRichTitleData(imdbId), 3500, null)
        : Promise.resolve(null),
      withTimeout(
        yts(`${title} ${year || ""} official trailer`).catch(() => null),
        3000,
        null
      ),
      withTimeout(
        fetchSimilarItunesMovies(genres[0] || "Movie", title),
        3500,
        []
      ),
    ]);

    const rawCast: PersonCard[] =
      imdbRich && imdbRich.actors.length > 0
        ? imdbRich.actors
        : suggestCastNames.slice(0, 12).map((name, idx) => ({
            id: `s-${idx}-${name}`,
            name,
            character: idx < 3 ? "Pemeran Utama" : "Pemeran",
            role: "Pemeran",
            photoUrl: "",
          }));

    const rawCrew: PersonCard[] =
      imdbRich && imdbRich.crew.length > 0
        ? imdbRich.crew.slice(0, 4)
        : director !== "Unknown"
        ? [{ id: `dir-${director}`, name: director, role: "Sutradara", photoUrl: "" }]
        : [];

    const [cast, crew] = await Promise.all([
      withTimeout(hydrateMissingPortraits(rawCast, 6), 2500, rawCast),
      withTimeout(hydrateMissingPortraits(rawCrew, 2), 2500, rawCrew),
    ]);

    const directorsList = crew.filter((c) => c.role === "Sutradara").map((c) => c.name);
    const writersList = crew.filter((c) => c.role === "Penulis").map((c) => c.name);

    return NextResponse.json({
      movie: {
        id: cleanId,
        title,
        tagline: imdbRich?.tagline || genres[0] || null,
        year,
        releaseDate: imdbRich?.releaseDate || releaseDate,
        rating,
        score: imdbRich?.score || null,
        voteCount: imdbRich?.voteCount ?? null,
        runtime: runtime || imdbRich?.runtime || null,
        genres: imdbRich?.genres.length ? imdbRich.genres : genres,
        director: directorsList.length > 0 ? directorsList.join(", ") : director,
        writers: writersList,
        studio: imdbRich?.productionCompany || null,
        country: imdbRich?.countries || country,
        languages: imdbRich?.languages || null,
        synopsis:
          synopsis !== "Tidak ada deskripsi."
            ? synopsis
            : imdbRich?.description || synopsis,
        posterUrl,
        cast,
        crew,
        trailerYoutubeId: ytRes?.videos?.[0]?.videoId ?? null,
        similarMovies,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data Film." },
      { status: 500 }
    );
  }
}
