"use client";

import { useId, useMemo, useSyncExternalStore } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import type { TimelinePoint } from "@/lib/grades";
import { formatPercent } from "@/lib/format";

export interface OfficialPoint {
  t: number;
  score: number;
}

export interface ChartMarker {
  t: number;
  label: string;
  expected: number;
  best: number;
  worst: number;
}

interface Props {
  courseName: string;
  history: TimelinePoint[];
  official: OfficialPoint[];
  projection: TimelinePoint[];
  target: number | null;
  markers: ChartMarker[];
  /** "Now" from the server so server and client render the same first frame. */
  nowMs: number;
}

interface Row extends TimelinePoint {
  official?: number;
}

const fmtDate = (t: number) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const fmtLong = (t: number) => new Date(t).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

function useIsNarrow() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(max-width: 640px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(max-width: 640px)").matches,
    () => false,
  );
}

function ChartTooltip({ active, payload, label }: Partial<TooltipContentProps<number, string>>) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload as Row | undefined;
  if (!row) return null;
  const lines: [string, number | undefined][] = [
    ["Estimated (recorded)", row.actual],
    ["Official", row.official],
    ["Expected", row.expected],
    ["Best case", row.best],
    ["Worst case", row.worst],
  ];
  return (
    <div className="rounded-md border bg-card p-2 text-xs shadow-md">
      <p className="mb-1 font-medium">{fmtLong(Number(label))}</p>
      {row.label ? <p className="mb-1 text-muted-foreground">{row.label}</p> : null}
      {lines.map(([name, v]) => (v === undefined ? null : <p key={name} className="tabular-nums">{name}: <strong>{formatPercent(v, 1)}</strong></p>))}
    </div>
  );
}

/**
 * Grade trajectory. Distinguishing cues (not color alone):
 *   solid + dots = recorded (reconstructed estimate) · dotted = official snapshots
 *   dashed = expected projection · shaded band = best/worst range · horizontal dashes = target
 */
export function TrajectoryChart({ courseName, history, official, projection, target, markers, nowMs }: Props) {
  const narrow = useIsNarrow();
  const titleId = useId();
  const summaryId = useId();

  const data: Row[] = useMemo(() => {
    const rows = new Map<number, Row>();
    const put = (t: number, patch: Partial<Row>) => rows.set(t, { ...(rows.get(t) ?? { t }), ...patch });
    for (const p of history) put(p.t, { actual: p.actual });
    for (const o of official) put(o.t, { official: o.score });
    for (const p of projection) put(p.t, { expected: p.expected, best: p.best, worst: p.worst, range: p.range, label: p.label, itemId: p.itemId });
    // Connect the recorded line to the start of the projection so the two read as one story.
    const lastActual = history.at(-1);
    const today = projection.find((p) => p.label === "Today");
    if (lastActual && !today && projection[0]) put(lastActual.t, { expected: lastActual.actual, ...(projection.some((p) => p.range) ? { best: lastActual.actual, worst: lastActual.actual, range: [lastActual.actual as number, lastActual.actual as number] } : {}) });
    return [...rows.values()].sort((a, b) => a.t - b.t);
  }, [history, official, projection]);

  const [yMin, yMax] = useMemo(() => {
    const vals: number[] = [];
    for (const r of data) for (const v of [r.actual, r.official, r.expected, r.best, r.worst]) if (typeof v === "number") vals.push(v);
    if (target !== null) vals.push(target);
    if (vals.length === 0) return [0, 100];
    const lo = Math.max(0, Math.floor((Math.min(...vals) - 4) / 5) * 5);
    const hi = Math.min(120, Math.ceil((Math.max(...vals) + 3) / 5) * 5);
    return [lo, Math.max(hi, lo + 10)];
  }, [data, target]);

  const lastActual = history.at(-1)?.actual;
  const end = projection.at(-1);
  const summary = [
    `Line chart of your estimated grade in ${courseName}.`,
    lastActual !== undefined ? `Most recent recorded estimate: ${formatPercent(lastActual)}.` : "No graded work has been recorded yet.",
    target !== null ? `Target: ${formatPercent(target, 0)}.` : "",
    end?.expected !== undefined && end.best !== undefined && end.worst !== undefined
      ? `If remaining work matches your assumption, you finish near ${formatPercent(end.expected)}, between ${formatPercent(end.worst)} in the worst case and ${formatPercent(end.best)} in the best case.`
      : end?.expected !== undefined
        ? `If remaining work matches your assumption, you finish near ${formatPercent(end.expected)}. A guaranteed range is unavailable for these drop rules.`
        : "There is no remaining work to project.",
  ].filter(Boolean).join(" ");

  if (data.length < 2) {
    return (
      <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground" data-testid="chart-empty">
        Not enough graded work yet to draw a trajectory. It will appear after a few scores are recorded.
      </div>
    );
  }

  const tickCount = narrow ? 3 : 5;
  return (
    <figure role="group" aria-labelledby={titleId} aria-describedby={summaryId} className="space-y-3" data-testid="trajectory-chart">
      <figcaption id={titleId} className="sr-only">
        Grade trajectory for {courseName}
      </figcaption>
      <p id={summaryId} className="sr-only">
        {summary}
      </p>
      <div className="h-[280px] w-full sm:h-[340px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 12, right: 12, bottom: 4, left: 0 }} accessibilityLayer>
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis dataKey="t" type="number" scale="time" domain={[data[0]!.t, data.at(-1)!.t]} tickFormatter={fmtDate} tickCount={tickCount} tick={{ fill: "var(--muted-foreground)" }} stroke="var(--chart-grid)" />
            <YAxis domain={[yMin, yMax]} tickFormatter={(v: number) => `${v}%`} width={44} tick={{ fill: "var(--muted-foreground)" }} stroke="var(--chart-grid)" allowDecimals={false} />
            <Tooltip content={ChartTooltip as never} />
            <Area type="monotone" dataKey="range" name="Best–worst range" stroke="none" fill="var(--chart-range)" fillOpacity={0.2} connectNulls isAnimationActive={false} legendType="none" />
            {target !== null ? (
              <ReferenceLine y={target} stroke="var(--chart-target)" strokeWidth={2} strokeDasharray="2 5" ifOverflow="extendDomain" label={{ value: `Target ${formatPercent(target, 0)}`, position: "insideTopLeft", fill: "var(--chart-target)", fontSize: 11, fontWeight: 600 }} />
            ) : null}
            <ReferenceLine x={nowMs} stroke="var(--muted-foreground)" strokeOpacity={0.5} label={{ value: "Today", position: "insideTopRight", fill: "var(--muted-foreground)", fontSize: 10 }} />
            <Line type="monotone" dataKey="expected" name="Expected" stroke="var(--chart-expected)" strokeWidth={2.5} strokeDasharray="7 5" dot={false} connectNulls isAnimationActive={false} />
            <Line type="monotone" dataKey="official" name="Official" stroke="var(--chart-official)" strokeWidth={2} strokeDasharray="1 4" strokeLinecap="round" dot={{ r: 3, fill: "var(--chart-official)" }} connectNulls isAnimationActive={false} />
            <Line type="monotone" dataKey="actual" name="Estimated (recorded)" stroke="var(--chart-actual)" strokeWidth={2.75} dot={{ r: 3.5, fill: "var(--chart-actual)" }} activeDot={{ r: 6 }} connectNulls isAnimationActive={false} />
            {markers.map((m) => (
              <ReferenceDot key={`${m.t}-${m.label}`} x={m.t} y={m.expected} r={6} fill="var(--card)" stroke="var(--chart-target)" strokeWidth={2.5} ifOverflow="visible" />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs" aria-label="Chart legend">
        <LegendItem swatch={<svg width="26" height="10" aria-hidden><line x1="0" y1="5" x2="26" y2="5" stroke="var(--chart-actual)" strokeWidth="3" /><circle cx="13" cy="5" r="3.5" fill="var(--chart-actual)" /></svg>} text="Estimated from recorded scores" />
        {official.length > 0 ? <LegendItem swatch={<svg width="26" height="10" aria-hidden><line x1="0" y1="5" x2="26" y2="5" stroke="var(--chart-official)" strokeWidth="2" strokeDasharray="1 4" strokeLinecap="round" /></svg>} text="Official (each sync)" /> : null}
        <LegendItem swatch={<svg width="26" height="10" aria-hidden><line x1="0" y1="5" x2="26" y2="5" stroke="var(--chart-expected)" strokeWidth="3" strokeDasharray="7 5" /></svg>} text="Expected" />
        {projection.some((p) => p.range) ? <LegendItem swatch={<span className="block h-2.5 w-6 rounded-sm bg-[var(--chart-range)] opacity-40" aria-hidden />} text="Best/worst range" /> : null}
        {target !== null ? <LegendItem swatch={<svg width="26" height="10" aria-hidden><line x1="0" y1="5" x2="26" y2="5" stroke="var(--chart-target)" strokeWidth="2" strokeDasharray="2 5" /></svg>} text="Target" /> : null}
        {markers.length > 0 ? <LegendItem swatch={<svg width="14" height="14" aria-hidden><circle cx="7" cy="7" r="5" fill="var(--card)" stroke="var(--chart-target)" strokeWidth="2.5" /></svg>} text="Important upcoming" /> : null}
      </ul>

      {markers.length > 0 ? (
        <div>
          <h3 className="mb-1 text-sm font-medium">Important upcoming dates</h3>
          <ul className="space-y-1 text-sm">
            {markers.map((m) => (
              <li key={`${m.t}-${m.label}`} className="flex flex-wrap justify-between gap-x-3">
                <span>
                  <span className="text-muted-foreground">{fmtLong(m.t)} · </span>
                  {m.label}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  expected <strong className="text-foreground">{formatPercent(m.expected)}</strong> ({formatPercent(m.worst, 0)}–{formatPercent(m.best, 0)})
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">View chart data as a table</summary>
        <div className="mt-2 max-h-72 overflow-auto rounded-md border">
          <table className="w-full text-left text-xs tabular-nums">
            <caption className="sr-only">Grade values over time</caption>
            <thead className="sticky top-0 bg-muted">
              <tr>
                {["Date", "Estimated", "Official", "Expected", "Worst", "Best"].map((h) => (
                  <th key={h} scope="col" className="px-2 py-1.5 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.t} className="border-t">
                  <th scope="row" className="px-2 py-1 font-normal">
                    {fmtDate(r.t)}
                    {r.label ? <span className="text-muted-foreground"> · {r.label}</span> : null}
                  </th>
                  {[r.actual, r.official, r.expected, r.worst, r.best].map((v, i) => (
                    <td key={i} className="px-2 py-1">
                      {v === undefined ? "—" : formatPercent(v, 1)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <p className="text-xs text-muted-foreground">
        Recorded history is reconstructed from today&apos;s scores and their dates, so it can differ from what your school showed at the time. All values are estimates unless marked official.
      </p>
    </figure>
  );
}

function LegendItem({ swatch, text }: { swatch: React.ReactNode; text: string }) {
  return (
    <li className="flex items-center gap-1.5">
      {swatch}
      <span>{text}</span>
    </li>
  );
}
