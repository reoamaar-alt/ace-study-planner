import { describe, expect, it } from "vitest";
import { applyDrops, computeCurrentGrade, requiredOnFinalExam, minimumToPass } from "@/lib/grades";
import { group, item, mulberry32, pointsCourse } from "./helpers";

describe("grade reliability regressions", () => {
  it("includes permanent extra credit when choosing which assignment to drop", () => {
    const course = pointsCourse([item("small", "g", 10, 5), item("large", "g", 100, 90), item("bonus", "g", 0, 10)], [group("g", null, { dropLowest: 1 })]);
    const result = computeCurrentGrade(course);
    expect(result.droppedItemIds).toEqual(["large"]);
    expect(result.percent).toBe(150);
  });

  it("matches exhaustive subset search for 500 seeded drop-lowest scenarios", () => {
    const random = mulberry32(20261225);
    let mismatches = 0;
    for (let sample = 0; sample < 500; sample++) {
      const n = 2 + Math.floor(random() * 7);
      const entries = Array.from({ length: n }, (_, i) => {
        const possible = 1 + Math.floor(random() * 100);
        return { id: String(i), possible, earned: Math.floor(random() * (possible + 1)) };
      });
      const bonus = Math.floor(random() * 41);
      const all = [...entries, { id: "bonus", possible: 0, earned: bonus }];
      const forced = new Set(random() < 0.5 ? ["0"] : []);
      const k = 1 + Math.floor(random() * (n - 1));
      let best = -Infinity;
      for (let mask = 0; mask < 2 ** n; mask++) {
        const kept = entries.filter((_, i) => mask & (1 << i));
        if (kept.length !== n - k || [...forced].some(id => !kept.some(e => e.id === id))) continue;
        best = Math.max(best, (bonus + kept.reduce((s, e) => s + e.earned, 0)) / kept.reduce((s, e) => s + e.possible, 0));
      }
      const result = applyDrops(all, k, 0, forced);
      const actual = result.kept.reduce((s, e) => s + e.earned, 0) / result.kept.reduce((s, e) => s + e.possible, 0);
      if (Math.abs(actual - best) > 1e-9) mismatches++;
    }
    expect(mismatches).toBe(0);
  });

  it("does not consider a rounded-up grade a secured final-exam target", () => {
    expect(requiredOnFinalExam({ currentPercent: 89.996, weightPercent: 0, target: 90 }).status).toBe("no-effect");
    expect(requiredOnFinalExam({ currentPercent: 80, weightPercent: 50, target: 90, maxExamPercent: 99.992 }).status).toBe("impossible");
  });

  it.each([NaN, Infinity, -1])("rejects invalid exam score caps (%s)", maxExamPercent => {
    expect(requiredOnFinalExam({ currentPercent: 85, weightPercent: 20, target: 87, maxExamPercent }).status).toBe("not-computable");
  });

  it("does not call a rounded-up completed course a secured passing grade", () => {
    const course = pointsCourse([item("a", "g", 100, 69.996)]);
    expect(minimumToPass(course, 70).status).toBe("impossible");
  });
});
