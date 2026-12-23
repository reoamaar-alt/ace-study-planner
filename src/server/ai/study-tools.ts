import "server-only";
import { getEnv } from "@/lib/env";
import { getAIProvider } from "@/lib/ai/factory";
import { analyzeAssignment, type StudyInput } from "@/lib/study/analyze";
import { detectSubject } from "@/lib/study/lexicon";
import type { SessionUser } from "@/server/auth/session";
import { rateLimit } from "@/server/rate-limit";
import { createFlashcardSet, createQuiz } from "@/server/repos/study-tools";
import { generateFlashcards, generateQuiz, type TopicInput } from "./generate";
import { loadCourseAndAssignment } from "./build-context";

export interface GenerateRequest {
  courseId: string;
  assignmentId?: string;
  difficulty: "easy" | "medium" | "hard";
}

interface StoredRubric {
  description: string;
  longDescription?: string | null;
  points: number;
}

/** Builds the topic list a quiz/flashcard set should be based on, from the SAME study-analysis engine the assignment page uses. */
async function collectTopics(userId: string, req: GenerateRequest): Promise<{ topics: TopicInput[]; subject: ReturnType<typeof detectSubject>; courseName: string; assignmentName: string | null } | { error: string }> {
  const loaded = await loadCourseAndAssignment(userId, req.courseId, req.assignmentId);
  if (!loaded) return { error: "Course not found." };
  const { course, assignment } = loaded;
  const subject = detectSubject(course.name, course.code);

  if (assignment) {
    const mod = course.modules.find((m) => m.externalId === assignment.moduleExternalId) ?? null;
    const moduleItems = mod && Array.isArray(mod.items) ? (mod.items as { title: string; type: string; url: string | null }[]) : [];
    const rubric = Array.isArray(assignment.rubric) ? (assignment.rubric as unknown as StoredRubric[]) : null;
    const input: StudyInput = {
      assignment: { name: assignment.name, kind: assignment.kind.toLowerCase().replace("_", "-"), descriptionHtml: assignment.descriptionHtml, rubric, pointsPossible: assignment.pointsPossible },
      course: { name: course.name, code: course.code },
      module: mod ? { name: mod.name, items: moduleItems } : null,
      syllabusHtml: course.syllabusHtml,
    };
    const analysis = analyzeAssignment(input);
    const topics: TopicInput[] = analysis.concepts.map((c) => ({ label: c.label, origin: c.origin, tip: c.tip }));
    return { topics, subject, courseName: course.name, assignmentName: assignment.name };
  }

  // Course-level: aggregate concepts across every synced assignment, deduplicated.
  const seen = new Set<string>();
  const topics: TopicInput[] = [];
  for (const a of course.assignments.slice(0, 40)) {
    const rubric = Array.isArray(a.rubric) ? (a.rubric as unknown as StoredRubric[]) : null;
    const analysis = analyzeAssignment({
      assignment: { name: a.name, kind: a.kind.toLowerCase().replace("_", "-"), descriptionHtml: a.descriptionHtml, rubric, pointsPossible: a.pointsPossible },
      course: { name: course.name, code: course.code },
    });
    for (const c of analysis.concepts) {
      if (seen.has(c.key)) continue;
      seen.add(c.key);
      topics.push({ label: c.label, origin: c.origin, tip: c.tip });
      if (topics.length >= 14) break;
    }
    if (topics.length >= 14) break;
  }
  return { topics, subject, courseName: course.name, assignmentName: null };
}

export interface GenerationResult<T> {
  ok: boolean;
  error?: string;
  data?: T;
  usedMock: boolean;
}

export async function generateQuizForUser(user: SessionUser, req: GenerateRequest): Promise<GenerationResult<{ id: string }>> {
  const env = getEnv();
  const limit = rateLimit(`ai-gen:${user.id}`, env.AI_GENERATION_LIMIT_PER_HOUR, 60 * 60 * 1000);
  if (!limit.ok) return { ok: false, error: `You've generated a lot of study material recently. Try again in about ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.`, usedMock: true };

  const collected = await collectTopics(user.id, req);
  if ("error" in collected) return { ok: false, error: collected.error, usedMock: true };

  const provider = getAIProvider();
  const { quiz, usedMock } = await generateQuiz(provider, { courseName: collected.courseName, assignmentName: collected.assignmentName, subject: collected.subject, topics: collected.topics, difficulty: req.difficulty });
  const saved = await createQuiz(user.id, req.courseId, req.assignmentId ?? null, usedMock ? "MOCK" : "ANTHROPIC", req.difficulty, collected.assignmentName ?? collected.courseName, quiz);
  if (!saved) return { ok: false, error: "Could not save the quiz.", usedMock };
  return { ok: true, data: { id: saved.id }, usedMock };
}

export async function generateFlashcardsForUser(user: SessionUser, req: GenerateRequest): Promise<GenerationResult<{ id: string }>> {
  const env = getEnv();
  const limit = rateLimit(`ai-gen:${user.id}`, env.AI_GENERATION_LIMIT_PER_HOUR, 60 * 60 * 1000);
  if (!limit.ok) return { ok: false, error: `You've generated a lot of study material recently. Try again in about ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.`, usedMock: true };

  const collected = await collectTopics(user.id, req);
  if ("error" in collected) return { ok: false, error: collected.error, usedMock: true };

  const provider = getAIProvider();
  const { set, usedMock } = await generateFlashcards(provider, { courseName: collected.courseName, assignmentName: collected.assignmentName, subject: collected.subject, topics: collected.topics, difficulty: req.difficulty });
  const saved = await createFlashcardSet(user.id, req.courseId, req.assignmentId ?? null, usedMock ? "MOCK" : "ANTHROPIC", collected.assignmentName ?? collected.courseName, set);
  if (!saved) return { ok: false, error: "Could not save the flashcard set.", usedMock };
  return { ok: true, data: { id: saved.id }, usedMock };
}
