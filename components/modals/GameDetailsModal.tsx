import { useState, useEffect } from "react";
import { collection, query, where, onSnapshot, doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Info, X, Layers, History, Calendar, Trophy, PiggyBank, Edit3, Check, Languages, BookOpen, ChevronLeft, ChevronRight, Maximize2, CheckCircle, XCircle, Users } from "lucide-react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { useAuthGroup } from "@/components/AuthGroupProvider";
import { useModalClose } from "@/lib/useModalClose";
import { BoardGame3DModel } from "@/components/BoardGame3DModel";
import { BggRatingHex } from "@/components/BggRatingHex";
import { WeightGauge, weightMeta } from "@/components/WeightGauge";
import { htmlToPlainText } from "@/lib/html";
import { dedupePlays, getWinningPlayers, isCoopPlay } from "@/lib/plays";

export function GameDetailsModal({ game, onClose }: { game: any; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { user, userProfile } = useAuthGroup();
  const canEdit = game.userId === user?.uid || Boolean(userProfile?.isCouple && game.userId === userProfile.partnerId);

  const [liveData, setLiveData] = useState<any>(game);
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<any[]>([]);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // ROI Tracker State
  const [isEditingPrice, setIsEditingPrice] = useState(false);
  const [price, setPrice] = useState(game.pricePaid ? String(game.pricePaid) : "");

  // THAI DESCRIPTION WORKAROUND STATE
  const [isEditingThaiDesc, setIsEditingThaiDesc] = useState(false);
  const [thaiDescInput, setThaiDescInput] = useState(game.description_th || "");
  const [useThai, setUseThai] = useState(!!game.description_th);

  // Escape closes the fullscreen viewer first, then the details modal
  const { overlayProps, panelProps } = useModalClose(isFullscreen ? () => undefined : onClose, { enabled: !isFullscreen });

  useEffect(() => {
    async function fetchFullDetails() {
      try {
        const res = await fetch(`/api/bgg?ids=${game.bggId}`);
        const data = await res.json();
        if (data && data.length > 0) {
          setLiveData({ ...game, ...data[0] });

          // Persist stats the card grid can't fetch on its own.
          if (canEdit) {
            const patch: Record<string, string> = {};
            if (data[0].rating && !(Number.parseFloat(game.rating || "") > 0)) patch.rating = String(data[0].rating);
            if (data[0].weight && !(Number.parseFloat(game.weight || "") > 0)) patch.weight = String(data[0].weight);
            if (Object.keys(patch).length > 0) {
              await updateDoc(doc(db, "userGames", game.id), patch).catch(() => {});
            }
          }
        }
      } catch { /* fallback keeps whatever detail we already have */ } finally { setLoading(false); }
    }
    fetchFullDetails();
  }, [game, canEdit]);

  // Gallery hidden for now: BGG's community image API is retired, so only the cover is shown.
  const carouselImages = liveData.image ? [liveData.image] : [];

  const safeImageIndex = carouselImages.length > 0 ? activeImageIndex % carouselImages.length : 0;

  useEffect(() => {
    if (!isFullscreen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsFullscreen(false);
      } else if (event.key === 'ArrowLeft' && carouselImages.length > 1) {
        setActiveImageIndex((i) => (i - 1 + carouselImages.length) % carouselImages.length);
      } else if (event.key === 'ArrowRight' && carouselImages.length > 1) {
        setActiveImageIndex((i) => (i + 1) % carouselImages.length);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isFullscreen, carouselImages.length]);

  useEffect(() => {
    // FIX: Removed orderBy() to prevent Firebase Composite Index errors on fresh loads!
    const q = query(collection(db, "gamePlays"), where("bggId", "==", game.bggId));

    // Only this household/couple sees its own match history, not every user's plays
    const visibleUids = new Set<string>();
    if (user) visibleUids.add(user.uid);
    if (userProfile?.isCouple && userProfile?.partnerId) visibleUids.add(userProfile.partnerId);

    const unsub = onSnapshot(q, (snap) => {
      const fetchedHistory = dedupePlays(
        snap.docs
          .map(doc => ({ id: doc.id, ...doc.data() }))
          .filter((record: any) => visibleUids.has(record.userId))
      );

      // Sort client-side instead of relying on the Firestore server
      fetchedHistory.sort((a: any, b: any) => (b.playedAt?.seconds || 0) - (a.playedAt?.seconds || 0));

      setHistory(fetchedHistory);
    }, (error) => {
      console.error("Failed to load match history:", error);
      setHistory([]);
    });

    return () => unsub();
  }, [game.bggId, user, userProfile]);

  const handleSavePrice = async () => {
    try {
      const numPrice = parseFloat(price);
      if (isNaN(numPrice)) return;
      await updateDoc(doc(db, "userGames", game.id), { pricePaid: numPrice });
      setLiveData((prev: any) => ({ ...prev, pricePaid: numPrice }));
      setIsEditingPrice(false);
      toast.success(t('gameDetails.costUpdated'));
    } catch { toast.error(t('gameDetails.costFailed')); }
  };

  const handleSaveThaiDesc = async () => {
    try {
      await updateDoc(doc(db, "userGames", game.id), { description_th: thaiDescInput.trim() });
      setLiveData((prev: any) => ({ ...prev, description_th: thaiDescInput.trim() }));
      setIsEditingThaiDesc(false);
      if (thaiDescInput.trim()) setUseThai(true);
      toast.success(t('gameDetails.thaiUpdated'));
    } catch { toast.error(t('gameDetails.thaiFailed')); }
  };

  const timeDisplay = liveData.minPlayTime !== liveData.maxPlayTime ? `${liveData.minPlayTime}–${liveData.maxPlayTime}` : liveData.playTime;
  const ratingValue = Number.parseFloat(liveData.rating || "");
  const hasRating = Number.isFinite(ratingValue) && ratingValue > 0;
  const weight = weightMeta(liveData.weight);
  const slugifiedName = liveData.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');

  const playsCount = history.length;
  const costPerPlay = liveData.pricePaid ? (liveData.pricePaid / Math.max(playsCount, 1)).toFixed(2) : "0.00";
  const dimensions = liveData.dimensions;
  const hasDimensions = dimensions?.width > 0 && dimensions?.length > 0 && dimensions?.depth > 0;

  return (
    <div {...overlayProps} className="fixed inset-0 bg-slate-900/80 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in zoom-in duration-300">
      <div {...panelProps} className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="p-4 border-b dark:border-slate-700 flex justify-between items-center bg-slate-50 dark:bg-slate-900/50 shrink-0">
          <h2 className="font-black text-slate-900 dark:text-white text-xl flex items-center gap-2"><Info className="text-indigo-600 dark:text-indigo-400" /> {t('gameDetails.title')}</h2>
          <button onClick={onClose} aria-label={t('common.close')}><X size={24} className="text-slate-500 hover:text-slate-900 dark:hover:text-white" /></button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-8 custom-scrollbar">
          <div className="flex flex-col md:flex-row gap-6">
            <div className="w-full md:w-56 shrink-0">
              <div className="relative w-full h-64 md:h-80 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                {carouselImages.length > 0 ? (
                  <>
                    <img
                      src={`/api/media?url=${encodeURIComponent(carouselImages[safeImageIndex] || carouselImages[0])}`}
                      alt={liveData.name}
                      className="w-full h-full object-contain"
                    />
                    <button
                      type="button"
                      aria-label={t('gameDetails.viewFullscreen')}
                      title={t('gameDetails.viewFullscreen')}
                      onClick={() => setIsFullscreen(true)}
                      className="absolute inset-0 cursor-zoom-in group/fullscreen"
                    >
                      <span className="absolute top-2 left-2 p-1.5 rounded-full bg-black/50 text-white opacity-70 group-hover/fullscreen:opacity-100 transition-opacity">
                        <Maximize2 size={14} />
                      </span>
                    </button>
                  </>
                ) : loading ? (
                  <div className="w-full h-full bg-slate-200 dark:bg-slate-700 animate-pulse" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400 font-bold">{t('gameDetails.noImage')}</div>
                )}

                {carouselImages.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label={t('gameDetails.previousImage')}
                      onClick={() => setActiveImageIndex((i) => (i - 1 + carouselImages.length) % carouselImages.length)}
                      className="absolute left-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors"
                    >
                      <ChevronLeft size={18} />
                    </button>
                    <button
                      type="button"
                      aria-label={t('gameDetails.nextImage')}
                      onClick={() => setActiveImageIndex((i) => (i + 1) % carouselImages.length)}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors"
                    >
                      <ChevronRight size={18} />
                    </button>
                    <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/60 text-white text-[10px] font-bold">
                      {safeImageIndex + 1}/{carouselImages.length}
                    </span>
                    <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1">
                      {carouselImages.map((img, idx) => (
                        <button
                          key={img}
                          type="button"
                          aria-label={t('gameDetails.showImage', { number: idx + 1 })}
                          onClick={() => setActiveImageIndex(idx)}
                          className={`h-1.5 rounded-full transition-all ${idx === safeImageIndex ? 'bg-white w-3' : 'bg-white/50 w-1.5'}`}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>

            </div>

            <div className="flex-1 flex flex-col justify-center space-y-4">
              <div>
                <h3 className="text-3xl font-black text-slate-900 dark:text-white mb-1 leading-tight">
                  {liveData.name} <span className="text-slate-400 font-medium text-2xl">({liveData.year || 'N/A'})</span>
                </h3>

                <div className="flex flex-wrap items-center gap-2 mb-1">
                  {loading ? (
                    <span className="inline-flex items-center gap-1.5" aria-hidden="true">
                      <span className="h-9 w-10 bg-slate-200 dark:bg-slate-700 animate-pulse" style={{ clipPath: "polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)" }} />
                      <span className="h-3 w-14 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                    </span>
                  ) : hasRating ? (
                    <span className="inline-flex items-center gap-1.5 text-sm font-black text-slate-700 dark:text-slate-300">
                      <BggRatingHex rating={ratingValue} size="md" />
                      <span className="text-[10px] font-bold uppercase tracking-wide opacity-70">{t('gameDetails.bggOutOf10')}</span>
                    </span>
                  ) : null}
                  {loading ? (
                    <span className="h-6 w-24 rounded-full bg-slate-200 dark:bg-slate-700 animate-pulse" aria-hidden="true" />
                  ) : liveData.rank ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-1 rounded-full border border-indigo-200 dark:border-indigo-800">
                      {t('gameDetails.bggRank', { rank: liveData.rank })}
                    </span>
                  ) : null}
                  {weight && (
                    <span
                      role="img"
                      aria-label={`${t('gameDetails.weight')}: ${weight.value.toFixed(2)} (${weight.level})`}
                      title={`${t('gameDetails.weight')}: ${weight.value.toFixed(2)} (${weight.level})`}
                      className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full border bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 ${weight.color}`}
                    >
                      <WeightGauge weight={weight.value} />
                      {weight.value.toFixed(2)} <span className="opacity-60">·</span> {weight.level}
                    </span>
                  )}
                </div>

                <div className="mt-3 min-h-[28px] flex flex-wrap gap-1.5">
                  {loading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <span key={i} className="h-6 w-16 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" aria-hidden="true" />
                    ))
                  ) : (
                    liveData.mechanics && liveData.mechanics.length > 0 && (
                      liveData.mechanics.map((m: string) => (
                        <span
                          key={m}
                          className="px-2 py-1 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded text-xs font-bold border border-slate-200 dark:border-slate-600"
                        >
                          {m}
                        </span>
                      ))
                    )
                  )}
                </div>
              </div>

              <div className="bg-[#0f1115] text-white rounded-xl p-4 md:p-5 grid grid-cols-2 divide-x divide-slate-800 border border-slate-800 shadow-inner w-full">
                <div className="flex flex-col justify-center pr-4">
                  <span className="text-lg md:text-xl font-black">{liveData.minPlayers}–{liveData.maxPlayers} {t('gameDetails.players')}</span>
                  <span className="text-xs text-slate-400 font-medium border-b border-dotted border-slate-600 inline-block w-fit pb-[2px] mt-1">{t('gameDetails.community')}: {liveData.minPlayers}–{liveData.maxPlayers} — {t('gameDetails.best')}: {loading ? <span className="inline-block h-3 w-8 align-middle rounded bg-slate-600 dark:bg-slate-500 animate-pulse" aria-hidden="true" /> : (liveData.bestPlayers || '?')}</span>
                </div>
                <div className="flex flex-col justify-center pl-4 md:px-4">
                  <span className="text-lg md:text-xl font-black">{timeDisplay} {t('gameDetails.min')}</span>
                  <span className="text-xs text-slate-400 font-medium mt-1">{t('gameDetails.playingTime')}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <a href={`https://boardgamegeek.com/boardgame/${game.bggId}/${slugifiedName}/sleeves`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-50 dark:bg-indigo-900/30 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-400 font-bold text-sm rounded-lg border border-indigo-200 dark:border-indigo-800 transition">
                  <Layers size={16} /> {t('gameDetails.sleeveGuide')}
                </a>

                {(canEdit || liveData.pricePaid) && (
                  <div className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 font-bold text-sm rounded-lg border border-emerald-200 dark:border-emerald-800">
                    <PiggyBank size={16} />
                    {isEditingPrice ? (
                      <div className="flex items-center gap-1">
                        ฿<input type="number" value={price} onChange={e => setPrice(e.target.value)} placeholder="0.00" className="w-16 bg-transparent border-b border-emerald-300 dark:border-emerald-700 outline-none px-1" autoFocus />
                        <button onClick={handleSavePrice} aria-label={t('common.save')} className="hover:text-emerald-900 dark:hover:text-white p-1"><Check size={14} /></button>
                      </div>
                    ) : (
                      <div className={`flex items-center gap-1 group ${canEdit ? "cursor-pointer" : ""}`} onClick={() => { if (canEdit) setIsEditingPrice(true); }}>
                        {liveData.pricePaid ? (
                          <span>{t('gameDetails.roi')}: <strong className="text-emerald-900 dark:text-emerald-200">฿{costPerPlay}</strong> {t('gameDetails.perPlay')}</span>
                        ) : (
                          <span>{t('gameDetails.setCost')}</span>
                        )}
                        {canEdit && <Edit3 size={12} className="opacity-0 group-hover:opacity-100 transition-opacity" />}
                      </div>
                    )}
                  </div>
                )}
              </div>

            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-4">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-sm font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">{t('gameDetails.pubDesc')}</h4>

                {liveData.description_th && (
                  <div className="flex gap-1 bg-slate-100 dark:bg-slate-700 p-0.5 rounded-lg text-xs font-bold shadow-inner">
                    <button onClick={() => setUseThai(false)} className={`px-2 py-1 rounded-md transition-colors ${!useThai ? "bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm" : "text-slate-400"}`}>EN</button>
                    <button onClick={() => setUseThai(true)} className={`px-2 py-1 rounded-md transition-colors ${useThai ? "bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm" : "text-slate-400"}`}>TH</button>
                  </div>
                )}
              </div>

              {loading ? (
                <div className="space-y-2 py-2" aria-busy="true">
                  <div className="h-3 w-full rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                  <div className="h-3 w-11/12 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                  <div className="h-3 w-10/12 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                  <div className="h-3 w-9/12 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                </div>
              ) : isEditingThaiDesc ? (
                <div className="space-y-3 bg-slate-50 dark:bg-slate-900/40 p-4 border rounded-xl border-slate-200 dark:border-slate-700">
                  <textarea
                    value={thaiDescInput}
                    onChange={e => setThaiDescInput(e.target.value)}
                    placeholder={t('gameDetails.thaiPlaceholder')}
                    rows={6}
                    className="w-full text-sm font-medium bg-transparent border-none focus:ring-0 text-slate-800 dark:text-white resize-none outline-none"
                  />
                  <div className="flex justify-end gap-2 border-t pt-2 dark:border-slate-700">
                    <button onClick={() => setIsEditingThaiDesc(false)} className="px-3 py-1 text-xs font-bold text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg">{t('common.cancel')}</button>
                    <button onClick={handleSaveThaiDesc} className="px-3 py-1 text-xs font-bold bg-indigo-600 text-white rounded-lg flex items-center gap-1 shadow-sm hover:bg-indigo-700"><Check size={12} /> {t('gameDetails.saveTrans')}</button>
                  </div>
                </div>
              ) : (
                <div className="relative group/desc">
                {canEdit && (
                  <button onClick={() => setIsEditingThaiDesc(true)} className="absolute -top-1 right-0 p-1.5 bg-slate-100 hover:bg-indigo-50 dark:bg-slate-700 dark:hover:bg-indigo-900/50 text-slate-500 hover:text-indigo-600 dark:text-slate-400 rounded-lg border border-slate-200 dark:border-slate-600 opacity-100 md:opacity-0 md:group-hover/desc:opacity-100 transition-all flex items-center gap-1 text-xs font-bold z-10">
                    <Languages size={14} /> {liveData.description_th ? t('gameDetails.editTrans') : t('gameDetails.addThai')}
                  </button>
                )}

                  {useThai && liveData.description_th ? (
                    <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium whitespace-pre-line bg-slate-50/50 dark:bg-slate-900/20 p-4 rounded-xl border border-slate-100 dark:border-slate-800 shadow-inner">
                      {liveData.description_th}
                    </div>
                  ) : (
                    <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                      {htmlToPlainText(liveData.description) || t('gameDetails.noDescription')}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <h4 className="text-sm font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-3 flex items-center gap-2"><History size={16} /> {t('gameDetails.matchHistory', { count: history.length })}</h4>
              <div className="space-y-3">
                {history.length === 0 ? (
                  <div className="text-center py-6 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-100 dark:border-slate-700 text-slate-500 dark:text-slate-400 font-medium text-sm">{t('gameDetails.noHistory')}</div>
                ) : (
                  history.map((record) => {
                    const playersInPlay = Array.isArray(record.players) ? record.players : [];
                    const winners = getWinningPlayers(record);
                    const sortedPlayers = [...playersInPlay].sort((a: any, b: any) => {
                      const aWin = winners.includes(a) ? 0 : 1;
                      const bWin = winners.includes(b) ? 0 : 1;
                      if (aWin !== bWin) return aWin - bWin;
                      return record.lowestWins ? Number(a.score || 0) - Number(b.score || 0) : Number(b.score || 0) - Number(a.score || 0);
                    });
                    return (
                      <div key={record.id} className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm space-y-3">
                        <div className="flex justify-between items-center text-xs text-slate-500 dark:text-slate-400 font-bold border-b dark:border-slate-700 pb-2 border-slate-100">
                          <span className="flex items-center gap-1"><Calendar size={14} /> {record.playedAt?.toDate() ? new Date(record.playedAt.toDate()).toLocaleDateString(i18n.language) : t('gameDetails.justNow')}</span>
                          <span>{t('gameDetails.loggedBy', { name: record.loggedBy || t('scores.friend') })}</span>
                        </div>
                        {isCoopPlay(record) ? (
                          <>
                            <div className="text-center py-1 border-b dark:border-slate-700 border-slate-100">
                              {record.coopResult === "win" ? (
                                <span className="text-emerald-600 dark:text-emerald-400 font-black flex items-center justify-center gap-1.5"><CheckCircle size={16}/> {t('scores.coopVictory')}</span>
                              ) : (
                                <span className="text-red-600 dark:text-red-400 font-black flex items-center justify-center gap-1.5"><XCircle size={16}/> {t('scores.coopDefeat')}</span>
                              )}
                            </div>
                            <div className="text-sm font-medium text-slate-600 dark:text-slate-300 flex items-center gap-2 flex-wrap">
                              <Users size={14} /> {playersInPlay.map((p: any) => p.name).join(", ")}
                            </div>
                          </>
                        ) : (
                          <div className="space-y-1.5">
                            {sortedPlayers.map((p: any, pIdx: number) => (
                              <div key={pIdx} className="flex justify-between items-center text-sm font-semibold">
                                <span className="text-slate-700 dark:text-slate-200 flex items-center gap-1.5">{winners.includes(p) && <Trophy className="text-amber-500 shrink-0" size={14} />} {p.name}</span>
                                <div className="text-right">
                                  <span className="font-black text-slate-900 dark:text-white">{p.score} {t('gameDetails.pts')}</span>
                                  {p.rawExpression && p.rawExpression !== String(p.score) && <span className="block text-[10px] text-slate-400 dark:text-slate-500 font-normal">({p.rawExpression})</span>}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {hasDimensions && (
            <BoardGame3DModel dimensions={dimensions} image={liveData.image} name={liveData.name} />
          )}

          <div className="md:col-span-2 border-t border-slate-200 dark:border-slate-700 pt-6">
            <h4 className="text-sm font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
              <BookOpen size={16} className="text-indigo-500" />
              {t('gameDetails.rulesAndVideos')}
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-700 rounded-xl p-4 flex flex-col justify-between hover:border-indigo-400 transition shadow-xs">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-400 px-2 py-0.5 rounded-md">
                    {t('gameDetails.englishGuide')}
                  </span>
                  <h5 className="font-bold text-base text-slate-900 dark:text-white mt-2">
                    {t('gameDetails.bggVideoHub')}
                  </h5>
                  <p className="text-xs text-slate-500 mt-1">
                    {t('gameDetails.bggVideoDesc')}
                  </p>
                </div>
                <a
                  href={`https://boardgamegeek.com/boardgame/${game.bggId}/${slugifiedName}/videos/all`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 w-full py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl border border-slate-200 dark:border-slate-600 text-center transition block shadow-2xs"
                >
                  {t('gameDetails.openBggVideos')}
                </a>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-700 rounded-xl p-4 flex flex-col justify-between hover:border-rose-400 transition shadow-xs">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-400 px-2 py-0.5 rounded-md">
                    {t('gameDetails.thaiGuide')}
                  </span>
                  <h5 className="font-bold text-base text-slate-900 dark:text-white mt-2">
                    {t('gameDetails.youtubeSearch')}
                  </h5>
                  <p className="text-xs text-slate-500 mt-1">
                    {t('gameDetails.youtubeDesc')}
                  </p>
                </div>
                <a
                  href={`https://www.youtube.com/results?search_query=${encodeURIComponent(game.name + " วิธีเล่น")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 w-full py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl border border-slate-200 dark:border-slate-600 text-center transition block shadow-2xs"
                >
                  {t('gameDetails.openYoutube')}
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>

      {isFullscreen && carouselImages.length > 0 && (
        <div
          className="fixed inset-0 z-[60] bg-black/95 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsFullscreen(false)}
        >
          <button
            type="button"
            aria-label={t('common.close')}
            onClick={(e) => { e.stopPropagation(); setIsFullscreen(false); }}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
          >
            <X size={28} />
          </button>

          <img
            src={`/api/media?url=${encodeURIComponent(carouselImages[safeImageIndex] || carouselImages[0])}`}
            alt={liveData.name}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-full object-contain select-none rounded-lg shadow-2xl"
          />

          {carouselImages.length > 1 && (
            <>
              <button
                type="button"
                aria-label={t('gameDetails.previousImage')}
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveImageIndex((i) => (i - 1 + carouselImages.length) % carouselImages.length);
                }}
                className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
              >
                <ChevronLeft size={28} />
              </button>
              <button
                type="button"
                aria-label={t('gameDetails.nextImage')}
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveImageIndex((i) => (i + 1) % carouselImages.length);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
              >
                <ChevronRight size={28} />
              </button>
              <span className="absolute bottom-4 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-white/10 text-white text-xs font-bold">
                {safeImageIndex + 1} / {carouselImages.length}
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}