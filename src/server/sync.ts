import "server-only";
import { Prisma, type AssessmentKind } from "@/generated/prisma/client";
import { sanitizeLmsHtml } from "@/lib/sanitize";
import type { Assignment, AssignmentGroup, Course, CourseModule, Submission, SyllabusContent, LMSProvider } from "@/lib/lms/types";
import { ProviderAuthError, ProviderNotAvailableError, ProviderRateLimitError, ProviderUnavailableError } from "@/lib/lms/types";
import { prisma } from "./db";
import { createProvider, type FactoryDeps } from "./lms/factory";

/**
 * Sync = pull from the provider, normalize, sanitize, and store the MINIMUM needed:
 * course/group/assignment summaries, the student's own scores, module and page TITLES, sanitized
 * instructions and syllabus (size-capped). No files, submission content, comments or other students.
 */

const MIN_SECONDS_BETWEEN_SYNCS = 60;
const DESCRIPTION_LIMIT = 20_000;
const SYLLABUS_LIMIT = 40_000;

export type SyncResult =
  | { ok: true; courses: number; assignments: number }
  | { ok: false; reason: "too-soon" | "not-found" | "failed"; message: string };

export function describeSyncError(e: unknown): { status: "NEEDS_REAUTH" | "ERROR"; message: string } {
  if (e instanceof ProviderAuthError)
    return { status: "NEEDS_REAUTH", message: "Your school system needs you to sign in again. Reconnect to keep your grades up to date." };
  if (e instanceof ProviderRateLimitError) return { status: "ERROR", message: e.message };
  if (e instanceof ProviderUnavailableError) return { status: "ERROR", message: e.message };
  if (e instanceof ProviderNotAvailableError) return { status: "ERROR", message: "This school system isn't supported yet." };
  return { status: "ERROR", message: "Something went wrong while syncing. Your previously synced data was not changed." };
}

/** Prisma's JSON input type rejects interface-typed values (no index signature); these are plain JSON. */
const asJson = (v: unknown) => v as Prisma.InputJsonValue;

const KIND: Record<Assignment["kind"], AssessmentKind> = {
  homework: "HOMEWORK",
  quiz: "QUIZ",
  test: "TEST",
  "final-exam": "FINAL_EXAM",
  project: "PROJECT",
  discussion: "DISCUSSION",
  other: "OTHER",
};

interface CourseBundle {
  course: Course;
  groups: AssignmentGroup[];
  assignments: Assignment[];
  submissions: Submission[];
  modules: CourseModule[];
  syllabus: SyllabusContent | null;
}

async function fetchBundle(provider: LMSProvider, course: Course): Promise<CourseBundle> {
  const id = course.externalId;
  const [groups, assignments, submissions, modules, syllabus] = await Promise.all([
    provider.getAssignmentGroups(id),
    provider.getAssignments(id),
    provider.getSubmissions(id),
    provider.getModules(id),
    provider.getSyllabus(id),
  ]);
  return { course, groups, assignments, submissions, modules, syllabus };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i] as T);
      }
    }),
  );
  return out;
}

async function persistCourse(userId: string, connectionId: string, b: CourseBundle, now: Date): Promise<void> {
  const c = b.course;
  const subs = new Map(b.submissions.map((s) => [s.assignmentExternalId, s]));
  await prisma.$transaction(
    async (tx) => {
      const data = {
        name: c.name.slice(0, 200),
        code: c.code,
        term: c.term,
        startAt: c.startAt ? new Date(c.startAt) : null,
        endAt: c.endAt ? new Date(c.endAt) : null,
        scheme: c.scheme === "weighted" ? ("WEIGHTED" as const) : ("POINTS" as const),
        weightsKnown: c.weightsKnown,
        officialCurrentScore: c.official?.currentScore ?? null,
        officialCurrentGrade: c.official?.currentGrade ?? null,
        officialFinalScore: c.official?.finalScore ?? null,
        officialFinalGrade: c.official?.finalGrade ?? null,
        gradingScale: c.gradingScale ? asJson(c.gradingScale) : Prisma.DbNull,
        syllabusHtml: b.syllabus ? sanitizeLmsHtml(b.syllabus.html, SYLLABUS_LIMIT) || null : null,
        syncedAt: now,
      };
      const course = await tx.course.upsert({
        where: { connectionId_externalId: { connectionId, externalId: c.externalId } },
        create: { userId, connectionId, externalId: c.externalId, ...data },
        update: data,
      });

      // Groups
      const groupIds = new Map<string, string>();
      for (const g of b.groups) {
        const gd = {
          name: g.name.slice(0, 120),
          weight: g.weight,
          dropLowest: g.dropLowest,
          dropHighest: g.dropHighest,
          neverDropExternalIds: g.neverDropExternalIds,
          position: g.position,
        };
        const row = await tx.assignmentGroup.upsert({
          where: { courseId_externalId: { courseId: course.id, externalId: g.externalId } },
          create: { userId, courseId: course.id, externalId: g.externalId, ...gd },
          update: gd,
        });
        groupIds.set(g.externalId, row.id);
      }
      await tx.assignmentGroup.deleteMany({ where: { courseId: course.id, userId, externalId: { notIn: b.groups.map((g) => g.externalId) } } });

      // Assignments (with the student's own submission summary)
      for (const a of b.assignments) {
        const s = subs.get(a.externalId);
        const ad = {
          groupId: a.groupExternalId ? (groupIds.get(a.groupExternalId) ?? null) : null,
          name: a.name.slice(0, 200),
          kind: KIND[a.kind],
          descriptionHtml: a.descriptionHtml ? sanitizeLmsHtml(a.descriptionHtml, DESCRIPTION_LIMIT) || null : null,
          dueAt: a.dueAt ? new Date(a.dueAt) : null,
          pointsPossible: a.pointsPossible,
          extraCredit: a.extraCredit,
          omitFromFinal: a.omitFromFinal,
          submissionTypes: a.submissionTypes,
          rubric: a.rubric ? asJson(a.rubric) : Prisma.DbNull,
          externalUrl: a.externalUrl,
          moduleExternalId: a.moduleExternalId ?? null,
          score: s?.score ?? null,
          excused: s?.excused ?? false,
          missing: s?.missing ?? false,
          late: s?.late ?? false,
          workflowState: s?.workflowState ?? null,
          gradedAt: s?.gradedAt ? new Date(s.gradedAt) : null,
          submittedAt: s?.submittedAt ? new Date(s.submittedAt) : null,
        };
        await tx.assignment.upsert({
          where: { courseId_externalId: { courseId: course.id, externalId: a.externalId } },
          create: { userId, courseId: course.id, externalId: a.externalId, ...ad },
          update: ad,
        });
      }
      await tx.assignment.deleteMany({ where: { courseId: course.id, userId, externalId: { notIn: b.assignments.map((a) => a.externalId) } } });

      // Modules: titles only
      await tx.courseModule.deleteMany({ where: { courseId: course.id, userId } });
      if (b.modules.length > 0) {
        await tx.courseModule.createMany({
          data: b.modules.map((m) => ({
            userId,
            courseId: course.id,
            externalId: m.externalId,
            name: m.name.slice(0, 200),
            position: m.position,
            items: m.items.map((i) => ({ externalId: i.externalId, title: i.title.slice(0, 200), type: i.type, assignmentExternalId: i.assignmentExternalId ?? null, url: i.url ?? null })),
          })),
        });
      }

      // Official grade history: at most one snapshot per ~day unless the score changed
      const official = c.official?.currentScore;
      if (typeof official === "number") {
        const last = await tx.officialGradeSnapshot.findFirst({ where: { courseId: course.id, userId }, orderBy: { capturedAt: "desc" } });
        if (!last || last.score !== official || now.getTime() - last.capturedAt.getTime() > 20 * 3_600_000) {
          await tx.officialGradeSnapshot.create({ data: { userId, courseId: course.id, score: official, capturedAt: now } });
        }
      }
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
}

export async function syncConnection(userId: string, connectionId: string, opts: FactoryDeps & { force?: boolean } = {}): Promise<SyncResult> {
  const conn = await prisma.providerConnection.findFirst({ where: { id: connectionId, userId } });
  if (!conn) return { ok: false, reason: "not-found", message: "That connection no longer exists." };
  const now = opts.now ?? new Date();

  if (!opts.force && conn.lastSyncAt && (now.getTime() - conn.lastSyncAt.getTime()) / 1000 < MIN_SECONDS_BETWEEN_SYNCS) {
    return { ok: false, reason: "too-soon", message: "Synced a moment ago. Give it a minute before refreshing again." };
  }

  try {
    const provider = createProvider(conn, opts);
    await provider.authorize();
    const courses = await provider.getCourses();
    const bundles = await mapLimit(courses, 3, (c) => fetchBundle(provider, c));
    for (const b of bundles) await persistCourse(userId, conn.id, b, now);
    // Courses that disappeared upstream (dropped/concluded) are removed locally too.
    await prisma.course.deleteMany({ where: { userId, connectionId: conn.id, externalId: { notIn: courses.map((c) => c.externalId) } } });
    await prisma.providerConnection.updateMany({ where: { id: conn.id, userId }, data: { lastSyncAt: now, lastSyncError: null, status: "ACTIVE" } });
    return { ok: true, courses: bundles.length, assignments: bundles.reduce((n, b) => n + b.assignments.length, 0) };
  } catch (e) {
    const { status, message } = describeSyncError(e);
    // Log the error TYPE and message only (provider errors never include credentials).
    console.error(`[sync] connection ${conn.id} failed: ${e instanceof Error ? `${e.name}: ${e.message}` : "unknown error"}`);
    await prisma.providerConnection.updateMany({ where: { id: conn.id, userId }, data: { status, lastSyncError: message } });
    return { ok: false, reason: "failed", message };
  }
}
