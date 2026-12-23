import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { QuizTaker } from "@/components/ai/quiz-taker";
import { PageHeader } from "@/components/app/misc";
import { requireUser } from "@/server/auth/session";
import { getCourse } from "@/server/repos/courses";
import { getQuizForTaking } from "@/server/repos/study-tools";

type Params = Promise<{ courseId: string; quizId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const user = await requireUser();
  const { quizId } = await params;
  const quiz = await getQuizForTaking(user.id, quizId);
  return { title: quiz?.title ?? "Quiz" };
}

export default async function QuizPage({ params }: { params: Params }) {
  const user = await requireUser();
  const { courseId, quizId } = await params;
  const [course, quiz] = await Promise.all([getCourse(user.id, courseId), getQuizForTaking(user.id, quizId)]);
  if (!course || !quiz || quiz.courseId !== courseId) notFound();

  return (
    <>
      <PageHeader back={{ href: `/courses/${course.id}`, label: course.name }} title={quiz.title} description={`Practice quiz · ${quiz.difficulty} · doesn't affect your grade`} />
      <QuizTaker
        quizId={quiz.id}
        questions={quiz.questions.map((q) => ({ id: q.id, type: q.type, prompt: q.prompt, options: q.options as { id: string; text: string }[] | null }))}
      />
    </>
  );
}
