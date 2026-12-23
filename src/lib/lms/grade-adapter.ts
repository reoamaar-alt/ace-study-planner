import type { GradeCourse, GradeItem } from "@/lib/grades";
import type { Assignment, AssignmentGroup, Course, Submission } from "./types";

/**
 * Converts normalized LMS models into grade-engine input. Pure and provider-neutral: the engine
 * never sees a vendor format, only this shape.
 */
export function toGradeCourse(
  course: Pick<Course, "scheme" | "official">,
  groups: AssignmentGroup[],
  assignments: Assignment[],
  submissions: Submission[],
): GradeCourse {
  const subs = new Map(submissions.map((s) => [s.assignmentExternalId, s]));
  const items: GradeItem[] = assignments.map((a) => {
    const s = subs.get(a.externalId);
    return {
      id: a.externalId,
      groupId: a.groupExternalId,
      name: a.name,
      pointsPossible: a.pointsPossible,
      score: s?.score ?? null,
      excused: s?.excused ?? false,
      missing: s?.missing ?? false,
      extraCredit: a.extraCredit,
      omitFromFinal: a.omitFromFinal,
      dueAt: a.dueAt,
      gradedAt: s?.gradedAt ?? null,
    };
  });

  const dataFlags: string[] = [];
  if (course.scheme === "weighted" && groups.length === 0) dataFlags.push("groups-unavailable");
  if (course.official === null) dataFlags.push("grades-hidden");

  return {
    scheme: course.scheme,
    groups: groups.map((g) => ({
      id: g.externalId,
      name: g.name,
      weight: g.weight,
      dropLowest: g.dropLowest,
      dropHighest: g.dropHighest,
      neverDrop: g.neverDropExternalIds,
    })),
    items,
    dataFlags,
  };
}
