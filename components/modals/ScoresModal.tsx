"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { collection, query, where, onSnapshot, getDocs, getDoc, doc, serverTimestamp, writeBatch, deleteDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuthGroup } from "@/components/AuthGroupProvider";
import { Trophy, X, Calculator, History, Calendar, Plus, Users, Image as ImageIcon, CheckCircle, XCircle, Trash2, Mic, MicOff, UserCheck, Circle, Delete, ArrowDownWideNarrow } from "lucide-react";
import { calculateScoreString, togglePlayerRow } from "@/lib/utils";
import { dedupePlays, getWinningPlayers, isCoopPlay } from "@/lib/plays";
import { useConfirm } from "@/components/ConfirmDialog";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import confetti from "canvas-confetti";
import { useModalClose } from "@/lib/useModalClose";
import { Game, GamePlay, PlayerScore } from "@/lib/types";

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
  error?: string;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onstart: () => void;
  onresult: (event: SpeechRecognitionEventLike) => void;
  onerror: (event: SpeechRecognitionEventLike) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

export function ScoresModal({ game, onClose }: { game: Game; onClose: () => void }) {
  const { user, userNickname, userProfile } = useAuthGroup();
  const { t, i18n } = useTranslation();
  const { confirm, confirmDialog } = useConfirm();
  const [activeTab, setActiveTab] = useState<"log" | "history">("log");
  const [history, setHistory] = useState<GamePlay[]>([]);

  const [playMode, setPlayMode] = useState<"score" | "winner" | "coop">("score");
  const [lowestWins, setLowestWins] = useState(false);
  const [winnerIndices, setWinnerIndices] = useState<number[]>([0]);
  const [coopResult, setCoopResult] = useState<"win" | "loss">("win");
  const [teamScore, setTeamScore] = useState("");

  const [memoryPhoto, setMemoryPhoto] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showWinnerBounce, setShowWinnerBounce] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [listeningIdx, setListeningIdx] = useState<number | null>(null);
  const activeRecognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const [players, setPlayers] = useState([{ name: userNickname || "Player 1", scoreInput: "" }]);
  const [friendsList, setFriendsList] = useState<{uid: string, nickname: string}[]>([]);
  const [recentPlayerNames, setRecentPlayerNames] = useState<string[]>([]);
  const [focusedPlayerIdx, setFocusedPlayerIdx] = useState<number | null>(null);
  const [calcIdx, setCalcIdx] = useState<number | null>(null);

  // Escape/close asks before throwing away a half-entered score sheet.
  const hasDraft = players.some((p) => p.scoreInput.trim()) || Boolean(memoryPhoto) || Boolean(teamScore);
  const requestClose = useCallback(async () => {
    if (!hasDraft) return onClose();
    const discard = await confirm({ message: t('scores.discardConfirm'), danger: true, confirmLabel: t('scores.discard') });
    if (discard) onClose();
  }, [hasDraft, onClose, confirm, t]);

  const { panelProps } = useModalClose(calcIdx !== null ? () => setCalcIdx(null) : requestClose);

  // Match history stays inside this household/couple circle — never other users' plays
  const visiblePlayerUids = useCallback(() => {
    const uids = new Set<string>();
    if (user) uids.add(user.uid);
    if (userProfile?.isCouple && userProfile?.partnerId) uids.add(userProfile.partnerId);
    return uids;
  }, [user, userProfile]);

  useEffect(() => {
    // No orderBy here: combining an equality filter with a server-side orderBy
    // requires a Firestore composite index (this silently failed before).
    // We sort client-side instead, scoped to accounts in this household/couple.
    const q = query(collection(db, "gamePlays"), where("bggId", "==", game.bggId));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const visibleUids = visiblePlayerUids();
        const fetched = dedupePlays(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as GamePlay))
            .filter((record: GamePlay) => visibleUids.has(record.userId))
        ).sort((a: GamePlay, b: GamePlay) => (b.playedAt?.seconds || 0) - (a.playedAt?.seconds || 0));
        setHistory(fetched);
      },
      (error) => {
        console.error("Failed to load match history:", error);
        setHistory([]);
      }
    );
    return () => unsub();
  }, [game.bggId, visiblePlayerUids]);

  useEffect(() => {
    if (!user) return;
    const fetchFriendsForAutocomplete = async () => {
      try {
        const userDoc = await getDoc(doc(db, "users", user.uid));
        if (!userDoc.exists()) return;

        const data = userDoc.data();
        const uidsToFetch = data.friendsList || [];
        if (data.isCouple && data.partnerId) uidsToFetch.push(data.partnerId);

        if (uidsToFetch.length > 0) {
          const q = query(collection(db, "users"), where("uid", "in", uidsToFetch));
          const snap = await getDocs(q);
          setFriendsList(snap.docs.map(d => ({ uid: d.data().uid, nickname: d.data().nickname })));
        }
      } catch (err) {
        console.error("Failed to load friend suggestions:", err);
      }
    };
    fetchFriendsForAutocomplete();
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const fetchRecentPlayers = async () => {
      try {
        // Only an equality filter here — no orderBy, so no composite index is required.
        const q = query(collection(db, "gamePlays"), where("userId", "==", user.uid));
        const snap = await getDocs(q);
        const plays = snap.docs
          .map((d) => ({ players: d.data().players || [], ts: d.data().playedAt?.seconds || 0 }))
          .sort((a, b) => b.ts - a.ts)
          .slice(0, 10);
        const names = plays.flatMap((play) => play.players.map((p: PlayerScore) => p.name));
        setRecentPlayerNames(Array.from(new Set(names)).filter(Boolean));
      } catch (err) {
        console.error("Failed to load recent players:", err);
      }
    };
    fetchRecentPlayers();
  }, [user]);

  // NEW: Trigger celebration effects
  const triggerCelebration = () => {
    setShowWinnerBounce(true);
    setTimeout(() => setShowWinnerBounce(false), 1200);

    confetti({
      particleCount: 70,
      spread: 60,
      origin: { y: 0.6 },
      colors: ['#4f46e5', '#fbbf24', '#10b981', '#f43f5e']
    });

    setTimeout(() => {
      confetti({ particleCount: 50, angle: 60, spread: 55, origin: { x: 0 }, colors: ['#4f46e5', '#fbbf24'] });
      confetti({ particleCount: 50, angle: 120, spread: 55, origin: { x: 1 }, colors: ['#10b981', '#f43f5e'] });
    }, 150);
  };

  const addPlayerRow = () => setPlayers([...players, { name: "", scoreInput: "" }]);
  
  const removePlayerRow = (index: number) => {
    setPlayers(players.filter((_, i) => i !== index));
    setWinnerIndices((prev) => {
      const next = prev.filter((i) => i !== index).map((i) => (i > index ? i - 1 : i));
      return next.length > 0 ? next : [0];
    });
    setCalcIdx((cur) => (cur === null ? null : cur === index ? null : cur > index ? cur - 1 : cur));
  };

  const toggleWinner = (index: number) => {
    setWinnerIndices((prev) => {
      if (!prev.includes(index)) return [...prev, index];
      return prev.length > 1 ? prev.filter((i) => i !== index) : prev;
    });
  };

  const updatePlayer = (index: number, field: "name" | "scoreInput", value: string) => {
    const newPlayers = [...players];
    newPlayers[index][field] = value;
    setPlayers(newPlayers);
  };

  const toggleSavedPlayer = (name: string) => setPlayers((prev) => togglePlayerRow(prev, name));

  const calcPlayer = calcIdx !== null ? players[calcIdx] : null;

  const setCalcInput = (value: string) => { if (calcIdx !== null) updatePlayer(calcIdx, "scoreInput", value); };
  const calcPress = (key: string) => {
    if (calcIdx === null) return;
    const cur = players[calcIdx].scoreInput;
    if (/[+\-*]/.test(key) && /[+\-*]$/.test(cur)) { setCalcInput(cur.slice(0, -1) + key); return; }
    setCalcInput(cur + key);
  };
  const calcBackspace = () => { if (calcIdx !== null) setCalcInput(players[calcIdx].scoreInput.slice(0, -1)); };
  const calcClear = () => setCalcInput("");

  const handleVoiceInput = (index: number) => {
    const windowSupported = typeof window !== "undefined";
    const speechWindow = window as SpeechWindow;
    const SpeechRecognition = windowSupported ? (speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition) : undefined;
    
    if (!SpeechRecognition) return toast.error(t('scores.voiceUnsupported'));

    // Tapping the mic again (or switching rows) must actually stop listening.
    const stopActive = () => {
      try { activeRecognitionRef.current?.stop?.(); } catch { /* already stopped */ }
      activeRecognitionRef.current = null;
    };
    if (listeningIdx !== null) stopActive();
    if (listeningIdx === index) {
      setListeningIdx(null);
      return;
    }

    const recognition = new SpeechRecognition();
    activeRecognitionRef.current = recognition;
    recognition.lang = i18n.language?.startsWith("th") ? "th-TH" : "en-US";
    recognition.interimResults = false;

    recognition.onstart = () => {
      setListeningIdx(index);
      toast(t('scores.listening'), { icon: "🎙️", duration: 2000 });
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      const transcript = event.results[0][0].transcript;
      const mathExpression = transcript.toLowerCase()
        .replace(/บวก|และ|และก็|กับ|แถม|plus|and/g, "+")
        .replace(/ลบ|หักออก|minus/g, "-")
        .replace(/เท่ากับ|ได้|equals/g, "")
        .replace(/\s+/g, ""); 
      
      if (!/[0-9+\-*/]/.test(mathExpression)) {
        toast.error(t('scores.voiceNoNumbers', { transcript }));
        return;
      }

      const currentText = players[index].scoreInput.trim();
      const updatedString = currentText 
        ? `${currentText}${mathExpression.startsWith("+") || mathExpression.startsWith("-") ? "" : "+"}${mathExpression}`
        : mathExpression;

      updatePlayer(index, "scoreInput", updatedString);
      toast.success(t('scores.voiceLoaded'));
    };

    recognition.onerror = (event: SpeechRecognitionEventLike) => {
      const code = event?.error;
      if (code && code !== "no-speech" && code !== "aborted") toast.error(t('scores.voiceFailed'));
      setListeningIdx(prev => (prev === index ? null : prev));
    };
    recognition.onend = () => {
      if (activeRecognitionRef.current === recognition) activeRecognitionRef.current = null;
      setListeningIdx(prev => (prev === index ? null : prev));
    };
    recognition.start();
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const bitmap = await window.createImageBitmap(file, { imageOrientation: "from-image" });
      const canvas = document.createElement("canvas");
      const MAX_WIDTH = 800;
      let width = bitmap.width;
      let height = bitmap.height;

      if (width > MAX_WIDTH) {
        height = height * (MAX_WIDTH / width);
        width = MAX_WIDTH;
      }

      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      ctx?.drawImage(bitmap, 0, 0, width, height);
      setMemoryPhoto(canvas.toDataURL("image/jpeg", 0.7)); 
    } catch {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const scaleSize = 800 / img.width;
          canvas.width = 800;
          canvas.height = img.height * scaleSize;
          const ctx = canvas.getContext("2d");
          ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
          setMemoryPhoto(canvas.toDataURL("image/jpeg", 0.7)); 
        };
        img.src = event.target?.result as string;
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSavePlay = async () => {
    if (!user) return;

    // Ignore untouched extra rows; refuse rows with a score but no name.
    const activePlayers = players
      .map((player, index) => ({ ...player, index }))
      .filter((p) => p.name.trim() || p.scoreInput.trim());
    if (activePlayers.length === 0) return toast.error(t('scores.playerRequired'));
    if (activePlayers.some((p) => !p.name.trim())) return toast.error(t('scores.nameRequired'));

    setSaving(true);

    const finalScores = activePlayers.map((p) => ({
      name: p.name.trim(),
      score: playMode === "coop" ? 0 : playMode === "winner" ? (winnerIndices.includes(p.index) ? 1 : 0) : calculateScoreString(p.scoreInput),
      rawExpression: playMode === "coop" ? "" : playMode === "winner" ? (winnerIndices.includes(p.index) ? "Win" : "Loss") : p.scoreInput
    }));

    const playPayload = {
      gameId: game.id || null, 
      bggId: game.bggId || null, 
      gameName: game.name, 
      players: finalScores, 
      isCoop: playMode === "coop", 
      playMode: playMode,
      lowestWins: playMode === "score" ? lowestWins : false,
      coopResult: playMode === "coop" ? coopResult : null,
      teamScore: playMode === "coop" ? calculateScoreString(teamScore) : null,
      memoryPhoto,
      playedAt: serverTimestamp(),
      loggedBy: userNickname
    };

    try {
      const namesToSearch = finalScores.map(p => p.name).filter(n => n !== "Anonymous");
      const matchedUids = new Set<string>();

      if (namesToSearch.length > 0) {
        const chunks = [];
        for (let i = 0; i < namesToSearch.length; i += 30) chunks.push(namesToSearch.slice(i, i + 30));
        
        for (const chunk of chunks) {
          const q = query(collection(db, "users"), where("nickname", "in", chunk));
          const snap = await getDocs(q);
          snap.forEach(docSnap => {
             const matchUid = docSnap.data().uid;
             if (matchUid && matchUid !== user.uid) matchedUids.add(matchUid);
          });
        }
      }

      const batch = writeBatch(db);
      const myPlayRef = doc(collection(db, "gamePlays"));
      batch.set(myPlayRef, { ...playPayload, matchId: myPlayRef.id, userId: user.uid });

      matchedUids.forEach(uid => {
        const friendPlayRef = doc(collection(db, "gamePlays"));
        batch.set(friendPlayRef, { ...playPayload, matchId: myPlayRef.id, userId: uid, isSharedCopy: true, memoryPhoto: null });
      });

      await batch.commit();

      // Trigger visual celebrations!
      triggerCelebration();

      if (matchedUids.size > 0) toast.success(t('scores.savedSynced', { count: matchedUids.size }));
      else toast.success(t('scores.roundSaved'));
      
      // DO NOT CLOSE MODAL. Clear only the scores/photos for the next round.
      setPlayers(prevPlayers => prevPlayers.map(p => ({ ...p, scoreInput: "" })));
      setWinnerIndices([0]);
      setMemoryPhoto(null);
      setTeamScore("");
      setCoopResult("win");
      
    } catch { 
      toast.error(t('scores.saveFailed')); 
    }
    
    setSaving(false);
  };

  const handleDeletePlay = async (playId: string) => {
    const confirmed = await confirm({ message: t('scores.deleteConfirm'), danger: true, confirmLabel: t('common.delete') });
    if (!confirmed) return;
    try { await deleteDoc(doc(db, "gamePlays", playId)); toast.success(t('scores.matchDeleted')); } 
    catch { toast.error(t('scores.deleteFailed')); }
  };

  const friendNames = friendsList.map(f => f.nickname);
  const historyNames = history.flatMap(h => h.players?.map((p: PlayerScore) => p.name) || []);
  const allSuggestions = Array.from(new Set([...friendNames, ...recentPlayerNames, ...historyNames]))
    .filter(name => name && name.trim() !== "" && name !== userNickname && name !== "Anonymous");
  const gamePlayerNames = Array.from(new Set(historyNames))
    .filter(name => name && name.trim() !== "" && name !== userNickname && name !== "Anonymous")
    .sort((a, b) => a.localeCompare(b));

  return (
    <div className="fixed inset-0 bg-slate-900/80 z-50 flex items-center justify-center p-4 backdrop-blur-sm transition-opacity duration-300">
      <div {...panelProps} aria-label={game.name} className="relative overflow-hidden bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-lg flex flex-col border border-slate-200 dark:border-slate-700 max-h-[85vh] animate-in zoom-in-95 duration-200">
        
        <div className="p-4 border-b dark:border-slate-700 flex justify-between items-center bg-slate-50 dark:bg-slate-900/50 rounded-t-2xl shrink-0">
          <h2 className="font-black text-slate-900 dark:text-white text-lg flex items-center gap-2 truncate max-w-[320px]">
            {/* NEW: Dynamic bouncing trophy class */}
            <Trophy className={`text-amber-500 shrink-0 transition-transform ${showWinnerBounce ? "animate-bounce scale-125" : ""}`} size={20} /> {game.name}
          </h2>
          <button onClick={requestClose} aria-label={t('common.close')} className="p-1 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-90 transition-all"><X size={20} className="text-slate-500 hover:text-slate-900 dark:hover:text-white" /></button>
        </div>
        
        <div className="flex border-b dark:border-slate-700 text-sm font-bold text-slate-600 dark:text-slate-400 bg-white dark:bg-slate-800 shrink-0">
          <button onClick={() => setActiveTab("log")} className={`flex-1 py-3 text-center border-b-2 flex items-center justify-center gap-2 transition-colors ${activeTab === "log" ? "border-indigo-600 text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30" : "border-transparent hover:bg-slate-50 dark:hover:bg-slate-700/50 active:bg-slate-100"}`}><Calculator size={16} /> {t('scores.logMatch')}</button>
          <button onClick={() => setActiveTab("history")} className={`flex-1 py-3 text-center border-b-2 flex items-center justify-center gap-2 transition-colors ${activeTab === "history" ? "border-indigo-600 text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30" : "border-transparent hover:bg-slate-50 dark:hover:bg-slate-700/50 active:bg-slate-100"}`}><History size={16} /> {t('scores.historyTab', { count: history.length })}</button>
        </div>

        <div className="p-4 overflow-y-auto flex-1 bg-slate-50 dark:bg-slate-900/50">
          {activeTab === "log" ? (
            <div className="space-y-5">
              
              <div className="flex bg-slate-200 dark:bg-slate-700 p-1 rounded-xl">
                <button onClick={() => setPlayMode("score")} className={`flex-1 py-2 text-xs sm:text-sm font-bold rounded-lg transition-all ${playMode === "score" ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm" : "text-slate-500 dark:text-slate-400 hover:text-slate-700 active:scale-95"}`}>{t('scores.competitive')}</button>
                <button onClick={() => setPlayMode("winner")} className={`flex-1 py-2 text-xs sm:text-sm font-bold rounded-lg transition-all ${playMode === "winner" ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm" : "text-slate-500 dark:text-slate-400 hover:text-slate-700 active:scale-95"}`}>{t('scores.singleWinner')}</button>
                <button onClick={() => setPlayMode("coop")} className={`flex-1 py-2 text-xs sm:text-sm font-bold rounded-lg transition-all ${playMode === "coop" ? "bg-indigo-600 text-white shadow-sm" : "text-slate-500 dark:text-slate-400 hover:text-slate-700 active:scale-95"}`}>{t('scores.coop')}</button>
              </div>

              {playMode === "score" && (
                <button onClick={() => setLowestWins(v => !v)} aria-pressed={lowestWins} className={`w-full flex items-center justify-center gap-2 py-2 rounded-xl border text-xs font-bold transition ${lowestWins ? "bg-amber-50 dark:bg-amber-900/30 border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-400" : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-amber-300"}`}>
                  <ArrowDownWideNarrow size={15} />
                  {lowestWins ? t('scores.lowestWins') : t('scores.highestWins')}
                </button>
              )}

              {playMode === "coop" && (
                <div className="flex gap-3">
                  <button onClick={() => setCoopResult("win")} className={`flex-1 py-3 rounded-xl border-2 font-black flex flex-col items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 ${coopResult === "win" ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 ring-2 ring-emerald-500/20" : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400"}`}><CheckCircle size={22} /> <span>{t('scores.victory')}</span></button>
                  <button onClick={() => setCoopResult("loss")} className={`flex-1 py-3 rounded-xl border-2 font-black flex flex-col items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 ${coopResult === "loss" ? "border-red-500 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 ring-2 ring-red-500/20" : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400"}`}><XCircle size={22} /> <span>{t('scores.defeat')}</span></button>
                </div>
              )}

              <div className="space-y-3">
                <h3 className="text-xs font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">{playMode !== "score" ? t('scores.playersInvolved') : t('scores.playerScores')}</h3>

                {gamePlayerNames.length > 0 && (
                  <div className="bg-white dark:bg-slate-800 p-3 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm space-y-2">
                    <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">{t('scores.previousPlayers')}</h4>
                    <div className="flex flex-wrap gap-2">
                      {gamePlayerNames.map((name) => {
                        const isInRows = players.some((p) => p.name.trim().toLowerCase() === name.toLowerCase());
                        return (
                          <label key={name} className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition ${isInRows ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300"}`}>
                            <input type="checkbox" checked={isInRows} onChange={() => toggleSavedPlayer(name)} className="w-3.5 h-3.5 accent-indigo-600" />
                            {name}
                          </label>
                        );
                      })}
                    </div>
                    <p className="text-[10px] text-slate-400 dark:text-slate-500">{t('scores.previousPlayersHint')}</p>
                  </div>
                )}
                
                {players.map((player, idx) => {
                  const matches = allSuggestions.filter(name => 
                    (!player.name.trim() || name.toLowerCase().includes(player.name.toLowerCase())) &&
                    name.toLowerCase() !== player.name.toLowerCase()
                  ).slice(0, 5);

                  return (
                    <div key={idx} className="bg-white dark:bg-slate-800 p-3 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm space-y-2.5 animate-in fade-in slide-in-from-bottom-2 duration-200">
                      
                      <div className="flex gap-2 items-center">
                        <div className="flex-1 relative">
                          <input 
                            type="text" 
                            placeholder={t('scores.playerName')} 
                            value={player.name} 
                            onFocus={() => setFocusedPlayerIdx(idx)}
                            onBlur={() => setTimeout(() => setFocusedPlayerIdx(null), 200)}
                            onChange={(e) => updatePlayer(idx, "name", e.target.value)} 
                            className="w-full border border-slate-200 dark:border-slate-700 bg-transparent p-2 text-sm rounded-lg text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-indigo-600 transition-shadow" 
                          />
                          
                          {focusedPlayerIdx === idx && matches.length > 0 && (
                            <div className="absolute top-full left-0 mt-1 w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl z-20 overflow-hidden animate-in fade-in slide-in-from-top-1">
                              {!player.name.trim() && (
                                <div className="px-3 py-2 text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-700">
                                  {t('scores.pickPrevious')}
                                </div>
                              )}
                              {matches.map((matchName, i) => {
                                const isFriend = friendNames.includes(matchName);
                                return (
                                  <button 
                                    key={i}
                                    type="button"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => {
                                      updatePlayer(idx, "name", matchName);
                                      setFocusedPlayerIdx(null);
                                    }}
                                    className="w-full text-left px-3 py-2 text-sm font-bold text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/40 active:bg-indigo-100 flex items-center gap-2 transition"
                                  >
                                    <span title={isFriend ? t('scores.registeredFriend') : t('scores.recentPlayer')} className="shrink-0 flex items-center">
                                      {isFriend ? <UserCheck size={14} className="text-emerald-500" /> : <History size={14} className="text-indigo-500" />}
                                    </span>
                                    {matchName}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                        
                        {/* SCORE MODE INPUTS */}
                        {playMode === "score" && (
                          <div className="flex gap-1.5 items-center shrink-0">
                            <button 
                              type="button"
                              onClick={() => handleVoiceInput(idx)}
                              className={`p-2 rounded-lg border text-sm transition-all shadow-xs shrink-0 active:scale-95 ${listeningIdx === idx ? "bg-red-500 border-red-600 text-white animate-pulse" : "bg-slate-50 hover:bg-slate-100 border-slate-200 dark:bg-slate-700 dark:border-slate-600 text-slate-500 dark:text-slate-300 dark:hover:bg-slate-600"}`}
                              title={t('scores.voiceInput')}
                              aria-label={t('scores.voiceInput')}
                            >
                              {listeningIdx === idx ? <MicOff size={16}/> : <Mic size={16} />}
                            </button>

                            <button
                              type="button"
                              onClick={() => setCalcIdx(idx)}
                              className="relative w-32 border border-slate-200 dark:border-slate-700 p-2 pr-12 text-sm rounded-lg text-right font-black bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-600 transition-shadow active:scale-[0.98]"
                              title={t('scores.scoreMath')}
                            >
                              <span className={`block truncate ${player.scoreInput ? "" : "text-slate-400 dark:text-slate-500 font-medium"}`}>{player.scoreInput || t('scores.scoreMath')}</span>
                              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-black text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/50 px-1.5 py-0.5 rounded border border-indigo-100 dark:border-indigo-800 shadow-sm">
                                ={calculateScoreString(player.scoreInput)}
                              </span>
                            </button>
                          </div>
                        )}

                        {/* WINNER MODE INPUTS */}
                        {playMode === "winner" && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => toggleWinner(idx)}
                              aria-pressed={winnerIndices.includes(idx)}
                              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg font-bold text-sm transition-all active:scale-95 ${winnerIndices.includes(idx) ? 'bg-amber-100 text-amber-700 border border-amber-300 dark:bg-amber-900/50 dark:border-amber-700 dark:text-amber-400 shadow-sm' : 'bg-slate-50 text-slate-400 border border-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:border-slate-700 dark:hover:bg-slate-800'}`}
                            >
                              {winnerIndices.includes(idx) ? <Trophy size={16} className="animate-in zoom-in" /> : <Circle size={16} />}
                              {winnerIndices.includes(idx) ? t('scores.winner') : t('scores.loser')}
                            </button>
                          </div>
                        )}

                        {players.length > 1 && <button onClick={() => removePlayerRow(idx)} aria-label={t('scores.removePlayer')} className="text-slate-400 hover:text-red-500 dark:hover:text-red-400 p-1 shrink-0 transition-colors active:scale-90"><X size={18} /></button>}
                      </div>

                      {playMode === "score" && (player.scoreInput.includes("+") || player.scoreInput.includes("*") || player.scoreInput.includes("-")) && (
                        <div className="pt-1 border-t border-slate-100 dark:border-slate-700/50 text-right">
                          <span className="text-[10px] font-bold text-slate-400 truncate">{t('scores.eq')} {player.scoreInput}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              
              <button onClick={addPlayerRow} className="w-full py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-sm flex items-center justify-center gap-2 shadow-sm transition active:scale-[0.98]"><Plus size={16} /> {t('scores.addPlayer')}</button>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                <input type="file" accept="image/*" ref={fileInputRef} onChange={handlePhotoUpload} className="hidden" />
                {memoryPhoto ? (
                  <div className="relative w-full h-36 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-sm group bg-slate-100 dark:bg-slate-900/50 flex items-center justify-center animate-in zoom-in-95">
                    <img src={memoryPhoto} alt={t('scores.memoryPhoto')} className="w-full max-h-36 object-contain" />
                    <button onClick={() => setMemoryPhoto(null)} aria-label={t('scores.removePhoto')} className="absolute top-2 right-2 p-1.5 bg-slate-900/70 hover:bg-red-600 text-white rounded-full shadow transition-all active:scale-90"><X size={16}/></button>
                  </div>
                ) : (
                  <button onClick={() => fileInputRef.current?.click()} className="w-full py-3.5 border-2 border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 hover:text-indigo-600 dark:hover:text-indigo-400 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition active:scale-[0.98]">
                    <ImageIcon size={18} /> {t('scores.attachPhoto')}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {history.length === 0 ? <div className="text-center py-8 text-slate-500 dark:text-slate-400 font-medium">{t('scores.noMatches')}</div> : history.map((record) => {
                const playersInPlay = Array.isArray(record.players) ? record.players : [];
                const winners = getWinningPlayers(record);
                const sortedPlayers = [...playersInPlay].sort((a: PlayerScore, b: PlayerScore) => {
                  const aWin = winners.includes(a) ? 0 : 1;
                  const bWin = winners.includes(b) ? 0 : 1;
                  if (aWin !== bWin) return aWin - bWin;
                  return record.lowestWins
                    ? Number(a.score || 0) - Number(b.score || 0)
                    : Number(b.score || 0) - Number(a.score || 0);
                });
                
                return (
                  <div key={record.id} className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm space-y-3 relative group/card transition-all hover:shadow-md">
                    <div className="flex justify-between items-center text-xs text-slate-500 dark:text-slate-400 font-bold border-b dark:border-slate-700 pb-2 border-slate-100">
                      <span className="flex items-center gap-1"><Calendar size={14} /> {((d) => (d ? new Date(d).toLocaleDateString(i18n.language) : t('scores.justNow')))(record.playedAt?.toDate?.())}</span>
                      
                      <div className="flex items-center gap-2">
                        <span>{t('scores.loggedBy', { name: record.loggedBy || t('scores.friend') })}</span>
                        {user && record.userId === user.uid && (
                          <button 
                            onClick={() => handleDeletePlay(record.id)} 
                            className="text-slate-400 hover:text-red-500 transition-colors p-0.5 md:opacity-0 group-hover/card:opacity-100 active:scale-90"
                            title={t('scores.deleteMatch')}
                            aria-label={t('scores.deleteMatch')}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    {record.playMode === "winner" ? (
                      <div className="space-y-1.5">
                        {sortedPlayers.map((p: PlayerScore, pIdx: number) => (
                          <div key={pIdx} className="flex justify-between items-center text-sm font-semibold">
                            <span className="text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                              {p.rawExpression === "Win" && <Trophy className="text-amber-500 shrink-0 animate-in zoom-in" size={14} />} {p.name}
                            </span>
                            <div className="text-right">
                              <span className={`font-black ${p.rawExpression === "Win" ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-slate-500"}`}>
                                {p.rawExpression === "Win" ? t('scores.winner') : t('scores.loser')}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : isCoopPlay(record) ? (
                      <>
                        <div className="text-center py-2 border-b dark:border-slate-700 border-slate-100">
                          {record.coopResult === "win" ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-black flex items-center justify-center gap-1.5"><CheckCircle size={16}/> {t('scores.coopVictory')}</span>
                          ) : (
                            <span className="text-red-600 dark:text-red-400 font-black flex items-center justify-center gap-1.5"><XCircle size={16}/> {t('scores.coopDefeat')}</span>
                          )}
                        </div>
                        <div className="space-y-1.5">
                           <div className="text-sm font-medium text-slate-600 dark:text-slate-300 flex items-center gap-2 flex-wrap">
                             <Users size={14} /> {playersInPlay.map((p: PlayerScore) => p.name).join(", ")}
                           </div>
                        </div>
                      </>
                    ) : (
                      <div className="space-y-1.5">
                        {sortedPlayers.map((p: PlayerScore, pIdx: number) => (
                          <div key={pIdx} className="flex justify-between items-center text-sm font-semibold">
                            <span className="text-slate-700 dark:text-slate-200 flex items-center gap-1.5">{winners.includes(p) && <Trophy className="text-amber-500 shrink-0" size={14} />} {p.name}</span>
                            <div className="text-right">
                              <span className="font-black text-slate-900 dark:text-white">{p.score} {t('scores.pts')}</span>
                              {p.rawExpression && p.rawExpression !== String(p.score) && <span className="block text-[10px] text-slate-400 dark:text-slate-500 font-normal">({p.rawExpression})</span>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    
                    {record.memoryPhoto && record.userId === user?.uid ? (
                      <div className="mt-3 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900/50 flex items-center justify-center">
                        <img 
                          src={record.memoryPhoto} 
                          alt={t('scores.memoryPhoto')} 
                          className="w-full max-h-60 object-contain" 
                        />
                      </div>
                    ) : record.memoryPhoto ? (
                      <div className="mt-3 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 p-3 text-xs font-medium text-slate-500 dark:text-slate-400">
                        {t('scores.photoHidden')}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        
        <div className="p-4 border-t dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 rounded-b-2xl flex justify-end gap-2 shrink-0">
          <button onClick={requestClose} className="px-4 py-2 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl font-medium transition active:scale-95">{t('scores.close')}</button>
          {activeTab === "log" && (
            <button 
              onClick={handleSavePlay} 
              disabled={saving}
              className="px-5 py-2 bg-indigo-600 disabled:bg-indigo-400 text-white rounded-xl font-bold hover:bg-indigo-700 transition-all shadow-sm active:scale-95"
            >
              {saving ? t('scores.syncing') : t('scores.saveMatch')}
            </button>
          )}
        </div>

        {calcPlayer && calcIdx !== null && (
          <div className="absolute inset-x-0 bottom-0 z-30 rounded-t-3xl border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 pb-5 shadow-[0_-12px_40px_rgba(15,23,42,0.25)] animate-in slide-in-from-bottom-full duration-200">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="min-w-0">
                <p className="text-[11px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 truncate">{calcPlayer.name || t('scores.playerName')}</p>
                <p className="text-lg font-black text-slate-900 dark:text-white truncate">{calcPlayer.scoreInput || "0"} <span className="text-indigo-600 dark:text-indigo-400">= {calculateScoreString(calcPlayer.scoreInput)}</span></p>
              </div>
              <button type="button" onClick={() => setCalcIdx(null)} aria-label={t('common.close')} className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500"><X size={18} /></button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {["7","8","9","/","4","5","6","*","1","2","3","-","0","(",")","+"].map((k) => (
                <button key={k} type="button" onClick={() => calcPress(k)} className={`h-12 rounded-xl font-black text-lg active:scale-95 transition ${/[+\-*/()]/.test(k) ? "bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-800" : "bg-slate-100 dark:bg-slate-700 text-slate-900 dark:text-white"}`}>{k === "*" ? "×" : k === "/" ? "÷" : k === "-" ? "−" : k}</button>
              ))}
            </div>
            <div className="grid grid-cols-4 gap-2 mt-2">
              <button type="button" onClick={calcClear} className="h-11 rounded-xl font-bold text-sm bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 active:scale-95">{t('scores.calcClear')}</button>
              <button type="button" onClick={calcBackspace} className="h-11 rounded-xl font-bold bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center active:scale-95"><Delete size={18} /></button>
              <button type="button" onClick={() => setCalcIdx(null)} className="col-span-2 h-11 rounded-xl font-black bg-indigo-600 text-white active:scale-95 shadow-sm">{t('scores.calcDone')}</button>
            </div>
          </div>
        )}

      </div>
      {confirmDialog}
    </div>
  );
}