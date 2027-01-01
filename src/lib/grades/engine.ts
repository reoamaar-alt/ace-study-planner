import { applyDrops, type DropEntry } from "./drops";
import { DEFAULT_SCALE, letterFor, roundPercent } from "./rounding";
import type {
  Confidence,
  GradeCourse,
  GradeGroup,
  GradeItem,
  GradeOptions,
  GradeResult,
  GradeWarning,
  GroupBreakdown,
} from "./types";

export type ItemStatus = "graded" | "hypothetical" | "missing" | "pending" | "excused" | "excluded";

/** Returns the score to assume for a still-pending item, or `null` to leave it out of the math. */
export type PendingFill = (item: GradeItem) => number | null;

export interface EvaluateInput {
  /** Hypothetical scores by item id. They win over recorded scores. */
  overrides?: Record<string, number>;
  pendingFill?: PendingFill;
  /** One sentence describing `pendingFill`, shown in the assumptions list. */
  fillNote?: string;
}

const UNGROUPED = "__ungrouped__";

/** How an item participates in the calculation. */
export function classifyItem(item: GradeItem, overrides?: Record<string, number>): ItemStatus {
  if (item.omitFromFinal) return "excluded";
  if (item.excused) return "excused";
  if (overrides && Object.prototype.hasOwnProperty.call(overrides, item.id)) return "hypothetical";
  if (item.score !== null && item.score !== undefined) return "graded";
  if (item.missing) return "missing";
  return "pending";
}

/** Fill helper: assume `percent` of the points possible on pending work. */
export function fillWithPercent(percent: number): PendingFill {
  return (item) => (item.pointsPossible > 0 ? (percent / 100) * item.pointsPossible : null);
}

const FLAG_MESSAGES: Record<string, { severity: GradeWarning["severity"]; message: string }> = {
  "groups-unavailable": {
    severity: "critical",
    message:
      "Your school system did not share assignment groups or weights for this course, so this estimate may be far from the official grade.",
  },
  "scores-partial": {
    severity: "warning",
    message: "Some scores could not be read from your school system, so this estimate may be incomplete.",
  },
  "grades-hidden": {
    severity: "info",
    message: "Your school hides official grades for this course. Only this app's estimate is available.",
  },
};

interface Entry extends DropEntry {
  groupKey: string;
}

export function evaluate(course: GradeCourse, options: GradeOptions = {}, input: EvaluateInput = {}): GradeResult {
  const missingPolicy = options.missingPolicy ?? "zero";
  const normalizeWeights = options.weightPolicy === "normalize";
  const warnings: GradeWarning[] = [];
  const assumptions: string[] = [];
  const warn = (code: string, severity: GradeWarning["severity"], message: string) => {
    if (!warnings.some((w) => w.code === code)) warnings.push({ code, severity, message });
  };

  for (const flag of course.dataFlags ?? []) {
    const known = FLAG_MESSAGES[flag];
    warn(flag, known?.severity ?? "warning", known?.message ?? `The school system reported limited data (${flag}).`);
  }

  // ---- classify every item and turn counted items into entries -------------------------------
  const counts = { graded: 0, hypothetical: 0, missing: 0, excused: 0, pending: 0 };
  const entries: Entry[] = [];
  const knownGroupIds = new Set(course.groups.map((g) => g.id));
  let zeroPointCounted = false;
  let ungroupedCounted = 0;

  for (const item of course.items) {
    const status = classifyItem(item, input.overrides);
    let score: number | null = null;
    switch (status) {
      case "excluded":
      case "excused":
        counts.excused++;
        continue;
      case "graded":
        counts.graded++;
        score = item.score;
        break;
      case "hypothetical":
        counts.hypothetical++;
        score = input.overrides?.[item.id] ?? null;
        break;
      case "missing":
        counts.missing++;
        score = missingPolicy === "zero" ? 0 : null;
        break;
      case "pending":
        counts.pending++;
        score = input.pendingFill ? input.pendingFill(item) : null;
        break;
    }
    if (score === null || !Number.isFinite(score)) continue;

    const extra = Boolean(item.extraCredit) || item.pointsPossible <= 0;
    if (item.pointsPossible <= 0 && score > 0) zeroPointCounted = true;
    if (extra && item.pointsPossible <= 0 && score === 0) continue; // 0/0: nothing to count
    const inGroup = item.groupId !== null && knownGroupIds.has(item.groupId);
    if (!inGroup) ungroupedCounted++;
    entries.push({
      id: item.id,
      earned: score,
      possible: extra ? 0 : item.pointsPossible,
      groupKey: inGroup ? (item.groupId as string) : UNGROUPED,
    });
  }

  // ---- decide the effective scheme ------------------------------------------------------------
  const weightSum = course.groups.reduce((s, g) => s + (g.weight ?? 0), 0);
  const weightsUsable = course.groups.some((g) => (g.weight ?? 0) > 0);
  let scheme = course.scheme;
  if (scheme === "weighted" && !weightsUsable) {
    if (!normalizeWeights) scheme = "points";
    warn(
      "weights-missing",
      "critical",
      normalizeWeights
        ? "Enter a positive category weight to calculate a weighted grade."
        : "This course looks weighted, but your school system did not share the group weights. Falling back to a plain points total, which is likely different from the official grade.",
    );
  }
  if (scheme === "weighted") {
    const anyNullWithWork = course.groups.some((g) => g.weight === null && entries.some((e) => e.groupKey === g.id));
    if (anyNullWithWork) {
      warn("weights-partial", "warning", "Some assignment groups have no weight, so their work is left out of this estimate.");
    }
    if (Math.abs(weightSum - 100) > 0.01 && weightsUsable) {
      warn(
        "weights-not-100",
        weightSum > 100 && !normalizeWeights ? "info" : "warning",
        weightSum > 100
          ? normalizeWeights
            ? `Group weights add up to ${round2(weightSum)}%. Active positive weights are normalized; check your syllabus before relying on this estimate.`
            : `Group weights add up to ${round2(weightSum)}%, which implies extra-credit weight; the estimate can exceed 100%.`
          : `Group weights add up to only ${round2(weightSum)}%. Groups without graded work are left out and the remaining weights are rescaled, like most systems do.`,
      );
    }
    if (ungroupedCounted > 0) {
      warn("ungrouped-items", "warning", "Some assignments have no group and are left out of this weighted estimate.");
    }
  }

  // ---- group-level math (drops apply in both schemes) -----------------------------------------
  const groupDefs: GradeGroup[] = [...course.groups];
  if (entries.some((e) => e.groupKey === UNGROUPED)) {
    groupDefs.push({ id: UNGROUPED, name: "Ungrouped", weight: null });
  }
  const breakdowns: GroupBreakdown[] = [];
  const allDropped: string[] = [];
  let usedDropHighest = false;

  for (const g of groupDefs) {
    const mine = entries.filter((e) => e.groupKey === g.id);
    const dropLowest = g.dropLowest ?? 0;
    const dropHighest = g.dropHighest ?? 0;
    const { kept, dropped } = applyDrops(mine, dropLowest, dropHighest, new Set(g.neverDrop ?? []));
    if (dropHighest > 0 && dropped.length > 0) usedDropHighest = true;
    if (dropLowest > 0 || dropHighest > 0) {
      assumptions.push(
        `${g.name}: ${[dropLowest > 0 ? `lowest ${dropLowest}` : "", dropHighest > 0 ? `highest ${dropHighest}` : ""]
          .filter(Boolean)
          .join(" and ")} score${dropLowest + dropHighest > 1 ? "s are" : " is"} dropped${
          dropped.length > 0 ? ` (currently ${dropped.length} dropped)` : " once there is enough graded work"
        }.`,
      );
    }
    const earned = kept.reduce((s, e) => s + e.earned, 0);
    const possible = kept.reduce((s, e) => s + e.possible, 0);
    allDropped.push(...dropped.map((d) => d.id));
    breakdowns.push({
      id: g.id,
      name: g.name,
      weight: g.weight,
      earned,
      possible,
      percent: possible > 0 ? (earned / possible) * 100 : null,
      countedItems: kept.length,
      droppedItemIds: dropped.map((d) => d.id),
      effectiveWeight: null,
    });
  }
  if (usedDropHighest) {
    warn("drop-highest-approx", "info", "\"Drop highest\" rules are applied approximately; schools break ties in different ways.");
  }

  // ---- aggregate ------------------------------------------------------------------------------
  let raw: number | null = null;
  const totalEarned = breakdowns.reduce((s, b) => s + b.earned, 0);
  const totalPossible = breakdowns.reduce((s, b) => s + b.possible, 0);

  if (scheme === "weighted") {
    const contributing = breakdowns.filter((b) => b.id !== UNGROUPED && (b.weight ?? 0) > 0 && b.possible > 0);
    for (const b of breakdowns) {
      if (b.id !== UNGROUPED && b.possible === 0 && b.earned > 0) {
        warn("extra-credit-only-group", "info", `"${b.name}" only has extra-credit points, which a percentage-weighted group cannot express.`);
      }
    }
    const relevant = contributing.reduce((s, b) => s + (b.weight ?? 0), 0);
    // The LMS convention allows bonus category weights above 100%. The manual
    // calculator instead treats entered weights as relative shares.
    const denom = normalizeWeights ? relevant : Math.min(100, relevant);
    if (denom > 0) {
      raw = contributing.reduce((s, b) => s + (b.percent as number) * (b.weight as number), 0) / denom;
      for (const b of contributing) b.effectiveWeight = ((b.weight as number) / denom) * 100;
    }
    assumptions.unshift(
      normalizeWeights
        ? "Weighted by assignment group: each group's percentage is multiplied by its weight, then divided by the sum of graded positive weights. Ungraded and zero-weight groups are excluded."
        : "Weighted by assignment group: each group's percentage is multiplied by its weight. Groups with no graded work are left out and the remaining weights are rescaled up to 100%; weight above 100% is treated as extra credit.",
    );
  } else {
    if (totalPossible > 0) {
      raw = (totalEarned / totalPossible) * 100;
      for (const b of breakdowns) b.effectiveWeight = (b.possible / totalPossible) * 100;
    } else if (totalEarned > 0) {
      warn("extra-credit-only", "warning", "Only extra-credit points have been recorded, so a percentage can't be calculated.");
    }
    assumptions.unshift("Points-based: total = points earned ÷ points possible across all counted work.");
  }

  if (zeroPointCounted) {
    warn("zero-point-items", "info", "Some assignments are worth 0 points but have a score; their points are treated as extra credit.");
  }
  if (counts.missing > 0) {
    if (missingPolicy === "zero") {
      warn(
        "missing-as-zero",
        "info",
        `${counts.missing} missing assignment${counts.missing > 1 ? "s are" : " is"} counted as 0 until submitted and graded. Your school may apply a different late/missing policy.`,
      );
      assumptions.push("Missing assignments count as 0.");
    } else {
      assumptions.push("Missing assignments are ignored.");
    }
  }
  if (counts.excused > 0) assumptions.push("Excused (or LMS-omitted) assignments are ignored.");
  if (counts.pending > 0 && !input.pendingFill) assumptions.push("Ungraded and upcoming work is not counted yet.");
  if (input.fillNote) assumptions.push(input.fillNote);
  if (counts.hypothetical > 0) {
    assumptions.push(`${counts.hypothetical} hypothetical score${counts.hypothetical > 1 ? "s are" : " is"} included.`);
  }

  if (raw === null && counts.graded + counts.hypothetical + counts.missing === 0) {
    warn("no-graded-work", "info", "No graded work yet, so there is nothing to calculate.");
  }

  const percent = raw === null ? null : roundPercent(raw, options);
  const confidence: Confidence =
    percent === null
      ? "none"
      : warnings.some((w) => w.severity === "critical")
        ? "low"
        : warnings.some((w) => w.severity === "warning")
          ? "medium"
          : "high";

  return {
    percent,
    rawPercent: raw,
    letter: percent === null ? null : letterFor(percent, options.scale ?? DEFAULT_SCALE),
    earned: totalEarned,
    possible: totalPossible,
    gradedCount: counts.graded,
    hypotheticalCount: counts.hypothetical,
    missingCount: counts.missing,
    excusedCount: counts.excused,
    pendingCount: counts.pending,
    groups: breakdowns,
    droppedItemIds: allDropped,
    warnings,
    assumptions,
    confidence,
    isEstimate: true,
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Current grade: graded work only (missing work per `missingPolicy`; upcoming work not counted). */
export function computeCurrentGrade(course: GradeCourse, options: GradeOptions = {}): GradeResult {
  return evaluate(course, options);
}

export interface OfficialComparison {
  /** Estimate minus official, in percentage points. */
  difference: number;
  /** Differences over this many points suggest the estimate misses a rule the LMS applies. */
  mismatch: boolean;
  message: string | null;
}

/** Compares this app's estimate with the LMS-reported grade so differences are never hidden. */
export function compareWithOfficial(estimate: GradeResult, officialPercent: number | null, tolerance = 0.5): OfficialComparison | null {
  if (estimate.percent === null || officialPercent === null) return null;
  const difference = Math.round((estimate.percent - officialPercent) * 100) / 100;
  const mismatch = Math.abs(difference) > tolerance;
  return {
    difference,
    mismatch,
    message: mismatch
      ? `This estimate is ${Math.abs(difference).toFixed(2)} points ${difference > 0 ? "higher" : "lower"} than the official grade. Your school may apply a rule this app can't see (for example a late penalty, hidden assignments or a different drop rule). Trust the official grade.`
      : null,
  };
}

