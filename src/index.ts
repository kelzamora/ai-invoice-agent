import "dotenv/config";
import { getProvider, type ChatMessage, type ToolDef } from "./llm/index.js";

const llm = getProvider();

const tools: ToolDef[] = [{
  name: "sumar",
  description: "Suma dos números",
  parameters: {
    type: "object",
    properties: { a: { type: "number" }, b: { type: "number" } },
    required: ["a", "b"],
  },
}];

const history: ChatMessage[] = [{ role: "user", text: "¿Cuánto es 17 + 25? Usa la herramienta." }];

const r1 = await llm.chat("Eres un asistente.", history, tools);
console.log("Tool calls:", r1.toolCalls);

history.push({ role: "assistant", toolCalls: r1.toolCalls, raw: r1.raw });
for (const c of r1.toolCalls) {
  history.push({ role: "tool", name: c.name, result: (c.args.a as number) + (c.args.b as number) });
}

const r2 = await llm.chat("Eres un asistente.", history, tools);
console.log("Respuesta:", r2.text);
console.log("Tokens:", r1.usage, r2.usage);