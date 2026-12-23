import { INFINITE_CAMPUS_NOTICE } from "./infinite-campus/provider";
import type { ProviderDescriptor } from "./types";

/**
 * Providers the connect screen can show. Adding one = add a descriptor here + an adapter that
 * implements LMSProvider + a case in src/server/lms/factory.ts. Nothing else changes.
 */
export const PROVIDERS: ProviderDescriptor[] = [
  {
    id: "canvas",
    name: "Canvas (Instructure)",
    status: "available",
    authMethod: "Official Canvas OAuth2 — you sign in on your school's own Canvas page. We never see your password.",
    summary: "Courses, assignments, your scores, groups and weights, modules and syllabus (read-only).",
    requirements: [
      "A Canvas Developer Key (client ID/secret) issued by the school or district's Canvas admin",
      "The key's redirect URI set to <APP_URL>/api/connect/canvas/callback",
      "Read-only scopes enabled (see docs/CANVAS_INTEGRATION.md)",
    ],
  },
  {
    id: "mock",
    name: "Sample school (demo data)",
    status: "available",
    authMethod: "No sign-in needed. Uses fictional data so you can explore every feature.",
    summary: "A made-up high-school student or college student with eight realistic courses.",
    requirements: [],
  },
  {
    id: "infinite-campus",
    name: "Infinite Campus",
    status: "coming-soon",
    authMethod: "Not available yet.",
    summary: INFINITE_CAMPUS_NOTICE,
    requirements: [
      "An officially supported, district-approved access method",
      "Written approval from the district / Infinite Campus for student-authorized read access",
    ],
  },
];

export const PLANNED_PROVIDERS = ["Google Classroom", "Schoology", "Blackboard", "PowerSchool"] as const;

export function getDescriptor(id: string): ProviderDescriptor | undefined {
  return PROVIDERS.find((p) => p.id === id);
}
