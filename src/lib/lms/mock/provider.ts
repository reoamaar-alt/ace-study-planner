import { evaluate } from "@/lib/grades";
import { inferKind } from "../kind";
import { toGradeCourse } from "../grade-adapter";
import type {
  Assignment,
  AssignmentGroup,
  Course,
  CourseModule,
  LMSProvider,
  ModuleItemType,
  StudentProfile,
  Submission,
  SyllabusContent,
} from "../types";
import { PERSONAS, type FxAssignment, type FxCourse, type PersonaId } from "./fixtures";

const DAY = 86_400_000;

const MODULE_TYPES: Record<string, ModuleItemType> = {
  assignment: "assignment",
  quiz: "quiz",
  page: "page",
  file: "file",
  discussion: "discussion",
  "external-url": "external-url",
};

/**
 * Offline provider serving fictional sample data. It exercises the exact same interface, mappers,
 * sync and calculation code as a real LMS, so the whole app is testable without any credentials.
 * It is always labelled "sample data" in the UI and never pretends to be a real school.
 */
export class MockProvider implements LMSProvider {
  readonly id = "mock" as const;
  private readonly persona;
  private readonly today: number;

  constructor(personaId: PersonaId, now: Date = new Date()) {
    this.persona = PERSONAS[personaId];
    // Anchor to UTC midnight so "days from today" is stable within a run.
    this.today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  }

  private at(days: number, hour = 23, minute = 59): string {
    return new Date(this.today + days * DAY + hour * 3_600_000 + minute * 60_000).toISOString();
  }

  private course(id: string): FxCourse {
    const c = this.persona.courses.find((x) => x.id === id);
    if (!c) throw new Error(`Unknown mock course ${id}`);
    return c;
  }

  async authorize(): Promise<void> {
    // Nothing to authorize: sample data needs no credentials.
  }

  async getCurrentUser(): Promise<StudentProfile> {
    return { externalId: this.persona.studentId, displayName: this.persona.displayName, email: this.persona.email };
  }

  async getCourses(): Promise<Course[]> {
    return this.persona.courses.map((c) => {
      const base: Course = {
        externalId: c.id,
        name: c.name,
        code: c.code,
        term: c.term,
        startAt: this.at(c.startDays, 8, 0),
        endAt: this.at(c.endDays),
        scheme: c.scheme,
        weightsKnown: c.weightsKnown ?? true,
        official: null,
        gradingScale: null,
      };
      if (c.official === "hidden") return base;
      if (c.official === "computed") {
        // The "school" computes grades from graded work and counts missing work as 0.
        const r = evaluate(toGradeCourse(base, this.groups(c), this.assignments(c), this.submissions(c)));
        return { ...base, official: { currentScore: r.percent, currentGrade: r.letter, finalScore: null, finalGrade: null } };
      }
      return { ...base, official: { currentScore: c.official.score, currentGrade: c.official.grade, finalScore: null, finalGrade: null } };
    });
  }

  private groups(c: FxCourse): AssignmentGroup[] {
    return c.groups.map((g, i) => ({
      externalId: g.id,
      name: g.name,
      weight: c.scheme === "weighted" ? g.weight : null,
      dropLowest: g.dropLowest ?? 0,
      dropHighest: g.dropHighest ?? 0,
      neverDropExternalIds: [],
      position: i,
    }));
  }

  private moduleOf(c: FxCourse, assignmentId: string): string | null {
    return c.modules.find((m) => m.items.some(([, , id]) => id === assignmentId))?.id ?? null;
  }

  private assignments(c: FxCourse): Assignment[] {
    return c.assignments.map((a: FxAssignment) => ({
      externalId: a.id,
      courseExternalId: c.id,
      groupExternalId: a.g,
      name: a.name,
      kind: inferKind(a.name, a.types),
      descriptionHtml: a.html ?? null,
      dueAt: a.due === null ? null : this.at(a.due),
      pointsPossible: a.pts,
      extraCredit: a.ec ?? false,
      omitFromFinal: a.omit ?? false,
      submissionTypes: a.types ?? ["online_upload"],
      rubric: a.rubric
        ? a.rubric.map(([description, points, longDescription], i) => ({
            id: `${a.id}-r${i + 1}`,
            description,
            longDescription: longDescription ?? null,
            points,
            ratings: [
              { description: "Excellent", points },
              { description: "Proficient", points: Math.round(points * 0.8 * 10) / 10 },
              { description: "Developing", points: Math.round(points * 0.6 * 10) / 10 },
              { description: "Beginning", points: Math.round(points * 0.3 * 10) / 10 },
              { description: "No evidence", points: 0 },
            ],
          }))
        : null,
      externalUrl: null,
      moduleExternalId: this.moduleOf(c, a.id),
    }));
  }

  private submissions(c: FxCourse): Submission[] {
    return c.assignments.map((a) => {
      const graded = a.score !== undefined && a.score !== null;
      const gradedDay = a.due === null ? -1 : Math.min(a.due + 2, -1);
      return {
        assignmentExternalId: a.id,
        score: graded ? (a.score as number) : null,
        excused: a.excused ?? false,
        missing: a.missing ?? false,
        late: a.late ?? false,
        workflowState: a.excused ? "excused" : graded ? "graded" : a.submitted ? "submitted" : a.missing ? "unsubmitted" : "unsubmitted",
        gradedAt: graded ? this.at(gradedDay, 12, 0) : null,
        submittedAt: graded || a.submitted ? this.at((a.due ?? 0) - 1, 20, 0) : null,
      };
    });
  }

  async getAssignmentGroups(courseId: string) {
    return this.groups(this.course(courseId));
  }

  async getAssignments(courseId: string) {
    return this.assignments(this.course(courseId));
  }

  async getSubmissions(courseId: string) {
    return this.submissions(this.course(courseId));
  }

  async getModules(courseId: string): Promise<CourseModule[]> {
    return this.course(courseId).modules.map((m, i) => ({
      externalId: m.id,
      name: m.name,
      position: i,
      items: m.items.map(([title, type, assignmentId], j) => ({
        externalId: `${m.id}-${j}`,
        title,
        type: MODULE_TYPES[type] ?? "other",
        assignmentExternalId: assignmentId ?? null,
        url: null,
      })),
    }));
  }

  async getSyllabus(courseId: string): Promise<SyllabusContent | null> {
    const html = this.course(courseId).syllabus;
    return html ? { html } : null;
  }

  async revoke(): Promise<void> {
    // No remote credential exists for sample data.
  }
}
