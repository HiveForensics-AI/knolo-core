---
name: step-memoization-and-determinism
description: Wrap all non-deterministic calls and side effects inside Inngest step.run blocks to avoid duplicate execution on replay.
---
# Inngest step.run Memoization & Side-Effect Isolation

## Replay-Safe Durable Execution
- Place every API call, database mutation, `Date.now()`, and random ID generator inside a named `step.run(id, fn)` block; `inngest` re-invokes the function handler from the top on every step transition and replays memoized outputs.
- Keep `step.run` return payloads compact (IDs or object-storage pointers rather than multi-megabyte blobs) to stay safely under state size limits and speed up replay.
