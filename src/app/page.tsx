import Link from "next/link";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { AceMascot } from "@/components/app/mascot";
import { Logo } from "@/components/app/misc";
import { ManualCalculator } from "@/components/app/manual-calculator";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/server/auth/session";

export default async function Home() {
  // Signed-in students go straight to their dashboard — never through an introduction page.
  if (await getCurrentUser()) redirect("/dashboard");

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 px-3 py-4 sm:px-6">
        <Logo className="shrink-0" />
        <div className="flex items-center gap-1 sm:gap-2">
          <ThemeToggle className="size-11" />
          <Button asChild variant="ghost" className="h-11 px-2 sm:px-4">
            <Link href="/sign-in">Sign in</Link>
          </Button>
          <Button asChild className="h-11 px-2 sm:px-4">
            <Link href="/sign-up">Create account</Link>
          </Button>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-4xl flex-1 space-y-6 px-4 pb-10 sm:px-6">
        <div className="flex items-center gap-3">
          <AceMascot size={52} />
          <div>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Calculate your grade</h1>
            <p className="text-sm text-muted-foreground">No account needed. Sign in to sync real courses from Canvas instead.</p>
          </div>
        </div>

        <ManualCalculator />

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
          <p className="flex items-center gap-2 text-sm">
            <Lock className="size-4 shrink-0 text-primary" aria-hidden />
            Want your real grades? Connect Canvas — read-only, and we never see your school password.
          </p>
          <Button asChild size="sm" variant="secondary">
            <Link href="/sign-in">Sign in to connect Canvas</Link>
          </Button>
        </div>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-muted-foreground sm:px-6">
          <p>Not affiliated with Instructure, Infinite Campus or any school. Estimates are not official grades.</p>
          <Link href="/privacy" className="hover:text-foreground">
            Privacy
          </Link>
        </div>
      </footer>
    </div>
  );
}
