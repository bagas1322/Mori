export type CobaltService = "youtube" | "instagram" | "spotify";

export interface CobaltPickerItem {
  type?: "photo" | "video" | "gif";
  url: string;
  thumb?: string;
}

export interface CobaltResult {
  status: "tunnel" | "redirect" | "picker";
  url?: string;
  filename?: string;
  picker?: CobaltPickerItem[];
}

interface CobaltInstanceEntry {
  api?: string;
  api_online?: boolean;
  auth?: boolean;
  services?: Record<string, boolean>;
}

let cachedInstances: { list: CobaltInstanceEntry[]; expiresAt: number } | null =
  null;

async function getHealthyCobaltInstances(
  requiredService: CobaltService
): Promise<Array<{ url: string; apiKey?: string }>> {
  const candidates: Array<{ url: string; apiKey?: string }> = [];

  if (process.env.COBALT_API_URL) {
    candidates.push({
      url: process.env.COBALT_API_URL,
      apiKey: process.env.COBALT_API_KEY,
    });
  }

  const now = Date.now();
  if (!cachedInstances || now >= cachedInstances.expiresAt) {
    try {
      const res = await fetch("https://instances.cobalt.best/api/instances.json", {
        headers: { Accept: "application/json", "User-Agent": "Mori-Downloader/3.2" },
        signal: AbortSignal.timeout(6000),
        cache: "no-store",
      });
      if (res.ok) {
        const list = (await res.json()) as CobaltInstanceEntry[];
        cachedInstances = {
          list: Array.isArray(list) ? list : [],
          expiresAt: now + 15 * 60 * 1000,
        };
      }
    } catch {
      // Keep stale cache if directory is temporarily unreachable.
    }
  }

  const pool = (cachedInstances?.list ?? []).filter(
    (inst) =>
      inst.api_online === true &&
      inst.auth === false &&
      inst.services?.[requiredService] === true &&
      Boolean(inst.api)
  );

  // Shuffle healthy instances to distribute load (up to 5 in parallel)
  const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, 5);
  for (const inst of shuffled) {
    if (!inst.api) continue;
    const normalized = inst.api.startsWith("http")
      ? inst.api
      : `https://${inst.api}/`;
    candidates.push({ url: normalized });
  }

  return candidates;
}

export async function queryCommunityCobalt(
  payload: Record<string, unknown>,
  requiredService: CobaltService
): Promise<CobaltResult | null> {
  const instances = await getHealthyCobaltInstances(requiredService);
  if (instances.length === 0) return null;

  try {
    return await Promise.any(
      instances.map(async (inst): Promise<CobaltResult> => {
        const headers: Record<string, string> = {
          Accept: "application/json",
          "Content-Type": "application/json",
          "User-Agent": "Mori-Downloader/4.7",
        };
        if (inst.apiKey) {
          headers.Authorization = `Api-Key ${inst.apiKey}`;
        }

        const res = await fetch(inst.url, {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(5500),
          cache: "no-store",
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const data = (await res.json()) as {
          status?: "tunnel" | "redirect" | "picker" | "error";
          url?: string;
          filename?: string;
          picker?: CobaltPickerItem[];
        };

        if (
          data.status === "picker" &&
          Array.isArray(data.picker) &&
          data.picker.length > 0
        ) {
          return {
            status: "picker",
            picker: data.picker,
          };
        }

        if ((data.status === "tunnel" || data.status === "redirect") && data.url) {
          return {
            status: data.status,
            url: data.url,
            filename: data.filename,
          };
        }

        throw new Error("Empty Cobalt response");
      })
    );
  } catch {
    return null;
  }
}
