"use client";

import { useMemo, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { RotateCw } from "lucide-react";
import { reviewFlashcardAction } from "@/app/(app)/ai-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type ReviewState = "AGAIN" | "REVIEW" | "KNOW";

interface Card {
  id: string;
  kind: string;
  front: string;
  back: string;
  state: ReviewState;
}

const KIND_LABEL: Record<string, string> = {
  definition: "Definition",
  formula: "Formula",
  "worked-example": "Worked example",
  "mistake-review": "Mistake review",
};

export function FlashcardReviewer({ cards: initial }: { cards: Card[] }) {
  const [cards, setCards] = useState(initial);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const card = cards[index];
  const counts = useMemo(() => {
    const c = { KNOW: 0, REVIEW: 0, AGAIN: 0 };
    for (const x of cards) c[x.state]++;
    return c;
  }, [cards]);

  function mark(state: ReviewState) {
    if (!card || pending) return;
    setError(null);
    startTransition(async () => {
      try {
        const r = await reviewFlashcardAction(card.id, state);
        if (!r.ok) {
          setError("Couldn't save your review. Try again.");
          return;
        }
        setCards((cs) => cs.map((c) => (c.id === card.id ? { ...c, state } : c)));
        setFlipped(false);
        setIndex((i) => (i + 1 < cards.length ? i + 1 : i));
      } catch (err) {
        unstable_rethrow(err);
        setError("Couldn't confirm your review. Check your connection and try again.");
      }
    });
  }

  if (!card) {
    return <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No flashcards in this set.</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>
          Card {index + 1} of {cards.length}
        </span>
        <span className="flex gap-1.5">
          <Badge variant="success">{counts.KNOW} know</Badge>
          <Badge variant="warning">{counts.REVIEW} review</Badge>
          <Badge variant="danger">{counts.AGAIN} again</Badge>
        </span>
      </div>

      <button type="button" onClick={() => setFlipped((f) => !f)} className="block w-full text-left" data-testid="flashcard" aria-label="Flip card">
        <Card className="min-h-48 cursor-pointer transition-colors hover:border-primary/40">
          <CardContent className="flex min-h-48 flex-col items-center justify-center gap-3 p-6 text-center">
            <Badge variant="muted">{KIND_LABEL[card.kind] ?? card.kind}</Badge>
            <p className={cn("text-lg font-medium", flipped && "text-muted-foreground")}>{flipped ? card.back : card.front}</p>
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <RotateCw className="size-3" aria-hidden /> {flipped ? "Showing answer — tap to flip back" : "Tap to reveal"}
            </span>
          </CardContent>
        </Card>
      </button>

      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div className="flex justify-center gap-2">
        <Button type="button" variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10" disabled={pending} onClick={() => mark("AGAIN")}>
          Again
        </Button>
        <Button type="button" variant="outline" className="border-warning/50 text-warning hover:bg-warning-soft" disabled={pending} onClick={() => mark("REVIEW")}>
          Review
        </Button>
        <Button type="button" variant="outline" className="border-success/40 text-success hover:bg-success-soft" disabled={pending} onClick={() => mark("KNOW")}>
          Know
        </Button>
      </div>
    </div>
  );
}
