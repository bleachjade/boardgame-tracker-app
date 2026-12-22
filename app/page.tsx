"use client";

import { useAuthGroup } from "@/components/AuthGroupProvider";
import { signInWithPopup, googleProvider, auth, db } from "@/lib/firebase";
import { useState, useEffect, useMemo, useRef, useCallback, memo } from "react";
import { collection, query, where, doc, updateDoc, deleteDoc, writeBatch, getDocs, getDoc, setDoc, serverTimestamp, addDoc } from "firebase/firestore";
import dynamic from "next/dynamic";
import NextImage from "next/image";
import { Library, Menu, Plus, UserPlus, BookOpen, ListChecks, Filter, Users, ArrowDownAZ, Shuffle, X, Sun, Moon, LayoutGrid, LayoutList, Trophy, Image as ImageIcon, ChevronDown, ArrowUp } from "lucide-react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";

// Extracted Components
import { Sidebar } from "@/components/Sidebar";
import { GameCard } from "@/components/GameCard";
import { MobileBottomNav } from "@/components/MobileBottomNav";
import { useConfirm } from "@/components/ConfirmDialog";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { GameGridErrorBoundary, ModalErrorBoundary } from "@/components/ErrorBoundaries";
import { useUserGames } from "@/lib/hooks/useUserGames";
import { usePlayCounts } from "@/lib/hooks/usePlayCounts";
import { matchesBestPlayers, matchesPlayTime, matchesWeight, type TimeFilter, type WeightFilter } from "@/lib/libraryFilters";

// Heavy views/modals are split into separate chunks and loaded on demand.
const ExploreTab = dynamic(() => import("@/components/views/RecommendationsTab").then((m) => m.ExploreTab), { ssr: false });
const AnalyticsTab = dynamic(() => import("@/components/views/AnalyticsTab").then((m) => m.AnalyticsTab), { ssr: false });
const FriendsTab = dynamic(() => import("@/components/views/FriendsTab").then((m) => m.FriendsTab), { ssr: false });
const GameNightsTab = dynamic(() => import("@/components/views/GameNightsTab").then((m) => m.GameNightsTab), { ssr: false });
const SearchModal = dynamic(() => import("@/components/SearchModal").then((m) => m.SearchModal), { ssr: false });
const GameDetailsModal = dynamic(() => import("@/components/modals/GameDetailsModal").then((m) => m.GameDetailsModal), { ssr: false });
const RandomGameModal = dynamic(() => import("@/components/modals/RandomGameModal").then((m) => m.RandomGameModal), { ssr: false });
const ScoresModal = dynamic(() => import("@/components/modals/ScoresModal").then((m) => m.ScoresModal), { ssr: false });
const AssignModal = dynamic(() => import("@/components/modals/AssignModal").then((m) => m.AssignModal), { ssr: false });
const BulkAssignModal = dynamic(() => import("@/components/modals/BulkAssignModal").then((m) => m.BulkAssignModal), { ssr: false });
const InviteModal = dynamic(() => import("@/components/modals/InviteModal").then((m) => m.InviteModal), { ssr: false });
const AddFromLibraryModal = dynamic(() => import("@/components/modals/AddFromLibraryModal").then((m) => m.AddFromLibraryModal), { ssr: false });
const GamePickerModal = dynamic(() => import("@/components/modals/GamePickerModal").then((m) => m.GamePickerModal), { ssr: false });

// Types
import { Game, Group } from "@/lib/types";

// Stable reference so tab components don't see a "new" prop on every render
const EMPTY_GAMES: Game[] = [];
const GAMES_PER_BATCH = 24;

type SortOption = "recent" | "alpha" | "year" | "plays" | "rating" | "weight";
type ViewMode = "grid" | "compact" | "imageShape";

const LOGIN_GAME_COVERS = [
  "https://cf.geekdo-images.com/x3zxjr-Vw5iU4yDPg70Jgw__original/img/FpyxH41Y6_ROoePAilPNEhXnzO8=/0x0/filters:format(jpeg)/pic3490053.jpg",
  "https://cf.geekdo-images.com/-Qer2BBPG7qGGDu6KcVDIw__original/img/PlzAH7swN1nsFxOXbfUvE3TkE5w=/0x0/filters:format(png)/pic2452831.png",
  "https://cf.geekdo-images.com/sZYp_3BTDGjh2unaZfZmuA__original/img/7d-lj5Gd1e8PFnD97LYFah2c45M=/0x0/filters:format(jpeg)/pic2437871.jpg",
  "https://cf.geekdo-images.com/SoU8p28Sk1s8MSvoM4N8pQ__original/img/g4S18szTdrXCdIwVKzMKrZrYAcM=/0x0/filters:format(jpeg)/pic6293412.jpg",
  "https://cf.geekdo-images.com/wg9oOLcsKvDesSUdZQ4rxw__original/img/thIqWDnH9utKuoKVEUqveDixprI=/0x0/filters:format(jpeg)/pic3536616.jpg",
  "https://cf.geekdo-images.com/PhjygpWSo-0labGrPBMyyg__original/img/mZzaBAEEJpMlHWWmC0R6Su0OibQ=/0x0/filters:format(jpeg)/pic5666597.jpg",
];

// Image Shape View Component - Masonry layout based on box dimensions
interface ImageShapeViewProps {
  games: Game[];
  onOpenDetails: (game: Game) => void;
  onLogScore: (game: Game) => void;
}

function getBoxMetrics(game: Game) {
  if (game.dimensions?.width && game.dimensions?.length && game.dimensions?.depth) {
    const aspectRatio = game.dimensions.width / game.dimensions.length;
    const normalizedWidth = game.dimensions.width / 30;
    return { aspectRatio, normalizedWidth: Math.max(0.5, Math.min(3, normalizedWidth)) };
  }
  const hash = game.id.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  const ratios = [0.65, 0.75, 0.85, 1.0, 1.15, 1.3];
  const widths = [0.7, 0.85, 1.0, 1.2, 1.5, 2.0];
  const idx = hash % ratios.length;
  return { aspectRatio: ratios[idx], normalizedWidth: widths[idx] };
}

const ImageShapeView = memo(function ImageShapeView({ games, onOpenDetails, onLogScore }: ImageShapeViewProps) {
  const { t } = useTranslation();
  const gamesWithMetrics = useMemo(
    () => games.map(game => ({ ...game, ...getBoxMetrics(game) })).sort((a, b) => a.aspectRatio - b.aspectRatio),
    [games]
  );

  return (
    <div className="columns-1 sm:columns-2 md:columns-3 lg:columns-4 xl:columns-5 gap-3 p-1 space-y-3">
  {gamesWithMetrics.map((game) => {
    return (
      <div
        key={game.id}
        className="break-inside-avoid w-full"
      >
        <div
          className="group relative bg-slate-900 rounded-xl shadow-xs hover:shadow-lg transition-all duration-300 overflow-hidden w-full flex flex-col"
        >
          <button
            type="button"
            onClick={() => onOpenDetails(game)}
            aria-label={game.name}
            className="absolute inset-0 z-[1] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 rounded-xl"
          />
          {game.image ? (
            <div className="relative w-full" style={{ aspectRatio: game.aspectRatio }}>
              <NextImage
                src={game.image}
                alt=""
                fill
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                className="object-cover group-hover:scale-105 transition-transform duration-300"
              />
            </div>
          ) : (
            <div className="w-full h-48 flex items-center justify-center text-slate-400 font-bold bg-slate-100 dark:bg-slate-700 rounded-xl">
              {game.name}
            </div>
          )}

          {/* Gradient overlay at bottom for text readability */}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-900/80 via-transparent to-transparent pointer-events-none rounded-xl" />

          {/* Subtle border that follows the container shape */}
          <div className="absolute inset-0 border border-slate-200/50 dark:border-slate-700/50 rounded-xl pointer-events-none" />

          {/* Game info overlay on hover */}
          <div className="absolute bottom-0 left-0 right-0 p-3 transform translate-y-full opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition-all duration-300 z-10 pointer-events-none">
            <h4 className="font-bold text-white text-sm truncate mb-1">{game.name}</h4>
            <p className="text-slate-300 text-xs font-medium">
              {game.minPlayers || "?"}-{game.maxPlayers || "?"} players • {game.playTime || "?"} mins
            </p>
          </div>

          {/* Log Score button overlay */}
          <button
            onClick={() => onLogScore(game)}
            className="absolute top-2 right-2 p-2 bg-indigo-600 text-white rounded-full shadow-lg opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity hover:bg-indigo-500 z-10"
            title={t('gameCard.logScore')}
            aria-label={`${t('gameCard.logScore')} ${game.name}`}
          >
            <Trophy size={14} />
          </button>
        </div>
      </div>
    );
  })}
</div>
  );
});

const IS_DEV = process.env.NODE_ENV === "development";
const DEV_MOCK_GAMES: Game[] = [
  { id: "m1", bggId: "13", name: "Catan", image: "https://cf.geekdo-images.com/0XODRpReiZBFUffEcqT5-Q__original/img/oRc0AomWA9ZtFqQDZiZbIyKE1j0=/0x0/filters:format(png)/pic7361148.png", year: "1995", minPlayers: "3", maxPlayers: "4", playTime: "120", minAge: "10", weight: "2.3", categories: ["Negotiation"], mechanics: ["Dice Rolling"], isExpansion: false, groupIds: [], userId: "dev-user", ownerNickname: "Dev", addedAt: null, rating: "7.1", rank: 580, isPinned: true },
  { id: "m2", bggId: "822", name: "Carcassonne", image: "https://cf.geekdo-images.com/okM0dq_bEXnbyQTOvHfwRA__original/img/aVZEXAI-cUjMto3lJLcX-5jvCj0=/0x0/filters:format(png)/pic6544250.png", year: "2000", minPlayers: "2", maxPlayers: "5", playTime: "45", minAge: "7", weight: "1.9", categories: ["City Building"], mechanics: ["Tile Placement"], isExpansion: false, groupIds: [], userId: "dev-user", ownerNickname: "Dev", addedAt: null, rating: "7.4", rank: 230 },
  { id: "m3", bggId: "30549", name: "Pandemic", image: "https://cf.geekdo-images.com/S3ybV1LAp-8SnHIXLLjVqA__original/img/IsrvRLpUV1TEyZsO5rC-btXaPz0=/0x0/filters:format(jpeg)/pic1534148.jpg", year: "2008", minPlayers: "2", maxPlayers: "4", playTime: "45", minAge: "8", weight: "2.4", categories: ["Medical"], mechanics: ["Cooperative Game"], isExpansion: false, groupIds: [], userId: "dev-user", ownerNickname: "Dev", addedAt: null, rating: "7.5", rank: 140 },
  { id: "m4", bggId: "266192", name: "Wingspan", image: "https://cf.geekdo-images.com/yLZJCVLlIx4c7eJEWUNJ7w__original/img/cI782Zis9cT66j2MjSHKJGnFPNw=/0x0/filters:format(jpeg)/pic4458123.jpg", year: "2019", minPlayers: "1", maxPlayers: "5", playTime: "70", minAge: "10", weight: "2.5", categories: ["Animals"], mechanics: ["Hand Management"], isExpansion: false, groupIds: [], userId: "dev-user", ownerNickname: "Dev", addedAt: null, rating: "8.0", rank: 35 },
  { id: "m5", bggId: "174430", name: "Gloomhaven", image: "https://cf.geekdo-images.com/sZYp_3BTDGjh2unaZfZmuA__original/img/7d-lj5Gd1e8PFnD97LYFah2c45M=/0x0/filters:format(jpeg)/pic2437871.jpg", year: "2017", minPlayers: "1", maxPlayers: "4", playTime: "120", minAge: "14", weight: "3.9", categories: ["Adventure"], mechanics: ["Campaign"], isExpansion: false, groupIds: [], userId: "dev-user", ownerNickname: "Dev", addedAt: null, rating: "8.6", rank: 4 },
  { id: "m6", bggId: "224517", name: "Brass: Birmingham", image: "https://cf.geekdo-images.com/x3zxjr-Vw5iU4yDPg70Jgw__original/img/FpyxH41Y6_ROoePAilPNEhXnzO8=/0x0/filters:format(jpeg)/pic3490053.jpg", year: "2018", minPlayers: "2", maxPlayers: "4", playTime: "120", minAge: "14", weight: "3.9", categories: ["Economic"], mechanics: ["Network Building"], isExpansion: false, groupIds: [], userId: "dev-user", ownerNickname: "Dev", addedAt: null, rating: "8.6", rank: 1 },
  { id: "m7", bggId: "167791", name: "Terraforming Mars", image: "https://cf.geekdo-images.com/wg9oOLcsKvDesSUdZQ4rxw__original/img/thIqWDnH9utKuoKVEUqveDixprI=/0x0/filters:format(jpeg)/pic3536616.jpg", year: "2016", minPlayers: "1", maxPlayers: "5", playTime: "120", minAge: "12", weight: "3.3", categories: ["Sci-Fi"], mechanics: ["Engine Building"], isExpansion: false, groupIds: [], userId: "dev-user", ownerNickname: "Dev", addedAt: null, rating: "8.4", rank: 7 },
  { id: "m8", bggId: "342942", name: "Ark Nova", image: "https://cf.geekdo-images.com/SoU8p28Sk1s8MSvoM4N8pQ__original/img/g4S18szTdrXCdIwVKzMKrZrYAcM=/0x0/filters:format(jpeg)/pic6293412.jpg", year: "2021", minPlayers: "1", maxPlayers: "4", playTime: "150", minAge: "14", weight: "3.8", categories: ["Animals"], mechanics: ["Action Points"], isExpansion: false, groupIds: [], userId: "dev-user", ownerNickname: "Dev", addedAt: null, rating: "8.5", rank: 5 },
];

export default function Home() {
  const { user, userNickname, userProfile, loading: authLoading, activeGroup, setActiveGroup, userGroups } = useAuthGroup();
  const { t } = useTranslation();

  const [currentView, setCurrentView] = useState<"library" | "recommendations" | "analytics" | "friends" | "events">("library");
  const [userTheme, setUserTheme] = useState("light");
  const [themeReady, setThemeReady] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(IS_DEV);

  const [searchQuery, setSearchQuery] = useState("");
  const [sortOption, setSortOption] = useState<SortOption>("recent");
  const [playerFilter, setPlayerFilter] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [bestOnly, setBestOnly] = useState(false);
  const [unplayedOnly, setUnplayedOnly] = useState(false);
  const [weightFilter, setWeightFilter] = useState<WeightFilter>("any");
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("any");
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const mainRef = useRef<HTMLDivElement>(null);

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isGamePickerOpen, setIsGamePickerOpen] = useState(false);
  const [assigningGame, setAssigningGame] = useState<Game | null>(null);
  const [scoringGame, setScoringGame] = useState<Game | null>(null);
  const [detailsGame, setDetailsGame] = useState<Game | null>(null);
  const [invitingGroup, setInvitingGroup] = useState<Group | null>(null);
  const [libraryModalGroup, setLibraryModalGroup] = useState<Group | null>(null);
  const [randomGameOpen, setRandomGameOpen] = useState<Game | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const [isBulkMode, setIsBulkMode] = useState(false);
  const [selectedGameIds, setSelectedGameIds] = useState<string[]>([]);
  const [isBulkAssignModalOpen, setIsBulkAssignModalOpen] = useState(false);

  // Lazy grid rendering: only mount a batch of cards at a time
  const [visibleGameCount, setVisibleGameCount] = useState(GAMES_PER_BATCH);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  // Mobile nav hide on scroll down


  const { games, loading: gamesLoading, ratingsPending } = useUserGames({
    user,
    userProfile,
    activeGroup,
    enabled: settingsLoaded,
    isDev: IS_DEV,
    devGames: DEV_MOCK_GAMES,
  });
  const { playCounts } = usePlayCounts(user, userProfile, settingsLoaded, IS_DEV);
  const { confirm, confirmDialog } = useConfirm();

  // Preferences live in localStorage, which only exists on the client. Load them
  // after mount so the server and client render identical HTML.
  useEffect(() => {
    const stored = (key: string) => localStorage.getItem(key) ?? "";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage only exists on the client; defaults keep SSR and hydration identical
    setSearchQuery(stored('boardgame-tracker-searchQuery'));
    setPlayerFilter(stored('boardgame-tracker-playerFilter'));
    setBestOnly(stored('boardgame-tracker-bestOnly') === "true");
    setUnplayedOnly(stored('boardgame-tracker-unplayedOnly') === "true");

    const sort = stored('boardgame-tracker-sortOption');
    if (["recent", "alpha", "year", "plays", "rating", "weight"].includes(sort)) setSortOption(sort as SortOption);
    const view = stored('boardgame-tracker-viewMode');
    if (["grid", "compact", "imageShape"].includes(view)) setViewMode(view as ViewMode);
    const weight = stored('boardgame-tracker-weightFilter');
    if (["light", "medium", "heavy"].includes(weight)) setWeightFilter(weight as WeightFilter);
    const time = stored('boardgame-tracker-timeFilter');
    if (["short", "medium", "long", "epic"].includes(time)) setTimeFilter(time as TimeFilter);
    const theme = stored('boardgame-tracker-theme');
    if (theme === "dark" || theme === "light") setUserTheme(theme);

    setThemeReady(true);
    setPrefsLoaded(true);
  }, []);

  useEffect(() => {
    if (!user || IS_DEV) return;
    const fetchPref = async () => {
      try {
        const snap = await getDoc(doc(db, "userPreferences", user.uid));
        if (snap.exists() && snap.data().theme) setUserTheme(snap.data().theme);
      } catch { /* stored preferences are optional */ } finally { setSettingsLoaded(true); }
    };
    fetchPref();
  }, [user]);

  // Apply the theme after preferences are read. The inline script in layout.tsx
  // already set the class before paint, so dark users don't see a light flash.
  useEffect(() => {
    if (!themeReady) return;
    document.documentElement.classList.toggle("dark", userTheme === "dark");
    document.documentElement.style.colorScheme = userTheme === "dark" ? "dark" : "light";
    localStorage.setItem('boardgame-tracker-theme', userTheme);
  }, [userTheme, themeReady]);

  // Clear list-scoped UI the moment its scope changes.
  const scopeKey = `${activeGroup?.id ?? ""}::${currentView}`;
  const [prevScopeKey, setPrevScopeKey] = useState(scopeKey);
  if (scopeKey !== prevScopeKey) {
    setPrevScopeKey(scopeKey);
    setIsBulkMode(false);
    setSelectedGameIds([]);
    setSearchQuery("");
    setPlayerFilter("");
    setBestOnly(false);
    setUnplayedOnly(false);
    setWeightFilter("any");
    setTimeFilter("any");
    setIsFilterOpen(false);
  }

  // Persist UI preferences once they have been read from localStorage.
  useEffect(() => {
    if (!prefsLoaded) return;
    localStorage.setItem('boardgame-tracker-searchQuery', searchQuery);
    localStorage.setItem('boardgame-tracker-sortOption', sortOption);
    localStorage.setItem('boardgame-tracker-playerFilter', playerFilter);
    localStorage.setItem('boardgame-tracker-viewMode', viewMode);
    localStorage.setItem('boardgame-tracker-bestOnly', String(bestOnly));
    localStorage.setItem('boardgame-tracker-unplayedOnly', String(unplayedOnly));
    localStorage.setItem('boardgame-tracker-weightFilter', weightFilter);
    localStorage.setItem('boardgame-tracker-timeFilter', timeFilter);
  }, [prefsLoaded, searchQuery, sortOption, playerFilter, viewMode, bestOnly, unplayedOnly, weightFilter, timeFilter]);

  const toggleTheme = async () => {
    const newTheme = userTheme === "light" ? "dark" : "light";
    setUserTheme(newTheme);
    if (user) await setDoc(doc(db, "userPreferences", user.uid), { theme: newTheme }, { merge: true });
  };

  const selectGroupMobile = (group: Group | null) => { setActiveGroup(group); setCurrentView("library"); setIsSidebarOpen(false); };
  const selectTab = (tab: "recommendations" | "analytics" | "library" | "friends" | "events") => { setActiveGroup(null); setCurrentView(tab); setIsSidebarOpen(false); };
  const toggleBulkSelection = useCallback((gameId: string) => setSelectedGameIds(prev => prev.includes(gameId) ? prev.filter(id => id !== gameId) : [...prev, gameId]), []);
  const handleOpenScoring = useCallback((game: Game) => setScoringGame(game), []);
  const handlePickGame = useCallback((game: Game) => {
    setIsGamePickerOpen(false);
    setScoringGame(game);
  }, []);
  const handleLogScore = useCallback((e: React.MouseEvent, game: Game) => { e.stopPropagation(); setScoringGame(game); }, []);
  const handleAssign = useCallback((e: React.MouseEvent, game: Game) => { e.stopPropagation(); setAssigningGame(game); }, []);

  const handleCreateGroup = async () => {
    const name = await confirm({
      title: t('sidebar.createNewGroup'),
      message: t('home.enterGroupName'),
      input: { placeholder: t('home.groupNamePlaceholder'), required: true },
      confirmLabel: t('common.create'),
    });
    if (typeof name !== "string" || !name) return;
    try {
      await addDoc(collection(db, "groups"), { name, ownerId: user?.uid, members: [user?.email || user?.uid], isSystem: false, createdAt: serverTimestamp() });
      toast.success(t('home.created'));
      setIsSidebarOpen(true);
    } catch { toast.error(t('home.failed')); }
  };

  const handleDeleteGroup = async (e: React.MouseEvent, groupId: string, groupName: string) => {
    e.stopPropagation();
    const confirmed = await confirm({ message: t('home.confirmDeleteGroup', { name: groupName }), danger: true, confirmLabel: t('common.delete') });
    if (!confirmed) return;
    try {
      await deleteDoc(doc(db, "groups", groupId));
      if (activeGroup?.id === groupId) setActiveGroup(null);
      toast.success(t('home.deleted'));
    } catch { /* group already gone */ }
  };

  const handleTogglePin = useCallback(async (e: React.MouseEvent, game: Game) => {
    e.stopPropagation();
    try {
      await updateDoc(doc(db, "userGames", game.id), { isPinned: !game.isPinned });
      toast.success(game.isPinned ? t('gameCard.unpinned') : t('gameCard.pinned'));
    } catch {
      toast.error(t('home.failed'));
    }
  }, [t]);

  const handleDeleteGame = useCallback(async (e: React.MouseEvent, game: Game) => {
    e.stopPropagation();
    const isLibrary = activeGroup === null;
    const confirmed = await confirm({
      message: isLibrary ? t('home.confirmDeleteLibrary', { name: game.name }) : t('home.confirmRemoveList', { name: game.name }),
      danger: true,
      confirmLabel: isLibrary ? t('common.delete') : t('common.remove'),
    });
    if (!confirmed) return;
    if (isLibrary) {
      await deleteDoc(doc(db, "userGames", game.id));
      toast.success(t('home.deleted'));
    } else {
      await updateDoc(doc(db, "userGames", game.id), { groupIds: (game.groupIds || []).filter((id: string) => id !== activeGroup.id) });
      toast.success(t('home.removed'));
    }
  }, [activeGroup, confirm, t]);

  const handleExport = async () => {
    if (user) {
      const snap = await getDocs(query(collection(db, "userGames"), where("userId", "==", user.uid)));
      const data = snap.docs.map(d => {
        const rest: Record<string, unknown> = { ...d.data() };
        delete rest.userId;
        delete rest.ownerNickname;
        delete rest.addedAt;
        delete rest.id;
        delete rest.groupIds;
        return rest;
      });
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      toast.success(t('home.copied'));
    }
  };

  const handleImport = async () => {
    if (!user) return;
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return toast.error(t('home.emptyClipboard'));
      const imported: unknown = JSON.parse(text);
      const batch = writeBatch(db);
      const gamesToImport = Array.isArray(imported) ? imported : [];
      gamesToImport.forEach((raw) => {
        if (typeof raw !== "object" || raw === null) return;
        const game = raw as Partial<Game> & Record<string, unknown>;
        if (game.bggId) {
          batch.set(doc(collection(db, "userGames")), { ...game, userId: user.uid, ownerNickname: userNickname, groupIds: [], addedAt: serverTimestamp() });
        }
      });
      await batch.commit(); toast.success(t('home.imported'));
    } catch { toast.error(t('home.invalidJson')); }
  };

  const filtersKey = `${searchQuery}|${playerFilter}|${bestOnly}|${unplayedOnly}|${weightFilter}|${timeFilter}|${sortOption}|${activeGroup?.id ?? ""}|${currentView}`;
  const [prevFiltersKey, setPrevFiltersKey] = useState(filtersKey);
  if (filtersKey !== prevFiltersKey) {
    setPrevFiltersKey(filtersKey);
    setVisibleGameCount(GAMES_PER_BATCH);
  }

  const { parentGamesToRender, expansionsByBaseId } = useMemo(() => {
    const search = searchQuery.trim().toLowerCase();
    const playerCount = Number.parseInt(playerFilter, 10);

    let processed = games;
    if (search) processed = processed.filter(game => game.name.toLowerCase().includes(search));
    if (playerFilter) {
      processed = processed.filter(game =>
        playerCount >= Number.parseInt(game.minPlayers || "0", 10) &&
        playerCount <= Number.parseInt(game.maxPlayers || "99", 10) &&
        (!bestOnly || matchesBestPlayers(game.bestPlayers, playerCount))
      );
    }
    if (unplayedOnly) processed = processed.filter(game => !(playCounts[String(game.bggId)] > 0));
    if (weightFilter !== "any") processed = processed.filter(game => matchesWeight(game.weight, weightFilter));
    if (timeFilter !== "any") processed = processed.filter(game => matchesPlayTime(game.playTime, timeFilter));

    const baseGames = processed.filter(game => !game.isExpansion);
    const baseGameIds = new Set(baseGames.map(game => game.bggId));
    const orphanedExpansions = processed.filter(game => game.isExpansion && !baseGameIds.has(game.baseGameId ?? ""));

    const expansionsByBaseId = new Map<string, Game[]>();
    processed.forEach(game => {
      if (!game.isExpansion || !game.baseGameId) return;
      const list = expansionsByBaseId.get(game.baseGameId);
      if (list) list.push(game);
      else expansionsByBaseId.set(game.baseGameId, [game]);
    });

    const parents = [...baseGames, ...orphanedExpansions];
    parents.sort((a, b) => {
      if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
      switch (sortOption) {
        case "alpha": return a.name.localeCompare(b.name);
        case "year": return Number.parseInt(b.year || "0", 10) - Number.parseInt(a.year || "0", 10);
        case "plays": return (playCounts[String(b.bggId)] || 0) - (playCounts[String(a.bggId)] || 0);
        case "rating": return Number.parseFloat(b.rating || "0") - Number.parseFloat(a.rating || "0");
        case "weight": return Number.parseFloat(b.weight || "0") - Number.parseFloat(a.weight || "0");
        default: return (b.addedAt?.seconds || 0) - (a.addedAt?.seconds || 0);
      }
    });

    return { parentGamesToRender: parents, expansionsByBaseId };
  }, [games, searchQuery, playerFilter, bestOnly, unplayedOnly, weightFilter, timeFilter, sortOption, playCounts]);

  const visibleGames = useMemo(
    () => parentGamesToRender.slice(0, visibleGameCount),
    [parentGamesToRender, visibleGameCount]
  );
  const hasMoreGames = visibleGameCount < parentGamesToRender.length;
  const loadMoreGames = useCallback(
    () => setVisibleGameCount(count => Math.min(count + GAMES_PER_BATCH, parentGamesToRender.length)),
    [parentGamesToRender.length]
  );

  useEffect(() => {
    if (!hasMoreGames) return;
    const sentinel = loadMoreRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) loadMoreGames();
    }, { rootMargin: "800px 0px" });

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMoreGames, visibleGameCount, loadMoreGames, currentView, viewMode]);

  const pickRandomGame = () => { if (parentGamesToRender.length === 0) return toast.error(t('home.noMatches')); setRandomGameOpen(parentGamesToRender[Math.floor(Math.random() * parentGamesToRender.length)]); };

  const renderLoadMore = () => hasMoreGames ? (
    <div ref={loadMoreRef} className="flex justify-center py-8 md:py-10">
      <button onClick={loadMoreGames} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-600 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700">
        <ChevronDown size={16} />
        {t('home.loadMore')} ({parentGamesToRender.length - visibleGameCount})
      </button>
    </div>
  ) : null;

  const closeAllModals = () => {
    setIsGamePickerOpen(false);
    setIsSearchOpen(false);
    setAssigningGame(null);
    setIsBulkAssignModalOpen(false);
    setInvitingGroup(null);
    setLibraryModalGroup(null);
    setScoringGame(null);
    setRandomGameOpen(null);
    setDetailsGame(null);
  };

  if (authLoading || (user && (!settingsLoaded || gamesLoading))) {
    return (
      <div className="min-h-screen flex bg-slate-50 dark:bg-slate-900 transition-colors duration-300" aria-busy="true" aria-label={t('common.loading')}>
        {/* Sidebar skeleton (desktop) */}
        <aside className="hidden md:flex md:flex-col w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 p-4 gap-3">
          <div className="h-8 w-32 rounded-lg bg-slate-200 dark:bg-slate-700 animate-pulse" />
          <div className="mt-4 space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-9 rounded-lg bg-slate-200 dark:bg-slate-700 animate-pulse" />
            ))}
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
          {/* Mobile top bar skeleton */}
          <div className="md:hidden flex items-center justify-between p-2 border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
            <div className="h-7 w-28 rounded-lg bg-slate-200 dark:bg-slate-700 animate-pulse" />
            <div className="flex gap-2">
              <div className="h-8 w-8 rounded-lg bg-slate-200 dark:bg-slate-700 animate-pulse" />
              <div className="h-8 w-8 rounded-lg bg-slate-200 dark:bg-slate-700 animate-pulse" />
            </div>
          </div>

          {/* Header + filter skeleton */}
          <div className="p-3 md:p-8 border-b border-slate-200 dark:border-slate-800 md:border-0">
            <div className="max-w-7xl mx-auto flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-2">
                  <div className="h-7 w-48 rounded-lg bg-slate-200 dark:bg-slate-700 animate-pulse" />
                  <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                </div>
                <div className="hidden md:flex gap-2">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="h-11 w-28 rounded-xl bg-slate-200 dark:bg-slate-700 animate-pulse" />
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <div className="h-10 flex-1 min-w-[160px] rounded-xl bg-slate-200 dark:bg-slate-700 animate-pulse" />
                <div className="h-10 w-32 rounded-xl bg-slate-200 dark:bg-slate-700 animate-pulse" />
                <div className="h-10 w-44 rounded-xl bg-slate-200 dark:bg-slate-700 animate-pulse" />
              </div>
            </div>
          </div>

          {/* Games grid skeleton */}
          <div className="flex-1 p-4 md:p-8">
            <div className="max-w-7xl mx-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 md:gap-4">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="bg-white dark:bg-slate-800 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 animate-pulse">
                  <div className="aspect-square w-full bg-slate-200 dark:bg-slate-700" />
                  <div className="p-2 sm:p-3 space-y-2">
                    <div className="h-4 w-3/4 rounded bg-slate-200 dark:bg-slate-700" />
                    <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-700" />
                    <div className="h-7 w-full rounded-lg bg-slate-200 dark:bg-slate-700" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!user) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-900 p-4">
      <div className="w-full max-w-4xl grid md:grid-cols-2 rounded-3xl overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
        <div className="relative min-h-64 md:min-h-[520px] overflow-hidden bg-slate-900">
          <div className="absolute inset-0 grid grid-cols-3 gap-2 p-2 rotate-[-6deg] scale-110">
            {LOGIN_GAME_COVERS.map((src, i) => (
              <div key={src} className="relative rounded-xl overflow-hidden shadow-lg">
                <NextImage src={src} alt="" fill sizes="(max-width: 768px) 33vw, 16vw" className="object-cover" priority={i < 3} />
              </div>
            ))}
          </div>
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-slate-950/10" />
          <div className="absolute bottom-0 left-0 right-0 p-6 text-white">
            <p className="text-[11px] font-black uppercase tracking-widest text-indigo-300 mb-1">{t('home.loginTagline')}</p>
            <p className="text-2xl font-black drop-shadow-lg">{t('home.loginHero')}</p>
          </div>
        </div>
        <div className="p-8 sm:p-10 flex flex-col justify-center text-center">
          <Library className="mx-auto text-indigo-600 dark:text-indigo-400 mb-4" size={56} />
          <h1 className="text-3xl font-black text-slate-900 dark:text-white mb-2">BG Tracker</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('home.loginDescription')}</p>
          <button suppressHydrationWarning onClick={() => signInWithPopup(auth, googleProvider)} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 rounded-xl mt-8 shadow-md transition active:scale-[0.98]">
            {t('home.signIn')}
          </button>
        </div>
      </div>
    </div>
  );

  

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    setShowScrollTop(e.currentTarget.scrollTop > 300);
  };

  return (
    <div className="h-screen flex flex-col md:flex-row bg-slate-50 dark:bg-slate-900 transition-colors duration-300 overflow-hidden">
      {isSidebarOpen && <div className="fixed inset-0 bg-slate-900/50 z-40 md:hidden backdrop-blur-sm" onClick={() => setIsSidebarOpen(false)} />}

      <Sidebar currentView={currentView} isSidebarOpen={isSidebarOpen} setIsSidebarOpen={setIsSidebarOpen} selectGroupMobile={selectGroupMobile} selectTab={selectTab} handleCreateGroup={handleCreateGroup} handleDeleteGroup={handleDeleteGroup} handleExport={handleExport} handleImport={handleImport} />

      <main ref={mainRef} className="flex-1 overflow-y-auto flex flex-col relative isolate pb-[calc(env(safe-area-inset-bottom)+72px)] md:pb-0" onScroll={handleScroll}>
        {/* Mobile Top Navbar */}
        <div
          className="md:hidden relative z-30 shrink-0 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 shadow-sm p-2"
        >
          <div className="flex items-center justify-between">
            <button
              onClick={() => selectTab("library")}
              className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2 hover:opacity-80 transition-opacity outline-none"
            >
              <Library size={22} className="text-indigo-600 dark:text-indigo-400" /> BG Tracker
            </button>

            <div className="flex items-center gap-2">
              <button onClick={toggleTheme} aria-label={t('home.toggleTheme')} className="p-1.5 bg-slate-100 dark:bg-slate-700 rounded-lg text-slate-600 dark:text-slate-300 transition-colors">
                {userTheme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
              </button>
              <button onClick={() => setIsSidebarOpen(true)} aria-label={t("sidebar.more")} className="p-1.5 bg-slate-100 dark:bg-slate-700 rounded-lg text-slate-600 dark:text-slate-300 transition-colors">
                <Menu size={20} />
              </button>
            </div>
          </div>
        </div>

        <ErrorBoundary key={currentView} fallback={
          <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
            <p className="text-slate-500 dark:text-slate-400 font-medium">{t('home.viewFailed')}</p>
            <button onClick={() => window.location.reload()} className="px-4 py-2 bg-indigo-600 text-white text-sm font-bold rounded-xl hover:bg-indigo-700 transition">{t('home.reload')}</button>
          </div>
        }>
        {currentView === "recommendations" ? <div className="p-4 md:p-8 max-w-7xl mx-auto w-full"><ExploreTab userGames={activeGroup === null ? games : EMPTY_GAMES} /></div>
          : currentView === "analytics" ? <div className="p-4 md:p-8 max-w-7xl mx-auto w-full"><AnalyticsTab /></div>
          : currentView === "friends" ? <div className="p-4 md:p-8 max-w-7xl mx-auto w-full"><FriendsTab /></div> : currentView === "events" ? <div className="p-4 md:p-8 max-w-7xl mx-auto w-full"><GameNightsTab userGames={parentGamesToRender} /></div>
              : (
                <>
                  <div className="bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur z-20 relative md:sticky md:top-0 border-b border-slate-200 dark:border-slate-800 transition-[transform,opacity,box-shadow,padding] duration-300 ease-out p-3 md:p-8 pb-3 md:pb-6">
                    <div className="max-w-7xl mx-auto flex flex-col gap-2 md:gap-3">
                      <header className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-2 md:gap-4 mb-0 md:mb-2">
                        <div>
                          <h2 className="text-xl md:text-3xl font-black text-slate-900 dark:text-white">{activeGroup === null ? t('home.allMyGames') : activeGroup.name}</h2>
                          <p className="text-xs md:text-sm text-slate-600 dark:text-slate-400 font-medium mt-0.5 md:mt-1">{t('home.gameCount', { count: parentGamesToRender.length })}</p>
                        </div>
                        <div className="flex flex-wrap w-full xl:w-auto gap-2 md:gap-3">
                          <button onClick={toggleTheme} aria-label={t('home.toggleTheme')} className="hidden md:flex flex-none bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 p-2 md:p-3 rounded-xl border border-slate-300 dark:border-slate-600 shadow-sm transition items-center justify-center">
                            {userTheme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
                          </button>

                          {isBulkMode ? (
                            <>
                              <button onClick={() => setIsBulkMode(false)} className="flex-1 sm:flex-none bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-bold px-3 py-2 md:px-4 md:py-3 text-sm md:text-base rounded-xl transition">{t('home.cancelBulk')}</button>
                              <button disabled={selectedGameIds.length === 0} onClick={() => setIsBulkAssignModalOpen(true)} className="flex-1 sm:flex-none bg-indigo-600 disabled:bg-indigo-300 dark:disabled:bg-indigo-800 text-white font-bold px-3 py-2 md:px-4 md:py-3 text-sm md:text-base rounded-xl flex items-center justify-center gap-1.5 md:gap-2 shadow-sm transition"><ListChecks size={18} className="md:w-5 md:h-5" /> {t('home.assign')}</button>
                            </>
                          ) : (
                            <>
                              <button onClick={() => setIsBulkMode(true)} className="flex-1 sm:flex-none bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold px-3 py-2 md:px-4 md:py-3 text-sm md:text-base rounded-xl flex items-center justify-center gap-1.5 md:gap-2 border border-slate-300 dark:border-slate-600 shadow-sm transition"><ListChecks size={18} /> <span className="hidden sm:inline">{t('home.bulkEdit')}</span></button>
                              {activeGroup && !activeGroup.isSystem && activeGroup.ownerId === user.uid && <button onClick={() => setInvitingGroup(activeGroup)} className="flex-1 sm:flex-none bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-400 font-bold px-3 py-2 md:px-4 md:py-3 text-sm md:text-base rounded-xl flex items-center justify-center border border-indigo-200 dark:border-indigo-800"><UserPlus size={18} /> <span className="hidden sm:inline">{t('home.invite')}</span></button>}
                              {activeGroup && <button onClick={() => setLibraryModalGroup(activeGroup)} className="flex-1 sm:flex-none bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold px-3 py-2 md:px-4 md:py-3 text-sm md:text-base rounded-xl flex items-center justify-center border border-slate-300 dark:border-slate-600"><BookOpen size={18} /> <span className="hidden sm:inline">{t('home.addFromLibrary')}</span></button>}
                              <button onClick={() => setIsSearchOpen(true)} className="flex-1 sm:flex-none bg-indigo-600 text-white font-bold px-3 py-2 md:px-4 md:py-3 text-sm md:text-base rounded-xl flex items-center justify-center gap-1.5"><Plus size={18} /> <span className="hidden sm:inline">{t('home.searchNewGame')}</span><span className="sm:hidden">{t('home.searchNew')}</span></button>
                            </>
                          )}
                        </div>
                      </header>

                      {games.length > 0 && !isBulkMode && (
                        <div className="flex flex-col gap-2">
                          <button onClick={() => setIsFilterOpen(!isFilterOpen)} className="md:hidden flex items-center justify-between px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm text-slate-700 dark:text-slate-300 font-bold text-sm">
                            <div className="flex items-center gap-2"><Filter size={16} /> {t('home.filtersSorting')}</div>
                            {isFilterOpen ? <X size={16} /> : <ArrowDownAZ size={16} />}
                          </button>
                          <div className={`${isFilterOpen ? "flex" : "hidden"} md:flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 md:gap-3 bg-white dark:bg-slate-800 p-2.5 md:p-2 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm`}>
                            <div className="flex-1 relative"><Filter size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" /><input type="text" placeholder={t('home.filterByName')} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-medium text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 outline-none" /></div>
                            <div className="w-full sm:w-32 relative"><Users size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" /><input type="number" placeholder={t('home.players')} value={playerFilter} onChange={(e) => setPlayerFilter(e.target.value)} min="1" max="99" className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-medium text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 outline-none" /></div>
                            <div className="w-full sm:w-44 relative"><ArrowDownAZ size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" /><select value={sortOption} onChange={(e) => setSortOption(e.target.value as SortOption)} aria-label={t('home.filtersSorting')} className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-medium text-slate-900 dark:text-white outline-none appearance-none"><option value="recent">{t('home.recentlyAdded')}</option><option value="alpha">{t('home.alphabetical')}</option><option value="year">{t('home.releaseYear')}</option><option value="plays">{t('home.mostPlayed')}</option><option value="rating">{t('home.highestRated')}</option><option value="weight">{t('home.heaviest')}</option></select></div>
                            <select value={weightFilter} onChange={(e) => setWeightFilter(e.target.value as WeightFilter)} aria-label={t('home.weight')} className="w-full sm:w-36 px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-medium text-slate-900 dark:text-white outline-none appearance-none">
                              <option value="any">{t('home.anyWeight')}</option>
                              <option value="light">{t('home.weightLight')}</option>
                              <option value="medium">{t('home.weightMedium')}</option>
                              <option value="heavy">{t('home.weightHeavy')}</option>
                            </select>
                            <select value={timeFilter} onChange={(e) => setTimeFilter(e.target.value as TimeFilter)} aria-label={t('home.playTime')} className="w-full sm:w-36 px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-medium text-slate-900 dark:text-white outline-none appearance-none">
                              <option value="any">{t('home.anyTime')}</option>
                              <option value="short">{t('home.timeShort')}</option>
                              <option value="medium">{t('home.timeMedium')}</option>
                              <option value="long">{t('home.timeLong')}</option>
                              <option value="epic">{t('home.timeEpic')}</option>
                            </select>
                            {playerFilter && (
                              <button onClick={() => setBestOnly(v => !v)} aria-pressed={bestOnly} className={`w-full sm:w-auto px-3 py-2 rounded-lg text-sm font-bold flex items-center justify-center gap-1.5 border transition ${bestOnly ? "bg-emerald-50 dark:bg-emerald-900/30 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400" : "bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"}`}>
                                {t('home.bestAt', { count: playerFilter })}
                              </button>
                            )}
                            <button onClick={() => setUnplayedOnly(v => !v)} aria-pressed={unplayedOnly} className={`w-full sm:w-auto px-3 py-2 rounded-lg text-sm font-bold flex items-center justify-center gap-1.5 border transition ${unplayedOnly ? "bg-amber-50 dark:bg-amber-900/30 border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-400" : "bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"}`}>
                              {t('home.unplayed')}
                            </button>
                            <button onClick={pickRandomGame} className="w-full sm:w-auto bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-400 border border-amber-200 dark:border-amber-800 px-3 py-2 rounded-lg text-sm font-bold flex items-center justify-center gap-1.5 transition"><Shuffle size={16} /> {t('home.whatToPlay')}</button>
                            
                            {/* View Toggle Button - Cycles through Grid -> Compact -> Image Shape */}
                            <button
                              onClick={() => setViewMode(prev => prev === "grid" ? "compact" : prev === "compact" ? "imageShape" : "grid")}
                              className="p-2 bg-slate-100 dark:bg-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg text-slate-700 dark:text-slate-300 transition flex items-center justify-center border border-slate-200 dark:border-slate-600 shrink-0"
                              aria-label={t('home.switchView')}
                              title={t('home.switchView')}
                            >
                              {viewMode === "grid" ? <LayoutList size={18} /> : viewMode === "compact" ? <LayoutGrid size={18} /> : <ImageIcon size={18} />}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 p-4 md:p-8 max-w-7xl mx-auto w-full">
                    {parentGamesToRender.length === 0 ? (
                      <div className="flex flex-col items-center justify-center h-64 text-center gap-3">
                        <p className="text-slate-500 dark:text-slate-400 font-medium">{games.length === 0 ? t('search.emptyState') : t('home.noMatchesFilter')}</p>
                        {games.length === 0 && (
                          <button onClick={() => setIsSearchOpen(true)} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-4 py-2.5 rounded-xl flex items-center gap-2 shadow-sm transition">
                            <Plus size={18} /> {t('home.searchNewGame')}
                          </button>
                        )}
                      </div>
                    )
                      : viewMode === "grid" ? (
                        /* Default Card Grid View */
                        <GameGridErrorBoundary
                          games={visibleGames}
                          className="grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 items-start"
                          renderItem={(game, index) => {
                            const hasEditPermission = game.userId === user.uid || Boolean(userProfile?.isCouple && game.userId === userProfile.partnerId);
                            return (
                              <GameCard
                                key={game.id} game={game}
                                isBulkMode={isBulkMode} isSelected={selectedGameIds.includes(game.id)}
                                iOwnIt={hasEditPermission}
                                activeGroup={activeGroup} index={index}
                                expansions={expansionsByBaseId.get(game.bggId) || EMPTY_GAMES}
                                userLists={userGroups}
                                ratingLoading={ratingsPending.has(String(game.bggId))}
                                onToggleBulk={toggleBulkSelection} onOpenDetails={setDetailsGame} onDelete={handleDeleteGame}
                                onLogScore={handleLogScore}
                                onAssign={handleAssign}
                                onTogglePin={handleTogglePin}
                              />
                            );
                          }}
                        />
                      ) : viewMode === "imageShape" ? (
                        /* Image Shape View - Masonry layout based on box aspect ratio */
                        <ImageShapeView
                          games={visibleGames}
                          onOpenDetails={setDetailsGame}
                          onLogScore={handleOpenScoring}
                        />
                      ) : (
                        /* Compact Icon View with Only Log Score Action */
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {visibleGames.map((game) => (
                            <div
                              key={game.id}
                              className="flex items-center justify-between p-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xs hover:shadow-md transition group"
                            >
                              <button
                                type="button"
                                onClick={() => setDetailsGame(game)}
                                className="flex items-center gap-3 min-w-0 pr-2 text-left flex-1 outline-none rounded-lg focus-visible:ring-2 focus-visible:ring-indigo-500"
                              >
                                {game.image ? (
                                  <NextImage
                                    src={game.image}
                                    alt=""
                                    width={48}
                                    height={48}
                                    className="w-12 h-12 object-cover rounded-lg border border-slate-100 dark:border-slate-700 shrink-0"
                                  />
                                ) : (
                                  <div className="w-12 h-12 bg-slate-100 dark:bg-slate-700 rounded-lg flex items-center justify-center text-slate-400 font-bold text-xs shrink-0">
                                    N/A
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                                    {game.name}
                                  </h4>
                                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium truncate">
                                    {game.minPlayers || "?"}-{game.maxPlayers || "?"} players • {game.playTime || "?"} mins
                                  </p>
                                </div>
                              </button>

                              <button
                                onClick={() => setScoringGame(game)}
                                className="p-2.5 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-600 dark:hover:bg-indigo-600 text-indigo-600 dark:text-indigo-400 hover:text-white dark:hover:text-white rounded-xl transition border border-indigo-100 dark:border-indigo-900 shrink-0"
                                title={t('gameCard.logScore')}
                                aria-label={`${t('gameCard.logScore')} ${game.name}`}
                              >
                                <Trophy size={16} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    {renderLoadMore()}
                  </div>
                </>
              )}
        </ErrorBoundary>
      </main>

      <button
        onClick={() => mainRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
        className={`fixed bottom-20 right-4 z-40 p-2.5 bg-white dark:bg-slate-800 rounded-full shadow-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 transition-all duration-300 ease-out ${showScrollTop ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4 pointer-events-none"}`}
        aria-label={t('home.backToTop')}
        aria-hidden={!showScrollTop}
        tabIndex={showScrollTop ? 0 : -1}
      >
        <ArrowUp size={20} />
      </button>

      <MobileBottomNav currentView={currentView} onSelect={selectTab} onLogScore={() => setIsGamePickerOpen(true)} />

      <ModalErrorBoundary onClose={closeAllModals}>
        {isGamePickerOpen && <GamePickerModal games={games} onPick={handlePickGame} onClose={() => setIsGamePickerOpen(false)} />}
        {isSearchOpen && <SearchModal onClose={() => setIsSearchOpen(false)} />}
        {assigningGame && <AssignModal game={assigningGame} onClose={() => setAssigningGame(null)} />}
        {isBulkAssignModalOpen && <BulkAssignModal gameIds={selectedGameIds} onClose={() => setIsBulkAssignModalOpen(false)} onClearSelection={() => { setIsBulkMode(false); setSelectedGameIds([]); }} />}
        {invitingGroup && <InviteModal group={invitingGroup} onClose={() => setInvitingGroup(null)} />}
        {libraryModalGroup && <AddFromLibraryModal group={libraryModalGroup} onClose={() => setLibraryModalGroup(null)} />}
        {scoringGame && <ScoresModal game={scoringGame} onClose={() => setScoringGame(null)} />}
        {randomGameOpen && <RandomGameModal game={randomGameOpen} onClose={() => setRandomGameOpen(null)} />}
        {detailsGame && <GameDetailsModal key={detailsGame.id} game={detailsGame} onClose={() => setDetailsGame(null)} />}
      </ModalErrorBoundary>
      {confirmDialog}
    </div>
  );
}