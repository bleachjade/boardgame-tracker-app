import { matchesBestPlayers, matchesPlayTime, matchesWeight } from "./libraryFilters";

describe("matchesBestPlayers", () => {
  it("matches an exact best count", () => {
    expect(matchesBestPlayers("4", 4)).toBe(true);
    expect(matchesBestPlayers("4", 3)).toBe(false);
  });

  it("matches a range", () => {
    expect(matchesBestPlayers("3-5", 3)).toBe(true);
    expect(matchesBestPlayers("3-5", 5)).toBe(true);
    expect(matchesBestPlayers("3-5", 6)).toBe(false);
  });

  it("handles comma lists and missing data", () => {
    expect(matchesBestPlayers("2, 4", 3)).toBe(true);
    expect(matchesBestPlayers(undefined, 4)).toBe(false);
    expect(matchesBestPlayers("", 4)).toBe(false);
  });
});

describe("matchesWeight", () => {
  it("filters by weight band", () => {
    expect(matchesWeight("1.5", "light")).toBe(true);
    expect(matchesWeight("2.4", "medium")).toBe(true);
    expect(matchesWeight("3.9", "heavy")).toBe(true);
    expect(matchesWeight("2.4", "heavy")).toBe(false);
  });

  it("treats unknown weight as not matching a band", () => {
    expect(matchesWeight(undefined, "light")).toBe(false);
    expect(matchesWeight("0", "medium")).toBe(false);
    expect(matchesWeight(undefined, "any")).toBe(true);
  });
});

describe("matchesPlayTime", () => {
  it("filters by play-time band", () => {
    expect(matchesPlayTime("20", "short")).toBe(true);
    expect(matchesPlayTime("45", "medium")).toBe(true);
    expect(matchesPlayTime("90", "long")).toBe(true);
    expect(matchesPlayTime("180", "epic")).toBe(true);
    expect(matchesPlayTime("90", "short")).toBe(false);
  });

  it("treats unknown time as not matching a band", () => {
    expect(matchesPlayTime(undefined, "short")).toBe(false);
    expect(matchesPlayTime(undefined, "any")).toBe(true);
  });
});
