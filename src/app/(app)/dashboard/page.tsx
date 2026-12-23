import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarClock, Plug, Sparkles } from "lucide-react";
import { AssignmentRow } from "@/components/app/assignment-row";
import { ConnectionAlerts, type ConnectionView } from "@/components/app/sync-status";
import { CourseGridSection } from "@/components/app/course-grid-section";
import { ManualCalculator } from "@/components/app/manual-calculator";
import { PageHeader } from "@/components/app/misc";
import { TrendIndicator } from "@/components/app/grade-display";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/server/auth/session";
import { nowMs } from "@/server/clock";
import { listConnections } from "@/server/repos/connections";
import { listCourses } from "@/server/repos/courses";
import { listUpcomingWork } from "@/server/upcoming";
import { buildCourseCard } from "@/server/views";

export const metadata: Metadata = { title: "Dashboard" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function DashboardPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const now = nowMs();
  const [connections, courses, upcoming] = await Promise.all([listConnections(user.id), listCourses(user.id), listUpcomingWork(user.id, now)]);
  const cards = courses.map((c) => buildCourseCard(c, new Date(now)));
  const views: ConnectionView[] = connections.map((c) => ({
    id: c.id,
    provider: c.provider,
    label: c.label,
    status: c.status,
    lastSyncAt: c.lastSyncAt?.toISOString() ?? null,
    lastSyncError: c.lastSyncError,
    courseCount: c._count.courses,
  }));

  return (
    <>
      <PageHeader title={`Hi ${user.displayName.split(" ")[0]}, here's where you stand`} description="Your grade calculator, courses and upcoming work — all in one place." />

      <div className="space-y-8">
        <ConnectionAlerts connections={views} flash={{ synced: first(sp.synced) === "1", syncError: first(sp.syncError), connected: first(sp.connected) }} />

        {/* 1. Grade calculator */}
        <Card data-testid="dashboard-calculator">
          <CardHeader>
            <CardTitle className="text-base">Quick grade calculator</CardTitle>
            <CardDescription>Works instantly for any course, connected or not.</CardDescription>
          </CardHeader>
          <CardContent>
            <ManualCalculator bare />
          </CardContent>
        </Card>

        {/* 2. Connected courses */}
        <section aria-labelledby="dash-courses" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 id="dash-courses" className="text-lg font-semibold">Connected courses</h2>
            {cards.length > 0 ? (
              <Link href="/courses" className="text-sm font-medium text-primary hover:underline">
                View all <ArrowRight className="inline size-3.5" aria-hidden />
              </Link>
            ) : null}
          </div>
          <CourseGridSection hasConnections={views.length > 0} cards={cards} />
        </section>

        {/* 3. Upcoming assignments */}
        {upcoming.length > 0 ? (
          <section aria-labelledby="dash-upcoming" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 id="dash-upcoming" className="flex items-center gap-2 text-lg font-semibold">
                <CalendarClock className="size-5 text-muted-foreground" aria-hidden /> Upcoming assignments
              </h2>
              <Link href="/upcoming" className="text-sm font-medium text-primary hover:underline">
                View all <ArrowRight className="inline size-3.5" aria-hidden />
              </Link>
            </div>
            <ul className="divide-y rounded-lg border bg-card px-3" data-testid="dashboard-upcoming">
              {upcoming.slice(0, 5).map((i) => (
                <AssignmentRow key={i.row.id} a={i.row} showCourse={i.courseName} showActions />
              ))}
            </ul>
          </section>
        ) : null}

        {/* 4. Grade trajectory */}
        {cards.length > 0 ? (
          <section aria-labelledby="dash-trend" className="space-y-3">
            <h2 id="dash-trend" className="text-lg font-semibold">Grade trajectory</h2>
            <Card>
              <CardContent className="divide-y">
                {cards.map((c) => (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                    <Link href={`/courses/${c.id}/plan`} className="font-medium hover:underline">
                      {c.name}
                    </Link>
                    <TrendIndicator trend={c.trend} />
                  </div>
                ))}
              </CardContent>
            </Card>
          </section>
        ) : null}

        {/* 5. Study resources */}
        <section aria-labelledby="dash-resources">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="size-5 text-primary" aria-hidden /> Study resources
              </CardTitle>
              <CardDescription>Topic checklists and learning links for your upcoming work.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="secondary">
                <Link href="/resources">
                  Open study resources <ArrowRight aria-hidden />
                </Link>
              </Button>
            </CardContent>
          </Card>
        </section>

        {/* 6. Connect / sync school account */}
        {views.length > 0 ? (
          <section aria-labelledby="dash-connect" className="space-y-3">
            <h2 id="dash-connect" className="flex items-center gap-2 text-lg font-semibold">
              <Plug className="size-5 text-muted-foreground" aria-hidden /> Connected school systems
            </h2>
            <Card>
              <CardContent className="divide-y">
                {views.map((v) => (
                  <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                    <span className="font-medium">{v.label}</span>
                    <Badge variant={v.status === "ACTIVE" ? "success" : v.status === "NEEDS_REAUTH" ? "warning" : "danger"}>
                      {v.status === "ACTIVE" ? "Connected" : v.status === "NEEDS_REAUTH" ? "Sign in again" : "Problem"}
                    </Badge>
                  </div>
                ))}
                <div className="pt-2.5 first:pt-0">
                  <Link href="/connect" className="text-sm font-medium text-primary hover:underline">
                    Manage school connections <ArrowRight className="inline size-3.5" aria-hidden />
                  </Link>
                </div>
              </CardContent>
            </Card>
          </section>
        ) : null}
      </div>
    </>
  );
}
