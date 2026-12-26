import { classifyItem, evaluate, fillWithPercent, type PendingFill } from "./engine";
import { ceilTo, DEFAULT_SCALE, letterFor, roundPercent } from "./rounding";
import type { Baseline, GradeCourse, GradeItem, GradeOptions, GradeResult, GradeWarning } from "./types";

/**
 * Projection & "what do I need?" maths.
 *
 * Bisection requires a non-decreasing course grade as a score increases.
 * Unequal-point drop rules can violate this condition when the retained
 * denominator changes. Unsupported shapes are reported rather than guessed.
 */

export interface ScenarioInput {
  /** Hypothetical scores by item id. */
  overrides?: Record<string, number>;
  /** What to assume for remaining work that has no hypothetical score. Default: current average. */
  baseline?: Baseline;
}

export interface ScenarioResult extends GradeResult {
  baselineDescription: string;
}

/** Items that are still open: no score, not excused, not missing. */
export function remainingItems(course: GradeCourse, overrides?: Record<string, number>): GradeItem[] {
  return course.items.filter((i) => classifyItem(i, overrides) === "pending");
}

/** Past-due, unsubmitted items a student might still be able to recover. */
export function missingItems(course: GradeCourse, overrides?: Record<string, number>): GradeItem[] {
  return course.items.filter((i) => classifyItem(i, overrides) === "missing");
}

/** Resolves a baseline to a concrete percent (or null = leave remaining work out). */
function resolveBaseline(
  course: GradeCourse,
  overrides: Record<string, number> | undefined,
  baseline: Baseline,
  options: GradeOptions,
): { percent: number | null; description: string } {
  if (baseline === "exclude") {
    return { percent: null, description: "Remaining work is not counted." };
  }
  if (typeof baseline === "number") {
    const p = Math.min(1000, Math.max(0, baseline));
    return { percent: p, description: `Remaining work without a hypothetical score is assumed to earn ${round2(p)}%.` };
  }
  const now = evaluate(course, options, { overrides });
  if (now.rawPercent === null) {
    return { percent: null, description: "There is no graded work to base an average on, so remaining work is not counted." };
  }
  return {
    percent: now.rawPercent,
    description: `Remaining work without a hypothetical score is assumed to earn your current average (${round2(now.rawPercent)}%).`,
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function gradeWithFill(
  course: GradeCourse,
  options: GradeOptions,
  overrides: Record<string, number> | undefined,
  fillPercent: number | null,
  note?: string,
): GradeResult {
  const pendingFill: PendingFill | undefined = fillPercent === null ? undefined : fillWithPercent(fillPercent);
  return evaluate(course, options, { overrides, pendingFill, fillNote: fillPercent === null ? undefined : note });
}

/** Projected final grade: hypothetical scores plus a baseline assumption for everything else that's open. */
export function projectFinalGrade(course: GradeCourse, scenario: ScenarioInput = {}, options: GradeOptions = {}): ScenarioResult {
  const { percent, description } = resolveBaseline(course, scenario.overrides, scenario.baseline ?? "current-average", options);
  const result = gradeWithFill(course, options, scenario.overrides, percent, description);
  return { ...result, baselineDescription: description };
}

/**
 * Conservative monotonicity guard. In a points course, dropping unequal-point
 * work changes the course-wide denominator. In a weighted course, drop-lowest
 * alone maximizes each group's ratio, but subsequent drop-highest selection
 * can introduce discontinuities. Equal-point drops keep denominators fixed.
 * Consider all non-excluded group entries, even if some are not yet graded.
 */
export function hasNonMonotonicDropRisk(course: GradeCourse, changingIds: readonly string[]): boolean {
  const changing = new Set(changingIds);
  const weighted = course.scheme === "weighted" && course.groups.some((g) => (g.weight ?? 0) > 0);
  return course.groups.some((g) => {
    if (weighted && !(g.weight && g.weight > 0)) return false;
    if (!((g.dropHighest ?? 0) >= 1 || (!weighted && (g.dropLowest ?? 0) >= 1))) return false;
    const items = course.items.filter((i) => i.groupId === g.id && !i.excused && !i.omitFromFinal);
    if (!items.some((i) => changing.has(i.id))) return false;
    const caps = new Set(items.filter((i) => !i.extraCredit && i.pointsPossible > 0).map((i) => i.pointsPossible));
    return caps.size > 1;
  });
}

const DROP_RISK_MESSAGE = "Unequal-point drop rules can make the grade decrease as a score rises. Ace cannot safely calculate a required score or guaranteed range for this setup. Try individual hypothetical scores instead.";

export interface Bounds {
  current: GradeResult;
  /** Whether the endpoint scenarios are guaranteed extrema. */
  endpointsAreBounds: boolean;
  /** Everything still open scores 0. */
  worst: GradeResult;
  /** Everything still open scores full marks. */
  best: GradeResult;
}

/** Endpoint scenarios with hypothetical scores held fixed; extrema only if endpointsAreBounds. */
export function gradeBounds(course: GradeCourse, overrides?: Record<string, number>, options: GradeOptions = {}): Bounds {
  return {
    current: evaluate(course, options, { overrides }),
    endpointsAreBounds: !hasNonMonotonicDropRisk(course, remainingItems(course, overrides).map((i) => i.id)),
    worst: gradeWithFill(course, options, overrides, 0, "Every remaining assignment is assumed to score 0%."),
    best: gradeWithFill(course, options, overrides, 100, "Every remaining assignment is assumed to score 100%."),
  };
}

/** Highest grade still mathematically possible (all open work at full marks). */
export function maxPossibleGrade(course: GradeCourse, overrides?: Record<string, number>, options: GradeOptions = {}) {
  const bounds = gradeBounds(course, overrides, options);
  const r = bounds.best;
  return { percent: bounds.endpointsAreBounds ? r.percent : null, letter: bounds.endpointsAreBounds ? r.letter : null, result: bounds.endpointsAreBounds ? r : null };
}

/** Lowest grade still possible (all open work at zero). */
export function minPossibleGrade(course: GradeCourse, overrides?: Record<string, number>, options: GradeOptions = {}) {
  const bounds = gradeBounds(course, overrides, options);
  const r = bounds.worst;
  return { percent: bounds.endpointsAreBounds ? r.percent : null, letter: bounds.endpointsAreBounds ? r.letter : null, result: bounds.endpointsAreBounds ? r : null };
}

// ---------------------------------------------------------------------------------------------
// Required score
// ---------------------------------------------------------------------------------------------

export type RequirementStatus =
  /** Even a zero keeps the target reachable — it's already secured. */
  | "secured"
  | "achievable"
  | "impossible"
  /** The assignment cannot move the grade (e.g. worth 0% of it). */
  | "no-effect"
  | "not-computable";

export interface RequirementContext extends ScenarioInput {
  options?: GradeOptions;
}

export interface RequiredScoreResult {
  status: RequirementStatus;
  target: number;
  itemId: string;
  /** Points needed on the assignment, rounded UP to 0.01 so it never under-reports. */
  requiredScore: number | null;
  /** The same requirement as a percent of the assignment's points. */
  requiredPercent: number | null;
  pointsPossible: number;
  gradeIfZero: number | null;
  gradeIfFull: number | null;
  assumptions: string[];
  warnings: GradeWarning[];
}

const EPS = 1e-9;
/** The engine's "N hypothetical score(s) included" line; solver results describe the target item separately. */
const HYPOTHETICAL_NOTE = /^\d+ hypothetical scores? (is|are) included\./;

/**
 * Deliberately CONSERVATIVE: the unrounded grade must reach the target. We never assume the school
 * rounds 89.5 up to 90, because an app that under-promises is safer for a student than one that over-promises.
 */
function meets(raw: number, target: number, _options: GradeOptions): boolean {
  return raw >= target - EPS;
}

/** Finds the smallest x in [0, cap] with meets(f(x)); f must be non-decreasing. */
function solveSmallest(f: (x: number) => number | null, cap: number, target: number, options: GradeOptions): number | null {
  let lo = 0;
  let hi = cap;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    const v = f(mid);
    if (v !== null && meets(v, target, options)) hi = mid;
    else lo = mid;
  }
  // Round UP to a friendly step, then re-verify (rounded values can straddle the threshold).
  let x = Math.min(cap, ceilTo(hi));
  for (let guard = 0; guard < 200; guard++) {
    const v = f(x);
    if (v !== null && meets(v, target, options)) return x;
    if (x >= cap) return null;
    x = Math.min(cap, x + 0.01);
  }
  return null;
}

/** Score needed on ONE remaining assignment to reach `target` percent. */
export function requiredScoreForTarget(
  course: GradeCourse,
  itemId: string,
  target: number,
  ctx: RequirementContext = {},
): RequiredScoreResult {
  const options = ctx.options ?? {};
  const item = course.items.find((i) => i.id === itemId);
  const base: RequiredScoreResult = {
    status: "not-computable",
    target,
    itemId,
    requiredScore: null,
    requiredPercent: null,
    pointsPossible: item?.pointsPossible ?? 0,
    gradeIfZero: null,
    gradeIfFull: null,
    assumptions: [],
    warnings: [],
  };
  const fail = (code: string, message: string): RequiredScoreResult => ({
    ...base,
    warnings: [{ code, severity: "warning", message }],
  });

  if (!Number.isFinite(target)) return fail("invalid-target", "Enter a finite target percentage.");
  if (!item) return fail("unknown-item", "That assignment isn't part of this course.");
  const status = classifyItem(item, ctx.overrides);
  if (status === "graded") return fail("already-graded", "This assignment is already graded.");
  if (status === "excused" || status === "excluded") return fail("not-counted", "This assignment doesn't count toward the grade.");
  if (!Number.isFinite(item.pointsPossible) || item.pointsPossible <= 0) {
    return fail("zero-points", "This assignment is worth 0 points, so it can't be solved for a required score.");
  }

  if (hasNonMonotonicDropRisk(course, [itemId])) return fail("non-monotonic-drops", DROP_RISK_MESSAGE);

  const overrides = { ...(ctx.overrides ?? {}) };
  delete overrides[itemId];
  const { percent: fill, description } = resolveBaseline(course, overrides, ctx.baseline ?? "current-average", options);
  const cap = item.pointsPossible;

  const f = (score: number): number | null => {
    const r = gradeWithFill(course, options, { ...overrides, [itemId]: score }, fill, description);
    return r.rawPercent;
  };
  const atZero = f(0);
  const atFull = f(cap);
  const detail = gradeWithFill(course, options, { ...overrides, [itemId]: cap }, fill, description);
  const assumptions = [...detail.assumptions.filter((a) => !HYPOTHETICAL_NOTE.test(a)), `Target: ${target}%. No rounding in your favour is assumed: the unrounded grade must reach the target.`];
  const warnings = detail.warnings;
  const common = {
    ...base,
    pointsPossible: cap,
    gradeIfZero: atZero === null ? null : roundPercent(atZero, options),
    gradeIfFull: atFull === null ? null : roundPercent(atFull, options),
    assumptions,
    warnings,
  };

  if (atZero === null || atFull === null) {
    return { ...common, status: "not-computable" };
  }
  if (atFull - atZero < EPS) {
    return { ...common, status: meets(atZero, target, options) ? "secured" : "no-effect", requiredScore: meets(atZero, target, options) ? 0 : null, requiredPercent: meets(atZero, target, options) ? 0 : null };
  }
  if (meets(atZero, target, options)) {
    return { ...common, status: "secured", requiredScore: 0, requiredPercent: 0 };
  }
  if (!meets(atFull, target, options)) {
    return { ...common, status: "impossible" };
  }
  const score = solveSmallest(f, cap, target, options);
  if (score === null) return { ...common, status: "impossible" };
  return {
    ...common,
    status: "achievable",
    requiredScore: score,
    requiredPercent: Math.min(100, ceilTo((score / cap) * 100)),
  };
}

export interface RequiredAverageResult {
  status: RequirementStatus;
  target: number;
  itemIds: string[];
  /** Uniform percent of points needed on every listed assignment. */
  requiredPercent: number | null;
  perItem: { id: string; name?: string; pointsPossible: number; requiredScore: number }[];
  gradeIfZero: number | null;
  gradeIfFull: number | null;
  assumptions: string[];
  warnings: GradeWarning[];
}

/** Average percent needed across several remaining assignments to reach `target`. */
export function requiredAverageForTarget(
  course: GradeCourse,
  itemIds: string[],
  target: number,
  ctx: RequirementContext = {},
): RequiredAverageResult {
  const options = ctx.options ?? {};
  const chosen = [...new Set(itemIds)]
    .map((id) => course.items.find((i) => i.id === id))
    .filter((i): i is GradeItem => !!i && Number.isFinite(i.pointsPossible) && i.pointsPossible > 0)
    .filter((i) => {
      const s = classifyItem(i, ctx.overrides);
      return s === "pending" || s === "missing";
    });
  const base: RequiredAverageResult = {
    status: "not-computable",
    target,
    itemIds: chosen.map((i) => i.id),
    requiredPercent: null,
    perItem: [],
    gradeIfZero: null,
    gradeIfFull: null,
    assumptions: [],
    warnings: [],
  };
  if (!Number.isFinite(target)) return { ...base, warnings: [{ code: "invalid-target", severity: "warning", message: "Enter a finite target percentage." }] };
  if (chosen.length === 0) {
    return { ...base, warnings: [{ code: "nothing-remaining", severity: "info", message: "There is no remaining graded work to solve for." }] };
  }

  if (hasNonMonotonicDropRisk(course, chosen.map((i) => i.id))) {
    return { ...base, warnings: [{ code: "non-monotonic-drops", severity: "warning", message: DROP_RISK_MESSAGE }] };
  }

  const overrides = { ...(ctx.overrides ?? {}) };
  for (const i of chosen) delete overrides[i.id];
  const { percent: fill, description } = resolveBaseline(course, overrides, ctx.baseline ?? "current-average", options);
  const apply = (p: number) => Object.fromEntries(chosen.map((i) => [i.id, (p / 100) * i.pointsPossible]));
  const f = (p: number): number | null => gradeWithFill(course, options, { ...overrides, ...apply(p) }, fill, description).rawPercent;

  const atZero = f(0);
  const atFull = f(100);
  const detail = gradeWithFill(course, options, { ...overrides, ...apply(100) }, fill, description);
  const common = {
    ...base,
    gradeIfZero: atZero === null ? null : roundPercent(atZero, options),
    gradeIfFull: atFull === null ? null : roundPercent(atFull, options),
    assumptions: [
      `The same percentage is assumed on each of the ${chosen.length} selected assignment${chosen.length > 1 ? "s" : ""}.`,
      ...detail.assumptions.filter((a) => !HYPOTHETICAL_NOTE.test(a)),
    ],
    warnings: detail.warnings,
  };
  if (atZero === null || atFull === null) return common;

  const perItem = (p: number) =>
    chosen.map((i) => ({ id: i.id, name: i.name, pointsPossible: i.pointsPossible, requiredScore: Math.min(i.pointsPossible, ceilTo((p / 100) * i.pointsPossible)) }));

  if (atFull - atZero < EPS) {
    const ok = meets(atZero, target, options);
    return { ...common, status: ok ? "secured" : "no-effect", requiredPercent: ok ? 0 : null, perItem: ok ? perItem(0) : [] };
  }
  if (meets(atZero, target, options)) return { ...common, status: "secured", requiredPercent: 0, perItem: perItem(0) };
  if (!meets(atFull, target, options)) return { ...common, status: "impossible" };
  const p = solveSmallest(f, 100, target, options);
  if (p === null) return { ...common, status: "impossible" };
  return { ...common, status: "achievable", requiredPercent: p, perItem: perItem(p) };
}

/** Minimum average on all remaining work needed to reach the passing threshold. */
export function minimumToPass(
  course: GradeCourse,
  passingPercent: number,
  ctx: RequirementContext = {},
): RequiredAverageResult {
  const ids = remainingItems(course, ctx.overrides).map((i) => i.id);
  if (!Number.isFinite(passingPercent)) return requiredAverageForTarget(course, ids, passingPercent, ctx);
  if (ids.length === 0) {
    const now = evaluate(course, ctx.options ?? {}, { overrides: ctx.overrides });
    const ok = now.rawPercent !== null && meets(now.rawPercent, passingPercent, ctx.options ?? {});
    return {
      status: now.percent === null ? "not-computable" : ok ? "secured" : "impossible",
      target: passingPercent,
      itemIds: [],
      requiredPercent: ok ? 0 : null,
      perItem: [],
      gradeIfZero: now.percent,
      gradeIfFull: now.percent,
      assumptions: ["No graded work remains, so the grade can no longer change. The unrounded grade is compared with the passing threshold."],
      warnings: now.warnings,
    };
  }
  return requiredAverageForTarget(course, ids, passingPercent, ctx);
}

// ---------------------------------------------------------------------------------------------
// Impact ranking
// ---------------------------------------------------------------------------------------------

export interface ImpactEntry {
  itemId: string;
  name?: string;
  dueAt?: string | null;
  pointsPossible: number;
  /** Percentage points between scoring 100% and 0% on this assignment. */
  swing: number;
  gradeIfFull: number;
  gradeIfZero: number;
  status: "upcoming" | "missing";
}

/**
 * Ranks remaining assignments by how far they can move the course grade
 * (grade at 100% minus grade at 0%, everything else at the baseline).
 */
export function rankImpact(
  course: GradeCourse,
  ctx: RequirementContext & { includeMissing?: boolean } = {},
): ImpactEntry[] {
  const options = ctx.options ?? {};
  const candidates: { item: GradeItem; status: ImpactEntry["status"] }[] = [
    ...remainingItems(course, ctx.overrides).map((item) => ({ item, status: "upcoming" as const })),
    ...(ctx.includeMissing ? missingItems(course, ctx.overrides).map((item) => ({ item, status: "missing" as const })) : []),
  ].filter((c) => c.item.pointsPossible > 0);

  const out: ImpactEntry[] = [];
  for (const { item, status } of candidates) {
    if (hasNonMonotonicDropRisk(course, [item.id])) continue;
    const overrides = { ...(ctx.overrides ?? {}) };
    delete overrides[item.id];
    const { percent: fill, description } = resolveBaseline(course, overrides, ctx.baseline ?? "current-average", options);
    const hi = gradeWithFill(course, options, { ...overrides, [item.id]: item.pointsPossible }, fill, description).rawPercent;
    const lo = gradeWithFill(course, options, { ...overrides, [item.id]: 0 }, fill, description).rawPercent;
    if (hi === null || lo === null) continue;
    out.push({
      itemId: item.id,
      name: item.name,
      dueAt: item.dueAt,
      pointsPossible: item.pointsPossible,
      swing: round2(hi - lo),
      gradeIfFull: roundPercent(hi, options),
      gradeIfZero: roundPercent(lo, options),
      status,
    });
  }
  return out.sort((a, b) => b.swing - a.swing || (a.dueAt ?? "9").localeCompare(b.dueAt ?? "9"));
}

// ---------------------------------------------------------------------------------------------
// Final exam with a weight the LMS doesn't model
// ---------------------------------------------------------------------------------------------

export interface FinalExamInput {
  /** Current percent BEFORE the final. */
  currentPercent: number;
  /** Percent of the whole course grade the final is worth (0–100). */
  weightPercent: number;
  target: number;
  /** Highest exam percent allowed (100, or more when extra credit is offered). */
  maxExamPercent?: number;
}

export interface FinalExamResult {
  status: RequirementStatus;
  requiredExamPercent: number | null;
  /** Grade if the student scores 0 / the maximum on the exam. */
  gradeIfZero: number;
  gradeIfMax: number;
  assumptions: string[];
  warnings: GradeWarning[];
}

/**
 * The classic "what do I need on the final?" formula:
 *   course = (1 − w) × current + w × exam   ⇒   exam = (target − (1 − w) × current) / w
 * Handles w = 0 (exam cannot help), w = 1 (exam IS the grade), targets already secured and impossible targets.
 */
export function requiredOnFinalExam(input: FinalExamInput): FinalExamResult {
  const { currentPercent, weightPercent, target } = input;
  const maxExam = input.maxExamPercent ?? 100;
  const warnings: GradeWarning[] = [];
  const assumptions = [
    `The final exam is worth ${round2(weightPercent)}% of the course grade; everything before it is worth ${round2(100 - weightPercent)}% and stays at ${round2(currentPercent)}%.`,
    "Formula: course = (1 − weight) × current + weight × exam.",
    "No rounding in your favour is assumed: the unrounded grade must reach the target.",
  ];
  const bad = ![currentPercent, weightPercent, target, maxExam].every(Number.isFinite) || weightPercent < 0 || weightPercent > 100 || maxExam < 0;
  if (bad) {
    return {
      status: "not-computable",
      requiredExamPercent: null,
      gradeIfZero: NaN,
      gradeIfMax: NaN,
      assumptions,
      warnings: [{ code: "invalid-input", severity: "warning", message: "Enter finite grades and an exam maximum of at least 0%, with a final-exam weight between 0% and 100%." }],
    };
  }
  const w = weightPercent / 100;
  const gradeIfZero = (1 - w) * currentPercent;
  const gradeIfMax = (1 - w) * currentPercent + w * maxExam;
  const r = { gradeIfZero: round2(gradeIfZero), gradeIfMax: round2(gradeIfMax), assumptions, warnings };
  if (w === 0) {
    const ok = meets(currentPercent, target, {});
    return { ...r, status: ok ? "secured" : "no-effect", requiredExamPercent: ok ? 0 : null };
  }
  if (meets(gradeIfZero, target, {})) return { ...r, status: "secured", requiredExamPercent: 0 };
  if (!meets(gradeIfMax, target, {})) return { ...r, status: "impossible", requiredExamPercent: null };
  let need = ceilTo((target - (1 - w) * currentPercent) / w);
  // Guard against rounding edge cases.
  while (!meets((1 - w) * currentPercent + w * need, target, {}) && need < maxExam) need = ceilTo(need + 0.01);
  return { ...r, status: "achievable", requiredExamPercent: Math.min(maxExam, need) };
}

export { letterFor, DEFAULT_SCALE };

