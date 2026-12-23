import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { AIProviderError, type AIChatMessage, type AICompletionRequest, type AICompletionResult, type AIProvider, type AIStreamChunk } from "./types";

/**
 * Real model provider using the Anthropic Messages API. NOT exercised against a live API in this
 * environment (no key configured) — see docs/AI_ASSISTANT.md for what needs to be verified once a
 * real ANTHROPIC_API_KEY is available. The interface is identical to MockAIProvider, so switching
 * providers (factory.ts) changes nothing else in the app.
 */

const DEFAULT_MODEL = "claude-sonnet-5";
const DEFAULT_MAX_TOKENS = 900;
const REQUEST_TIMEOUT_MS = 30_000;

function toAnthropicMessages(messages: AIChatMessage[]): { system: string | undefined; turns: { role: "user" | "assistant"; content: string }[] } {
  const system = messages.find((m) => m.role === "system")?.content;
  const turns = messages.filter((m): m is AIChatMessage & { role: "user" | "assistant" } => m.role === "user" || m.role === "assistant").map((m) => ({ role: m.role, content: m.content }));
  return { system, turns };
}

function mapError(e: unknown): never {
  if (e instanceof Anthropic.APIError) {
    if (e.status === 401 || e.status === 403) throw new AIProviderError("auth", "The AI provider rejected our credentials.");
    if (e.status === 429) throw new AIProviderError("quota", "The AI provider's usage limit was reached. Try again later.");
    if (e.status && e.status >= 500) throw new AIProviderError("unavailable", "The AI provider is temporarily unavailable.");
    throw new AIProviderError("invalid-request", "The AI provider rejected this request.");
  }
  if (e instanceof Error && e.name === "AbortError") throw new AIProviderError("timeout", "The AI provider took too long to respond.");
  throw new AIProviderError("unavailable", "Could not reach the AI provider.");
}

export class AnthropicAIProvider implements AIProvider {
  readonly id = "anthropic" as const;
  private readonly client: Anthropic;
  private readonly model: string;

  constructor(opts: { apiKey: string; model?: string }) {
    this.client = new Anthropic({ apiKey: opts.apiKey, timeout: REQUEST_TIMEOUT_MS });
    this.model = opts.model ?? DEFAULT_MODEL;
  }

  async complete(req: AICompletionRequest): Promise<AICompletionResult> {
    const { system, turns } = toAnthropicMessages(req.messages);
    try {
      const res = await this.client.messages.create({
        model: this.model,
        max_tokens: req.maxOutputTokens ?? DEFAULT_MAX_TOKENS,
        system,
        messages: turns,
      });
      const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      return { text, usage: { inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens }, isMock: false };
    } catch (e) {
      mapError(e);
    }
  }

  async *stream(req: AICompletionRequest): AsyncGenerator<AIStreamChunk, AICompletionResult> {
    const { system, turns } = toAnthropicMessages(req.messages);
    let stream: ReturnType<Anthropic["messages"]["stream"]>;
    try {
      stream = this.client.messages.stream({ model: this.model, max_tokens: req.maxOutputTokens ?? DEFAULT_MAX_TOKENS, system, messages: turns });
    } catch (e) {
      mapError(e);
    }
    try {
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") yield { delta: event.delta.text };
      }
      const final = await stream.finalMessage();
      const blocks = final.content as Anthropic.ContentBlock[];
      const text = blocks
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("");
      return { text, usage: { inputTokens: final.usage.input_tokens, outputTokens: final.usage.output_tokens }, isMock: false };
    } catch (e) {
      mapError(e);
    }
  }
}
