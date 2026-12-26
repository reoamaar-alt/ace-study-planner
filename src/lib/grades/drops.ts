/** Entry that participates in a group's drop rules. */
export interface DropEntry {
  id: string;
  earned: number;
  possible: number;
}

export interface DropResult {
  kept: DropEntry[];
  dropped: DropEntry[];
}

const ratio = (e: number, p: number) => (p > 0 ? e / p : 0);
const sum = (xs: DropEntry[], key: "earned" | "possible") => xs.reduce((s, x) => s + x[key], 0);

/**
 * Applies "drop lowest N" / "drop highest N" the way LMSs describe them.
 *
 *  - Never drops everything: at least one eligible entry stays.
 *  - `neverDrop` entries are always kept.
 *  - Drop-lowest keeps the subset that MAXIMISES the group's points ratio (not merely the lowest
 *    percentages), via Dinkelbach's fractional-programming iteration. With equal point values this
 *    is identical to dropping the lowest scores.
 *  - Drop-highest is applied afterwards and removes the highest percentages. LMSs differ on exact
 *    tie-breaking here, so callers flag drop-highest as an approximation.
 *  - Entries worth 0 points (pure extra credit) are never dropped.
 */
export function applyDrops(
  entries: DropEntry[],
  dropLowest: number,
  dropHighest: number,
  neverDrop: ReadonlySet<string> = new Set(),
): DropResult {
  const eligible = entries.filter((e) => e.possible > 0);
  // Zero-point extra credit is also forced: its earned points affect the ratio
  // being maximized, even though it is never eligible to be dropped.
  const forced = eligible.filter((e) => neverDrop.has(e.id));
  const bonus = sum(entries.filter((e) => e.possible === 0), "earned");
  let droppable = eligible.filter((e) => !neverDrop.has(e.id));
  const dropped: DropEntry[] = [];

  const maxDroppable = Math.max(0, eligible.length - 1);
  const k = Math.min(Math.max(0, Math.floor(dropLowest)), droppable.length, maxDroppable);
  if (k > 0) {
    const keepCount = droppable.length - k;
    const fe = sum(forced, "earned") + bonus;
    const fp = sum(forced, "possible");
    let r = ratio(fe + sum(droppable, "earned"), fp + sum(droppable, "possible"));
    let best = droppable;
    for (let i = 0; i < 100; i++) {
      const ranked = [...droppable].sort((a, b) => b.earned - r * b.possible - (a.earned - r * a.possible));
      const keep = ranked.slice(0, keepCount);
      const next = ratio(fe + sum(keep, "earned"), fp + sum(keep, "possible"));
      best = keep;
      if (next <= r + 1e-12) break;
      r = next;
    }
    const keepIds = new Set(best.map((e) => e.id));
    dropped.push(...droppable.filter((e) => !keepIds.has(e.id)));
    droppable = droppable.filter((e) => keepIds.has(e.id));
  }

  const remaining = forced.length + droppable.length;
  const h = Math.min(Math.max(0, Math.floor(dropHighest)), droppable.length, Math.max(0, remaining - 1));
  if (h > 0) {
    const ranked = [...droppable].sort((a, b) => ratio(b.earned, b.possible) - ratio(a.earned, a.possible));
    const out = new Set(ranked.slice(0, h).map((e) => e.id));
    dropped.push(...droppable.filter((e) => out.has(e.id)));
    droppable = droppable.filter((e) => !out.has(e.id));
  }

  const droppedIds = new Set(dropped.map((d) => d.id));
  return { kept: entries.filter((e) => !droppedIds.has(e.id)), dropped };
}

