"use client";

import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { CheckCircle2, XCircle, BookOpen } from "lucide-react";
import { submitQuizAttemptAction } from "@/app/(app)/ai-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { GradedQuestion } from "@/lib/ai/quiz-grading";
import { Card, CardContent } from "@/components/ui/card";

interface Question {
  id: string;
  type: "MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER";
  prompt: string;
  options: { id: string; text: string }[] | null;
}

export function QuizTaker({ quizId, questions }: { quizId: string; questions: Question[] }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ score: number; total: number; questions: GradedQuestion[] } | null>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function submit() {
    setError(null);
    startTransition(async () => {
      try {
        const r = await submitQuizAttemptAction(quizId, answers);
        if (!r) setError("Couldn't submit your answers. Try again.");
        else setResult(r);
      } catch (err) {
        unstable_rethrow(err);
        setError("Couldn't confirm submission. Your answers are still here. Check your connection and try again.");
      }
    });
  }

  if (result) {
    return (
      <div className="space-y-4">
        <Card>
          <CardContent className="py-4">
            <p className="text-lg font-semibold" data-testid="quiz-score">
              {result.total > 0 ? `${result.score} / ${result.total} correct on scored questions` : "Review your answers"}
            </p>
            <p className="text-sm text-muted-foreground">Written answers are for self-review, not automatically scored. This practice score is just for you — it never touches your official or estimated grade.</p>
          </CardContent>
        </Card>
        {result.questions.map((q, i) => (
          <Card key={q.id} className={q.isCorrect === null ? undefined : q.isCorrect ? "border-success/40" : "border-destructive/40"}>
            <CardContent className="space-y-1.5 py-4">
              <p className="flex items-start gap-2 font-medium">
                {q.isCorrect === null ? <BookOpen className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden /> : q.isCorrect ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> : <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />}
                <span>
                  {i + 1}. {q.prompt}
                </span>
              </p>
              {q.studentAnswer !== null ? <p className="pl-6 text-sm text-muted-foreground">Your answer: {q.studentAnswer}</p> : <p className="pl-6 text-sm text-muted-foreground">Not answered</p>}
              {q.isCorrect === null ? <p className="pl-6 text-sm text-muted-foreground">Self-review reference: {q.correctAnswer}</p> : !q.isCorrect ? <p className="pl-6 text-sm text-muted-foreground">Correct answer: {q.correctAnswer}</p> : null}
              <p className="pl-6 text-sm">{q.explanation}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {questions.map((q, i) => (
        <Card key={q.id} data-testid="quiz-question">
          <CardContent className="space-y-2 py-4">
            <p className="font-medium">
              {i + 1}. {q.prompt}
            </p>
            {q.type === "MULTIPLE_CHOICE" && q.options ? (
              <div className="flex flex-col gap-1.5" role="radiogroup" aria-label={q.prompt}>
                {q.options.map((o) => (
                  <label key={o.id} className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                    <input type="radio" name={q.id} value={o.id} disabled={pending} checked={answers[q.id] === o.id} onChange={() => setAnswers((a) => ({ ...a, [q.id]: o.id }))} />
                    {o.text}
                  </label>
                ))}
              </div>
            ) : q.type === "TRUE_FALSE" ? (
              <div className="flex gap-2" role="radiogroup" aria-label={q.prompt}>
                {["true", "false"].map((v) => (
                  <Button key={v} type="button" size="sm" disabled={pending} variant={answers[q.id] === v ? "default" : "outline"} onClick={() => setAnswers((a) => ({ ...a, [q.id]: v }))}>
                    {v === "true" ? "True" : "False"}
                  </Button>
                ))}
              </div>
            ) : (
              <textarea
                value={answers[q.id] ?? ""}
                onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                disabled={pending}
                rows={2}
                maxLength={1000}
                placeholder="Your answer…"
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                aria-label={`Answer for question ${i + 1}`}
              />
            )}
          </CardContent>
        </Card>
      ))}
      <div className="flex items-center gap-2">
        <Button type="button" onClick={submit} disabled={pending}>
          Submit quiz
        </Button>
        <Badge variant="muted">{Object.values(answers).filter((a) => a.trim()).length} / {questions.length} answered</Badge>
      </div>
    </div>
  );
}
