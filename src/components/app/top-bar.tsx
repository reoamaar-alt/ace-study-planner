import Link from "next/link";
import { Plug, Settings, TriangleAlert } from "lucide-react";
import { AskAceLauncher } from "@/components/ai/ask-ace-launcher";
import { Logo } from "@/components/app/misc";
import { ProfileMenu } from "@/components/app/profile-menu";
import { RefreshButton } from "@/components/app/sync-status";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface TopBarConnection {
  id: string;
  status: "ACTIVE" | "NEEDS_REAUTH" | "ERROR";
  lastSyncAt: string | null;
}

export interface TopBarUser {
  displayName: string;
  email: string;
}

function syncStatus(connections: TopBarConnection[]): { text: string; tone: "success" | "warning" | "danger" | "muted"; refreshId: string | null; needsReauth: boolean } {
  if (connections.length === 0) return { text: "Not connected", tone: "muted", refreshId: null, needsReauth: false };
  const primary = connections.find((c) => c.status === "ACTIVE") ?? connections[0]!;
  if (primary.status === "NEEDS_REAUTH") return { text: "Sign in again", tone: "warning", refreshId: null, needsReauth: true };
  if (primary.status === "ERROR") return { text: "Sync failed", tone: "danger", refreshId: primary.id, needsReauth: false };
  return { text: primary.lastSyncAt ? "Synced" : "Not synced yet", tone: "success", refreshId: primary.id, needsReauth: false };
}

/** Persistent top bar: mascot/wordmark, sync status + Sync button, theme, settings, account menu. */
export function TopBar({ user, connections }: { user: TopBarUser; connections: TopBarConnection[] }) {
  const status = syncStatus(connections);
  return (
    <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur" style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}>
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
        <Logo className="shrink-0" />
        <div className="flex shrink-0 items-center gap-1 lg:gap-2">
          <span className="sr-only items-center gap-1.5 text-sm text-muted-foreground lg:not-sr-only lg:flex" data-testid="sync-status">
            <Badge variant={status.tone === "muted" ? "muted" : status.tone}>{status.text}</Badge>
          </span>
          {status.refreshId ? (
            <RefreshButton connectionId={status.refreshId} size="sm" compact />
          ) : (
            <Button asChild variant="outline" size="sm" className="size-11 px-0 lg:w-auto lg:px-3">
              <Link href="/connect" aria-label={status.needsReauth ? "Reconnect" : "Connect Canvas"} title={status.needsReauth ? "Reconnect" : "Connect Canvas"}>
                <Plug aria-hidden />
                <span className="hidden lg:inline">{status.needsReauth ? "Reconnect" : "Connect Canvas"}</span>
              </Link>
            </Button>
          )}
          <AskAceLauncher
            context={{ scope: "GLOBAL" }}
            title="Ask Ace"
            compact
            subtitle="Across your connected courses"
            blurb="Ask about any of your connected courses. Open a specific assignment and tap Ask Ace there for help scoped to just that assignment."
          />
          <ThemeToggle className="size-11" />
          <Button asChild variant="ghost" size="icon" className="hidden lg:inline-flex" aria-label="Settings" title="Settings">
            <Link href="/settings">
              <Settings aria-hidden />
            </Link>
          </Button>
          <ProfileMenu name={user.displayName} email={user.email} />
        </div>
      </div>
      {status.tone === "danger" || status.tone === "warning" ? (
        <div className="mx-auto flex max-w-6xl justify-end px-3 pb-2 sm:px-6 lg:hidden" data-testid="compact-sync-warning">
          <Badge variant={status.tone}><TriangleAlert aria-hidden />{status.text}</Badge>
        </div>
      ) : null}
    </header>
  );
}
