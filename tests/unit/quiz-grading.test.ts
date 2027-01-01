import { describe, it, expect } from "vitest";
import { gradeQuizQuestion } from "@/lib/ai/quiz-grading";

const choice = { id: "q", type: "MULTIPLE_CHOICE" as const, prompt: "Largest?", options: [{ id: "A", text: "One" }, { id: "B", text: "Two" }], correctAnswer: "B", explanation: "2 > 1" };

describe("practice quiz feedback", () => {
  it("renders option text, not internal IDs, and grades using the key", () => {
    expect(gradeQuizQuestion(choice, "A")).toMatchObject({ studentAnswer: "One", correctAnswer: "Two", isCorrect: false });
    expect(gradeQuizQuestion(choice, " b ")).toMatchObject({ studentAnswer: "Two", correctAnswer: "Two", isCorrect: true });
  });
  it("does not award points for blank, forged, or option-text answers", () => {
    expect(gradeQuizQuestion(choice, " ")).toMatchObject({ studentAnswer: null, isCorrect: false });
    for (const answer of ["Two", "C"]) expect(gradeQuizQuestion(choice, answer)).toMatchObject({ studentAnswer: "Unrecognized option", isCorrect: false });
  });
  it("does not pretend to auto-grade written explanations", () => {
    const q = { ...choice, type: "SHORT_ANSWER" as const, options: null, correctAnswer: "Two" };
    for (const a of ["Two", "Two is larger because 2 > 1", undefined]) expect(gradeQuizQuestion(q, a).isCorrect).toBeNull();
  });
  it("does not score a malformed choice key", () => {
    expect(gradeQuizQuestion({ ...choice, correctAnswer: "Z" }, "A")).toMatchObject({ correctAnswer: "Answer key unavailable", isCorrect: null });
  });
  it("grades true/false independently of case and whitespace", () => {
    const q = { ...choice, type: "TRUE_FALSE" as const, correctAnswer: "true", options: null };
    expect(gradeQuizQuestion(q, " TRUE ").isCorrect).toBe(true);
    expect(gradeQuizQuestion(q, "false").isCorrect).toBe(false);
  });
});
