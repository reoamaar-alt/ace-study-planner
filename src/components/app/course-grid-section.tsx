import Link from "next/link";
import { Plug } from "lucide-react";
import { CourseCard } from "@/components/app/course-card";
import { EmptyState } from "@/components/app/misc";
import { Button } from "@/components/ui/button";
import type { CourseCardView } from "@/lib/view-types";

/**
 * The connected-courses grid, extracted so both the dashboard overview and the full `/courses`
 * page render it identically (same markup, same empty states, same test ids).
 */
export function CourseGridSection({ hasConnections, cards }: { hasConnections: boolean; cards: CourseCardView[] }) {
  if (!hasConnections) {
    return (
      <EmptyState
        icon={<Plug aria-hidden />}
        title="Connect your school system"
        action={
          <Button asChild size="lg">
            <Link href="/connect">Connect a school</Link>
          </Button>
        }
      >
        <p>Sign in through your school&apos;s official page (we never see your password), or explore first with a sample school.</p>
      </EmptyState>
    );
  }
  if (cards.length === 0) {
    return (
      <EmptyState title="No active courses found">
        <p>Your school system didn&apos;t list any active courses. If that looks wrong, try refreshing or check with your school.</p>
      </EmptyState>
    );
  }
  return (
    <>
      <section aria-label="Courses" className="grid gap-4 md:grid-cols-2 xl:grid-cols-2" data-testid="course-grid">
        {cards.map((c) => (
          <CourseCard key={c.id} course={c} />
        ))}
      </section>
      <p className="text-xs text-muted-foreground">
        <strong>Official</strong> grades come straight from your school system. <strong>Estimates</strong> are calculated here from the scores your school shares, so they can differ.
      </p>
    </>
  );
}
