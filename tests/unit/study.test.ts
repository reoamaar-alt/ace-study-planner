import { describe, expect, it } from "vitest";
import { MockProvider } from "@/lib/lms/mock/provider";
import { analyzeAssignment, slugify, type StudyInput } from "@/lib/study/analyze";
import { ALLOWED_RESOURCE_HOSTS, buildResources, cleanQuery } from "@/lib/study/resources";
import { detectSubject } from "@/lib/study/lexicon";

async function inputFor(persona: "high-school" | "college", courseId: string, assignmentId: string): Promise<StudyInput> {
  const p = new MockProvider(persona);
  const course = (await p.getCourses()).find((c) => c.externalId === courseId)!;
  const assignments = await p.getAssignments(courseId);
  const subs = await p.getSubmissions(courseId);
  const a = assignments.find((x) => x.externalId === assignmentId)!;
  const modules = await p.getModules(courseId);
  const mod = modules.find((m) => m.externalId === a.moduleExternalId) ?? null;
  const pastWork = assignments.flatMap((x) => {
    const s = subs.find((y) => y.assignmentExternalId === x.externalId);
    return s?.score != null && x.pointsPossible > 0 ? [{ name: x.name, percent: (s.score / x.pointsPossible) * 100 }] : [];
  });
  return {
    assignment: { name: a.name, kind: a.kind, descriptionHtml: a.descriptionHtml, rubric: a.rubric, pointsPossible: a.pointsPossible },
    course: { name: course.name, code: course.code },
    module: mod && { name: mod.name, items: mod.items.map((i) => ({ title: i.title, type: i.type, url: i.url })) },
    syllabusHtml: (await p.getSyllabus(courseId))?.html ?? null,
    pastWork,
  };
}

describe("study analysis", () => {
  it("extracts STATED topics from a test's topic list and dedupes umbrella topics", async () => {
    const r = analyzeAssignment(await inputFor("high-school", "alg2", "t5"));
    const stated = r.concepts.filter((c) => c.origin === "stated").map((c) => c.label);
    expect(stated).toEqual(expect.arrayContaining(["Factoring quadratics", "The quadratic formula", "Completing the square", "Graphing parabolas"]));
    // The umbrella topic only appears because the TITLE names it, and says so.
    expect(r.concepts.find((c) => c.label === "Quadratic functions")?.evidence).toMatch(/title/);
    const formula = r.concepts.find((c) => c.label === "The quadratic formula");
    expect(formula?.evidence).toMatch(/Listed under “Topics on the test”/);
  });

  it("labels module-derived topics as INFERRED, with evidence", async () => {
    const r = analyzeAssignment(await inputFor("high-school", "alg2", "t5"));
    const inferred = r.concepts.filter((c) => c.origin === "inferred");
    expect(inferred.length).toBeGreaterThan(0);
    for (const c of inferred) {
      expect(["module", "course-page", "syllabus", "your-past-work"]).toContain(c.source);
      expect(c.evidence.length).toBeGreaterThan(10);
    }
    expect(inferred.some((c) => c.label === "Complex numbers" && c.source === "course-page")).toBe(true);
  });

  it("never marks a concept both stated and inferred, and keys are unique", async () => {
    const r = analyzeAssignment(await inputFor("high-school", "alg2", "t5"));
    const keys = r.concepts.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("uses the student's own weaker past work to point the final exam review", async () => {
    const r = analyzeAssignment(await inputFor("high-school", "alg2", "final"));
    const weak = r.concepts.find((c) => c.source === "your-past-work");
    expect(weak).toBeTruthy(); // Quiz 4 (60%) → exponents/logs
    expect(weak?.origin).toBe("inferred");
    expect(weak?.evidence).toMatch(/You scored 60%/);
    expect(r.syllabusReferences.join(" ")).toMatch(/final/i);
  });

  it("pulls syllabus topics for a final exam whose own instructions are generic", async () => {
    const r = analyzeAssignment(await inputFor("high-school", "alg2", "final"));
    expect(r.concepts.some((c) => c.source === "syllabus")).toBe(true);
  });

  it("separates requirements (what to submit) from concepts (what to understand)", async () => {
    const r = analyzeAssignment(await inputFor("high-school", "ush", "dbq"));
    expect(r.requirements.some((q) => q.source === "description" && /thesis/i.test(q.text))).toBe(true);
    expect(r.requirements.filter((q) => q.source === "rubric")).toHaveLength(5);
    expect(r.concepts.map((c) => c.label)).toEqual(expect.arrayContaining(["Writing a thesis statement", "Writing a document-based essay (DBQ)"]));
  });

  it("uses rubric text as a stated source", async () => {
    const r = analyzeAssignment(await inputFor("high-school", "bio", "lab3"));
    expect(r.concepts.some((c) => c.label === "Enzymes and activation energy" && c.origin === "stated")).toBe(true);
    expect(r.requirements.filter((q) => q.source === "rubric").length).toBeGreaterThan(2);
  });

  it("collects instructor-provided resources by title only", async () => {
    const r = analyzeAssignment(await inputFor("high-school", "alg2", "t5"));
    expect(r.instructorResources.map((x) => x.title)).toContain("Factoring quadratics");
    expect(r.instructorResources.every((x) => ["page", "file", "external-url"].includes(x.type))).toBe(true);
  });

  it("works with almost no information and says so by returning few concepts", () => {
    const r = analyzeAssignment({
      assignment: { name: "Worksheet 12", kind: "homework", descriptionHtml: null, rubric: null, pointsPossible: 10 },
      course: { name: "Study Hall" },
    });
    expect(r.concepts).toEqual([]);
    expect(r.requirements).toEqual([]);
  });

  it("always carries the integrity notice and produces no answer-like fields", async () => {
    const r = analyzeAssignment(await inputFor("college", "cs201", "cp3"));
    expect(r.notice).toMatch(/not answers/);
    expect(Object.keys(r).sort()).toEqual(["concepts", "instructorResources", "notice", "requirements", "subject", "syllabusReferences"]);
    for (const c of r.concepts) expect(Object.keys(c).sort()).toEqual(["evidence", "key", "label", "origin", "query", "source", "subject", "tip"]);
  });

  it("does not treat review/handout pages as topics", () => {
    const r = analyzeAssignment({
      assignment: { name: "Final", kind: "final-exam", descriptionHtml: "<p>Cumulative.</p>", rubric: null, pointsPossible: 100 },
      course: { name: "Algebra II" },
      module: { name: "Semester Review & Final", items: [{ title: "Review checklist by unit", type: "page" }, { title: "Formula sheet", type: "file" }] },
    });
    expect(r.concepts).toEqual([]);
  });

  it("sanitizes hostile description HTML before analysing it", () => {
    const r = analyzeAssignment({
      assignment: { name: "Reading", kind: "homework", descriptionHtml: '<script>alert(1)</script><h3>Topics</h3><ul><li>The Bill of Rights<img src=x onerror=alert(1)></li></ul>', rubric: null, pointsPossible: 10 },
      course: { name: "US History" },
    });
    expect(r.concepts.map((c) => c.label)).toContain("The Bill of Rights");
    expect(JSON.stringify(r)).not.toMatch(/alert|onerror|<script/i);
  });
});

describe("resource links", () => {
  it("only produce https links to allow-listed hosts", async () => {
    for (const [persona, course, a] of [["high-school", "alg2", "t5"], ["high-school", "ush", "dbq"], ["college", "cs201", "cp3"], ["high-school", "eng", "e2"]] as const) {
      const analysis = analyzeAssignment(await inputFor(persona, course, a));
      const links = buildResources(analysis.concepts, analysis.subject);
      expect(links.length).toBeGreaterThan(0);
      for (const l of links) {
        const u = new URL(l.url);
        expect(u.protocol).toBe("https:");
        expect(ALLOWED_RESOURCE_HOSTS).toContain(u.hostname);
        expect(l.why.length).toBeGreaterThan(20);
      }
    }
  });

  it("puts only the concept in the URL, never student data", async () => {
    const analysis = analyzeAssignment(await inputFor("high-school", "alg2", "t5"));
    const urls = buildResources(analysis.concepts, analysis.subject).map((l) => decodeURIComponent(l.url).toLowerCase());
    for (const u of urls) {
      expect(u).not.toMatch(/maya|rivera|jordan|@example|score|grade|88|82/);
    }
  });

  it("neutralizes odd characters and length in queries", () => {
    expect(cleanQuery("x<script>alert(1)</script>&foo=bar#hash")).not.toMatch(/[<>&#=]/);
    expect(cleanQuery("a".repeat(500)).length).toBeLessThanOrEqual(90);
  });

  it("picks subject-appropriate references", () => {
    const eng = buildResources([{ key: "k", label: "Thesis", query: "thesis", subject: "english", origin: "stated", source: "assignment", evidence: "", tip: "" }], "english");
    expect(eng.map((l) => l.provider)).toEqual(["youtube", "owl"]);
    const math = buildResources([{ key: "k", label: "Logs", query: "logs", subject: "math", origin: "stated", source: "assignment", evidence: "", tip: "" }], "math");
    expect(math.map((l) => l.provider)).toEqual(["youtube", "khan", "openstax"]);
  });
});

describe("helpers", () => {
  it("slugifies stably", () => {
    expect(slugify("The quadratic formula!")).toBe("the-quadratic-formula");
    expect(slugify("  Big-O & Analysis ")).toBe("big-o-analysis");
  });
  it("detects subjects from course names and codes", () => {
    expect(detectSubject("Algebra II", "MATH 301")).toBe("math");
    expect(detectSubject("US History (Period 3)")).toBe("history");
    expect(detectSubject("Data Structures", "CS 201")).toBe("cs");
    expect(detectSubject("Study Hall")).toBe("general");
  });
});
