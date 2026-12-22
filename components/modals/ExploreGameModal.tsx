import { useEffect, useState } from "react";
import Image from "next/image";
import { Check, ExternalLink, Info, Loader2, Plus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useModalClose } from "@/lib/useModalClose";
import { htmlToPlainText } from "@/lib/html";
import type { ExploreGame } from "@/lib/bggExplore";

type BggDetail = {
  image?: string;
  year?: string;
  description?: string;
  minPlayers?: string;
  maxPlayers?: string;
  playTime?: string;
  minAge?: string;
  weight?: string;
  rating?: string;
  rank?: string | number;
  categories?: string[];
  mechanics?: string[];
};

export function ExploreGameModal({ game, owned, adding, onAdd, onClose }: {
  game: ExploreGame;
  owned: boolean;
  adding: boolean;
  onAdd: (game: ExploreGame) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { overlayProps, panelProps } = useModalClose(onClose, { backdrop: true });
  const [detail, setDetail] = useState<BggDetail | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/bgg?ids=${encodeURIComponent(game.id)}`)
      .then((res) => (res.ok ? res.json() : Promise.resolve([])))
      .then((data: BggDetail[]) => {
        if (!cancelled && Array.isArray(data) && data.length > 0) setDetail(data[0]);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [game.id]);

  const image = detail?.image || game.image;
  const year = detail?.year || game.year;
  const description = detail?.description || game.description;
  const bggUrl = game.href ? `https://boardgamegeek.com${game.href}` : `https://boardgamegeek.com/boardgame/${game.id}`;
  const stats = [
    { label: t("explore.players"), value: detail?.minPlayers && detail?.maxPlayers ? `${detail.minPlayers}–${detail.maxPlayers}` : "?" },
    { label: t("explore.playTime"), value: detail?.playTime ? `${detail.playTime} ${t("explore.minutes")}` : "?" },
    { label: t("explore.minAge"), value: detail?.minAge || "?" },
    { label: t("explore.weight"), value: detail?.weight && Number(detail.weight) > 0 ? Number(detail.weight).toFixed(2) : "?" },
  ];
  const tags = [
    { label: t("explore.categories"), values: detail?.categories ?? [] },
    { label: t("explore.mechanics"), values: detail?.mechanics ?? [] },
  ];

  return (
    <div {...overlayProps} className="fixed inset-0 bg-slate-900/80 z-[60] flex items-center justify-center p-4 backdrop-blur-sm">
      <div {...panelProps} className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="p-4 border-b dark:border-slate-700 flex justify-between items-center bg-slate-50 dark:bg-slate-900/50 shrink-0">
          <h2 className="font-black text-slate-900 dark:text-white text-lg flex items-center gap-2"><Info className="text-indigo-600 dark:text-indigo-400" /> {t("explore.details")}</h2>
          <button onClick={onClose} aria-label={t("common.cancel")}><X size={22} className="text-slate-500 hover:text-slate-900 dark:hover:text-white" /></button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-5">
          <div className="flex flex-col sm:flex-row gap-5">
            <div className="relative w-full sm:w-44 aspect-square shrink-0 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              {image ? (
                <Image src={`/api/media?url=${encodeURIComponent(image)}`} alt={game.name} fill sizes="176px" className="object-cover" unoptimized />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-400 font-bold text-xs">{t("search.noImage")}</div>
              )}
            </div>
            <div className="flex-1 space-y-3">
              <div>
                <h3 className="text-2xl font-black text-slate-900 dark:text-white leading-tight">{game.name}</h3>
                <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">{year || t("search.unknownYear")}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300">#{game.rank} {t("explore.trend")}</span>
                {game.delta !== null && (
                  <span className={`px-2.5 py-1 rounded-lg text-xs font-bold ${game.delta > 0 ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400" : "bg-rose-50 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400"}`}>
                    {t("explore.trend")} {game.delta > 0 ? `+${game.delta}` : game.delta}
                  </span>
                )}
                {detail?.rating && Number(detail.rating) > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 text-xs font-bold text-indigo-600 dark:text-indigo-400">{t("explore.rating")} {Number(detail.rating).toFixed(2)}</span>
                )}
                {detail?.rank && (
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 text-xs font-bold text-indigo-600 dark:text-indigo-400">{t("explore.rank")} #{detail.rank}</span>
                )}
                {game.appearances !== null && (
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300">{game.appearances}×</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {stats.map(({ label, value }) => (
                  <div key={label} className="rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 p-2.5">
                    <p className="text-[10px] font-black uppercase tracking-wide text-slate-400">{label}</p>
                    <p className="text-sm font-bold text-slate-800 dark:text-white">{value}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {tags.map(({ label, values }) => values.length > 0 && (
            <div key={label}>
              <h4 className="text-xs font-black uppercase tracking-wide text-slate-400 mb-2">{label}</h4>
              <div className="flex flex-wrap gap-1.5">
                {values.map((value) => (
                  <span key={value} className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-600">{value}</span>
                ))}
              </div>
            </div>
          ))}

          <div>
            <h4 className="text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">{t("explore.description")}</h4>
            {description ? (
              <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">{htmlToPlainText(description)}</div>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">{t("explore.noGames")}</p>
            )}
          </div>
        </div>

        <div className="p-4 border-t dark:border-slate-700 flex gap-2 shrink-0">
          <a href={bggUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm hover:bg-slate-200 dark:hover:bg-slate-600">
            <ExternalLink size={16} /> {t("explore.openBgg")}
          </a>
          <button
            onClick={() => onAdd(game)}
            disabled={owned || adding}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-sm hover:bg-indigo-700 disabled:opacity-60"
          >
            {owned ? <Check size={16} /> : adding ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
            {owned ? t("explore.inLibrary") : t("recommendations.addToLib")}
          </button>
        </div>
      </div>
    </div>
  );
}
