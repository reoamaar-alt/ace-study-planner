/**
 * Grade-engine types. This module is pure (no I/O, no framework imports) so it runs identically
 * on the server and in the browser, and is exhaustively unit-tested.
 *
 * EVERYTHING the engine returns is an ESTIMATE computed from the data the LMS exposes. It is never
 * an official grade. Results always carry the assumptions and warnings behind the number.
 */

export interface GradeBand {
  label: string;
  /** Minimum percent (inclusive) for this band. */
  min: number;
}

export interface GradeGroup {
  id: string;
  name: string;
  /** Percent of the course grade (0–100). `null` = the LMS did not say. */
  weight: number | null;
  dropLowest?: number;
  dropHighest?: number;
  /** Item ids that may never be dropped. */
  neverDrop?: string[];
}

export interface GradeItem {
  id: string;
  groupId: string | null;
  name?: string;
  pointsPossible: number;
  /** `null` = no score recorded (not graded yet, or not submitted). */
  score: number | null;
  excused?: boolean;
  /** Past due and not submitted. Counted as 0 by default (see `missingPolicy`). */
  missing?: boolean;
  /** Earned points count, possible points do not. */
  extraCredit?: boolean;
  /** LMS flag "do not count toward final grade". */
  omitFromFinal?: boolean;
  dueAt?: string | null;
  gradedAt?: string | null;
}

export type GradingSchemeKind = "points" | "weighted";

export interface GradeCourse {
  scheme: GradingSchemeKind;
  groups: GradeGroup[];
  items: GradeItem[];
  /**
   * Things the LMS could not tell us, e.g. "groups-unavailable", "grades-hidden".
   * Each one lowers confidence and produces a visible warning.
   */
  dataFlags?: string[];
}

export interface GradeOptions {
  /** Default preserves LMS extra-credit weights above 100%. Manual calculators use normalize. */
  weightPolicy?: "lms-extra-credit" | "normalize";
  /** How missing (unsubmitted, past-due) work is treated. Default "zero". */
  missingPolicy?: "zero" | "ignore";
  /** Decimal places for the displayed percentage. Default 2 (what Canvas shows). */
  decimals?: number;
  /** Default "half-up". "none" returns unrounded values. */
  rounding?: "half-up" | "floor" | "none";
  scale?: GradeBand[];
}

/** Score assumed on remaining (pending) work that has no explicit hypothetical score. */
export type Baseline = "current-average" | "exclude" | number;

export type WarningSeverity = "info" | "warning" | "critical";

export interface GradeWarning {
  code: string;
  severity: WarningSeverity;
  message: string;
}

export type Confidence = "high" | "medium" | "low" | "none";

export interface GroupBreakdown {
  id: string;
  name: string;
  weight: number | null;
  earned: number;
  possible: number;
  /** Group percent (0–100) or null when the group has no counted work. */
  percent: number | null;
  countedItems: number;
  droppedItemIds: string[];
  /** Share of the course grade this group currently carries (0–100), after rescaling. */
  effectiveWeight: number | null;
}

export interface GradeResult {
  /** Rounded per options; `null` when nothing can be calculated. */
  percent: number | null;
  rawPercent: number | null;
  letter: string | null;
  earned: number;
  possible: number;
  gradedCount: number;
  hypotheticalCount: number;
  missingCount: number;
  excusedCount: number;
  pendingCount: number;
  groups: GroupBreakdown[];
  droppedItemIds: string[];
  warnings: GradeWarning[];
  /** Plain-language statements of the math used, shown to the student. */
  assumptions: string[];
  confidence: Confidence;
  /** Always true: nothing this engine produces is an official grade. */
  isEstimate: true;
}
