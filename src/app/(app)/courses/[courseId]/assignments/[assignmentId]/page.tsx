import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen, ChartLine, ExternalLink, ShieldAlert } from "lucide-react";
import { AskAceLauncher } from "@/components/ai/ask-ace-launcher";
import { StudyToolsPanel } from "@/components/ai/study-tools-panel";
import { StatusBadge, kindKey, type AssignmentRowData } from "@/components/app/assignment-row";
import { LocalTime } from "@/components/app/local-time";
import { PageHeader } from "@/components/app/misc";
import { SanitizedHtml } from "@/components/app/sanitized-html";
import { TopicChecklist, type ChecklistConcept, type TopicStatus } from "@/components/app/topic-checklist";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatPercent, formatPoints } from "@/lib/format";
import { rankImpact } from "@/lib/grades";
import { KIND_LABEL } from "@/lib/lms/kind";
import { analyzeAssignment, type StudyInput } from "@/lib/study/analyze";
import { buildResourcesForConcept } from "@/lib/study/resources";
import { requireUser } from "@/server/auth/session";
import { getAssignment, getCourse } from "@/server/repos/courses";
import { listTopicProgress } from "@/server/repos/study";
import { gradeOptionsFor, rowToGradeCourse } from "@/server/views";

type Params = Promise<{ courseId: string; assignmentId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const user = await requireUser();
  const { courseId, assignmentId } = await params;
  const a = await getAssignment(user.id, courseId, assignmentId);
  return { title: a?.name ?? "Assignment" };
}

interface StoredRubric {
  id: string;
  description: string;
  longDescription?: string | null;
  points: number;
  ratings: { description: string; points: number }[];
}

export default async function AssignmentPage({ params }: { params: Params }) {
  const user = await requireUser();
  const { courseId, assignmentId } = await params;
  const [course, a] = await Promise.all([getCourse(user.id, courseId), getAssignment(user.id, courseId, assignmentId)]);
  if (!course || !a) notFound();

  const progress = await listTopicProgress(user.id, course.id);
  const group = course.groups.find((g) => g.id === a.groupId) ?? null;
  const mod = course.modules.find((m) => m.externalId === a.moduleExternalId) ?? null;
  const rubric = Array.isArray(a.rubric) ? (a.rubric as unknown as StoredRubric[]) : null;
  const moduleItems = mod && Array.isArray(mod.items) ? (mod.items as { title: string; type: string; url: string | null }[]) : [];

  const input: StudyInput = {
    assignment: { name: a.name, kind: kindKey(a.kind), descriptionHtml: a.descriptionHtml, rubric, pointsPossible: a.pointsPossible },
    course: { name: course.name, code: course.code },
    module: mod ? { name: mod.name, items: moduleItems } : null,
    syllabusHtml: course.syllabusHtml,
    pastWork: course.assignments.filter((x) => x.id !== a.id && x.score !== null && x.pointsPossible > 0).map((x) => ({ name: x.name, percent: ((x.score as number) / x.pointsPossible) * 100 })),
  };
  const analysis = analyzeAssignment(input);
  const concepts: ChecklistConcept[] = analysis.concepts.map((c) => ({ ...c, resources: buildResourcesForConcept(c, c.subject === "general" ? analysis.subject : c.subject) }));
  const initial = Object.fromEntries(progress.map((p) => [p.conceptKey, p.status as TopicStatus]));

  const gc = rowToGradeCourse(course);
  const impact = rankImpact(gc, { options: gradeOptionsFor(course), includeMissing: true }).find((r) => r.itemId === a.id);
  const row: AssignmentRowData = {
    id: a.id,
    courseId: course.id,
    name: a.name,
    kind: a.kind,
    group: group?.name ?? null,
    dueAt: a.dueAt?.toISOString() ?? null,
    pointsPossible: a.pointsPossible,
    score: a.score,
    excused: a.excused,
    missing: a.missing,
    late: a.late,
    submitted: a.submittedAt !== null,
    dropped: false,
    omitted: a.omitFromFinal,
    extraCredit: a.extraCredit,
  };
  const stated = concepts.filter((c) => c.origin === "stated").length;
  const inferred = concepts.length - stated;

  return (
    <>
      <PageHeader
        back={{ href: `/courses/${course.id}`, label: course.name }}
        title={a.name}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Badge variant="secondary">{KIND_LABEL[kindKey(a.kind)] ?? "Assignment"}</Badge>
            {a.dueAt ? <LocalTime iso={a.dueAt.toISOString()} mode="datetime" /> : <span>No due date</span>}
            <span>· {formatPoints(a.pointsPossible)} points</span>
          </span>
        }
        actions={
          <>
            <StatusBadge a={row} />
            <AskAceLauncher
              context={{ scope: "ASSIGNMENT", courseId: course.id, assignmentId: a.id }}
              title="Ask Ace"
              subtitle={`${a.name} · ${course.name}`}
              blurb={`Ask about "${a.name}". I have the instructions, rubric and due date loaded — I can explain the assignment, give hints, or help you study, but I won't do the graded work for you.`}
            />
            {a.externalUrl ? (
              <Button asChild variant="outline" size="sm">
                <a href={a.externalUrl} target="_blank" rel="noopener noreferrer">
                  Open in school system <ExternalLink aria-hidden />
                </a>
              </Button>
            ) : null}
          </>
        }
      />

      <div className="space-y-6">
        <Alert variant="info" data-testid="integrity-notice">
          <ShieldAlert aria-hidden />
          <AlertTitle>A study aid, not an answer key</AlertTitle>
          <AlertDescription>{analysis.notice}</AlertDescription>
        </Alert>

        <section aria-label="Where this fits" className="grid gap-3 sm:grid-cols-3" data-testid="fit">
          <div className="rounded-lg border p-3">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Grading category</p>
            <p className="font-semibold">{group?.name ?? "None"}</p>
            {group && course.scheme === "WEIGHTED" ? <p className="text-sm text-muted-foreground">{group.weight === null ? "Weight unknown" : `Worth ${group.weight}% of the course`}</p> : null}
            {group && group.dropLowest > 0 ? <p className="text-sm text-muted-foreground">Lowest {group.dropLowest} dropped</p> : null}
          </div>
          <div className="rounded-lg border p-3">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Impact on your grade</p>
            {impact ? (
              <>
                <p className="font-semibold tabular-nums">Up to ±{impact.swing.toFixed(1)} points</p>
                <p className="text-sm text-muted-foreground">
                  Full marks → {formatPercent(impact.gradeIfFull, 1)}, zero → {formatPercent(impact.gradeIfZero, 1)} (estimates)
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{a.score !== null ? "Already graded." : "Can't be estimated for this assignment."}</p>
            )}
          </div>
          <div className="rounded-lg border p-3">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Module</p>
            <p className="font-semibold">{mod?.name ?? "Not in a module"}</p>
            {impact ? (
              <Button asChild size="sm" variant="secondary" className="mt-1.5">
                <Link href={`/courses/${course.id}/plan?item=${a.id}`}>
                  <ChartLine aria-hidden /> What score do I need?
                </Link>
              </Button>
            ) : null}
          </div>
        </section>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Instructions</CardTitle>
            <CardDescription>From your teacher, shown as simplified text.</CardDescription>
          </CardHeader>
          <CardContent>
            {a.descriptionHtml ? <SanitizedHtml html={a.descriptionHtml} /> : <p className="text-sm text-muted-foreground">Your teacher didn&apos;t add instructions to this assignment in your school system.</p>}
          </CardContent>
        </Card>

        {rubric && rubric.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Rubric</CardTitle>
              <CardDescription>What you&apos;ll be graded on, straight from the teacher.</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm" data-testid="rubric">
                <caption className="sr-only">Grading rubric</caption>
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th scope="col" className="py-2 pr-2 font-medium">Criterion</th>
                    <th scope="col" className="py-2 pl-2 text-right font-medium">Points</th>
                  </tr>
                </thead>
                <tbody>
                  {rubric.map((r) => (
                    <tr key={r.id} className="border-b last:border-0 align-top">
                      <th scope="row" className="py-2 pr-2 font-medium">
                        {r.description}
                        {r.longDescription ? <span className="block text-xs font-normal text-muted-foreground">{r.longDescription}</span> : null}
                      </th>
                      <td className="py-2 pl-2 text-right tabular-nums">{formatPoints(r.points)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        ) : null}

        <Card data-testid="study-plan">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BookOpen className="size-5 text-primary" aria-hidden /> What to review
            </CardTitle>
            <CardDescription>
              {concepts.length > 0 ? (
                <>
                  {stated} stated by your teacher · {inferred} inferred from related material. Mark what you know so you can focus on the rest.
                </>
              ) : (
                "Topics we can find in this assignment and the material around it."
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {analysis.requirements.length > 0 ? (
              <div>
                <h3 className="mb-1.5 text-sm font-semibold">What this assignment asks for</h3>
                <p className="mb-2 text-xs text-muted-foreground">Directly stated in the instructions or rubric.</p>
                <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="requirements">
                  {analysis.requirements.map((r, i) => (
                    <li key={i}>
                      {r.text}
                      {r.source === "rubric" ? <span className="text-muted-foreground"> (rubric{r.points !== undefined ? `, ${formatPoints(r.points)} pts` : ""})</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div>
              <h3 className="mb-2 text-sm font-semibold">Concepts to understand</h3>
              <TopicChecklist courseId={course.id} concepts={concepts} initial={initial} />
            </div>

            {analysis.syllabusReferences.length > 0 ? (
              <div>
                <h3 className="mb-1.5 text-sm font-semibold">Mentioned in the syllabus</h3>
                <ul className="space-y-1 text-sm text-muted-foreground">
                  {analysis.syllabusReferences.map((s) => (
                    <li key={s} className="border-l-2 pl-3">
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {analysis.instructorResources.length > 0 ? (
              <div>
                <h3 className="mb-1.5 text-sm font-semibold">From your teacher&apos;s module</h3>
                <p className="mb-2 text-xs text-muted-foreground">Titles only. Open your school system to read them.</p>
                <ul className="space-y-1 text-sm" data-testid="instructor-resources">
                  {analysis.instructorResources.map((r, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <Badge variant="muted">{r.type}</Badge>
                      {r.url ? (
                        <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                          {r.title}
                        </a>
                      ) : (
                        <span>{r.title}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <StudyToolsPanel courseId={course.id} assignmentId={a.id} />
      </div>
    </>
  );
}
