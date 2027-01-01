import { describe, expect, it } from "vitest";
import { inspectManualPointsPair, parseManualNumber } from "@/lib/grades/manual-input";

describe("manual numeric input", () => {
  it.each([["0", 0], [" 33.3 ", 33.3], [".5", 0.5], ["120", 120], ["1.", 1]])("parses %s as %s", (input, expected) => {
    expect(parseManualNumber(input)).toBe(expected);
  });
  it.each(["", " ", "-10", "-0.01", "Infinity", "NaN", "0x10", "1e3", "abc", "1,000"])("does not parse %j as a manual grade", (input) => {
    expect(parseManualNumber(input)).toBeNull();
  });
  it("distinguishes a blank, ungraded row and a recorded zero", () => {
    expect(inspectManualPointsPair("", "")).toEqual({ kind: "empty" });
    expect(inspectManualPointsPair("", "100")).toEqual({ kind: "pending" });
    expect(inspectManualPointsPair("0", "100")).toEqual({ kind: "graded", score: 0, possible: 100 });
  });
  it.each([["-10", "100"], ["10", ""], ["0", "0"], ["", "-5"], ["abc", "100"], ["10", "NaN"]])("rejects malformed points pair %s/%s", (score, possible) => {
    expect(inspectManualPointsPair(score, possible)).toEqual({ kind: "invalid" });
  });
  it("allows extra-credit scores above points possible", () => {
    expect(inspectManualPointsPair("110", "100")).toEqual({ kind: "graded", score: 110, possible: 100 });
  });
});
