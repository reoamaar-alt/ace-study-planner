import type { GeneratedQuiz } from "./types";

export interface GradedQuestion {
  id: string;
  prompt: string;
  studentAnswer: string | null;
  correctAnswer: string;
  explanation: string;
  /** null = self-review, not part of the objective score. */
  isCorrect: boolean | null;
}

type StoredQuestion = Omit<GeneratedQuiz["questions"][number], "options"> & { id: string; options: unknown };

function normalize(value: string) {
  return value.trim().toLowerCase();
}

function optionText(options: unknown, id: string): string | null {
  if (!Array.isArray(options)) return null;
  const option = options.find((o: unknown) => o !== null && typeof o === "object" && "id" in o && typeof o.id === "string" && normalize(o.id) === normalize(id));
  return typeof option?.text === "string" ? option.text : null;
}

/** Score using the stored key, but display actual choice text; never grade prose by string equality. */
export function gradeQuizQuestion(q: StoredQuestion, answer?: string): GradedQuestion {
  const studentAnswer = answer?.trim() || null;
  const base = { id: q.id, prompt: q.prompt, explanation: q.explanation };
  if (q.type === "SHORT_ANSWER") {
    return { ...base, studentAnswer, correctAnswer: q.correctAnswer, isCorrect: null };
  }
  if (q.type === "MULTIPLE_CHOICE") {
    const key = optionText(q.options, q.correctAnswer);
    const choice = studentAnswer === null ? null : optionText(q.options, studentAnswer);
    return {
      ...base,
      studentAnswer: studentAnswer === null ? null : choice ?? "Unrecognized option",
      correctAnswer: key ?? "Answer key unavailable",
      isCorrect: key === null ? null : choice !== null && normalize(studentAnswer!) === normalize(q.correctAnswer),
    };
  }
  const key = normalize(q.correctAnswer);
  return { ...base, studentAnswer, correctAnswer: q.correctAnswer, isCorrect: key !== "true" && key !== "false" ? null : studentAnswer !== null && normalize(studentAnswer) === key };
}
