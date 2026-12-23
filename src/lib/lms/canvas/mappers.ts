import { inferKind } from "../kind";
import type {
  Assignment,
  AssignmentGroup,
  Course,
  CourseModule,
  ModuleItemType,
  RubricCriterion,
  Submission,
} from "../types";
import type {
  CanvasAssignment,
  CanvasAssignmentGroup,
  CanvasCourse,
  CanvasModule,
  CanvasSubmission,
} from "./types";

/** Pure Canvas → normalized mappers. No network, no I/O: fully unit-testable with recorded JSON. */

const str = (v: string | null | undefined, max = 200) => (v ?? "").trim().slice(0, max);
const id = (n: number | string) => String(n);
const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function mapCourse(c: CanvasCourse): Course {
  const student = c.enrollments?.find((e) => (e.type ?? "").toLowerCase().includes("student")) ?? c.enrollments?.[0];
  const hidden = c.hide_final_grades === true;
  const hasAny =
    student &&
    (num(student.computed_current_score) !== null ||
      num(student.computed_final_score) !== null ||
      student.computed_current_grade != null);
  return {
    externalId: id(c.id),
    name: str(c.name, 200) || "Untitled course",
    code: str(c.course_code, 60) || null,
    term: str(c.term?.name, 100) || null,
    startAt: c.start_at ?? null,
    endAt: c.end_at ?? null,
    scheme: c.apply_assignment_group_weights ? "weighted" : "points",
    weightsKnown: true,
    official:
      hidden || !student || !hasAny
        ? null
        : {
            currentScore: num(student.computed_current_score),
            currentGrade: student.computed_current_grade ?? null,
            finalScore: num(student.computed_final_score),
            finalGrade: student.computed_final_grade ?? null,
          },
    // Canvas exposes grading standards on a separate endpoint; until it is fetched the app uses its default scale and says so.
    gradingScale: null,
  };
}

export function mapAssignmentGroup(g: CanvasAssignmentGroup, weighted: boolean, index: number): AssignmentGroup {
  return {
    externalId: id(g.id),
    name: str(g.name, 120) || "Assignments",
    // Canvas reports group_weight (0 when unused). Only meaningful when the course applies weights.
    weight: weighted ? (num(g.group_weight) ?? null) : null,
    dropLowest: Math.max(0, Math.floor(g.rules?.drop_lowest ?? 0)),
    dropHighest: Math.max(0, Math.floor(g.rules?.drop_highest ?? 0)),
    neverDropExternalIds: (g.rules?.never_drop ?? []).map(id),
    position: g.position ?? index,
  };
}

export function mapRubric(rubric: CanvasAssignment["rubric"]): RubricCriterion[] | null {
  if (!rubric || rubric.length === 0) return null;
  return rubric.slice(0, 30).map((r, i) => ({
    id: r.id ?? `criterion-${i + 1}`,
    description: str(r.description, 300) || `Criterion ${i + 1}`,
    longDescription: r.long_description ? str(r.long_description, 500) : null,
    points: num(r.points) ?? 0,
    ratings: (r.ratings ?? []).slice(0, 10).map((x) => ({ description: str(x.description, 200), points: num(x.points) ?? 0 })),
  }));
}

/** Returns null for unpublished assignments (students can't see them; they never count). */
export function mapAssignment(a: CanvasAssignment, courseId: string, sameOriginHost: string, moduleFor?: (assignmentId: string) => string | null): Assignment | null {
  if (a.published === false) return null;
  const types = a.submission_types ?? [];
  const notGraded = a.grading_type === "not_graded" || types.includes("not_graded");
  const externalId = id(a.id);
  return {
    externalId,
    courseExternalId: courseId,
    groupExternalId: a.assignment_group_id == null ? null : id(a.assignment_group_id),
    name: str(a.name, 200) || "Untitled assignment",
    kind: inferKind(a.name ?? "", types),
    descriptionHtml: a.description ?? null,
    dueAt: a.due_at ?? null,
    pointsPossible: Math.max(0, num(a.points_possible) ?? 0),
    // Canvas has no per-assignment extra-credit flag; 0-point assignments with scores are handled by the engine.
    extraCredit: false,
    omitFromFinal: Boolean(a.omit_from_final_grade) || notGraded,
    submissionTypes: types,
    rubric: mapRubric(a.rubric),
    externalUrl: sameHostUrl(a.html_url, sameOriginHost),
    moduleExternalId: moduleFor?.(externalId) ?? null,
  };
}

export function mapSubmission(s: CanvasSubmission): Submission {
  const score = num(s.score);
  return {
    assignmentExternalId: id(s.assignment_id),
    score,
    excused: s.excused === true,
    // A recorded score always wins over Canvas' "missing" flag.
    missing: score === null && s.missing === true,
    late: s.late === true,
    workflowState: s.workflow_state ?? null,
    gradedAt: s.graded_at ?? null,
    submittedAt: s.submitted_at ?? null,
  };
}

const ITEM_TYPES: Record<string, ModuleItemType> = {
  Assignment: "assignment",
  Quiz: "quiz",
  Page: "page",
  File: "file",
  Discussion: "discussion",
  ExternalUrl: "external-url",
  ExternalTool: "external-url",
  SubHeader: "subheader",
};

/**
 * Module items only contribute their TITLE and type (never page or file content).
 * Quiz items reference a quiz id, not an assignment id, so `quizToAssignment` links them back.
 */
export function mapModule(m: CanvasModule, quizToAssignment: Map<number, number>, sameOriginHost: string, index: number): CourseModule {
  return {
    externalId: id(m.id),
    name: str(m.name, 200) || "Module",
    position: m.position ?? index,
    items: (m.items ?? []).slice(0, 200).map((it) => {
      const type = ITEM_TYPES[it.type ?? ""] ?? "other";
      let assignmentId: string | null = null;
      if (type === "assignment" && it.content_id != null) assignmentId = id(it.content_id);
      if (type === "quiz" && it.content_id != null) {
        const a = quizToAssignment.get(it.content_id);
        assignmentId = a == null ? null : id(a);
      }
      return { externalId: id(it.id), title: str(it.title, 200) || "Untitled", type, assignmentExternalId: assignmentId, url: sameHostUrl(it.html_url, sameOriginHost) };
    }),
  };
}

/** Keeps only links that point back to the school's own Canvas host. */
export function sameHostUrl(url: string | null | undefined, host: string): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.host === host ? u.toString() : null;
  } catch {
    return null;
  }
}
