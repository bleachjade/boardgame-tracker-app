import { unstable_cache } from "next/cache";
import { getWeekStart, normalizeHotness, normalizeTrend, type ExploreGame } from "@/lib/bggExplore";

export type ExploreData = {
  hotness: ExploreGame[];
  bestsellers: ExploreGame[];
  mostPlayed: ExploreGame[];
};

const fetchJson = async (url: string): Promise<unknown> => {
  const res = await fetch(url, { cache: "no-store", headers: { "User-Agent": "Mozilla/5.0 boardgame-tracker" } });
  if (!res.ok) throw new Error(`BGG request failed: ${res.status}`);
  return res.json();
};

const fetchTrend = async (endpoint: "ownership" | "plays"): Promise<ExploreGame[]> => {
  for (const offset of [7, 14, 21]) {
    const url = `https://api.geekdo.com/api/trends/${endpoint}?nosession=1&interval=week&startDate=${getWeekStart(offset)}`;
    const games = normalizeTrend(await fetchJson(url));
    if (games.length > 0) return games;
  }
  return [];
};

const getExplore = unstable_cache(
  async (): Promise<ExploreData> => {
    const [hotness, bestsellers, mostPlayed] = await Promise.allSettled([
      fetchJson("https://api.geekdo.com/api/hotness?nosession=1&geeksite=boardgame&objecttype=thing&showcount=12").then(normalizeHotness),
      fetchTrend("ownership"),
      fetchTrend("plays"),
    ]);

    return {
      hotness: hotness.status === "fulfilled" ? hotness.value : [],
      bestsellers: bestsellers.status === "fulfilled" ? bestsellers.value : [],
      mostPlayed: mostPlayed.status === "fulfilled" ? mostPlayed.value : [],
    };
  },
  ["bgg-explore-v1"],
  { revalidate: 21600 },
);

export async function GET() {
  return Response.json(await getExplore());
}
