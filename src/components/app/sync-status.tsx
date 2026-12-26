import Link from "next/link";
import { CircleCheck, RefreshCw, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { SubmitButton } from "@/components/app/submit-button";
import { syncNowAction } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";

export interface ConnectionView {
  id: string;
  provider: "CANVAS" | "MOCK";
  label: string;
  status: "ACTIVE" | "NEEDS_REAUTH" | "ERROR";
  lastSyncAt: string | null;
  lastSyncError: string | null;
  courseCount: number;
}

export function RefreshButton({ connectionId, back = "dashboard", size = "sm", compact = false }: { connectionId: string; back?: "dashboard" | "settings"; size?: "sm" | "default"; compact?: boolean }) {
  return (
    <form action={syncNowAction}>
      <input type="hidden" name="connectionId" value={connectionId} />
      <input type="hidden" name="back" value={back} />
      <SubmitButton variant="outline" size={size} pendingText={compact ? <span className="hidden lg:inline">Refreshing…</span> : "Refreshing…"} className={compact ? "size-11 px-0 lg:w-auto lg:px-3" : undefined} aria-label="Refresh" title="Refresh">
        <RefreshCw aria-hidden /> <span className={compact ? "hidden lg:inline" : undefined}>Refresh</span>
      </SubmitButton>
    </form>
  );
}

/** Integration-error state: says what happened in plain language and offers the one right next step. */
export function ConnectionAlerts({ connections, flash }: { connections: ConnectionView[]; flash?: { synced?: boolean; syncError?: string; connected?: string } }) {
  const broken = connections.filter((c) => c.status !== "ACTIVE" || c.lastSyncError);
  return (
    <div className="space-y-3">
      {flash?.connected ? (
        <Alert variant="success">
          <CircleCheck aria-hidden />
          <AlertTitle>{flash.connected === "sample" ? "Sample school connected" : "School connected"}</AlertTitle>
          <AlertDescription>
            {flash.connected === "sample" ? "You're looking at fictional demo data, so feel free to click around." : "Your courses were imported. Estimates are labelled and kept separate from your official grades."}
          </AlertDescription>
        </Alert>
      ) : null}
      {flash?.synced ? (
        <Alert variant="success">
          <CircleCheck aria-hidden />
          <AlertTitle>Up to date</AlertTitle>
        </Alert>
      ) : null}
      {flash?.syncError === "too-soon" ? (
        <Alert variant="info">
          <AlertTitle>Just synced</AlertTitle>
          <AlertDescription>Give it a minute before refreshing again.</AlertDescription>
        </Alert>
      ) : null}
      {broken.map((c) => (
        <Alert key={c.id} variant={c.status === "NEEDS_REAUTH" ? "warning" : "destructive"} data-testid="connection-error">
          <TriangleAlert aria-hidden />
          <AlertTitle>{c.status === "NEEDS_REAUTH" ? `${c.label}: please sign in again` : `${c.label}: couldn't sync`}</AlertTitle>
          <AlertDescription>
            <p>{c.lastSyncError ?? "Something went wrong while syncing."}</p>
            <p>Your last successful data is still shown below and nothing was deleted.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {c.status === "NEEDS_REAUTH" ? (
                <Button asChild size="sm">
                  <Link href="/connect">Reconnect</Link>
                </Button>
              ) : (
                <RefreshButton connectionId={c.id} />
              )}
            </div>
          </AlertDescription>
        </Alert>
      ))}
    </div>
  );
}
