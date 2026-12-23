import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { AssignmentRow } from "@/components/app/assignment-row";
import { EmptyState, PageHeader } from "@/components/app/misc";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/server/auth/session";
import { nowMs } from "@/server/clock";
import { listUpcomingWork } from "@/server/upcoming";

export const metadata: Metadata = { title: "Upcoming work" };

const DAY = 86_400_000;

export default async function UpcomingPage() {
  const user = await requireUser();
  const now = nowMs();
  const items = await listUpcomingWork(user.id, now);

  const buckets: [string, typeof items][] = [
    ["Today and tomorrow", items.filter((i) => new Date(i.row.dueAt as string).getTime() < now + 2 * DAY)],
    ["This week", items.filter((i) => { const t = new Date(i.row.dueAt as string).getTime(); return t >= now + 2 * DAY && t < now + 7 * DAY; })],
    ["Next two weeks", items.filter((i) => { const t = new Date(i.row.dueAt as string).getTime(); return t >= now + 7 * DAY && t < now + 21 * DAY; })],
    ["Later", items.filter((i) => new Date(i.row.dueAt as string).getTime() >= now + 21 * DAY)],
  ];
  const biggest = [...items].filter((i) => i.swing !== null).sort((a, b) => (b.swing as number) - (a.swing as number)).slice(0, 3);

  return (
    <>
      <PageHeader title="Upcoming work" description="Everything due soon across all your courses." />
      {items.length === 0 ? (
        <EmptyState icon={<CalendarClock aria-hidden />} title="Nothing upcoming" action={<Button asChild variant="outline"><Link href="/dashboard">Back to courses</Link></Button>}>
          <p>No ungraded assignments with due dates were found. If that looks wrong, refresh your school connection.</p>
        </EmptyState>
      ) : (
        <div className="space-y-8">
          {biggest.length > 0 ? (
            <section aria-labelledby="movers" className="rounded-xl border bg-secondary/50 p-4">
              <h2 id="movers" className="mb-2 font-semibold">Biggest grade movers</h2>
              <ol className="space-y-1.5 text-sm" data-testid="biggest-movers">
                {biggest.map((i) => (
                  <li key={i.row.id} className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <Link href={`/courses/${i.row.courseId}/plan?item=${i.row.id}`} className="font-medium hover:underline">
                      {i.row.name} <span className="font-normal text-muted-foreground">· {i.courseName}</span>
                    </Link>
                    <span className="tabular-nums text-muted-foreground">
                      up to ±{(i.swing as number).toFixed(1)} pts on that course
                      {i.lowConfidence ? <span className="ml-1 rounded bg-warning-soft px-1.5 py-0.5 text-xs text-foreground">low-confidence estimate</span> : null}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
          {buckets.map(([title, list]) =>
            list.length === 0 ? null : (
              <section key={title} aria-label={title}>
                <h2 className="mb-2 text-lg font-semibold">{title}</h2>
                <ul className="divide-y rounded-lg border bg-card px-3">
                  {list.map((i) => (
                    <AssignmentRow key={i.row.id} a={i.row} showCourse={i.courseName} showActions />
                  ))}
                </ul>
              </section>
            ),
          )}
        </div>
      )}
    </>
  );
}
