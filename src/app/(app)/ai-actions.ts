"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { assertSameOrigin } from "@/server/csrf";
import { sendChatMessage, type SendMessageResult } from "@/server/ai/chat";
import { deleteAllConversations, deleteConversation, getOrCreateConversation, type ConversationScope } from "@/server/repos/ai";
import { generateFlashcardsForUser, generateQuizForUser } from "@/server/ai/study-tools";
import {
  deleteFlashcardSet,
  deleteQuiz,
  getFlashcardSet,
  getQuizForTaking,
  listFlashcardSets,
  listQuizzes,
  recordQuizAttempt,
  reviewFlashcard,
} from "@/server/repos/study-tools";
import { prisma } from "@/server/db";

const idSchema = z.string().min(1).max(60);
const scopeSchema = z.enum(["GLOBAL", "COURSE", "ASSIGNMENT"]);
const difficultySchema = z.enum(["easy", "medium", "hard"]);

// ---- Chat -----------------------------------------------------------------------------------

export interface ChatContextInput {
  scope: ConversationScope;
  courseId?: string;
  assignmentId?: string;
}

/** Loads (or starts) the one conversation for this scope, with full message history for hydrating the panel. */
export async function loadAskAceConversationAction(input: ChatContextInput) {
  const user = await requireUser();
  const parsed = z.object({ scope: scopeSchema, courseId: idSchema.optional(), assignmentId: idSchema.optional() }).safeParse(input);
  if (!parsed.success) return null;
  const conv = await getOrCreateConversation(user.id, parsed.data.scope, parsed.data.courseId ?? null, parsed.data.assignmentId ?? null);
  return conv;
}

export async function sendAskAceMessageAction(input: ChatContextInput & { conversationId?: string; message: string }): Promise<SendMessageResult> {
  await assertSameOrigin();
  const user = await requireUser();
  const parsed = z
    .object({ scope: scopeSchema, courseId: idSchema.optional(), assignmentId: idSchema.optional(), conversationId: idSchema.optional(), message: z.string().min(1).max(8000) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "That message isn't valid." };
  return sendChatMessage(user, parsed.data);
}

export async function deleteAskAceConversationAction(conversationId: string): Promise<{ ok: boolean }> {
  await assertSameOrigin();
  const user = await requireUser();
  const id = idSchema.safeParse(conversationId);
  if (!id.success) return { ok: false };
  return { ok: await deleteConversation(user.id, id.data) };
}

/** Settings page: wipe every "Ask Ace" conversation. */
export async function deleteAllAiChatsAction(): Promise<void> {
  await assertSameOrigin();
  const user = await requireUser();
  await deleteAllConversations(user.id);
  revalidatePath("/", "layout");
  redirect("/settings?aiChatsDeleted=1");
}

// ---- Quizzes ----------------------------------------------------------------------------------

export async function generateQuizAction(courseId: string, assignmentId: string | undefined, difficulty: "easy" | "medium" | "hard"): Promise<{ ok: boolean; error?: string; id?: string }> {
  await assertSameOrigin();
  const user = await requireUser();
  const parsed = z.object({ courseId: idSchema, assignmentId: idSchema.optional(), difficulty: difficultySchema }).safeParse({ courseId, assignmentId, difficulty });
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const r = await generateQuizForUser(user, parsed.data);
  if (!r.ok || !r.data) return { ok: false, error: r.error ?? "Couldn't generate a quiz." };
  revalidatePath(`/courses/${courseId}`);
  return { ok: true, id: r.data.id };
}

export async function listQuizzesAction(courseId: string) {
  const user = await requireUser();
  const id = idSchema.safeParse(courseId);
  if (!id.success) return [];
  return listQuizzes(user.id, id.data);
}

export async function loadQuizForTakingAction(quizId: string) {
  const user = await requireUser();
  const id = idSchema.safeParse(quizId);
  if (!id.success) return null;
  return getQuizForTaking(user.id, id.data);
}

export async function submitQuizAttemptAction(quizId: string, answers: Record<string, string>) {
  await assertSameOrigin();
  const user = await requireUser();
  const parsed = z.object({ quizId: idSchema, answers: z.record(z.string(), z.string().max(1000)) }).safeParse({ quizId, answers });
  if (!parsed.success) return null;
  return recordQuizAttempt(user.id, parsed.data.quizId, parsed.data.answers);
}

export async function deleteQuizAction(quizId: string, courseId: string): Promise<{ ok: boolean }> {
  await assertSameOrigin();
  const user = await requireUser();
  const id = idSchema.safeParse(quizId);
  if (!id.success) return { ok: false };
  const ok = await deleteQuiz(user.id, id.data);
  revalidatePath(`/courses/${courseId}`);
  return { ok };
}

// ---- Flashcards -------------------------------------------------------------------------------

export async function generateFlashcardsAction(courseId: string, assignmentId: string | undefined, difficulty: "easy" | "medium" | "hard"): Promise<{ ok: boolean; error?: string; id?: string }> {
  await assertSameOrigin();
  const user = await requireUser();
  const parsed = z.object({ courseId: idSchema, assignmentId: idSchema.optional(), difficulty: difficultySchema }).safeParse({ courseId, assignmentId, difficulty });
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const r = await generateFlashcardsForUser(user, parsed.data);
  if (!r.ok || !r.data) return { ok: false, error: r.error ?? "Couldn't generate flashcards." };
  revalidatePath(`/courses/${courseId}`);
  return { ok: true, id: r.data.id };
}

export async function listFlashcardSetsAction(courseId: string) {
  const user = await requireUser();
  const id = idSchema.safeParse(courseId);
  if (!id.success) return [];
  return listFlashcardSets(user.id, id.data);
}

export async function loadFlashcardSetAction(setId: string) {
  const user = await requireUser();
  const id = idSchema.safeParse(setId);
  if (!id.success) return null;
  return getFlashcardSet(user.id, id.data);
}

export async function reviewFlashcardAction(cardId: string, state: "AGAIN" | "REVIEW" | "KNOW"): Promise<{ ok: boolean }> {
  await assertSameOrigin();
  const user = await requireUser();
  const parsed = z.object({ cardId: idSchema, state: z.enum(["AGAIN", "REVIEW", "KNOW"]) }).safeParse({ cardId, state });
  if (!parsed.success) return { ok: false };
  return { ok: await reviewFlashcard(user.id, parsed.data.cardId, parsed.data.state) };
}

export async function deleteFlashcardSetAction(setId: string, courseId: string): Promise<{ ok: boolean }> {
  await assertSameOrigin();
  const user = await requireUser();
  const id = idSchema.safeParse(setId);
  if (!id.success) return { ok: false };
  const ok = await deleteFlashcardSet(user.id, id.data);
  revalidatePath(`/courses/${courseId}`);
  return { ok };
}

/** Settings page: wipe every generated quiz and flashcard set (progress and attempts cascade with them). */
export async function deleteAllStudyToolsAction(): Promise<void> {
  await assertSameOrigin();
  const user = await requireUser();
  await prisma.quiz.deleteMany({ where: { userId: user.id } });
  await prisma.flashcardSet.deleteMany({ where: { userId: user.id } });
  revalidatePath("/", "layout");
  redirect("/settings?aiStudyToolsDeleted=1");
}
