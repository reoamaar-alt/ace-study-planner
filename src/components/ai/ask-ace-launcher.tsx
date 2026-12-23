"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetTrigger } from "@/components/ui/sheet";
import type { ChatContextInput } from "@/app/(app)/ai-actions";
import { AskAceChat } from "./ask-ace-chat";

/** "Ask Ace" button that opens a scoped chat panel. Mounted globally (top bar) and per-assignment. */
export function AskAceLauncher({
  context,
  label = "Ask Ace",
  variant = "outline",
  size = "sm",
  title,
  subtitle,
  blurb,
}: {
  context: ChatContextInput;
  label?: string;
  variant?: "outline" | "default" | "ghost";
  size?: "sm" | "default" | "icon";
  title: string;
  subtitle?: string;
  blurb: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant={variant} size={size} data-testid="ask-ace-button">
          <Sparkles aria-hidden /> {label}
        </Button>
      </SheetTrigger>
      <SheetContent className="p-0" data-testid="ask-ace-panel">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          {subtitle ? <SheetDescription>{subtitle}</SheetDescription> : null}
        </SheetHeader>
        <div className="min-h-0 flex-1">{open ? <AskAceChat context={context} blurb={blurb} /> : null}</div>
      </SheetContent>
    </Sheet>
  );
}
