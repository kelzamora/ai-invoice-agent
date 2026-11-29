# ADR 002: Deterministic checks vs. LLM decisions

## Status
Accepted

## Context
Invoice review mixes exact rules (amounts, currency, duplicates) with orchestration
(which checks to run, how to combine results, explaining the decision).
LLMs are unreliable at arithmetic and can produce invalid output.

## Decision
- Data lookups and math are tools implemented in code (`comparar_montos`, DB queries).
  The LLM decides which tools to call and combines the results.
- Model output is validated with a Zod schema. Invalid output → `revision_humana`.
- Guardrails are enforced in code after the model decides:
  low confidence (< 0.7) or amount > 5,000 → `revision_humana`.
- The agent loop is capped at 8 steps.

## Consequences
+ Critical rules hold even if the model makes a mistake.
+ Every decision is traceable to tool results.
- Adding a new rule needs a code change and a new eval case.