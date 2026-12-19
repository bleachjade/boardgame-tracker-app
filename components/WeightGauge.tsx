import { getWeightLevel } from "@/lib/utils";

export const WEIGHT_COLORS = ["text-emerald-500", "text-lime-500", "text-amber-500", "text-orange-500", "text-red-500"] as const;

// BGG weight: 1 (light) – 5 (heavy). 0 means "not enough ratings yet".
export const weightMeta = (raw?: string) => {
  const value = Number.parseFloat(raw || "");
  if (!Number.isFinite(value) || value <= 0) return null;
  const step = Math.min(5, Math.max(1, Math.round(value)));
  return { value, level: getWeightLevel(value), color: WEIGHT_COLORS[step - 1] };
};

export function WeightGauge({ weight }: { weight: number }) {
  // Needle sweeps from 9 o'clock (light, 1) to 3 o'clock (heavy, 5).
  const angle = Math.PI * (1 - (Math.min(5, Math.max(1, weight)) - 1) / 4);
  return (
    <svg viewBox="0 0 24 14" width="20" height="12" aria-hidden="true" className="shrink-0">
      <path d="M2 12 A10 10 0 0 1 22 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.35" />
      <line x1="12" y1="12" x2={12 + 7.5 * Math.cos(angle)} y2={12 - 7.5 * Math.sin(angle)} stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="12" r="1.7" fill="currentColor" />
    </svg>
  );
}
