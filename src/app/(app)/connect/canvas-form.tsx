"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/app/submit-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { startCanvasAction, type ActionState } from "../actions";

export function CanvasConnectForm({ configured }: { configured: boolean }) {
  const [state, action] = useActionState<ActionState | undefined, FormData>(startCanvasAction, undefined);
  return (
    <form action={action} className="space-y-3" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor="host">Your school&apos;s Canvas address</Label>
        <Input id="host" name="host" placeholder="myschool.instructure.com" autoComplete="off" autoCapitalize="none" spellCheck={false} inputMode="url" required disabled={!configured} aria-describedby="host-help" />
        <p id="host-help" className="text-xs text-muted-foreground">
          The address you use to log in to Canvas. You&apos;ll be sent there to approve read-only access.
        </p>
      </div>
      {state?.error ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <SubmitButton disabled={!configured} pendingText="Redirecting to Canvas…">
        Continue to Canvas
      </SubmitButton>
    </form>
  );
}
