import "server-only";
import type { AssignmentRowData } from "@/components/app/assignment-row";
import { evaluate, rankImpact } from "@/lib/grades";
import { listCourses } from "@/server/repos/courses";
import { gradeOptionsFor, rowToGradeCourse } from "@/server/views";

const DAY = 86_400_000;

export interface UpcomingWorkItem {
  swing: number | null;
  lowConfidence: boolean;
  courseName: string;
  row: AssignmentRowData;
}

/** Ungraded, non-excused work due soon, across every one of the student's courses. Shared by the dashboard preview, `/upcoming` and `/resources`. */
export async function listUpcomingWork(userId: string, now: number): Promise<UpcomingWorkItem[]> {
  const courses = await listCourses(userId);
  const items = courses.flatMap((course) => {
    const gc = rowToGradeCourse(course);
    const options = gradeOptionsFor(course);
    const impact = new Map(rankImpact(gc, { options, includeMissing: false }).map((r) => [r.itemId, r.swing]));
    const lowConfidence = evaluate(gc, options).confidence === "low";
    const groupName = new Map(course.groups.map((g) => [g.id, g.name]));
    return course.assignments
      .filter((a) => a.score === null && !a.excused && !a.omitFromFinal && a.pointsPossible > 0 && a.dueAt && a.dueAt.getTime() >= now - DAY)
      .map((a): UpcomingWorkItem => ({
        swing: impact.get(a.id) ?? null,
        lowConfidence,
        courseName: course.name,
        row: {
          id: a.id,
          courseId: course.id,
          name: a.name,
          kind: a.kind,
          group: a.groupId ? (groupName.get(a.groupId) ?? null) : null,
          dueAt: (a.dueAt as Date).toISOString(),
          pointsPossible: a.pointsPossible,
          score: null,
          excused: false,
          missing: a.missing,
          late: false,
          submitted: a.submittedAt !== null,
          dropped: false,
          omitted: false,
          extraCredit: a.extraCredit,
        },
      }));
  });
  items.sort((a, b) => new Date(a.row.dueAt as string).getTime() - new Date(b.row.dueAt as string).getTime());
  return items;
}
