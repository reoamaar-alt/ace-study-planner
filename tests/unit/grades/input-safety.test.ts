import { describe, expect, it } from "vitest";
import { evaluate, requiredAverageForTarget, requiredScoreForTarget, minimumToPass } from "@/lib/grades";
import { group, item, pointsCourse, weightedCourse, mulberry32 } from "./helpers";

describe("projection input safety", () => {
  it("never lets a what-if override revive an excused item", () => {
    const c = pointsCourse([item("done","g",10,9),item("excused","g",100,null,{excused:true})]);
    const r = evaluate(c,{}, {overrides:{excused:0}});
    expect(r.percent).toBe(90);
    expect(r.excusedCount).toBe(1);
    expect(requiredScoreForTarget(c,"excused",85,{overrides:{excused:0}}).status).toBe("not-computable");
  });
  it.each([NaN, Infinity, -Infinity])("rejects nonfinite targets (%s)", target => {
    const c = pointsCourse([item("done","g",10,8),item("open","g",10,null)]);
    expect(requiredScoreForTarget(c,"open",target).status).toBe("not-computable");
    expect(requiredAverageForTarget(c,["open"],target).status).toBe("not-computable");
    expect(minimumToPass(pointsCourse([item("done","g",10,8)]),target).status).toBe("not-computable");
  });
  it("caps per-assignment recommendations at the actual fractional point maximum", () => {
    const c = pointsCourse([item("fraction","g",0.125,null)]);
    const r = requiredAverageForTarget(c,["fraction"],100);
    expect(r.status).toBe("achievable");
    expect(r.perItem[0]?.requiredScore).toBe(0.125);
  });
  it("deduplicates assignment ids in a uniform average", () => {
    const c = pointsCourse([item("x","g",10,null),item("y","g",20,null)]);
    const result = requiredAverageForTarget(c,["x","x","y"],80);
    expect(result.itemIds).toEqual(["x","y"]);
    expect(result.perItem).toHaveLength(2);
  });
  it("matches a direct weighted-grade formula across 300 reproducible scenarios", () => {
    const rand=mulberry32(271828);
    for(let i=0;i<300;i++){
      const w=1+Math.floor(rand()*99);
      const a=1+Math.floor(rand()*100);
      const b=1+Math.floor(rand()*100);
      const aScore=Math.floor(rand()*(a+1));
      const bScore=Math.floor(rand()*(b+1));
      const missing=1+Math.floor(rand()*100);
      const c=weightedCourse([group("a",w),group("b",100-w)],[
        item("a","a",a,aScore),item("b","b",b,bScore),
        item("m","a",missing,null,{missing:true}),
        item("e","b",100,0,{excused:true}),
        item("p","b",100,null)
      ]);
      expect(evaluate(c).rawPercent).toBeCloseTo(w*aScore/(a+missing)+(100-w)*bScore/b,9);
      expect(evaluate(c,{missingPolicy:"ignore"}).rawPercent).toBeCloseTo(w*aScore/a+(100-w)*bScore/b,9);
    }
  });
});
