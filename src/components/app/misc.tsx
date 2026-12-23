import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AceMascot } from "@/components/app/mascot";
import { cn } from "@/lib/utils";
import type { GradeWarning } from "@/lib/grades";

export const BRAND = "Ace";

export function Logo({ className, mascotSize = 30 }: { className?: string; mascotSize?: number }) {
  return (
    <Link href="/" className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)} aria-label={`${BRAND} home`}>
      <AceMascot size={mascotSize} />
      <span className="text-lg">{BRAND}</span>
    </Link>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-12 text-center">
      {icon ? <div className="text-muted-foreground [&>svg]:size-10">{icon}</div> : <AceMascot variant="thinking" size={48} />}
      <h2 className="text-lg font-semibold">{title}</h2>
      {children ? <div className="max-w-md text-sm text-muted-foreground">{children}</div> : null}
      {action}
    </div>
  );
}

/** Data-quality and math warnings, never hidden and never styled as errors when they are just caveats. */
export function WarningList({ warnings, className }: { warnings: GradeWarning[]; className?: string }) {
  const shown = warnings.filter((w) => w.severity !== "info");
  if (shown.length === 0) return null;
  return (
    <div className={cn("space-y-2", className)} data-testid="warnings">
      {shown.map((w) => (
        <Alert key={w.code} variant={w.severity === "critical" ? "destructive" : "warning"}>
          <TriangleAlert aria-hidden />
          <AlertTitle>{w.severity === "critical" ? "This estimate may be unreliable" : "Heads up"}</AlertTitle>
          <AlertDescription>{w.message}</AlertDescription>
        </Alert>
      ))}
    </div>
  );
}

export function PageHeader({ title, description, actions, back }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="mb-6 space-y-2">
      {back ? (
        <Link href={back.href} className="inline-flex min-h-8 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          ← {back.label}
        </Link>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-balance sm:text-3xl">{title}</h1>
          {description ? <div className="text-sm text-muted-foreground">{description}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}
