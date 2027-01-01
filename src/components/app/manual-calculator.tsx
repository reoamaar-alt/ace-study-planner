"use client";

import { useMemo, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { evaluate, gradeBounds, requiredOnFinalExam, requiredScoreForTarget, type GradeCourse, type GradeItem } from "@/lib/grades";
import { formatPercent } from "@/lib/format";
import { inspectManualPointsPair, parseManualNumber as num } from "@/lib/grades/manual-input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AceMascot } from "@/components/app/mascot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

/**
 * A calculator anyone can use without an account. Every number below is computed with the SAME
 * grade engine (`@/lib/grades`) the rest of Ace uses for signed-in students — it just builds a
 * small, throwaway course in memory from what's typed here instead of reading one from a school.
 */

function NumberField({ id, label, value, onChange, placeholder, suffix }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; suffix?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input id={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={suffix ? "pr-8" : undefined} />
        {suffix ? <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">{suffix}</span> : null}
      </div>
    </div>
  );
}

function ResultCard({ tone, title, children, testId }: { tone: "good" | "need" | "bad" | "neutral"; title: React.ReactNode; children?: React.ReactNode; testId?: string }) {
  const variant = tone === "good" ? "success" : tone === "bad" ? "destructive" : tone === "need" ? "info" : "default";
  return (
    <Alert variant={variant} data-testid={testId ?? "calc-result"}>
      {tone === "good" ? <AceMascot variant="celebrating" size={16} /> : null}
      <AlertTitle className="text-base">{title}</AlertTitle>
      {children ? <AlertDescription>{children}</AlertDescription> : null}
    </Alert>
  );
}

function Assumptions({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Assumptions used</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
        {items.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ul>
    </details>
  );
}

// ---- Tab 1: simple points ----------------------------------------------------------------------

interface Row {
  id: number;
  score: string;
  possible: string;
}

function useRows(initial: Row[]) {
  const [rows, setRows] = useState(initial);
  const nextId = useRef(initial.length);
  return { rows, setRows, nextId };
}

function SimplePointsTab() {
  const [existingEarned, setExistingEarned] = useState("");
  const [existingPossible, setExistingPossible] = useState("");
  const { rows, setRows, nextId } = useRows([{ id: 0, score: "", possible: "" }]);

  const result = useMemo(() => {
    const pairs = [
      { id: "existing", pair: inspectManualPointsPair(existingEarned, existingPossible) },
      ...rows.map((r) => ({ id: `row-${r.id}`, pair: inspectManualPointsPair(r.score, r.possible) })),
    ];
    if (pairs.some(({ pair }) => pair.kind === "invalid")) return null;
    const items: GradeItem[] = pairs.flatMap(({ id, pair }) =>
      pair.kind === "graded" ? [{ id, groupId: null, pointsPossible: pair.possible, score: pair.score }] : [],
    );
    return evaluate({ scheme: "points", groups: [], items });
  }, [existingEarned, existingPossible, rows]);

  const addRow = () => {
    setRows((r) => [...r, { id: nextId.current++, score: "", possible: "" }]);
  };
  const updateRow = (id: number, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const removeRow = (id: number) => setRows((r) => r.filter((x) => x.id !== id));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <NumberField id="sp-earned" label="Existing points earned" value={existingEarned} onChange={setExistingEarned} placeholder="0" />
        <NumberField id="sp-possible" label="Existing points possible" value={existingPossible} onChange={setExistingPossible} placeholder="0" />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Add assignments</p>
        <ul className="space-y-2" data-testid="simple-rows">
          {rows.map((r, i) => (
            <li key={r.id} className="flex items-end gap-2">
              <NumberField id={`sp-score-${r.id}`} label={`Assignment ${i + 1} score`} value={r.score} onChange={(v) => updateRow(r.id, { score: v })} placeholder="score" />
              <NumberField id={`sp-poss-${r.id}`} label="points possible" value={r.possible} onChange={(v) => updateRow(r.id, { possible: v })} placeholder="points" />
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove assignment ${i + 1}`} onClick={() => removeRow(r.id)} disabled={rows.length === 1}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        <Button type="button" variant="outline" size="sm" onClick={addRow}>
          <Plus aria-hidden /> Add another assignment
        </Button>
      </div>
      {!result ? <p role="alert" className="text-sm text-destructive">Enter non-negative scores and positive points possible. Each recorded score needs points possible.</p> : null}
      <ResultCard tone="neutral" title={<>Current calculated grade: {formatPercent(result?.percent, 2)} {result?.letter ?? ""}</>} testId="simple-result">
        {!result ? <p>Correct the inputs to see a grade.</p> : result.percent === null ? <p>Enter at least one score and points-possible to see a grade.</p> : null}
      </ResultCard>
      <Assumptions items={result?.assumptions ?? []} />
    </div>
  );
}

// ---- Tab 2: weighted categories ------------------------------------------------------------------

interface CategoryRow {
  id: number;
  name: string;
  weight: string;
  score: string;
}

function WeightedCategoriesTab() {
  const nextId = useRef(3);
  const [rows, setRows] = useState<CategoryRow[]>([
    { id: 0, name: "Homework", weight: "20", score: "" },
    { id: 1, name: "Tests", weight: "50", score: "" },
    { id: 2, name: "Final", weight: "30", score: "" },
  ]);

  const course: GradeCourse = useMemo(() => {
    const groups = rows.map((r, i) => ({ id: `g${r.id}`, name: r.name.trim() || `Category ${i + 1}`, weight: num(r.weight) ?? 0 }));
    const items: GradeItem[] = rows.flatMap((r) => {
      const s = num(r.score);
      return s === null ? [] : [{ id: `i${r.id}`, groupId: `g${r.id}`, pointsPossible: 100, score: s }];
    });
    return { scheme: "weighted", groups, items };
  }, [rows]);

  const invalidWeight = rows.some((r) => {
    const weight = num(r.weight);
    return r.weight.trim() === "" ? r.score.trim() !== "" : weight === null || weight < 0 || weight > 100;
  });
  const invalidScore = rows.some((r) => r.score.trim() !== "" && (num(r.score) === null || num(r.score)! < 0));
  const result = useMemo(
    () => invalidWeight || invalidScore ? null : evaluate(course, { weightPolicy: "normalize" }),
    [course, invalidWeight, invalidScore],
  );

  const addRow = () => setRows((r) => [...r, { id: nextId.current++, name: "", weight: "", score: "" }]);
  const updateRow = (id: number, patch: Partial<CategoryRow>) => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const removeRow = (id: number) => setRows((r) => r.filter((x) => x.id !== id));
  const weightTotal = rows.reduce((s, r) => s + (num(r.weight) ?? 0), 0);
  const weightsOver100 = weightTotal > 100.01;

  return (
    <div className="space-y-4">
      <ul className="space-y-2" data-testid="category-rows">
        {rows.map((r, i) => (
          <li key={r.id} className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-32 space-y-1.5">
              <Label htmlFor={`cat-name-${r.id}`}>{i === 0 ? "Category name" : `Category ${i + 1} name`}</Label>
              <Input id={`cat-name-${r.id}`} value={r.name} onChange={(e) => updateRow(r.id, { name: e.target.value })} placeholder={`Category ${i + 1}`} />
            </div>
            <NumberField id={`cat-weight-${r.id}`} label="Weight" value={r.weight} onChange={(v) => updateRow(r.id, { weight: v })} placeholder="0" suffix="%" />
            <NumberField id={`cat-score-${r.id}`} label="Score in category" value={r.score} onChange={(v) => updateRow(r.id, { score: v })} placeholder="0" suffix="%" />
            <Button type="button" variant="ghost" size="icon" aria-label={`Remove category ${i + 1}`} onClick={() => removeRow(r.id)} disabled={rows.length === 1}>
              <Trash2 aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
      <Button type="button" variant="outline" size="sm" onClick={addRow}>
        <Plus aria-hidden /> Add a category
      </Button>
      {invalidWeight || invalidScore ? (
        <p role="alert" className="text-sm text-destructive">Enter category weights from 0% to 100% and non-negative numeric scores. A category with a score needs a weight.</p>
      ) : weightsOver100 ? (
        <p role="alert" className="text-sm text-warning">Weights add up to {formatPercent(weightTotal, 2)}, exceeding 100%. Check your syllabus; the calculation below is a normalized estimate, not necessarily your school&apos;s grade.</p>
      ) : Math.abs(weightTotal - 100) > 0.01 ? (
        <p className="text-xs text-muted-foreground">Weights add up to {formatPercent(weightTotal, 2)}. Categories without a score yet are excluded and active weights are rescaled.</p>
      ) : null}
      <ResultCard tone="neutral" title={<>Current calculated grade: {formatPercent(result?.percent ?? null, 2)} {result?.letter ?? ""}</>} testId="weighted-result">
        {!result ? <p>Correct the inputs to see a grade.</p> : result.percent === null ? <p>Enter a score for at least one category with a positive weight.</p> : null}
      </ResultCard>
      <Assumptions items={result?.assumptions ?? []} />
    </div>
  );
}

// ---- Tab 3: final exam -----------------------------------------------------------------------

function FinalExamTab() {
  const [current, setCurrent] = useState("85");
  const [weight, setWeight] = useState("20");
  const [target, setTarget] = useState("90");

  const result = useMemo(() => {
    const c = num(current);
    const w = num(weight);
    const t = num(target);
    if (c === null || w === null || w > 100 || t === null) return null;
    return requiredOnFinalExam({ currentPercent: c, weightPercent: w, target: t });
  }, [current, weight, target]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <NumberField id="fe-current" label="Current grade" value={current} onChange={setCurrent} suffix="%" />
        <NumberField id="fe-weight" label="Final exam weight" value={weight} onChange={setWeight} suffix="%" />
        <NumberField id="fe-target" label="Desired grade" value={target} onChange={setTarget} suffix="%" />
      </div>
      {result ? (
        result.status === "achievable" ? (
          <ResultCard tone="need" title={<>You need {formatPercent(result.requiredExamPercent, 2)} on the final</>} testId="final-result">
            A perfect final gives {formatPercent(result.gradeIfMax, 1)}; a zero gives {formatPercent(result.gradeIfZero, 1)}.
          </ResultCard>
        ) : result.status === "secured" ? (
          <ResultCard tone="good" title="Your target is already secured" testId="final-result">
            Even a 0 on the final keeps you at {formatPercent(result.gradeIfZero, 1)} or higher.
          </ResultCard>
        ) : result.status === "impossible" ? (
          <ResultCard tone="bad" title="That target isn't reachable" testId="final-result">
            A perfect final would only give {formatPercent(result.gradeIfMax, 1)}.
          </ResultCard>
        ) : (
          <ResultCard tone="neutral" title={result.status === "no-effect" ? "A 0%-weight final can't change your grade" : "Enter a weight between 0 and 100"} testId="final-result" />
        )
      ) : null}
      {!result ? <p role="alert" className="text-sm text-destructive">Enter non-negative numeric grades and a final exam weight from 0% to 100%.</p> : null}
      {result ? <Assumptions items={result.assumptions} /> : null}
    </div>
  );
}

// ---- Tab 4: target grade ----------------------------------------------------------------------

function TargetGradeTab() {
  const [existingEarned, setExistingEarned] = useState("");
  const [existingPossible, setExistingPossible] = useState("");
  const [remainingPossible, setRemainingPossible] = useState("");
  const [target, setTarget] = useState("90");

  const course: GradeCourse | null = useMemo(() => {
    const items: GradeItem[] = [];
    const pair = inspectManualPointsPair(existingEarned, existingPossible);
    if (pair.kind === "invalid" || pair.kind === "pending") return null;
    if (pair.kind === "graded") items.push({ id: "current", groupId: null, pointsPossible: pair.possible, score: pair.score });
    const rp = num(remainingPossible);
    if (remainingPossible.trim() !== "" && (rp === null || rp <= 0)) return null;
    if (rp !== null) items.push({ id: "remaining", groupId: null, pointsPossible: rp, score: null });
    return { scheme: "points", groups: [], items };
  }, [existingEarned, existingPossible, remainingPossible]);

  const current = useMemo(() => course ? evaluate(course) : null, [course]);
  const bounds = useMemo(() => course ? gradeBounds(course) : null, [course]);
  const hasRemaining = course?.items.some((i) => i.id === "remaining") ?? false;
  const t = num(target);
  const solved = useMemo(() => (course && hasRemaining && t !== null ? requiredScoreForTarget(course, "remaining", t, { baseline: "exclude" }) : null), [course, hasRemaining, t]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <NumberField id="tg-earned" label="Existing points earned" value={existingEarned} onChange={setExistingEarned} placeholder="0" />
        <NumberField id="tg-possible" label="Existing points possible" value={existingPossible} onChange={setExistingPossible} placeholder="0" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <NumberField id="tg-remaining" label="Remaining assignment: points possible" value={remainingPossible} onChange={setRemainingPossible} placeholder="0" />
        <NumberField id="tg-target" label="Desired grade" value={target} onChange={setTarget} suffix="%" />
      </div>

      <ResultCard tone="neutral" title={<>Current calculated grade: {formatPercent(current?.percent, 2)} {current?.letter ?? ""}</>} testId="target-current" />

      {!course || t === null ? (
        <p role="alert" className="text-sm text-destructive">Enter non-negative numeric grades, complete existing points if provided, and positive points possible.</p>
      ) : !hasRemaining ? (
        <p className="text-sm text-muted-foreground">Enter the remaining assignment&apos;s points possible to see what score you&apos;d need.</p>
      ) : solved && bounds ? (
        <>
          {solved.status === "achievable" ? (
            <ResultCard tone="need" title={<>You need {solved.requiredScore} / {solved.pointsPossible} points ({formatPercent(solved.requiredPercent, 2)})</>} testId="target-result">
              to reach {formatPercent(t, 0)} overall.
            </ResultCard>
          ) : solved.status === "secured" ? (
            <ResultCard tone="good" title={<>{formatPercent(t, 0)} is already secured</>} testId="target-result">
              Even a 0 on the remaining assignment keeps you there.
            </ResultCard>
          ) : solved.status === "impossible" ? (
            <ResultCard tone="bad" title={<>{formatPercent(t, 0)} isn&apos;t reachable</>} testId="target-result">
              A perfect score on the remaining assignment only gives {formatPercent(solved.gradeIfFull, 1)}.
            </ResultCard>
          ) : (
            <ResultCard tone="neutral" title="Not enough information to solve for this" testId="target-result" />
          )}
          <p className="text-sm text-muted-foreground" data-testid="target-max">
            Highest mathematically possible final grade: <strong className="text-foreground">{formatPercent(bounds.best.percent, 1)} {bounds.best.letter}</strong>
          </p>
          <Assumptions items={solved.assumptions} />
        </>
      ) : null}
    </div>
  );
}

export interface ManualCalculatorProps {
  className?: string;
  /** Omits the outer border/padding so a parent Card can supply its own chrome. */
  bare?: boolean;
}

/** The calculator anyone can use instantly — signed in or not, connected or not. */
export function ManualCalculator({ className, bare }: ManualCalculatorProps) {
  return (
    <div className={cn(!bare && "rounded-xl border bg-card p-4 sm:p-5", className)} data-testid="manual-calculator">
      <Tabs defaultValue="points">
        <TabsList>
          <TabsTrigger value="points">Simple points</TabsTrigger>
          <TabsTrigger value="weighted">Weighted categories</TabsTrigger>
          <TabsTrigger value="final">Final exam</TabsTrigger>
          <TabsTrigger value="target">Target grade</TabsTrigger>
        </TabsList>
        <TabsContent value="points">
          <SimplePointsTab />
        </TabsContent>
        <TabsContent value="weighted">
          <WeightedCategoriesTab />
        </TabsContent>
        <TabsContent value="final">
          <FinalExamTab />
        </TabsContent>
        <TabsContent value="target">
          <TargetGradeTab />
        </TabsContent>
      </Tabs>
      <p className="mt-4 text-xs text-muted-foreground">
        These are estimates you calculate yourself — no account needed and nothing is saved. Sign in to sync real courses from Canvas instead of typing scores by hand.
      </p>
    </div>
  );
}
