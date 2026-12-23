import "server-only";
import { evaluate } from "@/lib/grades";
import { KIND_LABEL } from "@/lib/lms/kind";
import { analyzeAssignment, type StudyInput } from "@/lib/study/analyze";
import type { AssignmentContext, ChatContext, CourseContext } from "@/lib/ai/types";
import { getAssignment, getCourse, listCourses, type CourseDetail, type CourseWithWork } from "@/server/repos/courses";
import { gradeOptionsFor, rowToGradeCourse } from "@/server/views";
import type { SessionUser } from "@/server/auth/session";

interface StoredRubric {
  id: string;
  description: string;
  longDescription?: string | null;
  points: number;
  ratings: { description: string; points: number }[];
}

function toCourseContext(course: CourseWithWork): CourseContext {
  const gc = rowToGradeCourse(course);
  const options = gradeOptionsFor(course);
  const estimate = evaluate(gc, options);
  return {
    id: course.id,
    name: course.name,
    code: course.code,
    syllabusHtml: null, // only included for the focused course, to keep the global-scope context small
    officialGrade: course.officialCurrentScore === null && course.officialCurrentGrade === null ? null : { score: course.officialCurrentScore, grade: course.officialCurrentGrade },
    estimatedGrade: { percent: estimate.percent, letter: estimate.letter },
    targetPercent: course.targetPercent,
  };
}

async function toAssignmentContext(course: CourseDetail, assignmentId: string): Promise<{ ctx: AssignmentContext; topics: ChatContext["inferredTopics"] } | null> {
  const a = course.assignments.find((x) => x.id === assignmentId);
  if (!a) return null;
  const group = course.groups.find((g) => g.id === a.groupId) ?? null;
  const mod = course.modules.find((m) => m.externalId === a.moduleExternalId) ?? null;
  const moduleItems = mod && Array.isArray(mod.items) ? (mod.items as { title: string; type: string; url: string | null }[]) : [];
  const rubric = Array.isArray(a.rubric) ? (a.rubric as unknown as StoredRubric[]) : null;

  const input: StudyInput = {
    assignment: { name: a.name, kind: a.kind.toLowerCase().replace("_", "-"), descriptionHtml: a.descriptionHtml, rubric, pointsPossible: a.pointsPossible },
    course: { name: course.name, code: course.code },
    module: mod ? { name: mod.name, items: moduleItems } : null,
    syllabusHtml: course.syllabusHtml,
    pastWork: course.assignments.filter((x) => x.id !== a.id && x.score !== null && x.pointsPossible > 0).map((x) => ({ name: x.name, percent: ((x.score as number) / x.pointsPossible) * 100 })),
  };
  const analysis = analyzeAssignment(input);
  const kindKey = a.kind.toLowerCase().replace("_", "-") as keyof typeof KIND_LABEL;

  const ctx: AssignmentContext = {
    id: a.id,
    courseId: course.id,
    name: a.name,
    kindLabel: KIND_LABEL[kindKey] ?? "Assignment",
    descriptionHtml: a.descriptionHtml,
    pointsPossible: a.pointsPossible,
    dueAt: a.dueAt?.toISOString() ?? null,
    groupName: group?.name ?? null,
    rubric: rubric ? rubric.map((r) => ({ description: r.description, longDescription: r.longDescription, points: r.points })) : null,
    externalUrl: a.externalUrl,
    moduleTitles: moduleItems.map((i) => i.title).slice(0, 6),
    score: a.score,
    missing: a.missing,
  };
  return { ctx, topics: analysis.concepts.map((c) => ({ label: c.label, origin: c.origin })) };
}

export interface BuildContextInput {
  scope: "global" | "course" | "assignment";
  courseId?: string;
  assignmentId?: string;
}

/**
 * Fetches exactly the data a chat is allowed to see: always scoped to `user.id`, and never mixing
 * one course's material into another course's conversation. Global scope gets a light summary of
 * every connected course (grades only, no syllabus/assignment text) to keep the prompt small.
 */
export async function buildChatContext(user: SessionUser, input: BuildContextInput): Promise<ChatContext> {
  const base = { studentDisplayName: user.displayName, studentLevel: user.studentLevel, inferredTopics: [] as ChatContext["inferredTopics"] };

  if (input.scope === "global" || !input.courseId) {
    const courses = await listCourses(user.id);
    return { ...base, scope: "global", courses: courses.map(toCourseContext), assignment: null };
  }

  const course = await getCourse(user.id, input.courseId);
  if (!course) return { ...base, scope: "global", courses: [], assignment: null };
  const courseCtx = toCourseContext(course);
  courseCtx.syllabusHtml = course.syllabusHtml; // the FOCUSED course may include its syllabus

  if (input.scope === "assignment" && input.assignmentId) {
    const found = await toAssignmentContext(course, input.assignmentId);
    if (found) return { ...base, scope: "assignment", courses: [courseCtx], assignment: found.ctx, inferredTopics: found.topics };
  }
  return { ...base, scope: "course", courses: [courseCtx], assignment: null };
}

/** Used by the quiz/flashcard generators, which need the raw assignment/course rows, not just the chat digest. */
export async function loadCourseAndAssignment(userId: string, courseId: string, assignmentId?: string) {
  const course = await getCourse(userId, courseId);
  if (!course) return null;
  const assignment = assignmentId ? await getAssignment(userId, courseId, assignmentId) : null;
  return { course, assignment };
}
