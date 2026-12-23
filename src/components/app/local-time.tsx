"use client";

import { useSyncExternalStore } from "react";

type Mode = "date" | "datetime" | "relative";

function utcFallback(iso: string, mode: Mode): string {
  const d = new Date(iso);
  const text = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC", ...(mode === "datetime" ? { year: "numeric" } : {}) });
  return mode === "relative" ? `Due ${text}` : text;
}

function localText(iso: string, mode: Mode): string {
  const d = new Date(iso);
  if (mode === "date") return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  if (mode === "datetime") return d.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(d) - startOf(new Date())) / 86_400_000);
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days === -1) return "Due yesterday";
  return days < 0 ? `${-days} days overdue` : `Due in ${days} days`;
}

const subscribe = () => () => {};

/**
 * Shows a date in the STUDENT'S time zone. The server can't know it, so the server render (and the
 * hydration pass) shows a neutral UTC date and the browser then switches to local time. Implemented with
 * useSyncExternalStore so there is no hydration mismatch and no set-state-in-effect.
 */
export function LocalTime({ iso, mode = "date", className }: { iso: string; mode?: Mode; className?: string }) {
  const text = useSyncExternalStore(
    subscribe,
    () => localText(iso, mode),
    () => utcFallback(iso, mode),
  );
  return (
    <time dateTime={iso} className={className}>
      {text}
    </time>
  );
}
