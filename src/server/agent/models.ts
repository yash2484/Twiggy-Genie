import { type AnthropicLanguageModelOptions, createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel, streamText } from "ai";
import { env } from "../env";

export interface GenieModel {
  id: string;
  model: LanguageModel;
  options?: Parameters<typeof streamText>[0]["providerOptions"];
}

const CLAUDE_OPTIONS = {
  effort: "medium",
  // Every step of a turn resends what came before it, so cache up to the newest message.
  cacheControl: { type: "ephemeral" },
  // If a safety classifier wrongly stops a food order, Anthropic retries it on another model.
  fallbacks: "default",
} satisfies AnthropicLanguageModelOptions;

/**
 * The model is configuration. A key without a base URL goes to Anthropic, and with one to any
 * OpenAI-compatible endpoint. The second model is tried when the first fails before it has done
 * anything.
 */
export function genieModels(): GenieModel[] {
  const config = env();
  return [
    { url: config.GENIE_BASE_URL, key: config.GENIE_API_KEY, id: config.GENIE_MODEL },
    {
      url: config.GENIE_FALLBACK_BASE_URL ?? config.GENIE_BASE_URL,
      key: config.GENIE_FALLBACK_API_KEY ?? config.GENIE_API_KEY,
      id: config.GENIE_FALLBACK_MODEL,
    },
  ].flatMap(({ url, key, id }) => (key && id ? [connect(id, key, url)] : []));
}

function connect(id: string, apiKey: string, baseURL?: string): GenieModel {
  if (!baseURL) {
    return { id, model: createAnthropic({ apiKey })(id), options: { anthropic: CLAUDE_OPTIONS } };
  }
  const provider = createOpenAICompatible({ name: "genie", baseURL, apiKey, includeUsage: true });
  return { id, model: provider.chatModel(id) };
}
