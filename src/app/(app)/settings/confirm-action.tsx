"use client";

import { useActionState, useRef } from "react";
import { SubmitButton } from "@/components/app/submit-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteAccountAction, type ActionState } from "../actions";

/**
 * Destructive action behind an explicit confirmation dialog. The form lives outside the dialog's portal and is
 * submitted programmatically: Radix unmounts the confirm button as it closes, which would cancel a native submit.
 */
export function ConfirmAction({
  triggerLabel,
  title,
  description,
  confirmLabel,
  action,
  hidden,
  triggerVariant = "outline",
  icon,
}: {
  triggerLabel: string;
  title: string;
  description: string;
  confirmLabel: string;
  action: (fd: FormData) => void | Promise<void>;
  hidden?: Record<string, string>;
  triggerVariant?: "outline" | "destructive";
  icon?: React.ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <>
      <form ref={formRef} action={action}>
        {Object.entries(hidden ?? {}).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
      </form>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button type="button" variant={triggerVariant} className="h-auto min-h-11 max-w-full whitespace-normal text-center py-2">
            {icon}
            {triggerLabel}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => formRef.current?.requestSubmit()}>
              {confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function DeleteAccountForm({ email }: { email: string }) {
  const [state, action] = useActionState<ActionState | undefined, FormData>(deleteAccountAction, undefined);
  return (
    <form action={action} className="space-y-3">
      {state?.error ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="space-y-1.5">
        <Label htmlFor="confirm">
          Type <span className="font-mono [overflow-wrap:anywhere]">{email}</span> to confirm
        </Label>
        <Input id="confirm" name="confirm" autoComplete="off" required />
      </div>
      <SubmitButton variant="destructive" className="h-auto min-h-11 max-w-full whitespace-normal text-center py-2" pendingText="Deleting…">
        Delete my account and all data
      </SubmitButton>
    </form>
  );
}
