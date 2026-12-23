import "server-only";
import type { GeneratedFlashcardSet, GeneratedQuiz } from "@/lib/ai/types";
import { prisma } from "../db";

/** Quizzes and flashcards generated from synchronized course material. Progress here never touches a grade. */

async function ownsCourse(userId: string, courseId: string): Promise<boolean> {
  return (await prisma.course.count({ where: { id: courseId, userId } })) === 1;
}

// ---- Quizzes ------------------------------------------------------------------------------------

export async function createQuiz(userId: string, courseId: string, assignmentId: string | null, provider: "MOCK" | "ANTHROPIC", difficulty: string, topic: string, quiz: GeneratedQuiz) {
  if (!(await ownsCourse(userId, courseId))) return null;
  return prisma.quiz.create({
    data: {
      userId,
      courseId,
      assignmentId,
      title: quiz.title.slice(0, 150),
      topic: topic.slice(0, 150),
      difficulty,
      provider,
      questions: {
        create: quiz.questions.map((q, i) => ({
          userId,
          type: q.type,
          prompt: q.prompt.slice(0, 1000),
          options: q.options ?? undefined,
          correctAnswer: q.correctAnswer.slice(0, 500),
          explanation: q.explanation.slice(0, 1000),
          position: i,
        })),
      },
    },
    include: { questions: { orderBy: { position: "asc" } } },
  });
}

export async function listQuizzes(userId: string, courseId: string) {
  return prisma.quiz.findMany({ where: { userId, courseId }, orderBy: { createdAt: "desc" }, include: { _count: { select: { questions: true, attempts: true } } } });
}

/** For TAKING a quiz: never exposes the correct answer or explanation. */
export async function getQuizForTaking(userId: string, quizId: string) {
  const quiz = await prisma.quiz.findFirst({ where: { id: quizId, userId }, include: { questions: { orderBy: { position: "asc" } } } });
  if (!quiz) return null;
  return { ...quiz, questions: quiz.questions.map(({ correctAnswer: _c, explanation: _e, ...q }) => q) };
}

export async function deleteQuiz(userId: string, quizId: string): Promise<boolean> {
  const r = await prisma.quiz.deleteMany({ where: { id: quizId, userId } });
  return r.count === 1;
}

export interface GradedQuestion {
  id: string;
  prompt: string;
  studentAnswer: string | null;
  correctAnswer: string;
  explanation: string;
  isCorrect: boolean;
}

/** Grades server-side against the stored answer key — never trusts a client-supplied "correct" flag. */
export async function recordQuizAttempt(userId: string, quizId: string, answers: Record<string, string>): Promise<{ score: number; total: number; questions: GradedQuestion[] } | null> {
  const quiz = await prisma.quiz.findFirst({ where: { id: quizId, userId }, include: { questions: { orderBy: { position: "asc" } } } });
  if (!quiz) return null;
  const questions: GradedQuestion[] = quiz.questions.map((q) => {
    const studentAnswer = answers[q.id] ?? null;
    const isCorrect = studentAnswer !== null && studentAnswer.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();
    return { id: q.id, prompt: q.prompt, studentAnswer, correctAnswer: q.correctAnswer, explanation: q.explanation, isCorrect };
  });
  const score = questions.filter((q) => q.isCorrect).length;
  await prisma.quizAttempt.create({ data: { userId, quizId, answers, score, total: questions.length } });
  return { score, total: questions.length, questions };
}

// ---- Flashcards ---------------------------------------------------------------------------------

export async function createFlashcardSet(userId: string, courseId: string, assignmentId: string | null, provider: "MOCK" | "ANTHROPIC", topic: string, set: GeneratedFlashcardSet) {
  if (!(await ownsCourse(userId, courseId))) return null;
  return prisma.flashcardSet.create({
    data: {
      userId,
      courseId,
      assignmentId,
      title: set.title.slice(0, 150),
      topic: topic.slice(0, 150),
      provider,
      cards: { create: set.cards.map((c, i) => ({ userId, kind: c.kind, front: c.front.slice(0, 600), back: c.back.slice(0, 600), position: i })) },
    },
    include: { cards: { orderBy: { position: "asc" } } },
  });
}

export async function listFlashcardSets(userId: string, courseId: string) {
  return prisma.flashcardSet.findMany({ where: { userId, courseId }, orderBy: { createdAt: "desc" }, include: { _count: { select: { cards: true } } } });
}

export async function getFlashcardSet(userId: string, setId: string) {
  return prisma.flashcardSet.findFirst({ where: { id: setId, userId }, include: { cards: { orderBy: { position: "asc" } } } });
}

export async function deleteFlashcardSet(userId: string, setId: string): Promise<boolean> {
  const r = await prisma.flashcardSet.deleteMany({ where: { id: setId, userId } });
  return r.count === 1;
}

export async function reviewFlashcard(userId: string, cardId: string, state: "AGAIN" | "REVIEW" | "KNOW"): Promise<boolean> {
  const r = await prisma.flashcard.updateMany({ where: { id: cardId, userId }, data: { state, reviewedAt: new Date() } });
  return r.count === 1;
}
