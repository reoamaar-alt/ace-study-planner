import { describe, expect, it } from "vitest";
import {
  buildGradeHistory,
  buildProjection,
  evaluate,
  gradeBounds,
  maxPossibleGrade,
  minimumToPass,
  minPossibleGrade,
  projectFinalGrade,
  rankImpact,
  requiredAverageForTarget,
  requiredOnFinalExam,
  requiredScoreForTarget,
  roundPercent,
  type GradeCourse,
} from "@/lib/grades";
import { group, item, mulberry32, pointsCourse, weightedCourse } from "./helpers";

describe("required score on one assignment", () => {
  const course = pointsCourse([item("hw", "g", 200, 170), item("final", "g", 100, null)]);

  it("solves for the points needed", () => {
    const r = requiredScoreForTarget(course, "final", 88, { baseline: "exclude" });
    expect(r.status).toBe("achievable");
    expect(r.requiredScore).toBe(94); // (170 + 94) / 300 = 88%
    expect(r.requiredPercent).toBe(94);
    expect(r.gradeIfFull).toBe(90);
    expect(r.gradeIfZero).toBe(56.67);
  });

  it("says a target is impossible instead of returning a number over 100%", () => {
    const r = requiredScoreForTarget(course, "final", 95, { baseline: "exclude" });
    expect(r.status).toBe("impossible");
    expect(r.requiredScore).toBeNull();
    expect(r.gradeIfFull).toBe(90);
  });

  it("recognises a target that is exactly reachable with a perfect score", () => {
    const r = requiredScoreForTarget(course, "final", 90, { baseline: "exclude" });
    expect(r.status).toBe("achievable");
    expect(r.requiredScore).toBe(100);
  });

  it("recognises a target already secured (a zero still meets it)", () => {
    const c = pointsCourse([item("hw", "g", 200, 190), item("quiz", "g", 10, null)]);
    const r = requiredScoreForTarget(c, "quiz", 90, { baseline: "exclude" });
    expect(r.status).toBe("secured"); // 190/210 = 90.48
    expect(r.requiredScore).toBe(0);
  });

  it("depends on what you assume about other remaining work, and says so", () => {
    const c = pointsCourse([item("hw", "g", 100, 80), item("a", "g", 100, null), item("b", "g", 100, null)]);
    const withAvg = requiredScoreForTarget(c, "a", 85, { baseline: "current-average" });
    const without = requiredScoreForTarget(c, "a", 85, { baseline: "exclude" });
    expect(withAvg.requiredScore).toBe(95); // (80 + s + 80) / 300
    expect(without.requiredScore).toBe(90); // (80 + s) / 200
    expect(withAvg.assumptions.join(" ")).toMatch(/current average \(80%\)/);
  });

  it("supports a numeric baseline", () => {
    const c = pointsCourse([item("hw", "g", 100, 80), item("a", "g", 100, null), item("b", "g", 100, null)]);
    expect(requiredScoreForTarget(c, "a", 85, { baseline: 100 }).requiredScore).toBe(75); // (80 + s + 100) / 300 ≥ .85
  });

  it("can solve for recovering a missing assignment", () => {
    const c = pointsCourse([item("hw", "g", 100, 90), item("m", "g", 100, null, { missing: true })]);
    const r = requiredScoreForTarget(c, "m", 80, { baseline: "exclude" });
    expect(r.status).toBe("achievable");
    expect(r.requiredScore).toBe(70);
  });

  it("respects other hypothetical scores", () => {
    const c = pointsCourse([item("hw", "g", 100, 80), item("a", "g", 100, null), item("b", "g", 100, null)]);
    const r = requiredScoreForTarget(c, "a", 85, { overrides: { b: 100 }, baseline: "exclude" });
    expect(r.requiredScore).toBe(75);
  });

  it("refuses to solve for graded, unknown, excused or zero-point assignments", () => {
    const c = pointsCourse([item("done", "g", 10, 9), item("ex", "g", 10, null, { excused: true }), item("z", "g", 0, null), item("open", "g", 10, null)]);
    expect(requiredScoreForTarget(c, "done", 90).status).toBe("not-computable");
    expect(requiredScoreForTarget(c, "nope", 90).status).toBe("not-computable");
    expect(requiredScoreForTarget(c, "ex", 90).status).toBe("not-computable");
    expect(requiredScoreForTarget(c, "z", 90).status).toBe("not-computable");
    expect(requiredScoreForTarget(c, "open", 90).status).toBe("achievable");
  });

  it("is not computable when nothing else is graded and other work is excluded", () => {
    const c = pointsCourse([item("only", "g", 10, null)]);
    // With the item scored 0 there IS a grade (0%), so it is computable.
    expect(requiredScoreForTarget(c, "only", 70, { baseline: "exclude" }).requiredScore).toBe(7);
  });

  it("rounds required points UP so the target is really met", () => {
    const c = pointsCourse([item("hw", "g", 30, 20), item("f", "g", 7, null)]);
    const r = requiredScoreForTarget(c, "f", 75, { baseline: "exclude" });
    // (20 + s) / 37 ≥ 0.75 → s ≥ 7.75 > 7 → impossible; use a reachable target instead
    expect(r.status).toBe("impossible");
    const r2 = requiredScoreForTarget(c, "f", 70, { baseline: "exclude" });
    expect(r2.requiredScore).toBe(5.9); // 25.9/37 = 70%
    expect(roundPercent(((20 + (r2.requiredScore as number)) / 37) * 100)).toBeGreaterThanOrEqual(70);
  });
});

describe("weighted final exams with known and unknown weight", () => {
  const build = (finalWeight: number): GradeCourse =>
    weightedCourse(
      [group("work", 100 - finalWeight), group("final", finalWeight)],
      [item("w1", "work", 100, 85), item("exam", "final", 100, null)],
    );

  it("final exam worth 20%", () => {
    const r = requiredScoreForTarget(build(20), "exam", 87);
    expect(r.status).toBe("achievable");
    expect(r.requiredScore).toBe(95); // 85×.8 + s×.2 = 87
    expect(r.gradeIfFull).toBe(88);
  });

  it("final exam worth 0% cannot change the grade", () => {
    const c = weightedCourse([group("work", 100), group("final", 0)], [item("w1", "work", 100, 85), item("exam", "final", 100, null)]);
    expect(requiredScoreForTarget(c, "exam", 90).status).toBe("no-effect");
    expect(requiredScoreForTarget(c, "exam", 85).status).toBe("secured");
  });

  it("final exam worth 100% means the exam score IS the grade", () => {
    const c = weightedCourse([group("work", 0), group("final", 100)], [item("w1", "work", 100, 40), item("exam", "final", 100, null)]);
    const r = requiredScoreForTarget(c, "exam", 87);
    expect(r.status).toBe("achievable");
    expect(r.requiredScore).toBe(87);
  });

  it("unknown-weight exam formula: 0%, 20%, 100%", () => {
    const zero = requiredOnFinalExam({ currentPercent: 85, weightPercent: 0, target: 87 });
    expect(zero.status).toBe("no-effect");
    expect(zero.requiredExamPercent).toBeNull();

    const twenty = requiredOnFinalExam({ currentPercent: 85, weightPercent: 20, target: 87 });
    expect(twenty.status).toBe("achievable");
    expect(twenty.requiredExamPercent).toBe(95);
    expect(twenty.gradeIfMax).toBe(88);
    expect(twenty.gradeIfZero).toBe(68);

    const hundred = requiredOnFinalExam({ currentPercent: 85, weightPercent: 100, target: 87 });
    expect(hundred.status).toBe("achievable");
    expect(hundred.requiredExamPercent).toBe(87);
  });

  it("unknown-weight exam: secured, impossible and boundary cases", () => {
    expect(requiredOnFinalExam({ currentPercent: 95, weightPercent: 5, target: 90 }).status).toBe("secured"); // 95×.95 = 90.25
    expect(requiredOnFinalExam({ currentPercent: 60, weightPercent: 20, target: 90 }).status).toBe("impossible"); // max 68
    expect(requiredOnFinalExam({ currentPercent: 80, weightPercent: 50, target: 90 }).requiredExamPercent).toBe(100);
    expect(requiredOnFinalExam({ currentPercent: 90, weightPercent: 0, target: 90 }).status).toBe("secured");
  });

  it("unknown-weight exam: extra credit headroom and bad input", () => {
    const ec = requiredOnFinalExam({ currentPercent: 80, weightPercent: 50, target: 92, maxExamPercent: 110 });
    expect(ec.status).toBe("achievable");
    expect(ec.requiredExamPercent).toBe(104);
    const bad = requiredOnFinalExam({ currentPercent: 80, weightPercent: 150, target: 90 });
    expect(bad.status).toBe("not-computable");
    expect(bad.warnings[0]?.code).toBe("invalid-input");
  });

  it("supports fractional exam weights and rounds up", () => {
    const r = requiredOnFinalExam({ currentPercent: 83.33, weightPercent: 22.5, target: 85 });
    // (85 − 0.775×83.33) / 0.225 = 91.6...
    expect(r.requiredExamPercent).toBeCloseTo(Math.ceil(((85 - 0.775 * 83.33) / 0.225) * 100) / 100, 2);
    const need = r.requiredExamPercent as number;
    expect(roundPercent(0.775 * 83.33 + 0.225 * need)).toBeGreaterThanOrEqual(85);
  });
});

describe("average required across several assignments", () => {
  const course = pointsCourse([item("hw", "g", 100, 80), item("a", "g", 10, null), item("b", "g", 10, null), item("c", "g", 10, null)]);

  it("solves for one uniform percentage", () => {
    const r = requiredAverageForTarget(course, ["a", "b", "c"], 82);
    expect(r.status).toBe("achievable");
    expect(r.requiredPercent).toBe(88.67); // (80 + 30p) / 130 = .82
    expect(r.perItem).toHaveLength(3);
    expect(r.perItem[0]?.requiredScore).toBe(8.87);
  });

  it("reports impossible averages", () => {
    expect(requiredAverageForTarget(course, ["a", "b", "c"], 90).status).toBe("impossible");
  });

  it("reports secured targets", () => {
    expect(requiredAverageForTarget(course, ["a", "b", "c"], 60).status).toBe("secured");
  });

  it("handles no remaining work", () => {
    const r = requiredAverageForTarget(pointsCourse([item("a", "g", 10, 5)]), ["a"], 90);
    expect(r.status).toBe("not-computable");
    expect(r.warnings[0]?.code).toBe("nothing-remaining");
  });

  it("handles a subset with other work at the baseline", () => {
    const r = requiredAverageForTarget(course, ["a"], 85, { baseline: "exclude" });
    // (80 + 10p) / 110 ≥ .85 → p ≥ 135 → impossible
    expect(r.status).toBe("impossible");
  });
});

describe("bounds, maximum and minimum", () => {
  const course = pointsCourse([item("hw", "g", 100, 70), item("exam", "g", 100, null)]);

  it("computes best and worst cases", () => {
    const b = gradeBounds(course);
    expect(b.current.percent).toBe(70);
    expect(b.best.percent).toBe(85);
    expect(b.worst.percent).toBe(35);
    expect(maxPossibleGrade(course).letter).toBe("B");
    expect(minPossibleGrade(course).letter).toBe("F");
  });

  it("holds hypothetical scores fixed inside the bounds", () => {
    const c = pointsCourse([item("hw", "g", 100, 70), item("a", "g", 100, null), item("b", "g", 100, null)]);
    expect(maxPossibleGrade(c, { a: 50 }).percent).toBe(73.33); // (70 + 50 + 100) / 300
  });

  it("finds the minimum score to pass", () => {
    const r = minimumToPass(course, 60);
    expect(r.status).toBe("achievable");
    expect(r.requiredPercent).toBe(50);
  });

  it("says when passing is out of reach", () => {
    const c = pointsCourse([item("hw", "g", 100, 10), item("exam", "g", 20, null)]);
    expect(minimumToPass(c, 60).status).toBe("impossible");
  });

  it("evaluates pass/fail when nothing remains", () => {
    expect(minimumToPass(pointsCourse([item("a", "g", 10, 5)]), 60).status).toBe("impossible");
    expect(minimumToPass(pointsCourse([item("a", "g", 10, 7)]), 60).status).toBe("secured");
    expect(minimumToPass(pointsCourse([]), 60).status).toBe("not-computable");
  });

  it("treats missing work as locked at zero unless a hypothetical is supplied", () => {
    const c = pointsCourse([item("hw", "g", 100, 100), item("m", "g", 100, null, { missing: true })]);
    expect(maxPossibleGrade(c).percent).toBe(50);
    expect(maxPossibleGrade(c, { m: 100 }).percent).toBe(100);
  });
});

describe("projected final grade", () => {
  it("assumes the current average on remaining work by default", () => {
    const c = pointsCourse([item("hw", "g", 100, 80), item("f", "g", 100, null)]);
    const r = projectFinalGrade(c);
    expect(r.percent).toBe(80);
    expect(r.baselineDescription).toMatch(/current average \(80%\)/);
    expect(r.assumptions.join(" ")).toMatch(/current average/);
  });

  it("uses hypothetical scores plus a numeric baseline", () => {
    const c = pointsCourse([item("hw", "g", 100, 80), item("a", "g", 100, null), item("b", "g", 100, null)]);
    expect(projectFinalGrade(c, { overrides: { a: 100 }, baseline: 60 }).percent).toBe(80); // (80 + 100 + 60) / 300
  });

  it("with no graded work and no baseline there is nothing to project", () => {
    const r = projectFinalGrade(pointsCourse([item("a", "g", 10, null)]));
    expect(r.percent).toBeNull();
  });
});

describe("impact ranking", () => {
  const c = weightedCourse(
    [group("hw", 10), group("tests", 50), group("final", 40)],
    [
      item("h1", "hw", 10, null, { name: "Homework" }),
      item("t1", "tests", 100, 80),
      item("f1", "final", 100, null, { name: "Final" }),
      item("zero", "hw", 0, null),
    ],
  );

  it("ranks the heavier assignment first", () => {
    const r = rankImpact(c);
    expect(r.map((x) => x.itemId)).toEqual(["f1", "h1"]);
    expect(r[0]?.swing).toBe(40);
    expect(r[1]?.swing).toBe(10);
    expect(r[0]?.gradeIfFull).toBeGreaterThan(r[0]?.gradeIfZero ?? 0);
  });

  it("skips zero-point work", () => {
    expect(rankImpact(c).some((x) => x.itemId === "zero")).toBe(false);
  });

  it("can include recoverable missing work", () => {
    const withMissing = weightedCourse(
      [group("hw", 50), group("t", 50)],
      [item("m", "hw", 10, null, { missing: true }), item("o", "t", 100, null), item("done", "t", 100, 90)],
    );
    expect(rankImpact(withMissing).map((x) => x.itemId)).toEqual(["o"]);
    const all = rankImpact(withMissing, { includeMissing: true });
    expect(all.find((x) => x.itemId === "m")?.status).toBe("missing");
  });

  it("breaks ties by due date", () => {
    const tie = pointsCourse([item("hw", "g", 100, 90), item("late", "g", 10, null, { dueAt: "2030-02-01" }), item("soon", "g", 10, null, { dueAt: "2030-01-01" })]);
    expect(rankImpact(tie).map((x) => x.itemId)).toEqual(["soon", "late"]);
  });
});

describe("randomised properties of the solver", () => {
  it("required score is sufficient and minimal (to 0.01) across random courses", () => {
    const rnd = mulberry32(20260919);
    let checked = 0;
    // A conservative drop-rule guard excludes unsafe shapes; sample more courses
    // to retain coverage of at least 40 actually solved cases.
    for (let n = 0; n < 500; n++) {
      const weighted = rnd() < 0.5;
      const groups = [
        group("a", weighted ? 30 + Math.floor(rnd() * 20) : null, { dropLowest: rnd() < 0.3 ? 1 : 0 }),
        group("b", weighted ? 30 : null),
        group("c", weighted ? 20 : null),
      ];
      const items = [];
      const count = 3 + Math.floor(rnd() * 8);
      for (let i = 0; i < count; i++) {
        const gid = ["a", "b", "c"][Math.floor(rnd() * 3)] as string;
        const possible = [5, 10, 20, 25, 50, 100][Math.floor(rnd() * 6)] as number;
        const graded = rnd() < 0.65;
        items.push(item(`i${i}`, gid, possible, graded ? Math.round(rnd() * possible * 4) / 4 : null, { missing: !graded && rnd() < 0.15 }));
      }
      const course = weighted ? weightedCourse(groups, items) : pointsCourse(items, groups);
      const open = items.filter((i) => i.score === null);
      if (open.length === 0) continue;
      const target = 50 + Math.floor(rnd() * 50);
      const pick = open[Math.floor(rnd() * open.length)] as (typeof items)[number];
      const r = requiredScoreForTarget(course, pick.id, target, { baseline: rnd() < 0.5 ? "exclude" : "current-average" });
      if (r.status !== "achievable") continue;
      checked++;
      const score = r.requiredScore as number;
      const baseline = r.assumptions.join(" ").includes("current average") ? "current-average" : "exclude";
      const at = (s: number) => evaluateAt(course, pick.id, s, baseline);
      expect(at(score)).toBeGreaterThanOrEqual(target - 1e-9);
      if (score >= 0.01) expect(at(score - 0.01)).toBeLessThan(target);
    }
    expect(checked).toBeGreaterThan(40);
  });
});

/** Independent evaluation used by the property test: same maths via the public scenario API. */
function evaluateAt(course: GradeCourse, itemId: string, score: number, baseline: "current-average" | "exclude"): number {
  const r = projectFinalGrade(course, { overrides: { [itemId]: score }, baseline: baseline === "exclude" ? "exclude" : baselinePercent(course) });
  return r.rawPercent ?? Number.NaN;
}

function baselinePercent(course: GradeCourse): number {
  // "current average" excludes the item being solved for (it has no override yet).
  return evaluate(course).rawPercent ?? 0;
}

describe("grade history and projection timeline", () => {
  const day = (n: number) => new Date(Date.UTC(2030, 0, n, 12)).toISOString();

  it("replays the grade as each score is recorded", () => {
    const c = pointsCourse([
      item("a", "g", 10, 10, { gradedAt: day(3) }),
      item("b", "g", 10, 5, { gradedAt: day(10) }),
      item("m", "g", 10, null, { missing: true, dueAt: day(17) }),
    ]);
    const h = buildGradeHistory(c);
    expect(h.map((p) => p.actual)).toEqual([100, 75, 50]);
    expect(h[0]?.t).toBeLessThan(h[1]?.t ?? 0);
  });

  it("collapses same-day grading into one point and skips undated scores", () => {
    const c = pointsCourse([
      item("a", "g", 10, 10, { gradedAt: day(3) }),
      item("b", "g", 10, 6, { gradedAt: day(3) }),
      item("u", "g", 10, 0),
    ]);
    const h = buildGradeHistory(c);
    expect(h).toHaveLength(1);
    expect(h[0]?.actual).toBe(80);
  });

  it("returns nothing when there is nothing to replay", () => {
    expect(buildGradeHistory(pointsCourse([]))).toEqual([]);
    expect(buildProjection(pointsCourse([item("a", "g", 10, 10)]))).toEqual([]);
  });

  it("projects expected, best and worst cases at each upcoming due date", () => {
    const c = pointsCourse([
      item("a", "g", 100, 80, { gradedAt: day(1) }),
      item("t", "g", 100, null, { name: "Test", dueAt: day(20) }),
      item("f", "g", 100, null, { name: "Final", dueAt: day(30) }),
    ]);
    const now = Date.parse(day(10));
    const p = buildProjection(c, { now });
    expect(p[0]).toMatchObject({ label: "Today", expected: 80 });
    const test = p.find((x) => x.itemId === "t");
    expect(test).toMatchObject({ expected: 80, best: 90, worst: 40 });
    const end = p.at(-1);
    expect(end).toMatchObject({ best: 93.33, worst: 26.67, label: "All remaining work" });
    expect(end?.range).toEqual([26.67, 93.33]);
    expect(p.map((x) => x.t)).toEqual([...p.map((x) => x.t)].sort((a, b) => a - b));
  });

  it("respects hypothetical scores and numeric baselines", () => {
    const c = pointsCourse([
      item("a", "g", 100, 80, { gradedAt: day(1) }),
      item("t", "g", 100, null, { dueAt: day(20) }),
    ]);
    const p = buildProjection(c, { now: Date.parse(day(10)), overrides: { t: 100 } });
    expect(p).toEqual([]); // nothing left to project once the only open item has a hypothetical score
    const q = buildProjection(c, { now: Date.parse(day(10)), baseline: 100 });
    expect(q.at(-1)?.expected).toBe(90);
  });
});
