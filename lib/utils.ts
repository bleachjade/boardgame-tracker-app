export const calculateScoreString = (input: string): number => {
    let sanitized = input.replace(/\s*[A-Za-z]+\s*/g, " ");
    sanitized = sanitized.replace(/\+\s+\+/g, "+");
    sanitized = sanitized.replace(/[^0-9+\-*/().]/g, "");
    if (!sanitized || /\*\*|\+\+|--|\/\/|\/\*/.test(sanitized)) return 0;
    sanitized = sanitized.replace(/\b0+(?=\d)/g, "");
    try {
        const total = new Function(`return ${sanitized}`)();
        return typeof total === "number" && Number.isFinite(total) ? total : 0;
    } catch {
        return 0;
    }
};

export const togglePlayerRow = (
  players: { name: string; scoreInput: string }[],
  name: string
): { name: string; scoreInput: string }[] => {
  const idx = players.findIndex((p) => p.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (idx !== -1) return players.filter((_, i) => i !== idx);
  return [...players, { name, scoreInput: "" }];
};

export const createMarkup = (html: string) => {
    if (!html) return { __html: "No description provided." };
    return { __html: html.replace(/&#10;/g, '<br/>').replace(/&mdash;/g, '—').replace(/&quot;/g, '"') };
};

export const WEIGHT_LEVELS = ["Light", "Medium Light", "Medium", "Medium Heavy", "Heavy"] as const;

// BGG weight runs 1–5; each level owns the half-point band around its number.
export const getWeightLevel = (weight: number): string =>
    WEIGHT_LEVELS[Math.min(WEIGHT_LEVELS.length, Math.max(1, Math.round(weight))) - 1];