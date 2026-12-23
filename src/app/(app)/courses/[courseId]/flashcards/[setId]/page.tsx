import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FlashcardReviewer } from "@/components/ai/flashcard-reviewer";
import { PageHeader } from "@/components/app/misc";
import { requireUser } from "@/server/auth/session";
import { getCourse } from "@/server/repos/courses";
import { getFlashcardSet } from "@/server/repos/study-tools";

type Params = Promise<{ courseId: string; setId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const user = await requireUser();
  const { setId } = await params;
  const set = await getFlashcardSet(user.id, setId);
  return { title: set?.title ?? "Flashcards" };
}

export default async function FlashcardsPage({ params }: { params: Params }) {
  const user = await requireUser();
  const { courseId, setId } = await params;
  const [course, set] = await Promise.all([getCourse(user.id, courseId), getFlashcardSet(user.id, setId)]);
  if (!course || !set || set.courseId !== courseId) notFound();

  return (
    <>
      <PageHeader back={{ href: `/courses/${course.id}`, label: course.name }} title={set.title} description="Flip through and mark what you know — this never affects your grade." />
      <FlashcardReviewer cards={set.cards.map((c) => ({ id: c.id, kind: c.kind, front: c.front, back: c.back, state: c.state }))} />
    </>
  );
}
