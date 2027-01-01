import { describe, expect, it } from "vitest";
import { applyDrops, compareWithOfficial, computeCurrentGrade, evaluate, letterFor, roundValue } from "@/lib/grades";
import { group, item, pointsCourse, weightedCourse } from "./helpers";

describe("points-based grading", () => {
  it("divides points earned by points possible", () => {
    const r = computeCurrentGrade(pointsCourse([item("a", "g", 10, 8), item("b", "g", 20, 18), item("c", "g", 50, 45)]));
    expect(r.percent).toBe(88.75);
    expect(r.letter).toBe("B+");
    expect(r.earned).toBe(71);
    expect(r.possible).toBe(80);
    expect(r.isEstimate).toBe(true);
  });

  it("weights large assignments more than small ones", () => {
    const r = computeCurrentGrade(pointsCourse([item("small", "g", 10, 10), item("big", "g", 100, 50)]));
    expect(r.percent).toBe(54.55); // 60 / 110
  });

  it("ignores group weights entirely", () => {
    const groups = [group("hw", 90), group("t", 10)];
    const items = [item("a", "hw", 100, 100), item("b", "t", 10, 0)];
    expect(computeCurrentGrade(pointsCourse(items, groups)).percent).toBe(90.91); // 100/110, not 90
  });

  it("returns no grade for an empty course", () => {
    const r = computeCurrentGrade(pointsCourse([]));
    expect(r.percent).toBeNull();
    expect(r.letter).toBeNull();
    expect(r.confidence).toBe("none");
    expect(r.warnings.map((w) => w.code)).toContain("no-graded-work");
  });
});

describe("weighted grading", () => {
  const groups = [group("hw", 20), group("tests", 50), group("quiz", 30)];

  it("weights group percentages and rescales groups without graded work", () => {
    const r = computeCurrentGrade(weightedCourse(groups, [item("h1", "hw", 20, 18), item("t1", "tests", 100, 70), item("q1", "quiz", 10, null)]));
    // (90×20 + 70×50) / (20 + 50)
    expect(r.rawPercent).toBeCloseTo(75.7142857, 5);
    expect(r.percent).toBe(75.71);
    expect(r.groups.find((g) => g.id === "quiz")?.effectiveWeight).toBeNull();
    expect(r.groups.find((g) => g.id === "hw")?.effectiveWeight).toBeCloseTo(28.571, 2);
  });

  it("differs from the points-based result on the same data", () => {
    const items = [item("h1", "hw", 20, 18), item("t1", "tests", 100, 70)];
    expect(weightedCourse(groups, items)).not.toEqual(pointsCourse(items, groups));
    expect(computeCurrentGrade(pointsCourse(items, groups)).percent).toBe(73.33);
    expect(computeCurrentGrade(weightedCourse(groups, items)).percent).toBe(75.71);
  });

  it("uses every weight when all groups have graded work", () => {
    const r = computeCurrentGrade(weightedCourse(groups, [item("h", "hw", 10, 10), item("t", "tests", 10, 5), item("q", "quiz", 10, 0)]));
    expect(r.percent).toBe(45); // 100×.2 + 50×.5 + 0×.3
    expect(r.warnings.find((w) => w.code === "weights-not-100")).toBeUndefined();
  });

  it("warns when weights don't add up to 100", () => {
    const r = computeCurrentGrade(weightedCourse([group("a", 30), group("b", 30)], [item("x", "a", 10, 10), item("y", "b", 10, 5)]));
    expect(r.percent).toBe(75);
    expect(r.warnings.map((w) => w.code)).toContain("weights-not-100");
  });

  it("lets weights above 100 act as extra credit", () => {
    const r = computeCurrentGrade(weightedCourse([group("a", 100), group("ec", 10)], [item("x", "a", 10, 10), item("y", "ec", 10, 10)]));
    expect(r.percent).toBe(110);
  });

  it("normalizes manual weights above 100 without changing the LMS convention", () => {
    const c = weightedCourse([group("hw", 40), group("tests", 60), group("final", 30)],
      [item("h", "hw", 100, 100), item("t", "tests", 100, 100), item("f", "final", 100, 0)]);
    const r = evaluate(c, { weightPolicy: "normalize" });
    expect(r.percent).toBe(76.92);
    expect(r.rawPercent).toBeCloseTo(10000 / 130, 10);
    expect(r.groups.reduce((sum, b) => sum + (b.effectiveWeight ?? 0), 0)).toBeCloseTo(100, 10);
    expect(r.warnings.find((w) => w.code === "weights-not-100")?.message).toMatch(/normalized/);
    expect(evaluate(c).percent).toBe(100);
  });

  it("keeps equal scores equal and normalizes only active positive weights", () => {
    const weights = [group("a", 40), group("b", 60), group("c", 30), group("d", 0)];
    const graded = [item("x", "a", 100, 90), item("y", "b", 100, 90), item("z", "c", 100, 90), item("zero", "d", 100, 0)];
    expect(evaluate(weightedCourse(weights, graded), { weightPolicy: "normalize" }).percent).toBe(90);
    const pending = graded.map((x) => x.id === "z" ? { ...x, score: null } : x);
    expect(evaluate(weightedCourse(weights, pending), { weightPolicy: "normalize" }).percent).toBe(90);
  });

  it("does not invent a points grade when manual weights are all zero", () => {
    const c = weightedCourse([group("a", 0), group("b", 0)], [item("x", "a", 100, 100), item("y", "b", 100, 0)]);
    const r = evaluate(c, { weightPolicy: "normalize" });
    expect(r.percent).toBeNull();
    expect(r.letter).toBeNull();
    expect(r.warnings.map((w) => w.code)).toContain("weights-missing");
    expect(evaluate(c).percent).toBe(50);
  });

  it("preserves explicit LMS bonus weight and does not cap category extra credit", () => {
    const c = weightedCourse([group("a", 100), group("b", 10)], [item("x", "a", 100, 110), item("y", "b", 100, 110)]);
    expect(evaluate(c).percent).toBe(121);
    expect(evaluate(c, { weightPolicy: "normalize" }).percent).toBe(110);
  });

  it("reports the assumptions behind the number", () => {
    const r = computeCurrentGrade(weightedCourse(groups, [item("h", "hw", 10, 9)]));
    expect(r.assumptions.join(" ")).toMatch(/Weighted by assignment group/);
    expect(r.assumptions.join(" ")).toMatch(/rescaled/);
  });
});

describe("ungraded, missing and excused work", () => {
  it("does not count ungraded work", () => {
    const r = computeCurrentGrade(pointsCourse([item("a", "g", 10, 10), item("b", "g", 10, null)]));
    expect(r.percent).toBe(100);
    expect(r.pendingCount).toBe(1);
    expect(r.assumptions.join(" ")).toMatch(/not counted yet/);
  });

  it("counts missing work as zero by default and says so", () => {
    const r = computeCurrentGrade(pointsCourse([item("a", "g", 10, 10), item("m", "g", 10, null, { missing: true })]));
    expect(r.percent).toBe(50);
    expect(r.missingCount).toBe(1);
    expect(r.warnings.map((w) => w.code)).toContain("missing-as-zero");
  });

  it("can ignore missing work when the policy says so", () => {
    const r = computeCurrentGrade(pointsCourse([item("a", "g", 10, 10), item("m", "g", 10, null, { missing: true })]), { missingPolicy: "ignore" });
    expect(r.percent).toBe(100);
    expect(r.warnings.map((w) => w.code)).not.toContain("missing-as-zero");
  });

  it("a recorded score beats the missing flag", () => {
    const r = computeCurrentGrade(pointsCourse([item("a", "g", 10, 6, { missing: true })]));
    expect(r.percent).toBe(60);
    expect(r.missingCount).toBe(0);
  });

  it("ignores excused work entirely", () => {
    const r = computeCurrentGrade(pointsCourse([item("a", "g", 10, 9), item("e", "g", 100, 0, { excused: true })]));
    expect(r.percent).toBe(90);
    expect(r.excusedCount).toBe(1);
  });

  it("ignores work the LMS omits from the final grade", () => {
    const r = computeCurrentGrade(pointsCourse([item("a", "g", 10, 9), item("o", "g", 100, 0, { omitFromFinal: true })]));
    expect(r.percent).toBe(90);
  });

  it("an all-excused course has no grade", () => {
    expect(computeCurrentGrade(pointsCourse([item("e", "g", 10, null, { excused: true })])).percent).toBeNull();
  });
});

describe("dropped scores", () => {
  it("drops the lowest score in a group", () => {
    const g = [group("q", null, { dropLowest: 1 })];
    const r = computeCurrentGrade(pointsCourse([item("a", "q", 10, 5), item("b", "q", 10, 9), item("c", "q", 10, 8)], g));
    expect(r.percent).toBe(85); // (9+8)/20
    expect(r.droppedItemIds).toEqual(["a"]);
  });

  it("keeps the subset that maximises the group grade, not just the lowest percentage", () => {
    // 90/100, 1/2, 8/10 — keeping {90/100, 1/2} (89.2%) beats keeping {90/100, 8/10} (89.1%).
    const d = applyDrops(
      [
        { id: "big", earned: 90, possible: 100 },
        { id: "tiny", earned: 1, possible: 2 },
        { id: "mid", earned: 8, possible: 10 },
      ],
      1,
      0,
    );
    expect(d.dropped.map((x) => x.id)).toEqual(["mid"]);
  });

  it("never drops the only assignment", () => {
    const g = [group("q", null, { dropLowest: 3 })];
    const r = computeCurrentGrade(pointsCourse([item("a", "q", 10, 4)], g));
    expect(r.percent).toBe(40);
    expect(r.droppedItemIds).toEqual([]);
  });

  it("never drops all assignments", () => {
    const d = applyDrops([{ id: "a", earned: 1, possible: 10 }, { id: "b", earned: 2, possible: 10 }], 5, 0);
    expect(d.kept).toHaveLength(1);
    expect(d.kept[0]?.id).toBe("b");
  });

  it("respects never-drop assignments", () => {
    const d = applyDrops([{ id: "a", earned: 1, possible: 10 }, { id: "b", earned: 9, possible: 10 }, { id: "c", earned: 8, possible: 10 }], 1, 0, new Set(["a"]));
    expect(d.dropped.map((x) => x.id)).toEqual(["c"]);
  });

  it("drops the highest score when asked, and flags it as approximate", () => {
    const g = [group("q", null, { dropHighest: 1 })];
    const r = computeCurrentGrade(pointsCourse([item("a", "q", 10, 10), item("b", "q", 10, 6), item("c", "q", 10, 8)], g));
    expect(r.percent).toBe(70);
    expect(r.warnings.map((w) => w.code)).toContain("drop-highest-approx");
  });

  it("applies drops inside weighted groups", () => {
    const groups = [group("q", 40, { dropLowest: 1 }), group("t", 60)];
    const r = computeCurrentGrade(weightedCourse(groups, [item("q1", "q", 10, 0), item("q2", "q", 10, 10), item("t1", "t", 100, 80)]));
    expect(r.percent).toBe(88); // quiz 100% ×.4 + test 80% ×.6
  });

  it("explains active drops in the assumptions", () => {
    const g = [group("Quizzes", null, { dropLowest: 1 })];
    const r = computeCurrentGrade(pointsCourse([item("a", "Quizzes", 10, 1), item("b", "Quizzes", 10, 9)], g));
    expect(r.assumptions.join(" ")).toMatch(/Quizzes: lowest 1 score is dropped/);
  });
});

describe("extra credit and zero-point work", () => {
  it("counts extra-credit points in the numerator only", () => {
    const r = computeCurrentGrade(pointsCourse([item("a", "g", 50, 45), item("ec", "g", 5, 5, { extraCredit: true })]));
    expect(r.percent).toBe(100); // 50 / 50
  });

  it("can push a grade above 100%", () => {
    const r = computeCurrentGrade(pointsCourse([item("a", "g", 10, 10), item("ec", "g", 5, 4, { extraCredit: true })]));
    expect(r.percent).toBe(140);
  });

  it("treats a scored zero-point assignment as extra credit", () => {
    const r = computeCurrentGrade(pointsCourse([item("a", "g", 10, 9), item("z", "g", 0, 1)]));
    expect(r.percent).toBe(100);
    expect(r.warnings.map((w) => w.code)).toContain("zero-point-items");
  });

  it("ignores a zero-point assignment scored zero", () => {
    const r = computeCurrentGrade(pointsCourse([item("a", "g", 10, 9), item("z", "g", 0, 0)]));
    expect(r.percent).toBe(90);
    expect(r.warnings.map((w) => w.code)).not.toContain("zero-point-items");
  });

  it("does not divide by zero when only extra credit exists", () => {
    const r = computeCurrentGrade(pointsCourse([item("ec", "g", 5, 5, { extraCredit: true })]));
    expect(r.percent).toBeNull();
    expect(r.warnings.map((w) => w.code)).toContain("extra-credit-only");
  });
});

describe("rounding", () => {
  it("rounds half up despite binary floating point", () => {
    expect(roundValue(89.995, 2)).toBe(90);
    expect(roundValue(1.005, 2)).toBe(1.01);
    expect(roundValue(2.675, 2)).toBe(2.68);
  });

  it("supports floor and unrounded modes", () => {
    expect(roundValue(89.999, 2, "floor")).toBe(89.99);
    expect(roundValue(89.999, 2, "none")).toBe(89.999);
    expect(roundValue(83.3333, 1)).toBe(83.3);
  });

  it("applies the letter scale to the ROUNDED percent (89.995 → 90.00 → A-)", () => {
    const r = computeCurrentGrade(pointsCourse([item("a", "g", 200, 179.99)]));
    expect(r.percent).toBe(90);
    expect(r.letter).toBe("A-");
  });

  it("honours decimals and rounding options", () => {
    const items = [item("a", "g", 3, 2)];
    expect(computeCurrentGrade(pointsCourse(items), { decimals: 0 }).percent).toBe(67);
    expect(computeCurrentGrade(pointsCourse(items), { decimals: 1, rounding: "floor" }).percent).toBe(66.6);
    expect(computeCurrentGrade(pointsCourse(items), { rounding: "none" }).percent).toBeCloseTo(66.6666667, 6);
  });

  it("uses a school-specific grading scale when provided", () => {
    const scale = [{ label: "Pass", min: 50 }, { label: "Fail", min: 0 }];
    expect(letterFor(49.99, scale)).toBe("Fail");
    expect(letterFor(50, scale)).toBe("Pass");
    expect(computeCurrentGrade(pointsCourse([item("a", "g", 10, 6)]), { scale }).letter).toBe("Pass");
  });

  it("handles fractional scores", () => {
    const r = computeCurrentGrade(pointsCourse([item("a", "g", 10, 8.5), item("b", "g", 15, 12.25)]));
    expect(r.percent).toBe(83); // 20.75 / 25
  });
});

describe("incomplete LMS data", () => {
  it("falls back to points with a critical warning when weights are missing", () => {
    const r = computeCurrentGrade(weightedCourse([group("a", null), group("b", null)], [item("x", "a", 10, 10), item("y", "b", 10, 5)]));
    expect(r.percent).toBe(75);
    expect(r.warnings.find((w) => w.code === "weights-missing")?.severity).toBe("critical");
    expect(r.confidence).toBe("low");
  });

  it("leaves out groups with no weight in a partially-weighted course", () => {
    const r = computeCurrentGrade(weightedCourse([group("a", 100), group("b", null)], [item("x", "a", 10, 10), item("y", "b", 10, 0)]));
    expect(r.percent).toBe(100);
    expect(r.warnings.map((w) => w.code)).toContain("weights-partial");
    expect(r.confidence).toBe("medium");
  });

  it("leaves out ungrouped work in weighted courses", () => {
    const r = computeCurrentGrade(weightedCourse([group("a", 100)], [item("x", "a", 10, 10), item("orphan", null, 10, 0)]));
    expect(r.percent).toBe(100);
    expect(r.warnings.map((w) => w.code)).toContain("ungrouped-items");
  });

  it("surfaces LMS-reported data gaps and lowers confidence", () => {
    const course = { ...pointsCourse([item("a", "g", 10, 10)]), dataFlags: ["groups-unavailable"] };
    const r = computeCurrentGrade(course);
    expect(r.confidence).toBe("low");
    expect(r.warnings.map((w) => w.code)).toContain("groups-unavailable");
  });

  it("explains unknown data flags instead of hiding them", () => {
    const r = computeCurrentGrade({ ...pointsCourse([item("a", "g", 10, 10)]), dataFlags: ["something-new"] });
    expect(r.warnings.some((w) => w.code === "something-new")).toBe(true);
  });

  it("reports high confidence only when nothing is questionable", () => {
    expect(computeCurrentGrade(pointsCourse([item("a", "g", 10, 10)])).confidence).toBe("high");
  });
});

describe("hypothetical scores", () => {
  it("includes overrides and counts them", () => {
    const course = pointsCourse([item("a", "g", 10, 10), item("b", "g", 10, null)]);
    const r = evaluate(course, {}, { overrides: { b: 5 } });
    expect(r.percent).toBe(75);
    expect(r.hypotheticalCount).toBe(1);
  });

  it("overrides recorded scores and missing status", () => {
    const course = pointsCourse([item("a", "g", 10, 10), item("m", "g", 10, null, { missing: true })]);
    expect(evaluate(course, {}, { overrides: { m: 10 } }).percent).toBe(100);
    expect(evaluate(course, {}, { overrides: { a: 0 } }).percent).toBe(0);
  });

  it("never lets an override revive work the LMS omits", () => {
    const course = pointsCourse([item("a", "g", 10, 10), item("o", "g", 10, null, { omitFromFinal: true })]);
    expect(evaluate(course, {}, { overrides: { o: 0 } }).percent).toBe(100);
  });
});

describe("official grade comparison", () => {
  const est = computeCurrentGrade(pointsCourse([item("a", "g", 100, 88)]));
  it("passes when close", () => expect(compareWithOfficial(est, 87.8)?.mismatch).toBe(false));
  it("flags large differences with an explanation", () => {
    const c = compareWithOfficial(est, 84);
    expect(c?.mismatch).toBe(true);
    expect(c?.message).toMatch(/Trust the official grade/);
  });
  it("returns null when either grade is missing", () => {
    expect(compareWithOfficial(est, null)).toBeNull();
    expect(compareWithOfficial(computeCurrentGrade(pointsCourse([])), 90)).toBeNull();
  });
});
