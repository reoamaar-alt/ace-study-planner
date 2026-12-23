import type { AssessmentKind } from "./types";

/** Best-effort classification of an assignment from its title and submission types. Display/priority only. */
export function inferKind(name: string, submissionTypes: string[] = []): AssessmentKind {
  const n = name.toLowerCase();
  if (/\bfinal\b.*\b(exam|examination|test|assessment)\b|\bfinal exam\b|^final$|\bcomprehensive exam\b/.test(n)) return "final-exam";
  if (/\b(midterm|mid-term|exam|test|unit test|chapter test)\b/.test(n)) return "test";
  if (/\bquiz\b/.test(n) || submissionTypes.includes("online_quiz")) return "quiz";
  if (/\b(project|portfolio|capstone|presentation)\b/.test(n)) return "project";
  if (/\b(discussion|forum|post|reply)\b/.test(n) || submissionTypes.includes("discussion_topic")) return "discussion";
  if (/\b(homework|hw|problem set|worksheet|reading|response|lab|essay|paper|analysis|assignment)\b/.test(n)) return "homework";
  return "other";
}

export const KIND_LABEL: Record<AssessmentKind, string> = {
  homework: "Assignment",
  quiz: "Quiz",
  test: "Test",
  "final-exam": "Final exam",
  project: "Project",
  discussion: "Discussion",
  other: "Other",
};

/** Kinds worth calling out on the dashboard ("upcoming quizzes, tests and final exams"). */
export const HIGH_STAKES: ReadonlySet<AssessmentKind> = new Set(["quiz", "test", "final-exam"]);
