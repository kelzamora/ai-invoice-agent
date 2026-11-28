import { createGeminiProvider } from "./gemini.js";
import type { LLMProvider } from "./types.js";

export function getProvider(): LLMProvider {
  switch (process.env.LLM_PROVIDER ?? "gemini") {
    case "gemini":
      return createGeminiProvider();
    default:
      throw new Error(`Unknown provider: ${process.env.LLM_PROVIDER}`);
  }
}
export * from "./types.js";