import {
  ProviderNotAvailableError,
  type Assignment,
  type AssignmentGroup,
  type Course,
  type CourseModule,
  type LMSProvider,
  type StudentProfile,
  type Submission,
  type SyllabusContent,
} from "../types";

export const INFINITE_CAMPUS_NOTICE =
  "Infinite Campus is set up district by district. We are not aware of a universal, public, student-authorized API, " +
  "so this provider is intentionally NOT implemented and asks for no credentials. It can only be built on an officially " +
  "supported access path approved by a district (for example a district-registered API application or a data-sharing agreement " +
  "with the district's Campus administrator). Never enter a school password into this app.";

/**
 * Placeholder adapter. Every method rejects so nothing can silently "work" against an unsupported system.
 * When an official access path exists, implement it here (mapping to the normalized models in ../types)
 * without changing any other part of the app. See docs/ROADMAP.md.
 */
export class InfiniteCampusProvider implements LMSProvider {
  readonly id = "infinite-campus" as const;

  private async unavailable(): Promise<never> {
    throw new ProviderNotAvailableError(INFINITE_CAMPUS_NOTICE);
  }

  authorize(): Promise<void> {
    return this.unavailable();
  }
  getCurrentUser(): Promise<StudentProfile> {
    return this.unavailable();
  }
  getCourses(): Promise<Course[]> {
    return this.unavailable();
  }
  getAssignmentGroups(): Promise<AssignmentGroup[]> {
    return this.unavailable();
  }
  getAssignments(): Promise<Assignment[]> {
    return this.unavailable();
  }
  getSubmissions(): Promise<Submission[]> {
    return this.unavailable();
  }
  getModules(): Promise<CourseModule[]> {
    return this.unavailable();
  }
  getSyllabus(): Promise<SyllabusContent | null> {
    return this.unavailable();
  }
  /** Nothing was ever granted, so there is nothing to revoke. */
  async revoke(): Promise<void> {}
}
