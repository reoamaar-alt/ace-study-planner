import "server-only";
import {
  buildGradeHistory,
  compareWithOfficial,
  evaluate,
  rankImpact,
  type GradeBand,
  type GradeCourse,
  type GradeItem,
  type GradeOptions,
} from "@/lib/grades";
import { HIGH_STAKES, KIND_LABEL } from "@/lib/lms/kind";
import type { AssessmentKind } from "@/lib/lms/types";
import type { CourseCardView } from "@/lib/view-types";
import type { CourseWithWork } from "./repos/courses";

const DAY = 86_400_000;

const kindOf = (k: string): AssessmentKind => k.toLowerCase().replace("_", "-") as AssessmentKind;

/** DB rows → grade-engine input. Item ids are the DB assignment ids so the UI can link to them. */
export function rowToGradeCourse(course: CourseWithWork): GradeCourse {
  const idByExternal = new Map(course.assignments.map((a) => [a.externalId, a.id]));
  const dataFlags: string[] = [];
  if (course.scheme === "WEIGHTED" && course.groups.length === 0) dataFlags.push("groups-unavailable");
  if (course.officialCurrentScore === null && course.officialCurrentGrade === null) dataFlags.push("grades-hidden");
  const items: GradeItem[] = course.assignments.map((a) => ({
    id: a.id,
    groupId: a.groupId,
    name: a.name,
    pointsPossible: a.pointsPossible,
    score: a.score,
    excused: a.excused,
    missing: a.missing,
    extraCredit: a.extraCredit,
    omitFromFinal: a.omitFromFinal,
    dueAt: a.dueAt?.toISOString() ?? null,
    gradedAt: a.gradedAt?.toISOString() ?? null,
  }));
  return {
    scheme: course.scheme === "WEIGHTED" ? "weighted" : "points",
    groups: course.groups.map((g) => ({
      id: g.id,
      name: g.name,
      weight: g.weight,
      dropLowest: g.dropLowest,
      dropHighest: g.dropHighest,
      neverDrop: g.neverDropExternalIds.map((e) => idByExternal.get(e)).filter((x): x is string => !!x),
    })),
    items,
    dataFlags,
  };
}

export function gradeOptionsFor(course: Pick<CourseWithWork, "gradingScale">): GradeOptions {
  const raw = course.gradingScale;
  if (Array.isArray(raw)) {
    const scale = raw.filter((b): b is { label: string; min: number } => typeof b === "object" && b !== null && "label" in b && "min" in b) as GradeBand[];
    if (scale.length > 0) return { scale };
  }
  return {};
}

export function kindsById(course: CourseWithWork): Record<string, string> {
  return Object.fromEntries(course.assignments.map((a) => [a.id, a.kind.toLowerCase().replace("_", "-")]));
}

export function buildCourseCard(course: CourseWithWork, now: Date = new Date()): CourseCardView {
  const gc = rowToGradeCourse(course);
  const options = gradeOptionsFor(course);
  const estimate = evaluate(gc, options);

  // Trend: change in the reconstructed grade over roughly the last two weeks.
  const history = buildGradeHistory(gc, options);
  let trend: CourseCardView["trend"] = null;
  const last = history.at(-1);
  if (history.length >= 2 && last?.actual !== undefined) {
    const ref = [...history].reverse().find((p) => p.t <= now.getTime() - 14 * DAY) ?? history[0];
    if (ref?.actual !== undefined) {
      const delta = Math.round((last.actual - ref.actual) * 10) / 10;
      trend = { direction: Math.abs(delta) < 0.5 ? "flat" : delta > 0 ? "up" : "down", delta };
    }
  }

  // Next important assignment: earliest upcoming high-stakes/high-impact item, else earliest upcoming.
  const impact = new Map(rankImpact(gc, { options }).map((r) => [r.itemId, r.swing]));
  const upcoming = course.assignments
    .filter((a) => a.score === null && !a.excused && !a.omitFromFinal && a.pointsPossible > 0 && a.dueAt && a.dueAt.getTime() >= now.getTime() - DAY)
    .sort((x, y) => (x.dueAt as Date).getTime() - (y.dueAt as Date).getTime());
  const important = upcoming.find((a) => HIGH_STAKES.has(kindOf(a.kind)) || a.kind === "PROJECT" || a.kind === "FINAL_EXAM" || (impact.get(a.id) ?? 0) >= 5) ?? upcoming[0];

  const officialScore = course.officialCurrentScore;
  const official = course.officialCurrentScore === null && course.officialCurrentGrade === null ? null : { score: officialScore, grade: course.officialCurrentGrade };
  const comparison = compareWithOfficial(estimate, officialScore);

  return {
    id: course.id,
    name: course.name,
    code: course.code,
    term: course.term,
    scheme: gc.scheme,
    official,
    estimate: { percent: estimate.percent, letter: estimate.letter, confidence: estimate.confidence },
    target: course.targetPercent,
    trend,
    next: important
      ? {
          id: important.id,
          name: important.name,
          kind: important.kind,
          kindLabel: KIND_LABEL[kindOf(important.kind)] ?? "Assignment",
          dueAt: (important.dueAt as Date).toISOString(),
          pointsPossible: important.pointsPossible,
          swing: impact.get(important.id) ?? null,
        }
      : null,
    missingCount: course.assignments.filter((a) => a.missing && a.score === null && !a.excused).length,
    pendingCount: estimate.pendingCount,
    warnings: estimate.warnings.filter((w) => w.severity !== "info"),
    mismatch: comparison?.message ?? null,
    syncedAt: course.syncedAt.toISOString(),
  };
}
