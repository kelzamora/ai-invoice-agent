# AI Invoice Review Agent

A tool-calling AI agent that reviews supplier invoices against purchase orders and decides
whether to **approve**, **reject**, or **send to human review**, with the reasons behind each decision.

## Problem
Accounts-payable teams check every invoice by hand: does the supplier exist, is there an
open purchase order, do the amounts match, is it a duplicate? This project automates
those checks and only escalates cases that need a person.

## How it works
```mermaid
flowchart LR
  A[Invoice] --> B[LLM agent]
  B -->|tool calls| C[buscar_proveedor]
  B -->|tool calls| D[buscar_orden_compra]
  B -->|tool calls| E[verificar_duplicado]
  B -->|tool calls| F[comparar_montos]
  C & D & E --> G[(SQLite)]
  B --> H[Zod validation]
  H --> I{Guardrails}
  I -->|ok| J[approve / reject]
  I -->|low confidence or > $5,000| K[human review]
```

- **Process spec:** [`docs/process.md`](docs/process.md) defines the rules the agent follows.
- **Tools in code:** lookups and amount comparison are deterministic; the LLM orchestrates them.
- **Guardrails in code:** schema validation, confidence threshold, high-amount escalation, step limit.
- **Provider-agnostic:** all model calls go through one interface (`src/llm/`). Gemini is the default.
- **Resilience:** request timeout and exponential backoff on 429/5xx errors.

## Results
15 eval cases, one per business rule (valid, amount mismatch, unknown supplier, duplicate,
missing PO, wrong supplier, closed PO, inactive supplier, high amount, tolerance, currency).

| Metric | Value |
|---|---|
| Model | gemini-3.5-flash-lite |
| Accuracy | **15/15 (100%)** |
| Avg tokens per invoice | ~1,960 in / ~150 out |
| Avg cost per invoice (paid-tier pricing) | $0.0009751799999999998 |
| Latency | ~2 s per invoice without retries |

Evals run automatically in GitHub Actions on every push and fail below 80% accuracy.

## Run it
```bash
npm install
cp .env.example .env   # add GEMINI_API_KEY and GEMINI_MODEL
npm run seed           # create the database
npm run agent -- 6     # review one test case
npm run eval           # run all eval cases
```

## Design decisions
- [ADR 001: Provider-agnostic LLM layer](docs/adr/001-provider-agnostic-llm-layer.md)
- [ADR 002: Deterministic checks vs. LLM decisions](docs/adr/002-deterministic-checks-vs-llm.md)
- Uses Node's built-in `node:sqlite` to avoid native dependencies.
- Approved invoices (by the agent or a human reviewer) are recorded as processed, so resubmissions are rejected as duplicates. Pending invoices can't be resubmitted (409). Found during manual testing of the web UI.

## Limitations
- 15 synthetic cases is a small test set; 100% here doesn't guarantee production accuracy.
- Invoices are structured JSON, not PDFs.
- Free-tier latency is unstable (503/429 errors); retries add delay.

## Next steps
- Expose the tools through an MCP server.
- Extract invoice data from PDFs.
- Add a review queue UI for human decisions.
- Compare providers on the same eval set.

## Built with
TypeScript, Node.js, Gemini API (free tier), Zod, SQLite, GitHub Actions.
Developed with help from AI coding tools.
