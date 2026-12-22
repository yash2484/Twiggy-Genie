import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { env } from "../env";

export interface GenieModel {
  id: string;
  model: LanguageModel;
}

/**
 * Any provider with an OpenAI-compatible endpoint works, so the model is configuration. The second
 * one is tried when the first fails before it has done anything.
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
  ].flatMap(({ url, key, id }) =>
    url && key && id
      ? [
          {
            id,
            model: createOpenAICompatible({
              name: "genie",
              baseURL: url,
              apiKey: key,
              includeUsage: true,
            }).chatModel(id),
          },
        ]
      : [],
  );
}
