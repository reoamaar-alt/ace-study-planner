"use client";

import { useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { SubmitButton } from "@/components/app/submit-button";
import { syncNowAction } from "@/app/(app)/actions";

export function RefreshButton({ connectionId, back = "dashboard", size = "sm", compact = false }: { connectionId: string; back?: "dashboard" | "settings"; size?: "sm" | "default"; compact?: boolean }) {
  const [error, setError] = useState(false);
  return (
    <form action={async (fd) => {
      setError(false);
      try {
        await syncNowAction(fd);
      } catch (err) {
        unstable_rethrow(err);
        setError(true);
      }
    }}>
      <input type="hidden" name="connectionId" value={connectionId} />
      <input type="hidden" name="back" value={back} />
      <SubmitButton variant="outline" size={size} pendingText={compact ? <span className="hidden lg:inline">Refreshing…</span> : "Refreshing…"} className={compact ? "size-11 px-0 lg:w-auto lg:px-3" : undefined} aria-label="Refresh" title="Refresh">
        <RefreshCw aria-hidden /> <span className={compact ? "hidden lg:inline" : undefined}>Refresh</span>
      </SubmitButton>
      {error ? <p role="alert" className="mt-1 max-w-48 text-xs text-destructive">Could not confirm refresh. Check your connection and try again.</p> : null}
    </form>
  );
}

