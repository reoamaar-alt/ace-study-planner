import { LogOut, Settings, User } from "lucide-react";
import Link from "next/link";
import { signOutAction } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";

/**
 * Profile / sign-out menu. A native <details>/<summary> disclosure: no client JS needed, works
 * with keyboard (Enter/Space toggles, Tab reaches items) and screen readers out of the box.
 */
export function ProfileMenu({ name, email }: { name: string; email: string }) {
  return (
    <details className="group relative">
      <summary
        role="button"
        className="flex h-11 min-w-11 cursor-pointer list-none items-center gap-2 rounded-full px-2 text-sm font-medium text-foreground marker:content-none hover:bg-muted [&::-webkit-details-marker]:hidden"
        aria-label={`Account menu for ${name}`}
      >
        <span className="flex size-7 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
          <User className="size-4" aria-hidden />
        </span>
        <span className="hidden max-w-28 truncate lg:inline">{name}</span>
      </summary>
      <div className="absolute top-full right-0 z-40 mt-2 w-56 rounded-lg border bg-card p-1.5 text-sm shadow-lg">
        <div className="px-2.5 py-2">
          <p className="truncate font-medium">{name}</p>
          <p className="truncate text-xs text-muted-foreground">{email}</p>
        </div>
        <hr className="my-1" />
        <Link href="/settings" className="flex min-h-11 items-center gap-2 rounded-md px-2.5 hover:bg-muted">
          <Settings className="size-4" aria-hidden /> Settings
        </Link>
        <form action={signOutAction}>
          <Button type="submit" variant="ghost" className="h-11 w-full justify-start gap-2 px-2.5 font-normal">
            <LogOut className="size-4" aria-hidden /> Sign out
          </Button>
        </form>
      </div>
    </details>
  );
}
