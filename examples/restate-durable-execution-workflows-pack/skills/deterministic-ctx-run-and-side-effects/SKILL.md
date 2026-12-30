---
name: deterministic-ctx-run-and-side-effects
description: Wrap all non-deterministic I/O, timestamps, and external API calls in ctx.run to preserve Restate journal replay determinism.
---
# Deterministic Replay & ctx.run Side-Effect Journaling

## Operational Guidance
- Wrap every external HTTP call, database query, and non-deterministic operation inside `ctx.run('step-name', () => ...)` and use `ctx.rand` / `ctx.date` instead of `Math.random()` or `Date.now()` so crash replays produce identical journal entries.
- Distinguish retryable transient failures from `TerminalError` inside `ctx.run` (e.g. HTTP 400 validation errors or business declines) so Restate stops retrying immediately and executes saga compensation steps instead of spinning forever.
