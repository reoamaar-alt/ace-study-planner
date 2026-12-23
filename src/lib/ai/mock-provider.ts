import { checkDirectAnswerRequest, guidedLearningRedirect } from "./guardrails";
import type { AIChatMessage, AICompletionRequest, AICompletionResult, AIProvider, AIStreamChunk } from "./types";

/**
 * Deterministic, dependency-free stand-in for a real model. Used automatically when no AI provider
 * is configured (see factory.ts), so the whole app — chat, quizzes, flashcards — is testable and
 * demoable without an API key. It is NEVER presented as real AI: every reply is tagged, and
 * `AICompletionResult.isMock` is always true so the UI shows a "Demo AI" badge.
 *
 * It still gives genuinely relevant answers: it reads the SAME fenced <lms-context> blocks a real
 * model would receive (produced by src/lib/ai/context.ts) and reflects the assignment/course back,
 * rather than a generic canned string.
 */

const MOCK_TAG = "\n\n*Demo response — no AI provider is configured yet, so this didn't come from a real model.*";

interface ParsedBlock {
  label: string;
  text: string;
}

function parseBlocks(systemPrompt: string): ParsedBlock[] {
  const out: ParsedBlock[] = [];
  const re = /<lms-context label="([^"]+)">\n([\s\S]*?)\n<\/lms-context>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(systemPrompt))) out.push({ label: m[1] as string, text: (m[2] as string).trim() });
  return out;
}

function find(blocks: ParsedBlock[], label: string): ParsedBlock | undefined {
  return blocks.find((b) => b.label === label);
}

function lastUserMessage(messages: AIChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role === "user") return messages[i]!.content;
  }
  return "";
}

const QUICK_ACTIONS: { match: RegExp; handle: (q: string, blocks: ParsedBlock[]) => string }[] = [
  {
    match: /explain this assignment/i,
    handle: (_q, blocks) => {
      const a = find(blocks, "Assignment instructions");
      return a ? `Here's the assignment in plain terms:\n\n${a.text}\n\nAccording to the **Assignment instructions**, that's what's being asked. Want me to break it into steps?` : "I don't have an assignment loaded in this chat yet — open it from an assignment page and tap **Ask Ace**.";
    },
  },
  {
    match: /what should i learn first|study plan/i,
    handle: (_q, blocks) => {
      const topics = find(blocks, "Ace's topic analysis");
      return topics
        ? `Based on **Ace's topic analysis**, start here:\n\n${topics.text}\n\nWork through them in that order — stated topics first (your teacher named them directly), then the inferred ones.`
        : "I don't see enough synchronized material yet to suggest an order. Try opening this from a specific assignment.";
    },
  },
  {
    match: /hint/i,
    handle: (_q, blocks) => {
      const a = find(blocks, "Assignment instructions");
      const rubric = find(blocks, "Rubric");
      return `Here's a hint, not the answer: re-read what the **${rubric ? "Rubric" : "Assignment instructions"}** is actually asking for first — ${(rubric ?? a)?.text.slice(0, 160) ?? "focus on the core concept being tested"}. Try the first step yourself, then tell me what you got and I'll check your reasoning.`;
    },
  },
  {
    match: /formula/i,
    handle: () => "Tell me which step you're stuck on and I'll name the relevant formula and explain when to use it — I won't just hand you a plugged-in number.",
  },
  {
    match: /similar example|walk me through/i,
    handle: (_q, blocks) => {
      const a = find(blocks, "Assignment instructions");
      return a ? `Let's use a different example than your actual assignment so it stays your own work. Tell me which part of "${a.text.split("\n")[0]}" is tripping you up and I'll work a comparable example step by step.` : "Tell me the topic and I'll walk through a comparable example.";
    },
  },
  {
    match: /check my (reasoning|work|answer)/i,
    handle: () => "Paste your steps (not just the final number) and I'll check your reasoning and point out where it goes off track.",
  },
  {
    match: /quiz me/i,
    handle: () => "Head to this course's **Quizzes** tool to generate a real practice quiz from your synced material — I can also just ask you questions here if you'd rather do it conversationally. Want that?",
  },
  {
    match: /flashcards?/i,
    handle: () => "Use the **Flashcards** tool on this course or assignment to generate a set from your synced material — want me to suggest which topics to make cards for?",
  },
];

function buildReply(userMessage: string, blocks: ParsedBlock[]): string {
  for (const action of QUICK_ACTIONS) if (action.match.test(userMessage)) return action.handle(userMessage, blocks);

  const course = find(blocks, "Course info");
  const assignment = find(blocks, "Assignment instructions");
  if (assignment) {
    return `About "${assignment.text.split("\n")[0]?.replace(/^Assignment:\s*/, "")}" — happy to help. According to the **Assignment instructions**, here's the gist:\n\n${assignment.text.slice(0, 300)}\n\nAsk me to explain a concept, give a hint, show a similar example, or quiz you on it.`;
  }
  if (course) {
    return `I have your **Course info** for this chat. Ask about a specific topic or open an assignment page and tap **Ask Ace** for assignment-specific help.`;
  }
  return "I don't have any synchronized course material in this chat yet. Connect a school and open a course or assignment to get help that's specific to your own work.";
}

export class MockAIProvider implements AIProvider {
  readonly id = "mock" as const;

  private respond(req: AICompletionRequest): AICompletionResult {
    const userMessage = lastUserMessage(req.messages);
    const systemPrompt = req.messages.find((m) => m.role === "system")?.content ?? "";
    const blocks = parseBlocks(systemPrompt);
    const guard = checkDirectAnswerRequest(userMessage);
    const text = (guard.flagged ? guidedLearningRedirect(find(blocks, "Assignment instructions")?.text.split("\n")[0]) : buildReply(userMessage, blocks)) + MOCK_TAG;
    return { text, usage: { inputTokens: Math.ceil(systemPrompt.length / 4), outputTokens: Math.ceil(text.length / 4) }, isMock: true };
  }

  async complete(req: AICompletionRequest): Promise<AICompletionResult> {
    return this.respond(req);
  }

  async *stream(req: AICompletionRequest): AsyncGenerator<AIStreamChunk, AICompletionResult> {
    const result = this.respond(req);
    for (const word of result.text.split(/(?<=\s)/)) yield { delta: word };
    return result;
  }
}
