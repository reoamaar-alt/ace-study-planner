import type { Metadata } from "next";
import Link from "next/link";
import { Bot, Download, Lock, Trash2, Unplug } from "lucide-react";
import { ConnectionAlerts, RefreshButton, type ConnectionView } from "@/components/app/sync-status";
import { LocalTime } from "@/components/app/local-time";
import { PageHeader } from "@/components/app/misc";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isSingleAccountMode, isRealAIConfigured } from "@/lib/env";
import { requireUser } from "@/server/auth/session";
import { listConnections } from "@/server/repos/connections";
import { deleteAllAiChatsAction, deleteAllStudyToolsAction } from "../ai-actions";
import { deleteSyncedDataAction, disconnectAction } from "../actions";
import { ConfirmAction, DeleteAccountForm } from "./confirm-action";

export const metadata: Metadata = { title: "Settings & privacy" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function SettingsPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const connections = await listConnections(user.id);
  const views: ConnectionView[] = connections.map((c) => ({
    id: c.id,
    provider: c.provider,
    label: c.label,
    status: c.status,
    lastSyncAt: c.lastSyncAt?.toISOString() ?? null,
    lastSyncError: c.lastSyncError,
    courseCount: c._count.courses,
  }));

  return (
    <>
      <PageHeader title="Settings & privacy" description="You're in control of your data." />
      <div className="space-y-6">
        {first(sp.disconnected) ? (
          <Alert variant="success" data-testid="flash-disconnected">
            <AlertTitle>Disconnected</AlertTitle>
            <AlertDescription>Access was revoked where possible, the stored credentials were deleted, and the courses imported from that school were removed.</AlertDescription>
          </Alert>
        ) : null}
        {first(sp.dataDeleted) ? (
          <Alert variant="success" data-testid="flash-data-deleted">
            <AlertTitle>School data deleted</AlertTitle>
            <AlertDescription>Imported courses, assignments and scores were removed. Your connections and account are unchanged, and a refresh will import fresh data.</AlertDescription>
          </Alert>
        ) : null}
        {first(sp.aiChatsDeleted) ? (
          <Alert variant="success" data-testid="flash-ai-chats-deleted">
            <AlertTitle>Ask Ace chat history deleted</AlertTitle>
            <AlertDescription>Every conversation was removed.</AlertDescription>
          </Alert>
        ) : null}
        {first(sp.aiStudyToolsDeleted) ? (
          <Alert variant="success" data-testid="flash-ai-study-tools-deleted">
            <AlertTitle>Generated quizzes and flashcards deleted</AlertTitle>
            <AlertDescription>Every quiz, flashcard set and their progress were removed.</AlertDescription>
          </Alert>
        ) : null}
        <ConnectionAlerts connections={views} flash={{ synced: first(sp.synced) === "1", syncError: first(sp.syncError) }} />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Account</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-3 text-sm lg:grid-cols-3">
              <div>
                <dt className="text-muted-foreground">Name</dt>
                <dd className="font-medium">{user.displayName}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Email</dt>
                <dd className="font-medium break-all">{user.email}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Level</dt>
                <dd className="font-medium">{user.studentLevel === "COLLEGE" ? "College" : "High school"}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <Card data-testid="connections-card">
          <CardHeader>
            <CardTitle className="text-base">Connected school systems</CardTitle>
            <CardDescription>Disconnecting revokes access at your school where supported, deletes the stored credentials, and removes everything imported from it.</CardDescription>
          </CardHeader>
          <CardContent>
            {views.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing connected. <Link href="/connect" className="text-primary underline underline-offset-2">Connect a school</Link>.
              </p>
            ) : (
              <ul className="divide-y">
                {views.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-testid="connection-item">
                    <div>
                      <p className="font-medium">{v.label}</p>
                      <p className="text-sm text-muted-foreground">
                        {v.provider === "MOCK" ? "Sample data · " : ""}
                        {v.courseCount} course{v.courseCount === 1 ? "" : "s"}
                        {v.lastSyncAt ? (
                          <>
                            {" "}
                            · synced <LocalTime iso={v.lastSyncAt} mode="datetime" />
                          </>
                        ) : null}
                      </p>
                      <Badge variant={v.status === "ACTIVE" ? "success" : v.status === "NEEDS_REAUTH" ? "warning" : "danger"} className="mt-1">
                        {v.status === "ACTIVE" ? "Connected" : v.status === "NEEDS_REAUTH" ? "Sign in again" : "Problem"}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <RefreshButton connectionId={v.id} back="settings" size="default" />
                      <ConfirmAction
                        triggerLabel="Disconnect"
                        icon={<Unplug aria-hidden />}
                        title={`Disconnect ${v.label}?`}
                        description="We'll revoke our access, delete the stored credentials, and delete the courses, assignments and scores imported from this school. You can reconnect any time."
                        confirmLabel="Disconnect and delete its data"
                        action={disconnectAction}
                        hidden={{ connectionId: v.id }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Your data</CardTitle>
            <CardDescription>What we keep, and how to take it with you or erase it.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>We store only what the features need: course/assignment summaries, your own scores, module and page titles, and simplified instructions/syllabus text. Never files, submission contents, comments, or other students&apos; data.</li>
              <li>Imported data is replaced on each refresh and deleted when you disconnect. Data for courses that ended over a year ago is purged automatically.</li>
              <li>Your provider access tokens are encrypted at rest and never sent to your browser.</li>
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <a href="/api/export" download>
                  <Download aria-hidden /> Download my data (JSON)
                </a>
              </Button>
              <ConfirmAction
                triggerLabel="Delete imported school data"
                icon={<Trash2 aria-hidden />}
                title="Delete all imported school data?"
                description="This removes the courses, assignments, scores, modules, scenarios and study progress imported from every connected school. Your connections stay, and a refresh will import fresh data."
                confirmLabel="Delete imported data"
                action={deleteSyncedDataAction}
              />
            </div>
          </CardContent>
        </Card>

        <Card data-testid="ai-settings-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Bot className="size-4" aria-hidden /> Ask Ace &amp; AI study tools
            </CardTitle>
            <CardDescription>What Ace&apos;s AI features can see, and how to clear them.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">AI provider:</span>
              {isRealAIConfigured() ? <Badge variant="success">Live (Anthropic)</Badge> : <Badge variant="muted" className="max-w-full whitespace-normal">Demo mode — no API key configured</Badge>}
              {isSingleAccountMode() ? <Badge variant="warning">Single-account mode: locked to demo</Badge> : null}
            </div>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Ask Ace only uses material synced from your own connected courses (instructions, rubrics, modules, syllabus, your own past scores) and never another student&apos;s data.</li>
              <li>It won&apos;t complete graded work or give direct answers to active quizzes/tests — it shifts to hints and explanations instead.</li>
              <li>Generated quizzes and flashcards are paraphrased from your synced material, clearly labelled, and never affect your official or estimated grade.</li>
              <li>
                {isSingleAccountMode()
                  ? "This is a single-account deployment: the AI provider is forced to demo mode in configuration, so no Canvas-derived data can leave the app for AI processing, regardless of any API key."
                  : isRealAIConfigured()
                    ? "Chat messages are sent to Anthropic's API to generate a reply."
                    : "No message content leaves this app in demo mode — replies are generated locally, not by a real AI provider."}
              </li>
            </ul>
            <div className="flex flex-wrap gap-2">
              <ConfirmAction
                triggerLabel="Delete Ask Ace chat history"
                icon={<Trash2 aria-hidden />}
                title="Delete all Ask Ace conversations?"
                description="This permanently deletes every chat you've had with Ask Ace, across every course and assignment."
                confirmLabel="Delete chat history"
                action={deleteAllAiChatsAction}
              />
              <ConfirmAction
                triggerLabel="Delete generated quizzes & flashcards"
                icon={<Trash2 aria-hidden />}
                title="Delete all generated quizzes and flashcards?"
                description="This permanently deletes every AI-generated quiz and flashcard set, and any progress on them."
                confirmLabel="Delete study tools"
                action={deleteAllStudyToolsAction}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Lock className="size-4" aria-hidden /> Our privacy commitments
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li>We never ask for or store your school password.</li>
              <li>We do not sell student information or use it for advertising.</li>
              <li>We do not use your records or content to train AI models.</li>
              <li>Access is read-only. We can&apos;t submit, change or delete anything at your school.</li>
            </ul>
            <p>
              Read the full{" "}
              <Link href="/privacy" className="text-primary underline underline-offset-2">
                privacy notice
              </Link>
              . This app is a study-planning tool, and its privacy controls do not by themselves make it compliant with FERPA, COPPA or any other law; professional legal review is required before any real-world launch.
            </p>
          </CardContent>
        </Card>

        <Card className="border-destructive/40" data-testid="danger-zone">
          <CardHeader>
            <CardTitle className="text-base text-destructive">Delete account</CardTitle>
            <CardDescription>Permanently deletes your account, every connection, and all data. This can&apos;t be undone.</CardDescription>
          </CardHeader>
          <CardContent>
            <DeleteAccountForm email={user.email} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
