import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app/misc";
import { PlanClient, type SavedScenarioView } from "@/components/app/plan-client";
import type { GradeBand } from "@/lib/grades";
import { requireUser } from "@/server/auth/session";
import { nowMs } from "@/server/clock";
import { getCourse, listOfficialSnapshots } from "@/server/repos/courses";
import { listScenarios } from "@/server/repos/study";
import { gradeOptionsFor, kindsById, rowToGradeCourse } from "@/server/views";

type Params = Promise<{ courseId: string }>;
type SP = Promise<Record<string, string | string[] | undefined>>;

export const metadata: Metadata = { title: "Plan your grade" };

export default async function PlanPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  const user = await requireUser();
  const { courseId } = await params;
  const sp = await searchParams;
  const course = await getCourse(user.id, courseId);
  if (!course) notFound();

  const [snapshots, scenarios] = await Promise.all([listOfficialSnapshots(user.id, course.id), listScenarios(user.id, course.id)]);
  const gc = rowToGradeCourse(course);
  const weightSum = course.groups.reduce((s, g) => s + (g.weight ?? 0), 0);
  const suggestedFinalWeight = course.scheme === "WEIGHTED" && weightSum > 0 && weightSum < 99.99 ? Math.round((100 - weightSum) * 100) / 100 : null;
  const scale = (gradeOptionsFor(course).scale ?? []) as GradeBand[];

  const saved: SavedScenarioView[] = scenarios.map((s) => ({
    id: s.id,
    name: s.name,
    targetPercent: s.targetPercent,
    assumedPercent: s.assumedPercent,
    finalExamWeight: s.finalExamWeight,
    overrides: (s.overrides && typeof s.overrides === "object" && !Array.isArray(s.overrides) ? s.overrides : {}) as Record<string, number>,
  }));
  const item = Array.isArray(sp.item) ? sp.item[0] : sp.item;

  return (
    <>
      <PageHeader
        back={{ href: `/courses/${course.id}`, label: course.name }}
        title="Plan your grade"
        description="Set a goal, see what you need, and try what-if scores. Everything here is an estimate."
      />
      <PlanClient
        courseId={course.id}
        courseName={course.name}
        gradeCourse={gc}
        kinds={kindsById(course)}
        official={course.officialCurrentScore === null && course.officialCurrentGrade === null ? null : { score: course.officialCurrentScore, grade: course.officialCurrentGrade }}
        initialTarget={course.targetPercent}
        passingPercent={course.passingPercent}
        scale={scale.length ? scale : []}
        officialHistory={snapshots.map((s) => ({ t: s.capturedAt.getTime(), score: s.score }))}
        saved={saved}
        nowMs={nowMs()}
        suggestedFinalWeight={suggestedFinalWeight}
        initialItemId={item ?? null}
      />
    </>
  );
}
