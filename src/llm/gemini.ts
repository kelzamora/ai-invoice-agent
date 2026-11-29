import { GoogleGenAI, type Content, type GenerateContentConfig } from "@google/genai";
import type { ChatMessage, LLMProvider, LLMResult } from "./types.js";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

async function withRetry<T>(fn: () => Promise<T>, retries = 5): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      const status = err?.status;
      const retryable = status === undefined || status === 429 || status >= 500;
      if (!retryable || attempt >= retries) throw err;

      let delayMs = 1000 * 2 ** attempt;
      if (status === 429) {
        // Google says how long to wait, e.g. "Please retry in 13.29s"
        const match = String(err?.message).match(/retry in ([\d.]+)s/i);
        delayMs = match ? Math.ceil(Number(match[1]) * 1000) + 1000 : 20_000;
      }
      console.warn(`LLM error ${status}, retrying in ${Math.round(delayMs / 1000)}s...`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

export function createGeminiProvider(): LLMProvider {
  const ai = new GoogleGenAI({
    apiKey: requireEnv("GEMINI_API_KEY"),
    httpOptions: { timeout: 30_000 }, // 30 s per request
  });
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