import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuthGroup } from "@/components/AuthGroupProvider";
import { ExploreGameModal } from "@/components/modals/ExploreGameModal";
import { Check, Compass, Flame, Loader2, Plus, RefreshCw, TrendingUp, Trophy, type LucideIcon } from "lucide-react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import type { ExploreGame } from "@/lib/bggExplore";
import type { Game } from "@/lib/types";

type Category = "hotness" | "bestsellers" | "mostPlayed";

type ExplorePage = {
  items: ExploreGame[];
  nextOffset: number | null;
  hasMore: boolean;
};

type ExploreData = Record<Category, ExplorePage>;

function ExploreSection({ page, title, subtitle, icon: Icon, loadingMore, onLoadMore, children }: {
  page: ExplorePage | undefined;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  loadingMore: boolean;
  onLoadMore: () => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = scrollerRef.current;
    const sentinel = sentinelRef.current;
    if (!root || !sentinel || !page?.hasMore || loadingMore) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) onLoadMore(); },
      { root, rootMargin: "0px 240px 0px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [page?.hasMore, loadingMore, onLoadMore]);

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400">
          <Icon size={18} />
        </span>
        <div>
          <h3 className="font-black text-slate-900 dark:text-white">{title}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
        </div>
      </div>
      {page && page.items.length > 0 ? (
        <div ref={scrollerRef} className="flex gap-3 overflow-x-auto pb-3 snap-x">
          {children}
          <div ref={sentinelRef} className="w-1 shrink-0" aria-hidden="true" />
          {loadingMore && (
            <div className="w-36 sm:w-40 shrink-0 flex items-center justify-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
              <Loader2 size={16} className="animate-spin" /> {t("explore.loadingMore")}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-600 p-6 text-center text-sm font-semibold text-slate-500 dark:text-slate-400">
          {t("explore.noGames")}
        </div>
      )}
    </section>
  );
}

export function ExploreTab({ userGames }: { userGames: Game[] }) {
  const { user, userNickname } = useAuthGroup();
  const { t } = useTranslation();

  const [data, setData] = useState<ExploreData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [loadingMore, setLoadingMore] = useState<Record<Category, boolean>>({ hotness: false, bestsellers: false, mostPlayed: false });
  const [addingId, setAddingId] = useState<string | null>(null);
  const [selected, setSelected] = useState<ExploreGame | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function loadExplore() {
      setLoading(true);
      setError(false);
      try {
        const res = await fetch("/api/explore");
        if (!res.ok) throw new Error("Explore unavailable");
        const json = (await res.json()) as ExploreData;
        if (!cancelled) setData(json);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadExplore();
    return () => { cancelled = true; };
  }, [reload]);

  const ownedIds = new Set(userGames.map((g) => g.bggId));

  const loadMore = useCallback(async (key: Category) => {
    const current = data?.[key];
    if (!current?.hasMore || current.nextOffset === null || loadingMore[key]) return;
    setLoadingMore((prev) => ({ ...prev, [key]: true }));
    try {
      const res = await fetch(`/api/explore?category=${key}&offset=${current.nextOffset}`);
      if (!res.ok) throw new Error("Load failed");
      const next = (await res.json()) as ExplorePage;
      setData((prev) => {
        if (!prev) return prev;
        const seen = new Set(prev[key].items.map((game) => game.id));
        const items = [...prev[key].items, ...next.items.filter((game) => !seen.has(game.id))];
        return { ...prev, [key]: { items, nextOffset: next.nextOffset, hasMore: next.hasMore } };
      });
    } catch {
      toast.error(t("explore.loadFailed"));
    } finally {
      setLoadingMore((prev) => ({ ...prev, [key]: false }));
    }
  }, [data, loadingMore, t]);

  const handleAdd = async (game: ExploreGame) => {
    if (!user) return;
    setAddingId(game.id);
    try {
      await addDoc(collection(db, "userGames"), {
        userId: user.uid,
        ownerNickname: userNickname,
        bggId: game.id,
        name: game.name,
        image: game.image,
        year: game.year,
        minPlayers: "",
        maxPlayers: "",
        playTime: "",
        categories: [],
        mechanics: [],
        isExpansion: false,
        groupIds: [],
        addedAt: serverTimestamp(),
      });
      toast.success(t("recommendations.added"));
      setData((prev) => prev ? {
        hotness: { ...prev.hotness, items: prev.hotness.items.filter((g) => g.id !== game.id) },
        bestsellers: { ...prev.bestsellers, items: prev.bestsellers.items.filter((g) => g.id !== game.id) },
        mostPlayed: { ...prev.mostPlayed, items: prev.mostPlayed.items.filter((g) => g.id !== game.id) },
      } : prev);
    } catch {
      toast.error(t("recommendations.failed"));
    } finally {
      setAddingId(null);
    }
  };

  const sections: { key: Category; title: string; subtitle: string; icon: LucideIcon }[] = [
    { key: "hotness", title: t("explore.hotness"), subtitle: t("explore.hotnessDesc"), icon: Flame },
    { key: "bestsellers", title: t("explore.bestsellers"), subtitle: t("explore.bestsellersDesc"), icon: TrendingUp },
    { key: "mostPlayed", title: t("explore.mostPlayed"), subtitle: t("explore.mostPlayedDesc"), icon: Trophy },
  ];

  if (loading) return (
    <div className="space-y-7" aria-busy="true" aria-label={t("common.loading")}>
      <div className="h-32 md:h-40 rounded-2xl bg-slate-200 dark:bg-slate-700 animate-pulse" />
      {[0, 1, 2].map((section) => (
        <div key={section} className="space-y-3">
          <div className="h-6 w-40 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
          <div className="flex gap-3 overflow-hidden">
            {[0, 1, 2, 3, 4].map((card) => (
              <div key={card} className="w-36 sm:w-40 shrink-0 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden animate-pulse">
                <div className="aspect-square bg-slate-200 dark:bg-slate-700" />
                <div className="p-2.5 space-y-2">
                  <div className="h-4 w-3/4 rounded bg-slate-200 dark:bg-slate-700" />
                  <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-700" />
                  <div className="h-8 rounded-lg bg-slate-200 dark:bg-slate-700" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  if (error && !data) return (
    <div className="bg-white dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-600 rounded-2xl p-10 text-center">
      <Compass size={36} className="mx-auto mb-3 text-indigo-400 dark:text-indigo-500" />
      <p className="font-bold text-slate-600 dark:text-slate-300 mb-4">{t("recommendations.unavailable")}</p>
      <button onClick={() => setReload((n) => n + 1)} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold text-sm hover:bg-indigo-700">
        <RefreshCw size={15} /> {t("explore.retry")}
      </button>
    </div>
  );

  return (
    <div className="space-y-7">
      <div className="bg-gradient-to-r from-indigo-600 to-blue-500 rounded-2xl p-6 md:p-8 text-white shadow-lg relative overflow-hidden">
        <Compass size={120} className="absolute -right-6 -top-6 text-white/10" />
        <h2 className="text-2xl font-black mb-2 relative z-10">{t("explore.title")}</h2>
        <p className="text-indigo-100 font-medium max-w-xl relative z-10">{t("explore.subtitle")}</p>
      </div>

      {sections.map(({ key, title, subtitle, icon }) => (
        <ExploreSection
          key={key}
          page={data?.[key]}
          title={title}
          subtitle={subtitle}
          icon={icon}
          loadingMore={loadingMore[key]}
          onLoadMore={() => loadMore(key)}
        >
          {data?.[key].items.map((game) => {
            const owned = ownedIds.has(game.id);
            return (
              <article
                key={game.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelected(game)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelected(game);
                  }
                }}
                className="w-36 sm:w-40 shrink-0 snap-start bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden hover:shadow-md transition-shadow flex flex-col cursor-pointer"
              >
                <div className="relative aspect-square bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700">
                  {game.image ? (
                    <Image src={game.image} alt={game.name} fill sizes="160px" className="object-cover" unoptimized loading="lazy" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-400 font-bold text-xs">{t("search.noImage")}</div>
                  )}
                  <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md bg-slate-900/75 text-white text-[10px] font-black">#{game.rank}</span>
                </div>
                <div className="p-2.5 flex-1 flex flex-col gap-2">
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white leading-tight line-clamp-2 min-h-[36px]">{game.name}</h4>
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <span>{game.year || t("search.unknownYear")}</span>
                    {game.delta !== null && (
                      <span className={game.delta > 0 ? "text-emerald-500" : "text-rose-500"}>
                        {game.delta > 0 ? `+${game.delta}` : game.delta}
                      </span>
                    )}
                  </div>
                  {game.description && <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">{game.description}</p>}
                  <button
                    onClick={(event) => { event.stopPropagation(); handleAdd(game); }}
                    disabled={owned || addingId === game.id}
                    className="mt-auto w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-400 font-bold text-xs border border-indigo-100 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition disabled:opacity-60"
                  >
                    {owned ? <Check size={14} /> : addingId === game.id ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                    {owned ? t("explore.inLibrary") : t("recommendations.addToLib")}
                  </button>
                </div>
              </article>
            );
          })}
        </ExploreSection>
      ))}

      {selected && (
        <ExploreGameModal
          game={selected}
          owned={ownedIds.has(selected.id)}
          adding={addingId === selected.id}
          onAdd={(game) => { handleAdd(game); setSelected(null); }}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
