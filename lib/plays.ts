import type { FirestoreDate } from "@/lib/types";

type PlayLike = {
  id: string;
  bggId?: string | null;
  loggedBy?: string;
  playedAt?: FirestoreDate;
  isSharedCopy?: boolean;
  matchId?: string;
};

type ScoredPlayer = { name?: string; score?: number | string; rawExpression?: string };

type ScorablePlay<T extends ScoredPlayer> = {
  players?: T[];
  playMode?: string;
  isCoop?: boolean;
  lowestWins?: boolean;
};

export function isCoopPlay(play: { isCoop?: boolean; playMode?: string }): boolean {
  return Boolean(play.isCoop) || play.playMode === "coop";
}

// A saved match can exist as several documents: the original plus one "shared
// copy" per matched player account. New plays carry a matchId; older ones are
// matched by logger + game + commit second.
export function playDedupeKey(play: PlayLike): string {
  if (play.matchId) return `match:${play.matchId}`;
  const seconds = play.playedAt?.seconds ?? 0;
  if (seconds > 0) return `legacy:${play.bggId}:${play.loggedBy}:${seconds}`;
  return `id:${play.id}`;
}

export function dedupePlays<T extends PlayLike>(plays: T[]): T[] {
  const byKey = new Map<string, T>();
  for (const play of plays) {
    const key = playDedupeKey(play);
    const existing = byKey.get(key);
    // Prefer the original document over a shared copy.
    if (!existing || (existing.isSharedCopy && !play.isSharedCopy)) byKey.set(key, play);
  }
  return Array.from(byKey.values());
}

export function getWinningPlayers<T extends ScoredPlayer>(play: ScorablePlay<T>): T[] {
  const players = Array.isArray(play.players) ? play.players : [];
  if (players.length === 0 || isCoopPlay(play)) return [];

  if (play.playMode === "winner") {
    const declared = players.filter((p) => p.rawExpression === "Win");
    return declared.length > 0 ? declared : players.filter((p) => Number(p.score) === 1);
  }

  const scores = players.map((p) => Number(p.score) || 0);
  const target = play.lowestWins ? Math.min(...scores) : Math.max(...scores);
  return players.filter((p) => (Number(p.score) || 0) === target);
}
