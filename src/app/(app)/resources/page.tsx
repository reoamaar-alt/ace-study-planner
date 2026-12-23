import type { Metadata } from "next";
import { Sparkles } from "lucide-react";
import { AssignmentRow } from "@/components/app/assignment-row";
import { EmptyState, PageHeader } from "@/components/app/misc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/server/auth/session";
import { nowMs } from "@/server/clock";
import { listUpcomingWork } from "@/server/upcoming";

export const metadata: Metadata = { title: "Study resources" };

export default async function ResourcesPage() {
  const user = await requireUser();
  const items = await listUpcomingWork(user.id, nowMs());

  return (
    <>
      <PageHeader title="Study resources" description="What to review for each upcoming assignment, pulled from your school system." />
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="size-5 text-primary" aria-hidden /> How this works
            </CardTitle>
            <CardDescription>Open any assignment below to see its full study plan.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Topics your teacher <strong className="text-foreground">stated</strong> directly, and topics Ace <strong className="text-foreground">inferred</strong> from the assignment, module and syllabus — always labelled which is which.</li>
              <li>Relevant syllabus sections and course modules, pages and files from your school system.</li>
              <li>A short &ldquo;What to review&rdquo; checklist you can mark understood or needs review.</li>
              <li>Search links to YouTube, Khan Academy and OpenStax or official documentation — never submission-ready answers.</li>
            </ul>
          </CardContent>
        </Card>

        {items.length === 0 ? (
          <EmptyState icon={<Sparkles aria-hidden />} title="Nothing to study yet">
            <p>Once you have upcoming assignments, they&apos;ll show up here with a study plan for each one.</p>
          </EmptyState>
        ) : (
          <section aria-label="Assignments to study">
            <ul className="divide-y rounded-lg border bg-card px-3" data-testid="resources-list">
              {items.map((i) => (
                <AssignmentRow key={i.row.id} a={i.row} showCourse={i.courseName} showActions />
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
