// USD per 1M tokens (paid tier), copied from https://ai.google.dev/gemini-api/docs/pricing
// Fill these in for the model in GEMINI_MODEL. The free tier costs $0; this estimates paid cost.
const INPUT_PER_M = 0.30;
const OUTPUT_PER_M = 2.50;

export function estimateCost(inputTokens: number, outputTokens: number): number {
  return (inputTokens * INPUT_PER_M + outputTokens * OUTPUT_PER_M) / 1_000_000;
}