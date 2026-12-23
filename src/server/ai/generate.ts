import "server-only";
import { z } from "zod";
import { LEXICON, type Subject } from "@/lib/study/lexicon";
import type { AIProvider, GeneratedFlashcardSet, GeneratedQuiz } from "@/lib/ai/types";
import { AI_SYSTEM_POLICY } from "@/lib/ai/guardrails";

/**
 * Quiz/flashcard generation. The mock path is fully deterministic (no model call) and builds content
 * only from topic LABELS and Ace's own generic study tips — never from copied assignment/course text,
 * so it can never reproduce copyrighted material. The real-provider path asks for strict JSON and is
 * explicitly told to paraphrase and transform, with the mock generator as a safety-net fallback if the
 * model's output doesn't parse.
 */

export interface TopicInput {
  label: string;
  origin: "stated" | "inferred";
  tip?: string;
}

export interface GenerateOptions {
  courseName: string;
  assignmentName?: string | null;
  subject: Subject;
  topics: TopicInput[];
  difficulty: "easy" | "medium" | "hard";
  questionCount?: number;
  cardCount?: number;
}

const rnd = (seed: number) => {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
};

function pick<T>(arr: T[], n: number, r: () => number): T[] {
  const copy = [...arr];
  const out: T[] = [];
  while (out.length < n && copy.length > 0) out.push(copy.splice(Math.floor(r() * copy.length), 1)[0] as T);
  return out;
}

const DEFAULT_TIP = "Review this in your notes or textbook and try a practice problem.";

// ---- Deterministic mock generation ---------------------------------------------------------------

export function generateMockQuiz(opts: GenerateOptions): GeneratedQuiz {
  const topics = opts.topics.length > 0 ? opts.topics : [{ label: opts.assignmentName ?? opts.courseName, origin: "stated" as const }];
  const pool = LEXICON.filter((e) => e.subject === opts.subject).map((e) => e.label);
  const count = Math.min(opts.questionCount ?? 6, Math.max(3, topics.length * 2));
  const r = rnd(topics.length + opts.difficulty.length + opts.courseName.length);

  const questions: GeneratedQuiz["questions"] = [];
  for (let i = 0; i < count; i++) {
    const topic = topics[i % topics.length] as TopicInput;
    const tip = topic.tip ?? DEFAULT_TIP;
    const kind = i % 3;
    if (kind === 0) {
      const distractors = pick(pool.filter((l) => l !== topic.label), 3, r);
      const options = pick([topic.label, ...distractors], Math.min(4, distractors.length + 1), r).map((text, idx) => ({ id: String.fromCharCode(65 + idx), text }));
      const correct = options.find((o) => o.text === topic.label);
      questions.push({
        type: "MULTIPLE_CHOICE",
        prompt: `Which topic does "${topic.label}" belong to in ${opts.courseName}?`,
        options,
        correctAnswer: (correct ?? options[0])!.id,
        explanation: tip,
      });
    } else if (kind === 1) {
      const isTrue = r() > 0.4;
      questions.push({
        type: "TRUE_FALSE",
        prompt: isTrue
          ? `${opts.assignmentName ? `${opts.assignmentName} in ${opts.courseName}` : opts.courseName} covers "${topic.label}".`
          : `"${topic.label}" has nothing to do with ${opts.assignmentName ?? opts.courseName}.`,
        options: null,
        correctAnswer: isTrue ? "true" : "false",
        explanation: `${topic.origin === "stated" ? "Your teacher listed this topic directly." : "Ace inferred this from related course material."} ${tip}`,
      });
    } else {
      questions.push({
        type: "SHORT_ANSWER",
        prompt: `In one or two sentences, explain "${topic.label}" in your own words.`,
        options: null,
        correctAnswer: topic.label,
        explanation: `There's no single "correct" wording — self-grade this one. A good answer mentions ${topic.label} clearly. ${tip}`,
      });
    }
  }
  return { title: `${opts.assignmentName ?? opts.courseName}: practice quiz (${opts.difficulty})`, questions };
}

export function generateMockFlashcards(opts: GenerateOptions): GeneratedFlashcardSet {
  const topics = opts.topics.length > 0 ? opts.topics : [{ label: opts.assignmentName ?? opts.courseName, origin: "stated" as const }];
  const count = Math.min(opts.cardCount ?? 8, Math.max(4, topics.length));
  const cards: GeneratedFlashcardSet["cards"] = [];
  for (let i = 0; i < count; i++) {
    const topic = topics[i % topics.length] as TopicInput;
    const tip = topic.tip ?? DEFAULT_TIP;
    const kind = i % 4 === 3 ? "mistake-review" : i % 3 === 0 ? "definition" : i % 3 === 1 ? "formula" : "worked-example";
    if (kind === "mistake-review" && topic.origin !== "inferred") {
      cards.push({ kind: "definition", front: `Define or explain: ${topic.label}`, back: tip });
      continue;
    }
    cards.push({
      kind: kind as GeneratedFlashcardSet["cards"][number]["kind"],
      front:
        kind === "definition" ? `Define or explain: ${topic.label}` : kind === "formula" ? `What formula or method applies to "${topic.label}"?` : kind === "worked-example" ? `Walk through how you'd approach a problem on "${topic.label}".` : `You had trouble with "${topic.label}" before — what should you check?`,
      back: tip,
    });
  }
  return { title: `${opts.assignmentName ?? opts.courseName}: flashcards`, cards };
}

// ---- Real-provider generation (untested without a live key; falls back to the mock on any error) --

const questionSchema = z.object({
  type: z.enum(["MULTIPLE_CHOICE", "TRUE_FALSE", "SHORT_ANSWER"]),
  prompt: z.string().min(1).max(1000),
  options: z.array(z.object({ id: z.string(), text: z.string() })).nullable(),
  correctAnswer: z.string().min(1).max(500),
  explanation: z.string().min(1).max(1000),
});
const quizSchema = z.object({ title: z.string().min(1).max(200), questions: z.array(questionSchema).min(1).max(15) });

const cardSchema = z.object({ kind: z.enum(["definition", "formula", "worked-example", "mistake-review"]), front: z.string().min(1).max(600), back: z.string().min(1).max(600) });
const flashcardSetSchema = z.object({ title: z.string().min(1).max(200), cards: z.array(cardSchema).min(1).max(20) });

function extractJson(text: string): unknown {
  const fenced = text.match(/```json\s*([\s\S]*?)```/i)?.[1] ?? text.match(/\{[\s\S]*\}/)?.[0];
  if (!fenced) throw new Error("No JSON found in model output");
  return JSON.parse(fenced);
}

async function generateJson<T>(provider: AIProvider, prompt: string, schema: z.ZodType<T>): Promise<T | null> {
  try {
    const result = await provider.complete({ messages: [{ role: "system", content: AI_SYSTEM_POLICY }, { role: "user", content: prompt }], feature: "quiz", maxOutputTokens: 1600 });
    return schema.parse(extractJson(result.text));
  } catch {
    return null; // caller falls back to the deterministic mock generator
  }
}

export async function generateQuiz(provider: AIProvider, opts: GenerateOptions): Promise<{ quiz: GeneratedQuiz; usedMock: boolean }> {
  if (provider.id === "mock") return { quiz: generateMockQuiz(opts), usedMock: true };
  const prompt = quizPrompt(opts);
  const parsed = await generateJson(provider, prompt, quizSchema);
  return parsed ? { quiz: parsed, usedMock: false } : { quiz: generateMockQuiz(opts), usedMock: true };
}

export async function generateFlashcards(provider: AIProvider, opts: GenerateOptions): Promise<{ set: GeneratedFlashcardSet; usedMock: boolean }> {
  if (provider.id === "mock") return { set: generateMockFlashcards(opts), usedMock: true };
  const prompt = flashcardPrompt(opts);
  const parsed = await generateJson(provider, prompt, flashcardSetSchema);
  return parsed ? { set: parsed, usedMock: false } : { set: generateMockFlashcards(opts), usedMock: true };
}

function topicList(topics: TopicInput[]): string {
  return topics.map((t) => `- ${t.label} (${t.origin})`).join("\n") || "(no specific topics identified — use general course knowledge)";
}

function quizPrompt(opts: GenerateOptions): string {
  return `Create an original ${opts.difficulty}-difficulty practice quiz of ${opts.questionCount ?? 6} questions for "${opts.assignmentName ?? opts.courseName}" (${opts.courseName}). Mix multiple-choice, true/false and short-answer. Base it on these topics, paraphrased into your own original questions — do NOT copy any sentence from course material:\n${topicList(opts.topics)}\n\nRespond with ONLY a JSON object matching this shape, no other text:\n{"title": string, "questions": [{"type": "MULTIPLE_CHOICE"|"TRUE_FALSE"|"SHORT_ANSWER", "prompt": string, "options": [{"id": string, "text": string}] | null, "correctAnswer": string, "explanation": string}]}`;
}

function flashcardPrompt(opts: GenerateOptions): string {
  return `Create ${opts.cardCount ?? 8} original flashcards for "${opts.assignmentName ?? opts.courseName}" (${opts.courseName}), kinds: definition, formula, worked-example, mistake-review. Paraphrase into your own original wording — do NOT copy any sentence from course material. Topics:\n${topicList(opts.topics)}\n\nRespond with ONLY a JSON object matching this shape, no other text:\n{"title": string, "cards": [{"kind": "definition"|"formula"|"worked-example"|"mistake-review", "front": string, "back": string}]}`;
}
