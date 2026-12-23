import "server-only";
import { getEnv, isRealAIConfigured } from "@/lib/env";
import { AnthropicAIProvider } from "./anthropic-provider";
import { MockAIProvider } from "./mock-provider";
import type { AIProvider } from "./types";

let cached: AIProvider | undefined;

/**
 * The ONE place that picks a real vs. mock provider. Falls back to the mock automatically when no
 * key is configured — the app never pretends a real model is available when it isn't.
 */
export function getAIProvider(): AIProvider {
  if (cached) return cached;
  const env = getEnv();
  cached = isRealAIConfigured() ? new AnthropicAIProvider({ apiKey: env.ANTHROPIC_API_KEY as string, model: env.AI_MODEL }) : new MockAIProvider();
  return cached;
}

/** For tests that need to swap the provider or reset the cache between cases. */
export function resetAIProviderCache(): void {
  cached = undefined;
}
