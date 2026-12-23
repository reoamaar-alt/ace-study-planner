/**
 * Normalized LMS models and the provider interface.
 *
 * Everything here is PROVIDER-NEUTRAL. Provider-specific payloads (Canvas JSON, etc.) live under
 * src/lib/lms/<provider>/ and are converted into these shapes by that provider's mappers, so the
 * grade engine, database and UI never see a vendor format. Adding Google Classroom, Schoology,
 * Blackboard, PowerSchool or Infinite Campus means writing one new adapter, not touching the app.
 *
 * Dates are ISO-8601 strings so every model is JSON-serializable.
 */

export type ProviderId = "canvas" | "mock" | "infinite-campus";

export interface ProviderDescriptor {
  id: ProviderId;
  name: string;
  /** "available" providers can be connected; "coming-soon" are shown disabled with an explanation. */
  status: "available" | "coming-soon";
  authMethod: string;
  summary: string;
  /** What must exist before this provider can go live (shown to admins/developers, not fabricated). */
  requirements: string[];
}

export interface StudentProfile {
  externalId: string;
  displayName: string;
  email?: string | null;
}

export interface GradeBand {
  label: string;
  min: number;
}

/** Grades exactly as the school system reports them. Never modified or recalculated. */
export interface OfficialGrade {
  currentScore: number | null;
  currentGrade: string | null;
  finalScore: number | null;
  finalGrade: string | null;
}

export interface Course {
  externalId: string;
  name: string;
  code: string | null;
  term: string | null;
  startAt: string | null;
  endAt: string | null;
  scheme: "points" | "weighted";
  /** False when the LMS did not expose group weights (calculations become low-confidence). */
  weightsKnown: boolean;
  official: OfficialGrade | null;
  gradingScale: GradeBand[] | null;
}

export interface AssignmentGroup {
  externalId: string;
  name: string;
  weight: number | null;
  dropLowest: number;
  dropHighest: number;
  neverDropExternalIds: string[];
  position: number;
}

export type AssessmentKind = "homework" | "quiz" | "test" | "final-exam" | "project" | "discussion" | "other";

export interface RubricCriterion {
  id: string;
  description: string;
  longDescription?: string | null;
  points: number;
  ratings: { description: string; points: number }[];
}

export interface Assignment {
  externalId: string;
  courseExternalId: string;
  groupExternalId: string | null;
  name: string;
  kind: AssessmentKind;
  /** Raw HTML from the LMS. UNTRUSTED: sanitized at ingest and again at render. */
  descriptionHtml: string | null;
  dueAt: string | null;
  pointsPossible: number;
  extraCredit: boolean;
  omitFromFinal: boolean;
  submissionTypes: string[];
  rubric: RubricCriterion[] | null;
  externalUrl: string | null;
  /** Module that links to this assignment, when the provider can tell. */
  moduleExternalId?: string | null;
}

/** The student's OWN submission summary. Never submission content, comments or other students' data. */
export interface Submission {
  assignmentExternalId: string;
  score: number | null;
  excused: boolean;
  missing: boolean;
  late: boolean;
  workflowState: string | null;
  gradedAt: string | null;
  submittedAt: string | null;
}

export type ModuleItemType = "assignment" | "quiz" | "page" | "file" | "discussion" | "external-url" | "subheader" | "other";

export interface ModuleItem {
  externalId: string;
  /** Title only. Page/file CONTENT is never fetched or stored. */
  title: string;
  type: ModuleItemType;
  assignmentExternalId?: string | null;
  url?: string | null;
}

export interface CourseModule {
  externalId: string;
  name: string;
  position: number;
  items: ModuleItem[];
}

export interface SyllabusContent {
  /** Raw HTML from the LMS. UNTRUSTED: sanitized at ingest and again at render. */
  html: string;
}

/** Credentials were rejected/expired/revoked: the student must re-authorize. */
export class ProviderAuthError extends Error {
  readonly kind = "auth" as const;
  constructor(message = "The school system rejected our access. Please reconnect.") {
    super(message);
    this.name = "ProviderAuthError";
  }
}

/** The school system is unreachable or returned an unexpected response. */
export class ProviderUnavailableError extends Error {
  readonly kind = "unavailable" as const;
  constructor(message = "The school system is not responding right now.") {
    super(message);
    this.name = "ProviderUnavailableError";
  }
}

export class ProviderRateLimitError extends Error {
  readonly kind = "rate-limit" as const;
  constructor(message = "The school system asked us to slow down. Try again in a minute.") {
    super(message);
    this.name = "ProviderRateLimitError";
  }
}

/** The provider exists as a placeholder; no supported integration is available yet. */
export class ProviderNotAvailableError extends Error {
  readonly kind = "not-available" as const;
  constructor(message: string) {
    super(message);
    this.name = "ProviderNotAvailableError";
  }
}

export interface LMSProvider {
  readonly id: ProviderId;
  /**
   * Makes sure credentials are usable (refreshing an expiring token if the provider supports it).
   * The interactive OAuth redirect happens in the web layer (see ProviderDescriptor / registry);
   * this method throws ProviderAuthError when the student must go through it again.
   */
  authorize(): Promise<void>;
  getCurrentUser(): Promise<StudentProfile>;
  getCourses(): Promise<Course[]>;
  getAssignmentGroups(courseId: string): Promise<AssignmentGroup[]>;
  getAssignments(courseId: string): Promise<Assignment[]>;
  getSubmissions(courseId: string): Promise<Submission[]>;
  getModules(courseId: string): Promise<CourseModule[]>;
  getSyllabus(courseId: string): Promise<SyllabusContent | null>;
  /** Revokes the credentials at the provider where an API exists (best effort). */
  revoke(): Promise<void>;
}
