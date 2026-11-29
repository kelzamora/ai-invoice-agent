import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { reviewInvoice, type Factura, type ReviewResult } from "../src/agent.js";

interface Case { id: number; factura: Factura; esperado: string; regla: string }

type Row = {
  id: number;
  regla: string;
  esperado: string;
  obtenido: string;
  ok: boolean;
  guardrail: string | null;
} & ReviewResult["metrics"];

const cases: Case[] = JSON.parse(readFileSync("evals/cases.json", "utf8"));
const MIN_ACCURACY = 0.8;
const DELAY_MS = Number(process.env.EVAL_DELAY_MS ?? 4000); // respect free-tier rate limits
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const rows: Row[] = [];
for (const c of cases) {
  try {
    const r = await reviewInvoice(c.factura);
    const ok = r.decision === c.esperado;
    rows.push({ id: c.id, regla: c.regla, esperado: c.esperado, obtenido: r.decision,
                ok, guardrail: r.guardrail, ...r.metrics });
    console.log(`${ok ? "OK  " : "FAIL"} #${c.id} ${c.regla.padEnd(24)} expected=${c.esperado} got=${r.decision}`);
  } catch (err) {
    rows.push({ id: c.id, regla: c.regla, esperado: c.esperado, obtenido: "error", ok: false,
                guardrail: null, input_tokens: 0, output_tokens: 0, cost_usd: 0,
                latency_ms: 0, steps: 0, tools_used: [] });
    console.log(`ERR  #${c.id} ${c.regla.padEnd(24)} ${err instanceof Error ? err.message.slice(0, 120) : err}`);
  }
  await sleep(DELAY_MS);
}

const n = rows.length;
const correct = rows.filter((r) => r.ok).length;
const errors = rows.filter((r) => r.obtenido === "error").length;
const accuracy = correct / n;

// Averages only over cases that actually ran
const ran = rows.filter((r) => r.obtenido !== "error");
const avg = (k: "latency_ms" | "cost_usd" | "input_tokens" | "output_tokens") =>
  ran.length ? ran.reduce((s, r) => s + r[k], 0) / ran.length : 0;

const summary = {
  model: process.env.GEMINI_MODEL,
  date: new Date().toISOString(),
  accuracy: Math.round(accuracy * 1000) / 10,
  correct,
  errors,
  total: n,
  avg_latency_ms: Math.round(avg("latency_ms")),
  avg_input_tokens: Math.round(avg("input_tokens")),
  avg_output_tokens: Math.round(avg("output_tokens")),
  avg_cost_usd: avg("cost_usd"),
  total_cost_usd: rows.reduce((s, r) => s + r.cost_usd, 0),
};

console.log("\n=== Summary ===");
console.table(summary);
writeFileSync("evals/results.json", JSON.stringify({ summary, rows }, null, 2));

if (accuracy < MIN_ACCURACY) {
  console.error(`Accuracy ${summary.accuracy}% is below ${MIN_ACCURACY * 100}%`);
  process.exit(1);
}