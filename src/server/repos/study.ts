import "server-only";
import { z } from "zod";
import { prisma } from "../db";

/** Scenarios and topic progress: user-authored data, always scoped by userId AND verified course ownership. */

export const scenarioInput = z.object({
  name: z.string().trim().min(1).max(60),
  targetPercent: z.number().min(0).max(150),
  assumedPercent: z.number().min(0).max(150).nullable(),
  finalExamWeight: z.number().min(0).max(100).nullable(),
  overrides: z.record(z.string().min(1).max(60), z.number().min(0).max(100_000)).refine((o) => Object.keys(o).length <= 200, "too many scores"),
});
export type ScenarioInput = z.infer<typeof scenarioInput>;

async function ownsCourse(userId: string, courseId: string): Promise<boolean> {
  return (await prisma.course.count({ where: { id: courseId, userId } })) === 1;
}

export async function listScenarios(userId: string, courseId: string) {
  return prisma.scenario.findMany({ where: { userId, courseId }, orderBy: { createdAt: "desc" }, take: 20 });
}

export async function saveScenario(userId: string, courseId: string, input: ScenarioInput) {
  if (!(await ownsCourse(userId, courseId))) return null;
  if ((await prisma.scenario.count({ where: { userId, courseId } })) >= 20) return null;
  return prisma.scenario.create({ data: { userId, courseId, ...input } });
}

export async function deleteScenario(userId: string, scenarioId: string): Promise<boolean> {
  const r = await prisma.scenario.deleteMany({ where: { id: scenarioId, userId } });
  return r.count === 1;
}

export async function listTopicProgress(userId: string, courseId: string) {
  return prisma.topicProgress.findMany({ where: { userId, courseId }, select: { conceptKey: true, status: true } });
}

/** `status: null` clears the mark. */
export async function setTopicStatus(userId: string, courseId: string, conceptKey: string, label: string, status: "UNDERSTOOD" | "REVIEW" | null): Promise<boolean> {
  if (!(await ownsCourse(userId, courseId))) return false;
  if (status === null) {
    await prisma.topicProgress.deleteMany({ where: { userId, courseId, conceptKey } });
    return true;
  }
  await prisma.topicProgress.upsert({
    where: { userId_courseId_conceptKey: { userId, courseId, conceptKey } },
    create: { userId, courseId, conceptKey, label: label.slice(0, 120), status },
    update: { status, label: label.slice(0, 120) },
  });
  return true;
}
