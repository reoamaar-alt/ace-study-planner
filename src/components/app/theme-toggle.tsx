"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

type Theme = "light" | "dark" | "system";

const EVENT = "ace-theme";

function read(): Theme {
  try {
    const saved = localStorage.getItem("theme");
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system"; // storage unavailable: follow the device
  }
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

function apply(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

/** Cycles system → light → dark. The initial class is set by an inline script before first paint (no flash). */
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSyncExternalStore(subscribe, read, () => "system" as Theme);
  const next: Theme = theme === "system" ? "light" : theme === "light" ? "dark" : "system";
  const label = theme === "system" ? "Theme: match device" : theme === "light" ? "Theme: light" : "Theme: dark";

  return (
    <Button
      variant="ghost"
      size="icon"
      className={className}
      aria-label={`${label}. Activate to change.`}
      title={label}
      onClick={() => {
        try {
          if (next === "system") localStorage.removeItem("theme");
          else localStorage.setItem("theme", next);
        } catch {
          /* ignore */
        }
        apply(next);
        window.dispatchEvent(new Event(EVENT));
      }}
    >
      {theme === "dark" ? <Moon aria-hidden /> : <Sun aria-hidden />}
      <span className="sr-only">{label}</span>
    </Button>
  );
}
