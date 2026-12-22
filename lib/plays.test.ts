import { dedupePlays, getWinningPlayers } from "./plays";
import type { GamePlay } from "./types";

const base = {
  gameId: "g1",
  bggId: "13",
  gameName: "Catan",
  playedAt: { seconds: 100 },
  loggedBy: "Ann",
  userId: "ann",
} as const;

describe("dedupePlays", () => {
  it("keeps one document per match and prefers the original", () => {
    const original: GamePlay = { ...base, id: "a", players: [], isCoop: false, playMode: "score", matchId: "m1" };
    const copy: GamePlay = { ...base, id: "b", players: [], isCoop: false, playMode: "score", matchId: "m1", isSharedCopy: true, userId: "ben" };

    expect(dedupePlays([copy, original])).toEqual([original]);
  });

  it("keeps a shared copy when it is the only copy visible", () => {
    const copy: GamePlay = { ...base, id: "b", players: [], isCoop: false, playMode: "score", isSharedCopy: true, userId: "ben" };

    expect(dedupePlays([copy])).toEqual([copy]);
  });

  it("dedupes legacy plays without a matchId by logger, game and second", () => {
    const original: GamePlay = { ...base, id: "a", players: [], isCoop: false, playMode: "score" };
    const copy: GamePlay = { ...base, id: "b", players: [], isCoop: false, playMode: "score", isSharedCopy: true, userId: "ben" };

    expect(dedupePlays([original, copy])).toHaveLength(1);
  });

  it("does not merge separate matches of the same game", () => {
    const first: GamePlay = { ...base, id: "a", players: [], isCoop: false, playMode: "score" };
    const second: GamePlay = { ...base, id: "b", players: [], isCoop: false, playMode: "score", playedAt: { seconds: 200 } };

    expect(dedupePlays([first, second])).toHaveLength(2);
  });
});

describe("getWinningPlayers", () => {
  const players = [
    { name: "Ann", score: 12 },
    { name: "Ben", score: 30 },
    { name: "Cat", score: 18 },
  ];

  it("returns the highest score by default", () => {
    expect(getWinningPlayers({ players, playMode: "score", isCoop: false }).map((p) => p.name)).toEqual(["Ben"]);
  });

  it("returns the lowest score for low-score-wins games", () => {
    expect(getWinningPlayers({ players, playMode: "score", isCoop: false, lowestWins: true }).map((p) => p.name)).toEqual(["Ann"]);
  });

  it("handles negative scores", () => {
    const negative = [{ name: "Ann", score: -5 }, { name: "Ben", score: -12 }];
    expect(getWinningPlayers({ players: negative, playMode: "score", isCoop: false }).map((p) => p.name)).toEqual(["Ann"]);
    expect(getWinningPlayers({ players: negative, playMode: "score", isCoop: false, lowestWins: true }).map((p) => p.name)).toEqual(["Ben"]);
  });

  it("returns all tied winners", () => {
    const tied = [{ name: "Ann", score: 10 }, { name: "Ben", score: 10 }, { name: "Cat", score: 3 }];
    expect(getWinningPlayers({ players: tied, playMode: "score", isCoop: false })).toHaveLength(2);
  });

  it("never crowns co-op players", () => {
    const coop = players.map((p) => ({ ...p, score: 0 }));
    expect(getWinningPlayers({ players: coop, playMode: "coop", isCoop: true })).toEqual([]);
  });

  it("uses declared winners in single-winner mode", () => {
    const declared = [
      { name: "Ann", score: 0, rawExpression: "Loss" },
      { name: "Ben", score: 1, rawExpression: "Win" },
      { name: "Cat", score: 0, rawExpression: "Loss" },
    ];
    expect(getWinningPlayers({ players: declared, playMode: "winner", isCoop: false }).map((p) => p.name)).toEqual(["Ben"]);
  });
});
