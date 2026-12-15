import { NextRequest, NextResponse } from "next/server";
import yts from "yt-search";

const TMDB_API = "https://api.themoviedb.org/3";
const TMDB_IMG = "https://image.tmdb.org/t/p/w500";
const APPLE_RSS_TOP_MOVIES =
  "https://itunes.apple.com/us/rss/topmovies/limit=25/json";

interface MovieSummaryItem {
  id: string;
  title: string;
  year: string | null;
  rating: string | null;
  genre: string;
  posterUrl: string;
}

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
}

interface AppleRssEntry {
  id?: { attributes?: { "im:id"?: string } };
  "im:name"?: { label?: string };
  "im:artist"?: { label?: string };
  "im:releaseDate"?: { label?: string };
  "im:image"?: Array<{ label?: string }>;
  category?: { attributes?: { label?: string } };
  summary?: { label?: string };
}

interface ImdbSuggestItem {
  id: string;
  l?: string;
  qid?: string;
  y?: number;
  s?: string;
  i?: { imageUrl?: string };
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

function mapItunesSummary(m: ItunesMovieRaw): MovieSummaryItem {
  return {
    id: String(m.trackId),
    title: m.trackName || "Untitled Movie",
    year: m.releaseDate ? m.releaseDate.slice(0, 4) : null,
    rating: m.contentAdvisoryRating || null,
    genre: m.primaryGenreName || "Movie",
    posterUrl: upgradeItunesPoster(m.artworkUrl100),
  };
}

function genreMatches(itemGenre: string, selectedGenre: string): boolean {
  const a = itemGenre.toLowerCase();
  const b = selectedGenre.toLowerCase();
  if (b === "sci-fi") {
    return a.includes("sci-fi") || a.includes("science fiction");
  }
  return a.includes(b);
}

async function fetchAppleTopMovies(): Promise<MovieSummaryItem[]> {
  const res = await fetch(APPLE_RSS_TOP_MOVIES, {
    headers: { Accept: "application/json", "User-Agent": "MoriApp/3.5" },
    signal: AbortSignal.timeout(6000),
    next: { revalidate: 300 },
  });
  if (!res.ok) throw new Error(`Apple RSS HTTP ${res.status}`);
  const json = (await res.json()) as {
    feed?: { entry?: AppleRssEntry[] };
  };
  return (json.feed?.entry ?? [])
    .map((e) => {
      const id = e.id?.attributes?.["im:id"] || "";
      const images = e["im:image"] ?? [];
      const rawPoster = images[images.length - 1]?.label || images[0]?.label || "";
      return {
        id,
        title: e["im:name"]?.label || "Untitled Movie",
        year: e["im:releaseDate"]?.label ? e["im:releaseDate"]!.label!.slice(0, 4) : null,
        rating: null,
        genre: e.category?.attributes?.label || "Movie",
        posterUrl: upgradeItunesPoster(rawPoster),
      };
    })
    .filter((m) => Boolean(m.id));
}

async function fetchImdbSuggestions(query: string): Promise<ImdbSuggestItem[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  try {
    const res = await fetch(
      `https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(q)}.json`,
      {
        headers: { Accept: "application/json", "User-Agent": "MoriApp/4.9" },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as { d?: ImdbSuggestItem[] };
    return (json.d ?? []).filter(
      (item) =>
        item.id?.startsWith("tt") &&
        (!item.qid || item.qid === "movie" || item.qid === "feature" || item.qid === "tvMovie")
    );
  } catch {
    return [];
  }
}

async function fetchItunesSearch(term: string): Promise<ItunesMovieRaw[]> {
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(
        term
      )}&media=movie&entity=movie&limit=20`,
      {
        headers: { Accept: "application/json", "User-Agent": "MoriApp/4.9" },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as { results?: ItunesMovieRaw[] };
    return json.results ?? [];
  } catch {
    return [];
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action") || "search";
  const tmdbKey = process.env.TMDB_API_KEY;

  try {
    if (action === "search") {
      const q = (searchParams.get("q") || "").trim();
      const genre = (searchParams.get("genre") || "").trim();
      const hasGenre = Boolean(genre && genre.toLowerCase() !== "all");

      if (tmdbKey) {
        const endpoint = q
          ? `${TMDB_API}/search/movie?api_key=${tmdbKey}&query=${encodeURIComponent(
              q
            )}&include_adult=false`
          : `${TMDB_API}/trending/movie/week?api_key=${tmdbKey}`;

        const res = await fetch(endpoint, {
          signal: AbortSignal.timeout(6000),
          next: { revalidate: 300 },
        });
        if (res.ok) {
          const json = (await res.json()) as {
            results?: Array<{
              id: number;
              title: string;
              poster_path?: string | null;
              release_date?: string;
              vote_average?: number;
            }>;
          };
          const results = (json.results ?? []).slice(0, 20).map((m) => ({
            id: String(m.id),
            title: m.title,
            year: m.release_date ? m.release_date.slice(0, 4) : null,
            rating: m.vote_average ? m.vote_average.toFixed(1) : null,
            genre: "Movie",
            posterUrl: m.poster_path ? `${TMDB_IMG}${m.poster_path}` : "",
          }));
          return NextResponse.json({ results, source: "tmdb" });
        }
      }

      // Zero-API-key initial catalog via Apple Top Movies RSS
      if (!q) {
        let topMovies: MovieSummaryItem[] = [];
        try {
          topMovies = await fetchAppleTopMovies();
        } catch {
          // Fallback to iTunes Search if RSS fails
        }

        if (hasGenre) {
          const filtered = topMovies.filter((m) => genreMatches(m.genre, genre));
          if (filtered.length >= 6) {
            return NextResponse.json({ results: filtered, source: "apple-rss" });
          }
          const [itunesGenre, imdbGenre] = await Promise.all([
            fetchItunesSearch(`${genre} movie`),
            fetchImdbSuggestions(genre),
          ]);
          const mappedImdb: MovieSummaryItem[] = imdbGenre.map((item) => ({
            id: item.id,
            title: item.l || "Untitled Movie",
            year: item.y ? String(item.y) : null,
            rating: "IMDb",
            genre,
            posterUrl: item.i?.imageUrl || "",
          }));
          const merged = [
            ...filtered,
            ...itunesGenre.map(mapItunesSummary),
            ...mappedImdb,
          ].filter(
            (item, idx, arr) =>
              arr.findIndex(
                (x) => normalizeTitleKey(x.title) === normalizeTitleKey(item.title)
              ) === idx
          );
          return NextResponse.json({ results: merged.slice(0, 20), source: "rss+imdb" });
        }

        if (topMovies.length > 0) {
          return NextResponse.json({ results: topMovies, source: "apple-rss" });
        }

        const imdbPopular = (await fetchImdbSuggestions("2025")).map((item) => ({
          id: item.id,
          title: item.l || "Untitled Movie",
          year: item.y ? String(item.y) : null,
          rating: "IMDb",
          genre: "Movie",
          posterUrl: item.i?.imageUrl || "",
        }));
        return NextResponse.json({ results: imdbPopular, source: "imdb" });
      }

      // Fuzzy / Typo-tolerant search: IMDb Suggestion + iTunes Search in parallel
      const [imdbItems, itunesRaw] = await Promise.all([
        fetchImdbSuggestions(q),
        fetchItunesSearch(q),
      ]);

      const merged: MovieSummaryItem[] = [];
      const seen = new Set<string>();

      for (const m of itunesRaw) {
        const mapped = mapItunesSummary(m);
        if (hasGenre && !genreMatches(mapped.genre, genre)) continue;
        const key = normalizeTitleKey(mapped.title);
        if (key && !seen.has(key)) {
          seen.add(key);
          merged.push(mapped);
        }
      }

      for (const item of imdbItems) {
        const title = item.l || "";
        const key = normalizeTitleKey(title);
        if (!title || seen.has(key)) continue;
        seen.add(key);
        merged.push({
          id: item.id,
          title,
          year: item.y ? String(item.y) : null,
          rating: "IMDb",
          genre: hasGenre ? genre : "Movie",
          posterUrl: item.i?.imageUrl || "",
        });
      }

      return NextResponse.json({ results: merged.slice(0, 24), source: "itunes+imdb" });
    }

    if (action === "detail") {
      const id = (searchParams.get("id") || "").trim();
      if (!id) {
        return NextResponse.json({ error: "Missing movie id." }, { status: 400 });
      }

      if (tmdbKey && !id.startsWith("tt")) {
        const res = await fetch(
          `${TMDB_API}/movie/${id}?api_key=${tmdbKey}&append_to_response=credits,videos`,
          { signal: AbortSignal.timeout(6000), next: { revalidate: 300 } }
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
            poster_path?: string | null;
            genres?: Array<{ name: string }>;
            credits?: {
              cast?: Array<{
                id: number;
                name: string;
                character?: string;
                profile_path?: string | null;
              }>;
              crew?: Array<{ name: string; job: string }>;
            };
            videos?: {
              results?: Array<{ key: string; site: string; type: string }>;
            };
          };

          const director =
            m.credits?.crew?.find((c) => c.job === "Director")?.name || "Unknown";
          const year = m.release_date ? m.release_date.slice(0, 4) : null;

          let trailerYoutubeId =
            m.videos?.results?.find(
              (v) => v.site === "YouTube" && v.type === "Trailer"
            )?.key ??
            m.videos?.results?.find((v) => v.site === "YouTube")?.key ??
            null;

          if (!trailerYoutubeId) {
            try {
              const search = await yts(`${m.title} ${year || ""} official trailer`);
              trailerYoutubeId = search.videos?.[0]?.videoId ?? null;
            } catch {
              // Non-fatal
            }
          }

          return NextResponse.json({
            movie: {
              id: String(m.id),
              title: m.title,
              subtitle: m.tagline || null,
              year,
              rating: m.vote_average ? m.vote_average.toFixed(1) : null,
              runtime: m.runtime ? `${m.runtime} min` : null,
              genres: (m.genres ?? []).map((g) => g.name),
              director,
              synopsis: m.overview || "Tidak ada sinopsis.",
              posterUrl: m.poster_path ? `${TMDB_IMG}${m.poster_path}` : "",
              cast: (m.credits?.cast ?? []).slice(0, 10).map((c) => ({
                id: c.id,
                name: c.name,
                character: c.character || "",
                imageUrl: c.profile_path ? `${TMDB_IMG}${c.profile_path}` : "",
              })),
              trailerYoutubeId,
            },
          });
        }
      }

      // IMDb ID detail (from fuzzy suggestion results like "tt15398776")
      if (id.startsWith("tt")) {
        const imdbMatches = await fetchImdbSuggestions(id);
        const imdbItem = imdbMatches.find((x) => x.id === id) ?? imdbMatches[0];
        if (!imdbItem || !imdbItem.l) {
          return NextResponse.json({ error: "Film tidak ditemukan." }, { status: 404 });
        }

        const title = imdbItem.l;
        const year = imdbItem.y ? String(imdbItem.y) : null;
        const [itunesMatches, ytRes] = await Promise.all([
          fetchItunesSearch(`${title} ${year || ""}`),
          yts(`${title} ${year || ""} official trailer`).catch(() => null),
        ]);
        const itunesHit = itunesMatches.find(
          (m) =>
            m.trackName &&
            normalizeTitleKey(m.trackName) === normalizeTitleKey(title)
        ) ?? itunesMatches[0];

        const castList = (imdbItem.s || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .map((name, idx) => ({
            id: idx + 1,
            name,
            character: "Cast",
            imageUrl: "",
          }));

        return NextResponse.json({
          movie: {
            id,
            title,
            subtitle: itunesHit?.primaryGenreName || "IMDb Movie",
            year,
            rating: itunesHit?.contentAdvisoryRating || "IMDb",
            runtime: formatMinutes(itunesHit?.trackTimeMillis),
            genres: itunesHit?.primaryGenreName ? [itunesHit.primaryGenreName] : ["Movie"],
            director: itunesHit?.artistName || "Unknown",
            synopsis:
              itunesHit?.longDescription ||
              itunesHit?.shortDescription ||
              `Film ${title}${year ? ` (${year})` : ""}${
                imdbItem.s ? ` dibintangi oleh ${imdbItem.s}.` : "."
              }`,
            posterUrl:
              imdbItem.i?.imageUrl || upgradeItunesPoster(itunesHit?.artworkUrl100),
            cast: castList,
            trailerYoutubeId: ytRes?.videos?.[0]?.videoId ?? null,
          },
        });
      }

      // Numeric iTunes Lookup + yt-search official trailer
      const lookupRes = await fetch(
        `https://itunes.apple.com/lookup?id=${encodeURIComponent(id)}`,
        { signal: AbortSignal.timeout(6000), next: { revalidate: 300 } }
      );
      if (!lookupRes.ok) {
        throw new Error(`Movie lookup returned HTTP ${lookupRes.status}`);
      }
      const lookupJson = (await lookupRes.json()) as {
        results?: ItunesMovieRaw[];
      };
      const item = lookupJson.results?.[0];
      if (!item) {
        return NextResponse.json({ error: "Film tidak ditemukan." }, { status: 404 });
      }

      const year = item.releaseDate ? item.releaseDate.slice(0, 4) : null;
      const title = item.trackName || "Untitled Movie";

      let trailerYoutubeId: string | null = null;
      try {
        const search = await yts(`${title} ${year || ""} official trailer`);
        trailerYoutubeId = search.videos?.[0]?.videoId ?? null;
      } catch {
        // Non-fatal
      }

      return NextResponse.json({
        movie: {
          id: String(item.trackId),
          title,
          subtitle: item.primaryGenreName || null,
          year,
          rating: item.contentAdvisoryRating || null,
          runtime: formatMinutes(item.trackTimeMillis),
          genres: item.primaryGenreName ? [item.primaryGenreName] : [],
          director: item.artistName || "Unknown",
          synopsis:
            item.longDescription ||
            item.shortDescription ||
            "Tidak ada deskripsi.",
          posterUrl: upgradeItunesPoster(item.artworkUrl100),
          cast: [],
          trailerYoutubeId,
        },
      });
    }

    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data Film." },
      { status: 500 }
    );
  }
}
