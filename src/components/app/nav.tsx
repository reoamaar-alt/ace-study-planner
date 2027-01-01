"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, CalendarClock, LayoutDashboard, Settings, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, match: ["/dashboard"] },
  { href: "/courses", label: "Courses", icon: BookOpen, match: ["/courses"] },
  { href: "/upcoming", label: "Upcoming", icon: CalendarClock, match: ["/upcoming"] },
  { href: "/resources", label: "Resources", icon: Sparkles, match: ["/resources"] },
  { href: "/settings", label: "Settings", icon: Settings, match: ["/settings"] },
] as const;

function useActive() {
  const pathname = usePathname();
  return (match: readonly string[]) => match.some((m) => pathname === m || pathname.startsWith(`${m}/`));
}

/** Desktop sidebar. */
export function SidebarNav() {
  const active = useActive();
  return (
    <nav aria-label="Main" className="hidden w-40 shrink-0 lg:w-52 flex-col gap-1 md:flex">
      {ITEMS.map(({ href, label, icon: Icon, match }) => {
        const on = active(match);
        return (
          <Link
            key={href}
            href={href}
            aria-current={on ? "page" : undefined}
            className={cn("flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors", on ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
          >
            <Icon className="size-5" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Mobile bottom tab bar: thumb-reachable, 48px+ targets, safe-area aware. */
export function MobileNav() {
  const active = useActive();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {ITEMS.map(({ href, label, icon: Icon, match }) => {
          const on = active(match);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={on ? "page" : undefined}
                className={cn("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", on ? "text-primary" : "text-muted-foreground")}
              >
                <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors", on && "bg-secondary")}>
                  <Icon className="size-5" aria-hidden />
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
