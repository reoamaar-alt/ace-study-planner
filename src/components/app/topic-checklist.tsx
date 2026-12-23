"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Check, ExternalLink, RotateCcw, Sparkles, UserRound } from "lucide-react";
import { setTopicAction } from "@/app/(app)/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Concept } from "@/lib/study/analyze";
import type { ResourceLink } from "@/lib/study/resources";
import { cn } from "@/lib/utils";

export type TopicStatus = "UNDERSTOOD" | "REVIEW";

export interface ChecklistConcept extends Concept {
  resources: ResourceLink[];
}

const SOURCE_TEXT: Record<Concept["source"], string> = {
  assignment: "the assignment",
  rubric: "the rubric",
  module: "the course module",
  "course-page": "a course page",
  syllabus: "the syllabus",
  "your-past-work": "your past scores",
};

export function TopicChecklist({ courseId, concepts, initial }: { courseId: string; concepts: ChecklistConcept[]; initial: Record<string, TopicStatus> }) {
  const [saved, setSaved] = useState<Record<string, TopicStatus>>(initial);
  const [optimistic, applyOptimistic] = useOptimistic(saved, (state, patch: { key: string; status: TopicStatus | null }) => {
    const next = { ...state };
    if (patch.status === null) delete next[patch.key];
    else next[patch.key] = patch.status;
    return next;
  });
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const understood = concepts.filter((c) => optimistic[c.key] === "UNDERSTOOD").length;
  const review = concepts.filter((c) => optimistic[c.key] === "REVIEW").length;

  function mark(c: ChecklistConcept, status: TopicStatus | null) {
    setError(null);
    startTransition(async () => {
      applyOptimistic({ key: c.key, status });
      const r = await setTopicAction(courseId, c.key, c.label, status);
      if (r.ok) {
        setSaved((s) => {
          const next = { ...s };
          if (status === null) delete next[c.key];
          else next[c.key] = status;
          return next;
        });
      } else setError(r.error ?? "Couldn't save that. Try again.");
    });
  }

  if (concepts.length === 0) {
    return (
      <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground" data-testid="no-concepts">
        We couldn&apos;t find enough information in this assignment or its module to suggest topics. Check the instructions, ask your teacher what will be covered, or look at your class notes.
      </p>
    );
  }

  return (
    <div className="space-y-4" data-testid="topic-checklist">
      <div className="space-y-1.5" aria-live="polite">
        <p className="text-sm">
          <strong data-testid="understood-count">{understood}</strong> of {concepts.length} marked understood
          {review > 0 ? <span className="text-muted-foreground"> · {review} to review</span> : null}
        </p>
        <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={concepts.length} aria-valuenow={understood} aria-label="Topics understood">
          <div className="h-full rounded-full bg-success transition-all" style={{ width: `${(understood / concepts.length) * 100}%` }} />
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <ul className="space-y-3">
        {concepts.map((c) => {
          const status = optimistic[c.key];
          return (
            <li
              key={c.key}
              data-testid="concept"
              data-key={c.key}
              className={cn("rounded-lg border p-3", status === "UNDERSTOOD" && "border-success/40 bg-success-soft/40", status === "REVIEW" && "border-warning/50 bg-warning-soft/60")}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="leading-snug font-medium">{c.label}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {c.origin === "stated" ? (
                      <Badge variant="default" data-testid="origin-stated">
                        <UserRound aria-hidden /> Stated by your teacher
                      </Badge>
                    ) : (
                      <Badge variant="outline" data-testid="origin-inferred">
                        <Sparkles aria-hidden /> Inferred
                      </Badge>
                    )}
                    <span>from {SOURCE_TEXT[c.source]}</span>
                  </p>
                </div>
                <div className="flex shrink-0 gap-1.5" role="group" aria-label={`Progress for ${c.label}`}>
                  <Button type="button" size="sm" variant={status === "UNDERSTOOD" ? "default" : "outline"} aria-pressed={status === "UNDERSTOOD"} onClick={() => mark(c, status === "UNDERSTOOD" ? null : "UNDERSTOOD")}>
                    <Check aria-hidden /> Understood
                  </Button>
                  <Button type="button" size="sm" variant={status === "REVIEW" ? "default" : "outline"} aria-pressed={status === "REVIEW"} onClick={() => mark(c, status === "REVIEW" ? null : "REVIEW")}>
                    <RotateCcw aria-hidden /> Needs review
                  </Button>
                </div>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                <span className="font-medium text-foreground">Why: </span>
                {c.evidence}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                <span className="font-medium text-foreground">How to study it: </span>
                {c.tip}
              </p>
              {c.resources.length > 0 ? (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer font-medium text-primary">Learning resources ({c.resources.length})</summary>
                  <ul className="mt-2 space-y-2">
                    {c.resources.map((r) => (
                      <li key={r.url} className="rounded-md bg-muted/60 p-2">
                        <a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
                          {r.title} <ExternalLink className="size-3.5" aria-hidden />
                          <span className="sr-only">(opens {r.providerName} in a new tab)</span>
                        </a>
                        <p className="mt-0.5 text-xs text-muted-foreground">{r.why}</p>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
