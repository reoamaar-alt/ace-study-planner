"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { CircleCheck, CircleX, Info, Save, Target, Trash2, TriangleAlert } from "lucide-react";
import {
  buildGradeHistory,
  buildProjection,
  compareWithOfficial,
  evaluate,
  gradeBounds,
  hasNonMonotonicDropRisk,
  minimumToPass,
  missingItems,
  projectFinalGrade,
  rankImpact,
  remainingItems,
  requiredAverageForTarget,
  requiredOnFinalExam,
  requiredScoreForTarget,
  type Baseline,
  type GradeBand,
  type GradeCourse,
  type GradeOptions,
  type RequiredAverageResult,
  type RequiredScoreResult,
} from "@/lib/grades";
import { formatPercent, formatPoints } from "@/lib/format";
import { deleteScenarioAction, saveScenarioAction, setTargetAction } from "@/app/(app)/actions";
import { EstimateGrade, NoOfficialGrade, OfficialGrade } from "@/components/app/grade-display";
import { LocalTime } from "@/components/app/local-time";
import { WarningList } from "@/components/app/misc";
import { TrajectoryChart, type ChartMarker } from "@/components/charts/trajectory-chart";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface SavedScenarioView {
  id: string;
  name: string;
  targetPercent: number;
  assumedPercent: number | null;
  finalExamWeight: number | null;
  overrides: Record<string, number>;
}

export interface PlanProps {
  courseId: string;
  courseName: string;
  gradeCourse: GradeCourse;
  kinds: Record<string, string>;
  official: { score: number | null; grade: string | null } | null;
  initialTarget: number | null;
  passingPercent: number;
  scale: GradeBand[];
  officialHistory: { t: number; score: number }[];
  saved: SavedScenarioView[];
  nowMs: number;
  /** 100 − sum of weights when the LMS models less than 100% of the grade (e.g. an unlisted final). */
  suggestedFinalWeight: number | null;
  initialItemId: string | null;
}

type BaselineMode = "current" | "exclude" | "custom";

const STEP_CHOICES: { label: string; match: RegExp }[] = [
  { label: "A", match: /^A$/ },
  { label: "B", match: /^B$/ },
  { label: "C", match: /^C$/ },
];

const KEY_KINDS = new Set(["test", "final-exam", "quiz", "project"]);

function Section({ title, description, children, testId }: { title: string; description?: string; children: React.ReactNode; testId?: string }) {
  return (
    <Card data-testid={testId}>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="space-y-3">{children}</CardContent>
    </Card>
  );
}

function MathDetails({ assumptions, warnings }: { assumptions: string[]; warnings: { code: string; message: string }[] }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Show the math and assumptions</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
        {assumptions.map((a) => (
          <li key={a}>{a}</li>
        ))}
        {warnings.map((w) => (
          <li key={w.code} className="text-foreground">
            <strong>Caveat:</strong> {w.message}
          </li>
        ))}
      </ul>
    </details>
  );
}

function ResultBanner({ tone, icon, title, children }: { tone: "good" | "need" | "bad" | "neutral"; icon: React.ReactNode; title: React.ReactNode; children?: React.ReactNode }) {
  const toneCls = { good: "bg-success-soft text-foreground", need: "bg-secondary text-secondary-foreground", bad: "bg-danger-soft text-foreground", neutral: "bg-muted text-foreground" }[tone];
  return (
    <div className={`flex gap-3 rounded-lg p-3 ${toneCls}`} role="status" data-testid="result-banner">
      <div className="mt-0.5 shrink-0 [&>svg]:size-5">{icon}</div>
      <div className="min-w-0 space-y-1 text-sm [overflow-wrap:anywhere]">
        <p className="text-base leading-snug font-semibold">{title}</p>
        {children ? <div>{children}</div> : null}
      </div>
    </div>
  );
}

function SingleResult({ r, name, target }: { r: RequiredScoreResult; name: string; target: number }) {
  switch (r.status) {
    case "achievable":
      return (
        <ResultBanner tone="need" icon={<Target aria-hidden />} title={<>You need at least <span data-testid="required-score">{formatPoints(r.requiredScore ?? 0)}</span> / {formatPoints(r.pointsPossible)} ({formatPercent(r.requiredPercent, 2)}) on {name}</>}>
          <p>to reach {formatPercent(target, 0)} (estimate). A perfect score would give {formatPercent(r.gradeIfFull, 1)}; a zero would give {formatPercent(r.gradeIfZero, 1)}.</p>
        </ResultBanner>
      );
    case "secured":
      return (
        <ResultBanner tone="good" icon={<CircleCheck aria-hidden />} title={<>{formatPercent(target, 0)} is already within reach, even if you score 0 on {name}</>}>
          <p>Under these assumptions your grade stays at {formatPercent(r.gradeIfZero, 1)} or higher. Don&apos;t coast though: the assumptions can change.</p>
        </ResultBanner>
      );
    case "impossible":
      return (
        <ResultBanner tone="bad" icon={<CircleX aria-hidden />} title={<>{formatPercent(target, 0)} isn&apos;t reachable with {name} alone</>}>
          <p>Even a perfect score gives {formatPercent(r.gradeIfFull, 1)}. Try a lower target, ask your teacher about extra credit or retakes, or check the &ldquo;all remaining work&rdquo; result below.</p>
        </ResultBanner>
      );
    case "no-effect":
      return (
        <ResultBanner tone="neutral" icon={<Info aria-hidden />} title={<>{name} can&apos;t change this grade</>}>
          <p>It isn&apos;t worth any of the course grade under the school&apos;s current weights, so it can&apos;t get you to {formatPercent(target, 0)}.</p>
        </ResultBanner>
      );
    default:
      return (
        <ResultBanner tone="neutral" icon={<Info aria-hidden />} title="Can't solve for this one">
          <p>{r.warnings[0]?.message ?? "There isn't enough information to calculate it."}</p>
        </ResultBanner>
      );
  }
}

function AverageResult({ r, target }: { r: RequiredAverageResult; target: number }) {
  if (r.status === "not-computable") {
    return <ResultBanner tone="neutral" icon={<Info aria-hidden />} title="Cannot calculate required average">{r.warnings[0] ? <p>{r.warnings[0].message}</p> : null}</ResultBanner>;
  }
  if (r.status === "secured") {
    return <ResultBanner tone="good" icon={<CircleCheck aria-hidden />} title={<>{formatPercent(target, 0)} is secured across your remaining {r.itemIds.length} assignment{r.itemIds.length === 1 ? "" : "s"}</>} />;
  }
  if (r.status === "impossible") {
    return (
      <ResultBanner tone="bad" icon={<CircleX aria-hidden />} title={<>{formatPercent(target, 0)} isn&apos;t reachable even with a perfect score on all {r.itemIds.length} remaining</>}>
        <p>The best you could finish with is {formatPercent(r.gradeIfFull, 1)}.</p>
      </ResultBanner>
    );
  }
  if (r.status === "no-effect") {
    return <ResultBanner tone="neutral" icon={<Info aria-hidden />} title="The remaining work can't change your grade" />;
  }
  return (
    <ResultBanner tone="need" icon={<Target aria-hidden />} title={<>Average <span data-testid="required-average">{formatPercent(r.requiredPercent, 2)}</span> across your remaining {r.itemIds.length} assignment{r.itemIds.length === 1 ? "" : "s"}</>}>
      <p>That is the same percentage on each one to reach {formatPercent(target, 0)}.</p>
    </ResultBanner>
  );
}

export function PlanClient(p: PlanProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [target, setTarget] = useState<number>(p.initialTarget ?? 90);
  const [targetText, setTargetText] = useState(String(p.initialTarget ?? 90));
  const [baselineMode, setBaselineMode] = useState<BaselineMode>("current");
  const [customBaseline, setCustomBaseline] = useState("85");
  const [countMissing, setCountMissing] = useState(true);
  const [raw, setRaw] = useState<Record<string, string>>({});
  const [showAll, setShowAll] = useState(false);
  const [examWeightText, setExamWeightText] = useState(p.suggestedFinalWeight !== null ? String(Math.round(p.suggestedFinalWeight * 100) / 100) : "20");
  const [useExam, setUseExam] = useState(p.suggestedFinalWeight !== null);
  const [scenarioName, setScenarioName] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const course = p.gradeCourse;
  const options: GradeOptions = useMemo(() => ({ scale: p.scale.length ? p.scale : undefined, missingPolicy: countMissing ? "zero" : "ignore" }), [p.scale, countMissing]);
  const itemsById = useMemo(() => new Map(course.items.map((i) => [i.id, i])), [course]);

  const overrides = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [id, text] of Object.entries(raw)) {
      const item = itemsById.get(id);
      const n = Number(text);
      if (item && text.trim() !== "" && Number.isFinite(n) && n >= 0) out[id] = Math.min(n, Math.max(item.pointsPossible, 0));
    }
    return out;
  }, [raw, itemsById]);

  const baseline: Baseline = baselineMode === "current" ? "current-average" : baselineMode === "exclude" ? "exclude" : Math.min(150, Math.max(0, Number(customBaseline) || 0));

  const current = useMemo(() => evaluate(course, options, { overrides }), [course, options, overrides]);
  const projected = useMemo(() => projectFinalGrade(course, { overrides, baseline }, options), [course, overrides, baseline, options]);
  const bounds = useMemo(() => gradeBounds(course, overrides, options), [course, overrides, options]);
  const impact = useMemo(() => rankImpact(course, { overrides, baseline, options, includeMissing: true }), [course, overrides, baseline, options]);
  const remaining = useMemo(() => [...remainingItems(course, overrides), ...missingItems(course, overrides)].filter((i) => i.pointsPossible > 0), [course, overrides]);
  const comparison = useMemo(() => compareWithOfficial(evaluate(course, options), p.official?.score ?? null), [course, options, p.official]);

  const [selectedId, setSelectedId] = useState<string | null>(p.initialItemId);
  const effectiveSelected = remaining.find((i) => i.id === selectedId)?.id ?? impact[0]?.itemId ?? remaining[0]?.id ?? null;

  const single = useMemo(() => (effectiveSelected ? requiredScoreForTarget(course, effectiveSelected, target, { overrides, baseline, options }) : null), [course, effectiveSelected, target, overrides, baseline, options]);
  const average = useMemo(() => requiredAverageForTarget(course, remaining.map((i) => i.id), target, { overrides, baseline, options }), [course, remaining, target, overrides, baseline, options]);
  const pass = useMemo(() => minimumToPass(course, p.passingPercent, { overrides, baseline, options }), [course, p.passingPercent, overrides, baseline, options]);

  const examWeight = Number(examWeightText);
  const exam = useMemo(
    () => (useExam && current.rawPercent !== null ? requiredOnFinalExam({ currentPercent: current.rawPercent, weightPercent: examWeight, target }) : null),
    [useExam, current.rawPercent, examWeight, target],
  );

  const history = useMemo(() => buildGradeHistory(course, options), [course, options]);
  const projection = useMemo(() => buildProjection(course, { baseline, overrides, now: p.nowMs }, options), [course, baseline, overrides, p.nowMs, options]);
  const markers: ChartMarker[] = useMemo(
    () =>
      projection
        .filter((pt) => pt.itemId && KEY_KINDS.has(p.kinds[pt.itemId] ?? "") && pt.expected !== undefined && pt.best !== undefined && pt.worst !== undefined)
        .slice(0, 5)
        .map((pt) => ({ t: pt.t, label: pt.label ?? "", expected: pt.expected as number, best: pt.best as number, worst: pt.worst as number })),
    [projection, p.kinds],
  );

  const letterBands = useMemo(() => {
    const fromScale = STEP_CHOICES.map((c) => p.scale.find((b) => c.match.test(b.label))).filter((b): b is GradeBand => !!b);
    return fromScale.length ? fromScale : [{ label: "A", min: 90 }, { label: "B", min: 80 }, { label: "C", min: 70 }];
  }, [p.scale]);

  const editorItems = showAll ? remaining : remaining.slice(0, 6);
  const hypotheticalCount = Object.keys(overrides).length;
  const nameOf = (id: string) => itemsById.get(id)?.name ?? "this assignment";

  const setTargetValue = (v: number) => {
    const n = Math.min(150, Math.max(0, v));
    setTarget(n);
    setTargetText(String(n));
  };

  function flash(tone: "ok" | "err", text: string) {
    setMessage({ tone, text });
  }

  function saveTarget() {
    startTransition(async () => {
      const r = await setTargetAction(p.courseId, target);
      flash(r.ok ? "ok" : "err", r.ok ? `Target of ${formatPercent(target, 0)} saved. It now shows on your dashboard.` : (r.error ?? "Couldn't save."));
    });
  }
  function saveScenario() {
    const name = scenarioName.trim() || `Scenario ${p.saved.length + 1}`;
    startTransition(async () => {
      const r = await saveScenarioAction(p.courseId, {
        name,
        targetPercent: target,
        assumedPercent: baselineMode === "custom" ? Number(customBaseline) || 0 : null,
        finalExamWeight: useExam && Number.isFinite(examWeight) ? examWeight : null,
        overrides,
      });
      flash(r.ok ? "ok" : "err", r.ok ? `Saved “${name}”.` : (r.error ?? "Couldn't save."));
      if (r.ok) {
        setScenarioName("");
        router.refresh();
      }
    });
  }
  function loadScenario(s: SavedScenarioView) {
    setTargetValue(s.targetPercent);
    if (s.assumedPercent !== null) {
      setBaselineMode("custom");
      setCustomBaseline(String(s.assumedPercent));
    } else setBaselineMode("current");
    setUseExam(s.finalExamWeight !== null);
    if (s.finalExamWeight !== null) setExamWeightText(String(s.finalExamWeight));
    setRaw(Object.fromEntries(Object.entries(s.overrides).filter(([id]) => itemsById.has(id)).map(([id, v]) => [id, String(v)])));
    flash("ok", `Loaded “${s.name}”.`);
  }
  function deleteScenario(s: SavedScenarioView) {
    startTransition(async () => {
      const r = await deleteScenarioAction(s.id);
      flash(r.ok ? "ok" : "err", r.ok ? `Deleted “${s.name}”.` : (r.error ?? "Couldn't delete."));
      if (r.ok) router.refresh();
    });
  }

  const allWarnings = [...current.warnings, ...projected.warnings].filter((w, i, a) => a.findIndex((x) => x.code === w.code) === i);

  return (
    <div className="space-y-5" data-testid="plan">
      {message ? (
        <Alert variant={message.tone === "ok" ? "success" : "destructive"} role="status" aria-live="polite">
          <AlertDescription>{message.text}</AlertDescription>
        </Alert>
      ) : null}

      <WarningList warnings={allWarnings} />
      {comparison?.mismatch ? (
        <Alert variant="info">
          <Info aria-hidden />
          <AlertTitle>This estimate differs from your official grade</AlertTitle>
          <AlertDescription>{comparison.message}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        {p.official ? <OfficialGrade score={p.official.score} grade={p.official.grade} size="lg" /> : <NoOfficialGrade />}
        <EstimateGrade percent={current.percent} letter={current.letter} confidence={current.confidence} size="lg" />
        <div className="rounded-lg border-2 border-dashed border-estimate/70 px-3 py-2" data-testid="projected-grade">
          <div className="flex items-center gap-1 text-[11px] font-medium tracking-wide text-estimate uppercase">
            <span aria-hidden>≈</span> Projected final
          </div>
          <div className="text-3xl font-semibold text-estimate tabular-nums">
            {formatPercent(projected.percent, 2)}
            {projected.letter ? <span className="ml-1.5 text-base font-medium">{projected.letter}</span> : null}
          </div>
          <p className="text-xs text-muted-foreground">
            {bounds.endpointsAreBounds ? <>Range {formatPercent(bounds.worst.percent, 0)}–{formatPercent(bounds.best.percent, 0)} · </> : "Range unavailable for unequal-point drop rules · "}{projected.baselineDescription.replace("Remaining work without a hypothetical score is assumed to earn ", "remaining work at ").replace(/\.$/, "")}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="min-w-0 space-y-5">
          <Section title="Your goal" description="Pick the course grade you're aiming for.">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Quick targets">
              {letterBands.map((b) => (
                <Button key={b.label} type="button" size="sm" variant={target === b.min ? "default" : "outline"} onClick={() => setTargetValue(b.min)} aria-pressed={target === b.min}>
                  {b.label} ({b.min}%)
                </Button>
              ))}
              <Button type="button" size="sm" variant={target === p.passingPercent ? "default" : "outline"} onClick={() => setTargetValue(p.passingPercent)} aria-pressed={target === p.passingPercent}>
                Pass ({p.passingPercent}%)
              </Button>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="target">Target grade (%)</Label>
                <Input
                  id="target"
                  inputMode="decimal"
                  className="w-28"
                  value={targetText}
                  onChange={(e) => {
                    setTargetText(e.target.value);
                    const n = Number(e.target.value);
                    if (e.target.value.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= 150) setTarget(n);
                  }}
                />
              </div>
              <Button type="button" variant="secondary" onClick={saveTarget} disabled={pending}>
                <Save aria-hidden /> Save as my target
              </Button>
            </div>
          </Section>

          <Section title="What you need" description="Estimates based on your school's scores and the assumptions listed below each result." testId="needs">
            {remaining.length === 0 ? (
              <ResultBanner tone="neutral" icon={<Info aria-hidden />} title="No remaining graded work">
                <p>Nothing is left that can change this grade.</p>
              </ResultBanner>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="which">Solve for</Label>
                  <Select id="which" value={effectiveSelected ?? ""} onChange={(e) => setSelectedId(e.target.value)}>
                    {remaining.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({formatPoints(i.pointsPossible)} pts{i.missing ? ", missing" : ""})
                      </option>
                    ))}
                  </Select>
                </div>
                {single ? (
                  <>
                    <SingleResult r={single} name={nameOf(single.itemId)} target={target} />
                    <MathDetails assumptions={single.assumptions} warnings={single.warnings} />
                  </>
                ) : null}

                <hr />
                <h3 className="text-sm font-medium">Across all {remaining.length} remaining assignments</h3>
                <AverageResult r={average} target={target} />
                <MathDetails assumptions={average.assumptions} warnings={average.warnings} />
              </>
            )}

            <hr />
            <dl className="grid grid-cols-2 gap-3 text-sm" data-testid="bounds">
              <div>
                <dt className="text-muted-foreground">{bounds.endpointsAreBounds ? "Highest still possible" : "If all remaining work earns 100%"}</dt>
                <dd className="text-lg font-semibold tabular-nums">
                  {formatPercent(bounds.best.percent, 1)} {bounds.best.letter}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{bounds.endpointsAreBounds ? "Lowest possible" : "If all remaining work earns 0%"}</dt>
                <dd className="text-lg font-semibold tabular-nums">
                  {formatPercent(bounds.worst.percent, 1)} {bounds.worst.letter}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted-foreground">To pass ({p.passingPercent}%)</dt>
                <dd className="text-sm font-medium" data-testid="pass-result">
                  {pass.status === "secured"
                    ? "You're already passing under these assumptions."
                    : pass.status === "impossible"
                      ? "Passing isn't reachable with the remaining work."
                      : pass.status === "achievable"
                        ? `Average at least ${formatPercent(pass.requiredPercent, 1)} on the remaining work.`
                        : "Not enough information."}
                </dd>
              </div>
            </dl>
          </Section>

          <Section title="Final exam not in the gradebook?" description="Some schools keep the final out of Canvas. Enter its weight (usually in the syllabus) to see what you'd need.">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={useExam} onChange={(e) => setUseExam(e.target.checked)} />
              Include a final exam worth
              <Input aria-label="Final exam weight in percent" inputMode="decimal" className="w-20" value={examWeightText} onChange={(e) => setExamWeightText(e.target.value)} disabled={!useExam} />%
            </label>
            {useExam ? (
              exam ? (
                <>
                  {exam.status === "achievable" ? (
                    <ResultBanner tone="need" icon={<Target aria-hidden />} title={<>You&apos;d need <span data-testid="required-exam">{formatPercent(exam.requiredExamPercent, 2)}</span> on the final</>}>
                      <p>to finish at {formatPercent(target, 0)}, if the final is worth {examWeightText}% and everything before it stays at {formatPercent(current.rawPercent, 1)}.</p>
                    </ResultBanner>
                  ) : exam.status === "secured" ? (
                    <ResultBanner tone="good" icon={<CircleCheck aria-hidden />} title="You're safe even with a 0 on the final" />
                  ) : exam.status === "impossible" ? (
                    <ResultBanner tone="bad" icon={<CircleX aria-hidden />} title={<>{formatPercent(target, 0)} isn&apos;t reachable</>}>
                      <p>A perfect final would give {formatPercent(exam.gradeIfMax, 1)}.</p>
                    </ResultBanner>
                  ) : (
                    <ResultBanner tone="neutral" icon={<Info aria-hidden />} title={exam.status === "no-effect" ? "A final worth 0% can't change your grade" : "Enter a weight between 0 and 100"} />
                  )}
                  <MathDetails assumptions={exam.assumptions} warnings={exam.warnings} />
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Needs at least one graded assignment first.</p>
              )
            ) : null}
          </Section>
        </div>

        <div className="min-w-0 space-y-5">
          <Section title="Grade trajectory" description="Where your grade has been and where it's heading.">
            <TrajectoryChart courseName={p.courseName} history={history} official={p.officialHistory} projection={projection} target={target} markers={markers} nowMs={p.nowMs} />
          </Section>

          <Section title="What moves your grade most" description="Remaining work ranked by how far one assignment can swing the course grade." testId="impact">
            {hasNonMonotonicDropRisk(course, remaining.map((i) => i.id)) ? (
              <p className="text-sm text-muted-foreground">Assignments affected by unequal-point drop rules are omitted from the impact ranking; try a what-if score instead.</p>
            ) : null}
            {impact.length === 0 ? (
              <p className="text-sm text-muted-foreground">{remaining.length ? "No reliable impact ranking is available." : "Nothing left to rank."}</p>
            ) : (
              <ol className="divide-y">
                {impact.slice(0, 6).map((r, i) => (
                  <li key={r.itemId} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        <span className="text-muted-foreground tabular-nums">{i + 1}.</span> {r.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {r.status === "missing" ? <Badge variant="warning">Missing</Badge> : r.dueAt ? <LocalTime iso={r.dueAt} mode="date" /> : "No due date"} · {formatPoints(r.pointsPossible)} pts
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-semibold tabular-nums" title="Grade swing between scoring 0% and 100%">±{r.swing.toFixed(1)}</span>
                      <Button type="button" size="sm" variant={effectiveSelected === r.itemId ? "default" : "outline"} onClick={() => setSelectedId(r.itemId)} aria-label={`Solve for ${r.name}`}>
                        Solve
                      </Button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Section>

          <Section title="What-if scenarios" description="Type a hypothetical score to see how it changes everything above. Nothing is saved unless you save it.">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Assume other remaining work earns…</legend>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["current", "My current average"],
                    ["exclude", "Nothing (ignore it)"],
                    ["custom", "A specific %"],
                  ] as [BaselineMode, string][]
                ).map(([mode, text]) => (
                  <label key={mode} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-secondary">
                    <input type="radio" name="baseline" className="accent-[var(--primary)]" checked={baselineMode === mode} onChange={() => setBaselineMode(mode)} />
                    {text}
                  </label>
                ))}
                {baselineMode === "custom" ? <Input aria-label="Assumed percent on remaining work" inputMode="decimal" className="w-24" value={customBaseline} onChange={(e) => setCustomBaseline(e.target.value)} /> : null}
              </div>
            </fieldset>
            <label className="flex min-h-10 cursor-pointer items-center gap-3 text-sm">
              <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={countMissing} onChange={(e) => setCountMissing(e.target.checked)} />
              Count missing assignments as 0 (uncheck if your school ignores them)
            </label>

            {remaining.length === 0 ? null : (
              <ul className="divide-y rounded-lg border" data-testid="scenario-editor">
                {editorItems.map((i) => {
                  const dropped = current.droppedItemIds.includes(i.id);
                  return (
                    <li key={i.id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <div className="min-w-0">
                        <Link href={`/courses/${p.courseId}/assignments/${i.id}`} className="block truncate text-sm font-medium hover:underline">
                          {i.name}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {i.missing ? "Missing · " : ""}
                          {i.dueAt ? <LocalTime iso={i.dueAt} mode="date" /> : "No due date"} · out of {formatPoints(i.pointsPossible)}
                          {dropped ? " · currently dropped" : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Label htmlFor={`h-${i.id}`} className="sr-only">
                          Hypothetical score for {i.name}
                        </Label>
                        <Input id={`h-${i.id}`} className="h-10 w-20 text-right" inputMode="decimal" placeholder="score" value={raw[i.id] ?? ""} onChange={(e) => setRaw((r) => ({ ...r, [i.id]: e.target.value }))} />
                        <Button type="button" size="sm" variant="ghost" aria-label={`Set ${i.name} to full marks`} onClick={() => setRaw((r) => ({ ...r, [i.id]: String(i.pointsPossible) }))}>
                          Max
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {remaining.length > 6 ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowAll((s) => !s)}>
                  {showAll ? "Show fewer" : `Show all ${remaining.length}`}
                </Button>
              ) : null}
              {hypotheticalCount > 0 ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => setRaw({})}>
                  Reset {hypotheticalCount} hypothetical{hypotheticalCount === 1 ? "" : "s"}
                </Button>
              ) : null}
            </div>

            <div className="space-y-2 border-t pt-3">
              <Label htmlFor="scn">Save this scenario</Label>
              <div className="flex gap-2">
                <Input id="scn" placeholder="e.g. Ace the final" maxLength={60} value={scenarioName} onChange={(e) => setScenarioName(e.target.value)} />
                <Button type="button" variant="secondary" onClick={saveScenario} disabled={pending}>
                  <Save aria-hidden /> Save
                </Button>
              </div>
              {p.saved.length > 0 ? (
                <ul className="divide-y rounded-lg border" data-testid="saved-scenarios">
                  {p.saved.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{s.name}</p>
                        <p className="text-xs text-muted-foreground">
                          Target {formatPercent(s.targetPercent, 0)} · {Object.keys(s.overrides).length} hypothetical score{Object.keys(s.overrides).length === 1 ? "" : "s"}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button type="button" size="sm" variant="outline" onClick={() => loadScenario(s)}>
                          Load
                        </Button>
                        <Button type="button" size="icon" variant="ghost" aria-label={`Delete scenario ${s.name}`} onClick={() => deleteScenario(s)} disabled={pending}>
                          <Trash2 aria-hidden />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </Section>

          <Section title="How this is calculated" description="Every number above is an estimate built from these assumptions.">
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground" data-testid="assumptions">
              {projected.assumptions.map((a) => (
                <li key={a}>{a}</li>
              ))}
              <li>Required scores are rounded up and never assume the school rounds in your favor.</li>
              <li>The 100% and 0% scenarios are shown as best/worst cases only when the drop rules support that interpretation.</li>
            </ul>
            <p className="flex gap-2 rounded-md bg-warning-soft p-2.5 text-sm">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              <span>Your school&apos;s official grade is the only grade that counts. Late penalties, hidden assignments or custom policies may make it differ from these estimates.</span>
            </p>
          </Section>
        </div>
      </div>
    </div>
  );
}
