import { unstable_cache } from "next/cache";
import { getWeekStart, normalizeHotness, normalizeTrend, type ExploreGame } from "@/lib/bggExplore";

export const EXPLORE_CATEGORIES = ["hotness", "bestsellers", "mostPlayed"] as const;
export type ExploreCategory = (typeof EXPLORE_CATEGORIES)[number];

export type ExplorePage = {
  items: ExploreGame[];
  nextOffset: number | null;
  hasMore: boolean;
};

export type ExploreData = Record<ExploreCategory, ExplorePage>;

type ExploreSource = Record<ExploreCategory, ExploreGame[]>;

const PAGE_SIZE = 12;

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

const getExploreSource = unstable_cache(
  async (): Promise<ExploreSource> => {
    const [hotness, bestsellers, mostPlayed] = await Promise.allSettled([
      fetchJson("https://api.geekdo.com/api/hotness?nosession=1&geeksite=boardgame&objecttype=thing&showcount=50").then(normalizeHotness),
      fetchTrend("ownership"),
      fetchTrend("plays"),
    ]);

    return {
      hotness: hotness.status === "fulfilled" ? hotness.value : [],
      bestsellers: bestsellers.status === "fulfilled" ? bestsellers.value : [],
      mostPlayed: mostPlayed.status === "fulfilled" ? mostPlayed.value : [],
    };
  },
  ["bgg-explore-v2"],
  { revalidate: 21600 },
);

const toPage = (items: ExploreGame[], offset: number): ExplorePage => {
  const hasMore = offset + PAGE_SIZE < items.length;
  return {
    items: items.slice(offset, offset + PAGE_SIZE),
    nextOffset: hasMore ? offset + PAGE_SIZE : null,
    hasMore,
  };
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const source = await getExploreSource();
  const rawOffset = Number(searchParams.get("offset") ?? 0);
  const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0;
  const requested = searchParams.get("category");

  if (requested && EXPLORE_CATEGORIES.some((category) => category === requested)) {
    return Response.json(toPage(source[requested as ExploreCategory], offset));
  }

  return Response.json({
    hotness: toPage(source.hotness, offset),
    bestsellers: toPage(source.bestsellers, offset),
    mostPlayed: toPage(source.mostPlayed, offset),
  });
}
