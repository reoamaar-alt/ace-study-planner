import {
  ProviderAuthError,
  type Assignment,
  type AssignmentGroup,
  type Course,
  type CourseModule,
  type LMSProvider,
  type StudentProfile,
  type Submission,
  type SyllabusContent,
} from "../types";
import { CanvasClient, CanvasForbiddenError, CanvasNotFoundError } from "./client";
import { mapAssignment, mapAssignmentGroup, mapCourse, mapModule, mapSubmission } from "./mappers";
import { refreshAccessToken, revokeToken, type TokenSet } from "./oauth";
import type {
  CanvasAssignment,
  CanvasAssignmentGroup,
  CanvasCourse,
  CanvasModule,
  CanvasProfile,
  CanvasSubmission,
} from "./types";

export interface CanvasProviderOptions {
  baseUrl: string;
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: Date | null;
  clientId?: string;
  clientSecret?: string;
  /** Persist refreshed tokens (the caller re-encrypts them). */
  onTokens?: (t: TokenSet) => Promise<void>;
  fetchImpl?: typeof fetch;
}

const SKEW_MS = 60_000;

/** Real Canvas integration. Read-only. Network behaviour lives in CanvasClient; shaping in mappers. */
export class CanvasProvider implements LMSProvider {
  readonly id = "canvas" as const;
  private accessToken: string;
  private refreshToken: string | null;
  private expiresAt: Date | null;
  private readonly client: CanvasClient;
  private readonly host: string;
  private courseCache: CanvasCourse[] | null = null;
  private assignmentCache = new Map<string, CanvasAssignment[]>();
  private refreshing: Promise<string> | null = null;

  constructor(private readonly opts: CanvasProviderOptions) {
    this.accessToken = opts.accessToken;
    this.refreshToken = opts.refreshToken ?? null;
    this.expiresAt = opts.expiresAt ?? null;
    this.host = new URL(opts.baseUrl).host;
    this.client = new CanvasClient({
      baseUrl: opts.baseUrl,
      getAccessToken: () => this.accessToken,
      refresh: () => this.refresh(),
      fetchImpl: opts.fetchImpl,
    });
  }

  private refresh(): Promise<string> {
    // Share one in-flight refresh between concurrent requests.
    this.refreshing ??= (async () => {
      try {
        if (!this.refreshToken || !this.opts.clientId || !this.opts.clientSecret) throw new ProviderAuthError();
        const t = await refreshAccessToken({
          baseUrl: this.opts.baseUrl,
          clientId: this.opts.clientId,
          clientSecret: this.opts.clientSecret,
          refreshToken: this.refreshToken,
          fetchImpl: this.opts.fetchImpl,
        });
        this.accessToken = t.accessToken;
        this.refreshToken = t.refreshToken ?? this.refreshToken;
        this.expiresAt = t.expiresAt ?? null;
        await this.opts.onTokens?.(t);
        return this.accessToken;
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }

  async authorize(): Promise<void> {
    if (this.expiresAt && this.expiresAt.getTime() - Date.now() < SKEW_MS) await this.refresh();
  }

  async getCurrentUser(): Promise<StudentProfile> {
    const p = await this.client.get<CanvasProfile>("/api/v1/users/self/profile");
    return { externalId: String(p.id), displayName: (p.name ?? "Student").slice(0, 100), email: null };
  }

  private async rawCourses(): Promise<CanvasCourse[]> {
    this.courseCache ??= await this.client.list<CanvasCourse>("/api/v1/courses", {
      enrollment_type: "student",
      enrollment_state: "active",
      include: ["total_scores", "term", "syllabus_body"],
    });
    return this.courseCache;
  }

  async getCourses(): Promise<Course[]> {
    return (await this.rawCourses())
      .filter((c) => c.workflow_state !== "completed" && c.access_restricted_by_date !== true)
      .map(mapCourse);
  }

  async getAssignmentGroups(courseId: string): Promise<AssignmentGroup[]> {
    const weighted = (await this.rawCourses()).find((c) => String(c.id) === courseId)?.apply_assignment_group_weights === true;
    try {
      const groups = await this.client.list<CanvasAssignmentGroup>(`/api/v1/courses/${encodeURIComponent(courseId)}/assignment_groups`);
      return groups.map((g, i) => mapAssignmentGroup(g, weighted, i));
    } catch (e) {
      // Groups hidden or unavailable: return none so the engine surfaces "groups-unavailable" instead of guessing.
      if (e instanceof CanvasForbiddenError || e instanceof CanvasNotFoundError) return [];
      throw e;
    }
  }

  private async rawAssignments(courseId: string): Promise<CanvasAssignment[]> {
    let cached = this.assignmentCache.get(courseId);
    if (!cached) {
      cached = await this.client.list<CanvasAssignment>(`/api/v1/courses/${encodeURIComponent(courseId)}/assignments`);
      this.assignmentCache.set(courseId, cached);
    }
    return cached;
  }

  async getAssignments(courseId: string): Promise<Assignment[]> {
    const [raw, modules] = await Promise.all([this.rawAssignments(courseId), this.rawModules(courseId)]);
    const quizToAssignment = quizMap(raw);
    const moduleOf = new Map<string, string>();
    for (const m of modules) {
      for (const it of m.items ?? []) {
        const aId = it.type === "Assignment" ? it.content_id : it.type === "Quiz" && it.content_id != null ? quizToAssignment.get(it.content_id) : null;
        if (aId != null && !moduleOf.has(String(aId))) moduleOf.set(String(aId), String(m.id));
      }
    }
    return raw.flatMap((a) => {
      const mapped = mapAssignment(a, courseId, this.host, (id) => moduleOf.get(id) ?? null);
      return mapped ? [mapped] : [];
    });
  }

  async getSubmissions(courseId: string): Promise<Submission[]> {
    const subs = await this.client.list<CanvasSubmission>(`/api/v1/courses/${encodeURIComponent(courseId)}/students/submissions`, {
      student_ids: ["self"],
    });
    return subs.map(mapSubmission);
  }

  private moduleCache = new Map<string, CanvasModule[]>();
  private async rawModules(courseId: string): Promise<CanvasModule[]> {
    let cached = this.moduleCache.get(courseId);
    if (!cached) {
      try {
        cached = await this.client.list<CanvasModule>(`/api/v1/courses/${encodeURIComponent(courseId)}/modules`, { include: ["items"] });
      } catch (e) {
        // Many teachers disable Modules; that's normal, not an error.
        if (e instanceof CanvasForbiddenError || e instanceof CanvasNotFoundError) cached = [];
        else throw e;
      }
      this.moduleCache.set(courseId, cached);
    }
    return cached;
  }

  async getModules(courseId: string): Promise<CourseModule[]> {
    const [modules, assignments] = await Promise.all([this.rawModules(courseId), this.rawAssignments(courseId)]);
    const q = quizMap(assignments);
    return modules.map((m, i) => mapModule(m, q, this.host, i));
  }

  async getSyllabus(courseId: string): Promise<SyllabusContent | null> {
    const body = (await this.rawCourses()).find((c) => String(c.id) === courseId)?.syllabus_body;
    return body ? { html: body } : null;
  }

  async revoke(): Promise<void> {
    await revokeToken({ baseUrl: this.opts.baseUrl, accessToken: this.accessToken, fetchImpl: this.opts.fetchImpl });
  }
}

function quizMap(assignments: CanvasAssignment[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const a of assignments) if (a.quiz_id != null) m.set(a.quiz_id, a.id);
  return m;
}
