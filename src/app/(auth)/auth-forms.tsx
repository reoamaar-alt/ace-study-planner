"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/app/submit-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signInAction, signUpAction, type AuthFormState } from "./actions";

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const describedBy = (id: string, error?: string, hint?: string) => (error ? `${id}-error` : hint ? `${id}-hint` : undefined);

export function SignInForm() {
  const [state, action] = useActionState<AuthFormState | undefined, FormData>(signInAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      {state?.error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <Field id="email" label="Email">
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={state?.values?.email} key={state?.values?.email} />
      </Field>
      <Field id="password" label="Password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <SubmitButton className="w-full" size="lg" pendingText="Signing in…">
        Sign in
      </SubmitButton>
      <p className="text-center text-sm text-muted-foreground">
        New here?{" "}
        <Link href="/sign-up" className="font-medium text-primary underline underline-offset-2">
          Create an account
        </Link>
      </p>
    </form>
  );
}

export function SignUpForm() {
  const [state, action] = useActionState<AuthFormState | undefined, FormData>(signUpAction, undefined);
  const fe = state?.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4" noValidate>
      {state?.error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <Field id="displayName" label="First name or nickname" error={fe.displayName?.[0]}>
        <Input id="displayName" name="displayName" autoComplete="given-name" required maxLength={60} defaultValue={state?.values?.displayName} aria-invalid={!!fe.displayName} aria-describedby={describedBy("displayName", fe.displayName?.[0])} />
      </Field>
      <Field id="email" label="Email" error={fe.email?.[0]}>
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={state?.values?.email} aria-invalid={!!fe.email} aria-describedby={describedBy("email", fe.email?.[0])} />
      </Field>
      <Field id="password" label="Password" error={fe.password?.[0]} hint="At least 10 characters. This is a password for this app only.">
        <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={10} aria-invalid={!!fe.password} aria-describedby={describedBy("password", fe.password?.[0], "hint")} />
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">I&apos;m in…</legend>
        <div className="grid grid-cols-2 gap-2">
          {[
            ["HIGH_SCHOOL", "High school"],
            ["COLLEGE", "College"],
          ].map(([value, text]) => (
            <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-input bg-card px-3 has-[:checked]:border-primary has-[:checked]:bg-secondary">
              <input type="radio" name="studentLevel" value={value} required className="size-4 accent-[var(--primary)]" defaultChecked={(state?.values?.studentLevel || "HIGH_SCHOOL") === value} />
              <span className="text-sm">{text}</span>
            </label>
          ))}
        </div>
        {fe.studentLevel ? <p className="text-sm text-destructive">{fe.studentLevel[0]}</p> : null}
      </fieldset>
      <div className="space-y-1">
        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input type="checkbox" name="attested13Plus" required className="mt-0.5 size-5 accent-[var(--primary)]" aria-invalid={!!fe.attested13Plus} />
          <span>I am 13 years old or older.</span>
        </label>
        {fe.attested13Plus ? <p className="text-sm text-destructive">{fe.attested13Plus[0]}</p> : null}
      </div>
      <p className="text-xs text-muted-foreground">
        We never ask for your school password. You&apos;ll connect your school through its own official sign-in. See our{" "}
        <Link href="/privacy" className="underline underline-offset-2">
          privacy notice
        </Link>
        .
      </p>
      <SubmitButton className="w-full" size="lg" pendingText="Creating account…">
        Create account
      </SubmitButton>
      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/sign-in" className="font-medium text-primary underline underline-offset-2">
          Sign in
        </Link>
      </p>
    </form>
  );
}
