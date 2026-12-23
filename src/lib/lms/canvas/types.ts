/**
 * The subset of Canvas LMS REST API response fields this app reads. These are PROVIDER-SPECIFIC and
 * never leave src/lib/lms/canvas: mappers.ts converts them to the normalized models in ../types.
 * Reference: https://canvas.instructure.com/doc/api/ (Courses, Assignments, Assignment Groups,
 * Submissions, Modules).
 */
export interface CanvasEnrollment {
  type?: string;
  enrollment_state?: string;
  computed_current_score?: number | null;
  computed_current_grade?: string | null;
  computed_final_score?: number | null;
  computed_final_grade?: string | null;
}

export interface CanvasCourse {
  id: number;
  name?: string | null;
  course_code?: string | null;
  workflow_state?: string;
  start_at?: string | null;
  end_at?: string | null;
  term?: { name?: string | null } | null;
  apply_assignment_group_weights?: boolean;
  hide_final_grades?: boolean;
  access_restricted_by_date?: boolean;
  enrollments?: CanvasEnrollment[];
  syllabus_body?: string | null;
}

export interface CanvasAssignmentGroup {
  id: number;
  name?: string | null;
  position?: number;
  group_weight?: number | null;
  rules?: { drop_lowest?: number; drop_highest?: number; never_drop?: number[] } | null;
}

export interface CanvasRubricCriterion {
  id?: string;
  description?: string | null;
  long_description?: string | null;
  points?: number | null;
  ratings?: { description?: string | null; points?: number | null }[];
}

export interface CanvasAssignment {
  id: number;
  name?: string | null;
  description?: string | null;
  due_at?: string | null;
  points_possible?: number | null;
  assignment_group_id?: number | null;
  grading_type?: string;
  omit_from_final_grade?: boolean;
  submission_types?: string[];
  rubric?: CanvasRubricCriterion[] | null;
  html_url?: string | null;
  published?: boolean;
  quiz_id?: number | null;
}

export interface CanvasSubmission {
  assignment_id: number;
  score?: number | null;
  excused?: boolean | null;
  missing?: boolean | null;
  late?: boolean | null;
  workflow_state?: string | null;
  graded_at?: string | null;
  submitted_at?: string | null;
}

export interface CanvasModuleItem {
  id: number;
  title?: string | null;
  type?: string;
  content_id?: number | null;
  html_url?: string | null;
}

export interface CanvasModule {
  id: number;
  name?: string | null;
  position?: number;
  items?: CanvasModuleItem[];
}

export interface CanvasProfile {
  id: number;
  name?: string | null;
  primary_email?: string | null;
}
