import { z } from "zod";
import { getProvider, type ChatMessage } from "./llm/index.js";
import { toolDefs, executeTool } from "./tools.js";
import { estimateCost } from "./pricing.js";

export interface Factura {
  numero: string;
  proveedor_id: string;
  orden_compra: string | null;
  monto: number;
  moneda: string;
}

const OutputSchema = z.object({
  decision: z.enum(["aprobar", "rechazar", "revision_humana"]),
  motivo: z.string(),
  confianza: z.number().min(0).max(1),
});
type ModelOutput = z.infer<typeof OutputSchema>;
export type Decision = ModelOutput["decision"];

const MAX_STEPS = 8;
const HIGH_AMOUNT = 5000;
const MIN_CONFIDENCE = 0.7;

const SYSTEM = `You are an accounts-payable assistant that reviews supplier invoices.
Use the tools to check facts. Never guess data you can look up.
Rules:
1. Supplier must exist and be active. Otherwise: rechazar.
2. If orden_compra is null: revision_humana.
3. The PO must exist, belong to the same supplier, and have estado "abierta". Otherwise: rechazar.
4. Use comparar_montos for amount and currency. If dentro_tolerancia is false: rechazar.
5. If verificar_duplicado returns duplicado=true: rechazar.
6. If all checks pass and monto > ${HIGH_AMOUNT}: revision_humana. Otherwise: aprobar.
When done, reply ONLY with JSON, no other text:
{"decision":"aprobar"|"rechazar"|"revision_humana","motivo":"short reason in English","confianza":number between 0 and 1}`;

export interface ReviewResult {
  decision: Decision;
  decision_modelo: Decision | null;
  motivo: string;
  confianza: number | null;
  guardrail: string | null;
  metrics: {
    input_tokens: number;
    output_tokens: number;
    cost_usd: number;
    latency_ms: number;
    steps: number;
    tools_used: string[];
  };
}

function parseOutput(text: string): ModelOutput | null {
  const match = text.replace(/```json|```/g, "").match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const r = OutputSchema.safeParse(JSON.parse(match[0]));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

export async function reviewInvoice(factura: Factura): Promise<ReviewResult> {
  const llm = getProvider();
  const start = Date.now();
  const history: ChatMessage[] = [
    { role: "user", text: `Review this invoice:\n${JSON.stringify(factura)}` },
  ];
  let inputTokens = 0, outputTokens = 0, steps = 0, finalText = "";
  const toolsUsed: string[] = [];

  while (steps < MAX_STEPS) {
    steps++;
    const r = await llm.chat(SYSTEM, history, toolDefs);
    inputTokens += r.usage.inputTokens;
    outputTokens += r.usage.outputTokens;

    if (r.toolCalls.length === 0) {
      finalText = r.text ?? "";
      break;
    }
    history.push({ role: "assistant", toolCalls: r.toolCalls, ...(r.raw ? { raw: r.raw } : {}) });
    for (const call of r.toolCalls) {
      toolsUsed.push(call.name);
      history.push({ role: "tool", name: call.name, result: executeTool(call.name, call.args) });
    }
  }

  const parsed = parseOutput(finalText);

  // Guardrails: enforced in code, not trusted to the model
  let decision: Decision;
  let guardrail: string | null = null;
  if (!parsed) {
    decision = "revision_humana";
    guardrail = steps >= MAX_STEPS ? "max_steps_reached" : "invalid_model_output";
  } else {
    decision = parsed.decision;
    if (decision !== "revision_humana" && parsed.confianza < MIN_CONFIDENCE) {
      decision = "revision_humana";
      guardrail = "low_confidence";
    } else if (decision === "aprobar" && factura.monto > HIGH_AMOUNT) {
      decision = "revision_humana";
      guardrail = "high_amount";
    }
  }

  return {
    decision,
    decision_modelo: parsed?.decision ?? null,
    motivo: parsed?.motivo ?? "Model output could not be parsed",
    confianza: parsed?.confianza ?? null,
    guardrail,
    metrics: {
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      cost_usd: estimateCost(inputTokens, outputTokens),
      latency_ms: Date.now() - start,
      steps,
      tools_used: toolsUsed,
    },
  };
}