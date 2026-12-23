"use client";

import Link from "next/link";
import { useEffect } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Last-resort error boundary. It never shows technical details (they can contain data); it logs a digest for support. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("UI error", error.digest ?? "no-digest");
  }, [error]);
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-4 text-center" role="alert">
      <TriangleAlert className="size-10 text-warning" aria-hidden />
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="text-muted-foreground">We couldn&apos;t load this page. Your data is safe and nothing was changed. Try again, or go back to your courses.</p>
      {error.digest ? <p className="text-xs text-muted-foreground">Reference: {error.digest}</p> : null}
      <div className="flex gap-2">
        <Button onClick={reset}>Try again</Button>
        <Button asChild variant="outline">
          <Link href="/dashboard">Your courses</Link>
        </Button>
      </div>
    </main>
  );
}
