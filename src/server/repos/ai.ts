import "server-only";
import type { AICitation } from "@/lib/ai/types";
import { prisma } from "../db";

/** AI chat persistence. RULE (same as every other repo): every query is scoped by `userId`. */

export type ConversationScope = "GLOBAL" | "COURSE" | "ASSIGNMENT";

export async function listConversations(userId: string, limit = 30) {
  return prisma.aIConversation.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    take: limit,
    select: { id: true, scope: true, courseId: true, assignmentId: true, title: true, updatedAt: true, course: { select: { name: true } }, assignment: { select: { name: true } } },
  });
}

const CONVERSATION_INCLUDE = { messages: { orderBy: { createdAt: "asc" as const }, include: { citations: true } } };

export async function getConversation(userId: string, id: string) {
  return prisma.aIConversation.findFirst({ where: { id, userId }, include: CONVERSATION_INCLUDE });
}

/** Finds (or creates) the one conversation for a given scope, so re-opening "Ask Ace" on the same assignment continues the same thread. Always returns the same shape as getConversation (a freshly created conversation simply has an empty messages array). */
export async function getOrCreateConversation(userId: string, scope: ConversationScope, courseId: string | null, assignmentId: string | null) {
  const existing = await prisma.aIConversation.findFirst({
    where: { userId, scope, courseId, assignmentId },
    orderBy: { updatedAt: "desc" },
    include: CONVERSATION_INCLUDE,
  });
  if (existing) return existing;
  return prisma.aIConversation.create({ data: { userId, scope, courseId, assignmentId }, include: CONVERSATION_INCLUDE });
}

export async function touchConversation(id: string, userId: string, title?: string): Promise<void> {
  await prisma.aIConversation.updateMany({ where: { id, userId }, data: { updatedAt: new Date(), ...(title ? { title } : {}) } });
}

export async function appendMessage(
  userId: string,
  conversationId: string,
  msg: { role: "SYSTEM" | "USER" | "ASSISTANT"; content: string; provider?: "MOCK" | "ANTHROPIC"; guidedRedirect?: boolean; citations?: AICitation[] },
) {
  return prisma.aIMessage.create({
    data: {
      userId,
      conversationId,
      role: msg.role,
      content: msg.content,
      provider: msg.provider,
      guidedRedirect: msg.guidedRedirect ?? false,
      citations: msg.citations && msg.citations.length > 0 ? { create: msg.citations.map((c) => ({ userId, kind: c.kind, label: c.label, sourceId: c.sourceId })) } : undefined,
    },
    include: { citations: true },
  });
}

export async function deleteConversation(userId: string, id: string): Promise<boolean> {
  const r = await prisma.aIConversation.deleteMany({ where: { id, userId } });
  return r.count === 1;
}

export async function deleteAllConversations(userId: string): Promise<number> {
  const r = await prisma.aIConversation.deleteMany({ where: { userId } });
  return r.count;
}

export async function recordUsage(userId: string, provider: "MOCK" | "ANTHROPIC", feature: "chat" | "quiz" | "flashcards", inputTokens: number, outputTokens: number, estimatedCostUsd = 0) {
  await prisma.aIUsage.create({ data: { userId, provider, feature, inputTokens, outputTokens, estimatedCostUsd } });
}

export async function usageSummary(userId: string, sinceDays = 30) {
  const since = new Date(Date.now() - sinceDays * 86_400_000);
  const rows = await prisma.aIUsage.groupBy({ by: ["provider", "feature"], where: { userId, createdAt: { gte: since } }, _sum: { inputTokens: true, outputTokens: true, estimatedCostUsd: true }, _count: true });
  return rows.map((r) => ({ provider: r.provider, feature: r.feature, calls: r._count, inputTokens: r._sum.inputTokens ?? 0, outputTokens: r._sum.outputTokens ?? 0, estimatedCostUsd: r._sum.estimatedCostUsd ?? 0 }));
}
