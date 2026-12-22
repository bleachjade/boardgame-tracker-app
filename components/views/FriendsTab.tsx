"use client";

import { useState, useEffect } from "react";
import { collection, query, where, getDocs, getDocsFromServer, updateDoc, doc, arrayUnion, arrayRemove, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuthGroup } from "@/components/AuthGroupProvider";
import { Users, UserPlus, Heart, Search, HeartHandshake, Unlink, UserMinus, Sparkles, QrCode, ScanLine } from "lucide-react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { ProfileQrModal } from "@/components/modals/ProfileQrModal";
import { ScanQrModal } from "@/components/modals/ScanQrModal";
import { useConfirm } from "@/components/ConfirmDialog";
import { getWinningPlayers } from "@/lib/plays";
import type { QueryDocumentSnapshot } from "firebase/firestore";

type FriendProfile = {
  uid: string;
  nickname: string;
  email?: string;
  isCouple?: boolean;
  partnerId?: string | null;
  friendsList?: string[];
  isPartner?: boolean;
};

type FriendGame = {
  id: string;
  bggId?: string;
  name: string;
  image?: string;
  minPlayers?: string;
  maxPlayers?: string;
  playTime?: string;
  weight?: string;
  isExpansion?: boolean;
};

type PlayRecord = {
  id: string;
  userId?: string;
  loggedBy?: string;
  memoryPhoto?: string;
  playedAt?: { toDate?: () => Date; seconds?: number };
  players?: { name?: string; score?: number | string; rawExpression?: string }[];
  playMode?: "score" | "winner" | "coop";
  isCoop?: boolean;
  lowestWins?: boolean;
};

export function FriendsTab() {
  const { user } = useAuthGroup();
  const { t, i18n } = useTranslation();
  const { confirm, confirmDialog } = useConfirm();

  const [friendEmail, setFriendEmail] = useState("");
  const [partnerEmail, setPartnerEmail] = useState("");
  const [showQrModal, setShowQrModal] = useState(false);
  const [showScanModal, setShowScanModal] = useState(false);

  const [currentUserProfile, setCurrentUserProfile] = useState<FriendProfile | null>(null);
  const [partnerProfile, setPartnerProfile] = useState<FriendProfile | null>(null);
  const [friendsProfiles, setFriendsProfiles] = useState<FriendProfile[]>([]);
  const [loadingFriends, setLoadingFriends] = useState(true);

  const [selectedFriend, setSelectedFriend] = useState<FriendProfile | null>(null);
  const [selectedGame, setSelectedGame] = useState<FriendGame | null>(null);
  const [friendGames, setFriendGames] = useState<FriendGame[]>([]);
  const [gameHistory, setGameHistory] = useState<PlayRecord[]>([]);
  const [loadingGames, setLoadingGames] = useState(false);
  const [loadingGameHistory, setLoadingGameHistory] = useState(false);
const [searchQuery, setSearchQuery] = useState("");

  // Render-phase resets keyed on the current selection (no setState inside effects).
  const partnerId = currentUserProfile?.isCouple ? currentUserProfile?.partnerId ?? null : null;
  const [prevPartnerId, setPrevPartnerId] = useState<string | null>(null);
  if (partnerId !== prevPartnerId) {
    setPrevPartnerId(partnerId);
    setPartnerProfile(null);
  }

  const friendKey = selectedFriend?.uid ?? null;
  const [prevFriendKey, setPrevFriendKey] = useState<string | null>(null);
  if (friendKey !== prevFriendKey) {
    setPrevFriendKey(friendKey);
    setFriendGames([]);
    setLoadingGames(friendKey !== null);
  }

  // Bumped on every "View Shelf" click so the same friend's shelf reloads from scratch.
  const [shelfTick, setShelfTick] = useState(0);
  const [prevShelfTick, setPrevShelfTick] = useState(0);
  if (shelfTick !== prevShelfTick) {
    setPrevShelfTick(shelfTick);
    if (friendKey !== null) {
      setFriendGames([]);
      setLoadingGames(true);
    }
  }

  const historyKey = selectedFriend && selectedGame ? `${selectedFriend.uid}::${selectedGame.bggId}` : null;
  const [prevHistoryKey, setPrevHistoryKey] = useState<string | null>(null);
  if (historyKey !== prevHistoryKey) {
    setPrevHistoryKey(historyKey);
    setGameHistory([]);
    setLoadingGameHistory(historyKey !== null);
  }

  useEffect(() => {
    if (!user) return;
    const userRef = doc(db, "users", user.uid);
    const unsub = onSnapshot(userRef, async (profileSnap) => {
      if (!profileSnap.exists()) {
        setLoadingFriends(false);
        return;
      }
      const data = profileSnap.data() as FriendProfile;
      setCurrentUserProfile(data);

      const followedUids = data.friendsList || [];
      if (followedUids.length === 0) {
        setFriendsProfiles([]);
        setLoadingFriends(false);
        return;
      }
      const q = query(collection(db, "users"), where("uid", "in", followedUids));
      const res = await getDocs(q);
      setFriendsProfiles(res.docs.map(d => d.data() as FriendProfile));
      setLoadingFriends(false);
    });
    return () => unsub();
  }, [user]);

useEffect(() => {
    if (!partnerId) return;
    const partnerRef = doc(db, "users", partnerId);
    const unsubPartner = onSnapshot(partnerRef, (snap) => {
      if (snap.exists()) setPartnerProfile(snap.data() as FriendProfile);
    });
    return () => unsubPartner();
  }, [partnerId]);

useEffect(() => {
    if (!selectedFriend) return;

    const targetUids = [selectedFriend.uid];
    if (selectedFriend.isCouple && selectedFriend.partnerId) {
      targetUids.push(selectedFriend.partnerId);
    }

    const q = query(collection(db, "userGames"), where("userId", "in", targetUids));
    let cancelled = false;

    const applyDocs = (docs: QueryDocumentSnapshot[]) => {
      if (!cancelled) setFriendGames(docs.map(d => ({ id: d.id, ...d.data() } as unknown as FriendGame)));
    };

    const unsub = onSnapshot(
      q,
      (snap) => {
        applyDocs(snap.docs);
        if (!cancelled) setLoadingGames(false);
      },
      (error) => {
        console.error("Failed to load friend's library:", error);
        if (!cancelled) {
          setFriendGames([]);
          setLoadingGames(false);
        }
      }
    );

    // Always pull a fresh server copy every time the shelf is opened.
    getDocsFromServer(q)
      .then((snap) => applyDocs(snap.docs))
      .catch((error) => console.error("Failed to refresh friend's library:", error))
      .finally(() => { if (!cancelled) setLoadingGames(false); });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [selectedFriend, shelfTick]);

useEffect(() => {
    if (!selectedFriend || !selectedGame) return;

    const q = query(
      collection(db, "gamePlays"),
      where("userId", "==", selectedFriend.uid),
      where("bggId", "==", selectedGame.bggId)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const history = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as PlayRecord))
          .sort((a, b) => (b.playedAt?.seconds || 0) - (a.playedAt?.seconds || 0));
        setGameHistory(history);
        setLoadingGameHistory(false);
      },
      (error) => {
        console.error("Failed to load game history:", error);
        setGameHistory([]);
        setLoadingGameHistory(false);
      }
    );

    return () => unsub();
  }, [selectedFriend, selectedGame]);

  const clearSelection = () => {
    setSelectedFriend(null);
    setSelectedGame(null);
    setGameHistory([]);
    setSearchQuery("");
  };

  const openFriend = (friend: FriendProfile) => {
    setSelectedFriend(friend);
    setSelectedGame(null);
    setGameHistory([]);
    setSearchQuery("");
    setShelfTick((n) => n + 1);
  };

  const openGame = (game: FriendGame) => {
    setSelectedGame(game);
    setGameHistory([]);
  };

  const closeGame = () => {
    setSelectedGame(null);
    setGameHistory([]);
  };

  const handleLinkPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !partnerEmail.trim()) return;

    try {
      const q = query(collection(db, "users"), where("email", "==", partnerEmail.trim().toLowerCase()));
      const snap = await getDocs(q);

      if (snap.empty) return toast.error(t('friends.noMatch'));

      const partnerDoc = snap.docs[0];
      const partnerData = partnerDoc.data();

      if (partnerData.uid === user.uid) return toast.error(t('friends.noSelf'));
      if (partnerData.isCouple && partnerData.partnerId !== user.uid) return toast.error(t('friends.alreadyLinked'));

      await updateDoc(doc(db, "users", user.uid), { isCouple: true, partnerId: partnerData.uid });

      try {
        await updateDoc(doc(db, "users", partnerData.uid), { isCouple: true, partnerId: user.uid });
      } catch {}

      toast.success(t('friends.linkSuccess'));
      setPartnerEmail("");
    } catch {
      toast.error(t('friends.linkFail'));
    }
  };

  const handleUnlinkPartner = async () => {
    const confirmed = await confirm({ message: t('friends.unlinkConfirm'), danger: true, confirmLabel: t('friends.unlink') });
    if (!confirmed) return;
    try {
      const pId = currentUserProfile?.partnerId;
      await updateDoc(doc(db, "users", user!.uid), { isCouple: false, partnerId: null });
      if (pId) await updateDoc(doc(db, "users", pId), { isCouple: false, partnerId: null });
      toast.success(t('friends.unlinkSuccess'));
    } catch {
      toast.error(t('friends.unlinkFail'));
    }
  };

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !friendEmail.trim()) return;

    try {
      const q = query(collection(db, "users"), where("email", "==", friendEmail.trim().toLowerCase()));
      const snap = await getDocs(q);

      if (snap.empty) return toast.error(t('friends.addNoFind'));
      const targetUserDoc = snap.docs[0].data();
      if (targetUserDoc.uid === user.uid) return toast.error(t('friends.addNoSelf'));

      // Mutual friendship: both users see each other's shelves immediately.
      await Promise.all([
        updateDoc(doc(db, "users", user.uid), { friendsList: arrayUnion(targetUserDoc.uid) }),
        updateDoc(doc(db, "users", targetUserDoc.uid), { friendsList: arrayUnion(user.uid) }),
      ]);
      toast.success(t('friends.added', { name: targetUserDoc.nickname }));
      setFriendEmail("");
    } catch {
      toast.error(t('friends.addFail'));
    }
  };

  const handleRemoveFriend = async (friendUid: string, friendName: string) => {
    if (!user) return;
    const confirmed = await confirm({ message: t('friends.removeConfirm', { name: friendName }), danger: true, confirmLabel: t('friends.removeFriend') });
    if (!confirmed) return;
    try {
      await Promise.all([
        updateDoc(doc(db, "users", user.uid), { friendsList: arrayRemove(friendUid) }),
        updateDoc(doc(db, "users", friendUid), { friendsList: arrayRemove(user.uid) }),
      ]);
      toast.success(t('friends.removed', { name: friendName }));
      if (selectedFriend?.uid === friendUid) clearSelection();
    } catch {
      toast.error(t('friends.removeFail'));
    }
  };

  if (loadingFriends || !currentUserProfile) {
    return (
      <div className="space-y-6 md:space-y-8 px-1 sm:px-0" aria-busy="true" aria-label={t('common.loading')}>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-4 animate-pulse">
              <div className="h-5 w-40 rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-3 w-56 rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-20 w-full rounded-xl bg-slate-200 dark:bg-slate-700" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 flex items-center gap-3 animate-pulse">
              <div className="h-12 w-12 rounded-full bg-slate-200 dark:bg-slate-700 shrink-0" />
              <div className="flex-1 space-y-2 min-w-0">
                <div className="h-4 w-24 rounded bg-slate-200 dark:bg-slate-700" />
                <div className="h-3 w-32 rounded bg-slate-200 dark:bg-slate-700" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const filteredGames = friendGames.filter(g => g.name.toLowerCase().includes(searchQuery.toLowerCase()));

  // Partner shows up as a special entry so its combined shelf stays reachable
  const roster = [
    ...(partnerProfile ? [{ ...partnerProfile, isPartner: true }] : []),
    ...friendsProfiles.filter(f => f.uid !== partnerProfile?.uid),
  ];

  return (
    <div className="space-y-6 md:space-y-8 animate-in fade-in duration-300 px-1 sm:px-0">
{!selectedFriend && (
        <>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-rose-50 dark:bg-rose-950/20 rounded-2xl shadow-sm border border-rose-200 dark:border-rose-900/50 p-5 space-y-4">
            <div>
              <h3 className="text-sm font-black text-rose-900 dark:text-rose-400 flex items-center gap-2">
                <HeartHandshake className="text-rose-500 shrink-0" size={18} /> {t('friends.coupleTitle')}
              </h3>
              <p className="text-xs font-medium text-rose-700 dark:text-rose-300/70 mt-0.5">{t('friends.coupleDesc')}</p>
            </div>

            {currentUserProfile?.isCouple ? (
              <div className="bg-white dark:bg-slate-800 border-2 border-rose-300 dark:border-rose-800 rounded-xl p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between shadow-sm relative overflow-hidden">
                <div className="flex items-center gap-3 relative z-10 min-w-0">
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-rose-400 to-rose-600 flex items-center justify-center shadow-sm shrink-0">
                    <Sparkles className="text-white" size={20} />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-xs font-bold text-rose-500 dark:text-rose-400 uppercase tracking-wider mb-0.5">{t('friends.linkedPartner')}</span>
                    <span className="block text-base font-black text-slate-900 dark:text-white truncate">
                      {partnerProfile ? partnerProfile.nickname : t('common.loading')}
                    </span>
                    <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                      {partnerProfile ? partnerProfile.email : "..."}
                    </span>
                  </div>
                </div>
                <button onClick={handleUnlinkPartner} className="self-end sm:self-auto p-2.5 bg-rose-100 hover:bg-rose-200 dark:bg-rose-900/40 dark:hover:bg-rose-900/70 text-rose-600 dark:text-rose-400 rounded-lg transition relative z-10 shadow-xs shrink-0">
                  <Unlink size={16} />
                </button>
              </div>
            ) : (
              <form onSubmit={handleLinkPartner} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email" required placeholder={t('friends.partnerEmail')}
                  value={partnerEmail} onChange={(e) => setPartnerEmail(e.target.value)}
                  className="flex-1 min-w-0 border border-rose-200 dark:border-rose-900/50 bg-white dark:bg-slate-900 p-2.5 text-sm rounded-xl outline-none focus:ring-2 focus:ring-rose-500 text-slate-900 dark:text-white font-medium"
                />
                <button type="submit" className="px-4 py-2.5 bg-rose-500 text-white font-bold text-sm rounded-xl hover:bg-rose-600 transition shadow-xs flex items-center justify-center gap-1.5 shrink-0">
                  {t('friends.linkBtn')}
                </button>
              </form>
            )}
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-5 space-y-4">
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <UserPlus className="text-indigo-600 dark:text-indigo-400" size={18} /> {t('friends.followTitle')}
              </h3>
              <p className="text-xs font-medium text-slate-400 mt-0.5">{t('friends.followDesc')}</p>
            </div>
            <form onSubmit={handleAddFriend} className="flex flex-col sm:flex-row gap-2">
              <input
                type="email" required placeholder="friend@email.com"
                value={friendEmail} onChange={(e) => setFriendEmail(e.target.value)}
                className="flex-1 min-w-0 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-2.5 text-sm rounded-xl outline-none focus:ring-2 focus:ring-indigo-600 text-slate-900 dark:text-white font-medium"
              />
              <button type="submit" className="px-5 py-2.5 bg-indigo-600 text-white font-bold text-sm rounded-xl hover:bg-indigo-700 transition shadow-xs flex items-center justify-center gap-1.5 shrink-0">
                {t('friends.followBtn')}
              </button>
            </form>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button type="button" onClick={() => setShowQrModal(true)} className="w-full px-4 py-2.5 text-xs font-bold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-800 rounded-xl hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition flex items-center justify-center gap-1.5">
                <QrCode size={16} /> {t('friends.myQr')}
              </button>
              <button type="button" onClick={() => setShowScanModal(true)} className="w-full px-4 py-2.5 text-xs font-bold bg-indigo-600 text-white border border-indigo-600 rounded-xl hover:bg-indigo-700 transition flex items-center justify-center gap-1.5 shadow-xs">
                <ScanLine size={16} /> {t('friends.scanQr')}
              </button>
            </div>
          </div>
        </div>

        {/* MY GAMING CIRCLE ROSTER */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-5 space-y-4">
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="text-indigo-600 dark:text-indigo-400" size={18} /> {t('friends.myCircle', { count: roster.length })}
            </h3>
            <p className="text-xs font-medium text-slate-400 mt-0.5">{t('friends.browseHint')}</p>
          </div>

          {roster.length === 0 ? (
            <div className="text-center py-8 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-slate-400 text-sm font-medium">
              {t('friends.emptyCircle')}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {roster.map((friend) => (
                <div key={friend.uid} className="group/card flex flex-col gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-white dark:hover:bg-slate-800 transition sm:flex-row sm:items-center">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-sm shrink-0 ${friend.isPartner ? "bg-rose-100 text-rose-600 dark:bg-rose-900/50 dark:text-rose-400" : "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300"}`}>
                      {(friend.nickname || "?").charAt(0).toUpperCase()}
                    </div>

                    <button type="button" onClick={() => openFriend(friend)} className="flex-1 min-w-0 text-left focus:outline-none focus:ring-2 focus:ring-indigo-600 rounded-lg">
                      <span className="block font-bold text-sm text-slate-900 dark:text-white truncate">{friend.nickname}</span>
                      <span className="block text-[11px] font-medium text-slate-400 truncate">
                        {friend.isPartner ? t('friends.coupledShelf') : friend.email || t('friends.viewShelf')}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                    {friend.isPartner ? (
                      <button type="button" onClick={() => openFriend(friend)} className="flex-1 sm:flex-none px-3 py-1.5 text-xs font-bold bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-900 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-900/50 transition shrink-0">
                        {t('friends.viewShelf')}
                      </button>
                    ) : (
                      <>
                        <button type="button" onClick={() => openFriend(friend)} className="flex-1 sm:flex-none px-3 py-1.5 text-xs font-bold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-800 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition shrink-0">
                          {t('friends.viewShelf')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveFriend(friend.uid, friend.nickname)}
                          title={t('friends.removeFriend')}
                          className="p-2 rounded-lg text-slate-300 dark:text-slate-600 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 transition shrink-0 sm:opacity-0 sm:group-hover/card:opacity-100"
                        >
                          <UserMinus size={16} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        </>
      )}

      {selectedFriend && !selectedGame && (
        <div className="space-y-5 animate-in slide-in-from-right duration-300">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xs">
            <div className="min-w-0">
              <button onClick={clearSelection} className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline mb-1 block">{t('friends.returnRoster')}</button>
              <h3 className="text-base font-black text-slate-900 dark:text-white truncate flex items-center gap-2">
                {t('friends.browsing', { name: selectedFriend.nickname })}
                {selectedFriend.isCouple && <span className="shrink-0 flex items-center"><Heart size={14} className="text-rose-500 fill-rose-500" /></span>}
              </h3>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input type="text" placeholder={t('friends.searchFriend')} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full pl-9 pr-4 py-2 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs rounded-xl outline-none focus:ring-2 focus:ring-indigo-600 text-slate-900 dark:text-white font-medium" />
            </div>
          </div>

          {loadingGames ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4" aria-busy="true">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="bg-white dark:bg-slate-800 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 animate-pulse">
                  <div className="aspect-square w-full bg-slate-200 dark:bg-slate-700" />
                  <div className="p-3 space-y-2">
                    <div className="h-3 w-3/4 rounded bg-slate-200 dark:bg-slate-700" />
                    <div className="h-2.5 w-1/2 rounded bg-slate-200 dark:bg-slate-700" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredGames.length === 0 ? (
            <div className="text-center py-12 bg-white dark:bg-slate-800 border rounded-2xl text-slate-400 text-sm font-medium">{t('friends.noMatching')}</div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {filteredGames.map((game) => (
                <button key={game.id} type="button" onClick={() => openGame(game)} className="bg-white dark:bg-slate-800 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-xs flex flex-col justify-between group text-left focus:outline-none focus:ring-2 focus:ring-indigo-600">
                  <div className="relative aspect-square w-full bg-slate-100 dark:bg-slate-900 border-b dark:border-slate-700/50 overflow-hidden">
                    {game.image ? (
                      <img src={`/api/media?url=${encodeURIComponent(game.image)}`} alt={game.name} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" />
                    ) : <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs font-bold text-center p-4">No Image</div>}
                  </div>
                  <div className="p-3 bg-white dark:bg-slate-800 space-y-1 flex-1 flex flex-col justify-between">
                    <div className="min-w-0">
                      <span className="font-black text-slate-900 dark:text-white text-xs block truncate" title={game.name}>{game.name}</span>
                      <span className="text-[10px] font-semibold text-slate-400 block truncate mt-0.5">👤 {game.minPlayers}-{game.maxPlayers} | ⏱️ {game.playTime}</span>
                    </div>
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-700/50 flex justify-between items-center text-[9px] font-bold text-slate-400">
                      <span>{t('friends.weight')}: {game.weight || "N/A"}</span>
                      {game.isExpansion && <span className="text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded">{t('friends.expansion')}</span>}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {selectedFriend && selectedGame && (
        <div className="space-y-5 animate-in slide-in-from-right duration-300">
          <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <button onClick={closeGame} className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline mb-1 block">← {t('friends.backToShelf', { name: selectedFriend.nickname })}</button>
                <h3 className="text-base font-black text-slate-900 dark:text-white truncate">{selectedGame.name}</h3>
              </div>
              <div className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-900 px-3 py-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>{selectedFriend.nickname}</span>
              </div>
            </div>
          </div>

          {loadingGameHistory ? (
            <div className="space-y-4" aria-busy="true">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 space-y-3 animate-pulse">
                  <div className="flex justify-between">
                    <div className="h-3 w-28 rounded bg-slate-200 dark:bg-slate-700" />
                    <div className="h-3 w-20 rounded bg-slate-200 dark:bg-slate-700" />
                  </div>
                  <div className="h-10 w-full rounded-lg bg-slate-200 dark:bg-slate-700" />
                  <div className="h-10 w-full rounded-lg bg-slate-200 dark:bg-slate-700" />
                </div>
              ))}
            </div>
          ) : gameHistory.length === 0 ? (
            <div className="text-center py-12 bg-white dark:bg-slate-800 border rounded-2xl text-slate-400 text-sm font-medium">{t('friends.noLoggedPlays')}</div>
          ) : (
            <div className="space-y-4">
              {gameHistory.map((record) => {
                const players = Array.isArray(record.players) ? record.players : [];
                const winners = getWinningPlayers(record);
                const sortedPlayers = [...players].sort((a, b) => {
                  const aWin = winners.includes(a) ? 0 : 1;
                  const bWin = winners.includes(b) ? 0 : 1;
                  if (aWin !== bWin) return aWin - bWin;
                  return record.lowestWins ? Number(a.score || 0) - Number(b.score || 0) : Number(b.score || 0) - Number(a.score || 0);
                });
                const canViewPhoto = record.userId === user?.uid || selectedFriend.uid === user?.uid;

                return (
                  <div key={record.id} className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 shadow-xs space-y-3">
                    <div className="flex justify-between items-center text-xs text-slate-500 dark:text-slate-400 font-bold border-b dark:border-slate-700 pb-2 border-slate-100">
                      <span className="flex items-center gap-1"><span>📅</span> {record.playedAt?.toDate ? new Date(record.playedAt.toDate()).toLocaleDateString(i18n.language) : t('gameDetails.justNow')}</span>
                      <span>{record.loggedBy || selectedFriend.nickname}</span>
                    </div>

                    <div className="space-y-1.5">
                      {sortedPlayers.map((p, index: number) => (
                        <div key={`${record.id}-${index}`} className="flex justify-between items-center text-sm font-semibold">
                          <span className="text-slate-700 dark:text-slate-200 flex items-center gap-1.5">{winners.includes(p) && <span>🏆</span>} {p.name}</span>
                          <div className="text-right">
                            <span className="font-black text-slate-900 dark:text-white">{p.score} {t('scores.pts')}</span>
                            {p.rawExpression && p.rawExpression !== String(p.score) && <span className="block text-[10px] text-slate-500 dark:text-slate-400 font-normal">({p.rawExpression})</span>}
                          </div>
                        </div>
                      ))}
                    </div>

                    {record.memoryPhoto && canViewPhoto ? (
                      <div className="mt-3 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900/50">
                        <img src={record.memoryPhoto} alt={t('scores.memoryPhoto')} className="w-full max-h-64 object-contain" />
                      </div>
                    ) : record.memoryPhoto ? (
                      <div className="mt-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 p-3 text-xs font-medium text-slate-500 dark:text-slate-400">
                        {t('scores.photoHidden')}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {showQrModal && currentUserProfile && (
        <ProfileQrModal
          profile={{ uid: currentUserProfile.uid, nickname: currentUserProfile.nickname, email: currentUserProfile.email }}
          onClose={() => setShowQrModal(false)}
        />
      )}
      {showScanModal && <ScanQrModal onClose={() => setShowScanModal(false)} />}
      {confirmDialog}
    </div>
  );
}
