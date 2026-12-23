import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "../db";

/**
 * Course/assignment reads. RULE: every function takes `userId` and puts it in the `where` clause.
 * Nothing here can return another student's rows, even if a caller passes a guessed id.
 */

const withWork = {
  groups: { orderBy: { position: "asc" } },
  assignments: { orderBy: [{ dueAt: "asc" }, { name: "asc" }] },
} satisfies Prisma.CourseInclude;

export type CourseWithWork = Prisma.CourseGetPayload<{ include: typeof withWork }>;

export async function listCourses(userId: string): Promise<CourseWithWork[]> {
  return prisma.course.findMany({
    where: { userId },
    include: withWork,
    orderBy: [{ name: "asc" }],
  });
}

const withModules = { ...withWork, modules: { orderBy: { position: "asc" } } } satisfies Prisma.CourseInclude;
export type CourseDetail = Prisma.CourseGetPayload<{ include: typeof withModules }>;

export async function getCourse(userId: string, courseId: string): Promise<CourseDetail | null> {
  return prisma.course.findFirst({ where: { id: courseId, userId }, include: withModules });
}

export async function getAssignment(userId: string, courseId: string, assignmentId: string) {
  return prisma.assignment.findFirst({ where: { id: assignmentId, courseId, userId } });
}

export async function setCourseTarget(userId: string, courseId: string, targetPercent: number | null): Promise<boolean> {
  const r = await prisma.course.updateMany({ where: { id: courseId, userId }, data: { targetPercent } });
  return r.count === 1;
}

export async function listOfficialSnapshots(userId: string, courseId: string) {
  return prisma.officialGradeSnapshot.findMany({
    where: { userId, courseId },
    orderBy: { capturedAt: "asc" },
    select: { capturedAt: true, score: true },
    take: 400,
  });
}

/** Upcoming graded work across all of a student's courses. */
export async function listUpcomingAssignments(userId: string, from: Date, limit = 60) {
  return prisma.assignment.findMany({
    where: { userId, dueAt: { gte: from }, score: null, excused: false, omitFromFinal: false, pointsPossible: { gt: 0 } },
    orderBy: { dueAt: "asc" },
    take: limit,
    include: { course: { select: { id: true, name: true } } },
  });
}
