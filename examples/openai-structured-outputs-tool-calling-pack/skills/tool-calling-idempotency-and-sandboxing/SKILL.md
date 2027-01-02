---
name: tool-calling-idempotency-and-sandboxing
description: Protect side-effecting LLM tool calls with least-privilege scopes, idempotency keys, and max-step limits.
---
# Agent Tool Execution Allowlists, Idempotency & Budget Ceilings

## Safe Tool Orchestration
- Separate read-only retrieval tools from state-mutating tools; enforce server-side RBAC on the authenticated user's principal rather than trusting user IDs supplied inside model tool arguments.
- Cap tool-loop iterations, wall-clock duration, and total input/output tokens per run, and attach idempotency keys to external mutation tools so retry loops never double-charge or double-send.
