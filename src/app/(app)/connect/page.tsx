import type { Metadata } from "next";
import { Clock, Info, Lock, ShieldCheck, TriangleAlert } from "lucide-react";
import { ConnectionAlerts, RefreshButton, type ConnectionView } from "@/components/app/sync-status";
import { PageHeader } from "@/components/app/misc";
import { SubmitButton } from "@/components/app/submit-button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LocalTime } from "@/components/app/local-time";
import { isCanvasConfigured } from "@/lib/env";
import { PLANNED_PROVIDERS, PROVIDERS } from "@/lib/lms/registry";
import { requireUser } from "@/server/auth/session";
import { listConnections } from "@/server/repos/connections";
import { connectSampleAction } from "../actions";
import { CanvasConnectForm } from "./canvas-form";

export const metadata: Metadata = { title: "Connect your school" };

const ERRORS: Record<string, string> = {
  denied: "You chose not to allow access, so nothing was connected. You can try again whenever you like.",
  state: "That sign-in link expired or didn't match. Please start again from here.",
  exchange: "Your school's Canvas didn't accept the connection. Try again. If it keeps happening, ask your school's Canvas administrator whether this app is enabled.",
  sync: "We connected, but couldn't import your courses. Try refreshing.",
  invalid: "Something about that request wasn't valid. Please try again.",
  "account-restricted": "Canvas connection is limited to a single pre-configured account on this deployment.",
};

type SP = Promise<Record<string, string | string[] | undefined>>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function ConnectPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const connections = await listConnections(user.id);
  const canvasReady = isCanvasConfigured();
  const provider = (id: string) => PROVIDERS.find((p) => p.id === id)!;
  const canvas = provider("canvas");
  const sample = provider("mock");
  const infiniteCampus = provider("infinite-campus");
  const error = first(sp.error);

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
      <PageHeader title="Connect your school" description="Choose how to bring in your courses, assignments and grades." />

      <div className="space-y-6">
        {first(sp.welcome) ? (
          <Alert variant="success">
            <ShieldCheck aria-hidden />
            <AlertTitle>Welcome! Your account is ready.</AlertTitle>
            <AlertDescription>Connect a school below, or try the sample school first to see how everything works.</AlertDescription>
          </Alert>
        ) : null}
        {error ? (
          <Alert variant="destructive" data-testid="connect-error">
            <TriangleAlert aria-hidden />
            <AlertTitle>Couldn&apos;t connect</AlertTitle>
            <AlertDescription>{ERRORS[error] ?? ERRORS.invalid}</AlertDescription>
          </Alert>
        ) : null}

        <ConnectionAlerts connections={views.filter((v) => v.status !== "ACTIVE")} />

        {views.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Connected</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="divide-y">
                {views.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-medium">{v.label}</p>
                      <p className="text-sm text-muted-foreground">
                        {v.courseCount} course{v.courseCount === 1 ? "" : "s"}
                        {v.lastSyncAt ? (
                          <>
                            {" "}
                            · synced <LocalTime iso={v.lastSyncAt} mode="datetime" />
                          </>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={v.status === "ACTIVE" ? "success" : v.status === "NEEDS_REAUTH" ? "warning" : "danger"}>{v.status === "ACTIVE" ? "Connected" : v.status === "NEEDS_REAUTH" ? "Sign in again" : "Problem"}</Badge>
                      <RefreshButton connectionId={v.id} />
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card data-testid="provider-canvas">
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <CardTitle>{canvas.name}</CardTitle>
                <Badge variant="success">Available</Badge>
              </div>
              <CardDescription>{canvas.summary}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="flex gap-2 text-sm">
                <Lock className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>{canvas.authMethod}</span>
              </p>
              {!canvasReady ? (
                <Alert variant="info">
                  <Info aria-hidden />
                  <AlertTitle>Canvas isn&apos;t configured on this server</AlertTitle>
                  <AlertDescription>
                    <p>An administrator needs to add Canvas developer-key credentials. Until then you can try everything with the sample school. Setup steps are in <span className="[overflow-wrap:anywhere]">docs/CANVAS_INTEGRATION.md</span>.</p>
                  </AlertDescription>
                </Alert>
              ) : null}
              <CanvasConnectForm configured={canvasReady} />
            </CardContent>
          </Card>

          <Card data-testid="provider-sample">
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <CardTitle>{sample.name}</CardTitle>
                <Badge variant="info">Demo</Badge>
              </div>
              <CardDescription>{sample.summary}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">All names, courses and grades are fictional. Nothing is sent to any real school. Choosing another persona replaces the sample courses.</p>
              <div className="flex flex-col gap-2 xl:flex-row">
                <form action={connectSampleAction} className="flex-1">
                  <input type="hidden" name="persona" value="high-school" />
                  <SubmitButton className="w-full" variant="secondary" pendingText="Loading…">
                    High-school student
                  </SubmitButton>
                </form>
                <form action={connectSampleAction} className="flex-1">
                  <input type="hidden" name="persona" value="college" />
                  <SubmitButton className="w-full" variant="secondary" pendingText="Loading…">
                    College student
                  </SubmitButton>
                </form>
              </div>
            </CardContent>
          </Card>

          <Card className="opacity-90 lg:col-span-2" data-testid="provider-infinite-campus" aria-disabled="true">
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <CardTitle>{infiniteCampus.name}</CardTitle>
                <Badge variant="muted">
                  <Clock aria-hidden /> Coming soon
                </Badge>
              </div>
              <CardDescription>{infiniteCampus.summary}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="font-medium">What has to exist first</p>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                {infiniteCampus.requirements.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              <p className="text-muted-foreground">
                Also planned: {PLANNED_PROVIDERS.join(", ")}. Each will be added the same way, as a separate adapter using an official access method.
              </p>
            </CardContent>
          </Card>
        </div>

        <Alert variant="default">
          <Lock aria-hidden />
          <AlertTitle>We will never ask for your school password</AlertTitle>
          <AlertDescription>If any page or message asks you to type your school password into this app, don&apos;t. Connections use your school&apos;s own sign-in page and can be revoked in Settings at any time.</AlertDescription>
        </Alert>
      </div>
    </>
  );
}
