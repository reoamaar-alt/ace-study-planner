import { CircleHelp, Minus, ShieldCheck, TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import type { Confidence } from "@/lib/grades";
import type { CourseCardView } from "@/lib/view-types";

/**
 * The two grade "voices". They are intentionally different in shape as well as color (color alone is
 * never the only cue): OFFICIAL is a solid block with a shield; an ESTIMATE is dashed with a "≈".
 */

export function OfficialGrade({ score, grade, size = "md", className }: { score: number | null; grade: string | null; size?: "md" | "lg"; className?: string }) {
  return (
    <div
      className={cn("min-w-0 rounded-lg bg-official px-3 py-2 text-official-foreground", className)}
      data-testid="official-grade"
    >
      <div className="flex items-center gap-1 text-[11px] font-medium tracking-wide uppercase opacity-90">
        <ShieldCheck className="size-3.5" aria-hidden /> Official
      </div>
      <div className={cn("font-semibold tabular-nums [overflow-wrap:anywhere]", size === "lg" ? "text-3xl" : "text-xl")}>
        {score !== null ? formatPercent(score, 2) : (grade ?? "—")}
        {grade && score !== null ? <span className="ml-1.5 text-base font-medium opacity-90">{grade}</span> : null}
      </div>
    </div>
  );
}

export function NoOfficialGrade({ className }: { className?: string }) {
  return (
    <div className={cn("min-w-0 rounded-lg border border-dashed px-3 py-2 text-muted-foreground", className)} data-testid="no-official-grade">
      <div className="flex items-center gap-1 text-[11px] font-medium tracking-wide uppercase">
        <ShieldCheck className="size-3.5" aria-hidden /> Official
      </div>
      <div className="text-sm">Not shared by your school</div>
    </div>
  );
}

export function EstimateGrade({ percent, letter, confidence, size = "md", className }: { percent: number | null; letter: string | null; confidence?: Confidence; size?: "md" | "lg"; className?: string }) {
  return (
    <div
      className={cn("min-w-0 rounded-lg border-2 border-dashed border-estimate/70 bg-estimate-soft px-3 py-2 text-estimate", className)}
      data-testid="estimate-grade"
    >
      <div className="flex items-center gap-1 text-[11px] font-medium tracking-wide uppercase">
        <span aria-hidden>≈</span> Estimate <span className="sr-only">(calculated by this app, not official)</span>
      </div>
      <div className={cn("font-semibold tabular-nums [overflow-wrap:anywhere]", size === "lg" ? "text-3xl" : "text-xl")}>
        {percent !== null ? formatPercent(percent, 2) : "—"}
        {letter ? <span className="ml-1.5 text-base font-medium opacity-90">{letter}</span> : null}
      </div>
      {confidence && confidence !== "high" && percent !== null ? <ConfidenceBadge confidence={confidence} className="mt-1" /> : null}
    </div>
  );
}

export function ConfidenceBadge({ confidence, className }: { confidence: Confidence; className?: string }) {
  if (confidence === "high" || confidence === "none") return null;
  return (
    <Badge variant={confidence === "low" ? "danger" : "warning"} className={cn("max-w-full whitespace-normal", className)}>
      <CircleHelp aria-hidden /> {confidence === "low" ? "Low confidence" : "Medium confidence"}
    </Badge>
  );
}

export function TrendIndicator({ trend }: { trend: CourseCardView["trend"] }) {
  if (!trend) return <span className="text-xs text-muted-foreground">Not enough history for a trend</span>;
  const { direction, delta } = trend;
  const Icon = direction === "up" ? TrendingUp : direction === "down" ? TrendingDown : Minus;
  const color = direction === "up" ? "text-success" : direction === "down" ? "text-destructive" : "text-muted-foreground";
  const text = direction === "flat" ? "Holding steady" : `${direction === "up" ? "Up" : "Down"} ${Math.abs(delta)} pts`;
  return (
    <span className={cn("inline-flex items-center gap-1 text-sm font-medium", color)} data-testid="trend">
      <Icon className="size-4" aria-hidden />
      {text}
      <span className="sr-only"> over the last two weeks</span>
    </span>
  );
}
