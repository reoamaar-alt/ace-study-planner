import { describe, expect, it } from "vitest";
import { buildProjection, evaluate, gradeBounds, maxPossibleGrade, minPossibleGrade, rankImpact, requiredAverageForTarget, requiredScoreForTarget } from "@/lib/grades";
import { group, item, pointsCourse, weightedCourse } from "./helpers";

describe("projection with non-monotonic drop rules", () => {
  // The group keeps the highest ratio, yet exchanging a 1-point item for a
  // 100-point item changes the points-weight of that group in the entire course.
  const points = pointsCourse([
    item("small", "a", 1, 0.9), item("open", "a", 100, null),
    item("other", "b", 100, 100),
  ], [group("a", null, { dropLowest: 1 }), group("b", null)]);
  // With bonus points, dropping the highest percentage from unequal-capacity
  // assignments has a downward discontinuity when the retained item changes.
  const weighted = weightedCourse([group("a", 100, { dropHighest: 1 })], [
    item("graded", "a", 100, 50), item("open", "a", 10, null),
    item("bonus", "a", 0, 10),
  ]);

  it("does not say a points-course target is secured when a higher score can reduce the grade", () => {
    expect(evaluate(points, {}, { overrides: { open: 0 } }).rawPercent).toBeCloseTo(100.9 / 101 * 100);
    expect(evaluate(points, {}, { overrides: { open: 91 } }).rawPercent).toBe(95.5);
    const result = requiredScoreForTarget(points, "open", 99.5, { baseline: "exclude" });
    expect(result.status).toBe("not-computable");
    expect(result.requiredScore).toBeNull();
    expect(result.warnings[0]?.code).toBe("non-monotonic-drops");
  });

  it("does not assert an unreachable target from only the zero and full endpoints", () => {
    expect(evaluate(weighted, {}, { overrides: { open: 4 } }).rawPercent).toBe(140);
    expect(evaluate(weighted, {}, { overrides: { open: 10 } }).rawPercent).toBe(60);
    expect(requiredScoreForTarget(weighted, "open", 120).status).toBe("not-computable");
    expect(requiredAverageForTarget(weighted, ["open"], 120).status).toBe("not-computable");
  });

  it("does not label endpoints as extrema or rank a misleading impact", () => {
    expect(gradeBounds(points).endpointsAreBounds).toBe(false);
    expect(gradeBounds(weighted).endpointsAreBounds).toBe(false);
    expect(maxPossibleGrade(weighted).percent).toBeNull();
    expect(maxPossibleGrade(weighted).result).toBeNull();
    expect(minPossibleGrade(weighted).percent).toBeNull();
    expect(minPossibleGrade(weighted).result).toBeNull();
    expect(rankImpact(weighted)).toEqual([]);
    const projection = buildProjection(weighted, { now: 1_900_000_000_000, baseline: 40 });
    expect(projection.at(-1)?.expected).toBe(140);
    expect(projection.at(-1)?.range).toBeUndefined();
  });

  it("still computes equal-point drop rules and weighted drop-lowest with unequal points", () => {
    const equal = pointsCourse([item("a", "g", 10, 8), item("open", "g", 10, null)], [group("g", null, { dropLowest: 1 })]);
    expect(requiredScoreForTarget(equal, "open", 90).requiredScore).toBe(9);
    expect(gradeBounds(equal).endpointsAreBounds).toBe(true);
    const safeWeighted = weightedCourse([group("g", 100, { dropLowest: 1 })], [
      item("a", "g", 10, 8), item("open", "g", 100, null),
    ]);
    expect(requiredScoreForTarget(safeWeighted, "open", 90).requiredScore).toBe(90);
    expect(gradeBounds(safeWeighted).endpointsAreBounds).toBe(true);
  });

  it("checks the effective points fallback when group weights are missing", () => {
    const fallback = { ...points, scheme: "weighted" as const };
    expect(requiredScoreForTarget(fallback, "open", 99.5).status).toBe("not-computable");
  });

  it("does not block a solver for work in an unrelated group", () => {
    const c = { ...points, items: [...points.items, item("outside", "b", 10, null)] };
    expect(requiredScoreForTarget(c, "outside", 90, { baseline: "exclude" }).status).toBe("secured");
  });
});
