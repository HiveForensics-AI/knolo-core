---
name: middleware-retries-timelimit-and-idempotency
description: Set explicit max_retries, time_limit, and retry_when predicates on Dramatiq actors to avoid poison-pill loops.
---
# TimeLimit, Selective Retries & Poison-Pill Protection

## Operational Guidance
- Configure explicit time_limit, max_retries, min_backoff, and retry_when predicates on every @dramatiq.actor so deterministic ValueError/400 bugs fail fast to the dead-letter queue instead of retrying 20 times.
- Pair Dramatiq actors with database idempotency keys because worker restarts or broker redeliveries guarantee at-least-once execution rather than exactly-once.
