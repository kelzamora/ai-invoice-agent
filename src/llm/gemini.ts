import { GoogleGenAI, type Content, type GenerateContentConfig } from "@google/genai";
import type { ChatMessage, LLMProvider, LLMResult } from "./types.js";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

export function createGeminiProvider(): LLMProvider {
  const ai = new GoogleGenAI({ apiKey: requireEnv("GEMINI_API_KEY") });
  const model = requireEnv("GEMINI_MODEL");

    const toContents = (history: ChatMessage[]): Content[] => {
        const out: Content[] = [];
        for (const m of history) {
            if (m.role === "user") {
            out.push({ role: "user", parts: [{ text: m.text }] });
            } else if (m.role === "assistant") {
            out.push((m.raw as Content | undefined) ?? {
                role: "model",
                parts: m.toolCalls.map((c) => ({ functionCall: { name: c.name, args: c.args } })),
            });
            } else {
            const part = { functionResponse: { name: m.name, response: { result: m.result } } };
            const last = out[out.length - 1];
            if (last?.role === "user" && last.parts?.some((p) => p.functionResponse)) {
                last.parts.push(part);
            } else {
                out.push({ role: "user", parts: [part] });
            }
            }
        }
        return out;
        };

  return {
    name: `gemini:${model}`,
    async chat(system, history, tools): Promise<LLMResult> {
      const config: GenerateContentConfig = { systemInstruction: system };
      if (tools.length) {
        config.tools = [{
          functionDeclarations: tools.map((t) => ({
            name: t.name,
            description: t.description,
            parametersJsonSchema: t.parameters,
          })),
        }];
      }

      const res = await withRetry(() =>
        ai.models.generateContent({
            model,
            contents: toContents(history),
            config,
        })
        );

      const result: LLMResult = {
        toolCalls: (res.functionCalls ?? []).map((c) => ({
          name: c.name ?? "",
          args: (c.args ?? {}) as Record<string, unknown>,
        })),
        usage: {
          inputTokens: res.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: res.usageMetadata?.candidatesTokenCount ?? 0,
        },
      };
      const text = (res.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? "")
        .join("");
    if (text) result.text = text;
      const raw = res.candidates?.[0]?.content;
      if (raw) result.raw = raw;
      return result;
    },
  };
}

async function withRetry<T>(fn: () => Promise<T>, retries = 4): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      const status = err?.status;
      const retryable = status === 429 || status === 500 || status === 503;
      if (!retryable || attempt >= retries) throw err;
      const delayMs = 1000 * 2 ** attempt; // 1s, 2s, 4s, 8s
      console.warn(`LLM error ${status}, retrying in ${delayMs / 1000}s...`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}