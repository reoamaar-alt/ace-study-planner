import type { GradeCourse, GradeGroup, GradeItem } from "@/lib/grades";

export function item(id: string, groupId: string | null, pointsPossible: number, score: number | null, extra: Partial<GradeItem> = {}): GradeItem {
  return { id, groupId, name: id, pointsPossible, score, ...extra };
}

export function group(id: string, weight: number | null, extra: Partial<GradeGroup> = {}): GradeGroup {
  return { id, name: id, weight, ...extra };
}

export function pointsCourse(items: GradeItem[], groups: GradeGroup[] = [group("g", null)]): GradeCourse {
  return { scheme: "points", groups, items };
}

export function weightedCourse(groups: GradeGroup[], items: GradeItem[]): GradeCourse {
  return { scheme: "weighted", groups, items };
}

/** Small deterministic PRNG so randomized tests are reproducible. */
export function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
