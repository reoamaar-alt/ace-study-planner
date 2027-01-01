import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChartLine, Info } from "lucide-react";
import { AskAceLauncher } from "@/components/ai/ask-ace-launcher";
import { StudyToolsPanel } from "@/components/ai/study-tools-panel";
import { AssignmentRow, type AssignmentRowData } from "@/components/app/assignment-row";
import { EstimateGrade, NoOfficialGrade, OfficialGrade } from "@/components/app/grade-display";
import { LocalTime } from "@/components/app/local-time";
import { EmptyState, PageHeader, WarningList } from "@/components/app/misc";
import { SanitizedHtml } from "@/components/app/sanitized-html";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { compareWithOfficial, evaluate, gradeBounds } from "@/lib/grades";
import { formatPercent, formatPoints } from "@/lib/format";
import { requireUser } from "@/server/auth/session";
import { nowMs } from "@/server/clock";
import { getCourse } from "@/server/repos/courses";
import { gradeOptionsFor, rowToGradeCourse } from "@/server/views";

type Params = Promise<{ courseId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const user = await requireUser();
  const course = await getCourse(user.id, (await params).courseId);
  return { title: course?.name ?? "Course" };
}

export default async function CoursePage({ params }: { params: Params }) {
  const user = await requireUser();
  const { courseId } = await params;
  const course = await getCourse(user.id, courseId);
  if (!course) notFound();

  const gc = rowToGradeCourse(course);
  const options = gradeOptionsFor(course);
  const estimate = evaluate(gc, options);
  const bounds = gradeBounds(gc, undefined, options);
  const comparison = compareWithOfficial(estimate, course.officialCurrentScore);
  const dropped = new Set(estimate.droppedItemIds);
  const groupName = new Map(course.groups.map((g) => [g.id, g.name]));
  const now = nowMs();

  const rows: AssignmentRowData[] = course.assignments.map((a) => ({
    id: a.id,
    courseId: course.id,
    name: a.name,
    kind: a.kind,
    group: a.groupId ? (groupName.get(a.groupId) ?? null) : null,
    dueAt: a.dueAt?.toISOString() ?? null,
    pointsPossible: a.pointsPossible,
    score: a.score,
    excused: a.excused,
    missing: a.missing,
    late: a.late,
    submitted: a.submittedAt !== null,
    dropped: dropped.has(a.id),
    omitted: a.omitFromFinal,
    extraCredit: a.extraCredit,
  }));
  const upcoming = rows.filter((r) => r.score === null && !r.excused && !r.omitted && !r.missing && (!r.dueAt || new Date(r.dueAt).getTime() >= now - 86_400_000));
  const graded = rows.filter((r) => r.score !== null).sort((a, b) => (b.dueAt ?? "").localeCompare(a.dueAt ?? ""));
  const attention = rows.filter((r) => (r.missing && r.score === null) || r.excused);
  const official = course.officialCurrentScore === null && course.officialCurrentGrade === null ? null : { score: course.officialCurrentScore, grade: course.officialCurrentGrade };

  return (
    <>
      <PageHeader
        back={{ href: "/dashboard", label: "All courses" }}
        title={course.name}
        description={
          <span>
            {[course.code, course.term].filter(Boolean).join(" · ")} · synced <LocalTime iso={course.syncedAt.toISOString()} mode="datetime" />
          </span>
        }
        actions={
          <>
            <AskAceLauncher
              context={{ scope: "COURSE", courseId: course.id }}
              title="Ask Ace"
              subtitle={course.name}
              blurb={`Ask about ${course.name}. Open a specific assignment for help scoped to just that assignment.`}
            />
            <Button asChild>
              <Link href={`/courses/${course.id}/plan`}>
                <ChartLine aria-hidden /> Plan your grade
              </Link>
            </Button>
          </>
        }
      />

      <div className="space-y-6">
        <WarningList warnings={estimate.warnings} />
        {comparison?.mismatch ? (
          <Alert variant="info">
            <Info aria-hidden />
            <AlertTitle>Estimate and official grade differ</AlertTitle>
            <AlertDescription>{comparison.message}</AlertDescription>
          </Alert>
        ) : null}

        <section aria-label="Grades" className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {official ? <OfficialGrade score={official.score} grade={official.grade} size="lg" /> : <NoOfficialGrade />}
          <EstimateGrade percent={estimate.percent} letter={estimate.letter} confidence={estimate.confidence} size="lg" />
          <div className="rounded-lg border px-3 py-2" data-testid="range">
            <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{bounds.endpointsAreBounds ? "Still possible" : "Endpoint scenarios"}</div>
            <div className="text-xl font-semibold tabular-nums">
              {formatPercent(bounds.worst.percent, 0)}{bounds.endpointsAreBounds ? "–" : " / "}{formatPercent(bounds.best.percent, 0)}
            </div>
            <p className="text-xs text-muted-foreground">{bounds.endpointsAreBounds ? "If remaining work scores 0% or 100% (estimate)" : "0% / 100% scenarios; not a guaranteed range because of unequal-point drop rules."}</p>
          </div>
        </section>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{course.scheme === "WEIGHTED" ? "Grade breakdown by category" : "Categories"}</CardTitle>
            <CardDescription>
              {course.scheme === "WEIGHTED" ? "Each category counts for a share of the course grade." : "This course is graded on total points; categories are just for organization."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {estimate.groups.length === 0 ? (
              <p className="text-sm text-muted-foreground">Your school system didn&apos;t share assignment groups for this course.</p>
            ) : (
              <div className="max-w-full overflow-x-auto" role="region" aria-label="Grade breakdown, scroll horizontally if needed" tabIndex={0}>
                <table className="w-full min-w-[420px] text-left text-sm" data-testid="group-table">
                  <caption className="sr-only">Grade by category</caption>
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th className="py-2 pr-2 font-medium" scope="col">Category</th>
                      {course.scheme === "WEIGHTED" ? <th className="px-2 py-2 font-medium" scope="col">Weight</th> : null}
                      <th className="px-2 py-2 text-right font-medium" scope="col">Points</th>
                      <th className="py-2 pl-2 text-right font-medium" scope="col">Grade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {estimate.groups.map((g) => {
                      const def = course.groups.find((x) => x.id === g.id);
                      return (
                        <tr key={g.id} className="border-b last:border-0">
                          <th scope="row" className="py-2 pr-2 font-medium">
                            {g.name}
                            {def && (def.dropLowest > 0 || def.dropHighest > 0) ? <span className="block text-xs font-normal text-muted-foreground">Drops lowest {def.dropLowest}{def.dropHighest ? ` and highest ${def.dropHighest}` : ""}</span> : null}
                          </th>
                          {course.scheme === "WEIGHTED" ? <td className="px-2 py-2 tabular-nums">{g.weight === null ? <Badge variant="warning">Unknown</Badge> : `${g.weight}%`}</td> : null}
                          <td className="px-2 py-2 text-right tabular-nums">{g.possible > 0 || g.earned > 0 ? `${formatPoints(g.earned)} / ${formatPoints(g.possible)}` : "—"}</td>
                          <td className="py-2 pl-2 text-right tabular-nums">{g.percent === null ? <span className="text-muted-foreground">No graded work</span> : formatPercent(g.percent, 1)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <section aria-labelledby="assignments-h" className="space-y-3">
          <h2 id="assignments-h" className="text-xl font-semibold">Assignments</h2>
          {rows.length === 0 ? (
            <EmptyState title="No assignments yet">Your school system hasn&apos;t published any assignments for this course.</EmptyState>
          ) : (
            <Tabs defaultValue={upcoming.length > 0 ? "upcoming" : "graded"}>
              <TabsList>
                <TabsTrigger value="upcoming">Upcoming ({upcoming.length})</TabsTrigger>
                <TabsTrigger value="graded">Graded ({graded.length})</TabsTrigger>
                <TabsTrigger value="attention">Missing/excused ({attention.length})</TabsTrigger>
              </TabsList>
              {(
                [
                  ["upcoming", upcoming, "Nothing upcoming. Nice."],
                  ["graded", graded, "No graded work yet."],
                  ["attention", attention, "No missing or excused assignments."],
                ] as [string, AssignmentRowData[], string][]
              ).map(([value, list, empty]) => (
                <TabsContent key={value} value={value}>
                  {list.length === 0 ? (
                    <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{empty}</p>
                  ) : (
                    <ul className="divide-y rounded-lg border bg-card px-3" data-testid={`list-${value}`}>
                      {list.map((a) => (
                        <AssignmentRow key={a.id} a={a} />
                      ))}
                    </ul>
                  )}
                </TabsContent>
              ))}
            </Tabs>
          )}
        </section>

        {course.modules.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Course modules</CardTitle>
              <CardDescription>Titles only. Open your school system for the actual materials.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {course.modules.map((m) => {
                const items = Array.isArray(m.items) ? (m.items as { title: string; type: string; assignmentExternalId: string | null }[]) : [];
                return (
                  <details key={m.id} className="rounded-lg border px-3 py-2">
                    <summary className="cursor-pointer text-sm font-medium">
                      {m.name} <span className="font-normal text-muted-foreground">({items.length})</span>
                    </summary>
                    <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                      {items.map((it, i) => {
                        const linked = it.assignmentExternalId ? course.assignments.find((a) => a.externalId === it.assignmentExternalId) : null;
                        return (
                          <li key={i} className="flex gap-2">
                            <Badge variant="muted" className="shrink-0">{it.type}</Badge>
                            {linked ? (
                              <Link href={`/courses/${course.id}/assignments/${linked.id}`} className="text-foreground hover:underline">
                                {it.title}
                              </Link>
                            ) : (
                              <span>{it.title}</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                );
              })}
            </CardContent>
          </Card>
        ) : null}

        <StudyToolsPanel courseId={course.id} />

        {course.syllabusHtml ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Syllabus</CardTitle>
              <CardDescription>Shown as text from your school system (formatting simplified).</CardDescription>
            </CardHeader>
            <CardContent>
              <details>
                <summary className="cursor-pointer text-sm font-medium text-primary">Read the syllabus</summary>
                <SanitizedHtml html={course.syllabusHtml} className="mt-2" />
              </details>
            </CardContent>
          </Card>
        ) : null}

        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">How this estimate is calculated</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            {estimate.assumptions.map((a) => (
              <li key={a}>{a}</li>
            ))}
            <li>Estimates are not official grades. Your school system&apos;s grade is the only one that counts.</li>
          </ul>
        </details>
      </div>
    </>
  );
}
