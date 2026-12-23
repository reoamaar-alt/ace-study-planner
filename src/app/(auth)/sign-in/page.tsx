import type { Metadata } from "next";
import { AceMascot } from "@/components/app/mascot";
import { SignInForm } from "../auth-forms";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <AceMascot size={44} />
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Welcome back</h1>
          <p className="text-sm text-muted-foreground">Sign in to your Ace account.</p>
        </div>
      </div>
      <SignInForm />
    </div>
  );
}
