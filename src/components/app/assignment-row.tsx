import Link from "next/link";
import { Calculator, BookOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LocalTime } from "@/components/app/local-time";
import { formatPercent, formatPoints } from "@/lib/format";
import { KIND_LABEL } from "@/lib/lms/kind";
import type { AssessmentKind } from "@/lib/lms/types";

export interface AssignmentRowData {
  id: string;
  courseId: string;
  name: string;
  kind: string;
  group: string | null;
  dueAt: string | null;
  pointsPossible: number;
  score: number | null;
  excused: boolean;
  missing: boolean;
  late: boolean;
  submitted: boolean;
  dropped: boolean;
  omitted: boolean;
  extraCredit: boolean;
}

export const kindKey = (k: string) => k.toLowerCase().replace("_", "-") as AssessmentKind;

export function StatusBadge({ a }: { a: AssignmentRowData }) {
  if (a.omitted) return <Badge variant="muted">Not counted</Badge>;
  if (a.excused) return <Badge variant="info">Excused</Badge>;
  if (a.score !== null) {
    const pct = a.pointsPossible > 0 ? (a.score / a.pointsPossible) * 100 : null;
    return (
      <span className="flex flex-wrap items-center justify-end gap-1">
        {a.dropped ? <Badge variant="muted">Dropped</Badge> : null}
        {a.late ? <Badge variant="warning">Late</Badge> : null}
        <Badge variant="success" className="tabular-nums">
          {formatPoints(a.score)}/{formatPoints(a.pointsPossible)}
          {pct !== null ? ` · ${formatPercent(pct, 0)}` : ""}
        </Badge>
      </span>
    );
  }
  if (a.missing) return <Badge variant="danger">Missing</Badge>;
  if (a.submitted) return <Badge variant="info">Awaiting grade</Badge>;
  return <Badge variant="secondary">To do</Badge>;
}

export function AssignmentRow({ a, showCourse, showActions }: { a: AssignmentRowData; showCourse?: string; showActions?: boolean }) {
  return (
    <li className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 py-3 hover:bg-muted/40" data-testid="assignment-row">
      <div className="min-w-0 flex-1 basis-56">
        <Link href={`/courses/${a.courseId}/assignments/${a.id}`} className="block leading-snug font-medium after:absolute after:inset-0 hover:underline">
          {a.name}
        </Link>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <Badge variant="secondary">{KIND_LABEL[kindKey(a.kind)] ?? "Assignment"}</Badge>
          {showCourse ? <span>{showCourse}</span> : null}
          {a.group ? <span>{a.group}</span> : null}
          {a.dueAt ? <LocalTime iso={a.dueAt} mode="date" /> : <span>No due date</span>}
          <span>{formatPoints(a.pointsPossible)} pts</span>
          {a.extraCredit ? <Badge variant="info">Extra credit</Badge> : null}
        </p>
        {showActions ? (
          <div className="relative z-10 mt-2 flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href={`/courses/${a.courseId}/assignments/${a.id}`}>
                <BookOpen aria-hidden /> Study
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={`/courses/${a.courseId}/plan?item=${a.id}`}>
                <Calculator aria-hidden /> Calculate impact
              </Link>
            </Button>
          </div>
        ) : null}
      </div>
      <div className="shrink-0">
        <StatusBadge a={a} />
      </div>
    </li>
  );
}
