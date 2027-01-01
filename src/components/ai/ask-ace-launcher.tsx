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
  compact = false,
  title,
  subtitle,
  blurb,
}: {
  context: ChatContextInput;
  label?: string;
  variant?: "outline" | "default" | "ghost";
  size?: "sm" | "default" | "icon";
  compact?: boolean;
  title: string;
  subtitle?: string;
  blurb: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant={variant} size={size} className={compact ? "size-11 px-0 lg:w-auto lg:px-3" : undefined} aria-label={label} title={label} data-testid="ask-ace-button">
          <Sparkles aria-hidden /> <span className={compact ? "hidden lg:inline" : undefined}>{label}</span>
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
