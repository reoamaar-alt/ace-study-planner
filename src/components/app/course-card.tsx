import Link from "next/link";
import { CalendarClock, Target, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EstimateGrade, NoOfficialGrade, OfficialGrade, TrendIndicator } from "@/components/app/grade-display";
import { LocalTime } from "@/components/app/local-time";
import { formatPercent, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CourseCardView } from "@/lib/view-types";

/** Estimate vs. target on a 0–100 track. Text alternative carries the same information. */
function GoalBar({ estimate, target }: { estimate: number | null; target: number | null }) {
  if (estimate === null) return null;
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  return (
    <div
      role="img"
      aria-label={`Estimated grade ${formatPercent(estimate)}${target !== null ? `, target ${formatPercent(target)}` : ""}`}
      className="relative h-2 w-full rounded-full bg-muted"
    >
      <div className="h-full rounded-full bg-estimate/80" style={{ width: `${clamp(estimate)}%` }} />
      {target !== null ? <div className="absolute top-[-3px] h-[14px] w-1 rounded bg-brand-yellow" style={{ left: `${clamp(target)}%` }} /> : null}
    </div>
  );
}

export function CourseCard({ course }: { course: CourseCardView }) {
  const c = course;
  const incomplete = c.warnings.length > 0;
  return (
    <article
      className="relative flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 sm:p-5 shadow-sm transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-md"
      aria-labelledby={`course-${c.id}`}
      data-testid="course-card"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id={`course-${c.id}`} className="truncate text-lg leading-tight font-semibold">
            <Link href={`/courses/${c.id}`} className="after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none">
              {c.name}
            </Link>
          </h2>
          <p className="truncate text-xs text-muted-foreground">{[c.code, c.term].filter(Boolean).join(" · ")}</p>
        </div>
        <Badge variant="muted" className="shrink-0">
          {c.scheme === "weighted" ? "Weighted" : "Points"}
        </Badge>
      </div>

      <div className="grid grid-cols-1 min-[390px]:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
        {c.official ? <OfficialGrade score={c.official.score} grade={c.official.grade} /> : <NoOfficialGrade />}
        <EstimateGrade percent={c.estimate.percent} letter={c.estimate.letter} confidence={c.estimate.confidence} />
      </div>

      <div className="space-y-2">
        <GoalBar estimate={c.estimate.percent} target={c.target} />
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="inline-flex items-center gap-1.5" data-testid="target">
            <Target className="size-4 text-muted-foreground" aria-hidden />
            {c.target !== null ? (
              <>
                Target <strong className="tabular-nums">{formatPercent(c.target, 0)}</strong>
              </>
            ) : (
              <span className="text-muted-foreground">No target set</span>
            )}
          </span>
          <TrendIndicator trend={c.trend} />
        </div>
      </div>

      <div className={cn("relative rounded-lg bg-muted/60 p-3 pl-4 text-sm", c.next && (c.next.swing ?? 0) >= 5 && "before:absolute before:top-2 before:bottom-2 before:left-1.5 before:w-1 before:rounded-full before:bg-brand-yellow")} data-testid="next-assignment">
        <p className="mb-1 flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          <CalendarClock className="size-3.5" aria-hidden /> Next important
        </p>
        {c.next ? (
          <div className="space-y-0.5">
            <p className="leading-snug font-medium [overflow-wrap:anywhere]">{c.next.name}</p>
            <p className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
              <Badge variant="secondary">{c.next.kindLabel}</Badge>
              <LocalTime iso={c.next.dueAt} mode="relative" className="font-medium text-foreground" />
              <span>· {c.next.pointsPossible} pts</span>
            </p>
            {c.next.swing !== null && c.next.swing >= 1 ? <p className="text-xs text-muted-foreground">Can move your grade by up to {c.next.swing.toFixed(1)} points.</p> : null}
          </div>
        ) : (
          <p className="text-muted-foreground">Nothing upcoming and ungraded.</p>
        )}
      </div>

      {incomplete || c.missingCount > 0 || c.mismatch ? (
        <ul className="space-y-1.5 text-sm" aria-label="Notices">
          {c.warnings.slice(0, 1).map((w) => (
            <li key={w.code} className={cn("flex gap-2 rounded-md px-2.5 py-1.5", w.severity === "critical" ? "bg-danger-soft" : "bg-warning-soft")}>
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                <strong className="font-medium">{w.severity === "critical" ? "Incomplete data: " : "Note: "}</strong>
                {w.message}
              </span>
            </li>
          ))}
          {c.missingCount > 0 ? (
            <li className="flex gap-2 rounded-md bg-warning-soft px-2.5 py-1.5">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{pluralize(c.missingCount, "missing assignment")} counting against this estimate.</span>
            </li>
          ) : null}
          {c.mismatch ? (
            <li className="flex gap-2 rounded-md bg-info-soft px-2.5 py-1.5">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{c.mismatch}</span>
            </li>
          ) : null}
        </ul>
      ) : null}
    </article>
  );
}

export function CourseCardSkeleton() {
  return (
    <div className="space-y-4 rounded-xl border bg-card p-5" aria-hidden>
      <div className="space-y-2">
        <div className="h-5 w-2/3 animate-pulse rounded bg-muted" />
        <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
      </div>
      <div className="grid grid-cols-1 min-[390px]:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
        <div className="h-16 animate-pulse rounded-lg bg-muted" />
        <div className="h-16 animate-pulse rounded-lg bg-muted" />
      </div>
      <div className="h-2 animate-pulse rounded-full bg-muted" />
      <div className="h-20 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}
