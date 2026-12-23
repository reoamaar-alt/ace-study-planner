import Link from "next/link";
import { Logo } from "@/components/app/misc";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <Logo />
      <h1 className="text-3xl font-bold">We can&apos;t find that page</h1>
      <p className="text-muted-foreground">It may have been removed, or it might belong to a different account. Nothing was changed.</p>
      <Button asChild>
        <Link href="/dashboard">Back to your courses</Link>
      </Button>
    </main>
  );
}
