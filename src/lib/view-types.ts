import type { Confidence, GradeWarning } from "@/lib/grades";

/** Plain, serializable shapes handed from server components to UI. They contain NO credentials. */

export interface OfficialView {
  score: number | null;
  grade: string | null;
}

export interface NextAssignmentView {
  id: string;
  name: string;
  kind: string;
  kindLabel: string;
  dueAt: string;
  pointsPossible: number;
  /** How far this one assignment can move the course grade (percentage points), when computable. */
  swing: number | null;
}

export interface CourseCardView {
  id: string;
  name: string;
  code: string | null;
  term: string | null;
  scheme: "points" | "weighted";
  official: OfficialView | null;
  estimate: { percent: number | null; letter: string | null; confidence: Confidence };
  target: number | null;
  trend: { direction: "up" | "down" | "flat"; delta: number } | null;
  next: NextAssignmentView | null;
  missingCount: number;
  pendingCount: number;
  /** Warnings worth showing on a card (severity warning/critical). */
  warnings: GradeWarning[];
  mismatch: string | null;
  syncedAt: string;
}
