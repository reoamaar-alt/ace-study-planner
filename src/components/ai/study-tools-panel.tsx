"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Layers, Loader2, ListChecks, Sparkles, Trash2 } from "lucide-react";
import {
  deleteFlashcardSetAction,
  deleteQuizAction,
  generateFlashcardsAction,
  generateQuizAction,
  listFlashcardSetsAction,
  listQuizzesAction,
} from "@/app/(app)/ai-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Difficulty = "easy" | "medium" | "hard";
const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];

interface QuizRow {
  id: string;
  title: string;
  difficulty: string;
  provider: "MOCK" | "ANTHROPIC";
  createdAt: Date | string;
  _count: { questions: number; attempts: number };
}
interface SetRow {
  id: string;
  title: string;
  provider: "MOCK" | "ANTHROPIC";
  createdAt: Date | string;
  _count: { cards: number };
}

/** Course-level "study tools": generate practice quizzes and flashcard sets from synced material, and manage past ones. */
export function StudyToolsPanel({ courseId, assignmentId }: { courseId: string; assignmentId?: string }) {
  const [quizzes, setQuizzes] = useState<QuizRow[] | null>(null);
  const [sets, setSets] = useState<SetRow[] | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function refresh() {
    const [q, f] = await Promise.all([listQuizzesAction(courseId), listFlashcardSetsAction(courseId)]);
    setQuizzes(q);
    setSets(f);
  }

  useEffect(() => {
    let active = true;
    Promise.all([listQuizzesAction(courseId), listFlashcardSetsAction(courseId)]).then(([q, f]) => {
      if (active) {
        setQuizzes(q);
        setSets(f);
      }
    }).catch((err) => {
      unstable_rethrow(err);
      if (active) setError("Couldn't load study tools. Check your connection and reload the page.");
    });
    return () => { active = false; };
  }, [courseId, assignmentId]);

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    startTransition(async () => {
      try {
        const r = await action();
        if (!r.ok) setError(r.error ?? "Couldn't complete this action.");
        else await refresh();
      } catch (err) {
        unstable_rethrow(err);
        setError("Couldn't confirm this action. Check your connection and reload the page before trying again.");
      }
    });
  }

  function makeQuiz() {
    run(() => generateQuizAction(courseId, assignmentId, difficulty));
  }

  function makeFlashcards() {
    run(() => generateFlashcardsAction(courseId, assignmentId, difficulty));
  }

  function removeQuiz(id: string) {
    run(() => deleteQuizAction(id, courseId));
  }

  function removeSet(id: string) {
    run(() => deleteFlashcardSetAction(id, courseId));
  }

  return (
    <Card data-testid="study-tools-panel">
      <CardHeader>
        <CardTitle className="text-base">Study tools</CardTitle>
        <CardDescription>AI-generated practice quizzes and flashcards from your synced material — labelled, paraphrased, and never affecting your grade.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded-md border" role="group" aria-label="Difficulty">
            {DIFFICULTIES.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDifficulty(d)}
                aria-pressed={difficulty === d}
                className={`px-2.5 py-1.5 text-xs capitalize ${difficulty === d ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              >
                {d}
              </button>
            ))}
          </div>
          <Button type="button" size="sm" variant="outline" onClick={makeQuiz} disabled={pending} data-testid="generate-quiz">
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ListChecks aria-hidden />} Generate quiz
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={makeFlashcards} disabled={pending} data-testid="generate-flashcards">
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Layers aria-hidden />} Generate flashcards
          </Button>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        {quizzes && quizzes.length > 0 ? (
          <div>
            <h3 className="mb-1.5 text-sm font-semibold">Quizzes</h3>
            <ul className="divide-y rounded-lg border" data-testid="quiz-list">
              {quizzes.map((q) => (
                <li key={q.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <div>
                    <Link href={`/courses/${courseId}/quizzes/${q.id}`} className="font-medium text-primary hover:underline">
                      {q.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {q._count.questions} questions · {q.difficulty}
                      {q.provider === "MOCK" ? (
                        <Badge variant="muted" className="ml-1.5 text-[10px]">
                          Demo AI
                        </Badge>
                      ) : null}
                      {q._count.attempts > 0 ? ` · attempted ${q._count.attempts}×` : ""}
                    </p>
                  </div>
                  <Button type="button" size="icon" variant="ghost" aria-label="Delete quiz" disabled={pending} onClick={() => removeQuiz(q.id)}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {sets && sets.length > 0 ? (
          <div>
            <h3 className="mb-1.5 text-sm font-semibold">Flashcard sets</h3>
            <ul className="divide-y rounded-lg border" data-testid="flashcard-set-list">
              {sets.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <div>
                    <Link href={`/courses/${courseId}/flashcards/${s.id}`} className="font-medium text-primary hover:underline">
                      {s.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {s._count.cards} cards
                      {s.provider === "MOCK" ? (
                        <Badge variant="muted" className="ml-1.5 text-[10px]">
                          Demo AI
                        </Badge>
                      ) : null}
                    </p>
                  </div>
                  <Button type="button" size="icon" variant="ghost" aria-label="Delete flashcard set" disabled={pending} onClick={() => removeSet(s.id)}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {quizzes && sets && quizzes.length === 0 && sets.length === 0 ? (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Sparkles className="size-4" aria-hidden /> Nothing generated yet — try a quiz or flashcards above.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
