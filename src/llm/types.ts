export interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>; // JSON Schema
}

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}

export type ChatMessage =
  | { role: "user"; text: string }
  | { role: "assistant"; text?: string; toolCalls: ToolCall[]; raw?: unknown }
  | { role: "tool"; name: string; result: unknown };

export interface LLMResult {
  text?: string;
  toolCalls: ToolCall[];
  usage: { inputTokens: number; outputTokens: number };
  raw?: unknown; // respuesta original del proveedor
}

export interface LLMProvider {
  name: string;
  chat(system: string, history: ChatMessage[], tools: ToolDef[]): Promise<LLMResult>;
}