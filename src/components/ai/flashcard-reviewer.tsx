"use client";

import { useMemo, useState, useTransition } from "react";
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
  const [, startTransition] = useTransition();

  const card = cards[index];
  const counts = useMemo(() => {
    const c = { KNOW: 0, REVIEW: 0, AGAIN: 0 };
    for (const x of cards) c[x.state]++;
    return c;
  }, [cards]);

  function mark(state: ReviewState) {
    if (!card) return;
    setCards((cs) => cs.map((c) => (c.id === card.id ? { ...c, state } : c)));
    startTransition(() => {
      void reviewFlashcardAction(card.id, state);
    });
    setFlipped(false);
    setIndex((i) => (i + 1 < cards.length ? i + 1 : i));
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

      <div className="flex justify-center gap-2">
        <Button type="button" variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10" onClick={() => mark("AGAIN")}>
          Again
        </Button>
        <Button type="button" variant="outline" className="border-warning/50 text-warning hover:bg-warning-soft" onClick={() => mark("REVIEW")}>
          Review
        </Button>
        <Button type="button" variant="outline" className="border-success/40 text-success hover:bg-success-soft" onClick={() => mark("KNOW")}>
          Know
        </Button>
      </div>
    </div>
  );
}
