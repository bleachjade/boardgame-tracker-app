export type WeightFilter = "any" | "light" | "medium" | "heavy";
export type TimeFilter = "any" | "short" | "medium" | "long" | "epic";

// BGG stores the best player count as "4", "3-4" or sometimes "3, 4".
export function matchesBestPlayers(bestPlayers: string | undefined, count: number): boolean {
  if (!bestPlayers) return false;
  const numbers = bestPlayers.match(/\d+/g)?.map(Number) ?? [];
  if (numbers.length === 0) return false;
  return count >= Math.min(...numbers) && count <= Math.max(...numbers);
}

export function matchesWeight(weight: string | undefined, filter: WeightFilter): boolean {
  if (filter === "any") return true;
  const value = Number.parseFloat(weight || "");
  if (!Number.isFinite(value) || value <= 0) return false;
  if (filter === "light") return value < 2;
  if (filter === "medium") return value >= 2 && value < 3;
  return value >= 3;
}

// playTime is the average/expected minutes stored on the game.
export function matchesPlayTime(playTime: string | undefined, filter: TimeFilter): boolean {
  if (filter === "any") return true;
  const value = Number.parseFloat(playTime || "");
  if (!Number.isFinite(value) || value <= 0) return false;
  if (filter === "short") return value <= 30;
  if (filter === "medium") return value > 30 && value <= 60;
  if (filter === "long") return value > 60 && value <= 120;
  return value > 120;
}
