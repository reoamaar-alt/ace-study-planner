import { classifyItem, evaluate, fillWithPercent } from "./engine";
import { hasNonMonotonicDropRisk } from "./projection";
import { roundPercent } from "./rounding";
import type { Baseline, GradeCourse, GradeItem, GradeOptions } from "./types";

/**
 * Grade-over-time series for the trajectory chart.
 *
 * History is RECONSTRUCTED from today's scores and their graded/due timestamps: it replays the
 * course grade as each score arrived. It does not know about regrades or policy changes, so the
 * UI labels it as reconstructed. Official LMS history (if stored from past syncs) is charted separately.
 */

export interface TimelinePoint {
  /** Milliseconds since epoch. */
  t: number;
  /** Reconstructed grade from recorded scores (percent). */
  actual?: number;
  /** Expected grade if remaining work earns the baseline. */
  expected?: number;
  best?: number;
  worst?: number;
  /** Best/worst band as a [low, high] tuple for range charts. */
  range?: [number, number];
  label?: string;
  itemId?: string;
}

const DAY = 86_400_000;

function ts(item: GradeItem): number | null {
  // A recorded score arrives when it was graded; a missing item hurts at its due date.
  const iso = item.gradedAt ?? item.dueAt ?? null;
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

/** Replays the current grade after each grading event (grouped by calendar day). */
export function buildGradeHistory(course: GradeCourse, options: GradeOptions = {}): TimelinePoint[] {
  const events = course.items
    .map((item) => ({ item, t: ts(item) }))
    .filter((e): e is { item: GradeItem; t: number } => {
      if (e.t === null) return false;
      const s = classifyItem(e.item);
      return s === "graded" || (s === "missing" && (options.missingPolicy ?? "zero") === "zero");
    })
    .sort((a, b) => a.t - b.t);
  if (events.length === 0) return [];

  const days = [...new Set(events.map((e) => Math.floor(e.t / DAY)))].sort((a, b) => a - b);
  const points: TimelinePoint[] = [];
  for (const day of days) {
    const cutoff = (day + 1) * DAY - 1;
    const visible = new Set(events.filter((e) => e.t <= cutoff).map((e) => e.item.id));
    // Items not yet graded by this date are treated as ungraded (not counted).
    const replay: GradeCourse = {
      ...course,
      items: course.items.map((i) => (visible.has(i.id) ? i : { ...i, score: null, missing: false })),
    };
    const r = evaluate(replay, options);
    if (r.percent !== null) points.push({ t: day * DAY + DAY / 2, actual: r.percent });
  }
  return points;
}

export interface ProjectionOptions {
  baseline?: Baseline;
  overrides?: Record<string, number>;
  now?: number;
}

/**
 * Forward-looking series: at each upcoming due date the corresponding assignment is filled in,
 * producing expected / best-case / worst-case lines. Undated open work is added in a final step.
 */
export function buildProjection(course: GradeCourse, opts: ProjectionOptions = {}, options: GradeOptions = {}): TimelinePoint[] {
  const now = opts.now ?? Date.now();
  const overrides = opts.overrides;
  const open = course.items.filter((i) => classifyItem(i, overrides) === "pending" && i.pointsPossible > 0);
  if (open.length === 0) return [];
  const showBounds = !hasNonMonotonicDropRisk(course, open.map((i) => i.id));

  const start = evaluate(course, options, { overrides });
  let basePct: number | null;
  if (opts.baseline === "exclude") basePct = null;
  else if (typeof opts.baseline === "number") basePct = opts.baseline;
  else basePct = start.rawPercent;
  if (basePct === null) return [];

  const dated = open
    .map((item) => ({ item, t: item.dueAt ? Date.parse(item.dueAt) : NaN }))
    .filter((e) => Number.isFinite(e.t))
    .sort((a, b) => a.t - b.t);
  const undated = open.filter((i) => !i.dueAt || !Number.isFinite(Date.parse(i.dueAt)));

  const points: TimelinePoint[] = [];
  const band = (worst: number, best: number): Partial<TimelinePoint> => showBounds ? { best, worst, range: [worst, best] } : {};
  const fillAt = (upTo: number, includeUndated: boolean) => {
    const included = new Set([...dated.filter((e) => e.t <= upTo).map((e) => e.item.id), ...(includeUndated ? undated.map((i) => i.id) : [])]);
    const scoped = (pct: number) => {
      const fill = fillWithPercent(pct);
      const r = evaluate(course, options, {
        overrides,
        pendingFill: (item) => (included.has(item.id) ? fill(item) : null),
      });
      return r.percent;
    };
    return { expected: scoped(basePct), best: scoped(100), worst: scoped(0) };
  };

  if (start.percent !== null) {
    points.push({ t: now, expected: start.percent, ...band(start.percent, start.percent), label: "Today" });
  }
  for (const { item, t } of dated) {
    if (t < now) continue; // overdue-but-open items are folded into the next step
    const v = fillAt(t, false);
    if (v.expected === null || v.best === null || v.worst === null) continue;
    points.push({ t, expected: v.expected, ...band(v.worst, v.best), label: item.name, itemId: item.id });
  }
  const last = points.at(-1)?.t ?? now;
  const endTs = course.items.some((i) => i.dueAt) ? last + 3 * DAY : last + 7 * DAY;
  const final = fillAt(Number.POSITIVE_INFINITY, true);
  if (final.expected !== null && final.best !== null && final.worst !== null) {
    points.push({ t: endTs, expected: final.expected, ...band(final.worst, final.best), label: "All remaining work" });
  }
  return points.map((p) => ({
    ...p,
    expected: p.expected === undefined ? undefined : roundPercent(p.expected, options),
  }));
}
