import "server-only";
import { AIProviderError, buildContext, checkDirectAnswerRequest, extractCitations, guidedLearningRedirect, type AIChatMessage } from "@/lib/ai";
import { getEnv } from "@/lib/env";
import { getAIProvider } from "@/lib/ai/factory";
import { sanitizeAiMarkdown } from "@/lib/ai/sanitize-output";
import type { SessionUser } from "@/server/auth/session";
import { appendMessage, getConversation, getOrCreateConversation, recordUsage, touchConversation, type ConversationScope } from "@/server/repos/ai";
import { rateLimit } from "@/server/rate-limit";
import { buildChatContext } from "./build-context";

const HISTORY_LIMIT = 12;

export interface SendMessageInput {
  scope: ConversationScope;
  courseId?: string | null;
  assignmentId?: string | null;
  /** Continue an existing conversation instead of finding/creating one for the scope. */
  conversationId?: string;
  message: string;
}

export interface SendMessageResult {
  ok: boolean;
  error?: string;
  conversationId?: string;
  reply?: { content: string; isMock: boolean; guidedRedirect: boolean; citations: { kind: string; label: string }[] };
}

// Very rough, clearly-labelled estimate — see docs/AI_ASSISTANT.md. Never shown to students as billing.
const APPROX_USD_PER_1K_INPUT = 0.003;
const APPROX_USD_PER_1K_OUTPUT = 0.015;
const estimateCost = (inTok: number, outTok: number) => (inTok / 1000) * APPROX_USD_PER_1K_INPUT + (outTok / 1000) * APPROX_USD_PER_1K_OUTPUT;

function friendlyProviderError(e: AIProviderError): string {
  switch (e.kind) {
    case "timeout":
      return "Ace's AI provider took too long to respond. Please try again.";
    case "quota":
      return "Ace's AI provider usage limit was reached. Please try again later.";
    case "auth":
      return "Ace's AI provider isn't configured correctly. An administrator needs to check the API key.";
    default:
      return "Ace couldn't reach the AI provider right now. Please try again in a bit.";
  }
}

export async function sendChatMessage(user: SessionUser, input: SendMessageInput): Promise<SendMessageResult> {
  const env = getEnv();
  const message = input.message.trim();
  if (!message) return { ok: false, error: "Type a message first." };
  if (message.length > env.AI_MAX_MESSAGE_CHARS) return { ok: false, error: `Keep messages under ${env.AI_MAX_MESSAGE_CHARS} characters.` };

  const limit = rateLimit(`ai-chat:${user.id}`, env.AI_CHAT_LIMIT_PER_HOUR, 60 * 60 * 1000);
  if (!limit.ok) return { ok: false, error: `You've reached the chat limit for now. Try again in about ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.` };

  const conversation = input.conversationId
    ? await getConversation(user.id, input.conversationId)
    : await getOrCreateConversation(user.id, input.scope, input.courseId ?? null, input.assignmentId ?? null);
  if (!conversation) return { ok: false, error: "That conversation wasn't found." };

  const chatContext = await buildChatContext(user, {
    scope: conversation.scope.toLowerCase() as "global" | "course" | "assignment",
    courseId: conversation.courseId ?? undefined,
    assignmentId: conversation.assignmentId ?? undefined,
  });
  const provider = getAIProvider();

  // Persist the student's own message immediately, so it is never lost even if the model call fails.
  await appendMessage(user.id, conversation.id, { role: "USER", content: message });

  const guard = checkDirectAnswerRequest(message);
  if (guard.flagged) {
    const text = guidedLearningRedirect(chatContext.assignment?.name);
    const saved = await appendMessage(user.id, conversation.id, { role: "ASSISTANT", content: text, provider: provider.id === "anthropic" ? "ANTHROPIC" : "MOCK", guidedRedirect: true });
    await touchConversation(conversation.id, user.id, conversation.title ?? message.slice(0, 60));
    return { ok: true, conversationId: conversation.id, reply: { content: saved.content, isMock: provider.id !== "anthropic", guidedRedirect: true, citations: [] } };
  }

  const built = buildContext(chatContext);
  const history: AIChatMessage[] = conversation.messages
    .filter((m) => m.role === "USER" || m.role === "ASSISTANT")
    .slice(-HISTORY_LIMIT)
    .map((m) => ({ role: m.role.toLowerCase() as "user" | "assistant", content: m.content }));
  const messages: AIChatMessage[] = [{ role: "system", content: built.systemPrompt }, ...history, { role: "user", content: message }];

  try {
    const result = await provider.complete({ messages, feature: "chat", maxOutputTokens: env.AI_MAX_OUTPUT_TOKENS });
    const clean = sanitizeAiMarkdown(result.text);
    const citations = extractCitations(clean, built.blocks);
    const saved = await appendMessage(user.id, conversation.id, {
      role: "ASSISTANT",
      content: clean,
      provider: result.isMock ? "MOCK" : "ANTHROPIC",
      citations,
    });
    await touchConversation(conversation.id, user.id, conversation.title ?? message.slice(0, 60));
    await recordUsage(user.id, result.isMock ? "MOCK" : "ANTHROPIC", "chat", result.usage.inputTokens, result.usage.outputTokens, result.isMock ? 0 : estimateCost(result.usage.inputTokens, result.usage.outputTokens));
    return { ok: true, conversationId: conversation.id, reply: { content: saved.content, isMock: result.isMock, guidedRedirect: false, citations: saved.citations.map((c: { kind: string; label: string }) => ({ kind: c.kind, label: c.label })) } };
  } catch (e) {
    const msg = e instanceof AIProviderError ? friendlyProviderError(e) : "Ace couldn't reach the AI provider right now. Please try again in a bit.";
    await appendMessage(user.id, conversation.id, { role: "ASSISTANT", content: msg, guidedRedirect: false });
    return { ok: false, error: msg, conversationId: conversation.id };
  }
}
