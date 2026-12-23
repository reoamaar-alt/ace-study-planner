const DAY = 86_400_000;

export function formatPercent(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${Number(value.toFixed(decimals))}%`;
}

export function formatPoints(value: number): string {
  return Number(value.toFixed(2)).toString();
}

/** Whole calendar days from `now` to `iso` (UTC calendar; the browser refines this with local time). */
export function daysUntil(iso: string | Date, now: Date = new Date()): number {
  const t = typeof iso === "string" ? new Date(iso) : iso;
  const a = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
  const b = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((a - b) / DAY);
}

export function relativeDays(days: number): string {
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days === -1) return "Due yesterday";
  if (days < 0) return `${-days} days overdue`;
  return `Due in ${days} days`;
}

export function pluralize(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function letterOrDash(letter: string | null | undefined): string {
  return letter ?? "—";
}
