# ADR 001: Provider-agnostic LLM layer

## Status
Accepted

## Context
Enterprise clients use different LLM providers (Gemini, OpenAI, Anthropic, Azure).
The agent logic should not depend on one vendor's SDK.

## Decision
All model calls go through `LLMProvider` (src/llm/types.ts). Each provider is an
adapter that converts a common message format to its own API. Gemini (free tier)
is the default.

## Consequences
+ Switching providers means adding one adapter, no changes to agent logic or evals.
+ Evals can compare providers on the same test cases.
- Some provider-specific features need extra work to expose.