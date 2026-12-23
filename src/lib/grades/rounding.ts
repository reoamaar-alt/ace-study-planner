import type { GradeBand, GradeOptions } from "./types";

/** Canvas' default grading scheme. Used only when the LMS does not expose the school's own scale. */
export const DEFAULT_SCALE: GradeBand[] = [
  { label: "A", min: 94 },
  { label: "A-", min: 90 },
  { label: "B+", min: 87 },
  { label: "B", min: 84 },
  { label: "B-", min: 80 },
  { label: "C+", min: 77 },
  { label: "C", min: 74 },
  { label: "C-", min: 70 },
  { label: "D+", min: 67 },
  { label: "D", min: 64 },
  { label: "D-", min: 61 },
  { label: "F", min: 0 },
];

// Compensates for binary floating point (89.995 * 100 = 8999.499999999999).
const EPS = 1e-9;

export function roundValue(value: number, decimals = 2, mode: GradeOptions["rounding"] = "half-up"): number {
  if (mode === "none") return value;
  const f = 10 ** decimals;
  const scaled = value * f;
  const r = mode === "floor" ? Math.floor(scaled + EPS) : Math.round(scaled + EPS);
  return r / f;
}

export function roundPercent(value: number, options: GradeOptions = {}): number {
  return roundValue(value, options.decimals ?? 2, options.rounding ?? "half-up");
}

/** Letter grade for a percent. Uses the already-rounded percent, like Canvas does. */
export function letterFor(percent: number, scale: GradeBand[] = DEFAULT_SCALE): string {
  const sorted = [...scale].sort((a, b) => b.min - a.min);
  for (const band of sorted) if (percent >= band.min) return band.label;
  return sorted.at(-1)?.label ?? "F";
}

/** Smallest multiple of `step` that is >= value (so "you need 84.5" never under-reports). */
export function ceilTo(value: number, step = 0.01): number {
  const f = Math.round(1 / step);
  return Math.ceil(value * f - EPS) / f;
}
