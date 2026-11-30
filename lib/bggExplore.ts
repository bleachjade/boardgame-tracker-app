export type ExploreGame = {
  id: string;
  name: string;
  image: string | null;
  year: string | null;
  rank: number;
  delta: number | null;
  description: string | null;
};

const LIMIT = 12;

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;

const toNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
};

const toText = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

const cleanDescription = (value: unknown): string | null => {
  const text = toText(value);
  if (!text) return null;
  const plain = text.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
  return plain ? plain.slice(0, 180) : null;
};

const pickImage = (images: unknown, fallback: unknown): string | null => {
  const square = asRecord(asRecord(images)?.square100);
  return toText(square?.["src@2x"]) ?? toText(square?.src) ?? toText(fallback);
};

export const getWeekStart = (offsetDays: number, now: Date = new Date()): string => {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7) - offsetDays));
  return date.toISOString().slice(0, 10);
};

export const normalizeHotness = (payload: unknown): ExploreGame[] => {
  const items = asRecord(payload)?.items;
  if (!Array.isArray(items)) return [];

  return items.slice(0, LIMIT).flatMap((raw, index) => {
    const item = asRecord(raw);
    const id = String(item?.objectid ?? item?.id ?? "");
    const name = toText(item?.name);
    if (!id || !name) return [];

    return [{
      id,
      name,
      image: pickImage(item?.images, item?.imageurl),
      year: toNumber(item?.yearpublished)?.toString() ?? null,
      rank: index + 1,
      delta: toNumber(item?.delta),
      description: cleanDescription(item?.description),
    }];
  });
};

export const normalizeTrend = (payload: unknown): ExploreGame[] => {
  const items = asRecord(payload)?.items;
  if (!Array.isArray(items)) return [];

  const games: ExploreGame[] = [];
  for (const [index, raw] of items.entries()) {
    const item = asRecord(raw);
    const nested = asRecord(item?.item);
    const id = String(nested?.id ?? item?.id ?? "");
    const name = toText(nested?.name);
    if (nested?.type !== "thing" || !id || !name) continue;

    const descriptors = Array.isArray(nested.descriptors) ? nested.descriptors : [];
    const year = descriptors.find((value): value is string => typeof value === "string" && /^\d{4}$/.test(value)) ?? null;

    games.push({
      id,
      name,
      image: pickImage(nested.imageSets, null),
      year,
      rank: toNumber(item?.rank) ?? index + 1,
      delta: toNumber(item?.delta),
      description: cleanDescription(item?.description),
    });
    if (games.length === LIMIT) break;
  }
  return games;
};
