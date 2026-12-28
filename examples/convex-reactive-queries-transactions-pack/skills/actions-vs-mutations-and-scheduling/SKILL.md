---
name: actions-vs-mutations-and-scheduling
description: Trigger external HTTP/LLM actions from mutations via ctx.scheduler.runAfter(0) and persist results via internalMutation.
---
# Action External I/O Separation & ctx.scheduler Transactional Handoff

## Transactional Side Effects
- Never perform non-atomic multi-step business logic directly in public `action` functions; commit the intent inside a `mutation` that atomically schedules an `internalAction` via `ctx.scheduler.runAfter(0, ...)`, then write results back via an idempotent `internalMutation`.
