import type { Metadata } from "next";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { isSingleAccountMode } from "@/lib/env";
import { SignUpForm } from "../auth-forms";

export const metadata: Metadata = { title: "Create your account" };

export default function SignUpPage() {
  if (isSingleAccountMode()) {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Sign-ups are closed</h1>
        </div>
        <Alert variant="info" data-testid="signup-disabled">
          <AlertTitle>This deployment is limited to a single account</AlertTitle>
          <AlertDescription>New accounts can&apos;t be created here right now. If you were expecting access, ask whoever is running this deployment to sign you in directly.</AlertDescription>
        </Alert>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Create your account</h1>
        <p className="text-sm text-muted-foreground">Free. Takes a minute. You can explore with sample data before connecting anything.</p>
      </div>
      <SignUpForm />
    </div>
  );
}
