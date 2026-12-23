/**
 * Provider-independent AI types. Nothing here imports a specific vendor SDK, so the model
 * provider (mock, Anthropic, or something else later) can be swapped by changing only
 * `src/lib/ai/factory.ts`. This module is safe to import from both server and test code.
 */

export type AIRole = "system" | "user" | "assistant";

export interface AIChatMessage {
  role: AIRole;
  content: string;
}

export interface AICitation {
  /** "assignment-instructions" | "rubric" | "module-page" | "syllabus" | "past-work" | "course-info" */
  kind: string;
  /** Human-readable label shown in the UI, e.g. "Assignment instructions", "Module 4 page". */
  label: string;
  sourceId?: string;
}

export interface AIUsageInfo {
  inputTokens: number;
  outputTokens: number;
}

export interface AICompletionResult {
  text: string;
  usage: AIUsageInfo;
  /** True when the request was answered by the deterministic mock, never a real model. */
  isMock: boolean;
}

export interface AIStreamChunk {
  /** Incremental text to append. */
  delta: string;
}

export type AIFeature = "chat" | "quiz" | "flashcards";

export interface AICompletionRequest {
  messages: AIChatMessage[];
  feature: AIFeature;
  /** Caps the reply length; the mock provider respects this loosely too. */
  maxOutputTokens?: number;
  /** A stable seed/topic hint the mock provider can use to stay deterministic across retries. */
  mockSeed?: string;
}

/**
 * A model provider. Implementations MUST NOT throw for ordinary "the model declined" cases — they
 * return normal text. They MAY throw AIProviderError subclasses for infra failures (timeout, quota,
 * auth), which callers map to user-facing failure states.
 */
export interface AIProvider {
  readonly id: "mock" | "anthropic";
  complete(req: AICompletionRequest): Promise<AICompletionResult>;
  /** Optional: stream text deltas. Providers without native streaming may synthesize one chunk. */
  stream(req: AICompletionRequest): AsyncGenerator<AIStreamChunk, AICompletionResult>;
}

export class AIProviderError extends Error {
  readonly kind: "timeout" | "quota" | "auth" | "unavailable" | "invalid-request";
  constructor(kind: AIProviderError["kind"], message: string) {
    super(message);
    this.name = "AIProviderError";
    this.kind = kind;
  }
}

// ---- Context assembly (what the assistant is allowed to see) ----------------------------------

export interface AssignmentContext {
  id: string;
  courseId: string;
  name: string;
  kindLabel: string;
  descriptionHtml: string | null;
  pointsPossible: number;
  dueAt: string | null;
  groupName: string | null;
  rubric: { description: string; longDescription?: string | null; points: number }[] | null;
  externalUrl: string | null;
  moduleTitles: string[];
  score: number | null;
  missing: boolean;
}

export interface CourseContext {
  id: string;
  name: string;
  code: string | null;
  syllabusHtml: string | null;
  officialGrade: { score: number | null; grade: string | null } | null;
  estimatedGrade: { percent: number | null; letter: string | null } | null;
  targetPercent: number | null;
}

export interface ChatContext {
  scope: "global" | "course" | "assignment";
  studentDisplayName: string;
  studentLevel: "HIGH_SCHOOL" | "COLLEGE";
  courses: CourseContext[];
  assignment: AssignmentContext | null;
  /** Concepts already surfaced by the study-analysis engine for the focused assignment, if any. */
  inferredTopics: { label: string; origin: "stated" | "inferred" }[];
}

// ---- Quiz / flashcard generation shapes --------------------------------------------------------

export interface GeneratedQuizQuestion {
  type: "MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER";
  prompt: string;
  options: { id: string; text: string }[] | null;
  correctAnswer: string;
  explanation: string;
}

export interface GeneratedQuiz {
  title: string;
  questions: GeneratedQuizQuestion[];
}

export interface GeneratedFlashcard {
  kind: "definition" | "formula" | "worked-example" | "mistake-review";
  front: string;
  back: string;
}

export interface GeneratedFlashcardSet {
  title: string;
  cards: GeneratedFlashcard[];
}
